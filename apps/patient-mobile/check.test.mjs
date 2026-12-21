import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { stripVTControlCharacters } from "node:util";

import { checkMobile, formatReport } from "./check.mjs";

function fixture() {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "mobile check "));
	const app = path.join(root, "apps/patient-mobile");
	const sdk = path.join(root, "android sdk");
	const write = (file, content = "") => {
		fs.mkdirSync(path.dirname(file), { recursive: true });
		fs.writeFileSync(file, content);
	};
	write(path.join(root, "package.json"), JSON.stringify({ packageManager: "pnpm@12.29.0" }));
	write(path.join(root, "node_modules/.modules.yaml"));
	write(path.join(app, "node_modules/react-native/package.json"));
	write(
		path.join(app, "android/build.gradle"),
		'compileSdkVersion = 37\nbuildToolsVersion = "37.0.0"\nndkVersion = "28.2.13676358"'
	);
	for (const file of [
		"platforms/android-37/android.jar",
		"build-tools/37.0.0/source.properties",
		"ndk/28.2.13676358/source.properties",
	]) {
		write(path.join(sdk, file));
	}
	write(path.join(app, "ios/Pods/Manifest.lock"), "pods");
	write(path.join(app, "ios/Podfile.lock"), "pods");
	return { root, app, sdk, write };
}

void test("reports Android SDK components and optional device status independently", () => {
	const { root, app, sdk } = fixture();
	try {
		const run = (command, args) => {
			if (command.endsWith("adb") && args[0] === "devices")
				return { ok: true, output: "List of devices attached\n", error: "" };
			if (command.endsWith("emulator") && args[0] === "-list-avds") return { ok: true, output: "", error: "" };
			if (command === "java") return { ok: true, output: "", error: 'openjdk version "21.0.1"' };
			return { ok: true, output: command === "pnpm" ? "12.29.0" : "available", error: "" };
		};
		const options = {
			platform: "linux",
			env: { ANDROID_HOME: sdk },
			projectRoot: root,
			mobileDir: app,
			home: root,
			run,
			target: "android",
		};
		let results = checkMobile(options);
		assert.equal(results.find(result => result.name === "SDK platform 37").status, "OK");
		assert.equal(results.find(result => result.name === "Connected Android device").status, "WARN");
		assert.equal(
			results.some(result => result.group === "iOS"),
			false
		);
		fs.unlinkSync(path.join(sdk, "ndk/28.2.13676358/source.properties"));
		results = checkMobile(options);
		assert.equal(results.find(result => result.name.startsWith("NDK")).status, "MISSING");
		assert.equal(results.find(result => result.name === "Android virtual device").status, "WARN");
	} finally {
		fs.rmSync(root, { recursive: true, force: true });
	}
});

void test("recognizes the zero-minor Android platform directory without accepting other versions", () => {
	const { root, app, sdk, write } = fixture();
	try {
		fs.unlinkSync(path.join(sdk, "platforms/android-37/android.jar"));
		write(path.join(sdk, "platforms/android-37.1/android.jar"));
		const run = () => ({ ok: false, output: "", error: "unavailable" });
		const options = {
			platform: "linux",
			env: { ANDROID_HOME: sdk },
			projectRoot: root,
			mobileDir: app,
			home: root,
			run,
			target: "android",
		};
		assert.equal(checkMobile(options).find(result => result.name === "SDK platform 37").status, "MISSING");
		write(path.join(sdk, "platforms/android-37.0/android.jar"));
		const result = checkMobile(options).find(item => item.name === "SDK platform 37");
		assert.equal(result.status, "OK");
		assert.equal(result.detail, path.join(sdk, "platforms/android-37.0/android.jar"));
	} finally {
		fs.rmSync(root, { recursive: true, force: true });
	}
});

void test("checks iOS runtime, pods and platform support", () => {
	const { root, app, write } = fixture();
	try {
		const run = (command, args) => {
			if (command === "xcrun" && args.includes("runtimes")) {
				return {
					ok: true,
					output: JSON.stringify({ runtimes: [{ platform: "iOS", isAvailable: true, name: "iOS 18" }] }),
					error: "",
				};
			}
			if (command === "xcrun" && args.includes("devices")) {
				return {
					ok: true,
					output: JSON.stringify({ devices: { ios: [{ name: "iPhone", state: "Booted" }] } }),
					error: "",
				};
			}
			return { ok: true, output: command === "pnpm" ? "12.29.0" : "available", error: "" };
		};
		const options = { platform: "darwin", env: {}, projectRoot: root, mobileDir: app, home: root, run, target: "ios" };
		let results = checkMobile(options);
		const developerDir = results.find(result => result.name === "DEVELOPER_DIR");
		assert.equal(developerDir.status, "WARN");
		assert.match(
			developerDir.detail,
			/DEVELOPER_DIR=\/Applications\/Xcode\.app\/Contents\/Developer pnpm mobile:check/
		);
		assert.match(developerDir.detail, /prefix for all other iOS commands/);
		assert.equal(
			checkMobile({ ...options, env: { DEVELOPER_DIR: "" } }).find(result => result.name === "DEVELOPER_DIR").status,
			"WARN"
		);
		const configured = checkMobile({ ...options, env: { DEVELOPER_DIR: "/custom/Xcode" } }).find(
			result => result.name === "DEVELOPER_DIR"
		);
		assert.equal(configured.status, "OK");
		assert.equal(configured.detail, "/custom/Xcode");
		assert.equal(results.find(result => result.name === "iOS Simulator runtime").status, "OK");
		assert.equal(results.find(result => result.name === "Booted iOS simulator").status, "OK");
		assert.equal(results.find(result => result.name === "CocoaPods lockfile").status, "OK");
		write(path.join(app, "ios/Podfile.lock"), "changed");
		results = checkMobile(options);
		assert.equal(results.find(result => result.name === "CocoaPods lockfile").status, "MISSING");
		assert.equal(
			checkMobile({ ...options, platform: "linux" }).find(result => result.name === "macOS").status,
			"MISSING"
		);
		assert.equal(
			checkMobile({ ...options, platform: "linux", target: "all" }).find(result => result.name === "macOS").status,
			"WARN"
		);
	} finally {
		fs.rmSync(root, { recursive: true, force: true });
	}
});

