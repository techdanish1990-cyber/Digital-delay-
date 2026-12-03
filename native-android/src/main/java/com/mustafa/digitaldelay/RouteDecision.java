package com.mustafa.digitaldelay;

/* JADX INFO: loaded from: classes.dex */
public final class RouteDecision {
    public static final int T_BLE_BROADCAST = 30;
    public static final int T_BLE_HEADSET = 26;
    public static final int T_BLE_SPEAKER = 27;
    public static final int T_BT_A2DP = 8;
    public static final int T_BT_SCO = 7;
    public static final int T_BUILTIN_MIC = 15;
    public static final int T_DOCK = 13;
    public static final int T_EARPIECE = 1;
    public static final int T_HEARING_AID = 23;
    public static final int T_LINE_ANALOG = 5;
    public static final int T_LINE_AUX = 19;
    public static final int T_SPEAKER = 2;
    public static final int T_TELEPHONY = 18;
    public static final int T_USB_ACCESSORY = 12;
    public static final int T_USB_DEVICE = 11;
    public static final int T_USB_HEADSET = 22;
    public static final int T_WIRED_HEADPHONES = 4;
    public static final int T_WIRED_HEADSET = 3;

    public static boolean builtinOutput(int i) {
        return i == 1 || i == 2 || i == 24 || i == 9 || i == 10 || i == 29 || i == 13 || i == 14 || i == 16 || i == 17 || i == 18 || i == 25 || i == 28;
    }

    public static final class Result {
        public int inId = 0;
        public int outId = 0;
        public String inKind = "default";
        public String outKind = "default";
        public String why = "auto";

        public boolean phoneMicForWired() {
            return this.why.startsWith("phone-mic");
        }
    }

    private RouteDecision() {
    }

    public static String kind(int i) {
        if (i == 15 || i == 2 || i == 18) {
            return "phone";
        }
        if (i == 7 || i == 8 || i == 23 || i == 26 || i == 27 || i == 30) {
            return "bluetooth";
        }
        if (i == 11 || i == 12 || i == 22) {
            return "usb";
        }
        if (i == 3 || i == 4 || i == 5 || i == 19 || i == 20) {
            return "wired";
        }
        return "other";
    }

    public static final class Flags {
        public boolean bluetooth;
        public boolean headsetMic;
        public boolean other;
        public boolean usb;
        public boolean wired;

        public boolean headset() {
            return this.bluetooth || this.wired || this.usb || this.other;
        }
    }

    public static Flags flags(int[] iArr, int[] iArr2, boolean z, boolean z2) {
        boolean z3;
        boolean z4;
        boolean z5;
        Flags flags = new Flags();
        if (iArr != null) {
            z3 = false;
            for (int i : iArr) {
                if (kind(i).equals("bluetooth")) {
                    flags.bluetooth = true;
                } else if (i == 3 || i == 4 || i == 5 || i == 19 || i == 20) {
                    flags.wired = true;
                } else if (i == 11 || i == 22) {
                    flags.usb = true;
                } else if (!builtinOutput(i)) {
                    flags.other = true;
                }
                z3 = true;
            }
        } else {
            z3 = false;
        }
        if (iArr2 != null) {
            boolean z6 = false;
            boolean z7 = false;
            for (int i2 : iArr2) {
                if (i2 == 3 || i2 == 4 || i2 == 5 || i2 == 19) {
                    flags.headsetMic = true;
                    z7 = true;
                } else if (i2 == 11 || i2 == 22) {
                    flags.headsetMic = true;
                    z6 = true;
                }
            }
            z4 = z7;
            z5 = z6;
        } else {
            z4 = false;
            z5 = false;
        }
        if (z3 && z4) {
            flags.wired = true;
        }
        if (z3 && z5) {
            flags.usb = true;
        }
        if (!z && !z2) {
            return flags;
        }
        flags.wired = true;
        return flags;
    }

    private static int indexOf(int[] iArr, int i) {
        if (iArr != null && i > 0) {
            for (int i2 = 0; i2 < iArr.length; i2++) {
                if (iArr[i2] == i) {
                    return i2;
                }
            }
        }
        return -1;
    }

    private static int firstKind(int[] iArr, int[] iArr2, String str) {
        if (iArr != null && iArr2 != null) {
            for (int i = 0; i < iArr.length && i < iArr2.length; i++) {
                if (kind(iArr2[i]).equals(str)) {
                    return i;
                }
            }
        }
        return -1;
    }

    private static int firstType(int[] iArr, int[] iArr2, int i) {
        if (iArr != null && iArr2 != null) {
            for (int i2 = 0; i2 < iArr.length && i2 < iArr2.length; i2++) {
                if (iArr2[i2] == i) {
                    return i2;
                }
            }
        }
        return -1;
    }

    public static Result decide(int[] iArr, int[] iArr2, int[] iArr3, int[] iArr4, int i, int i2, boolean z) {
        int iFirstType;
        Result result = new Result();
        int iIndexOf = indexOf(iArr3, i2);
        if (iIndexOf < 0) {
            if (firstKind(iArr3, iArr4, "bluetooth") >= 0) {
                iIndexOf = -1;
            } else {
                iIndexOf = firstType(iArr3, iArr4, 3);
                if (iIndexOf < 0) {
                    iIndexOf = firstType(iArr3, iArr4, 4);
                }
                if (iIndexOf < 0) {
                    iIndexOf = firstType(iArr3, iArr4, 22);
                }
                if (iIndexOf < 0) {
                    iIndexOf = firstType(iArr3, iArr4, 5);
                }
                if (iIndexOf < 0) {
                    iIndexOf = firstType(iArr3, iArr4, 19);
                }
                if (iIndexOf < 0) {
                    iIndexOf = firstType(iArr3, iArr4, 11);
                }
            }
        }
        if (iIndexOf >= 0) {
            result.outId = iArr3[iIndexOf];
            result.outKind = kind(iArr4[iIndexOf]);
        }
        int iIndexOf2 = indexOf(iArr, i);
        int iFirstType2 = firstType(iArr, iArr2, 15);
        if (z) {
            if (iFirstType2 >= 0) {
                result.inId = iArr[iFirstType2];
                result.inKind = "phone";
                result.why = "phone-mic-forced";
                return result;
            }
        } else {
            if (iIndexOf2 >= 0) {
                result.inId = iArr[iIndexOf2];
                result.inKind = kind(iArr2[iIndexOf2]);
                result.why = "chosen";
                return result;
            }
            if (result.outKind.equals("wired") || result.outKind.equals("usb")) {
                if (result.outKind.equals("wired")) {
                    iFirstType = firstType(iArr, iArr2, 3);
                    if (iFirstType < 0) {
                        iFirstType = firstType(iArr, iArr2, 5);
                    }
                    if (iFirstType < 0) {
                        iFirstType = firstType(iArr, iArr2, 19);
                    }
                } else {
                    iFirstType = firstType(iArr, iArr2, 22);
                    if (iFirstType < 0) {
                        iFirstType = firstType(iArr, iArr2, 11);
                    }
                }
                if (iFirstType >= 0) {
                    result.inId = iArr[iFirstType];
                    result.inKind = kind(iArr2[iFirstType]);
                    result.why = "headset-mic";
                    return result;
                }
                if (iFirstType2 >= 0) {
                    result.inId = iArr[iFirstType2];
                    result.inKind = "phone";
                    result.why = result.outKind.equals("usb") ? "phone-mic-usb" : "phone-mic-wired";
                }
            }
        }
        return result;
    }
}
