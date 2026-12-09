/**
 * 把极简探针的快照翻译成 **Komari 后端的数据形状**。
 *
 * 上游 nezha-dash-v1 这一支本来就是在 Komari 上跑的：它内部先调
 * `common:getNodes` / `common:getNodesLatestStatus` 拿到 Komari 的节点表与最新状态，
 * 再由 `komariToNezhaWebsocketResponse` 转成哪吒视图模型。
 *
 * 移植到极简探针时，最省事、也最不容易碰坏 UI 的边界就在这里：
 * 我们只负责「Monitor 的 /api/nodes → Komari 的两个形状」，
 * 上游自己的那层转换、组件与样式全部原样保留。
 */
import type { MonitorHistory, MonitorNode, MonitorSnapshot } from "./types";

const num = (value: unknown, fallback = 0): number =>
	typeof value === "number" && Number.isFinite(value) ? value : fallback;

/** 探针节点 id → Komari 的 uuid（只在本适配层内部使用）。 */
export function uuidOf(id: number): string {
	return `n${id}`;
}

export function idFromUuid(uuid: string | null | undefined): number | null {
	const text = String(uuid ?? "");
	const match = /^n(\d+)$/.exec(text);
	return match ? Number(match[1]) : null;
}

/** 秒级时间戳 → ISO；0/缺失给一个不会让 dayjs 炸的纪元值。 */
function isoFromSeconds(seconds?: number | null): string {
	return typeof seconds === "number" && Number.isFinite(seconds) && seconds > 0
		? new Date(seconds * 1000).toISOString()
		: new Date(0).toISOString();
}

/**
 * 探针的 billing_cycle 是字符串枚举，Komari 那边是「周期天数」。
 * 上游的 deriveCycleLabel() 按 30/92/184/365/730/1095 认月/季/半年/年/2年/3年。
 */
export function cycleDays(cycle?: string | null): number {
	switch (String(cycle ?? "").toLowerCase()) {
		case "monthly":
		case "month":
			return 30;
		case "quarterly":
		case "quarter":
			return 92;
		case "semiannually":
		case "semiannual":
		case "semi-annually":
		case "semi-annual":
		case "half-year":
		case "halfyear":
		case "halfyearly":
			return 184;
		case "yearly":
		case "annually":
		case "year":
			return 365;
		case "biennially":
		case "biennial":
			return 730;
		case "triennially":
		case "triennial":
			return 1095;
		case "onetime":
		case "one-time":
		case "one_time":
		case "once":
			return -1;
		default:
			return 0;
	}
}

/** Komari `common:getNodes` 的节点对象（只列上游真正读的字段）。 */
export interface KomariNode {
	uuid: string;
	name: string;
	group: string;
	os: string;
	kernel_version: string;
	cpu_name: string;
	gpu_name: string;
	mem_total: number;
	disk_total: number;
	swap_total: number;
	arch: string;
	region: string;
	weight: number;
	traffic_limit: number;
	traffic_limit_type: string;
	traffic_reset_day: number;
	expired_at: string;
	price: number | null;
	currency: string;
	billing_cycle: number;
	auto_renewal: boolean;
	public_remark: string;
	tags: string;
	ipv4: boolean;
	ipv6: boolean;
	created_at: string;
}

/**
 * Monitor 节点 → Komari 节点。
 *
 * 字段口径：
 * - `price`：探针里 0 表示「明确免费」，null/缺失表示没填；Komari 那边反过来用 -1 表示免费，
 *   所以 0 → -1、null 原样保留（上游 buildPublicNoteFromNode 会据此决定是否生成账单芯片）。
 * - `weight`：探针的 sort 是升序优先级；上游 display_index = -weight，而默认排序是 desc，
 *   所以 weight 直接取 sort，最终展示顺序与探针一致（0 在前）。
 * - `region`：探针给 ISO-3166 alpha-2，上游 countryFlagToCode() 原样认。
 */
export function toKomariNode(node: MonitorNode): KomariNode {
	const metrics = node.metrics ?? {};
	const price =
		node.price === null || node.price === undefined
			? null
			: node.price === 0
				? -1
				: node.price;

	const billingCycle = cycleDays(node.billing_cycle);
	const priceMissing = price === null || price === undefined;
	// 探针允许「填了价格 / 周期但不填到期日」（例如一次性买断或免费机）。
	// 上游的账单块以 expired_at 为开关：没有到期日就整块不渲染，价格也不会出现。
	// 这里对「有价格或周期但没有到期日」的节点补一个 0000-00-00（上游会显示成「永久」）。
	const expiredAt =
		(node.expires_at ?? "").trim() !== ""
			? String(node.expires_at)
			: !priceMissing || billingCycle !== 0
				? "0000-00-00"
				: "";

	return {
		uuid: uuidOf(node.id),
		name: node.name ?? "",
		group: node.group ?? "",
		os: node.os ?? "",
		kernel_version: node.kernel ?? "",
		cpu_name: node.cpu_name ?? "",
		gpu_name: "",
		mem_total: num(node.mem_total, num(metrics.mem_total)),
		disk_total: num(node.disk_total, num(metrics.disk_total)),
		swap_total: num(node.swap_total, num(metrics.swap_total)),
		arch: node.arch ?? "",
		region: String(node.country ?? "").toUpperCase(),
		weight: num(node.sort, 0),
		traffic_limit: num(node.traffic_limit, 0),
		traffic_limit_type: node.traffic_mode ?? "sum",
		traffic_reset_day: num(node.traffic_reset_day, 0),
		expired_at: expiredAt,
		price,
		currency: node.currency ?? "",
		billing_cycle: billingCycle,
		auto_renewal: false,
		public_remark: node.public_remark ?? "",
		// 极简探针的公开接口不下发 tags；保留空串，让上游的标签解析走「无」分支。
		tags: "",
		ipv4: false,
		ipv6: false,
		created_at: "",
	};
}

