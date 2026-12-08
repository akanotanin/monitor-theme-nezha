import type React from "react";
import { createContext, useCallback, useContext, useEffect, useState } from "react";

import { MonitorRpcClient } from "../monitor/rpc";

/**
 * 数据层的边界：上游所有请求都从 SharedClient()/useRPC2Call() 出去，
 * 这里换成极简探针的 MonitorRpcClient（同名方法、Komari 形状的返回）。
 * 组件侧读的是 useWebSocketContext() 里的帧，不受影响。
 */
interface RPC2ContextType {
	client: MonitorRpcClient;
	connectionState: string;
	isConnected: boolean;
	error: string | null;
	connect: () => Promise<void>;
	disconnect: () => void;
}

const RPC2Context = createContext<RPC2ContextType | undefined>(undefined);

let __rpc2_singleton__: MonitorRpcClient | null = null;

export const SharedClient = (): MonitorRpcClient => {
	if (!__rpc2_singleton__) __rpc2_singleton__ = new MonitorRpcClient();
	return __rpc2_singleton__;
};

export const RPC2Provider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
	const [client] = useState(() => SharedClient());
	const [error] = useState<string | null>(null);

	useEffect(() => {
		return () => {
			// 单例贯穿整个页面生命周期，不需要在这里断开
		};
	}, [client]);

	const connect = useCallback(async () => {
		await client.connect();
	}, [client]);
	const disconnect = useCallback(() => client.disconnect(), [client]);

	return (
		<RPC2Context.Provider
			value={{
				client,
				connectionState: client.state,
				isConnected: true,
				error,
				connect,
				disconnect,
			}}
		>
			{children}
		</RPC2Context.Provider>
	);
};

export const useRPC2 = (): RPC2ContextType => {
	const context = useContext(RPC2Context);
	if (context === undefined) throw new Error("useRPC2 必须在 RPC2Provider 内使用");
	return context;
};

export const useRPC2Call = () => {
	const { client } = useRPC2();

	const call = useCallback(
		<TParams = unknown, TResult = unknown>(method: string, params?: TParams) =>
			client.call<TParams, TResult>(method, params),
		[client],
	);
	const callViaWebSocket = useCallback(
		<TParams = unknown, TResult = unknown>(method: string, params?: TParams) =>
			client.callViaWebSocket<TParams, TResult>(method, params),
		[client],
	);
	const callViaHTTP = useCallback(
		<TParams = unknown, TResult = unknown>(method: string, params?: TParams) =>
			client.callViaHTTP<TParams, TResult>(method, params),
		[client],
	);
	const batchCall = useCallback(
		(requests: Array<{ method: string; params?: unknown; notification?: boolean }>) =>
			client.batchCall(requests),
		[client],
	);

	return { call, callViaWebSocket, callViaHTTP, batchCall, isConnected: true };
};
