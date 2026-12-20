import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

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
