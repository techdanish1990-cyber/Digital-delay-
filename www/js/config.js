/* Build setting (sirf browser / test ke liye).
   Android app me asli switch native BuildConfig.PAYWALL_ENABLED hai (direct APK = false, Play Store bundle = true);
   is file ki value Android me ignore hoti hai. Default: paywall band. */
window.DD_CONFIG = window.DD_CONFIG || { paywall: false };
