// 重新生成 src/lib/geo-json-string.ts：只保留 GlobalMap 真正读的三个属性，
// 几何坐标一字不动。
//
// 上游那份 968KB 的字符串带了 169 个属性（pop_est / gdp_md / mapcolor* /
// fclass_xx …），地图只读 iso_a2_eh（高亮）、iso_a3_eh（过滤空 ISO）、name（tooltip）；
// 其余属性没人读，却要跟着地图 chunk 一起下载、一起 JSON.parse。
//
// 用法：node scripts/trim-geo.mjs [输入文件]
import { readFileSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

const SRC = process.argv[2] || "src/lib/geo-json-string.ts";
const OUT = "src/lib/geo-json-string.ts";
const KEEP = ["iso_a2_eh", "iso_a3_eh", "name"];

const gz = (s) => {
	try {
		return gzipSync(Buffer.from(s), { level: 9 }).length;
	} catch {
		return 0;
	}
};

const raw = readFileSync(SRC, "utf8");
const body = raw.slice(raw.indexOf("`") + 1, raw.lastIndexOf("`"));
const geo = JSON.parse(body);
if (geo.type !== "FeatureCollection" || !Array.isArray(geo.features)) {
	throw new Error("不是 FeatureCollection，先看看文件格式是不是变了");
}

const trimmed = {
	type: geo.type,
	features: geo.features.map((f) => ({
		type: f.type,
		properties: Object.fromEntries(
			KEEP.filter((k) => k in f.properties).map((k) => [k, f.properties[k]]),
		),
		geometry: f.geometry,
	})),
};

// 逐条断言：几何与三个关键属性必须与输入一模一样，否则宁可报错也别写出坏数据。
if (trimmed.features.length !== geo.features.length) throw new Error("feature 数量变了");
for (let i = 0; i < geo.features.length; i++) {
	const a = geo.features[i];
	const b = trimmed.features[i];
	if (JSON.stringify(a.geometry) !== JSON.stringify(b.geometry)) {
		throw new Error(`第 ${i} 条几何不一致（${a.properties?.name}）`);
	}
	for (const k of KEEP) {
		if (a.properties[k] !== b.properties[k]) {
			throw new Error(`第 ${i} 条的 ${k} 不一致`);
		}
	}
	if (!(KEEP[0] in b.properties) || !(KEEP[1] in b.properties)) {
		throw new Error(`第 ${i} 条缺 iso 代码（${a.properties?.name}）`);
	}
}
const json = JSON.stringify(trimmed);
if (json.includes("`") || json.includes("${")) {
	throw new Error("数据里出现了模板字符串的保留字符，不能直接写进反引号");
}

const header = [
	"/**",
	" * 世界轮廓 GeoJSON（`FeatureCollection`），供 GlobalMap 画地图用。",
	" *",
	" * ★ 生成物，别手改：用 `node scripts/trim-geo.mjs` 重新生成。",
	" * 生成时逐条断言过「几何 + iso_a2_eh / iso_a3_eh / name 与输入完全一致」，",
	" * 只删没人读的属性、不动坐标。",
	" */",
	"export const geoJsonString = `",
].join("\n");
const out = `${header}${json}\`;\n`;

writeFileSync(OUT, out);
console.log(`写好 ${OUT}`);
console.log(
	`  feature ${geo.features.length} 条（不变）、属性键 → ${KEEP.length}\n` +
		`  字符串 ${body.length} → ${json.length} 字符（-${Math.round((1 - json.length / body.length) * 100)}%）\n` +
		`  文件 ${raw.length} → ${out.length} 字节，gzip ${gz(raw)} → ${gz(out)}`,
);
