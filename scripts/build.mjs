// Builds README.md and assets/ from projects.json.
// Open-source cards show each repo's latest release, language and license, fetched from GitHub.
// Run: node scripts/build.mjs   (set GITHUB_TOKEN to avoid the anonymous rate limit)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const here = path.join(root, 'scripts');
const out = path.join(root, 'assets');
const cfg = JSON.parse(fs.readFileSync(path.join(root, 'projects.json'), 'utf8'));

// ---------- GitHub facts ----------
async function gh(url) {
  const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'profile-readme-build' };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const res = await fetch(`https://api.github.com/${url}`, { headers });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`GitHub API ${url}: ${res.status} ${await res.text()}`);
  return res.json();
}
async function facts(repo) {
  const info = await gh(`repos/${repo}`);
  if (!info) throw new Error(`Repo not found: ${repo}`);
  const release = await gh(`repos/${repo}/releases/latest`);
  return [
    info.language && info.language.toUpperCase(),
    info.license && info.license.spdx_id !== 'NOASSERTION' && info.license.spdx_id,
    release && release.tag_name,
  ].filter(Boolean);
}

// ---------- drawing helpers ----------
const b64 = (p) => fs.readFileSync(path.join(here, p)).toString('base64');
const font = (fam, file, w) =>
  `@font-face{font-family:'${fam}';font-weight:${w};src:url(data:font/woff2;base64,${b64('fonts/' + file)}) format('woff2')}`;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const MONO = font('GM', 'geistmono-500.woff2', 500);
const SANS = font('G', 'geist-400.woff2', 400) + font('G', 'geist-600.woff2', 600);

// Palette sampled from the avatar.
const P = { bgTop: '#0f2140', bgBot: '#0a1426', border: '#2a5798', bracket: '#cfe3f2', bright: '#8fc2ff', text: '#a9c2dc', label: '#7fa6d1' };

const star = (x, y, r, color, op, delay, dur = 3.2) =>
  `<path d="M${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}Q${x} ${y} ${x} ${y - r}Z" fill="${color}" opacity="${op}"><animate attributeName="opacity" values="${op};${op * 0.15};${op}" dur="${dur}s" begin="${delay}s" repeatCount="indefinite"/></path>`;

function specks(w, h, n, seed, color) {
  let s = seed;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  let o = '';
  for (let i = 0; i < n; i++) o += `<circle cx="${(rnd() * w).toFixed(1)}" cy="${(rnd() * h).toFixed(1)}" r="${(0.5 + rnd() * 0.8).toFixed(2)}" fill="${color}" opacity="${(0.15 + rnd() * 0.35).toFixed(2)}"/>`;
  return o;
}

const corners = (w, h, len, color, op = 0.95) =>
  `<path d="M1 ${1 + len}V5a4 4 0 0 1 4-4h${len - 4}M${w - 1 - len} 1h${len - 4}a4 4 0 0 1 4 4v${len - 4}M${w - 1} ${h - 1 - len}v${len - 4}a4 4 0 0 1-4 4h-${len - 4}M${1 + len} ${h - 1}h-${len - 4}a4 4 0 0 1-4-4v-${len - 4}" fill="none" stroke="${color}" stroke-opacity="${op}" stroke-width="1.5"/>`;

const svg = (w, h, label, styles, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}"><style>${styles}</style>${body}</svg>\n`;

const frame = (w, h, seed) => `<defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${P.bgTop}"/><stop offset="1" stop-color="${P.bgBot}"/></linearGradient></defs>
<rect x=".5" y=".5" width="${w - 1}" height="${h - 1}" rx="6" fill="url(#bg)" stroke="${P.border}" stroke-opacity=".7"/>${specks(w, h, Math.round((w * h) / 1500), seed, '#cfe3f2')}${corners(w, h, 16, P.bracket)}
<path d="M${w - 30} 32l9-9m-7 0h7v7" fill="none" stroke="${P.bright}" stroke-width="1.4"/>`;

