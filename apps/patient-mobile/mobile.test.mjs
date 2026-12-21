import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

void test(
	"mobile commands build, install prebuilt artifacts, and publish from a release tag",
	{ skip: process.platform === "win32" },
	() => {
		const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "clinic mobile test ")));
		const app = path.join(root, "apps/patient-mobile");
		const bin = path.join(root, "bin");
		const log = path.join(root, "calls");
		const script = path.join(app, "mobile.mjs");
		const mock = `#!/usr/bin/env node
require("node:fs").appendFileSync(process.env.CALL_LOG, JSON.stringify([require("node:path").basename(process.argv[1]), ...process.argv.slice(2)]) + "\\n");
process.exit(process.env.FAIL_COMMAND === require("node:path").basename(process.argv[1]) ? 7 : 0);
`;

		try {
			fs.mkdirSync(app, { recursive: true });
			fs.mkdirSync(bin);
			fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ version: "1.2.3" }));
			fs.copyFileSync(path.join(import.meta.dirname, "mobile.mjs"), script);
			for (const file of ["setup-env.mjs", "gradle.mjs"]) {
				fs.writeFileSync(
					path.join(app, file),
					`import fs from "node:fs"; fs.appendFileSync(process.env.CALL_LOG, JSON.stringify(["${file}", ...process.argv.slice(2)]) + "\\n");`
				);
			}
			for (const command of ["adb", "xcrun", "xcodebuild", "gh"]) {
				fs.writeFileSync(path.join(bin, command), mock, { mode: 0o755 });
			}
			const apk = path.join(root, "prebuilt app.apk");
			const iosApp = path.join(root, "PatientMobile.app");
			const builtApk = path.join(app, "android/app/build/outputs/apk/release/app-release.apk");
			const builtIosApp = path.join(
				app,
				"ios/build/mobile-simulator/Build/Products/Release-iphonesimulator/PatientMobile.app"
			);
			fs.writeFileSync(apk, "");
			fs.mkdirSync(iosApp);
			fs.mkdirSync(path.dirname(builtApk), { recursive: true });
			fs.writeFileSync(builtApk, "");
			fs.mkdirSync(builtIosApp, { recursive: true });
			const run = (...args) =>
				spawnSync(process.execPath, [script, ...args], {
					cwd: root,
					encoding: "utf8",
					env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}`, CALL_LOG: log },
				});
			const calls = () => {
				const result = fs.readFileSync(log, "utf8").trim().split("\n").map(JSON.parse);
				fs.unlinkSync(log);
				return result;
			};

			assert.equal(run("android", "prebuilt", apk, "emulator-5554").status, 0);
			assert.deepEqual(calls(), [
				["adb", "-s", "emulator-5554", "install", "-r", apk],
				[
					"adb",
					"-s",
					"emulator-5554",
					"shell",
					"monkey",
					"-p",
					"com.cerios.patient",
					"-c",
					"android.intent.category.LAUNCHER",
					"1",
				],
			]);
			assert.equal(run("ios", "prebuilt", iosApp).status, 0);
			assert.deepEqual(calls(), [
				["xcrun", "simctl", "install", "booted", iosApp],
				["xcrun", "simctl", "launch", "booted", "com.cerios.patient"],
			]);
			assert.equal(run("android", "build").status, 0);
			assert.deepEqual(calls(), [
				["setup-env.mjs", "emulator"],
				["gradle.mjs", "release"],
			]);
			assert.equal(run("ios", "build").status, 0);
			const iosCalls = calls();
			assert.deepEqual(iosCalls[0], ["setup-env.mjs", "ios-simulator"]);
			assert.equal(iosCalls[1][0], "xcodebuild");
			assert.ok(iosCalls[1].includes("-quiet"));
			assert.ok(iosCalls[1].includes("Release"));
			assert.ok(iosCalls[1].includes("iphonesimulator"));
			assert.equal(run("android", "local").status, 0);
			assert.deepEqual(calls(), [
				["setup-env.mjs", "emulator"],
				["gradle.mjs", "release"],
				["adb", "-e", "install", "-r", builtApk],
				["adb", "-e", "shell", "monkey", "-p", "com.cerios.patient", "-c", "android.intent.category.LAUNCHER", "1"],
			]);
			assert.equal(run("ios", "local", "simulator-id").status, 0);
			const localIosCalls = calls();
			assert.ok(localIosCalls[1].includes("-quiet"));
			assert.deepEqual(localIosCalls.slice(2), [
				["xcrun", "simctl", "install", "simulator-id", builtIosApp],
				["xcrun", "simctl", "launch", "simulator-id", "com.cerios.patient"],
			]);
			assert.equal(run("publish", "v1.2.3").status, 0);
			assert.deepEqual(calls(), [["gh", "workflow", "run", "mobile-release.yml", "--ref", "v1.2.3"]]);
			const versionMismatch = run("publish", "v1.2.4");
			assert.notEqual(versionMismatch.status, 0);
			assert.match(versionMismatch.stderr, /must match the root package version v1\.2\.3/);
			assert.notEqual(run("android", "prebuilt", iosApp).status, 0);
			assert.notEqual(run("ios", "prebuilt", apk).status, 0);
			assert.notEqual(run("publish", "v1..2").status, 0);
			assert.notEqual(run("android", "publish", "v1.2.3").status, 0);
			assert.equal(fs.existsSync(log), false);
			const failure = spawnSync(process.execPath, [script, "ios", "prebuilt", iosApp], {
				env: {
					...process.env,
					PATH: `${bin}${path.delimiter}${process.env.PATH}`,
					CALL_LOG: log,
					FAIL_COMMAND: "xcrun",
				},
			});
			assert.equal(failure.status, 7);
			assert.equal(calls().length, 1);
			fs.unlinkSync(builtApk);
			assert.notEqual(run("android", "build").status, 0);
			assert.equal(calls().length, 2);
		} finally {
			fs.rmSync(root, { recursive: true, force: true });
		}
	}
);

void test(
	"Android install finds adb in the SDK when it is absent from PATH",
	{ skip: process.platform === "win32" },
	() => {
		const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "clinic adb test ")));
		const bin = path.join(root, "bin");
		const sdk = path.join(root, "custom sdk");
		const defaultSdk = path.join(
			root,
			...(process.platform === "darwin" ? ["Library", "Android", "sdk"] : ["Android", "Sdk"])
		);
		const apk = path.join(root, "app.apk");
		const log = path.join(root, "calls");
		const script = path.join(import.meta.dirname, "mobile.mjs");
		const mock = `#!/usr/bin/env node
require("node:fs").appendFileSync(process.env.CALL_LOG, JSON.stringify(process.argv.slice(2)) + "\\n");
`;
		try {
			fs.mkdirSync(bin);
			fs.symlinkSync(process.execPath, path.join(bin, "node"));
			fs.writeFileSync(apk, "");
			for (const dir of [sdk, defaultSdk]) {
				fs.mkdirSync(path.join(dir, "platform-tools"), { recursive: true });
				fs.writeFileSync(path.join(dir, "platform-tools", "adb"), mock, { mode: 0o755 });
			}
			const run = (env = {}) =>
				spawnSync(process.execPath, [script, "android", "prebuilt", apk], {
					encoding: "utf8",
					env: {
						...process.env,
						PATH: bin,
						HOME: root,
						ANDROID_HOME: "",
						ANDROID_SDK_ROOT: "",
						CALL_LOG: log,
						...env,
					},
				});
			for (const env of [{ ANDROID_HOME: sdk }, { ANDROID_SDK_ROOT: sdk }, {}]) {
				const result = run(env);
				assert.equal(result.status, 0, result.stderr);
				const calls = fs.readFileSync(log, "utf8").trim().split("\n").map(JSON.parse);
				assert.deepEqual(calls[0], ["-e", "install", "-r", apk]);
				assert.equal(calls[1][1], "shell");
				fs.unlinkSync(log);
			}
			fs.unlinkSync(path.join(defaultSdk, "platform-tools", "adb"));
			const missing = run();
			assert.equal(missing.status, 1);
			assert.match(missing.stderr, /Install Android SDK Platform-Tools/);
		} finally {
			fs.rmSync(root, { recursive: true, force: true });
		}
	}
);
