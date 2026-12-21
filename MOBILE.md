# Patient Mobile App

The patient mobile app is a React Native app for Android and iOS. Start the backend services first, using the [Quick Start](README.md#quick-start-pre-built-images--no-clone-needed) instructions.

Platform-specific setup and build instructions:

- [Android](MOBILE-ANDROID.md)
- [iOS](MOBILE-IOS.md)

## Shared requirements

Run commands from the monorepo root with Node.js 24 and the pnpm version pinned in `package.json`.

Run `pnpm mobile:check` to inspect shared and platform tooling. Use `pnpm mobile:check android` or `pnpm mobile:check ios` to check one platform. `node apps/patient-mobile/check.mjs` can be used before pnpm is installed.

The report uses colors in interactive terminals and can disable them with `NO_COLOR`. Required failures exit with status 1; optional device and publishing checks are warnings.

Run `pnpm mobile:unittest` to execute the mobile helper tests. This validates script behavior but does not build or launch the native app.

## Shared commands

Android calls its simulator an emulator; the command table uses "simulator" for both platforms.

| Purpose                                           | Android                                  | iOS                                  |
| ------------------------------------------------- | ---------------------------------------- | ------------------------------------ |
| Install dependencies and configure native tooling | `pnpm mobile:android:setup`              | `pnpm mobile:ios:setup`              |
| Build a standalone simulator artifact             | `pnpm mobile:android:build:simulator`    | `pnpm mobile:ios:build:simulator`    |
| Build, install, and launch                        | `pnpm mobile:android:run:local`          | `pnpm mobile:ios:run:local`          |
| Install and launch an existing artifact           | `pnpm mobile:android:run:prebuilt <apk>` | `pnpm mobile:ios:run:prebuilt <app>` |
| Run a Metro-based debug build                     | `pnpm mobile:android:dev`                | `pnpm mobile:ios:dev`                |
| Publish Android and iOS simulator artifacts       | `pnpm mobile:publish <version-tag>`      | Same shared release                  |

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

In GitHub, open **Actions > Release Patient Mobile Apps**, select **Run workflow**, choose the branch or tag to release, and run it. After both builds succeed, the workflow creates the matching tag if needed and publishes the release.

Alternatively, publishing from the command line requires the GitHub CLI (`gh`) to be authenticated for this repository and authorized to run Actions, and an existing release tag:

```bash
pnpm run mobile:publish v0.2.6
```

The root `package.json` version is the release source of truth. For a `0.2.6` release, the tag is `v0.2.6`. If that tag already exists, it must point to the selected commit. The mobile workflow sets both app versions from the package version. The Docker publish workflow uses the same package version for its image tag and validates it when run from a release tag.

The mobile workflow builds both platforms, verifies the built versions, and attaches both artifacts to one GitHub Release. Check the Actions run for completion.

This command publishes GitHub Release assets; it does not publish to the App Store or Play Store.
