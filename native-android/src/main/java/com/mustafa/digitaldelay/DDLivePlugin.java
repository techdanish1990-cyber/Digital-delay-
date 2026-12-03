package com.mustafa.digitaldelay;

import android.content.Context;
import android.os.Build;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.mustafa.digitaldelay.RouteDecision;

import org.json.JSONArray;

/* JADX INFO: loaded from: classes.dex */
@CapacitorPlugin(name = "DDLive", permissions = {@Permission(alias = "mic", strings = {"android.permission.RECORD_AUDIO"})})
public class DDLivePlugin extends Plugin {
    private static DDLivePlugin inst = null;
    static volatile String lastEv = "";
    static volatile long lastEvAt = 0;
    static volatile String lastReason = "";

    @Override // com.getcapacitor.Plugin
    public void load() {
        inst = this;
        NativeLive.init(getContext());
        ProblemReport.init(getContext());
    }

    public static void emit(String str, JSObject jSObject) {
        try {
            lastEv = str;
            lastEvAt = System.currentTimeMillis();
            lastReason = (jSObject == null || !jSObject.has("reason")) ? "" : jSObject.getString("reason");
        } catch (Throwable unused) {
        }
        if ("stopped".equals(str) && !"notification".equals(lastReason)) {
            ProblemReport.log(lastReason);
        }
        try {
            DDLivePlugin dDLivePlugin = inst;
            if (dDLivePlugin != null) {
                dDLivePlugin.notifyListeners(str, jSObject);
            }
        } catch (Throwable unused2) {
        }
    }

    public static JSObject routeObj(AudioRoute audioRoute) {
        JSObject jSObject = new JSObject();
        jSObject.put("bluetooth", audioRoute.bluetooth);
        jSObject.put("wired", audioRoute.wired);
        jSObject.put("usb", audioRoute.usb);
        jSObject.put("other", audioRoute.other);
        jSObject.put("speaker", audioRoute.speaker);
        jSObject.put("headsetMic", audioRoute.headsetMic);
        return jSObject;
    }

    /* JADX INFO: Access modifiers changed from: private */
    public Context ctx() {
        return getContext().getApplicationContext();
    }

    private boolean micOk() {
        return ContextCompat.checkSelfPermission(getContext(), "android.permission.RECORD_AUDIO") == 0;
    }

    @PluginMethod
    public void caps(PluginCall pluginCall) {
        JSObject jSObject = new JSObject();
        try {
            Context contextCtx = ctx();
            jSObject.put("native", NativeLive.available());
            jSObject.put("sdk", Build.VERSION.SDK_INT);
            jSObject.put("lowLatency", AudioRoute.hasFeature(contextCtx, "android.hardware.audio.low_latency"));
            jSObject.put("pro", AudioRoute.hasFeature(contextCtx, "android.hardware.audio.pro"));
            String strProperty = AudioRoute.property(contextCtx, "android.media.property.OUTPUT_SAMPLE_RATE");
            String strProperty2 = AudioRoute.property(contextCtx, "android.media.property.OUTPUT_FRAMES_PER_BUFFER");
            int i = 0;
            jSObject.put("sampleRate", strProperty == null ? 0 : Integer.parseInt(strProperty.trim()));
            if (strProperty2 != null) {
                i = Integer.parseInt(strProperty2.trim());
            }
            jSObject.put("framesPerBuffer", i);
            jSObject.put("mic", micOk());
            jSObject.put("route", (Object) routeObj(AudioRoute.query(contextCtx)));
        } catch (Throwable unused) {
        }
        pluginCall.resolve(jSObject);
    }

    @PluginMethod
    public void start(PluginCall pluginCall) {
        if (!NativeLive.available()) {
            pluginCall.reject("unavailable", "unavailable");
            return;
        }
        if (!AudioRoute.query(ctx()).headset()) {
            ProblemReport.log("nohead");
            pluginCall.reject("nohead", "nohead");
        } else if (!micOk()) {
            requestPermissionForAlias("mic", pluginCall, "micResult");
        } else {
            doStart(pluginCall);
        }
    }

    @PermissionCallback
    private void micResult(PluginCall pluginCall) {
        if (micOk()) {
            doStart(pluginCall);
        } else {
            pluginCall.reject("perm", "perm");
        }
    }

