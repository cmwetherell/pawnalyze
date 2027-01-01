/** The picture of a post: how the chances moved, or bars while there is no history yet. 1600 x 900, drawn at 2x. */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

import { formatPct } from '@/lib/format';
import { favorites, unitOf } from '@/lib/events/progress';
import type { Story } from '@/lib/events/story';
import { SIMS } from '@/lib/events/simulate';
import { LIVE_SEQ, type EventForecast, type EventRecord } from '@/lib/events/types';
import { LOGO_MARK, LOGO_VIEWBOX, LOGO_WORD, LOGO_WORD_AT } from '@/lib/theme/logo';
import { TOKENS } from '@/lib/theme/tokens.generated';

const C = TOKENS.dark;
const W = 1600, H = 900, PAD = 72;
const LINES = 5, BARS = 8, SLOTS = 8;
const esc = (s: string) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const pct = (v: number) => formatPct(v, 0);
const font = (file: string) => `data:font/ttf;base64,${readFileSync(new URL(`../../assets/fonts/${file}`, import.meta.url)).toString('base64')}`;
const hue = (slot: number) => C[`series-${slot + 1}` as 'series-1'];

/** One color through all posts of an event for the first eight in the odds before round 1; anyone else gets one that is free. */
function colorsOf(ids: number[], start: EventForecast | undefined): Map<number, string> {
  const first = favorites(start).map(o => o.fideId).slice(0, SLOTS);
  const taken = new Set(ids.map(id => first.indexOf(id)).filter(i => i >= 0));
  return new Map(ids.map(id => {
    let slot = first.indexOf(id);
    if (slot < 0) { slot = [...Array(SLOTS).keys()].find(i => !taken.has(i)) as number; taken.add(slot); }
    return [id, hue(slot)];
  }));
}

const text = (x: number, y: number, s: string, size: number, fill: string, more = '') => `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" ${more}>${esc(s)}</text>`;

/** Arrow and points since the last session, in words a small screen can show. */
const change = (now: number, before: number) => {
  const d = Math.round(now * 100) - Math.round(before * 100);
  return d === 0 ? '' : `${d > 0 ? '+' : '−'}${Math.abs(d)}`;
};

