import { SharedClient } from "@/hooks/use-rpc2"
import { getKomariNodes, komariToNezhaWebsocketResponse } from "@/lib/utils"
import { startLive, subscribeSnapshot } from "@/monitor/store"
import React, { useEffect, useRef, useState } from "react"

import { WebSocketContext, WebSocketContextType } from "./websocket-context"

interface WebSocketProviderProps {
  url: string
  children: React.ReactNode
}

/**
 * 实时帧的来源换成了极简探针：
 * - 优先 /api/ws 推送（见 src/monitor/store.ts，断线自动退回 /api/nodes 轮询）
 * - 每次快照更新，仍用上游原来的 `komariToNezhaWebsocketResponse()` 造帧，
 *   因此 ServerCard / ServerDetail 等组件读到的 {now, servers} 与原来完全一致。
 */
export const WebSocketProvider: React.FC<WebSocketProviderProps> = ({ url, children }) => {
  const [lastMessage, setLastMessage] = useState<{ data: string } | null>(null)
  const [messageHistory, setMessageHistory] = useState<{ data: string }[]>([])
  const [connected, setConnected] = useState(false)
  const [needReconnect, setNeedReconnect] = useState(false)
  const busyRef = useRef(false)

  useEffect(() => {
    let disposed = false

    const apply = async () => {
      if (busyRef.current || disposed) return
      busyRef.current = true
      try {
        // 节点表有 2 分钟缓存；第一次可能还没建好，先拉一次再由上游自己 TTL 刷新
        await getKomariNodes().catch(() => undefined)
        const statuses = await SharedClient().call("common:getNodesLatestStatus")
        if (disposed) return
        const frame = komariToNezhaWebsocketResponse(statuses)
        const data = JSON.stringify(frame)
        setLastMessage({ data })
        setMessageHistory((prev) => [{ data }, ...prev].slice(0, 30))
        setConnected(true)
      } catch (error) {
        // 单次失败等下一次快照/轮询，不向上抛
        console.warn("实时帧更新失败:", error)
      } finally {
        busyRef.current = false
      }
    }

    startLive()
    void apply()
    const unsubscribe = subscribeSnapshot(() => {
      void apply()
    })

    return () => {
      disposed = true
      unsubscribe()
    }
  }, [url])

  const contextValue: WebSocketContextType = {
    lastMessage,
    connected,
    messageHistory,
    reconnect: () => {
      setNeedReconnect(false)
      window.location.reload()
    },
    needReconnect,
    setNeedReconnect,
  }

  return <WebSocketContext.Provider value={contextValue}>{children}</WebSocketContext.Provider>
}