    private void doStart(final PluginCall pluginCall) {
        final int iIntValue = pluginCall.getInt("mode", 0).intValue();
        JSObject object = pluginCall.getObject("texts");
        final int iIntValue2 = pluginCall.getInt("inputId", 0).intValue();
        final int iIntValue3 = pluginCall.getInt("outputId", 0).intValue();
        NativeLive.setDevices(iIntValue2, iIntValue3);
        applyParams(pluginCall.getObject("params"));
        DDLiveService.setMode(iIntValue);
        if (object != null) {
            DDLiveService.setTexts(object.getString("title"), object.getString("text"), object.getString("stop"));
        }
        DDLiveService.begin(ctx());
        new Thread(new Runnable() { // from class: com.mustafa.digitaldelay.DDLivePlugin.1
            @Override // java.lang.Runnable
            public void run() {
                boolean zRouteBluetoothMic;
                String strStart;
                boolean z = false;
                try {
                    AudioRoute.clearCommRoute(DDLivePlugin.this.ctx());
                    zRouteBluetoothMic = AudioRoute.routeBluetoothMic(DDLivePlugin.this.ctx(), iIntValue2);
                    if (zRouteBluetoothMic) {
                        try {
                            try {
                                Thread.sleep(700L);
                            } catch (Throwable unused) {
                                strStart = "err|9";
                            }
                        } catch (InterruptedException unused2) {
                        }
                    }
                    strStart = NativeLive.start(iIntValue, 0);
                } catch (Throwable unused3) {
                    zRouteBluetoothMic = false;
                }
                if (!strStart.startsWith("ok")) {
                    AudioRoute.clearCommRoute(DDLivePlugin.this.ctx());
                    DDLiveService.end(DDLivePlugin.this.ctx());
                    ProblemReport.log("open-failed");
                    pluginCall.reject("open", "open|" + strStart);
                    return;
                }
                String[] strArrSplit = strStart.split("\\|");
                JSObject jSObject = new JSObject();
                try {
                    jSObject.put("api", strArrSplit[1]);
                    jSObject.put("perf", strArrSplit[2]);
                    jSObject.put("sharing", strArrSplit[3]);
                    jSObject.put("sampleRate", Integer.parseInt(strArrSplit[4]));
                    jSObject.put("burst", Integer.parseInt(strArrSplit[5]));
                    jSObject.put("bufferFrames", Integer.parseInt(strArrSplit[6]));
                    jSObject.put("attempt", Integer.parseInt(strArrSplit[7]));
                    ProblemReport.setEngine(Integer.parseInt(strArrSplit[4]), Integer.parseInt(strArrSplit[6]));
                    if (strArrSplit.length > 8 && strArrSplit[8].equals("1")) {
                        z = true;
                    }
                    jSObject.put("fellBack", z);
                } catch (Throwable unused4) {
                }
                jSObject.put("inputId", iIntValue2);
                jSObject.put("outputId", iIntValue3);
                jSObject.put("btMic", zRouteBluetoothMic);
                RouteDecision.Result resultLastRoute = NativeLive.lastRoute();
                if (resultLastRoute != null) {
                    jSObject.put("micWhy", resultLastRoute.why);
                    jSObject.put("micKind", resultLastRoute.inKind);
                    jSObject.put("phoneMicWired", resultLastRoute.phoneMicForWired());
                }
                jSObject.put("route", (Object) DDLivePlugin.routeObj(AudioRoute.query(DDLivePlugin.this.ctx())));
                pluginCall.resolve(jSObject);
            }
        }, "dd-start").start();
    }

    @PluginMethod
    public void nohead(PluginCall pluginCall) {
        ProblemReport.log("nohead");
        pluginCall.resolve();
    }

    @PluginMethod
    public void report(PluginCall pluginCall) {
        JSObject jSObject = new JSObject();
        jSObject.put("text", ProblemReport.text(ctx()));
        pluginCall.resolve(jSObject);
    }

    @PluginMethod
    public void devices(PluginCall pluginCall) {
        JSObject jSObject = new JSObject();
        jSObject.put("inputs", (Object) AudioRoute.devices(ctx(), true));
        jSObject.put("outputs", (Object) AudioRoute.devices(ctx(), false));
        jSObject.put("route", (Object) routeObj(AudioRoute.query(ctx())));
        pluginCall.resolve(jSObject);
    }

    @PluginMethod
    public void stop(PluginCall pluginCall) {
        NativeLive.stop();
        AudioRoute.clearCommRoute(ctx());
        DDLiveService.end(ctx());
        pluginCall.resolve();
    }

    private static float[] eqArray(JSONArray jSONArray) {
        float[] fArr = new float[5];
        if (jSONArray != null) {
            for (int i = 0; i < 5; i++) {
                fArr[i] = (float) jSONArray.optDouble(i, 0.0d);
            }
        }
        return fArr;
    }