export function chartSvg(record: EventRecord, forecasts: EventForecast[], story: Story): string {
  const unit = unitOf(record.config.kind);
  const history = forecasts.filter(f => f.seq !== LIVE_SEQ && f.seq <= story.through).sort((a, b) => a.seq - b.seq);
  const start = history.find(f => f.seq === 0);
  const top = 236, bottom = H - 150;
  let body = '';
  if (history.length < 3) {
    const rows = story.chances.slice(0, BARS);
    const gap = (bottom + 30 - top) / rows.length, thick = Math.min(40, gap * 0.56), x0 = PAD + 400, full = W - PAD - 190 - x0, max = Math.max(...rows.map(c => c.now));
    rows.forEach((c, i) => {
      const y = top + gap * i + gap / 2, w = Math.max(6, full * c.now / max);
      body += text(x0 - 24, y + 11, c.name, 32, C.ink, 'text-anchor="end"')
        + `<path d="M${x0} ${y - thick / 2}h${w - 4}a4 4 0 0 1 4 4v${thick - 8}a4 4 0 0 1 -4 4h${4 - w}z" fill="${i === 0 ? hue(0) : C.context}"/>`
        + text(x0 + w + 18, y + 12, pct(c.now), 34, C.ink, 'font-weight="600"')
        + (story.through > 0 ? text(x0 + w + 104, y + 11, change(c.now, c.before), 28, C['ink-2']) : '');
    });
  } else {
    const at = (f: EventForecast, id: number) => f.odds.find(o => o.fideId === id)?.pTitle ?? 0;
    // Those likeliest now, and whoever fell the furthest since the last post could have been made; after the event, those who were in it longest.
    const peak = (id: number) => Math.max(...history.map(f => at(f, id)));
    const ranked = [...story.chances].sort((a, b) => b.now - a.now || peak(b.fideId) - peak(a.fideId));
    const swing = [...story.chances].sort((a, b) => Math.abs(b.now - b.before) - Math.abs(a.now - a.before))[0];
    const shown = [...new Set([...ranked.slice(0, LINES - 1), swing, ...ranked])].slice(0, LINES);
    const color = colorsOf(shown.map(c => c.fideId), start);
    const x0 = PAD + 74, x1 = W - PAD - 340;
    const max = Math.min(1, Math.ceil(Math.max(...shown.map(c => peak(c.fideId))) * 10 + 0.3) / 10);
    const x = (seq: number) => x0 + (x1 - x0) * seq / story.through;
    const y = (v: number) => bottom - (bottom - top) * v / max;
    const step = max > 0.6 ? 0.25 : max > 0.3 ? 0.1 : 0.05;
    for (let v = 0; v <= max + 1e-9; v += step) body += `<line x1="${x0}" x2="${x1}" y1="${y(v)}" y2="${y(v)}" stroke="${v === 0 ? C.axis : C.grid}" stroke-width="2"/>` + text(x0 - 18, y(v) + 9, `${Math.round(v * 100)}%`, 26, C['ink-3'], 'text-anchor="end"');
    for (const f of history) body += text(x(f.seq), bottom + 42, f.seq === 0 ? 'Start' : String(f.seq), 26, C['ink-3'], 'text-anchor="middle"');
    for (const c of [...shown].reverse()) {
      const points = history.map(f => `${x(f.seq).toFixed(1)},${y(at(f, c.fideId)).toFixed(1)}`).join(' ');
      body += `<polyline points="${points}" fill="none" stroke="${color.get(c.fideId)}" stroke-width="${c === shown[0] ? 7 : 5}" stroke-linejoin="round" stroke-linecap="round"/>`
        + `<circle cx="${x1}" cy="${y(c.now)}" r="10" fill="${color.get(c.fideId)}" stroke="${C.canvas}" stroke-width="4"/>`;
    }
    // Names stand at the ends of the lines, pushed apart where lines end together.
    const LABEL = 46;
    const spots = [...shown].sort((a, b) => b.now - a.now || peak(b.fideId) - peak(a.fideId)).map(c => ({ c, want: y(c.now), y: y(c.now) }));
    for (let i = 1; i < spots.length; i++) spots[i].y = Math.max(spots[i].y, spots[i - 1].y + LABEL);
    for (let i = spots.length - 1, floor = bottom + 4; i >= 0; i--, floor -= LABEL) spots[i].y = Math.min(spots[i].y, floor);
    // Once it is won, 100% and 0% say nothing.
    const won = story.kinds.includes('winner');
    for (const s of spots) {
      const lx = x1 + 62;
      body += `<path d="M${x1 + 14} ${s.want}L${lx - 12} ${s.y}" stroke="${color.get(s.c.fideId)}" stroke-width="3" fill="none"/>`
        + `<text x="${lx}" y="${s.y + 11}" font-size="31" fill="${C.ink}">${won ? '' : `<tspan font-weight="600">${pct(s.c.now)}</tspan> `}${esc(s.c.short)}</text>`;
    }
  }
  const when = story.through === 0 ? `before ${unit} 1` : history.length < 3 ? `after ${unit} ${story.through}, and the change since the start` : `after each ${unit}`;
  const logo = 50 / LOGO_VIEWBOX.height;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Text">
<rect width="${W}" height="${H}" fill="${C.canvas}"/>
${text(PAD, 112, story.headline, story.headline.length > 52 ? 50 : 60, C.ink, 'font-family="Display"')}
${text(PAD, 168, `Chance to win ${story.event}, ${when}`, 32, C['ink-2'])}
${body}
<g transform="translate(${PAD} ${H - 82}) scale(${logo})" fill="${C.ink}"><path d="${LOGO_MARK}"/><path transform="translate(${LOGO_WORD_AT.x} ${LOGO_WORD_AT.y})" d="${LOGO_WORD}"/></g>
${text(W - PAD, H - 46, `${(history.at(-1)?.sims ?? SIMS[record.config.kind]).toLocaleString('en-US')} simulations  ·  pawnalyze.com`, 26, C['ink-3'], 'text-anchor="end" xml:space="preserve"')}
</svg>`;
}

/** Playwright is not a dependency of the site: a cloud session has it, elsewhere `npm i -g playwright`. */
export async function toPng(pages: { svg: string; path: string }[]): Promise<void> {
  const { chromium } = createRequire(import.meta.url)('playwright');
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 2 });
    const faces = [['Text', 'HankenGrotesk-Regular-og.ttf', 400], ['Text', 'HankenGrotesk-SemiBold-og.ttf', 600], ['Display', 'PawnalyzeDisplay-og.ttf', 400]] as const;
    const css = faces.map(([name, file, weight]) => `@font-face{font-family:${name};src:url(${font(file)});font-weight:${weight}}`).join('');
    for (const { svg, path } of pages) {
      await page.setContent(`<style>${css}body{margin:0}svg{display:block}</style>${svg}`);
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path });
    }
  } finally {
    await browser.close();
  }
}
