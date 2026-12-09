/**
 * 站点身份：标签页标题、favicon、PWA 清单。
 *
 * 这些值的真值在 hub（/api/me 的 site_name）与主题设置（customLogo）里，
 * 静态 index.html 只是占位；挂载 React 之前先应用一次，避免「标题闪一下主题名」。
 */
import type { MonitorMe } from "./types";
import type { ThemeConfig } from "./config";

function iconType(href: string): string | undefined {
	const path = href.split(/[?#]/)[0].toLowerCase();
	if (path.endsWith(".svg")) return "image/svg+xml";
	if (path.endsWith(".png")) return "image/png";
	if (path.endsWith(".ico")) return "image/x-icon";
	if (path.endsWith(".webp")) return "image/webp";
	return undefined;
}

function setLink(rel: string, href: string): void {
	let link = document.querySelector(`link[rel="${rel}"]`) as HTMLLinkElement | null;
	if (!link) {
		link = document.createElement("link");
		link.rel = rel;
		document.head.appendChild(link);
	}
	const type = iconType(href);
	if (type) link.type = type;
	else link.removeAttribute("type");
	link.href = href;
}

async function rewriteManifest(name: string, icon: string): Promise<void> {
	try {
		const res = await fetch("/manifest.json", { cache: "no-store" });
		if (!res.ok) return;
		const manifest = (await res.json()) as Record<string, unknown>;
		manifest.name = name;
		manifest.short_name = name;
		manifest.start_url = new URL("/", window.location.href).href;
		manifest.icons = [
			{
				src: new URL(icon, window.location.href).href,
				sizes: "192x192",
				type: iconType(icon) ?? "image/png",
				purpose: "any",
			},
		];
		const blob = new Blob([JSON.stringify(manifest)], {
			type: "application/manifest+json",
		});
		const url = URL.createObjectURL(blob);
		const link = document.querySelector('link[rel="manifest"]') as HTMLLinkElement | null;
		if (link) link.href = url;
	} catch {
		// 清单拿不到就继续用静态那份
	}
}

export function applySiteIdentity(me: MonitorMe | null, cfg: ThemeConfig): void {
	const siteName = String(me?.site_name ?? "").trim();
	const name = siteName || "Monitor Nezha";
	document.title = name;

	const icon = cfg.customLogo || "/favicon.svg";
	setLink("icon", icon);

	// iOS 的 apple-touch-icon 不认 SVG：站长给的是 PNG 才覆盖，否则保留静态的 PNG。
	// manifest 的图标同理，避免把一个 SVG 写成 192×192 的位图图标。
	const isPng = /\.png(?:[?#]|$)/i.test(icon);
	if (isPng) setLink("apple-touch-icon", icon);

	const appleTitle = document.querySelector(
		'meta[name="apple-mobile-web-app-title"]',
	);
	appleTitle?.setAttribute("content", name);

	void rewriteManifest(name, isPng ? icon : "/android-chrome-192x192.png");
}
