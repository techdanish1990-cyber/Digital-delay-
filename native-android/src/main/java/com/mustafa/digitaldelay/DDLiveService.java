package com.mustafa.digitaldelay;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.AudioDeviceCallback;
import android.media.AudioDeviceInfo;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;

import com.getcapacitor.JSObject;

/* JADX INFO: loaded from: classes.dex */
public class DDLiveService extends Service {
    public static final String ACTION_START = "com.mustafa.digitaldelay.LIVE_START";
    public static final String ACTION_STOP = "com.mustafa.digitaldelay.LIVE_STOP";
    private static final String CHANNEL = "dd_live";
    private static final int NOTIF_ID = 4711;
    private static volatile boolean alive = false;
    private static volatile int lastMode = 0;
    static volatile boolean pausedByFocus = false;
    private static volatile String stopLabel = "Stop";
    private static volatile String text = "Live chal raha hai";
    private static volatile String title = "Digital Delay";
    private AudioManager am;
    private AudioDeviceCallback devCb;
    private AudioManager.OnAudioFocusChangeListener focusListener;
    private AudioFocusRequest focusReq;
    private PowerManager.WakeLock wakeLock;
    private final Handler h = new Handler(Looper.getMainLooper());
    private String lastRoute = "";
    private final Runnable routeRestart = new Runnable() { // from class: com.mustafa.digitaldelay.DDLiveService.1
        @Override // java.lang.Runnable
        public void run() {
            if (!NativeLive.running() || DDLiveService.pausedByFocus) {
                return;
            }
            new Thread(new Runnable() { // from class: com.mustafa.digitaldelay.DDLiveService.1.1
                @Override // java.lang.Runnable
                public void run() {
                    NativeLive.start(DDLiveService.lastMode, 0);
                }
            }, "dd-route").start();
        }
    };
    private final Runnable micWatch = new Runnable() { // from class: com.mustafa.digitaldelay.DDLiveService.2
        @Override // java.lang.Runnable
        public void run() {
            if (DDLiveService.alive) {
                if (NativeLive.running() && !DDLiveService.pausedByFocus && NativeLive.inputSilentMs() >= 3000) {
                    new Thread(new Runnable() { // from class: com.mustafa.digitaldelay.DDLiveService.2.1
                        @Override // java.lang.Runnable
                        public void run() {
                            String strFallbackToPhoneMic = NativeLive.fallbackToPhoneMic(DDLiveService.lastMode);
                            if (strFallbackToPhoneMic != null) {
                                DDLivePlugin.emit("route", DDLiveService.this.reason(strFallbackToPhoneMic.startsWith("ok") ? "mic-fallback" : "mic-fallback-failed"));
                            }
                        }
                    }, "dd-micfb").start();
                }
                DDLiveService.this.h.postDelayed(this, 1000L);
            }
        }
    };

    @Override // android.app.Service
    public IBinder onBind(Intent intent) {
        return null;
    }

    static boolean isPaused() {
        return pausedByFocus;
    }

    public static void setMode(int i) {
        lastMode = i;
    }

    public static void setTexts(String str, String str2, String str3) {
        if (str != null && str.length() > 0) {
            title = str;
        }
        if (str2 != null && str2.length() > 0) {
            text = str2;
        }
        if (str3 == null || str3.length() <= 0) {
            return;
        }
        stopLabel = str3;
    }

    public static boolean isAlive() {
        return alive;
    }

    public static void begin(Context context) {
        try {
            Intent action = new Intent(context, (Class<?>) DDLiveService.class).setAction(ACTION_START);
            if (Build.VERSION.SDK_INT >= 26) {
                context.startForegroundService(action);
            } else {
                context.startService(action);
            }
        } catch (Throwable unused) {
        }
    }

    public static void end(Context context) {
        try {
            context.stopService(new Intent(context, (Class<?>) DDLiveService.class));
        } catch (Throwable unused) {
        }
    }

    @Override // android.app.Service
    public void onCreate() {
        super.onCreate();
        this.am = (AudioManager) getSystemService("audio");
    }

