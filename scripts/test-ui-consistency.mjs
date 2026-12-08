// Static guards for the visual system (no browser needed): colour contrast of the design tokens, minimum text size,
// viewport units, browser-bar colour, keyboard focus ring and the z-index layering of the floating controls.
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const css = await readFile(new URL('../src/styles.css', import.meta.url), 'utf8');
const root = await readFile(new URL('../src/routes/__root.tsx', import.meta.url), 'utf8');
const theme = await readFile(new URL('../src/lib/theme.ts', import.meta.url), 'utf8');

// ---- colour maths (OKLCH -> linear sRGB -> WCAG contrast)
const toLinear = (L, C, h) => {
  const a = C * Math.cos(h * Math.PI / 180), b = C * Math.sin(h * Math.PI / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.2914855480 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s].map((c) => Math.min(1, Math.max(0, c)));
};
const parse = (value) => { const m = value.match(/oklch\(([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+)%)?\)/); return { rgb: toLinear(+m[1], +m[2], +m[3]), alpha: m[4] ? +m[4] / 100 : 1 }; };
const luminance = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const contrast = (a, b) => (Math.max(luminance(a), luminance(b)) + 0.05) / (Math.min(luminance(a), luminance(b)) + 0.05);
const block = (selector) => { const m = css.match(new RegExp(`^${selector.replace('.', '\\.')}\\s*\\{([\\s\\S]*?)^\\}`, 'm')); assert.ok(m, `${selector} block exists`); return Object.fromEntries([...m[1].matchAll(/--([\w-]+):\s*(oklch\([^;]+\));/g)].map((x) => [x[1], x[2]])); };

for (const [name, selector] of [['light', ':root'], ['dark', '.dark']]) {
  const tokens = { ...(selector === '.dark' ? block(':root') : {}), ...block(selector) };
  const bg = parse(tokens.background).rgb;
  const onBg = (key) => { const p = parse(tokens[key]); return p.rgb.map((c, i) => c * p.alpha + bg[i] * (1 - p.alpha)); };
  const min = (key, other, ratio, note) => { const value = contrast(onBg(key), other === 'bg' ? bg : onBg(other)); assert.ok(value >= ratio, `${name}: ${key} on ${other} is ${value.toFixed(2)}, needs ${ratio} (${note})`); };
  min('foreground', 'bg', 7, 'body text'); min('muted-foreground', 'bg', 4.5, 'secondary text'); min('primary', 'bg', 4.5, 'links / text-primary');
  min('primary-foreground', 'primary', 4.5, 'text on primary buttons'); min('destructive', 'bg', 4.5, 'error text'); min('success', 'bg', 4.5, 'success text');
  for (const key of ['workspace-violet', 'workspace-sky', 'workspace-amber', 'workspace-rose']) min(key, 'bg', 4.5, 'workspace accents');
}

// ---- no text below 11px, no 100vh-style heights, anywhere in src
const walk = async (dir) => (await Promise.all((await readdir(dir, { withFileTypes: true })).map((e) => e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]))).flat();
const files = (await walk(new URL('../src', import.meta.url).pathname)).filter((f) => /\.(tsx|css)$/.test(f));
for (const file of files) {
  const text = await readFile(file, 'utf8'), name = path.relative(process.cwd(), file);
  assert.doesNotMatch(text, /text-\[(?:[0-9]|10)px\]/, `${name}: text smaller than 11px`);
  assert.doesNotMatch(text, /\bmin-h-screen\b|\bh-screen\b|100vh/, `${name}: use dvh units (100vh is taller than the visible area on phones)`);
}

// ---- browser bar colour follows the background tokens and the manual theme choice
const metas = [...root.matchAll(/name: "theme-color", content: "(#[0-9a-f]{6})", media: "\(prefers-color-scheme: (light|dark)\)"/g)];
assert.deepEqual(metas.map((m) => m[2]).sort(), ['dark', 'light'], 'theme-color for light and dark');
const themeColors = Object.fromEntries([...theme.matchAll(/(light|dark): "(#[0-9a-f]{6})"/g)].map((m) => [m[1], m[2]]));
for (const m of metas) assert.equal(themeColors[m[2]], m[1], `${m[2]} theme-color in __root.tsx matches THEME_COLORS`);
assert.match(theme, /meta\[name="theme-color"\]/, 'a manual theme choice updates the browser bar');

// ---- keyboard focus + layering
assert.match(css, /:where\(a, button[\s\S]*?\):focus-visible\s*\{\s*outline: 2px solid var\(--ring\)/, 'one global focus ring (zero specificity)');
assert.match(css, /@media \(prefers-reduced-motion: reduce\)/, 'reduced motion is honoured');
const z = (re) => +css.match(re)?.[1];
assert.ok(z(/\.app-bottom-nav\s*\{[^}]*z-index:\s*(\d+)/) === 90, 'bottom nav layer');
const player = await readFile(new URL('../src/components/day-audio-player.tsx', import.meta.url), 'utf8');
assert.match(player, /z-\[80\]/, 'dock row'); assert.match(player, /z-\[85\]/, 'player sheet');
assert.ok(80 < 85 && 85 < 90, 'dock < floating sheets < bottom nav');

// ---- touch + navigation details
assert.match(css, /@media \(pointer: coarse\)[\s\S]*?font-size: max\(16px, 1em\)/, 'touch screens never get fields under 16px (iOS zoom)');
const shell = await readFile(new URL('../src/components/app-shell.tsx', import.meta.url), 'utf8');
assert.match(shell, /aria-current=\{active \? "page" : undefined\}/, 'the active bottom-nav item is exposed to assistive technology');
console.log('ui consistency tests passed');
