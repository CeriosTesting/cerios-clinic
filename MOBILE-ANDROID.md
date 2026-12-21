# Android

This guide covers setup, development, prebuilt APKs, and publishing for the patient mobile app on Android.

See [MOBILE.md](MOBILE.md) for shared commands, environment profiles, prebuilt artifact behavior, and publishing.

## Prerequisites

Install Node.js 24, pnpm, JDK 21, and Android Studio.

Enable Corepack for the repository-pinned pnpm version:

```bash
corepack enable
```

Verify Java:

```bash
java -version
```

In Android Studio's SDK Manager, install:

- Android SDK Platform and Build-Tools matching `compileSdkVersion` and `buildToolsVersion` in `apps/patient-mobile/android/build.gradle`
- The NDK version specified in `apps/patient-mobile/android/build.gradle`
- Android Emulator

Set `ANDROID_HOME` to the Android SDK location. Android Studio usually configures this automatically.

## Download a prebuilt APK

1. Download the latest `cerios-patient-mobile-*.apk` from the [Releases page](https://github.com/CeriosTesting/cerios-clinic/releases).
2. Transfer the APK to the Android device.
3. Open the APK and allow installation from unknown sources if prompted.
4. Open **Cerios Patient** and sign in.

The APK uses the Android emulator addresses by default, so it cannot reach host services on a physical device unless the backend is network accessible and the app was built with the LAN profile.

## Set up the development environment

From the monorepo root:

```bash
pnpm run mobile:android:setup
```

This installs workspace and app dependencies, configures the Android SDK, and creates native Gradle configuration.

To regenerate the SDK configuration separately:

```bash
node apps/patient-mobile/setup-android.mjs
```

This writes `apps/patient-mobile/android/local.properties`. It may also configure a compatible Android Studio JBR for a system JDK newer than 21.

## Configure the backend profile

For an Android emulator:

```bash
pnpm run mobile:env:emulator
```

For a physical device on the local network:

```bash
pnpm run mobile:env:lan
```

Override the detected LAN address when needed:

```bash
pnpm run mobile:env:lan -- --ip=192.168.1.42
```

Verify that Docker services are running and that the device can reach the selected address.

## Set up a target

### Android Emulator

1. Open Android Studio.
2. Open **Virtual Device Manager**.
3. Create or select a phone image.
4. Start the emulator and wait for it to boot.

### Physical device

1. Enable Developer Options by tapping **Build number** seven times.
2. Enable **USB Debugging**.
3. Connect the device and accept the debugging prompt.
4. Verify the connection:

   ```bash
   adb devices
   ```

## Build and run

Run commands from the monorepo root.

For an emulator:

```bash
pnpm run mobile:android:run:local
```

For a physical device using the LAN profile:

```bash
pnpm run mobile:android:build:install
```

To build a standalone simulator APK without changing `.env`:

```bash
pnpm run mobile:android:build:configured
```

To clean Android caches and rebuild:

```bash
pnpm run mobile:android:build:clean
```

Do not run Gradle clean or build commands concurrently with Android Studio builds.

## Publishing

On GitHub, open **Actions > Release Patient Mobile Apps**, select **Run workflow**, and choose the branch or tag to release. The workflow builds the Android APK and iOS simulator app, creates the matching version tag if necessary, and publishes both artifacts to a GitHub Release.

The version comes from the root `package.json`. An existing matching tag must point to the selected commit. See [MOBILE.md](MOBILE.md#publishing) for command-line publishing.

## Android Studio

1. Open `apps/patient-mobile/android` in Android Studio.
2. Wait for Gradle sync.
3. Select an emulator or physical device.
4. Choose the `release` build variant for the `:app` module.
5. Build or run the app.

## Test accounts

The app redirects to Keycloak after selecting **Sign in with Clinic Account**.

Example patient account:

- Email: `patient.wilson@example.com`
- Password: `Patient1234!`

See [Test Accounts](README.md#test-accounts) for all accounts.

## Troubleshooting

| Problem                                  | Solution                                                                                              |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `SDK location not found`                 | Run `node apps/patient-mobile/setup-android.mjs` or create `android/local.properties`.                |
| CMake errors with stale caches           | Remove `android/app/.cxx`, `android/app/build`, and `android/build`, then rebuild.                    |
| `adb devices` shows nothing              | Check the USB cable and debugging prompt, or start the emulator.                                      |
| The app cannot reach the API or Keycloak | Start Docker services and verify `10.0.2.2` for an emulator or the LAN address for a physical device. |
| Concurrent Gradle build error            | Stop the Android Studio build or Gradle sync before running CLI builds.                               |
| AGP or Kotlin plugin errors              | Check React Native, Gradle, Kotlin, and native dependency compatibility.                              |
