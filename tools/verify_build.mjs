// 发布前对 dist 做一遍静态核对：资源齐全、没有把开发注解发给访客、预览图尺寸正确。
// 用法：node tools/verify_build.mjs（先跑 pnpm build）
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";

const problems = [];
const fail = (message) => problems.push(message);

const theme = JSON.parse(readFileSync("theme.json", "utf8"));
for (const key of ["name", "short", "description", "version", "author", "url"]) {
	if (typeof theme[key] !== "string" || !theme[key].trim()) fail(`theme.json 缺少 ${key}`);
}
if (!existsSync("dist/index.html")) fail("缺少 dist/index.html，先跑 pnpm build");

const html = existsSync("dist/index.html") ? readFileSync("dist/index.html", "utf8") : "";
if (/<!--/.test(html)) fail("dist/index.html 里还有 HTML 注释（构建期没剥干净）");

const required = [
	"dist/manifest.json",
	"dist/favicon.svg",
	"dist/apple-touch-icon.png",
	"dist/animated-man.webp",
	"dist/vendor/flag-icons.min.css",
	"dist/vendor/font-logos.css",
	"dist/vendor/font-logos.woff2",
	"dist/flags/4x3/jp.svg",
	"dist/flags/4x3/us.svg",
	"dist/flags/4x3/de.svg",
];
for (const file of required) if (!existsSync(file)) fail(`缺少 ${file}`);

// index.html 引用的每个本地资源都必须真的存在（否则访客只会看到 404 / SPA 兜底）
for (const match of html.matchAll(/(?:src|href)="(\/[^"]+)"/g)) {
	const path = `dist${match[1]}`;
	if (match[1].startsWith("/api/")) continue;
	if (!existsSync(path)) fail(`index.html 引用了不存在的资源：${match[1]}`);
}

// JS 里不许出现开发注解（★ / TODO / FIXME 这些是维护者之间的暗号）
const assets = existsSync("dist/assets") ? readdirSync("dist/assets").filter((f) => f.endsWith(".js")) : [];
for (const file of assets) {
	const code = readFileSync(`dist/assets/${file}`, "utf8");
	for (const marker of ["★", "TODO", "FIXME"]) {
		if (code.includes(marker)) fail(`dist/assets/${file} 里还有开发注解 ${marker}`);
	}
}

// 入口 chunk 别悄悄变胖（地图是 lazy chunk，不算入口）
const entry = assets.find((file) => /^index\.[\w-]+\.js$/.test(file));
if (!entry) fail("找不到入口 chunk dist/assets/index.*.js");
else {
	const size = statSync(`dist/assets/${entry}`).size;
	if (size > 350 * 1024) fail(`入口 chunk ${entry} 有 ${(size / 1024).toFixed(0)}KB，超过 350KB 预算`);
	console.log(`  ✔ 入口 ${entry} ${(size / 1024).toFixed(1)}KB`);
}

// 预览图：面板缩略图是 16:10
if (!existsSync("preview.png")) fail("缺少 preview.png");
else {
	const buf = readFileSync("preview.png");
	const width = buf.readUInt32BE(16);
	const height = buf.readUInt32BE(20);
	if (width !== 1600 || height !== 1000) fail(`preview.png 是 ${width}×${height}，应为 1600×1000`);
	else console.log(`  ✔ preview.png ${width}×${height}`);
}

if (problems.length > 0) {
	console.error(`\n✖ 发布产物有 ${problems.length} 处问题：`);
	for (const problem of problems) console.error(`  · ${problem}`);
	process.exit(1);
}
console.log("  ✔ dist 资源齐全、没有开发注解、预览图尺寸正确");
