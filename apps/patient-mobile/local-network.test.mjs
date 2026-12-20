import assert from "node:assert/strict";
import { mock, test } from "node:test";

const platform = { OS: "android", Version: 37 };
let granted = false;
let result = "granted";
let requests = 0;
const permissions = {
	PERMISSIONS: { ACCESS_LOCAL_NETWORK: "android.permission.ACCESS_LOCAL_NETWORK" },
	RESULTS: { GRANTED: "granted" },
	check: () => Promise.resolve(granted),
	request: () => {
		requests++;
		return Promise.resolve(result);
	},
};

mock.module("react-native", { namedExports: { PermissionsAndroid: permissions, Platform: platform } });
const { ensureLocalNetworkPermission, LocalNetworkPermissionError } = await import("./src/api/localNetwork.ts");

void test("requests local network access only when needed and handles denial", async () => {
	await ensureLocalNetworkPermission("https://example.com");
	platform.Version = 36;
	await ensureLocalNetworkPermission("http://10.0.2.2:8180");
	platform.Version = 37;
	platform.OS = "ios";
	await ensureLocalNetworkPermission("http://192.168.1.1:3001");
	assert.equal(requests, 0);

	platform.OS = "android";
	await Promise.all([
		ensureLocalNetworkPermission("http://10.0.2.2:8180"),
		ensureLocalNetworkPermission("http://192.168.1.1:3001"),
	]);
	assert.equal(requests, 1);

	granted = true;
	await ensureLocalNetworkPermission("http://10.0.2.2:8180");
	assert.equal(requests, 1);

	granted = false;
	result = "denied";
	await assert.rejects(ensureLocalNetworkPermission("http://10.0.2.2:8180"), LocalNetworkPermissionError);
	result = "granted";
	await ensureLocalNetworkPermission("http://10.0.2.2:8180");
	assert.equal(requests, 3);
});
