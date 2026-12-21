import { PermissionsAndroid, Platform } from "react-native";

export class LocalNetworkPermissionError extends Error {
	constructor() {
		super("Local network access is required. Allow Nearby devices access in Android settings and try again.");
		this.name = "LocalNetworkPermissionError";
	}
}

function isLocalUrl(url: string): boolean {
	const host = /^https?:\/\/(?:[^@/]+@)?(\[[^\]]+\]|[^:/?#]+)/i.exec(url)?.[1]?.toLowerCase();
	if (!host) return false;
	if (host === "localhost" || host.endsWith(".local") || host === "[::1]") return true;
	if (/^\[(?:fc|fd|fe[89ab])/i.test(host)) return true;
	return isLocalIpv4(host);
}

function isLocalIpv4(host: string): boolean {
	const parts = host.split(".").map(Number);
	if (parts.length !== 4 || parts.some(part => !Number.isInteger(part) || part < 0 || part > 255)) return false;
	const [a, b] = parts;
	return (
		a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254)
	);
}

let pendingPermission: Promise<void> | null = null;

export async function ensureLocalNetworkPermission(url: string): Promise<void> {
	if (Platform.OS !== "android" || Number(Platform.Version) < 37 || !isLocalUrl(url)) return;
	pendingPermission ??= (async (): Promise<void> => {
		const permission = PermissionsAndroid.PERMISSIONS.ACCESS_LOCAL_NETWORK;
		if (await PermissionsAndroid.check(permission)) return;
		const result = await PermissionsAndroid.request(permission);
		if (result !== PermissionsAndroid.RESULTS.GRANTED) throw new LocalNetworkPermissionError();
	})().finally(() => {
		pendingPermission = null;
	});
	await pendingPermission;
}
