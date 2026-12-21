# Patient Mobile App

The patient mobile app is a React Native app for Android and iOS. **The backend services must be running first** (see the [Quick Start](README.md#quick-start-pre-built-images--no-clone-needed) section in the README).

## Mobile commands

Run these commands from the monorepo root with Node.js 24 and the pnpm version pinned in `package.json`. Android calls its simulator an emulator; the commands use `simulator` for both platforms. Install the platform prerequisites below and run the appropriate setup command before building.

Run `pnpm mobile:check` to report the shared, Android, and iOS tooling and dependency status. Use `pnpm mobile:check android` or `pnpm mobile:check ios` to check one platform; `node apps/patient-mobile/check.mjs` also works before pnpm is installed. The report groups checks by platform and uses colors in interactive terminals (set `NO_COLOR` to disable them). Required failures exit with status 1; optional device and publishing checks are warnings. On non-macOS hosts, iOS is a warning in the combined report but a failure when explicitly selected. The check does not install or configure dependencies, validate GitHub authentication, or guarantee a successful build.

The iOS check uses the active Xcode selection, just like the build commands. If `DEVELOPER_DIR` is not set, run `DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer pnpm mobile:check` and use the same prefix for other iOS commands, unless you set it in your environment. Adjust the path if Xcode is installed elsewhere.

Run `pnpm mobile:test` to execute the mobile helper tests with Node's test runner. This checks script behavior; it does not build or launch the native app.

| Purpose                                           | Android                                       | iOS                                       |
| ------------------------------------------------- | --------------------------------------------- | ----------------------------------------- |
| Install dependencies and configure native tooling | `pnpm mobile:android:setup`                   | `pnpm mobile:ios:setup`                   |
| Build a standalone simulator artifact             | `pnpm mobile:android:build:simulator`         | `pnpm mobile:ios:build:simulator`         |
| Build, install, and launch                        | `pnpm mobile:android:run:local`               | `pnpm mobile:ios:run:local`               |
| Install and launch an existing artifact           | `pnpm mobile:android:run:prebuilt <apk>`      | `pnpm mobile:ios:run:prebuilt <app>`      |
| Run a Metro-based debug build                     | `pnpm mobile:android:dev`                     | `pnpm mobile:ios:dev`                     |
| Start the GitHub release workflow                 | `pnpm mobile:android:publish <version> <ref>` | `pnpm mobile:ios:publish <version> <ref>` |

Boot the target first. The run commands default to the Android emulator (`adb -e`) or a booted iOS simulator (`simctl booted`). To select a specific device, append its Android serial or iOS simulator UDID after the artifact path for `run:prebuilt`, or as the only argument for `run:local`. See `adb devices` or `xcrun simctl list devices`.

```bash
# Examples: replace the paths and device IDs with your own.
pnpm run mobile:android:run:prebuilt "./downloads/patient.apk" emulator-5554
pnpm run mobile:ios:run:prebuilt "./downloads/PatientMobile.app" SIMULATOR_UDID
pnpm run mobile:ios:run:local SIMULATOR_UDID
```

Android run commands need Android SDK Platform-Tools. They use `adb` on `PATH`, or look under `ANDROID_HOME`, `ANDROID_SDK_ROOT`, and the default SDK location. Other terminal commands such as `adb devices` still require Platform-Tools on `PATH`. iOS commands require macOS and Xcode; set `DEVELOPER_DIR` to the Xcode developer directory if necessary. Neither `run:local` nor `run:prebuilt` starts the emulator or simulator.

The prebuilt commands never build or download an artifact. Unzip the iOS release first and pass the path to `PatientMobile.app`. Standalone builds do not need Metro and are written to:

- Android: `apps/patient-mobile/android/app/build/outputs/apk/release/app-release.apk`
- iOS: `apps/patient-mobile/ios/build/mobile-simulator/Build/Products/Release-iphonesimulator/PatientMobile.app`

Simulator build, `run:local`, and dev commands **overwrite** `apps/patient-mobile/.env` with their platform's localhost profile. Configuration is embedded at build time: Android uses `10.0.2.2`, iOS uses `localhost`. Changing `.env` does not change an existing artifact. Other dotenv files or environment variables can override these settings. Back up custom configuration before running these commands; use the LAN instructions below for physical devices. Passing a physical Android device serial to `run:local` does not change the emulator URLs.

On Android 17 and later, allow the Nearby devices permission when using emulator or LAN backend addresses. If previously denied, enable it in the app's Android settings.

### Environment profiles

These commands only generate `apps/patient-mobile/.env`; they do not build or install the app. Each overwrites the existing file with the API, Keycloak, realm, and client settings for that profile.

| Command                             | Target                      | Host                          |
| ----------------------------------- | --------------------------- | ----------------------------- |
| `pnpm run mobile:env:emulator`      | Android emulator            | `10.0.2.2`                    |
| `pnpm run mobile:env:ios-simulator` | iOS simulator               | `localhost`                   |
| `pnpm run mobile:env:lan`           | Device on the local network | Detected private IPv4 address |

For LAN, the first available private IPv4 address is selected automatically. Set `MOBILE_LAN_IP`, or provide `--ip` to override it explicitly (the argument takes precedence). Only private IPv4 addresses are accepted. For example:

```bash
pnpm run mobile:env:lan -- --ip=192.168.1.42
```

Verify that the device can reach the chosen address and that the backend services are running. After generating a LAN profile, use an Android configured build below; simulator builds and dev commands replace it.

### Android builds with an existing environment

| Command                                    | Behavior                                                                                                                   |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| `pnpm run mobile:android:build:configured` | Build a standalone release APK without changing `.env`.                                                                    |
| `pnpm run mobile:android:build:install`    | Build and install the release APK with Gradle without changing `.env`; does not launch it.                                 |
| `pnpm run mobile:android:build:clean`      | Remove Android native/build caches and outputs, then rebuild the release APK without changing `.env`; does not install it. |

The clean command removes `android/app/.cxx`, `android/app/build`, and `android/build`, then runs Gradle's `app:clean` and `assembleRelease`. Do not run it concurrently with an Android Studio or Gradle build.

### Publishing

Publishing requires the GitHub CLI (`gh`) authenticated for this repository and permission to run Actions. Both commands take a version tag followed by a source branch or tag:

```bash
pnpm run mobile:android:publish v1.0.0 main
pnpm run mobile:ios:publish v1.0.0 main
```

Each command starts its workflow and returns without waiting; check the Actions run for completion. The workflow must exist on the default branch. An existing version tag must point to the selected ref's commit. These commands publish GitHub Release assets, not App Store or Play Store releases. The simulator `.app` cannot run on an iPhone; the default Android release uses a debug signing key unless release credentials are configured.

## iOS Simulator

### Download a pre-built app

On an Apple silicon or Intel Mac with Xcode and an iOS Simulator runtime installed:

1. Download `cerios-patient-ios-simulator-*.zip` from the [Releases page](https://github.com/CeriosTesting/cerios-clinic/releases) and unzip it.
2. Open and boot an iOS Simulator. If multiple simulators are booted, replace `booted` below with the desired device's UDID from `xcrun simctl list devices`.
3. From the directory containing `PatientMobile.app`, install and launch it:

   ```bash
   export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer
   xcrun simctl install booted PatientMobile.app
   xcrun simctl launch booted com.cerios.patient
   ```

Adjust `DEVELOPER_DIR` if Xcode is installed elsewhere. The app is a standalone simulator build: it does not need Metro or a local build. Its API and login URLs point to `localhost`, so start the backend services on the same Mac before signing in. It cannot be installed on a physical iPhone.

To publish a new build, first push the workflow to the default branch. Then run **Actions → Build iOS Simulator App → Run workflow**, select the source branch or tag, and enter a release version (for example `v1.0.0`). The workflow creates the release if needed and attaches the zip; an existing tag must point to the selected commit. It can share a release with the Android APK.

### Build from source

#### Prerequisites

On a Mac, install Node.js 24, pnpm, Ruby, and Bundler. The repository pins pnpm; with Node.js 24, enable Corepack by running `corepack enable`. Install the full Xcode app and an iOS Simulator runtime, then open Xcode once to complete setup and accept its license. See the [CocoaPods installation guide](https://guides.cocoapods.org/using/getting-started.html) for Ruby and Bundler.

If Xcode is not installed at `/Applications/Xcode.app`, replace that path in the commands below. On Xcode 27 or later, boot the simulator in Device Hub before running the app.

#### Set up and run

From the monorepo root, run:

```bash
DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer pnpm run mobile:ios:setup
DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer pnpm run mobile:ios:run:local
```

The first command installs workspace and CocoaPods dependencies. The second configures the simulator environment, then builds, installs, and launches the standalone app. The first build may take several minutes.

For the Metro-based `mobile:ios:dev` workflow, after changing React Native or other JavaScript dependencies, stop any existing Metro server and restart it from the monorepo root:

```bash
pnpm --filter @clinic/patient-mobile start --reset-cache
```

After upgrading React Native, if the build reports a missing `React-Core-prebuilt/Headers/module.modulemap`, update the prebuilt core pod to match the installed React Native version:

```bash
cd apps/patient-mobile/ios
DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer bundle exec pod update React-Core-prebuilt --no-repo-update
cd ../../..
```

To build, install, and launch again after code changes:

```bash
DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer pnpm run mobile:ios:run:local
```

The local run command overwrites `apps/patient-mobile/.env` with localhost URLs for the iOS Simulator. To switch back to Android, run `pnpm run mobile:env:emulator` from the monorepo root. Start the backend services before signing in (see [Quick Start](README.md#quick-start-pre-built-images--no-clone-needed)).

Keep code signing enabled so the app can use Keychain to store login tokens. The simulator has no camera; use the photo library to test profile pictures. Physical iPhone builds require additional signing and network configuration and are not covered here.

---

## Android

## Download the pre-built APK

If you just want to install the app without building it yourself:

1. Go to the [Releases page](https://github.com/CeriosTesting/cerios-clinic/releases) and download the latest `cerios-patient-mobile-*.apk`.
2. Transfer the APK to your Android device (e.g. via USB, email, or cloud storage).
3. On the device, open the APK file and allow installation from unknown sources when prompted.
4. Open the **Cerios Patient** app and sign in (see [Test Accounts](README.md#test-accounts)).

> The APK is configured for the Android emulator by default (`10.0.2.2` as the host address). To use it on a physical device, the backend must be reachable from the device's network — this requires building from source with the LAN profile (see below).

---

## Building from source

Follow the steps below if you need a custom build (e.g. for a physical device on your network).

### Prerequisites

1. **Node.js 24** and **pnpm** — See [DEVELOPMENT.md](DEVELOPMENT.md) for installation.
   The exact pnpm version is pinned via `package.json` `packageManager`, so the easiest setup is **Corepack** (ships with Node 24):
   ```bash
   corepack enable
   ```
2. **Java** — Install JDK 21, as used by the Android release workflow, from https://adoptium.net. Verify:
   ```bash
   java -version
   ```
3. **Android Studio** — Download from https://developer.android.com/studio. During setup, install the following via **SDK Manager** (Settings → Languages & Frameworks → Android SDK):
   - Android SDK Platform and Build-Tools matching `compileSdkVersion` and `buildToolsVersion` in `apps/patient-mobile/android/build.gradle` (currently API 37 and 37.0.0)
   - The NDK version specified in that file
   - Android Emulator
4. **ANDROID_HOME environment variable** — Android Studio sets this automatically. Verify:
   ```powershell
   echo $env:ANDROID_HOME
   # Should print something like C:\Users\<you>\AppData\Local\Android\Sdk
   ```
   If it is blank, add it to your user environment variables and restart your terminal.

---

### Step 1 — Install dependencies

From the monorepo root:

```bash
pnpm run mobile:android:setup
```

This installs workspace dependencies, configures the Android SDK, and installs the mobile app's local npm dependencies required by the current Android build. The Android commands below work on Windows, macOS, and Linux; they select the appropriate Gradle wrapper automatically.

### Step 2 — Generate Android configuration

```bash
node apps/patient-mobile/setup-android.mjs
```

The setup command in step 1 already runs this; use it separately if you need to regenerate the configuration. It detects your Android SDK and writes `apps/patient-mobile/android/local.properties`. For a system JDK newer than 21, it attempts to add Android Studio's bundled JBR as `org.gradle.java.home` in the user's Gradle properties if that setting is not already present. Check that the selected JBR is compatible with the project's Gradle version.

### Step 3 — Configure environment

Choose the profile that matches your setup:

**Emulator (recommended for testers):**

```bash
pnpm run mobile:env:emulator
```

This generates `apps/patient-mobile/.env` with `10.0.2.2` addresses (the emulator's alias for your host machine).

**Physical device on the same network:**

```bash
pnpm run mobile:env:lan
```

This auto-detects your LAN IP. To specify an IP manually:

```bash
pnpm run mobile:env:lan -- --ip=192.168.1.42
```

### Step 4 — Set up an emulator or device

**Option A — Android Emulator (no physical device needed)**

1. Open Android Studio.
2. Go to **More Actions → Virtual Device Manager** (or **Device Manager** in the toolbar).
3. Click **Create Device**, pick a phone (e.g. Pixel 8), choose a system image (API 35 / Android 15), and finish.
4. Click the **Play** button to start the emulator. Wait until it boots to the home screen.

**Option B — Physical Android Device**

1. On the device: go to **Settings → About phone** and tap **Build number** seven times to enable Developer Options.
2. Go to **Settings → Developer Options** and enable **USB Debugging**.
3. Connect the device to your PC via USB and accept the debugging prompt.
4. Verify the device is detected:
   ```bash
   adb devices
   ```

### Step 5 — Build and install

Make sure Docker services are running, then from the monorepo root:

**Emulator flow (after setup):**

```bash
pnpm run mobile:android:run:local
```

**For a physical device using the LAN profile from step 3:**

```bash
pnpm run mobile:android:build:install
```

The first build takes 2–5 minutes. Subsequent builds are much faster (Gradle caches results).

> **Tip:** If Android Studio is open, make sure no Gradle sync or build is running in the IDE — concurrent Gradle processes can conflict.

### Step 6 — Build and run from Android Studio (alternative)

Instead of using the command line, you can build directly from Android Studio:

1. Open Android Studio and select **Open** → navigate to `apps/patient-mobile/android` → click **OK**.
2. Wait for Gradle sync to finish (this may take a minute on first open).
3. In the toolbar, select your emulator or device from the device dropdown.
4. Open **Build → Select Build Variant** and choose **release** for the `:app` module.
5. Click the **Run ▶** button (or press `Shift+F10`).

### Step 7 — Log in to the app

1. Tap **Sign in with Clinic Account**.
2. The Keycloak login page opens in the device browser.
3. Log in with a patient account:
   - **Email:** `patient.wilson@example.com`
   - **Password:** `Patient1234!`
4. After login, Keycloak redirects back to the app automatically.

All patient test accounts are listed in the [Test Accounts](README.md#test-accounts) section in the README.

---

## Rebuilding after code changes

```bash
pnpm run mobile:android:build:install
```

To do a clean rebuild (if you hit build errors):

```bash
pnpm run mobile:android:build:clean
```

---

## Troubleshooting

| Problem                                          | Solution                                                                                                                                                                                                                         |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SDK location not found`                         | Run `node apps/patient-mobile/setup-android.mjs` or create `apps/patient-mobile/android/local.properties` manually                                                                                                               |
| CMake errors with stale cache                    | Delete `apps/patient-mobile/android/app/.cxx`, `app/build`, and `android/build` folders, then rebuild                                                                                                                            |
| `adb devices` shows nothing                      | Check USB cable, enable USB Debugging on device, or start the emulator                                                                                                                                                           |
| App cannot reach API / Keycloak                  | Verify Docker services are running and `.env` has the correct IP (`10.0.2.2` for emulator, LAN IP for physical device)                                                                                                           |
| Concurrent Gradle build error                    | Close Android Studio or wait for its build to finish before running CLI builds                                                                                                                                                   |
| AGP/Kotlin plugin or Android AAR metadata errors | Check Gradle and native dependency compatibility. An AGP 9 Kotlin plugin conflict and an image-picker compile SDK mismatch have been observed; these require native dependency/build configuration updates, not a clean rebuild. |
