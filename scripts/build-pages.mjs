// GitHub Pages 後處理：網站根目錄改放 2D 原型，舊 3D 版移到 /legacy-3d/ 留檔。
// 在 `vite build` 之後執行（npm run build:pages）。只動 dist/，不改原始檔。
//
// 原型與舊版都只用相對路徑，所以各自加一個 <base> 就能在新位置讀到原本的素材：
//   dist/index.html            ← dist/prototypes/opus-legion/index.html ＋ <base href="prototypes/opus-legion/">
//   dist/legacy-3d/index.html  ← 舊版 vite 產出的 dist/index.html       ＋ <base href="../">
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const PROTO = 'prototypes/opus-legion/';

function withBase(html, href, file) {
  if (/<base\s/i.test(html)) throw new Error(`${file} 已經有 <base>，不重複加`);
  const out = html.replace(/<head([^>]*)>/i, (m) => `${m}\n    <base href="${href}">`);
  if (out === html) throw new Error(`${file} 找不到 <head>`);
  return out;
}

const legacySrc = join(dist, 'index.html');
const protoSrc = join(dist, PROTO, 'index.html');
for (const f of [legacySrc, protoSrc]) if (!existsSync(f)) throw new Error(`缺少 ${f}，先跑 vite build`);

const legacy = readFileSync(legacySrc, 'utf8');
if (!legacy.includes('id="root"')) throw new Error('dist/index.html 看起來不是舊 3D 版（可能重複執行了這個腳本）');
mkdirSync(join(dist, 'legacy-3d'), { recursive: true });
writeFileSync(join(dist, 'legacy-3d', 'index.html'), withBase(legacy, '../', 'legacy-3d/index.html'));

writeFileSync(legacySrc, withBase(readFileSync(protoSrc, 'utf8'), PROTO, 'index.html'));
writeFileSync(join(dist, '.nojekyll'), '');

// 分格圖清單：原型照這份只讀有交的圖（沒有清單時才逐一試讀）
const battle = join(dist, 'assets', 'battle');
const index = {};
if (existsSync(battle)) {
  for (const d of readdirSync(battle, { withFileTypes: true })) {
    if (!d.isDirectory()) continue;
    const anims = readdirSync(join(battle, d.name)).filter((f) => f.endsWith('.png')).map((f) => f.slice(0, -4)).sort();
    if (anims.length) index[d.name] = anims;
  }
}
mkdirSync(battle, { recursive: true });
writeFileSync(join(battle, 'index.json'), JSON.stringify(index));
console.log(`分格圖清單：${JSON.stringify(index)}`);

console.log(`Pages：根目錄 = ${PROTO}，舊 3D 版 = legacy-3d/`);
