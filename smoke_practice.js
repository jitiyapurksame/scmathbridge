// Usage: node smoke_practice.js (next to index.html, needs jsdom). Tests the Practice Bay + Quick Drill.
const { JSDOM } = require('jsdom'); const fs = require('fs');
const html = fs.readFileSync('index.html', 'utf8');
const legacy = JSON.stringify({ xp: 30, completedMissions: ['1-1'], worldStars: {}, badges: [], notebook: [], strategyRaceDone: [], toolUsage: {}, patternProgress: {}, attemptLog: [] });
const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://localhost/', beforeParse(win) { win.localStorage.setItem('sc_bridge_v2', legacy); win.scrollTo = () => {}; win.__NO_LUCKY__ = true; } });
const w = dom.window, q = s => [...w.document.querySelectorAll(s)], bad = [], errors = [];
w.addEventListener('error', e => errors.push(e.message));
const ev = s => w.eval(s);
const fail = m => bad.push(m);

// 1. bank sanity + answer checking
const bank = ev('PRACTICE_BANK');
const ids = new Set(bank.map(i => i.id)); if (ids.size !== bank.length) fail('duplicate item ids');
bank.forEach(it => {
  if (!it.q || !it.why) fail(it.id + ': missing q/why');
  if (it.t === 'mc') {
    if (it.ch.length !== 4 || new Set(it.ch).size !== 4 || !it.ch.includes(it.ok)) fail(it.id + ': bad choices');
    if (!ev(`practiceIsRight(PRACTICE_BANK.find(i=>i.id==='${it.id}'), ${JSON.stringify(it.ok)})`)) fail(it.id + ': right choice rejected');
    if (ev(`practiceIsRight(PRACTICE_BANK.find(i=>i.id==='${it.id}'), ${JSON.stringify(it.ch[1])})`)) fail(it.id + ': wrong choice accepted');
  } else {
    const get = v => ev(`practiceIsRight(PRACTICE_BANK.find(i=>i.id==='${it.id}'), ${JSON.stringify(String(v))})`);
    if (!get(it.ok)) fail(it.id + ': right answer rejected');
    if (!get(String(it.ok).replace('-', '−'))) fail(it.id + ': unicode minus rejected');
    if (get(it.ok + 1) || get(it.ok * 3 + 11)) fail(it.id + ': wrong answer accepted');
    if (get('') || get('abc')) fail(it.id + ': junk accepted');
  }
});
const cnt = {}; bank.forEach(i => { const k = i.a + i.l; cnt[k] = (cnt[k] || 0) + 1; });
['f1','f2','f3','f4','u1','u2','u3','c1','c2','c3'].forEach(k => { if (!(cnt[k] >= 8)) fail('too few items in ' + k); });

// 2. legacy save + home card
const st = ev('JSON.stringify(Object.keys(store.practice))'); if (!/stats/.test(st)) fail('legacy save has no practice field');
ev('goAtlas()');
if (q('.special-row:not(.drill-row)').length !== 3) fail('specials rows should still be 3, got ' + q('.special-row:not(.drill-row)').length);
if (q('.drill-row').length !== 1) fail('drill row missing on home');
if (/My Toolbox/.test(w.document.querySelector('.bottom-nav').textContent)) fail('nav still says My Toolbox');
if (!/Practice Bay/.test(w.document.querySelector('.bottom-nav').textContent)) fail('nav missing Practice Bay');

// 3. drill: one per area, deterministic, varies by date
const d1 = ev('ensureDrill()'); const areas = d1.ids.map(id => id[0]).join('');
if (areas !== 'fuc') fail('drill should be f,u,c got ' + areas);
const seen = new Set();
for (let d = 1; d <= 14; d++) { const date = '2026-12-' + String(d).padStart(2, '0'); const a = ev(`JSON.stringify(pickDrill('${date}'))`), b = ev(`JSON.stringify(pickDrill('${date}'))`); if (a !== b) fail('drill not deterministic ' + date); seen.add(a); }
if (seen.size < 5) fail('drill barely varies by date (' + seen.size + ')');

// 4. play the drill through the UI
const coins0 = ev('(ensureShop(), store.coins)');
q('.drill-row')[0].click();
if (!w.document.getElementById('panel-mybridge').classList.contains('active')) fail('drill did not open Practice tab');
function answerCurrent(correct) {
  const text = (q('.pq-q')[0] || {}).textContent || '';
  const item = ev('PRACTICE_BANK').find(i => i.q === text);
  if (!item) { fail('cannot find item for question: ' + text); return null; }
  if (item.t === 'mc') {
    const chips = q('#pq-answer .choice-chip');
    const pick = chips.find(c => (c.textContent === item.ok) === correct);
    pick.click();
  } else {
    w.document.getElementById('pq-input').value = String(correct ? item.ok : item.ok + 7);
    w.document.getElementById('pq-check').click();
  }
  const fb = q('.pq-fb')[0]; if (!fb) fail(item.id + ': no feedback'); else if (fb.classList.contains(correct ? 'good' : 'bad') === false) fail(item.id + ': wrong feedback colour');
  return item;
}
const played = [];
for (let k = 0; k < 3; k++) {
  played.push(answerCurrent(k !== 1)); // second one wrong on purpose
  const nxt = q('#pq-feedback .stage-btn')[0]; if (!nxt) { fail('no Next button'); break; } nxt.click();
}
if (!/Quick Drill done/.test(w.document.getElementById('practice-root').textContent)) fail('no drill-done screen');
const coins1 = ev('store.coins'); if (coins1 !== coins0 + 1) fail('drill coin: ' + coins0 + ' -> ' + coins1);
const dd = ev('store.practice.drill'); if (!dd.paid || dd.done.length !== 3) fail('drill state not saved');
const stats = ev('store.practice.stats'); if (Object.keys(stats).length !== 3) fail('stats should hold 3 items');
if (stats[played[1].id].w !== 1) fail('wrong answer not recorded');
// replay drill: no second coin
q('.pq-end .stage-btn')[0].click(); // back to garage
if (!q('.drill-row.done').length) fail('home drill row not ticked');
if (q('.drill-row small')[0].textContent.indexOf('+1 coin earned') < 0) fail('home drill row text');
ev('startPractice({kind:"drill"})'); if (ev('store.coins') !== coins1) fail('coin paid twice');

