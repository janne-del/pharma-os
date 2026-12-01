// Extracts literal i18n keys used in source: t("a.b"), label: "col.x", titleKey: "notif.x", AppError codes.
import fs from "node:fs";
import path from "node:path";
const files = [];
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.(tsx?|mjs)$/.test(e.name)) files.push(p); });
walk("src");
const keys = new Set();
const errors = new Set();
for (const f of files) {
  const s = fs.readFileSync(f, "utf8");
  for (const m of s.matchAll(/\bt\(\s*"([a-z_]+\.[a-zA-Z0-9_.]+)"/g)) keys.add(m[1]);
  for (const m of s.matchAll(/label:\s*"((?:col|fin)\.[a-z_]+)"/g)) keys.add(m[1]);
  for (const m of s.matchAll(/titleKey:\s*"([a-z_]+\.[a-z_]+)"/g)) keys.add(m[1]);
  for (const m of s.matchAll(/AppError\(\s*"([a-z_]+)"/g)) errors.add(m[1]);
  for (const m of s.matchAll(/(?:conflict|invalid)\(\s*"([a-z_]+)"/g)) errors.add(m[1]);
  for (const m of s.matchAll(/fail\(\s*\d+,\s*"([a-z_]+)"/g)) errors.add(m[1]);
  for (const m of s.matchAll(/action: "([A-Z_]+)"/g)) keys.add(`audit.${m[1]}`);
  for (const m of s.matchAll(/action: `([A-Z_]+)_\$\{/g)) keys.add(`auditprefix.${m[1]}`);
}
for (const e of errors) keys.add(`errors.${e}`);
console.log(JSON.stringify([...keys].sort()));
