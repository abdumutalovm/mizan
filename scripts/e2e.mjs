/**
 * Brauzerdagi to'liq tekshiruv. Avval `npm run build`, keyin `npm run e2e`.
 * Bitta testni ishga tushirish: npm run e2e -- eksport
 * AI provayderlar chaqirilmaydi: `ai-oqim` testi /api javoblarini o'zi taqlid qiladi.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const OUT = process.env.E2E_OUT ?? '.e2e'; mkdirSync(OUT, { recursive: true });
const PORT = 8791; const BASE = process.env.BASE ?? `http://localhost:${PORT}/`;
const only = process.argv.slice(2).filter((x) => !x.startsWith('-')); const tests = [];
const test = (name, fn) => tests.push({ name, fn });

/** Joriy loyihani brauzer bazasidan o'qiydi */
const read = (p) => p.evaluate(() => new Promise((res, rej) => { const id = localStorage.getItem('mizan.last'); const r = indexedDB.open('mizan', 1); r.onerror = () => rej(r.error); r.onsuccess = () => { const q = r.result.transaction('projects').objectStore('projects').get(id); q.onsuccess = () => { r.result.close(); res(q.result); }; q.onerror = () => rej(q.error); }; }));
const write = (p, proj) => p.evaluate((v) => new Promise((res, rej) => { localStorage.setItem('mizan.last', v.id); const r = indexedDB.open('mizan', 1); r.onerror = () => rej(r.error); r.onsuccess = () => { const tx = r.result.transaction('projects', 'readwrite'); tx.objectStore('projects').put(v, v.id); tx.oncomplete = () => { r.result.close(); res(); }; tx.onerror = () => rej(tx.error); }; }), proj);
const saved = async (p) => { await p.waitForTimeout(700); await p.locator('.save', { hasText: /Saqlandi|Saved/ }).waitFor(); };
const go = async (p, hash) => { await p.goto(`${BASE}#${hash}`); await p.locator('.page').waitFor(); };
/** Bazada yozuv paydo bo'lishi uchun kichik tahrir qiladi va loyihani qaytaradi */
const touch = async (p) => { await go(p, 'ssenariy'); await p.locator('.menu.left button').first().click(); await p.getByRole('menuitem', { name: /Namuna filmni ochish/ }).click(); await saved(p); return read(p); };
/** Tez tugashi uchun ikki kadrli, 2 soniyalik montaj */
const short = async (p) => { const v = await touch(p); v.cut.clips = v.cut.clips.slice(0, 2).map((c) => ({ ...c, in: 0, out: 0.75, transition: 'cut' })); v.cut.titles = v.cut.titles.slice(0, 1).map((t) => ({ ...t, start: 0.1, duration: 1 })); await write(p, v); return v; };

test('bosh-sahifa', async (p) => {
  await p.goto(BASE); await p.getByRole('heading', { level: 1 }).waitFor(); await p.waitForTimeout(1500);
  const broken = await p.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 700) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); } return [...document.images].filter((i) => i.complete && !i.naturalWidth).map((i) => i.src); });
  assert.deepEqual(broken, []); await p.evaluate(() => scrollTo(0, 0)); await p.getByRole('button', { name: /English|EN/ }).first().click(); await p.getByText('Open the studio').first().waitFor(); await p.getByText('Open the studio').first().click(); await p.locator('.studio').waitFor();
});