const nameGrad = (c) => `<defs><linearGradient id="n" x1="0" x2="1"><stop stop-color="${c[0]}"/><stop offset="1" stop-color="${c[1]}"/></linearGradient></defs>`;

function chipsRow(list, x, y) {
  return list.map((f) => {
    const cw = f.length * 6.6 + 18;
    const s = `<rect x="${x}" y="${y}" width="${cw}" height="22" rx="3" fill="none" stroke="${P.border}"/><text x="${x + 9}" y="${y + 15}" fill="${P.label}" font-family="GM,monospace" font-weight="500" font-size="10.5" letter-spacing=".8">${esc(f)}</text>`;
    x += cw + 8;
    return s;
  }).join('');
}

function wrap(text, max) {
  const lines = [''];
  for (const word of text.split(' ')) {
    const cur = lines[lines.length - 1];
    if (cur && (cur + ' ' + word).length > max) lines.push(word);
    else lines[lines.length - 1] = cur ? cur + ' ' + word : word;
  }
  return lines;
}

// ---------- pieces ----------
function title(c) {
  const W = 900, H = 150, fs_ = 92, adv = fs_ * 0.6, text = 'alex-ai.me';
  const tw = text.length * adv, total = 1.6 * adv + tw + adv * 0.75;
  const x0 = (W - total) / 2, tx = x0 + 1.6 * adv, base = 108, curX = tx + tw + adv * 0.15;
  const sparkles = [[x0 - 30, 40, 7, 0], [tx + 2.4 * adv, 22, 5, 1.1], [tx + 6.6 * adv, 132, 6, 2.0], [curX + 70, 46, 8, 0.6], [curX + 46, 120, 4, 1.6]]
    .map(([x, y, r, d]) => star(x, y, r, c.star, 0.9, d)).join('');
  const t = (fill) => `<text x="${tx}" y="${base}" fill="${fill}" font-family="GM,monospace" font-weight="500" font-size="${fs_}">${text}</text>`;
  return svg(W, H, text, MONO, `<defs>
<linearGradient id="base" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${c.top}"/><stop offset=".55" stop-color="${c.mid}"/><stop offset="1" stop-color="${c.bottom}"/></linearGradient>
<linearGradient id="shine" gradientUnits="userSpaceOnUse" x1="-260" y1="0" x2="0" y2="0"><stop stop-color="${c.shine}" stop-opacity="0"/><stop offset=".5" stop-color="${c.shine}" stop-opacity="${c.shineOp}"/><stop offset="1" stop-color="${c.shine}" stop-opacity="0"/>
<animateTransform attributeName="gradientTransform" type="translate" values="0 0;${W + 300} 0;${W + 300} 0" keyTimes="0;.28;1" dur="7s" repeatCount="indefinite"/></linearGradient>
</defs>${sparkles}
<text x="${x0}" y="${base}" fill="${c.prompt}" font-family="GM,monospace" font-weight="500" font-size="${fs_}">&gt;</text>
${t('url(#base)')}
${t('url(#shine)')}
<rect x="${curX}" y="${base - fs_ * 0.72}" width="${adv * 0.55}" height="${fs_ * 0.8}" fill="${c.cursor}"><animate attributeName="opacity" values="1;0" dur="1.1s" calcMode="discrete" repeatCount="indefinite"/></rect>`);
}

function label(text) {
  const h = 32, size = 12.5, cw = size * 0.6 + 1.2, w = Math.round(40 + text.length * cw), pad = 14;
  return svg(w, h + pad, text, MONO, `<rect x=".5" y=".5" width="${w - 1}" height="${h - 1}" rx="4" fill="${P.bgBot}" stroke="${P.border}"/>${corners(w, h, 9, P.bracket)}${star(17, h / 2, 5, P.bright, 1, 0)}<text x="29" y="${h / 2 + size * 0.36}" fill="#dcebf7" font-family="GM,monospace" font-weight="500" font-size="${size}" letter-spacing="1.2">${esc(text)}</text>`);
}

