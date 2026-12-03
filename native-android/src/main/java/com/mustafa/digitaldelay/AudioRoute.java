package com.mustafa.digitaldelay;

import android.content.Context;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.os.Build;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.mustafa.digitaldelay.RouteDecision;
import java.util.Iterator;
/* JADX INFO: loaded from: classes.dex */
public final class AudioRoute {
    private static volatile boolean commActive = false;
    public boolean bluetooth;
    public boolean headsetMic;
    public boolean other;
    public boolean usb;
    public boolean wired;
    public boolean speaker = true;
    public String outTypes = "";
    public String inTypes = "";

    public boolean headset() {
        return this.wired || this.usb || this.bluetooth || this.other;
    }

    public String key() {
        StringBuilder sb = new StringBuilder();
        sb.append(this.bluetooth ? "b" : "");
        sb.append(this.wired ? "w" : "");
        sb.append(this.usb ? "u" : "");
        sb.append(this.other ? "o" : "");
        sb.append(this.headsetMic ? "m" : "");
        return sb.toString();
    }

    /* JADX WARN: Removed duplicated region for block: B:25:0x006a  */
    /*
        Code decompiled incorrectly, please refer to instructions dump.
        To view partially-correct add '--show-bad-code' argument
    */
    public static AudioRoute query(Context context) {
        AudioRoute route = new AudioRoute();
        try {
            AudioManager am = (AudioManager) context.getSystemService(Context.AUDIO_SERVICE);
            if (am == null) return route;
            int[] outputs = null, inputs = null;
            boolean legacyBluetooth = false;
            if (Build.VERSION.SDK_INT >= 23) {
                outputs = typesOf(am.getDevices(AudioManager.GET_DEVICES_OUTPUTS));
                inputs = typesOf(am.getDevices(AudioManager.GET_DEVICES_INPUTS));
                route.outTypes = joined(outputs);
                route.inTypes = joined(inputs);
            } else {
                legacyBluetooth = am.isBluetoothA2dpOn() || am.isBluetoothScoOn();
            }
            boolean wiredOn = false;
            try { wiredOn = am.isWiredHeadsetOn(); } catch (Throwable ignored) {}
            boolean plugged = false;
            try {
                android.content.Intent intent = context.registerReceiver(null,
                    new android.content.IntentFilter("android.intent.action.HEADSET_PLUG"));
                plugged = intent != null && intent.getIntExtra("state", 0) == 1;
            } catch (Throwable ignored) {}
            RouteDecision.Flags flags = RouteDecision.flags(outputs, inputs, plugged, wiredOn);
            route.bluetooth = flags.bluetooth || legacyBluetooth;
            route.wired = flags.wired;
            route.usb = flags.usb;
            route.other = flags.other;
            route.headsetMic = flags.headsetMic;
            route.speaker = !route.headset();
        } catch (Throwable ignored) {}
        return route;
    }

    private static int[] typesOf(AudioDeviceInfo[] audioDeviceInfoArr) {
        if (audioDeviceInfoArr == null) {
            return null;
        }
        int[] iArr = new int[audioDeviceInfoArr.length];
        for (int i = 0; i < audioDeviceInfoArr.length; i++) {
            iArr[i] = audioDeviceInfoArr[i].getType();
        }
        return iArr;
    }

