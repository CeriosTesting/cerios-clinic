import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const appDir = import.meta.dirname;
const root = path.resolve(appDir, "../..");

function execute(command, args, cwd, { env = process.env } = {}) {
	const options = { cwd, env, encoding: "utf8", timeout: 15000 };
	const result =
		process.platform === "win32" && ["pnpm", "npm", "bundle"].includes(command)
			? spawnSync(process.env.ComSpec ?? "cmd.exe", ["/d", "/s", "/c", `${command} ${args.join(" ")}`], options)
			: spawnSync(command, args, options);
	return {
		ok: result.status === 0,
		output: (result.stdout ?? "").trim(),
		error: result.error?.message ?? (result.stderr ?? "").trim() ?? "",
	};
}

export function checkMobile({
	platform = process.platform,
	env = process.env,
	home = os.homedir(),
	projectRoot = root,
	mobileDir = appDir,
	run = execute,
	target = "all",
} = {}) {
	const results = [];
	const add = (group, name, ok, detail, optional = false) => {
		results.push({ group, name, status: ok ? "OK" : optional ? "WARN" : "MISSING", detail });
	};
	const command = (group, name, executable, args, optional = false, cwd = projectRoot) => {
		const result = run(executable, args, cwd);
		add(
			group,
			name,
			result.ok,
			result.ok ? result.output.split("\n")[0] || "available" : result.error || "unavailable",
			optional
		);
		return result;
	};
	const exists = (group, name, location) =>
		add(group, name, fs.existsSync(location), `${location}${fs.existsSync(location) ? "" : " (not found)"}`);

	const packageJson = JSON.parse(fs.readFileSync(path.join(projectRoot, "package.json"), "utf8"));
	const nodeMajor = Number(process.versions.node.split(".")[0]);
	add("Shared", "Node.js", nodeMajor === 24, `${process.version}; required: 24`);
	const pnpm = run("pnpm", ["--version"], projectRoot);
	const expectedPnpm = packageJson.packageManager.replace(/^pnpm@/, "");
	add(
		"Shared",
		"pnpm",
		pnpm.ok && pnpm.output === expectedPnpm,
		pnpm.ok ? `${pnpm.output}; pinned: ${expectedPnpm}` : pnpm.error || "unavailable"
	);
	command("Shared", "npm", "npm", ["--version"]);
	exists("Shared", "Workspace dependencies", path.join(projectRoot, "node_modules", ".modules.yaml"));
	exists("Shared", "React Native dependency", path.join(mobileDir, "node_modules", "react-native", "package.json"));
	command("Optional", "Git", "git", ["--version"], true);
	command("Optional", "GitHub CLI (publishing)", "gh", ["--version"], true);

	function checkJava() {
		const group = "Android";
		const java = run("java", ["-version"], projectRoot);
		const javaVersion = (java.error + "\n" + java.output).match(/version "([^"]+)"/)?.[1];
		const javaMajor = Number(javaVersion?.split(".")[0]);
		add(
			group,
			"Java",
			java.ok && javaMajor === 21,
			javaVersion
				? `${javaVersion}; JDK 21 recommended (Gradle may use a configured JDK)`
				: java.error || "unavailable",
			java.ok && javaMajor >= 17
		);
		command(group, "Java compiler (JDK)", "javac", ["-version"]);
	}

	function checkAndroid() {
		const group = "Android";
		checkJava();
		const defaultSdk =
			platform === "win32"
				? path.join(env.LOCALAPPDATA ?? path.join(home, "AppData", "Local"), "Android", "Sdk")
				: platform === "darwin"
					? path.join(home, "Library", "Android", "sdk")
					: path.join(home, "Android", "Sdk");
		const sdk = [env.ANDROID_HOME, env.ANDROID_SDK_ROOT, defaultSdk].find(
			candidate => candidate && fs.existsSync(candidate)
		);
		add(group, "Android SDK", Boolean(sdk), sdk ?? "Set ANDROID_HOME or install the Android SDK");
		const gradle = fs.readFileSync(path.join(mobileDir, "android", "build.gradle"), "utf8");
		const setting = name => {
			const match = gradle.match(new RegExp(`\\b${name}\\s*=\\s*"?([\\d.]+)"?`));
			if (!match) throw new Error(`Could not read ${name} from android/build.gradle`);
			return match[1];
		};
		const compileSdk = setting("compileSdkVersion");
		const platformDirectories = [`android-${compileSdk}`];
		if (!compileSdk.includes(".")) platformDirectories.push(`android-${compileSdk}.0`);
		const platformDir =
			sdk &&
			platformDirectories.find(directory => fs.existsSync(path.join(sdk, "platforms", directory, "android.jar")));
		/** @type {[string, string[]][]} */
		const sdkItems = [
			[`SDK platform ${compileSdk}`, ["platforms", platformDir ?? platformDirectories[0], "android.jar"]],
			[
				`Build tools ${setting("buildToolsVersion")}`,
				["build-tools", setting("buildToolsVersion"), "source.properties"],
			],
			[`NDK ${setting("ndkVersion")}`, ["ndk", setting("ndkVersion"), "source.properties"]],
		];
		for (const [name, parts] of sdkItems) {
			if (sdk) exists(group, name, path.join(sdk, ...parts));
			else add(group, name, false, "Android SDK not found");
		}
		checkAndroidDevices(sdk);
		add(
			group,
			"SDK configuration",
			true,
			"Gradle may use android/local.properties instead of the SDK shown above; run mobile:android:setup to configure it."
		);
	}

	function checkAndroidDevices(sdk) {
		const group = "Android";
		const adb = sdk ? path.join(sdk, "platform-tools", platform === "win32" ? "adb.exe" : "adb") : "adb";
		const emulator = sdk ? path.join(sdk, "emulator", platform === "win32" ? "emulator.exe" : "emulator") : "emulator";
		const adbResult = command(group, "Platform-Tools (adb)", adb, ["version"]);
		const emulatorResult = command(group, "Android Emulator", emulator, ["-version"]);
		if (adbResult.ok) {
			const devices = run(adb, ["devices"], projectRoot);
			const connected = devices.output
				.split("\n")
				.slice(1)
				.filter(line => /\sdevice\s*$/.test(line));
			add(
				group,
				"Connected Android device",
				devices.ok && connected.length > 0,
				devices.ok
					? `${connected.length} ready device(s); needed to run the app`
					: devices.error || "Could not list devices",
				true
			);
		}
		if (emulatorResult.ok) {
			const avds = run(emulator, ["-list-avds"], projectRoot);
			add(
				group,
				"Android virtual device",
				avds.ok && Boolean(avds.output),
				avds.ok ? avds.output || "No virtual devices configured" : avds.error || "Could not list virtual devices",
				true
			);
		}
	}

	function checkSimulator(group) {
		const runtimes = run("xcrun", ["simctl", "list", "runtimes", "--json"], projectRoot);
		if (runtimes.ok) {
			try {
				const available = JSON.parse(runtimes.output).runtimes.filter(
					runtime =>
						runtime.isAvailable &&
						(runtime.platform === "iOS" ||
							/^com\.apple\.CoreSimulator\.SimRuntime\.iOS-/i.test(runtime.identifier ?? ""))
				);
				add(
					group,
					"iOS Simulator runtime",
					available.length > 0,
					available.length ? available.map(runtime => runtime.name).join(", ") : "No available iOS runtime"
				);
			} catch (error) {
				add(group, "iOS Simulator runtime", false, `Could not parse simulator runtimes: ${error.message}`);
			}
		} else add(group, "iOS Simulator runtime", false, runtimes.error || "Could not list runtimes");
		const devices = run("xcrun", ["simctl", "list", "devices", "booted", "--json"], projectRoot);
		if (devices.ok) {
			try {
				const booted = Object.values(JSON.parse(devices.output).devices)
					.flat()
					.filter(device => device.state === "Booted");
				add(
					group,
					"Booted iOS simulator",
					booted.length > 0,
					booted.map(device => device.name).join(", ") || "No booted simulator; needed to run the app",
					true
				);
			} catch (error) {
				add(group, "Booted iOS simulator", false, `Could not parse simulator devices: ${error.message}`, true);
			}
		} else add(group, "Booted iOS simulator", false, devices.error || "Could not list devices", true);
	}

	function checkIos() {
		const group = "iOS";
		if (platform !== "darwin") {
			add(group, "macOS", false, "iOS development requires macOS and Xcode", target === "all");
		} else {
			let developerDirDetail = env.DEVELOPER_DIR ?? "";
			if (!developerDirDetail) {
				developerDirDetail =
					"Not set. Run: DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer pnpm mobile:check\n" +
					"Use the same DEVELOPER_DIR prefix for all other iOS commands unless it is already set in your environment. Adjust the path if Xcode is installed elsewhere.";
			}
			add(group, "DEVELOPER_DIR", Boolean(env.DEVELOPER_DIR), developerDirDetail, true);
			command(group, "Ruby", "ruby", ["--version"]);
			const bundle = command(group, "Bundler", "bundle", ["--version"], false, mobileDir);
			if (bundle.ok) command(group, "Bundled gems (including CocoaPods)", "bundle", ["check"], false, mobileDir);
			const xcode = command(group, "Xcode (active selection)", "xcodebuild", ["-version"]);
			if (xcode.ok) {
				command(group, "Xcode first-launch setup and license", "xcodebuild", ["-checkFirstLaunchStatus"]);
				command(group, "iOS Simulator SDK", "xcrun", ["--sdk", "iphonesimulator", "--show-sdk-version"]);
				checkSimulator(group);
			} else {
				const developerDir = "/Applications/Xcode.app/Contents/Developer";
				const installed = run("xcodebuild", ["-version"], projectRoot, {
					env: { ...env, DEVELOPER_DIR: developerDir },
				});
				if (installed.ok) {
					add(
						group,
						"Xcode installation",
						true,
						`${installed.output.split("\n")[0]} found at ${developerDir}. Set DEVELOPER_DIR to this path when running the check and iOS build commands.`
					);
				}
			}
			exists(group, "CocoaPods installation", path.join(mobileDir, "ios", "Pods", "Manifest.lock"));
			const manifest = path.join(mobileDir, "ios", "Pods", "Manifest.lock");
			const lock = path.join(mobileDir, "ios", "Podfile.lock");
			if (fs.existsSync(manifest) && fs.existsSync(lock)) {
				add(
					group,
					"CocoaPods lockfile",
					fs.readFileSync(manifest, "utf8") === fs.readFileSync(lock, "utf8"),
					"Pods/Manifest.lock compared with Podfile.lock"
				);
			}
		}
	}
	if (target !== "ios") checkAndroid();
	if (target !== "android") checkIos();
	return results;
}

