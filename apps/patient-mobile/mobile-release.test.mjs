import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

void test("mobile release validates and publishes the selected commit's version tag", t => {
	if (process.platform === "win32") {
		t.skip("Requires Bash");
		return;
	}
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "clinic-release-test-"));
	const repo = path.join(root, "repo");
	const remote = path.join(root, "remote.git");
	const workflow = fs.readFileSync(
		path.join(import.meta.dirname, "../../.github/workflows/mobile-release.yml"),
		"utf8"
	);
	const script = (name, content = workflow) => {
		const match = content
			.replace(/\r\n/g, "\n")
			.match(new RegExp(`^      - name: ${name}\\n[\\s\\S]*?^        run: \\|\\n((?:          .*\\n|\\n)+)`, "m"));
		assert.ok(match, `Missing workflow step: ${name}`);
		return match[1].replace(/^ {10}/gm, "");
	};
	const validate = script("Validate version and set versions");
	const publishTag = script("Ensure release tag");
	const crlfWorkflow = workflow.replace(/\r?\n/g, "\r\n");
	assert.equal(script("Validate version and set versions", crlfWorkflow), validate);
	assert.equal(script("Ensure release tag", crlfWorkflow), publishTag);
	const run = (command, args, options = {}) => spawnSync(command, args, { cwd: repo, encoding: "utf8", ...options });
	const git = (...args) => {
		const result = run("git", args);
		assert.equal(result.status, 0, result.stderr);
		return result.stdout.trim();
	};

	try {
		fs.mkdirSync(repo);
		git("init", "--bare", remote);
		git("init");
		git("config", "user.name", "Release Test");
		git("config", "user.email", "release-test@example.com");
		git("remote", "add", "origin", remote);
		fs.writeFileSync(path.join(repo, "package.json"), JSON.stringify({ version: "1.2.3" }));
		git("add", "package.json");
		git("commit", "-m", "Release");
		const releaseCommit = git("rev-parse", "HEAD");
		const output = path.join(root, "output");
		const env = {
			...process.env,
			GITHUB_REF: "refs/heads/main",
			GITHUB_REF_NAME: "main",
			GITHUB_SHA: releaseCommit,
			GITHUB_RUN_NUMBER: "42",
			GITHUB_OUTPUT: output,
			VERSION: "v1.2.3",
		};
		const execute = (body, overrides = {}) =>
			run("bash", ["-e", "-o", "pipefail", "-c", body], { env: { ...env, ...overrides } });

		assert.equal(execute(validate).status, 0);
		assert.match(fs.readFileSync(output, "utf8"), /version=v1\.2\.3\napp_version=1\.2\.3\nbuild_number=42/);
		assert.equal(git("ls-remote", "--tags", "origin"), "");
		const wrongRef = execute(validate, { GITHUB_REF: "refs/tags/v1.2.4", GITHUB_REF_NAME: "v1.2.4" });
		assert.notEqual(wrongRef.status, 0);
		assert.match(wrongRef.stderr, /must match the root package version/);

		const created = execute(publishTag);
		assert.equal(created.status, 0, created.stderr);
		assert.match(git("ls-remote", "--tags", "origin"), new RegExp(`^${releaseCommit}\\s+refs/tags/v1\\.2\\.3$`));
		assert.equal(execute(validate).status, 0);
		assert.equal(execute(publishTag).status, 0);

		fs.writeFileSync(path.join(repo, "change"), "new commit");
		git("add", "change");
		git("commit", "-m", "Another commit");
		const otherCommit = git("rev-parse", "HEAD");
		for (const body of [validate, publishTag]) {
			const conflict = execute(body, { GITHUB_SHA: otherCommit });
			assert.notEqual(conflict.status, 0);
			assert.match(conflict.stderr, /points to a different commit/);
		}
		assert.match(git("ls-remote", "--tags", "origin"), new RegExp(`^${releaseCommit}\\s+refs/tags/v1\\.2\\.3$`));

		fs.writeFileSync(path.join(repo, "package.json"), JSON.stringify({ version: "1.2.3-beta" }));
		const invalid = execute(validate);
		assert.notEqual(invalid.status, 0);
		assert.match(invalid.stderr, /numeric semver version/);
	} finally {
		fs.rmSync(root, { recursive: true, force: true });
	}
});
