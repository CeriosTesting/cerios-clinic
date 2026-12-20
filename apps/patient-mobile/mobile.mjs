import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const appDir = import.meta.dirname;
const root = path.resolve(appDir, "../..");
const [platform, action, ...args] = process.argv.slice(2);
const artifacts = {
	android: path.join(appDir, "android/app/build/outputs/apk/release/app-release.apk"),
	ios: path.join(appDir, "ios/build/mobile-simulator/Build/Products/Release-iphonesimulator/PatientMobile.app"),
};
const workflows = { android: "mobile-release.yml", ios: "ios-simulator-release.yml" };
const usage =
	"Usage: node mobile.mjs <android|ios> <build|local|prebuilt|publish> [arguments]\n" +
	"  prebuilt <path> [device-id]\n" +
	"  publish <version-tag> <branch-or-tag>";

function fail(message) {
	console.error(message);
	process.exit(1);
}

function run(command, commandArgs, cwd = root) {
	const result = spawnSync(command, commandArgs, { cwd, stdio: "inherit" });
	if (result.error) fail(`Failed to start ${command}: ${result.error.message}`);
	if (result.signal) fail(`${command} terminated by signal ${result.signal}`);
	if (result.status !== 0) process.exit(result.status ?? 1);
}

function build() {
	run(process.execPath, [path.join(appDir, "setup-env.mjs"), platform === "android" ? "emulator" : "ios-simulator"]);
	if (platform === "android") {
		run(process.execPath, [path.join(appDir, "gradle.mjs"), "release"]);
	} else {
		run(
			"xcodebuild",
			[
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
		run("adb", [...target, "install", "-r", resolved]);
		run("adb", [
			...target,
			"shell",
			"monkey",
			"-p",
			"com.cerios.patient",
			"-c",
			"android.intent.category.LAUNCHER",
			"1",
		]);
	} else {
		if (!fs.statSync(resolved).isDirectory() || path.extname(resolved).toLowerCase() !== ".app") {
			fail(`Expected an iOS simulator .app directory: ${resolved}`);
		}
		run("xcrun", ["simctl", "install", device ?? "booted", resolved]);
		run("xcrun", ["simctl", "launch", device ?? "booted", "com.cerios.patient"]);
	}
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
	case "publish":
		if (args.length !== 2 || !/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(args[0])) fail(usage);
		run("git", ["check-ref-format", `refs/tags/${args[0]}`]);
		run("gh", ["workflow", "run", workflows[platform], "--ref", args[1], "-f", `version=${args[0]}`]);
		break;
	default:
		fail(usage);
}