export function formatReport(results, { color = false } = {}) {
	const paint = (text, code) => (color ? `\x1b[${code}m${text}\x1b[0m` : text);
	const colors = { OK: "32", WARN: "33", MISSING: "31" };
	const groups = new Map();
	for (const result of results) {
		if (!groups.has(result.group)) groups.set(result.group, []);
		groups.get(result.group).push(result);
	}

	const lines = [paint("Mobile development environment", "1"), "=============================="];
	for (const group of new Set(["Shared", "Android", "iOS", "Optional", ...groups.keys()])) {
		if (!groups.has(group)) continue;
		lines.push("", paint(group, "1"), "-".repeat(group.length));
		for (const result of groups.get(group)) {
			const status = `[${result.status.padEnd(7)}]`;
			lines.push(`  ${paint(status, colors[result.status])} ${result.name}`);
			for (const line of result.detail.split(/\r?\n/)) lines.push(`            ${line}`);
		}
	}

	const count = status => results.filter(result => result.status === status).length;
	lines.push(
		"",
		paint("Summary", "1"),
		`  Passed: ${count("OK")} | Warnings: ${count("WARN")} | Required failures: ${count("MISSING")}`,
		"  Warnings may need attention but do not affect the exit status."
	);
	return lines.join("\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
	const args = process.argv.slice(2);
	if (args.length > 1 || (args[0] && !["all", "android", "ios"].includes(args[0]))) {
		console.error("Usage: node apps/patient-mobile/check.mjs [all|android|ios]");
		process.exitCode = 2;
	} else {
		try {
			const results = checkMobile({ target: args[0] ?? "all" });
			console.log(formatReport(results, { color: Boolean(process.stdout.isTTY && !process.env.NO_COLOR) }));
			const missing = results.filter(result => result.status === "MISSING").length;
			if (missing) process.exitCode = 1;
		} catch (error) {
			console.error(`Mobile check failed: ${error.message}`);
			process.exitCode = 1;
		}
	}
}