const WIDE = 804, TILE = 262;

function wide(p, chips, seed) {
  const w = WIDE, h = 150;
  return svg(w, h, p.name, MONO + SANS, `${frame(w, h, seed)}${nameGrad(p.colors)}
<image href="data:image/png;base64,${b64('logos/' + p.logo)}" x="30" y="36" width="74" height="74"/>
<text x="124" y="60" fill="url(#n)" font-family="G,sans-serif" font-weight="600" font-size="26">${esc(p.name)}</text>
<text x="124" y="88" fill="${P.text}" font-family="G,sans-serif" font-size="15">${esc(p.line)}</text>${chipsRow(chips, 124, 106)}`);
}

function tile(p, chips, seed) {
  const w = TILE, h = chips ? 206 : 176;
  const lines = wrap(p.line, 28).slice(0, 2);
  return svg(w, h, p.name, MONO + SANS, `${frame(w, h, seed)}${nameGrad(p.colors)}
<image href="data:image/png;base64,${b64('logos/' + p.logo)}" x="20" y="22" width="56" height="56"/>
<text x="22" y="110" fill="url(#n)" font-family="G,sans-serif" font-weight="600" font-size="22">${esc(p.name)}</text>
${lines.map((l, i) => `<text x="22" y="${136 + i * 19}" fill="${P.text}" font-family="G,sans-serif" font-size="14">${esc(l)}</text>`).join('')}${chips ? chipsRow(chips, 22, 166) : ''}`);
}

// ---------- build ----------
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const write = (name, body) => fs.writeFileSync(path.join(out, name), body);

write('title-dark.svg', title({ top: '#ffffff', mid: '#cfe3f2', bottom: '#6597cb', shine: '#ffffff', shineOp: 0.95, prompt: '#2f6fd6', cursor: '#8fc2ff', star: '#cfe3f2' }));
write('title-light.svg', title({ top: '#0d2747', mid: '#1c3a66', bottom: '#2a5798', shine: '#8fc2ff', shineOp: 0.9, prompt: '#6597cb', cursor: '#2a5798', star: '#6597cb' }));
write('label-open.svg', label('OPEN SOURCE'));
write('label-private.svg', label('PRIVATE TOOLS'));

const img = (file, w, alt) => `<img src="assets/${file}" width="${w}" alt="${esc(alt)}">`;
const link = (href, inner) => `<a href="${href}">${inner}</a>`;
const gap = '&nbsp;&nbsp;';

const open = [];
let seed = 7;
for (const p of cfg.openSource) {
  const chips = await facts(p.repo);
  const file = `card-${slug(p.name)}.svg`;
  const single = cfg.openSource.length === 1;
  write(file, single ? wide(p, chips, seed) : tile(p, chips, seed));
  open.push(link(`https://github.com/${p.repo}`, img(file, single ? WIDE : TILE, `${p.name}: ${p.line}`)));
  seed += 16;
}

const priv = cfg.privateTools.map((p) => {
  const file = `tile-${slug(p.name)}.svg`;
  write(file, tile(p, null, (seed += 14)));
  return link(p.link || cfg.site, img(file, TILE, `${p.name}: ${p.line}`));
});

const readme = `<!-- Generated by scripts/build.mjs from projects.json. Edit those, not this file. -->
<div align="center">

<a href="${cfg.site}"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/title-dark.svg"><img alt="alex-ai.me" src="assets/title-light.svg" width="900"></picture></a>

<h3>${esc(cfg.greeting)}</h3>

<br>

<img src="assets/label-open.svg" height="46" alt="Open source">

${open.join(gap)}

<br>

<img src="assets/label-private.svg" height="46" alt="Private tools">

${priv.join(gap)}
${cfg.moreLine ? `\n<sub>${esc(cfg.moreLine)}</sub>\n` : ''}
</div>
`;
fs.writeFileSync(path.join(root, 'README.md'), readme);
console.log(`Built README.md and ${fs.readdirSync(out).length} assets.`);
