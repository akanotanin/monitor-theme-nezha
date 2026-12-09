// 本地开发 / 验收用的极简探针桩服务器。
//
//   node scripts/monitor-mock.mjs        # 监听 18008
//   pnpm dev                             # vite 把 /api 代理过来
//
// 默认数据取自 fixtures-nodes.json（虚构的 8 台机器）。把场景写到
// scripts/mock-scenario.json（gitignore）后无需重启即可切换：
//   { "config": {...}, "nodes": [...], "nodeCount": 3, "offline": true,
//     "me": {"site_name":"..."}, "ping": "none"|"error",
//     "ws": "ok"|"silent"|"off" }
import { createServer } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { WebSocketServer } from "ws";

const PORT = Number(process.env.MOCK_PORT || 18008);
const fixture = JSON.parse(readFileSync(new URL("./fixtures-nodes.json", import.meta.url), "utf8"));
const scenarioUrl = new URL("./mock-scenario.json", import.meta.url);

function scenario() {
	try {
		if (!existsSync(scenarioUrl)) return {};
		return JSON.parse(readFileSync(scenarioUrl, "utf8"));
	} catch {
		return {};
	}
}

const PROBES = {
	1: "北京电信",
	2: "北京联通",
	3: "北京移动",
	4: "上海电信",
	5: "上海联通",
	6: "上海移动",
	7: "广州电信",
	8: "广州联通",
	9: "广州移动",
};
const NOW = () => Math.floor(Date.now() / 1000);

function pingHistory(id, hours) {
	const taskIds = Object.keys(PROBES).map(Number).sort((a, b) => a - b);
	const rows = [];
	const seed = id * 13;
	const step = hours <= 24 ? 60 : 3600;
	const count = Math.min(Math.round((hours * 3600) / step), hours <= 24 ? 24 * 60 : 720);
	const start = NOW() - count * step;

	for (const task of taskIds) {
		for (let i = 0; i < count; i += 1) {
			const wave = Math.sin((i + seed + task * 7) / 23) * 12;
			const base = 90 + seed * 4 + task * 9 + wave;
			const lost = (id === 1 || id === 4) && (i + task + seed) % 97 === 0;
			rows.push({
				task_id: task,
				ts: start + i * step,
				latency: lost ? -1 : Math.max(1, Math.round(base)),
				band: lost ? null : [Math.round(base) - 6, Math.round(base) + 8],
			});
		}
	}
	return { metrics: [], ping: rows, probes: PROBES, loss: {}, step };
}

function currentNodes() {
	const sc = scenario();
	let nodes = Array.isArray(sc.nodes) ? sc.nodes : fixture.nodes;
	if (typeof sc.nodeCount === "number") nodes = nodes.slice(0, sc.nodeCount);
	nodes = nodes.map((node) => ({ ...node, metrics: { ...(node.metrics || {}) } }));
	if (sc.offline === true) nodes = nodes.map((node) => ({ ...node, online: false, last_seen: NOW() - 3600 }));
	if (sc.broken === true) nodes = nodes.map((node, index) => (index === 0 ? { ...node, metrics: undefined } : node));
	return nodes;
}

const server = createServer((req, res) => {
	const sc = scenario();
	const url = new URL(req.url || "/", `http://127.0.0.1:${PORT}`);
	const send = (status, body, type = "application/json") => {
		res.writeHead(status, { "content-type": type, "cache-control": "no-store" });
		res.end(typeof body === "string" ? body : JSON.stringify(body));
	};

	if (url.pathname === "/api/nodes") return send(200, { admin: false, nodes: currentNodes() });
	if (url.pathname === "/api/me")
		return send(200, {
			authed: false,
			github: false,
			public_page: true,
			site: "",
			site_name: "Monitor Demo",
			history_days: 30,
			...(sc.me || {}),
		});
	if (url.pathname === "/api/themes/nezha/config") return send(200, sc.config || {});

	const metrics = /^\/api\/nodes\/(\d+)\/metrics$/.exec(url.pathname);
	if (metrics) {
		const id = Number(metrics[1]);
		const hours = Number(url.searchParams.get("hours") || 24);
		if (sc.ping === "error") return send(500, { error: "ping history unavailable" }, "text/plain");
		if (sc.ping === "none") return send(200, { metrics: [], ping: [], probes: {}, loss: {} });
		if (url.searchParams.get("series") === "ping") return send(200, pingHistory(id, hours));
		return send(200, { metrics: [], ping: [], probes: {}, loss: {} });
	}

	return send(404, { error: "not found" }, "text/plain");
});

const wss = new WebSocketServer({ noServer: true });

server.on("upgrade", (req, socket, head) => {
	const sc = scenario();
	const url = new URL(req.url || "/", `http://127.0.0.1:${PORT}`);
	if (url.pathname !== "/api/ws" || sc.ws === "off") {
		socket.destroy();
		return;
	}
	wss.handleUpgrade(req, socket, head, (ws) => {
		wss.emit("connection", ws, req);
	});
});

wss.on("connection", (ws) => {
	const sc = scenario();
	if (sc.ws === "silent") return;

	const push = () => {
		const nodes = currentNodes().map((node) => {
			const metrics = { ...(node.metrics || {}) };
			const drift = Math.sin(Date.now() / 7000 + node.id) * 0.4;
			metrics.cpu = Math.max(0, Math.min(100, Number(metrics.cpu || 0) + drift));
			metrics.net_rx = Math.max(0, Math.round(Number(metrics.net_rx || 0) * (1 + drift / 20)));
			metrics.net_tx = Math.max(0, Math.round(Number(metrics.net_tx || 0) * (1 - drift / 25)));
			metrics.uptime = Number(metrics.uptime || 0) + 3;
			return { ...node, last_seen: NOW(), metrics };
		});
		ws.send(JSON.stringify({ admin: false, nodes }));
	};
	push();
	const timer = setInterval(push, 3000);
	ws.on("close", () => clearInterval(timer));
});

server.listen(PORT, "127.0.0.1", () => {
	console.log(`monitor mock listening on http://127.0.0.1:${PORT}`);
});