    @Override // android.app.Service
    public int onStartCommand(Intent intent, int i, int i2) {
        if (ACTION_STOP.equals(intent == null ? null : intent.getAction())) {
            NativeLive.stop();
            AudioRoute.clearCommRoute(this);
            DDLivePlugin.emit("stopped", reason("notification"));
            shutdown();
            return 2;
        }
        try {
            try {
                Notification notificationBuildNotification = buildNotification();
                if (Build.VERSION.SDK_INT >= 30) {
                    ServiceCompat.startForeground(this, NOTIF_ID, notificationBuildNotification, 128);
                } else {
                    startForeground(NOTIF_ID, notificationBuildNotification);
                }
            } catch (Throwable unused) {
                alive = false;
                try {
                    stopSelf();
                } catch (Throwable unused2) {
                }
                return 2;
            }
        } catch (Throwable unused3) {
            startForeground(NOTIF_ID, buildNotification());
        }
        alive = true;
        acquireWake();
        requestFocus();
        registerRoute();
        this.h.removeCallbacks(this.micWatch);
        this.h.postDelayed(this.micWatch, 4000L);
        return 2;
    }

    /* JADX INFO: Access modifiers changed from: private */
    public JSObject reason(String str) {
        JSObject jSObject = new JSObject();
        jSObject.put("reason", str);
        return jSObject;
    }

    private Notification buildNotification() {
        NotificationManager notificationManager;
        if (Build.VERSION.SDK_INT >= 26 && (notificationManager = (NotificationManager) getSystemService("notification")) != null && notificationManager.getNotificationChannel(CHANNEL) == null) {
            NotificationChannel notificationChannelM = new NotificationChannel(CHANNEL, "Digital Delay live", NotificationManager.IMPORTANCE_LOW);
            notificationChannelM.setShowBadge(false);
            notificationManager.createNotificationChannel(notificationChannelM);
        }
        int i = Build.VERSION.SDK_INT >= 23 ? 201326592 : 134217728;
        Intent launchIntent = getPackageManager().getLaunchIntentForPackage(getPackageName());
        PendingIntent activity = launchIntent == null ? null : PendingIntent.getActivity(this, 1, launchIntent.setFlags(603979776), i);
        Intent action = new Intent(this, (Class<?>) DDLiveService.class).setAction(ACTION_STOP);
        return new NotificationCompat.Builder(this, CHANNEL).setSmallIcon(android.R.drawable.ic_media_play).setContentTitle(title).setContentText(text).setOngoing(true).setOnlyAlertOnce(true).setPriority(-1).setCategory(NotificationCompat.CATEGORY_SERVICE).setContentIntent(activity).addAction(0, stopLabel, Build.VERSION.SDK_INT >= 26 ? PendingIntent.getForegroundService(this, 2, action, i) : PendingIntent.getService(this, 2, action, i)).build();
    }

