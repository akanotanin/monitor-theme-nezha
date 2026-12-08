# Monitor Nezha

![Monitor Nezha 主题首页预览](preview.png?v=2)

把 [BITJEBE/nezha-BITJEBE](https://github.com/BITJEBE/nezha-BITJEBE)（基于 [Akizon77/nezha-dash-v1](https://github.com/Akizon77/nezha-dash-v1) 二次开发的 Komari 主题）移植到 [极简探针 Monitor](https://github.com/monitor-probe/monitor) 的主题：界面与上游一致，数据全部来自探针的公开接口 —— 实时快照走 WebSocket（连不上自动回退到 `/api/nodes` 轮询），延迟曲线与历史走 `/api/nodes/{id}/metrics`；字体、国旗与系统图标都打进包里，不依赖第三方 CDN。

## 主要功能

- **卡片与紧凑列表双视图**：卡片排价格、剩余天数、资源占用、上下行速率，紧凑列表压成一行；窄屏自动单列。
- **概览四卡**：服务器总数 / 在线 / 离线 / 网络速率，数值跟着分组标签走。
- **全球地图**：按国家点亮并标出节点，按需加载（整份世界轮廓 GeoJSON 不会进首屏包）。
- **延迟监控**：hub 的 Ping 探测线路按天聚合成 30 天在线率与平均延迟，失败的探测按丢包计；展开时才拉全量。
- **周期性流量**：每台节点的流量配额、已用百分比与重置倒计时（轮播：用量 / 重置 / 计费方式）。
- **账单信息**：价格、计费周期、剩余天数；从节点字段直接生成，不依赖手写 JSON 备注。
- **标签**：节点后台的「公开备注」按逗号拆成彩色芯片（半角 `,` 与全角 `，` 都认），颜色按文本自动分配。
- **节点详情**：硬件 / 系统 / 负载 / 流量，外加 CPU、内存、磁盘、网络、TCP/UDP、进程六张实时曲线；「网络」页签是 9 条探测线路的延迟曲线。
- **主题外观**：亮 / 暗 / 跟随系统；站点 Logo、导航链接与背景图都在后台改。

## 安装

从 [Releases](https://github.com/akanotanin/monitor-theme-nezha/releases) 下载 `theme.tar.gz`，在探针后台「主题」里上传并启用。之后可以在主题卡片上点「从 GitHub 更新」。

## 主题设置

| 设置项 | 说明 |
| --- | --- |
| 站点 Logo | 左上角 Logo 与标签页图标；留空用主题自带图标 |
| 强制主题 | 跟随访客 / 浅色 / 深色 |
| 自定义导航链接 | JSON 数组 `[{"name":"Blog","link":"https://…"}]` |
| 背景图片 | 整页背景图（桌面与移动端共用） |
| 默认展开延迟监控 | 访客第一次进入时展开 30 天延迟区块 |
| 默认展开全球地图 | 访客第一次进入时展开全球分布地图 |

超过 6 个设置项时探针后后台会切成两列 + 分组导航，排版会散，所以上游那二十多项里只保留了这 6 项；其余按上游默认值固定（见下）。

## 与原版的差异

- **数据源**：探针公开接口没有 GPU、温度、tags、ASN 与节点 IP。GPU / 温度区块不渲染；标签改由节点后台的「公开备注」提供（逗号分隔＝多枚）。
- **账单与流量重置日**：上游要求在 tags 里写 `<TRD:n>` 或在主题设置里维护覆盖表；极简探针把价格 / 周期 / 到期日 / 流量重置日直接放在节点字段里，主题直接读，无需额外标签。
- **资产卡片 / 访客胶囊 / 自定义插图**：代码保留，但按上游默认值固定为关闭（资产卡片默认不渲染，访客胶囊需要站点级开关）。想要的话可以再加回设置项。
- **私有备注**：Monitor 只把私有备注下发给登录的管理员；这个主题没有为它留展示位，访客与管理员看到的是同一套公开信息。
- **服务筛选**：上游把「隐藏哪些探测线路」存到服务端；这里改成按浏览器记（`localStorage`），不再写主题配置。
- **固定默认值**：卡片视图（非紧凑列表）、显示流量条、隐藏动画小人、显示流量重置日 / 百分比 / 计费方式、人民币 `¥` 符号、跟随后端货币 —— 都与上游默认一致。
- **资源本地化**：国旗、系统图标字体、Inter 字体都随包分发；地图 GeoJSON 只保留地图真正读取的三个属性（968KB → 411KB）。

## 开发

```bash
pnpm install
pnpm dev:mock     # 起一个本地 Monitor 桩（scripts/monitor-mock.mjs，18008）
pnpm dev          # 另一个终端；/api 代理到桩服务器
pnpm typecheck
pnpm build
pnpm check        # theme.json ⟷ src/monitor/config.ts 默认值 + 面板结构
pnpm package      # 生成 release/theme.tar.gz
```

## 许可

Apache-2.0。上游 [BITJEBE/nezha-BITJEBE](https://github.com/BITJEBE/nezha-BITJEBE)（其前身 [Akizon77/nezha-dash-v1](https://github.com/Akizon77/nezha-dash-v1)）版权归原作者所有；本项目是其移植版本。包内随包分发的国旗、系统图标与字体资源各自的许可见 [THIRD-PARTY.md](THIRD-PARTY.md)。