    private static String joined(int[] iArr) {
        if (iArr == null) {
            return "";
        }
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < iArr.length; i++) {
            if (i > 0) {
                sb.append(',');
            }
            sb.append(iArr[i]);
        }
        return sb.toString();
    }

    static String kind(int i) {
        return RouteDecision.kind(i);
    }

    public static RouteDecision.Result resolve(Context context, int i, int i2, boolean z) {
        int i3 = i;
        int i4 = i2;
        AudioManager audioManager = null;
        try {
            audioManager = (AudioManager) context.getSystemService("audio");
        } catch (Throwable unused) {
            i3 = i;
            i4 = i2;
        }
        try {
            if (audioManager == null || Build.VERSION.SDK_INT < 23) {
                throw new IllegalStateException("no devices api");
            }
            AudioDeviceInfo[] devices = audioManager.getDevices(1);
            AudioDeviceInfo[] devices2 = audioManager.getDevices(2);
            int[] iArr = new int[devices.length];
            int[] iArr2 = new int[devices.length];
            int[] iArr3 = new int[devices2.length];
            int[] iArr4 = new int[devices2.length];
            for (int i5 = 0; i5 < devices.length; i5++) {
                try {
                    iArr[i5] = devices[i5].getId();
                    iArr2[i5] = devices[i5].getType();
                } catch (Throwable unused2) {
                    i3 = i;
                    i4 = i2;
                }
            }
            for (int i6 = 0; i6 < devices2.length; i6++) {
                iArr3[i6] = devices2[i6].getId();
                iArr4[i6] = devices2[i6].getType();
            }
            return RouteDecision.decide(iArr, iArr2, iArr3, iArr4, i, i2, z);
        } catch (Throwable unused3) {
        }
        RouteDecision.Result result = new RouteDecision.Result();
        result.inId = Math.max(0, i3);
        result.outId = Math.max(0, i4);
        result.why = (result.inId > 0 || result.outId > 0) ? "chosen" : "auto";
        return result;
    }

    public static JSArray devices(Context context, boolean z) {
        JSArray jSArray = new JSArray();
        try {
            AudioManager audioManager = (AudioManager) context.getSystemService("audio");
            if (audioManager != null && Build.VERSION.SDK_INT >= 23) {
                for (AudioDeviceInfo audioDeviceInfo : audioManager.getDevices(z ? 1 : 2)) {
                    int type = audioDeviceInfo.getType();
                    if (type != 1 && type != 25 && type != 13) {
                        String strKind = kind(type);
                        if (!strKind.equals("other") || z) {
                            JSObject jSObject = new JSObject();
                            jSObject.put("id", audioDeviceInfo.getId());
                            jSObject.put("kind", strKind);
                            jSObject.put("type", type);
                            CharSequence productName = audioDeviceInfo.getProductName();
                            jSObject.put("name", productName == null ? "" : productName.toString());
                            jSArray.put(jSObject);
                        }
                    }
                }
            }
        } catch (Throwable unused) {
        }
        return jSArray;
    }

    public static AudioDeviceInfo find(Context context, int i, boolean z) {
        AudioManager audioManager;
        if (i > 0) {
            try {
                if (Build.VERSION.SDK_INT < 23 || (audioManager = (AudioManager) context.getSystemService("audio")) == null) {
                    return null;
                }
                for (AudioDeviceInfo audioDeviceInfo : audioManager.getDevices(z ? 1 : 2)) {
                    if (audioDeviceInfo.getId() == i) {
                        return audioDeviceInfo;
                    }
                }
            } catch (Throwable unused) {
            }
        }
        return null;
    }

    public static boolean routeBluetoothMic(Context context, int i) {
        AudioManager audioManager;
        try {
            AudioDeviceInfo audioDeviceInfoFind = find(context, i, true);
            if (audioDeviceInfoFind == null || !kind(audioDeviceInfoFind.getType()).equals("bluetooth") || (audioManager = (AudioManager) context.getSystemService("audio")) == null) {
                return false;
            }
            audioManager.setMode(3);
            if (Build.VERSION.SDK_INT >= 31) {
                Iterator it = audioManager.getAvailableCommunicationDevices().iterator();
                while (it.hasNext()) {
                    AudioDeviceInfo audioDeviceInfoM = (AudioDeviceInfo) it.next();
                    if (audioDeviceInfoM.getId() == audioDeviceInfoFind.getId() || (audioDeviceInfoM.getType() == audioDeviceInfoFind.getType() && audioDeviceInfoM.getAddress().equals(audioDeviceInfoFind.getAddress()))) {
                        commActive = audioManager.setCommunicationDevice(audioDeviceInfoM);
                        return commActive;
                    }
                }
                return false;
            }
            audioManager.startBluetoothSco();
            audioManager.setBluetoothScoOn(true);
            commActive = true;
            return true;
        } catch (Throwable unused) {
        }
        return false;
    }

    public static void clearCommRoute(Context context) {
        if (commActive) {
            commActive = false;
            try {
                AudioManager audioManager = (AudioManager) context.getSystemService("audio");
                if (audioManager == null) {
                    return;
                }
                if (Build.VERSION.SDK_INT >= 31) {
                    audioManager.clearCommunicationDevice();
                } else {
                    audioManager.setBluetoothScoOn(false);
                    audioManager.stopBluetoothSco();
                }
                audioManager.setMode(0);
            } catch (Throwable unused) {
            }
        }
    }

    public static boolean hasFeature(Context context, String str) {
        try {
            return context.getPackageManager().hasSystemFeature(str);
        } catch (Throwable unused) {
            return false;
        }
    }

    public static String property(Context context, String str) {
        try {
            AudioManager audioManager = (AudioManager) context.getSystemService("audio");
            if (audioManager == null) {
                return null;
            }
            return audioManager.getProperty(str);
        } catch (Throwable unused) {
            return null;
        }
    }
}
