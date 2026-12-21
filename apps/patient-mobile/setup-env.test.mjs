import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

void test("setup-env writes emulator, simulator, and explicit LAN profiles", () => {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "clinic setup env test "));
	const app = path.join(root, "apps/patient-mobile");

	try {
		fs.mkdirSync(app, { recursive: true });
		fs.copyFileSync(path.join(import.meta.dirname, "setup-env.mjs"), path.join(app, "setup-env.mjs"));

		const run = (profile, ...args) =>
			spawnSync(process.execPath, [path.join(app, "setup-env.mjs"), profile, ...args], {
				cwd: root,
				encoding: "utf8",
				env: { ...process.env, MOBILE_LAN_IP: "" },
			});
		const envPath = path.join(app, ".env");

		assert.equal(run("emulator").status, 0);
		assert.match(fs.readFileSync(envPath, "utf8"), /API_URL=http:\/\/10\.0\.2\.2:3001\/api/);

		assert.equal(run("ios-simulator").status, 0);
		assert.match(fs.readFileSync(envPath, "utf8"), /API_URL=http:\/\/localhost:3001\/api/);

		assert.equal(run("lan", "--ip=192.168.1.42").status, 0);
		assert.match(fs.readFileSync(envPath, "utf8"), /API_URL=http:\/\/192\.168\.1\.42:3001\/api/);

		assert.notEqual(run("lan", "--ip=8.8.8.8").status, 0);
		assert.notEqual(run("lan", "--ip=010.0.0.1").status, 0);
		assert.notEqual(run("invalid").status, 0);
	} finally {
		fs.rmSync(root, { recursive: true, force: true });
	}
});
