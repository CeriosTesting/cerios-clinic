import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const appDir = import.meta.dirname;
const root = path.resolve(appDir, "../..");
const [platform, action, ...args] = process.argv.slice(2);
const artifacts = {
	android: path.join(appDir, "android/app/build/outputs/apk/release/app-release.apk"),
	ios: path.join(appDir, "ios/build/mobile-simulator/Build/Products/Release-iphonesimulator/PatientMobile.app"),
};
const usage =
	"Usage: node mobile.mjs <android|ios> <build|local|prebuilt> [arguments]\n" +
	"       node mobile.mjs publish <version-tag>\n" +
	"  prebuilt <path> [device-id]";

function fail(message) {
	console.error(message);
	process.exit(1);
}

function run(command, commandArgs, cwd = root, alternatives = []) {
	for (const executable of [command, ...alternatives]) {
		const result = spawnSync(executable, commandArgs, { cwd, stdio: "inherit" });
		if (result.error?.code === "ENOENT" && alternatives.length > 0) continue;
		if (result.error) fail(`Failed to start ${executable}: ${result.error.message}`);
		if (result.signal) fail(`${executable} terminated by signal ${result.signal}`);
		if (result.status !== 0) process.exit(result.status ?? 1);
		return;
	}
	fail("Android adb not found. Install Android SDK Platform-Tools and add it to PATH or set ANDROID_HOME.");
}

function runAdb(args) {
	const defaultSdk =
		process.platform === "win32"
			? path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), "AppData", "Local"), "Android", "Sdk")
			: process.platform === "darwin"
				? path.join(os.homedir(), "Library", "Android", "sdk")
				: path.join(os.homedir(), "Android", "Sdk");
	const executable = process.platform === "win32" ? "adb.exe" : "adb";
	const alternatives = [process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT, defaultSdk]
		.filter(Boolean)
		.map(sdk => path.join(sdk, "platform-tools", executable));
	run("adb", args, root, alternatives);
}

function publish(versionTag) {
	if (!/^v\d+\.\d+\.\d+$/.test(versionTag)) fail(usage);
	const packageVersion = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).version;
	if (typeof packageVersion !== "string" || !/^\d+\.\d+\.\d+$/.test(packageVersion)) {
		fail("Root package.json must contain a numeric semver version before publishing.");
	}
	if (versionTag !== `v${packageVersion}`) {
		fail(`Release tag ${versionTag} must match the root package version v${packageVersion}.`);
	}
	run("git", ["check-ref-format", `refs/tags/${versionTag}`]);
	run("gh", ["workflow", "run", "mobile-release.yml", "--ref", versionTag]);
}

function build() {
	run(process.execPath, [path.join(appDir, "setup-env.mjs"), platform === "android" ? "emulator" : "ios-simulator"]);
	if (platform === "android") {
		run(process.execPath, [path.join(appDir, "gradle.mjs"), "release"]);
	} else {
		run(
			"xcodebuild",
			[
				"-quiet",
				"-workspace",
				"ios/PatientMobile.xcworkspace",
				"-scheme",
				"PatientMobile",
				"-configuration",
				"Release",
				"-sdk",
				"iphonesimulator",
				"-destination",
				"generic/platform=iOS Simulator",
				"-derivedDataPath",
				path.join(appDir, "ios/build/mobile-simulator"),
				"build",
			],
			appDir
		);
	}
	if (!fs.existsSync(artifacts[platform])) fail(`Build did not produce the expected artifact: ${artifacts[platform]}`);
}

function install(artifact, device) {
	const resolved = path.resolve(artifact);
	if (!fs.existsSync(resolved)) fail(`Mobile artifact not found: ${resolved}`);
	if (platform === "android") {
		if (!fs.statSync(resolved).isFile() || path.extname(resolved).toLowerCase() !== ".apk") {
			fail(`Expected an Android APK file: ${resolved}`);
		}
		const target = device ? ["-s", device] : ["-e"];
		runAdb([...target, "install", "-r", resolved]);
		runAdb([...target, "shell", "monkey", "-p", "com.cerios.patient", "-c", "android.intent.category.LAUNCHER", "1"]);
	} else {
		if (!fs.statSync(resolved).isDirectory() || path.extname(resolved).toLowerCase() !== ".app") {
			fail(`Expected an iOS simulator .app directory: ${resolved}`);
		}
		run("xcrun", ["simctl", "install", device ?? "booted", resolved]);
		run("xcrun", ["simctl", "launch", device ?? "booted", "com.cerios.patient"]);
	}
}

if (platform === "publish") {
	if (!action || args.length !== 0) fail(usage);
	publish(action);
	process.exit(0);
}

if (!Object.hasOwn(artifacts, platform)) fail(usage);

switch (action) {
	case "build":
		if (args.length !== 0) fail(usage);
		build();
		console.log(`Built ${artifacts[platform]}`);
		break;
	case "local":
		if (args.length > 1) fail(usage);
		build();
		install(artifacts[platform], args[0]);
		break;
	case "prebuilt":
		if (args.length < 1 || args.length > 2) fail(usage);
		install(args[0], args[1]);
		break;
	default:
		fail(usage);
}