/** Komari `common:getNodesLatestStatus` 的一条状态。 */
export interface KomariStatus {
	online: boolean;
	time: string;
	cpu: number;
	ram: number;
	swap: number;
	disk: number;
	net_total_down: number;
	net_total_up: number;
	net_in: number;
	net_out: number;
	uptime: number;
	load: number;
	load5: number;
	load15: number;
	connections: number;
	connections_udp: number;
	process: number;
	temp: number;
	gpu: number;
}

/**
 * Monitor 节点 → Komari 最新状态。
 *
 * 流量口径与「 nezha 移植」一致：上游卡片上的「累计流量」取的是本计费周期
 * （探针公开接口只有 month_rx/month_tx，没有自开机累计），速率是瞬时字节/秒。
 */
export function toKomariStatus(node: MonitorNode): KomariStatus {
	const metrics = node.metrics ?? {};
	const load = Array.isArray(metrics.load) ? metrics.load : [];

	return {
		online: node.online === true,
		time: isoFromSeconds(node.last_seen),
		cpu: num(metrics.cpu),
		ram: num(metrics.mem_used),
		swap: num(metrics.swap_used),
		disk: num(metrics.disk_used),
		net_total_down: num(metrics.month_rx, num(node.month_rx, num(node.total_rx))),
		net_total_up: num(metrics.month_tx, num(node.month_tx, num(node.total_tx))),
		net_in: num(metrics.net_rx),
		net_out: num(metrics.net_tx),
		uptime: num(metrics.uptime),
		load: num(load[0]),
		load5: num(load[1]),
		load15: num(load[2]),
		connections: num(metrics.tcp),
		connections_udp: num(metrics.udp),
		process: num(metrics.procs),
		temp: 0,
		gpu: 0,
	};
}

/** `common:getNodes` 的返回：uuid → 节点。 */
export function toKomariNodeMap(snapshot: MonitorSnapshot): Record<string, KomariNode> {
	const result: Record<string, KomariNode> = {};
	for (const node of snapshot.nodes ?? []) result[uuidOf(node.id)] = toKomariNode(node);
	return result;
}

/** `common:getNodesLatestStatus` 的返回：uuid → 状态。 */
export function toKomariStatusMap(snapshot: MonitorSnapshot): Record<string, KomariStatus> {
	const result: Record<string, KomariStatus> = {};
	for (const node of snapshot.nodes ?? []) result[uuidOf(node.id)] = toKomariStatus(node);
	return result;
}

/** Komari `common:getRecords` 的 ping 记录形状。 */
export interface KomariPingRecord {
	task_id: number;
	time: string;
	value: number;
}

export interface KomariPingTask {
	id: number;
	name: string;
	clients: string[];
}

/**
 * Monitor 的 ping 历史 → Komari `common:getRecords` 的 `{tasks, records}`。
 *
 * 探针的 `latency` 可能是 null（丢包），统一写成 -1 —— 上游对 -1 的处理
 * （替换成上一个正常值 + 算丢包率 + 画红点）已经写好了。
 */
export function toKomariPingRecords(
	uuid: string,
	history: MonitorHistory,
): { tasks: KomariPingTask[]; records: KomariPingRecord[] } {
	const probes = history.probes ?? {};
	const tasks = Object.entries(probes)
		.map(([id, name]) => ({ id: Number(id), name: String(name), clients: [uuid] }))
		.filter((task) => Number.isFinite(task.id))
		.sort((a, b) => a.id - b.id);

	const records: KomariPingRecord[] = [];
	for (const row of history.ping ?? []) {
		const raw = row.latency;
		const latency = raw === null || raw === undefined ? Number.NaN : Number(raw);
		records.push({
			task_id: row.task_id,
			time: new Date(row.ts * 1000).toISOString(),
			value: Number.isFinite(latency) && latency >= 0 ? latency : -1,
		});
	}
	records.sort((a, b) => Date.parse(a.time) - Date.parse(b.time));
	return { tasks, records };
}
