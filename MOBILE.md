# Patient Mobile App

The patient mobile app is a React Native app for Android and iOS. Start the backend services first, using the [Quick Start](README.md#quick-start-pre-built-images--no-clone-needed) instructions.

Platform-specific setup and build instructions:

- [Android](MOBILE-ANDROID.md)
- [iOS](MOBILE-IOS.md)

## Shared requirements

Run commands from the monorepo root with Node.js 24 and the pnpm version pinned in `package.json`.

Run `pnpm mobile:check` to inspect shared and platform tooling. Use `pnpm mobile:check android` or `pnpm mobile:check ios` to check one platform. `node apps/patient-mobile/check.mjs` can be used before pnpm is installed.

The report uses colors in interactive terminals and can disable them with `NO_COLOR`. Required failures exit with status 1; optional device and publishing checks are warnings.

Run `pnpm mobile:test` to execute the mobile helper tests. This validates script behavior but does not build or launch the native app.

## Shared commands

Android calls its simulator an emulator; the command table uses "simulator" for both platforms.

| Purpose                                           | Android                                       | iOS                                       |
| ------------------------------------------------- | --------------------------------------------- | ----------------------------------------- |
| Install dependencies and configure native tooling | `pnpm mobile:android:setup`                   | `pnpm mobile:ios:setup`                   |
| Build a standalone simulator artifact             | `pnpm mobile:android:build:simulator`         | `pnpm mobile:ios:build:simulator`         |
| Build, install, and launch                        | `pnpm mobile:android:run:local`               | `pnpm mobile:ios:run:local`               |
| Install and launch an existing artifact           | `pnpm mobile:android:run:prebuilt <apk>`      | `pnpm mobile:ios:run:prebuilt <app>`      |
| Run a Metro-based debug build                     | `pnpm mobile:android:dev`                     | `pnpm mobile:ios:dev`                     |
| Start the GitHub release workflow                 | `pnpm mobile:android:publish <version> <ref>` | `pnpm mobile:ios:publish <version> <ref>` |

Boot the target first. Neither `run:local` nor `run:prebuilt` starts an emulator or simulator.

- Android `run:local` defaults to the Android emulator (`adb -e`). Select a device by passing its Android serial.
- iOS `run:local` defaults to the booted simulator. Select a device by passing its simulator UDID.
- `run:prebuilt` accepts the artifact path as its first argument and a device ID as an optional second argument.

Examples:

```bash
pnpm run mobile:android:run:prebuilt "./downloads/patient.apk" emulator-5554
pnpm run mobile:ios:run:prebuilt "./downloads/PatientMobile.app" SIMULATOR_UDID
pnpm run mobile:ios:run:local SIMULATOR_UDID
```

Use `adb devices` or `xcrun simctl list devices` to find device IDs.

## Environment profiles

Simulator and development commands overwrite `apps/patient-mobile/.env` with a platform-specific localhost profile. Standalone and configured builds embed this configuration at build time.

| Command                             | Target                      | Host                          |
| ----------------------------------- | --------------------------- | ----------------------------- |
| `pnpm run mobile:env:emulator`      | Android emulator            | `10.0.2.2`                    |
| `pnpm run mobile:env:ios-simulator` | iOS simulator               | `localhost`                   |
| `pnpm run mobile:env:lan`           | Device on the local network | Detected private IPv4 address |

For LAN builds, the first available private IPv4 address is selected automatically. Set `MOBILE_LAN_IP`, or provide `--ip` to override it explicitly:

```bash
pnpm run mobile:env:lan -- --ip=192.168.1.42
```

Verify that the device can reach the address and that the backend services are running. Back up custom configuration before running commands that overwrite `.env`; other dotenv files or environment variables can override these settings.

## Prebuilt artifacts

The prebuilt commands never build or download artifacts:

- Android: pass the path to an APK.
- iOS: unzip the release, then pass the path to `PatientMobile.app`.

Standalone build locations:

- Android: `apps/patient-mobile/android/app/build/outputs/apk/release/app-release.apk`
- iOS: `apps/patient-mobile/ios/build/mobile-simulator/Build/Products/Release-iphonesimulator/PatientMobile.app`

## Publishing

Publishing requires the GitHub CLI (`gh`) to be authenticated for this repository and authorized to run Actions.

```bash
pnpm run mobile:android:publish v1.0.0 main
pnpm run mobile:ios:publish v1.0.0 main
```

Each command starts its workflow and returns without waiting. Check the Actions run for completion. The workflow must exist on the default branch, and an existing version tag must point to the selected ref's commit.

These commands publish GitHub Release assets; they do not publish to the App Store or Play Store.
