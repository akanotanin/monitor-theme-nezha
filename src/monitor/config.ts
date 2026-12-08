/**
 * 主题设置（后台「主题 → 主题设置」里改）+ 站点身份的运行时注入。
 *
 * 上游原本靠 Komari 的服务端模板往页面里塞 `window.ForceShowMap` 之类的变量；
 * 极简探针的主题包是纯静态文件，没有模板可注入，所以这些值改由主题配置下发，
 * 启动时由 applyWindowGlobals() 写回 window —— 组件因此一行都不用改。
 */
import { fetchThemeConfig } from "./endpoints";

export interface ThemeConfig {
	/** 站标（图片地址）。 */
	customLogo: string;
	/** 强制深浅色："" 跟随访客 / "light" / "dark"。 */
	forceTheme: string;
	/** JSON 数组：[{"name":"...","link":"..."}]。 */
	customLinks: string;
	/** 背景图（桌面与移动共用）。 */
	customBackgroundImage: string;
	/** 默认展开服务监控（延迟监控）区块。 */
	forceShowServices: boolean;
	/** 默认展开全球地图。 */
	forceShowMap: boolean;
}

export const defaultThemeConfig: ThemeConfig = {
	customLogo: "/favicon.svg",
	forceTheme: "",
	customLinks: "",
	customBackgroundImage: "",
	forceShowServices: false,
	forceShowMap: false,
};

const asString = (value: unknown, fallback: string) =>
	typeof value === "string" ? value : fallback;
const asBoolean = (value: unknown, fallback: boolean) =>
	typeof value === "boolean" ? value : fallback;

function coerce(raw: Record<string, unknown>): ThemeConfig {
	const d = defaultThemeConfig;
	return {
		customLogo: asString(raw.customLogo, d.customLogo),
		forceTheme: asString(raw.forceTheme, d.forceTheme),
		customLinks: asString(raw.customLinks, d.customLinks),
		customBackgroundImage: asString(
			raw.customBackgroundImage,
			d.customBackgroundImage,
		),
		forceShowServices: asBoolean(
			raw.forceShowServices,
			d.forceShowServices,
		),
		forceShowMap: asBoolean(raw.forceShowMap, d.forceShowMap),
	};
}

let cache: ThemeConfig | null = null;
let inflight: Promise<ThemeConfig> | null = null;

export function getThemeConfig(): ThemeConfig {
	return cache ?? defaultThemeConfig;
}

/** 读主题配置；接口挂了就退回默认值（页面照常能看，只是没了站点级开关）。 */
export function loadThemeConfig(): Promise<ThemeConfig> {
	if (cache) return Promise.resolve(cache);
	if (inflight) return inflight;
	inflight = fetchThemeConfig()
		.then((raw) => {
			cache = coerce(
				raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {},
			);
			return cache;
		})
		.catch(() => {
			cache = { ...defaultThemeConfig };
			return cache;
		})
		.finally(() => {
			inflight = null;
		});
	return inflight;
}

/**
 * 把配置写回 window，供上游组件读取。
 *
 * 注意：不要在这里给 Window 加全局类型声明 —— 上游各处用的是
 * `@ts-expect-error 全局变量`，一旦真的声明了属性，那些注释会变成
 * TS2578「未使用的 @ts-expect-error」而编译失败。
 *
 * 这里同时把上游那二十多个设置项**按固定默认值**写死：
 * 面板只保留 6 项（探针后台的设置项超过 6 个会切成两列 + 分组导航，排版会散），
 * 其余能力保留、只是不再暴露成开关。具体清单见 README 的「与原版的差异」。
 */
export function applyWindowGlobals(cfg: ThemeConfig, siteDesc = ""): void {
	const w = window as unknown as Record<string, unknown>;

	// ── 面板可配的 6 项 ──────────────────────────────────────────────
	w.CustomLogo = cfg.customLogo || defaultThemeConfig.customLogo;
	w.CustomBackgroundImage = cfg.customBackgroundImage;
	// 探针这边只留一个背景图输入框，移动端跟随桌面端
	w.CustomMobileBackgroundImage = "";
	w.CustomLinks = cfg.customLinks;
	w.ForceShowServices = cfg.forceShowServices;
	w.ForceShowMap = cfg.forceShowMap;
	// 上游把「跟随系统」当作 ForceTheme 的默认文案；只有 light/dark 才真的强制
	w.ForceTheme =
		cfg.forceTheme === "light" || cfg.forceTheme === "dark"
			? cfg.forceTheme
			: "跟随系统";

	// ── 固定默认值（与 komari-theme.json 1.1.7 的默认一致）─────────────
	w.CustomIllustration = "/animated-man.webp";
	w.CustomDesc = siteDesc;
	w.DisableAnimatedMan = true; // 默认不显示首页那张动画小人
	w.ForceCardInline = false;
	w.GroupOrder = "";
	w.ForceUseSvgFlag = false; // 让 ServerFlag 自己探测 emoji 支持
	w.ShowTrafficBar = true;
	w.ShowVisitorCapsule = false;
	w.VisitorCapsuleColor = "blue";
	w.ShowAssetCard = false;
	w.AssetCardColor = "blue";
	w.AssetCardDefaultCurrency = "CNY";
	w.ForcePeakCutEnabled = false;
	w.FixedTopServerName = false;
	w.ShowNetTransfer = false;
	w.HideIPv4IPv6Tag = false;
	w.HideTrafficVolTag = false;
	w.DefaultBillingCurrency = "跟随后端";
	w.CnySymbolStyle = "¥";
	w.ServerBillingCurrencyOverrides = "";
	w.TrafficBarShowPercent = true;
	w.TrafficBarShowResetDay = true;
	w.TrafficBarShowBillingMode = true;
	w.TrafficResetDayOverrides = "";
	w.ServiceTrackerHidden = [];

	// 排序：不强制，让访客/本地存储决定
	w.ForceSortType = undefined;
	w.ForceSortOrder = undefined;
}

/**
 * 服务监控的「隐藏线路」以前由 Komari 的主题设置接口持久化；
 * 极简探针的主题配置只有 6 个键，不再为了它扩面板 —— 改成按浏览器记。
 */
export function persistVisitorSetting(key: string, value: unknown): void {
	const w = window as unknown as Record<string, unknown>;
	w[key] = value;
	try {
		localStorage.setItem(`nezha:${key}`, JSON.stringify(value));
	} catch {
		// 隐私模式下写不进去就算了
	}
}

/** 启动时把 localStorage 里的访客设置读回来（目前只有服务筛选）。 */
export function restoreVisitorSettings(): void {
	const w = window as unknown as Record<string, unknown>;
	try {
		const raw = localStorage.getItem("nezha:ServiceTrackerHidden");
		if (raw) w.ServiceTrackerHidden = JSON.parse(raw);
	} catch {
		// 坏数据忽略
	}
}
