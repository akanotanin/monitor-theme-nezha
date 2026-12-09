import { NetworkChart } from "@/components/NetworkChart"
import ServerDetailChart from "@/components/ServerDetailChart"
import ServerDetailOverview from "@/components/ServerDetailOverview"
import TabSwitch from "@/components/TabSwitch"
import { Separator } from "@/components/ui/separator"
import { useWebSocketContext } from "@/hooks/use-websocket-context"
import { NezhaWebsocketResponse } from "@/types/nezha-api"
import { useEffect, useState } from "react"
import { useNavigate, useParams } from "react-router-dom"

import NotFound from "./NotFound"

export default function ServerDetail() {
  const navigate = useNavigate()
  const { lastMessage } = useWebSocketContext()

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "instant" })
  }, [])

  const tabs = ["Detail", "Network"]
  const [currentTab, setCurrentTab] = useState(tabs[0])

  const { id: server_id } = useParams()

  if (!server_id) {
    navigate("/404")
    return null
  }

  // 节点被删除后旧链接还会指向它：没有这台机器就老老实实给 404，
  // 不要渲染一个空壳详情页（上游原来会只剩「详情/网络」两页签 + 空图表）。
  const wsData = lastMessage ? (JSON.parse(lastMessage.data) as NezhaWebsocketResponse) : null
  if (wsData?.servers && !wsData.servers.some((server) => String(server.id) === server_id)) {
    return <NotFound />
  }

  return (
    <div className="mx-auto w-full max-w-5xl px-0 flex flex-col gap-4 server-info">
      <ServerDetailOverview server_id={server_id} />
      <section className="flex items-center my-2 w-full">
        <Separator className="flex-1" />
        <div className="flex justify-center w-full max-w-[200px]">
          <TabSwitch tabs={tabs} currentTab={currentTab} setCurrentTab={setCurrentTab} />
        </div>
        <Separator className="flex-1" />
      </section>
      <div style={{ display: currentTab === tabs[0] ? "block" : "none" }}>
        <ServerDetailChart server_id={server_id} />
      </div>
      <div style={{ display: currentTab === tabs[1] ? "block" : "none" }}>
        <NetworkChart server_id={Number(server_id)} show={currentTab === tabs[1]} />
      </div>
    </div>
  )
}
