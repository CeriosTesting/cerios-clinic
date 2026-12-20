import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const androidDir = path.join(import.meta.dirname, "android");
const mode = process.argv[2];
const tasks = {
	release: ["assembleRelease"],
	clean: ["app:clean", "assembleRelease"],
	install: ["installRelease"],
};

if (!Object.hasOwn(tasks, mode) || process.argv.length !== 3) {
	console.error("Usage: node gradle.mjs <release|clean|install>");
	process.exit(1);
}

if (mode === "clean") {
	for (const directory of ["app/.cxx", "app/build", "build"]) {
		fs.rmSync(path.join(androidDir, directory), { recursive: true, force: true });
	}
}

const isWindows = process.platform === "win32";
const wrapper = path.join(androidDir, isWindows ? "gradlew.bat" : "gradlew");
const result = isWindows
	? spawnSync(process.env.ComSpec ?? "cmd.exe", ["/d", "/s", "/c", `""${wrapper}" ${tasks[mode].join(" ")}"`], {
			cwd: androidDir,
			stdio: "inherit",
			windowsVerbatimArguments: true,
		})
	: spawnSync("sh", [wrapper, ...tasks[mode]], { cwd: androidDir, stdio: "inherit" });

if (result.error) {
	console.error("Failed to start Gradle:", result.error);
	process.exit(1);
}
if (result.signal) {
	console.error(`Gradle terminated by signal ${result.signal}`);
	process.exit(1);
}
process.exit(result.status ?? 1);
