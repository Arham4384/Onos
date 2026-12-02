# ONOS BY MIRIK LIFE SCIENCES — Android APK Project

This directory contains the native Android (`com.mirik.onos`) APK wrapper configured for **ONOS BY MIRIK LIFE SCIENCES**, supporting:

- Full-screen Android shell with ONOS launcher icon
- Runtime **GPS location** permissions for visit capture
- Runtime **Camera & photo upload** support (`FileProvider`)
- Direct handoff to **WhatsApp**, **Google Maps**, and phone dialer

## Option 1: Build APK locally in Android Studio / CLI

1. Open the `android-apk` folder in **Android Studio** (or install JDK 17 + Android SDK 34).
2. If you self-host the web app at a custom domain, update `app_url` inside `app/src/main/res/values/strings.xml`.
3. Build the installable APK:

```bash
gradle assembleDebug
```

Output APK path:

```text
app/build/outputs/apk/debug/app-debug.apk
```

Copy `app-debug.apk` onto any Android 8.0+ phone and tap to install.

## Option 2: Automated GitHub Actions APK Build

A ready-to-run workflow is included at `.github/workflows/build-android-apk.yml`.
Push this repository to GitHub and trigger the **Build Android APK** workflow under **Actions** to download `onos-by-mirik-life-sciences.apk`.
