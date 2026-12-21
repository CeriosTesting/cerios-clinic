# iOS

This guide covers setup, development, prebuilt simulator apps, and publishing for the patient mobile app on iOS.

See [MOBILE.md](MOBILE.md) for shared commands, environment profiles, prebuilt artifact behavior, and publishing.

## Prerequisites

Use macOS with Node.js 24, pnpm, Ruby, Bundler, the full Xcode app, and an iOS Simulator runtime.

Enable Corepack for the repository-pinned pnpm version:

```bash
corepack enable
```

Open Xcode once to complete setup and accept its license. Set `DEVELOPER_DIR` to the active Xcode developer directory:

```bash
export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer
```

Adjust the path if Xcode is installed elsewhere. Use the same `DEVELOPER_DIR` value for setup and build commands.

## Download a prebuilt app

1. Download `cerios-patient-ios-simulator-*.zip` from the [Releases page](https://github.com/CeriosTesting/cerios-clinic/releases).
2. Unzip the archive.
3. Boot an iOS Simulator.
4. Install and launch the app:

   ```bash
   export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer
   xcrun simctl install booted PatientMobile.app
   xcrun simctl launch booted com.cerios.patient
   ```

The app is built for simulators only and cannot run on a physical iPhone. It uses `localhost` URLs, so start the backend services on the same Mac before signing in.

If multiple simulators are running, replace `booted` with the desired UDID from:

```bash
xcrun simctl list devices
```

## Set up the development environment

From the monorepo root:

```bash
DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer pnpm run mobile:ios:setup
```

This installs workspace dependencies and CocoaPods. See the [CocoaPods installation guide](https://guides.cocoapods.org/using/getting-started.html) for Ruby and Bundler details.

## Configure and run

Build, install, and launch the standalone simulator app:

```bash
DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer pnpm run mobile:ios:run:local
```

To select a specific simulator, pass its UDID:

```bash
DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer pnpm run mobile:ios:run:local SIMULATOR_UDID
```

The command overwrites `apps/patient-mobile/.env` with iOS simulator localhost URLs. Start the backend services before signing in.

To run a Metro-based debug build:

```bash
pnpm run mobile:ios:dev
```

After changing React Native or other JavaScript dependencies, stop existing Metro processes and start Metro with a reset cache:

```bash
pnpm --filter @clinic/patient-mobile start --reset-cache
```

## Build a standalone app

```bash
pnpm run mobile:ios:build:simulator
```

The standalone build uses Xcode's quiet mode, which still shows warnings and errors.

The output is written to:

```text
apps/patient-mobile/ios/build/mobile-simulator/Build/Products/Release-iphonesimulator/PatientMobile.app
```

## CocoaPods troubleshooting

If the build reports a missing `React-Core-prebuilt/Headers/module.modulemap`, update the React Core prebuilt pod:

```bash
cd apps/patient-mobile/ios
DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer bundle exec pod update React-Core-prebuilt --no-repo-update
cd ../../..
```

Keep code signing enabled so the app can use Keychain to store login tokens. The simulator has no camera; use the photo library to test profile pictures.

## Publishing

On GitHub, open **Actions > Release Patient Mobile Apps**, select **Run workflow**, and choose the branch or tag to release. After the builds succeed, the workflow creates the matching version tag if necessary.

Alternatively, if the version tag already exists, use:

```bash
pnpm run mobile:publish v0.2.6
```

This starts the shared Android and iOS simulator release. The version is read from the root `package.json`; an existing matching tag must point to the selected commit.

The workflow creates the release and attaches the Android APK and iOS simulator ZIP. The simulator `.app` cannot be installed on a physical iPhone.

## Troubleshooting

| Problem                                     | Solution                                                                        |
| ------------------------------------------- | ------------------------------------------------------------------------------- |
| Xcode is not selected                       | Set `DEVELOPER_DIR` to the active Xcode developer directory.                    |
| First-launch setup or license is incomplete | Open Xcode and accept the license.                                              |
| Pods are missing or stale                   | Run `pnpm run mobile:ios:setup` again.                                          |
| Simulator runtime is unavailable            | Install a runtime through Xcode Settings or Device Hub.                         |
| The app cannot reach the API or Keycloak    | Start Docker services and use `localhost` URLs for a simulator on the same Mac. |
| Metro is stale after dependency changes     | Restart Metro with `--reset-cache`.                                             |
