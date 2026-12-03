package com.mustafa.digitaldelay;

import android.content.Context;
import android.os.Build;
import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStreamReader;
import java.io.OutputStreamWriter;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;

/* JADX INFO: loaded from: classes.dex */
final class ProblemReport {
    private static final String FILE = "problem-report.txt";
    private static final int MAX_LINES = 20;
    private static volatile Context app;
    private static volatile int lastBuf;
    private static volatile int lastSr;

    private ProblemReport() {
    }

    static void init(Context context) {
        if (context != null) {
            app = context.getApplicationContext();
        }
    }

    static void setEngine(int i, int i2) {
        lastSr = i;
        lastBuf = i2;
    }

    static synchronized void log(String str) {
        Context context = app;
        if (context == null) {
            return;
        }
        try {
            String str2 = new SimpleDateFormat("yyyy-MM-dd HH:mm:ss", Locale.US).format(new Date()) + " | reason=" + clean(str) + " | model=" + clean(Build.MANUFACTURER + " " + Build.MODEL) + " | android=" + Build.VERSION.RELEASE + " (API " + Build.VERSION.SDK_INT + ") | sampleRate=" + lastSr + " | bufferFrames=" + lastBuf + " | app=" + appVersion(context);
            if ("nohead".equals(str)) {
                AudioRoute audioRouteQuery = AudioRoute.query(context);
                str2 = str2 + " | outTypes=" + clean(audioRouteQuery.outTypes) + " | inTypes=" + clean(audioRouteQuery.inTypes);
            }
            List<String> list = read(context);
            list.add(str2);
            while (list.size() > 20) {
                list.remove(0);
            }
            write(context, list);
        } catch (Throwable unused) {
        }
    }

    static String text(Context context) {
        StringBuilder sb = new StringBuilder();
        try {
            Iterator<String> it = read(context).iterator();
            while (it.hasNext()) {
                sb.append(it.next());
                sb.append('\n');
            }
        } catch (Throwable unused) {
        }
        return sb.toString();
    }

    private static String appVersion(Context context) {
        try {
            return context.getPackageManager().getPackageInfo(context.getPackageName(), 0).versionName;
        } catch (Throwable unused) {
            return "?";
        }
    }

    private static String clean(String str) {
        return str == null ? "" : str.replace('\n', ' ').replace('\r', ' ').replace('|', '/');
    }

    private static List<String> read(Context context) {
        ArrayList arrayList = new ArrayList();
        File file = new File(context.getFilesDir(), FILE);
        if (file.exists()) {
            try {
                BufferedReader bufferedReader = new BufferedReader(new InputStreamReader(new FileInputStream(file), StandardCharsets.UTF_8));
                while (true) {
                    try {
                        String line = bufferedReader.readLine();
                        if (line == null) {
                            bufferedReader.close();
                            return arrayList;
                        }
                        if (line.length() > 0) {
                            arrayList.add(line);
                        }
                    } finally {
                    }
                }
            } catch (Throwable unused) {
            }
        }
        return arrayList;
    }

    private static void write(Context context, List<String> list) throws Exception {
        OutputStreamWriter outputStreamWriter = new OutputStreamWriter(new FileOutputStream(new File(context.getFilesDir(), FILE), false), StandardCharsets.UTF_8);
        try {
            Iterator<String> it = list.iterator();
            while (it.hasNext()) {
                outputStreamWriter.write(it.next() + "\n");
            }
            outputStreamWriter.close();
        } catch (Throwable th) {
            try {
                outputStreamWriter.close();
            } catch (Throwable th2) {
                th.addSuppressed(th2);
            }
            throw th;
        }
    }
}
