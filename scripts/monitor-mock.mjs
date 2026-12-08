// 本地开发用的极简探针桩服务器：/api/nodes、/api/me、/api/themes/nezha/config、
// /api/nodes/:id/metrics（ping）与 /api/ws。数据取自真实 hub 的 7 台机器快照。
//
//   node scripts/monitor-mock.mjs        # 监听 18008
//   pnpm dev                             # vite 把 /api 代理过来
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { WebSocketServer } from "ws";

const PORT = Number(process.env.MOCK_PORT || 18008);
const nodesFixture = JSON.parse(readFileSync(new URL("./fixtures-nodes.json", import.meta.url), "utf8"));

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

const server = createServer((req, res) => {
	const url = new URL(req.url || "/", `http://127.0.0.1:${PORT}`);
	const send = (status, body, type = "application/json") => {
		res.writeHead(status, { "content-type": type, "cache-control": "no-store" });
		res.end(typeof body === "string" ? body : JSON.stringify(body));
	};

	if (url.pathname === "/api/nodes") return send(200, nodesFixture);
	if (url.pathname === "/api/me")
		return send(200, {
			authed: false,
			github: false,
			public_page: true,
			site: "",
			site_name: "Umaru’s Probe",
			history_days: 30,
		});
	if (url.pathname === "/api/themes/nezha/config") return send(200, {});

	const metrics = /^\/api\/nodes\/(\d+)\/metrics$/.exec(url.pathname);
	if (metrics) {
		const id = Number(metrics[1]);
		const hours = Number(url.searchParams.get("hours") || 24);
		if (url.searchParams.get("series") === "ping") return send(200, pingHistory(id, hours));
		return send(200, { metrics: [], ping: [], probes: {}, loss: {} });
	}

	return send(404, { error: "not found" }, "text/plain");
});

const wss = new WebSocketServer({ noServer: true });

server.on("upgrade", (req, socket, head) => {
	const url = new URL(req.url || "/", `http://127.0.0.1:${PORT}`);
	if (url.pathname !== "/api/ws") {
		socket.destroy();
		return;
	}
	wss.handleUpgrade(req, socket, head, (ws) => {
		wss.emit("connection", ws, req);
	});
});

wss.on("connection", (ws) => {
	const push = () => {
		// 轻微抖动，让数字看起来是活的
		const nodes = nodesFixture.nodes.map((node) => {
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
