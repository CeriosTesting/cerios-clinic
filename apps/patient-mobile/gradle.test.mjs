import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

void test("api-common peer dependencies stay aligned with the shared NestJS catalog", () => {
	const root = path.resolve(import.meta.dirname, "../..");
	const workspace = fs.readFileSync(path.join(root, "pnpm-workspace.yaml"), "utf8");
	const apiCommon = JSON.parse(fs.readFileSync(path.join(root, "packages/api-common/package.json"), "utf8"));

	for (const dependency of [
		"@nestjs/common",
		"@nestjs/core",
		"@nestjs/passport",
		"@nestjs/platform-express",
		"@nestjs/swagger",
	]) {
		const catalogMatch = workspace.match(
			new RegExp(`^  ["']?${dependency.replace("/", "\\/")}["']?: \\^(\\d+)\\.`, "m")
		);
		assert.ok(catalogMatch, `${dependency} is missing from the pnpm catalog`);
		assert.equal(
			apiCommon.peerDependencies[dependency],
			`^${catalogMatch[1]}.0.0`,
			`${dependency} peer dependency is out of sync with the pnpm catalog`
		);
	}
});

void test("mobile Android configuration remains compatible with the React Native release", () => {
	const mobileDir = import.meta.dirname;
	const gradleProperties = fs.readFileSync(path.join(mobileDir, "android/gradle.properties"), "utf8");
	const appBuildGradle = fs.readFileSync(path.join(mobileDir, "android/app/build.gradle"), "utf8");
	const packageJson = JSON.parse(fs.readFileSync(path.join(mobileDir, "package.json"), "utf8"));
	const packageLock = JSON.parse(fs.readFileSync(path.join(mobileDir, "package-lock.json"), "utf8"));

	assert.match(gradleProperties, /^android\.builtInKotlin=false$/m);
	assert.match(gradleProperties, /^android\.newDsl=false$/m);
	assert.match(appBuildGradle, /getDefaultProguardFile\("proguard-android-optimize\.txt"\)/);

	for (const dependency of ["react", "react-native"]) {
		const manifestVersion = packageJson.dependencies[dependency];
		const lockVersion = packageLock.packages[`node_modules/${dependency}`]?.version;
		assert.equal(lockVersion, manifestVersion, `${dependency} is out of sync with package-lock.json`);
	}

	const cli = "@react-native-community/cli";
	assert.equal(
		packageLock.packages[`node_modules/${cli}`]?.version,
		packageJson.devDependencies[cli],
		`${cli} is out of sync with package-lock.json`
	);
});

void test("mobile Gradle commands select the platform wrapper and propagate failures", () => {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "clinic gradle test "));
	const android = path.join(root, "android");
	const script = path.join(root, "gradle.mjs");

	try {
		fs.mkdirSync(android);
		fs.copyFileSync(path.join(import.meta.dirname, "gradle.mjs"), script);
		fs.writeFileSync(path.join(android, "gradlew"), 'printf "%s\\n" "$PWD" "$*"\nexit "${GRADLE_TEST_EXIT:-0}"\n');
		fs.writeFileSync(
			path.join(android, "gradlew.bat"),
			"@echo off\r\necho %CD%\r\necho %*\r\nif defined GRADLE_TEST_EXIT exit /b %GRADLE_TEST_EXIT%\r\n"
		);

		const run = (mode, env = {}) =>
			spawnSync(process.execPath, [script, mode], { encoding: "utf8", env: { ...process.env, ...env } });

		for (const [mode, expected] of [
			["release", "assembleRelease"],
			["install", "installRelease"],
			["clean", "app:clean assembleRelease"],
		]) {
			if (mode === "clean") {
				for (const dir of ["app/.cxx", "app/build", "build", "app/keep"]) {
					fs.mkdirSync(path.join(android, dir), { recursive: true });
				}
			}
			const result = run(mode);
			assert.equal(result.status, 0, result.stderr);
			const [cwd, args] = result.stdout.trim().split(/\r?\n/);
			assert.equal(fs.realpathSync(cwd), fs.realpathSync(android));
			assert.equal(args, expected);
		}

		for (const dir of ["app/.cxx", "app/build", "build"]) {
			assert.equal(fs.existsSync(path.join(android, dir)), false);
		}
		assert.equal(fs.existsSync(path.join(android, "app/keep")), true);
		assert.equal(run("release", { GRADLE_TEST_EXIT: "7" }).status, 7);
		assert.equal(run("invalid").status, 1);
	} finally {
		fs.rmSync(root, { recursive: true, force: true });
	}
});
