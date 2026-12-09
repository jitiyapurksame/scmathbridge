// Usage: node smoke_shop.js (next to index.html, needs jsdom). Tests the themed shop, wallpaper SVG and emoji fallback.
const { JSDOM } = require('jsdom'); const fs = require('fs');
const html = fs.readFileSync('index.html', 'utf8');
const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://localhost/', beforeParse(win) { win.scrollTo = () => {}; win.__NO_LUCKY__ = true; } });
const w = dom.window, ev = s => w.eval(s), bad = [], errors = [];
w.addEventListener('error', e => errors.push(e.message));
const fail = m => bad.push(m);
const xmlOk = str => { const d = new w.DOMParser().parseFromString(str, 'image/svg+xml'); return !d.getElementsByTagName('parsererror').length; };
ev('ensureShop()');
const items = JSON.parse(ev('JSON.stringify(ITEMS)'));
const slots = JSON.parse(ev('JSON.stringify(SHOP_SLOTS.map(s=>s.slot))'));
const themes = JSON.parse(ev('JSON.stringify(THEMES.map(t=>t.id))'));
if (new Set(items.map(i => i.id)).size !== items.length) fail('duplicate item ids');
items.forEach(i => {
  if (!slots.includes(i.slot)) fail(i.id + ': unknown slot ' + i.slot);
  if (!themes.includes(i.theme)) fail(i.id + ': unknown theme ' + i.theme);
  if (!i.name || !i.icon || typeof i.price !== 'number') fail(i.id + ': missing field');
  const has = (tbl) => ev(`!!${tbl}[${JSON.stringify(i.id)}]`);
  if (i.theme !== 'classic') {
    if (i.slot === 'scene' && !has('SCENE_ART')) fail(i.id + ': no scene art');
    if (i.slot === 'garage' && !has('DECOR_ART')) fail(i.id + ': no decor art');
    if (i.slot === 'roof' && !has('ROOF_ART')) fail(i.id + ': no roof art');
    if (i.slot === 'paint' && !i.color) fail(i.id + ': no paint colour');
    if (i.slot === 'hub' && !i.color) fail(i.id + ': no hub colour');
    if (i.slot === 'garage' && !i.pos) fail(i.id + ': no position');
  }
});
console.log('ITEMS: ' + items.length + ' in ' + themes.length + ' theme tabs');
// every item draws valid SVG and changes the picture
ev('store.equipped = { garage: {} }');
const base = ev('busSvg(70,70)');
if (!xmlOk(base)) fail('base bus svg is not valid XML');
items.forEach(i => {
  ev('store.equipped = { garage: {} }; store.owned = {}');
  ev(`(()=>{ const it = ITEMS.find(o=>o.id===${JSON.stringify(i.id)}); store.owned[it.id]=true; equipItem(it); })()`);
  const svg = ev('busSvg(70,70)');
  if (!xmlOk(svg)) fail(i.id + ': invalid svg');
  if (i.id !== 'paint-yellow' && !(i.requiredBay || i.requiredNailed || i.requiredDays) && svg === base) fail(i.id + ': equipping changes nothing');
  if (/undefined|NaN/.test(svg)) fail(i.id + ': undefined/NaN in svg');
});
// wallpaper svg
['phone', 'tall', 'wide'].forEach(k => {
  ev('store.equipped = { garage: {} }; store.owned = {}');
  ['scn-mush', 'paint-mush', 'roof-cap', 'stk-qblock', 'pal-mush', 'dec-pipe', 'dec-qblock'].forEach(id => ev(`(()=>{ const it = ITEMS.find(o=>o.id==='${id}'); store.owned[it.id]=true; equipItem(it); })()`));
  const svg = ev(`wallpaperSvg(${JSON.stringify(k)})`); const dim = ev(`WALL_SIZES.${k}`);
  if (!xmlOk(svg)) fail(k + ': wallpaper not valid XML');
  if (/var\(--/.test(svg)) fail(k + ': css variable left in wallpaper');
  if (svg.indexOf(`width="${dim.w}" height="${dim.h}"`) < 0) fail(k + ': wrong size');
});
// default look wallpaper too
ev('store.equipped = { garage: {} }'); if (!xmlOk(ev('wallpaperSvg("phone")'))) fail('default wallpaper invalid');
// decor positions: one item per side
ev('store.equipped = { garage: {} }; store.owned = {}');
['gar-plant', 'dec-pigeon', 'dec-pipe', 'gar-cabinet', 'dec-beetle'].forEach(id => ev(`(()=>{ const it = ITEMS.find(o=>o.id==='${id}'); store.owned[it.id]=true; equipItem(it); })()`));
const g = Object.keys(ev('store.equipped.garage')).sort().join(',');
if (g !== 'dec-beetle,dec-pipe') fail('decor positions should leave one left + one right, got ' + g);
// shop UI: theme filter, buying, coins
ev('store.coins = 20; store.equipped = { garage: {} }; store.owned = {}; shopTheme = "all"; renderShop()');
const doc = w.document;
if ([...doc.querySelectorAll('.shop-theme')].length !== themes.length) fail('theme chips missing');
if (doc.querySelectorAll('.shop-item').length !== items.length) fail('"All" should list every item');
doc.querySelector('.shop-theme[data-t="ice"]').click();
const iceIds = [...doc.querySelectorAll('.shop-item')].map(b => b.dataset.id);
const wantIce = items.filter(i => i.theme === 'ice').map(i => i.id);
if (iceIds.join() !== wantIce.join()) fail('ice filter wrong: ' + iceIds.join());
doc.querySelector('.shop-item[data-id="scn-ice"]').click();
if (ev('store.coins') !== 12) fail('scene price (8) not taken: coins ' + ev('store.coins'));
if (ev('store.equipped.scene') !== 'scn-ice') fail('scene not equipped');
doc.querySelector('.shop-item[data-id="scn-ice"]').click();
if (ev('store.equipped.scene') !== null) fail('tap again should take scene off');
if (ev('store.coins') !== 12) fail('re-tap should not charge again');
if (!doc.getElementById('wall-open')) fail('wallpaper button missing');
// wallpaper dialog opens (image part is browser-only, tested in Chromium separately)
doc.getElementById('wall-open').click();
if (!doc.getElementById('wall-modal') || doc.querySelectorAll('.wall-size').length !== 3) fail('wallpaper dialog');
doc.getElementById('wall-x').click(); if (doc.getElementById('wall-modal')) fail('wallpaper dialog did not close');

// ---------- rewards + lucky days ----------
const rewardItems = items.filter(i => i.requiredBay || i.requiredNailed || i.requiredDays);
if (rewardItems.length < 23) fail('expected many reward items, got ' + rewardItems.length);
// everything locked on a fresh save, and shown in the Rewards tab
ev('store = loadStore(); store.completedMissions = []; store.practice = {stats:{},drill:null}; store.equipped={garage:{}}; store.owned={}; store.rewardSeen=undefined; shopTheme="reward"; renderShop()');
if (doc.querySelectorAll('.shop-item').length !== rewardItems.length) fail('Rewards tab should list ' + rewardItems.length + ' items, got ' + doc.querySelectorAll('.shop-item').length);
const tag = id => (doc.querySelector(`.shop-item[data-id="${id}"] small`) || {}).textContent;
if (!/Nail 10/.test(tag('stk-brain') || '')) fail('brain tag: ' + tag('stk-brain'));
if (!/Bay 5/.test(tag('pal-gpigeon') || '')) fail('golden pigeon tag: ' + tag('pal-gpigeon'));
if (!/5 drill days/.test(tag('stk-medal') || '')) fail('medal tag: ' + tag('stk-medal'));
// first check is silent (existing saves must not get a flood of pop-ups)
ev('celebrateQueue.length = 0'); doc.querySelectorAll('#celeb').forEach(e => e.remove());
if (doc.getElementById('celeb')) fail('pop-up on first check');
// nailing 10 questions unlocks the brain sticker, once
ev('store.practice.stats = {}; PRACTICE_BANK.slice(0,10).forEach(it => store.practice.stats[it.id] = {r:2,w:0})');
const got = ev('JSON.stringify(checkRewards())'); if (got !== '["stk-brain"]') fail('nailed 10 should unlock only the brain sticker: ' + got);
if (!doc.getElementById('celeb') || !/Big brain/.test(doc.getElementById('celeb').textContent)) fail('reward pop-up missing');
doc.getElementById('celeb-ok').click(); if (doc.getElementById('celeb')) fail('pop-up did not close');
if (ev('JSON.stringify(checkRewards())') !== '[]') fail('reward announced twice');
// Quick Drill days: 4 earlier days + today's drill = the medal
ev('store.practice.drillDays = ["2026-01-01","2026-01-02","2026-01-03","2026-01-04"]');
ev('startPractice({kind:"drill"})');
for (let k = 0; k < 3; k++) { const text = doc.querySelector('.pq-q').textContent; const it = ev('PRACTICE_BANK').find(i => i.q === text);
  if (it.t === 'mc') [...doc.querySelectorAll('#pq-answer .choice-chip')].find(c => c.textContent === it.ok).click(); else { doc.getElementById('pq-input').value = String(it.ok); doc.getElementById('pq-check').click(); }
  doc.querySelector('#pq-feedback .stage-btn').click(); }
if (ev('store.practice.drillDays.length') !== 5) fail('drill days should be 5, got ' + ev('store.practice.drillDays.length'));
if (!ev('itemOwned(ITEMS.find(i=>i.id==="stk-medal"))')) fail('medal should be unlocked after 5 drill days');
doc.querySelectorAll('#celeb').forEach(e => e.remove()); ev('celebrateQueue.length = 0');
// every reward draws once unlocked
ev('store.completedMissions = WORLDS.flatMap(w => w.missions.map(m => m.id)); store.practice.stats = {}; PRACTICE_BANK.forEach(it => store.practice.stats[it.id] = {r:2,w:0}); store.practice.drillDays = Array.from({length:30},(_,i)=>"2026-02-"+String(i+1).padStart(2,"0"))');
rewardItems.forEach(i => {
  ev('store.equipped = { garage: {} }');
  if (!ev(`itemOwned(ITEMS.find(o=>o.id===${JSON.stringify(i.id)}))`)) { fail(i.id + ': should be unlocked'); return; }
  ev(`equipItem(ITEMS.find(o=>o.id===${JSON.stringify(i.id)}))`);
  const svg = ev('busSvg(70,70)'); if (!xmlOk(svg)) fail(i.id + ': invalid svg'); if (svg === base) fail(i.id + ': reward changes nothing'); if (/undefined|NaN/.test(svg)) fail(i.id + ': undefined in svg');
});
// lucky days
let luckyDate = null, plainDate = null, luckyCount = 0, bad2 = 0;
for (let d = 0; d < 365; d++) { const ds = new Date(Date.UTC(2027, 0, 1 + d)).toISOString().slice(0, 10); const inf = JSON.parse(ev(`JSON.stringify(luckyInfo("${ds}"))`));
  if (inf) { luckyCount++; if (![2, 3, 4, 8].includes(inf.amount)) bad2++; if (!luckyDate) luckyDate = ds; } else if (!plainDate) plainDate = ds; }
if (luckyCount < 60 || luckyCount > 130) fail('lucky days per year should be roughly 1 in 4: ' + luckyCount);
if (bad2) fail('lucky amounts out of range');
w.__NO_LUCKY__ = false;
ev('ensureShop()');
ev(`todayStr = () => "${plainDate}"`); ev('store.coins = 10; store.lucky = null');
if (ev('luckyDayBonus()') !== 0 || ev('store.coins') !== 10) fail('ordinary day should give no bonus');
ev(`todayStr = () => "${luckyDate}"`); ev('store.coins = 10; store.lucky = null; celebrateQueue.length = 0');
doc.querySelectorAll('#celeb').forEach(e => e.remove());
const amt = JSON.parse(ev(`JSON.stringify(luckyInfo("${luckyDate}"))`)).amount;
if (ev('luckyDayBonus()') !== amt || ev('store.coins') !== 10 + amt) fail('lucky day bonus not paid: ' + ev('store.coins'));
if (!doc.getElementById('celeb') || !/found/.test(doc.getElementById('celeb').textContent)) fail('lucky pop-up missing');
if (ev('luckyDayBonus()') !== 0 || ev('store.coins') !== 10 + amt) fail('lucky bonus paid twice in one day');
w.__NO_LUCKY__ = true;

// emoji fallback
ev('EMOJI_ACTIVE = {"🪙":"💰","🛞":"⚙️"}');
if (ev('fixEmoji("🪙 3 🛞")') !== '💰 3 ⚙️') fail('fixEmoji');
ev('renderShop()'); ev('fixEmojiNode(document.body)');
if (/🪙|🛞|🪴/.test(doc.getElementById('shop-root').textContent)) fail('tofu emoji still in shop text');
ev('EMOJI_ACTIVE = {}');
console.log(errors.length ? 'JS ERRORS: ' + errors.join('; ') : 'no JS errors');
console.log(bad.length ? 'PROBLEMS:\n- ' + bad.join('\n- ') : 'SHOP: all checks ok');
process.exit(bad.length || errors.length ? 1 : 0);
