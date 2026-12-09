import { execSync } from "node:child_process";
import { transform } from "esbuild";
import path from "node:path";
import react from "@vitejs/plugin-react-swc";
import { defineConfig, type Plugin } from "vite";

// Get git commit hash
const getGitHash = () => {
	try {
		return execSync("git rev-parse --short HEAD").toString().trim();
	} catch (e) {
		console.log(e);
		return "unknown";
	}
};

/**
 * dist/ 是访客能直接 View Source 的公开产物：源码里的说明注释只留给维护者。
 * 构建期把 HTML 注释与内联脚本的注释一起剥掉（与其它主题同一套护栏）。
 */
function stripShippedComments(): Plugin {
	return {
		name: "strip-shipped-comments",
		apply: "build",
		async transformIndexHtml(html) {
			const clean = html.replace(/<!--[\s\S]*?-->/g, "");
			const re = /<script(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/gi;
			let out = "";
			let last = 0;
			for (let m; (m = re.exec(clean)); ) {
				out += clean.slice(last, m.index);
				const isJson = /type\s*=\s*["']?application\/(?:ld\+)?json/i.test(m[1]);
				try {
					out += isJson
						? m[0]
						: `<script${m[1]}>${(await transform(m[2], { minify: true, loader: "js", target: "es2020" })).code}</script>`;
				} catch {
					out += m[0];
				}
				last = m.index + m[0].length;
			}
			return out + clean.slice(last);
		},
	};
}

const getVendorChunkName = (moduleId: string) => {
	const normalizedId = moduleId.replace(/\\/g, "/");
	if (!normalizedId.includes("/node_modules/")) return null;
	const packagePath = normalizedId.split("/node_modules/").pop();
	if (!packagePath) return null;
	return packagePath.split("/")[0] || null;
};

// https://vite.dev/config/
export default defineConfig(() => ({
	base: "/",
	define: {
		"import.meta.env.VITE_GIT_HASH": JSON.stringify(getGitHash()),
	},
	plugins: [react(), stripShippedComments()],
	resolve: {
		alias: {
			"@": path.resolve(__dirname, "./src"),
		},
	},
	server: {
		// 本地开发时把接口代理到 `pnpm dev:mock` 起的桩服务器（或真实 hub）
		proxy: {
			"/api": {
				target: process.env.VITE_API_TARGET || "http://127.0.0.1:18008",
				changeOrigin: true,
				ws: true,
			},
		},
	},
	preview: {
		// 生产构建的预览也要能拿到桩数据（截预览图时用）
		proxy: {
			"/api": {
				target: process.env.VITE_API_TARGET || "http://127.0.0.1:18008",
				changeOrigin: true,
				ws: true,
			},
		},
	},
	build: {
		// 老款 Safari（iOS 15/16）也要能跑，别用太新的语法
		target: ["es2020", "safari15"],
		cssTarget: ["safari15"],
		rollupOptions: {
			output: {
				entryFileNames: `assets/[name].[hash].js`,
				chunkFileNames: `assets/[name].[hash].js`,
				assetFileNames: `assets/[name].[hash].[ext]`,
				manualChunks(id) {
					if (id.includes("node_modules")) return getVendorChunkName(id);
				},
			},
		},
		chunkSizeWarningLimit: 1500,
	},
}));