test('sahna', async (p) => {
  await touch(p); await go(p, 'sahna'); await p.locator('.view canvas').waitFor(); await p.waitForTimeout(2500); const c = p.locator('.view canvas'); const b = await c.boundingBox(); const a0 = await read(p); const id = a0.shots[0].id; const shot = async () => (await read(p)).shots.find((s) => s.id === id);
  await p.mouse.move(b.x + b.width * 0.2, b.y + b.height * 0.2); await p.mouse.down(); await p.mouse.move(b.x + b.width * 0.35, b.y + b.height * 0.25, { steps: 5 }); await p.mouse.up(); await saved(p); const s1 = await shot(); assert.notDeepEqual(s1.camera.keys[0].pos, a0.shots[0].camera.keys[0].pos, 'kamera aylanmadi');
  await p.keyboard.press('Control+z'); await saved(p); assert.deepEqual((await shot()).camera.keys[0].pos, a0.shots[0].camera.keys[0].pos, 'bekor qilish ishlamadi');
  const actor = p.locator('.plan .actor, .plan g.ac').first(); assert.ok(await actor.count(), 'planda aktyor topilmadi'); const ab = await actor.boundingBox(); const k0 = (await shot()).actors[0].keys[0]; await p.mouse.move(ab.x + ab.width / 2, ab.y + ab.height / 2); await p.mouse.down(); await p.mouse.move(ab.x + ab.width / 2 + 30, ab.y + ab.height / 2 + 12, { steps: 5 }); await p.mouse.up(); await saved(p); const k1 = (await shot()).actors[0].keys[0]; assert.ok(Math.hypot(k1.x - k0.x, k1.z - k0.z) > 0.1, 'aktyor surilmadi');
  for (const n of ['Loy', 'Skelet', 'Poza', 'Chuqurlik', 'Kontur', 'Niqob', 'Kino']) { await p.getByRole('radio', { name: n, exact: true }).or(p.getByRole('button', { name: n, exact: true })).first().click(); await p.waitForTimeout(350); }
  const n0 = (await shot()).camera.keys.length; await p.getByRole('button', { name: /Kamerani jonli yozish/ }).click(); await p.waitForTimeout(400); await p.mouse.move(b.x + b.width * 0.3, b.y + b.height * 0.2); await p.mouse.down(); for (let i = 0; i < 24; i++) { await p.mouse.move(b.x + b.width * (0.3 + i * 0.012), b.y + b.height * 0.2); await p.waitForTimeout(80); } await p.mouse.up(); await p.getByRole('button', { name: /Kamerani jonli yozish/ }).waitFor({ timeout: 30000 }); await saved(p); const rec = (await shot()).camera.keys; assert.ok(rec.length >= 2 && rec.length < 40, `yozilgan kalitlar: ${n0} -> ${rec.length}`); assert.ok(rec.every((k, i) => !i || k.t > rec[i - 1].t), 'kalit vaqtlari tartibsiz');
  await p.getByRole('radio', { name: 'Erkin', exact: true }).or(p.getByRole('button', { name: 'Erkin', exact: true })).first().click(); await p.waitForTimeout(900); await p.screenshot({ path: `${OUT}/sahna-erkin.png` });
});

test('bepul-dubl', async (p) => {
  const v = await touch(p); v.shots[0].duration = 0.5; await write(p, v); await go(p, 'olish'); await p.reload(); await p.getByRole('button', { name: /Hozircha bepul render qilish/ }).click(); await p.locator('.strip .tk').first().waitFor({ timeout: 90000 }); await saved(p);
  const r = await read(p); assert.equal(r.takes.length, 1); assert.equal(r.shots[0].circleTakeId, r.takes[0].id); assert.ok(Math.abs(r.takes[0].duration - 0.5) < 0.1, `davomiylik ${r.takes[0].duration}`); assert.ok(r.takes[0].posterId); await p.waitForTimeout(800); await p.screenshot({ path: `${OUT}/bepul-dubl.png` });
  await p.reload(); await p.locator('.strip .tk').first().waitFor();
});

test('eksport', async (p) => {
  await short(p); await go(p, 'montaj'); await p.reload(); await p.getByRole('button', { name: /Filmni chiqarish/ }).click(); await p.getByText('720p').click(); await p.getByText('Qoralama').click(); await p.getByRole('button', { name: /Videoni yig/ }).click(); const btn = p.getByRole('button', { name: /Yuklab olish/ }); await btn.waitFor({ timeout: 110000 });
  const [d] = await Promise.all([p.waitForEvent('download'), btn.click()]); const f = `${OUT}/${d.suggestedFilename()}`; await d.saveAs(f); assert.ok(statSync(f).size > 20000); console.log(`   ${f} ${statSync(f).size} bayt`);
  await p.getByRole('button', { name: /Boshqa sozlama/ }).click(); for (const n of ['FCPXML', 'EDL', 'SRT']) { const [x] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: new RegExp(n) }).click()]); await x.saveAs(`${OUT}/${x.suggestedFilename()}`); }
});

