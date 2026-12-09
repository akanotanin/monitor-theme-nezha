import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { ReactQueryDevtools } from "@tanstack/react-query-devtools"
import ReactDOM from "react-dom/client"
import { Toaster } from "sonner"

import App from "./App"
import { ThemeColorManager } from "./components/ThemeColorManager"
import { ThemeProvider } from "./components/ThemeProvider"
import { MotionProvider } from "./components/motion/motion-provider"
import { CommandProvider } from "./context/command-provider"
import { SortProvider } from "./context/sort-provider"
import { StatusProvider } from "./context/status-provider"
import { TooltipProvider } from "./context/tooltip-provider"
import { WebSocketProvider } from "./context/websocket-provider"
import { RPC2Provider } from "./hooks/use-rpc2"
import "./i18n"
import "./index.css"
import { applyWindowGlobals, loadThemeConfig, restoreVisitorSettings } from "./monitor/config"
import { fetchMe } from "./monitor/endpoints"
import { applySiteIdentity } from "./monitor/identity"

const queryClient = new QueryClient()

async function boot() {
  // 站标 / 深色模式 / 背景图这些值要在第一帧渲染前就位，
  // 否则组件会拿着 undefined 先画一遍（上游用 window.* 读它们）。
  const [config, me] = await Promise.all([
    loadThemeConfig(),
    fetchMe().catch(() => null),
  ])

  applyWindowGlobals(config, me?.site ?? "")
  restoreVisitorSettings()
  applySiteIdentity(me, config)

  ReactDOM.createRoot(document.getElementById("root")!).render(
    <RPC2Provider>
      <MotionProvider>
        <ThemeProvider storageKey="vite-ui-theme">
          <ThemeColorManager />
          <QueryClientProvider client={queryClient}>
            <WebSocketProvider url="/api/ws">
              <CommandProvider>
                <StatusProvider>
                  <SortProvider>
                    <TooltipProvider>
                      <App />
                      <Toaster
                        duration={1000}
                        toastOptions={{
                          classNames: {
                            default:
                              "w-fit rounded-full px-2.5 py-1.5 bg-neutral-100 border border-neutral-200 backdrop-blur-xl shadow-none",
                          },
                        }}
                        position="top-center"
                        className={"flex items-center justify-center"}
                      />
                      {import.meta.env.DEV && <ReactQueryDevtools />}
                    </TooltipProvider>
                  </SortProvider>
                </StatusProvider>
              </CommandProvider>
            </WebSocketProvider>
          </QueryClientProvider>
        </ThemeProvider>
      </MotionProvider>
    </RPC2Provider>,
  )
}

void boot()
