package com.mustafa.digitaldelay;

import android.content.Context;
import com.getcapacitor.JSObject;
import com.mustafa.digitaldelay.RouteDecision;

/* JADX INFO: loaded from: classes.dex */
public final class NativeLive {
    private static volatile Context appCtx = null;
    private static volatile boolean forceBuiltin = false;
    private static volatile RouteDecision.Result last = null;
    private static volatile int lastMode = 0;
    private static volatile int lastSr = 0;
    private static boolean loaded = false;
    private static volatile int selIn;
    private static volatile int selOut;

    private static native void nInitRoute();

    private static native boolean nRunning();

    private static native void nSetParams(float f, float f2, float f3, float f4, float f5, float f6, float f7, boolean z, boolean z2, boolean z3, float f8, float f9, float f10, float f11, float f12, boolean z4, float f13, float f14, float f15, float f16, float f17, float f18, float f19, float f20, float f21, float f22, float f23, float f24, float f25);

    private static native void nSetProtect(boolean z);

    private static native boolean nSkipPreset();

    private static native String nStart(int i, int i2, int i3, int i4);

    private static native float[] nStatus();

    private static native void nStop();

    static {
        try {
            System.loadLibrary("ddlive");
            loaded = true;
            nInitRoute();
        } catch (Throwable unused) {
            loaded = false;
        }
        selIn = 0;
        selOut = 0;
        appCtx = null;
        forceBuiltin = false;
        last = null;
        lastMode = 0;
        lastSr = 0;
    }

    private NativeLive() {
    }

    public static boolean available() {
        return loaded;
    }

    public static void setDevices(int i, int i2) {
        selIn = Math.max(0, i);
        selOut = Math.max(0, i2);
        forceBuiltin = false;
    }

    public static void clearForce() {
        forceBuiltin = false;
    }

    public static void init(Context context) {
        if (context != null) {
            appCtx = context.getApplicationContext();
        }
    }

    public static RouteDecision.Result lastRoute() {
        return last;
    }

    public static synchronized String fallbackToPhoneMic(int i) {
        RouteDecision.Result result = last;
        if (loaded && result != null) {
            if (nSkipPreset()) {
                return start(i, 0);
            }
            if (!forceBuiltin && (result.inKind.equals("wired") || result.inKind.equals("usb"))) {
                forceBuiltin = true;
                return start(i, 0);
            }
            return null;
        }
        return null;
    }

    public static int inputSilentMs() {
        float[] fArrStatus = status();
        if (fArrStatus == null || fArrStatus.length < 7) {
            return 0;
        }
        return (int) fArrStatus[6];
    }

    public static int selectedIn() {
        return selIn;
    }

    public static synchronized String start(int i, int i2) {
        if (!loaded) {
            return "err|0";
        }
        lastMode = i;
        lastSr = i2;
        int i3 = selIn;
        int i4 = selOut;
        try {
            if (appCtx != null) {
                RouteDecision.Result resultResolve = AudioRoute.resolve(appCtx, selIn, selOut, forceBuiltin);
                int i5 = resultResolve.inId;
                int i6 = resultResolve.outId;
                last = resultResolve;
                i3 = i5;
                i4 = i6;
            } else {
                last = null;
            }
        } catch (Throwable unused) {
            i3 = selIn;
            i4 = selOut;
            last = null;
        }
        try {
            return nStart(i, i2, i3, i4);
        } catch (Throwable unused2) {
            return "err|9";
        }
    }

    public static void onRouteLost() {
        String strStart;
        try {
            synchronized (NativeLive.class) {
                strStart = start(lastMode, lastSr);
            }
        } catch (Throwable unused) {
            strStart = "err|9";
        }
        boolean z = strStart != null && strStart.startsWith("ok");
        JSObject jSObject = new JSObject();
        if (z) {
            jSObject.put("reason", "reopened");
            DDLivePlugin.emit("route", jSObject);
            return;
        }
        jSObject.put("reason", "restartfail");
        DDLivePlugin.emit("stopped", jSObject);
        try {
            if (appCtx != null) {
                DDLiveService.end(appCtx);
            }
        } catch (Throwable unused2) {
        }
    }

    public static synchronized void stop() {
        if (loaded) {
            try {
                nStop();
            } catch (Throwable unused) {
            }
        }
    }

    public static void setParams(float f, float f2, float f3, float f4, float f5, float f6, float f7, boolean z, boolean z2, boolean z3, float f8, float f9, float f10, float f11, float f12, boolean z4, float f13, float f14, float f15, float f16, float f17, float f18, float[] fArr, float f19, float f20) {
        if (loaded) {
            try {
                nSetParams(f, f2, f3, f4, f5, f6, f7, z, z2, z3, f8, f9, f10, f11, f12, z4, f13, f14, f15, f16, f17, f18, fArr[0], fArr[1], fArr[2], fArr[3], fArr[4], f19, f20);
            } catch (Throwable unused) {
            }
        }
    }

    public static void setProtect(boolean z) {
        if (loaded) {
            try {
                nSetProtect(z);
            } catch (Throwable unused) {
            }
        }
    }

    public static boolean running() {
        if (!loaded) {
            return false;
        }
        try {
            return nRunning();
        } catch (Throwable unused) {
            return false;
        }
    }

    public static float[] status() {
        if (!loaded) {
            return null;
        }
        try {
            return nStatus();
        } catch (Throwable unused) {
            return null;
        }
    }
}