test('loyiha-fayli', async (p, ctx, b) => {
  const v = await touch(p); await p.locator('.menu.left button').first().click(); const [d] = await Promise.all([p.waitForEvent('download'), p.getByRole('menuitem', { name: /Faylga saqlash/ }).click()]); const f = `${OUT}/${d.suggestedFilename()}`; await d.saveAs(f);
  const c2 = await b.newContext(); const q = await c2.newPage(); q.setDefaultTimeout(60000); await go(q, 'ssenariy'); await q.locator('.menu.left button').first().click(); const [fc] = await Promise.all([q.waitForEvent('filechooser'), q.getByRole('menuitem', { name: /Fayldan ochish/ }).click()]); await fc.setFiles(f); await q.getByText('Loyiha ochildi').waitFor(); await saved(q); const w = await read(q); assert.equal(w.shots.length, v.shots.length); assert.equal(w.title, v.title); await c2.close();
  await go(p, 'storibord'); await p.waitForTimeout(500); const [pdf] = await Promise.all([p.waitForEvent('download', { timeout: 200000 }), p.getByRole('button', { name: /Storibord PDF/ }).click()]); await pdf.saveAs(`${OUT}/storibord.pdf`); assert.equal(readFileSync(`${OUT}/storibord.pdf`).subarray(0, 5).toString(), '%PDF-');
  const [csv] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: /CSV/ }).click()]); await csv.saveAs(`${OUT}/kadrlar.csv`);
});

test('ssenariy', async (p) => {
  const v = await touch(p); const ta = p.locator('textarea').first(); await ta.click(); await p.keyboard.press('Control+End'); await p.keyboard.type('\n\nICHKI. QAHVAXONA - KUN\n\nZarina stolda o\'tiradi. OYBEK, 40 yosh, eshikdan kiradi.\n\nOYBEK\nSizni kutdim.\n'); await p.waitForTimeout(400); await p.getByRole('button', { name: /Filmni ssenariydan yangilash/ }).click(); await p.waitForTimeout(600); await saved(p);
  const r = await read(p); assert.equal(r.scenes.length, v.scenes.length + 1); assert.ok(r.cast.some((c) => /oybek/i.test(c.name)), 'yangi obraz qo\'shilmadi'); const ns = r.scenes[r.scenes.length - 1]; assert.ok(r.shots.filter((s) => s.sceneId === ns.id).length >= 2); assert.ok(v.shots.every((s) => r.shots.some((x) => x.id === s.id)), 'eski kadrlar yo\'qoldi');
});

test('yangi-film', async (p) => {
  await touch(p); const open = async () => { await p.locator('.menu.left button').first().click(); await p.getByRole('menuitem', { name: /Yangi film/ }).click(); await p.locator('dialog[open]').waitFor(); }; await open(); const names = await p.locator('dialog fieldset.opts').first().locator('button').allTextContents(); await p.keyboard.press('Escape');
  for (const [i, n] of names.entries()) { await open(); await p.locator('dialog fieldset.opts').first().locator('button').nth(i).click(); await p.locator('dialog input').first().fill(`Sinov ${n}`); await p.getByRole('button', { name: /Filmni qurish/ }).click(); await p.locator('dialog[open]').waitFor({ state: 'detached' }); await saved(p); const r = await read(p); assert.equal(r.title, `Sinov ${n}`); assert.ok(r.shots.length >= 3, `${n}: ${r.shots.length} kadr`); await p.waitForTimeout(1400); await p.screenshot({ path: `${OUT}/janr-${i}.png` }); }
});

test('ai-oqim', async (p) => {
  const film = readFileSync(process.env.E2E_VIDEO ?? 'dist/media/hero.mp4'); const ups = [], reqs = []; let polls = 0;
  await p.route('**/api/**', async (r) => { const u = new URL(r.request().url()); const path = u.pathname.replace(/^.*\/api/, ''); const m = r.request().method(); const js = (v, status = 200) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(v) });
    if (path === '/health') return js({ ok: true, mode: 'live', providers: { fal: true, anthropic: false, elevenlabs: false }, locked: false, needCode: false, llmModel: '' }); if (path === '/upload') { const body = r.request().postDataBuffer(); ups.push(body); return js({ url: `https://v3.fal.media/files/t/${ups.length}` }); }
    if (path === '/jobs' && m === 'POST') { reqs.push(r.request().postDataJSON()); return js({ id: `job${reqs.length}`, state: 'queued' }); } if (path.startsWith('/jobs/')) { polls++; return js(polls < 2 ? { id: 'job1', state: 'running' } : { id: 'job1', state: 'done', url: 'https://v3.fal.media/files/t/out.mp4', mime: 'video/mp4' }); } if (path === '/media') return r.fulfill({ status: 200, contentType: 'video/mp4', body: film }); return js({ error: 'yo\'q' }, 404); });
  const v = await touch(p); v.fps = 8; v.shots[0].duration = 4; await write(p, v); await go(p, 'olish'); await p.reload(); await p.getByRole('button', { name: /^\s*Suratga olish/ }).click(); await p.locator('.strip .tk').first().waitFor({ timeout: 110000 }); await saved(p);
  assert.equal(reqs.length, 1); const q = reqs[0]; assert.match(q.prompt, /previz/); assert.ok(q.clayVideo, 'previz video yuborilmadi'); assert.ok(ups.some((b) => b.includes('video/mp4') && b.includes('ftyp')), 'previz mp4 emas'); const r = await read(p); assert.equal(r.takes.length, 1); assert.equal(r.takes[0].modelId, q.modelId); assert.equal(typeof r.takes[0].match, 'number'); assert.ok(r.spent > 0); console.log(`   moslik ${r.takes[0].match}%, signallar ${ups.length}, narx $${r.spent.toFixed(2)}`); await p.waitForTimeout(600); await p.screenshot({ path: `${OUT}/ai-oqim.png` });
});