void test("recognizes iOS simulator runtimes by identifier", () => {
	const { root, app } = fixture();
	try {
		const run = (command, args) => {
			if (command === "xcrun" && args.includes("runtimes")) {
				return {
					ok: true,
					output: JSON.stringify({
						runtimes: [
							{
								identifier: "com.apple.CoreSimulator.SimRuntime.iOS-18-0",
								isAvailable: true,
								name: "iOS 18.0",
							},
						],
					}),
					error: "",
				};
			}
			if (command === "xcrun" && args.includes("devices")) {
				return {
					ok: true,
					output: JSON.stringify({ devices: { ios: [{ name: "iPhone", state: "Booted" }] } }),
					error: "",
				};
			}
			return { ok: true, output: command === "pnpm" ? "12.29.0" : "available", error: "" };
		};
		const results = checkMobile({
			platform: "darwin",
			env: { DEVELOPER_DIR: "/custom/Xcode" },
			projectRoot: root,
			mobileDir: app,
			home: root,
			run,
			target: "ios",
		});
		assert.equal(results.find(result => result.name === "iOS Simulator runtime").status, "OK");
		assert.match(results.find(result => result.name === "iOS Simulator runtime").detail, /iOS 18\.0/);
	} finally {
		fs.rmSync(root, { recursive: true, force: true });
	}
});

void test("distinguishes an installed Xcode from an unusable active selection", () => {
	const { root, app } = fixture();
	try {
		const calls = [];
		const run = (command, args, cwd, options) => {
			if (command === "xcodebuild") {
				calls.push(options?.env?.DEVELOPER_DIR);
				return options?.env?.DEVELOPER_DIR
					? { ok: true, output: "Xcode 27.3\nBuild version 27C47", error: "" }
					: { ok: false, output: "", error: "Command Line Tools selected" };
			}
			return { ok: true, output: command === "pnpm" ? "12.29.0" : "available", error: "" };
		};
		const results = checkMobile({
			platform: "darwin",
			env: {},
			projectRoot: root,
			mobileDir: app,
			home: root,
			run,
			target: "ios",
		});
		assert.equal(results.find(result => result.name === "Xcode (active selection)").status, "MISSING");
		const installation = results.find(result => result.name === "Xcode installation");
		assert.equal(installation.status, "OK");
		assert.match(installation.detail, /Set DEVELOPER_DIR/);
		assert.deepEqual(calls, [undefined, "/Applications/Xcode.app/Contents/Developer"]);
	} finally {
		fs.rmSync(root, { recursive: true, force: true });
	}
});

void test("surfaces command failures and rejects invalid platform arguments", () => {
	const { root, app } = fixture();
	try {
		const run = () => ({ ok: false, output: "", error: "command unavailable" });
		const results = checkMobile({
			platform: "win32",
			env: { LOCALAPPDATA: root },
			projectRoot: root,
			mobileDir: app,
			home: root,
			run,
			target: "android",
		});

		assert.equal(results.find(result => result.name === "pnpm").status, "MISSING");
		assert.equal(results.find(result => result.name === "Android SDK").status, "MISSING");
		assert.equal(results.find(result => result.name === "Platform-Tools (adb)").detail, "command unavailable");
		assert.equal(results.find(result => result.name === "GitHub CLI (publishing)").status, "WARN");
		const cli = spawnSync(process.execPath, [path.join(import.meta.dirname, "check.mjs"), "invalid"], {
			encoding: "utf8",
		});
		assert.equal(cli.status, 2);
		assert.match(cli.stderr, /Usage:/);
	} finally {
		fs.rmSync(root, { recursive: true, force: true });
	}
});

void test("formats grouped results, multiline details, counts and optional color", () => {
	const results = [
		{ group: "Shared", name: "Node.js", status: "OK", detail: "v24" },
		{ group: "Optional", name: "Git", status: "WARN", detail: "not installed" },
		{ group: "Android", name: "SDK", status: "MISSING", detail: "not found\nSet ANDROID_HOME" },
	];
	const report = formatReport(results);
	assert.match(report, /Shared\n-+\n  \[OK +\] Node\.js\n +v24/);
	assert.match(report, /Android\n-+\n  \[MISSING\] SDK\n +not found\n +Set ANDROID_HOME/);
	assert.ok(report.indexOf("Android\n") < report.indexOf("Optional\n"));
	assert.match(report, /Passed: 1 \| Warnings: 1 \| Required failures: 1/);
	assert.equal(stripVTControlCharacters(report), report);
	const colored = formatReport(results, { color: true });
	assert.ok(colored.includes("\x1b[31m[MISSING]\x1b[0m"));
	assert.equal(stripVTControlCharacters(colored), report);
});
