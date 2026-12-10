// Audit of all RU pages on an iPhone screen: CTA buttons (size, font, colour, centring), leftover Ukrainian,
// clipped/overflowing text and text-on-text overlaps.
import { chromium } from 'playwright';
import fs from 'node:fs';
const URLS = JSON.parse(fs.readFileSync('urls.json', 'utf8')).filter(u => !process.env.ONLY || u.includes(process.env.ONLY));
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
  userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' });
function audit() {
  const vw = document.documentElement.clientWidth;
  const vis = e => { for (let x = e; x && x !== document.body; x = x.parentElement) { const s = getComputedStyle(x); if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity < 0.05) return false; } const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const fixed = e => { for (let x = e; x && x !== document.body; x = x.parentElement) { const p = getComputedStyle(x).position; if (p === 'fixed' || p === 'sticky') return true; } return false; };
  const CTA = /присоедин|записат|получить|забрать|начать|хочу|купить|оплат|пройти|составить|сыграть|\$\s?\d|смотреть итог|показать мой/i;
  const btns = [];
  document.querySelectorAll('a, button').forEach(e => {
    const t = (e.innerText || '').trim().replace(/\s+/g, ' ');
    const href = e.getAttribute('href') || '';
    if (!(CTA.test(t) || /stripe|t\.me|telegram/.test(href)) || !vis(e) || t.length > 60) return;
    const r = e.getBoundingClientRect(), s = getComputedStyle(e);
    // background may sit on a child or parent box
    let bg = s.backgroundColor, bx = e;
    if (bg === 'rgba(0, 0, 0, 0)' || bg === 'transparent') { const c = e.querySelector('*'); const p = e.parentElement; for (const x of [c, p]) { if (x) { const q = getComputedStyle(x).backgroundColor; if (q !== 'rgba(0, 0, 0, 0)') { bg = q; bx = x; break; } } } }
    const span = e.querySelector('span') || e; const fs2 = getComputedStyle(span).fontSize;
    btns.push({ t: t.slice(0, 40), y: Math.round(r.top + scrollY), w: Math.round(r.width), h: Math.round(r.height), wp: Math.round(r.width / vw * 100), off: Math.round(r.left + r.width / 2 - vw / 2),
      fs: fs2, fw: getComputedStyle(span).fontWeight, bg, rad: getComputedStyle(bx).borderRadius, fixed: fixed(e), tag: e.tagName, cls: (e.className || '').toString().slice(0, 40) });
  });
  const ua = [...new Set(document.body.innerText.split('\n').filter(l => /[іїєґІЇЄҐ]/.test(l)).map(l => l.trim().slice(0, 80)))];
  const clip = [];
  document.querySelectorAll('body *').forEach(e => {
    if (!vis(e) || ![...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim().length > 2)) return;
    if (e.scrollWidth > e.clientWidth + 2 && e.clientWidth > 0 && getComputedStyle(e).overflowX !== 'visible') clip.push('X:' + e.textContent.trim().slice(0, 40));
    if (e.scrollHeight > e.clientHeight + 3 && e.clientHeight > 0 && getComputedStyle(e).overflowY === 'hidden') clip.push('Y:' + e.textContent.trim().slice(0, 40));
    const r = e.getBoundingClientRect(); if (r.right > vw + 2 && !fixed(e)) clip.push('OUT:' + e.textContent.trim().slice(0, 40));
  });
  return { H: document.documentElement.scrollHeight, hov: document.documentElement.scrollWidth > vw + 1, btns, ua: ua.slice(0, 10), clip: [...new Set(clip)].slice(0, 10) };
}
const rep = {};
for (const url of URLS) {
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', e => errs.push(String(e.message).slice(0, 120)));
  try {
    await page.goto(url, { waitUntil: 'load', timeout: 60000 });
    await page.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += 500) { scrollTo(0, y); await new Promise(r => setTimeout(r, 100)); } scrollTo(0, 0); });
    await page.waitForTimeout(5000);
    rep[url] = { ...(await page.evaluate(audit)), errs };
  } catch (e) { rep[url] = { fail: String(e.message).slice(0, 100) }; }
  await page.close();
  const r = rep[url];
  console.log(url.replace('https://', ''), r.fail || `btn ${r.btns.length} ua ${r.ua.length} clip ${r.clip.length} hov ${r.hov} err ${r.errs.length}`);
}
fs.writeFileSync('audit.json', JSON.stringify(rep, null, 1));
await b.close();