test('kichik-ekran', async (p) => {
  await touch(p); await p.setViewportSize({ width: 390, height: 844 }); for (const h of ['', 'ssenariy', 'obrazlar', 'sahna', 'storibord', 'olish', 'montaj', 'rang', 'qollanma']) { await p.goto(`${BASE}#${h}`); await p.waitForTimeout(1500); const w = await p.evaluate(() => document.documentElement.scrollWidth); await p.screenshot({ path: `${OUT}/kichik-${h || 'bosh'}.png` }); assert.ok(w <= 391, `#${h}: eni ${w}px, ekrandan chiqib ketgan`); }
});

test('inglizcha', async (p) => {
  await touch(p); await p.getByRole('button', { name: 'Switch to English' }).click(); const uz = /[a-z](o‘|g‘)|\b(va|bilan|uchun|qilish|yo‘q)\b/i; for (const h of ['ssenariy', 'obrazlar', 'sahna', 'storibord', 'olish', 'montaj', 'rang', 'qollanma', '']) { await p.goto(`${BASE}#${h}`); await p.waitForTimeout(900); const bad = await p.evaluate((src) => { const re = new RegExp(src, 'i'); const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); const o = []; while (w.nextNode()) { const t = w.currentNode.textContent.trim(); const e = w.currentNode.parentElement; if (t.length > 2 && re.test(t) && !e.closest('textarea, .menu.left, [lang=uz], .sheet, .reel, .dlg, .film-text, .clip, script, style')) o.push(t.slice(0, 80)); } return [...new Set(o)]; }, uz.source); if (bad.length) console.log(`   #${h}:`, bad.slice(0, 8)); }
});

let srv = null; if (!process.env.BASE) { srv = spawn('node', ['dist-server/node.js'], { env: { ...process.env, PORT: String(PORT), FAL_KEY: '', ANTHROPIC_API_KEY: '', ELEVENLABS_API_KEY: '' }, stdio: 'ignore' }); } { for (let i = 0; i < 40; i++) { try { if ((await fetch(BASE)).ok) break; } catch { /* hali tayyor emas */ } await new Promise((r) => setTimeout(r, 150)); } }
const list = tests.filter((t) => !only.length || only.some((o) => t.name.includes(o))); let bad = 0; const q = [...list];
/* Har bir oqimga alohida brauzer: bitta brauzerda GPU jarayoni umumiy bo'lib, testlar bir-birini kutib qoladi */
const worker = async () => { const b = await chromium.launch(); for (let t = q.shift(); t; t = q.shift()) { const ctx = await b.newContext({ viewport: { width: 1360, height: 850 }, acceptDownloads: true, reducedMotion: 'reduce' }); const p = await ctx.newPage(); p.setDefaultTimeout(60000); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/502|Failed to load resource/.test(m.text())) errs.push(m.text().slice(0, 300)); }); const t0 = Date.now(); try { await t.fn(p, ctx, b); assert.deepEqual([...new Set(errs)], [], 'konsol xatolari'); console.log(`ok   ${t.name} (${((Date.now() - t0) / 1000).toFixed(1)} s)`); } catch (e) { bad++; console.log(`XATO ${t.name}: ${String(e.message).slice(0, 700)}`); if (errs.length) console.log('   ', errs.slice(0, 3)); await p.screenshot({ path: `${OUT}/xato-${t.name}.png` }).catch(() => undefined); } await ctx.close(); } await b.close(); };
await Promise.all([worker(), worker(), worker()]); srv?.kill(); console.log(bad ? `${bad} ta test yiqildi` : `Hammasi o'tdi: ${list.length} ta`); process.exit(bad ? 1 : 0);
