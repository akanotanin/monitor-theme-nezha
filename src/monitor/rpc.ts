/**
 * 极简探针上的 RPC2 兼容层。
 *
 * 上游（nezha-dash-v1 这一支）的数据层全部走 Komari 的 JSON-RPC：
 * `common:getNodes`、`common:getNodesLatestStatus`、`common:getMe`、`common:getRecords` …
 * 这里把同名的几个方法映射到极简探针的 REST / WS，返回**Komari 的形状**，
 * 于是上游的 nezha-api.ts / utils.ts / 组件一行都不用改。
 *
 * 没实现的 `public:queryMetrics` 故意抛「method not found」：
 * 上游对老版本 Komari 就留了 `common:getRecords` 的兜底路径，让它走那条即可。
 */
import { fetchHistory, fetchMe } from "./endpoints";
import {
	idFromUuid,
	toKomariNodeMap,
	toKomariPingRecords,
	toKomariStatusMap,
} from "./mapping";
import { ensureSnapshot } from "./store";

type RpcParams = Record<string, unknown> | undefined;

interface BatchRequest {
	method: string;
	params?: unknown;
	notification?: boolean;
}

const METHOD_NOT_FOUND = "RPC Error -32601: method not found";

export class MonitorRpcClient {
	state = "connected" as const;

	async call<TParams = unknown, TResult = any>(method: string, params?: TParams, _options?: unknown): Promise<TResult> {
		return this.dispatch<TResult>(method, params as RpcParams);
	}

	async callViaHTTP<TParams = unknown, TResult = any>(method: string, params?: TParams, _options?: unknown): Promise<TResult> {
		return this.dispatch<TResult>(method, params as RpcParams);
	}

	async callViaWebSocket<TParams = unknown, TResult = any>(method: string, params?: TParams, _options?: unknown): Promise<TResult> {
		return this.dispatch<TResult>(method, params as RpcParams);
	}

	async batchCall(
		requests: BatchRequest[],
	): Promise<Array<{ id: number; result?: unknown; error?: { message: string } }>> {
		const results = [];
		for (let index = 0; index < requests.length; index += 1) {
			const request = requests[index];
			try {
				results.push({ id: index, result: await this.call(request.method, request.params as RpcParams) });
			} catch (error) {
				results.push({
					id: index,
					error: { message: error instanceof Error ? error.message : String(error) },
				});
			}
		}
		return results;
	}

	async connect(): Promise<void> {
		return;
	}

	disconnect(): void {
		return;
	}

	setEventListeners(): void {
		return;
	}

	private async dispatch<TResult>(method: string, params?: RpcParams): Promise<TResult> {
		switch (method) {
			case "common:getNodes": {
				const snapshot = await ensureSnapshot();
				return toKomariNodeMap(snapshot) as TResult;
			}
			case "common:getNodesLatestStatus": {
				const snapshot = await ensureSnapshot();
				return toKomariStatusMap(snapshot) as TResult;
			}
			case "common:getMe": {
				const me = await fetchMe();
				return {
					uuid: me.authed ? "admin" : "",
					username: me.authed ? me.github || "admin" : "",
				} as TResult;
			}
			case "common:getVersion":
				return { version: "Monitor" } as TResult;
			case "common:getRecords":
				return (await getRecords(params)) as TResult;
			default:
				// public:queryMetrics 等未实现的方法：让上游走它自己的兜底路径
				throw new Error(`${METHOD_NOT_FOUND}: ${method}`);
		}
	}
}

async function getRecords(params?: RpcParams): Promise<unknown> {
	const type = String(params?.type ?? "");
	if (type !== "ping") return { tasks: [], records: [] };

	const uuid = String(params?.uuid ?? "");
	const id = idFromUuid(uuid);
	if (id === null) return { tasks: [], records: [] };

	const hours = Number(params?.hours);
	const window = Number.isFinite(hours) && hours > 0 ? Math.min(hours, 8760) : 24;
	const history = await fetchHistory(id, window, "ping");
	return toKomariPingRecords(uuid, history);
}