    private void applyParams(JSObject jSObject) {
        if (jSObject == null) {
            return;
        }
        try {
            NativeLive.setParams((float) jSObject.optDouble("wet", 0.0d), (float) jSObject.optDouble("fb", 0.0d), (float) jSObject.optDouble("gate", 0.0d), (float) jSObject.optDouble("delaySec", 0.1d), (float) jSObject.optDouble("lpHz", 9000.0d), 0.0f, (float) jSObject.optDouble("lfoHz", 0.6d), jSObject.optBoolean("hold", false), jSObject.optBoolean("pp", false), jSObject.optBoolean("comp", false), (float) jSObject.optDouble("compThDb", -24.0d), (float) jSObject.optDouble("compRatio", 4.0d), (float) jSObject.optDouble("compMakeup", 1.0d), (float) jSObject.optDouble("rvMix", 0.0d), (float) jSObject.optDouble("rvSize", 0.5d), jSObject.optBoolean("nc", false), (float) jSObject.optDouble("ncDb", -52.5d), (float) jSObject.optDouble("wet2", 0.0d), (float) jSObject.optDouble("fb2", 0.0d), (float) jSObject.optDouble("delaySec2", 0.1d), (float) jSObject.optDouble("lpHz2", 9000.0d), 0.0f, eqArray(jSObject.optJSONArray("eq")), (float) jSObject.optDouble("inGain", 1.0d), (float) jSObject.optDouble("outGain", 1.0d));
        } catch (Throwable unused) {
        }
    }

    @PluginMethod
    public void setParams(PluginCall pluginCall) {
        applyParams(pluginCall.getData());
        pluginCall.resolve();
    }

    @PluginMethod
    public void setProtect(PluginCall pluginCall) {
        NativeLive.setProtect(pluginCall.getBoolean("on", true).booleanValue());
        pluginCall.resolve();
    }

    @PluginMethod
    public void status(PluginCall pluginCall) {
        JSObject jSObject = new JSObject();
        float[] fArrStatus = NativeLive.status();
        jSObject.put("running", NativeLive.running());
        jSObject.put("paused", DDLiveService.isPaused());
        jSObject.put("alive", DDLiveService.isAlive());
        jSObject.put("ev", lastEv);
        jSObject.put("reason", lastReason == null ? "" : lastReason);
        jSObject.put("evAt", lastEvAt);
        if (fArrStatus != null && fArrStatus.length >= 6) {
            jSObject.put("latencyMs", fArrStatus[0] < 0.0f ? -1.0d : Math.round(((double) fArrStatus[0]) * 10.0d) / 10.0d);
            jSObject.put("feedback", fArrStatus[1] > 0.5f);
            jSObject.put("notches", (int) fArrStatus[2]);
            jSObject.put("protectGain", fArrStatus[3]);
            jSObject.put("peak", fArrStatus[4]);
            jSObject.put("xruns", (int) fArrStatus[5]);
            if (fArrStatus.length >= 7) {
                jSObject.put("inSilentMs", (int) fArrStatus[6]);
            }
        }
        if (fArrStatus != null && fArrStatus.length >= 8) {
            jSObject.put("outPeak", fArrStatus[4]);
            jSObject.put("inPeak", fArrStatus[7]);
        }
        jSObject.put("route", (Object) routeObj(AudioRoute.query(ctx())));
        pluginCall.resolve(jSObject);
    }

    @PluginMethod
    public void setLang(PluginCall pluginCall) {
        try {
            ctx().getSharedPreferences("dd_native", 0).edit().putString("lang", pluginCall.getString("lang", "rur")).apply();
        } catch (Throwable unused) {
        }
        pluginCall.resolve();
    }

    @PluginMethod
    public void exitApp(PluginCall pluginCall) {
        NativeLive.stop();
        AudioRoute.clearCommRoute(ctx());
        DDLiveService.end(ctx());
        pluginCall.resolve();
        if (getActivity() != null) {
            getActivity().runOnUiThread(new Runnable() { // from class: com.mustafa.digitaldelay.DDLivePlugin.2
                @Override // java.lang.Runnable
                public void run() {
                    try {
                        DDLivePlugin.this.getActivity().finishAndRemoveTask();
                    } catch (Throwable unused) {
                        DDLivePlugin.this.getActivity().finish();
                    }
                }
            });
        }
    }

    @Override // com.getcapacitor.Plugin
    protected void handleOnDestroy() {
        NativeLive.stop();
        AudioRoute.clearCommRoute(ctx());
        DDLiveService.end(ctx());
        if (inst == this) {
            inst = null;
        }
    }
}