    private void requestFocus() {
        if (this.am == null) {
            return;
        }
        this.focusListener = new AudioManager.OnAudioFocusChangeListener() { // from class: com.mustafa.digitaldelay.DDLiveService.3
            @Override // android.media.AudioManager.OnAudioFocusChangeListener
            public void onAudioFocusChange(int i) {
                if (i == -2) {
                    return;
                }
                if (i == -1) {
                    if (DDLiveService.pausedByFocus) {
                        DDLiveService.this.resumeFromFocus();
                    }
                } else if (i == 1 && DDLiveService.pausedByFocus) {
                    DDLiveService.this.resumeFromFocus();
                }
            }
        };
        try {
            if (Build.VERSION.SDK_INT >= 26) {
                AudioAttributes audioAttributesBuild = new AudioAttributes.Builder().setUsage(1).setContentType(2).build();
                AudioFocusRequest audioFocusRequestBuild = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN).setAudioAttributes(audioAttributesBuild).setOnAudioFocusChangeListener(this.focusListener).build();
                this.focusReq = audioFocusRequestBuild;
                this.am.requestAudioFocus(audioFocusRequestBuild);
                return;
            }
            this.am.requestAudioFocus(this.focusListener, 3, 1);
        } catch (Throwable unused) {
        }
    }

    /* JADX INFO: Access modifiers changed from: private */
    public void resumeFromFocus() {
        pausedByFocus = false;
        new Thread(new Runnable() { // from class: com.mustafa.digitaldelay.DDLiveService.4
            @Override // java.lang.Runnable
            public void run() {
                String strStart = NativeLive.start(DDLiveService.lastMode, 0);
                DDLivePlugin.emit(strStart.startsWith("ok") ? "focus" : "stopped", DDLiveService.this.reason(strStart.startsWith("ok") ? "resumed" : "resume-failed"));
            }
        }, "dd-resume").start();
    }

    private void abandonFocus() {
        if (this.am == null) {
            return;
        }
        try {
            if (Build.VERSION.SDK_INT >= 26) {
                AudioFocusRequest audioFocusRequest = this.focusReq;
                if (audioFocusRequest != null) {
                    this.am.abandonAudioFocusRequest(audioFocusRequest);
                    return;
                }
                return;
            }
            AudioManager.OnAudioFocusChangeListener onAudioFocusChangeListener = this.focusListener;
            if (onAudioFocusChangeListener != null) {
                this.am.abandonAudioFocus(onAudioFocusChangeListener);
            }
        } catch (Throwable unused) {
        }
    }

    private void registerRoute() {
        this.lastRoute = AudioRoute.query(this).key();
        if (Build.VERSION.SDK_INT < 23 || this.am == null || this.devCb != null) {
            return;
        }
        AudioDeviceCallback audioDeviceCallback = new AudioDeviceCallback() { // from class: com.mustafa.digitaldelay.DDLiveService.5
            public void onAudioDevicesAdded(AudioDeviceInfo[] audioDeviceInfoArr) {
                DDLiveService.this.routeChanged();
            }

            public void onAudioDevicesRemoved(AudioDeviceInfo[] audioDeviceInfoArr) {
                DDLiveService.this.routeChanged();
            }
        };
        this.devCb = audioDeviceCallback;
        try {
            this.am.registerAudioDeviceCallback(audioDeviceCallback, this.h);
        } catch (Throwable unused) {
            this.devCb = null;
        }
    }

    /* JADX INFO: Access modifiers changed from: private */
    public void routeChanged() {
        AudioRoute audioRouteQuery = AudioRoute.query(this);
        DDLivePlugin.emit("route", DDLivePlugin.routeObj(audioRouteQuery));
        if (!audioRouteQuery.headset() && NativeLive.running()) {
            NativeLive.stop();
            AudioRoute.clearCommRoute(this);
            DDLivePlugin.emit("stopped", reason("nohead"));
            shutdown();
            return;
        }
        if (!audioRouteQuery.bluetooth) {
            AudioRoute.clearCommRoute(this);
        }
        if (audioRouteQuery.key().equals(this.lastRoute)) {
            return;
        }
        this.lastRoute = audioRouteQuery.key();
        NativeLive.clearForce();
        this.h.removeCallbacks(this.routeRestart);
        this.h.postDelayed(this.routeRestart, 350L);
    }

    private void acquireWake() {
        try {
            if (this.wakeLock == null) {
                PowerManager powerManager = (PowerManager) getSystemService("power");
                if (powerManager != null) {
                    this.wakeLock = powerManager.newWakeLock(1, "DigitalDelay:live");
                }
                PowerManager.WakeLock wakeLock = this.wakeLock;
                if (wakeLock != null) {
                    wakeLock.setReferenceCounted(false);
                }
            }
            PowerManager.WakeLock wakeLock2 = this.wakeLock;
            if (wakeLock2 == null || wakeLock2.isHeld()) {
                return;
            }
            this.wakeLock.acquire();
        } catch (Throwable unused) {
        }
    }

    private void releaseWake() {
        try {
            PowerManager.WakeLock wakeLock = this.wakeLock;
            if (wakeLock == null || !wakeLock.isHeld()) {
                return;
            }
            this.wakeLock.release();
        } catch (Throwable unused) {
        }
    }

    private void shutdown() {
        AudioManager audioManager;
        AudioDeviceCallback audioDeviceCallback;
        alive = false;
        this.h.removeCallbacks(this.routeRestart);
        this.h.removeCallbacks(this.micWatch);
        if (Build.VERSION.SDK_INT >= 23 && (audioManager = this.am) != null && (audioDeviceCallback = this.devCb) != null) {
            try {
                audioManager.unregisterAudioDeviceCallback(audioDeviceCallback);
            } catch (Throwable unused) {
            }
            this.devCb = null;
        }
        abandonFocus();
        releaseWake();
        try {
            stopForeground(true);
        } catch (Throwable unused2) {
        }
        stopSelf();
    }

    @Override // android.app.Service
    public void onDestroy() {
        AudioManager audioManager;
        AudioDeviceCallback audioDeviceCallback;
        alive = false;
        this.h.removeCallbacksAndMessages(null);
        if (Build.VERSION.SDK_INT >= 23 && (audioManager = this.am) != null && (audioDeviceCallback = this.devCb) != null) {
            try {
                audioManager.unregisterAudioDeviceCallback(audioDeviceCallback);
            } catch (Throwable unused) {
            }
            this.devCb = null;
        }
        abandonFocus();
        releaseWake();
        super.onDestroy();
    }

    @Override // android.app.Service
    public void onTaskRemoved(Intent intent) {
        NativeLive.stop();
        AudioRoute.clearCommRoute(this);
        shutdown();
        super.onTaskRemoved(intent);
    }
}
