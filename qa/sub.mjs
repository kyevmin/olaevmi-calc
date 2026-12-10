// RU subdomain pages vs UA originals on an iPhone screen: overlaps, overflow, broken images, JS errors,
// plus a click-through of quizzes looking for Ukrainian text left in dynamic screens.
import { chromium } from 'playwright';
import fs from 'node:fs';
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;
const P = JSON.parse(fs.readFileSync('pairs.json', 'utf8')).filter(p => !ONLY || ONLY.includes(p[0]));
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
  userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' });
const UA_RX = /[іїєґІЇЄҐ]/;
function measure() {
  const vw = document.documentElement.clientWidth, out = { H: document.documentElement.scrollHeight, hov: document.documentElement.scrollWidth > vw + 1, over: [], off: [], broken: [] };
  const vis = e => { for (let x = e; x && x !== document.body; x = x.parentElement) { const s = getComputedStyle(x); if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity < 0.05 || s.position === 'fixed' || s.position === 'sticky') return false; } return true; };
  const T = [...document.body.querySelectorAll('*')].filter(e => [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim().length > 1) && vis(e))
    .map(e => { const r = e.getBoundingClientRect(); return { e, t: e.textContent.trim().replace(/\s+/g, ' ').slice(0, 50), x1: r.left, x2: r.right, y1: r.top + scrollY, y2: r.bottom + scrollY }; })
    .filter(o => o.x2 - o.x1 > 1 && o.y2 - o.y1 > 1);
  for (const o of T) if (o.x2 > vw + 2 || o.x1 < -2) out.off.push(o.t);
  for (let i = 0; i < T.length; i++) for (let j = i + 1; j < T.length; j++) {
    const a = T[i], c = T[j]; if (a.e.contains(c.e) || c.e.contains(a.e)) continue;
    const w = Math.min(a.x2, c.x2) - Math.max(a.x1, c.x1), h = Math.min(a.y2, c.y2) - Math.max(a.y1, c.y1);
    if (w > 4 && h > 4) out.over.push(a.t + ' <> ' + c.t + ' @' + Math.round(a.y1));
  }
  document.querySelectorAll('img').forEach(i => { if (i.complete && i.naturalWidth === 0 && i.getBoundingClientRect().width > 0) out.broken.push(i.src.slice(0, 80)); });
  return out;
}
async function open(url) {
  const page = await ctx.newPage(); const errs = [], failed = [];
  page.on('pageerror', e => errs.push(String(e.message).slice(0, 150)));
  page.on('response', r => { const t = r.request().resourceType(); if ((t === 'image' || t === 'media' || t === 'font') && r.status() >= 400) failed.push(r.status() + ' ' + r.url().slice(0, 90)); });
  await page.goto(url, { waitUntil: 'load', timeout: 60000 });
  await page.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += 500) { scrollTo(0, y); await new Promise(r => setTimeout(r, 100)); } scrollTo(0, 0); });
  await page.waitForTimeout(2500);
  return { page, errs, failed };
}
const NEXT = /Далее|Дальше|Пройти тест|Начать|Составить|Показать без|Мой результат|Смотреть итог|Скласти|Далі|Почати/i;
async function play(page) {
  const seen = new Set(), steps = [];
  for (let k = 0; k < 45; k++) {
    const txt = await page.evaluate(() => document.body.innerText);
    for (const line of txt.split('\n')) if (/[іїєґІЇЄҐ]/.test(line)) seen.add(line.trim().slice(0, 90));
    const did = await page.evaluate((src) => {
      const NX = new RegExp(src, 'i');
      const vis = e => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
      const C = [...document.querySelectorAll('button, label, [role=button], .opt, .option, .ans, .choice')].filter(e => vis(e) && !e.disabled && !/Назад|Back|ещё раз|ще раз|again/i.test(e.innerText) && !e.closest('a[href^=http]'));
      const nx = C.find(e => NX.test(e.innerText));
      const fresh = C.filter(e => !e.dataset.clicked && !NX.test(e.innerText) && e.innerText.trim().length > 1 && !/←|→/.test(e.innerText) && !e.matches('[data-cur]'));
      const opt = fresh.find(e => e.matches('.opt, .option, .ans, .choice, [aria-pressed]')) || fresh.find(e => e.tagName === 'LABEL');
      let acted = '';
      if (opt) { opt.dataset.clicked = 1; opt.click(); acted += 'opt:' + opt.innerText.slice(0, 20); }
      const nx2 = [...document.querySelectorAll('button, a')].find(e => vis(e) && !e.disabled && NX.test(e.innerText) && !(e.href || '').startsWith('http'));
      if (nx2) { nx2.click(); acted += ' next:' + nx2.innerText.slice(0, 20); }
      return acted;
    }, NEXT.source);
    steps.push(did);
    if (!did) break;
    await page.waitForTimeout(700);
  }
  await page.waitForTimeout(3500);
  const txt = await page.evaluate(() => document.body.innerText);
  for (const line of txt.split('\n')) if (/[іїєґІЇЄҐ]/.test(line)) seen.add(line.trim().slice(0, 90));
  return { left: [...seen], steps: steps.length, end: txt.replace(/\s+/g, ' ').slice(0, 160) };
}
const rep = {};
for (const [name, ua, ru] of P) {
  const A = await open(ua), R = await open(ru);
  const ma = await A.page.evaluate(measure), mr = await R.page.evaluate(measure);
  const uaOver = new Set(ma.over.map(s => s.replace(/ @\d+$/, '').length));
  const statLeft = (await R.page.evaluate(() => document.body.innerText)).split('\n').filter(l => /[іїєґІЇЄҐ]/.test(l)).map(l => l.trim().slice(0, 80));
  const fl = name.includes('thanks') ? null : await play(R.page);
  rep[name] = { H: [ma.H, mr.H], hov: [ma.hov, mr.hov], over: [ma.over.length, mr.over.length], ruOver: mr.over.slice(0, 12), uaOverS: ma.over.slice(0, 6),
    off: [ma.off.length, mr.off.length], ruOff: mr.off.slice(0, 6), broken: mr.broken, failed: R.failed, errs: R.errs, uaErrs: A.errs, staticUA: statLeft.slice(0, 8), flow: fl };
  console.log(name, JSON.stringify({ H: rep[name].H, over: rep[name].over, off: rep[name].off, hov: rep[name].hov, broken: mr.broken.length, failed: R.failed.length, errs: R.errs.length, staticUA: statLeft.length, flowUA: fl && fl.left.length, steps: fl && fl.steps }));
  await A.page.close(); await R.page.close();
}
fs.writeFileSync('rep.json', JSON.stringify(rep, null, 1));
await b.close();
