/**
 * 实时数据的唯一来源：优先 WebSocket（/api/ws），连不上就退到轮询 /api/nodes。
 *
 * 上游的 WebSocketProvider 原本每 2 秒调一次 Komari 的 `common:getNodesLatestStatus`；
 * 极简探针的 WS 与 /api/nodes 推的是**同一个帧**（{admin, nodes}），所以这里把
 * 「取快照」收成一处，组件侧只看订阅回调，不再直接摸网络。
 */
import { endpoints, fetchSnapshot } from "./endpoints";
import type { MonitorSnapshot } from "./types";

type Listener = (snapshot: MonitorSnapshot) => void;

let latest: MonitorSnapshot | null = null;
let lastAt = 0;
let listeners = new Set<Listener>();
let started = false;
let socket: WebSocket | null = null;
let socketUp = false;
let pollTimer: number | null = null;
let reconnectTimer: number | null = null;
let connectTimer: number | null = null;
let silenceTimer: number | null = null;
let reconnectDelay = 2000;
let polling = false;

const CONNECT_TIMEOUT_MS = 8000;
const SILENCE_TIMEOUT_MS = 8000;

export function getSnapshot(): MonitorSnapshot | null {
	return latest;
}

export function snapshotAge(): number {
	return latest ? Date.now() - lastAt : Number.POSITIVE_INFINITY;
}

/** 订阅快照；订阅时如果已有数据会立刻回调一次。返回取消订阅函数。 */
export function subscribeSnapshot(listener: Listener): () => void {
	listeners.add(listener);
	if (latest) listener(latest);
	return () => {
		listeners.delete(listener);
	};
}

function emit(snapshot: MonitorSnapshot): void {
	latest = snapshot;
	lastAt = Date.now();
	for (const listener of [...listeners]) {
		try {
			listener(snapshot);
		} catch (error) {
			console.warn("snapshot listener failed:", error);
		}
	}
}

/** 主动拉一次快照；1.5 秒内的数据直接复用（WS 正常时基本不会走到网络）。 */
export async function refreshSnapshot(force = false): Promise<MonitorSnapshot> {
	if (!force && latest && Date.now() - lastAt < 1500) return latest;
	const data = await fetchSnapshot();
	if (data && Array.isArray(data.nodes)) emit(data);
	return latest ?? { admin: false, nodes: [] };
}

/** 还没有任何快照时，等第一次 HTTP 结果；否则立刻返回缓存。 */
export async function ensureSnapshot(): Promise<MonitorSnapshot> {
	return latest ?? refreshSnapshot(true);
}

/** 启动实时连接（幂等）。App 挂载时调一次即可。 */
export function startLive(): void {
	if (started) return;
	started = true;
	refreshSnapshot(true).catch(() => {
		// 首帧失败就等 WS / 轮询重试
	});
	connect();
}

export function stopLiveForTests(): void {
	started = false;
	socket?.close();
	socket = null;
	socketUp = false;
	stopPolling();
	if (reconnectTimer !== null) {
		window.clearTimeout(reconnectTimer);
		reconnectTimer = null;
	}
	clearConnectionTimers();
	latest = null;
	lastAt = 0;
}

function clearConnectionTimers(): void {
	if (connectTimer !== null) {
		window.clearTimeout(connectTimer);
		connectTimer = null;
	}
	if (silenceTimer !== null) {
		window.clearTimeout(silenceTimer);
		silenceTimer = null;
	}
}

/**
 * WS 握手成功但一直不推帧时（反代吞了 Upgrade、后端卡死），不能干等：
 * 静默 8 秒就先把轮询开起来；等 WS 真的来帧了再停掉轮询。
 */
function armSilenceWatchdog(): void {
	if (silenceTimer !== null) window.clearTimeout(silenceTimer);
	silenceTimer = window.setTimeout(() => {
		silenceTimer = null;
		startPolling();
	}, SILENCE_TIMEOUT_MS);
}

function websocketUrl(): string {
	const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
	return `${protocol}//${window.location.host}${endpoints.ws}`;
}

function connect(): void {
	if (socket) return;
	let next: WebSocket;
	try {
		next = new WebSocket(websocketUrl());
	} catch {
		startPolling();
		return;
	}
	socket = next;

	connectTimer = window.setTimeout(() => {
		connectTimer = null;
		if (socket === next && next.readyState !== WebSocket.OPEN) {
			try {
				next.close();
			} catch {
				// onclose 负责重连
			}
		}
	}, CONNECT_TIMEOUT_MS);

	next.onopen = () => {
		if (connectTimer !== null) {
			window.clearTimeout(connectTimer);
			connectTimer = null;
		}
		socketUp = true;
		reconnectDelay = 2000;
		stopPolling();
		armSilenceWatchdog();
	};

	next.onmessage = (event) => {
		armSilenceWatchdog();
		if (polling) stopPolling();
		try {
			const frame = JSON.parse(String(event.data)) as MonitorSnapshot;
			if (frame && Array.isArray(frame.nodes)) emit(frame);
		} catch {
			// 非 JSON 帧（心跳之类）忽略
		}
	};

	next.onerror = () => {
		// onclose 会跟着来，统一在那里重连
	};

	next.onclose = () => {
		socketUp = false;
		socket = null;
		clearConnectionTimers();
		startPolling();
		scheduleReconnect();
	};
}

function scheduleReconnect(): void {
	if (reconnectTimer !== null) return;
	reconnectTimer = window.setTimeout(() => {
		reconnectTimer = null;
		reconnectDelay = Math.min(reconnectDelay * 2, 30000);
		if (!socketUp) connect();
	}, reconnectDelay);
}

function startPolling(): void {
	if (polling) return;
	polling = true;
	const tick = () => {
		// 轮询只在 WS 断开或静默时运行；WS 来帧时 onmessage 会把它停掉
		refreshSnapshot(true).catch(() => {
			// 下一轮再试
		});
	};
	tick();
	pollTimer = window.setInterval(tick, 5000);
}

function stopPolling(): void {
	polling = false;
	if (pollTimer !== null) {
		window.clearInterval(pollTimer);
		pollTimer = null;
	}
}