// 5. area + mixed sessions: 5 questions each, easy first
['f', 'u', 'c'].forEach(a => {
  ev('switchTab("mybridge")');
  if (q('.practice-tile').length !== 3) fail('expected 3 tiles');
  q('.practice-tile')[['f','u','c'].indexOf(a)].click();
  let first = null;
  for (let k = 0; k < 5; k++) { const it = answerCurrent(true); if (k === 0) first = it; if (!it) break; q('#pq-feedback .stage-btn')[0].click(); }
  if (first && first.l !== 1) fail(a + ': first question should be level 1, got ' + first.l);
  if (!/5 of 5/.test(w.document.getElementById('practice-root').textContent)) fail(a + ': end screen');
});
ev('switchTab("mybridge")'); q('#practice-root .big-btn')[0].click();
const mixAreas = [];
for (let k = 0; k < 5; k++) { const it = answerCurrent(true); mixAreas.push(it.a); q('#pq-feedback .stage-btn')[0].click(); }
if (mixAreas.join('') !== 'fucfu') fail('mixed order ' + mixAreas.join(''));
// calc items show the right mode badge
ev('startPractice({kind:"area",area:"c"})'); if (!q('.pq-mode').length) fail('calc item has no mode badge');
// own question tool still inside the tab
ev('switchTab("mybridge")'); if (!w.document.querySelector('#own-q #input-question') || !w.document.querySelector('#own-q #notebook-list')) fail('homework helper missing');
// wrong answers return sooner: wrong item preferred over fresh item of the same level
ev('store.practice.stats={}'); ev('store.practice.stats["f1-1"]={r:0,w:2}');
let hit = 0; for (let k = 0; k < 20; k++) if (ev('pickPracticeItem("f", new Set()).id') === 'f1-1') hit++; if (hit < 18) fail('missed item not resurfacing (' + hit + '/20)');

// 6. Year 10 gate
ev('store.practice.stats={}; store.practice.drill=null');
const y10ids = bank.filter(i => i.y === 'Y10 Maths').map(i => i.id);
if (y10ids.length < 20) fail('expected Y10 items');
if (ev('y10Unlocked()')) fail('Y10 should be locked on a fresh save');
let leaked = 0;
for (let k = 0; k < 150; k++) ['f','u','c'].forEach(a => { if (y10ids.includes(ev(`pickPracticeItem("${a}", new Set()).id`))) leaked++; });
if (leaked) fail('Y10 item served while locked: ' + leaked);
for (let d = 1; d <= 30; d++) { const ids = JSON.parse(ev(`JSON.stringify(pickDrill('2027-01-${String(d).padStart(2,"0")}'))`)); if (ids.some(i => y10ids.includes(i))) fail('Y10 item in drill while locked'); }
ev('renderPractice()'); if (!/Year 10 maths unlocks/.test(w.document.getElementById('practice-root').textContent)) fail('lock note missing');
const tileCt = q('.practice-tile .pt-ct').map(e => parseInt(e.textContent.split('/')[1])).reduce((a, b) => a + b, 0);
if (tileCt !== bank.length - y10ids.length) fail('tile totals should hide Y10: ' + tileCt);
// clear 79% of Y9 -> still locked; 80% -> unlocked
const y9ids = bank.filter(i => i.y === 'Y9 Maths').map(i => i.id), need = Math.ceil(y9ids.length * 0.8);
ev(`store.practice.stats={}; ${JSON.stringify(y9ids.slice(0, need - 1))}.forEach(id => store.practice.stats[id] = {r:2,w:0})`);
if (ev('y10Unlocked()')) fail('unlocked too early');
ev(`store.practice.stats[${JSON.stringify(y9ids[need - 1])}] = {r:2,w:0}`);
if (!ev('y10Unlocked()')) fail('should unlock at 80% of Y9');
ev('store.practice.stats = Object.assign({}, ' + JSON.stringify(Object.fromEntries(bank.filter(i => i.y !== 'Y10 Maths').map(i => [i.id, {r:2,w:0}]))) + ')');
let seenY10 = false; for (let k = 0; k < 20; k++) ['f','c'].forEach(a => { if (y10ids.includes(ev(`pickPracticeItem("${a}", new Set()).id`))) seenY10 = true; });
if (!seenY10) fail('Y10 never served after unlock');
ev('renderPractice()'); if (!/Year 10 maths is unlocked/.test(w.document.getElementById('practice-root').textContent)) fail('unlock banner missing');
console.log('BANK: ' + bank.length + ' items', JSON.stringify(cnt));
console.log(errors.length ? 'JS ERRORS: ' + errors.join('; ') : 'no JS errors');
console.log(bad.length ? 'PROBLEMS:\n- ' + bad.join('\n- ') : 'PRACTICE: all checks ok');
process.exit(bad.length || errors.length ? 1 : 0);
