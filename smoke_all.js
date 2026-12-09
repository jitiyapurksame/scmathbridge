// Usage: cd <folder containing index.html> && npm i jsdom && node smoke_all.js
// v2 (four-step job flow). For EVERY mission (incl. the 5 competition missions):
//  - opens it in a simulated browser and plays the whole job:
//      Fix it -> Build it -> [Explain it] -> Try one / Final answer -> Finish job
//  - checks the rail has the right number of steps (4, or 3 without Explain It)
//  - Explain It: wrong answer gives a hint, key terms pass, Cambridge recap appears
//  - Finish: mission is saved in completedMissions, XP awarded once (replay adds none)
//  - every optional Extra Tool opens and returns to the "Job complete" screen
// Also checks that a legacy save (old fields only) still loads.
const { JSDOM } = require('jsdom');
const fs = require('fs');
const html = fs.readFileSync('index.html', 'utf8');
const legacy = JSON.stringify({ xp: 30, completedMissions: ['1-1'], worldStars: {}, badges: [], notebook: [], strategyRaceDone: [], toolUsage: {}, patternProgress: {}, attemptLog: [] });
const dom = new JSDOM(html, {
  runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://localhost/',
  beforeParse(win) { win.localStorage.setItem('sc_bridge_v2', legacy); win.__NO_LUCKY__ = true; }
});
const w = dom.window;
const errors = [];
w.addEventListener('error', e => errors.push(e.message));
const q = s => [...w.document.querySelectorAll(s)];
const btn = re => q('.stage-body button').find(b => re.test(b.textContent) && !b.disabled);
const heading = () => (w.document.querySelector('.stage-heading-big') || {}).textContent || '';
const rail = () => q('.mission-progress .job-step-label').map(e => e.textContent);


// ---- home page + whole garage ----
function homeCheck() {
  w.eval('goAtlas()');
  const cards = q('.bay-card').length, svg = !!w.document.querySelector('.garage-hero svg');
  const cont = q('.big-btn').find(b => /Continue|Next job/.test(b.textContent));
  const all = q('.big-btn').find(b => /Whole Garage/.test(b.textContent));
  const txt = w.document.querySelector('.atlas').textContent;
  const oldWords = /Princess|Clearance|Star Map|Mission Control|Atlas/.test(txt);
  const problems = [];
  if (cards > 2) problems.push('home shows ' + cards + ' bay cards (max 2)');
  if (!svg) problems.push('no hero bus'); if (!cont) problems.push('no Continue button'); if (!all) problems.push('no Whole Garage button');
  if (oldWords) problems.push('old space wording on home');
  if (q('.special-row').length !== 3) problems.push('specials card shows ' + q('.special-row').length + ' rows (need 3)');
  const ids1 = w.eval('JSON.stringify(store.dailySpecials.ids)'); w.eval('goAtlas()');
  if (w.eval('JSON.stringify(store.dailySpecials.ids)') !== ids1) problems.push('specials changed on re-render (re-roll)');
  // seeded pick: deterministic, 3 distinct core jobs, varies by date
  const core = new Set(w.eval('WORLDS.flatMap(x => x.missions.map(m => m.id))'));  // specials may include the exam bays, never competition jobs
  const sets = new Set();
  for (let d = 1; d <= 14; d++) {
    const date = '2026-12-' + String(d).padStart(2, '0');
    const a = w.eval(`pickDailySpecials('${date}')`), b = w.eval(`pickDailySpecials('${date}')`);
    if (JSON.stringify(a) !== JSON.stringify(b)) problems.push('pick not deterministic for ' + date);
    if (a.length !== 3 || new Set(a).size !== 3 || !a.every(id => core.has(id))) problems.push('bad pick for ' + date + ': ' + a);
    sets.add(JSON.stringify(a));
  }
  if (sets.size < 5) problems.push('specials barely vary by date (' + sets.size + ' different sets in 14 days)');
  if (all) { all.click(); const g = q('.bay-card').length; if (g !== w.eval('WORLDS.length') || q('.floor-title').length !== 3) problems.push('garage shows ' + g + ' bays / ' + q('.floor-title').length + ' floors');
    q('.bay-card')[0].click(); if (!/Engine Bay/.test(w.document.body.textContent)) problems.push('bay card did not open Engine Bay');
    const bk = w.document.getElementById('back-to-atlas'); if (!bk || !/Whole Garage/.test(bk.textContent)) problems.push('bay back button should say Whole Garage'); else bk.click();
    if (q('.floor-title').length !== 3) problems.push('back from bay did not return to garage');
    w.document.getElementById('back-to-home').click(); }
  return problems;
}
const homeBad = homeCheck();
console.log('HOME:', homeBad.length ? 'PROBLEMS ' + homeBad.join('; ') : 'ok (hero bus, Continue, <=2 bays, Whole Garage with 3 floors)');

// ---- coins + shop ----
function shopCheck() {
  const p = [], ev = x => w.eval(x), tap = id => q(`.shop-item[data-id="${id}"]`)[0].click();
  const ids = ev('ITEMS.map(i => i.id)');
  if (new Set(ids).size !== ids.length) p.push('duplicate item ids');
  if (ev('store.coins') !== 1) p.push('legacy save (1 job) should migrate to 1 coin, got ' + ev('store.coins'));
  ev("store.coins = 10; store.owned = {}; store.equipped = {garage:{}}; saveStore(); switchTab('shop')");
  if (q('.shop-item').length !== ids.length) p.push('shop shows ' + q('.shop-item').length + ' items, expected ' + ids.length);
  tap('paint-red');
  if (ev('store.coins') !== 7 || ev('store.equipped.paint') !== 'paint-red') p.push('buying paint failed');
  if (!q('#shop-root svg')[0].innerHTML.includes('#e03b3b')) p.push('bus did not turn red');
  tap('paint-red');
  if (ev('store.equipped.paint') !== null || ev('store.coins') !== 7 || !ev('store.owned["paint-red"]')) p.push('taking paint off failed');
  tap('paint-red');
  if (ev('store.equipped.paint') !== 'paint-red' || ev('store.coins') !== 7) p.push('re-equipping an owned item must be free');
  tap('paint-blue');
  if (ev('store.equipped.paint') !== 'paint-blue' || ev('store.coins') !== 4) p.push('one paint per slot failed');
  tap('gar-plant');
  if (ev('store.coins') !== 1) p.push('plant purchase failed');
  tap('gar-cabinet');
  if (ev('store.coins') !== 1 || ev('store.owned["gar-cabinet"]') || !/Need 4 more coins/.test(w.document.getElementById('stamp-toast').textContent)) p.push('unaffordable item should not be bought and should say how many coins are missing');
  ev('store.coins = 10'); tap('gar-cabinet'); tap('gar-plant');
  if (!ev('store.equipped.garage["gar-cabinet"]') || ev('store.equipped.garage["gar-plant"]')) p.push('garage decor should toggle independently');
  const before = ev('store.coins'); tap('paint-gold');
  if (ev('store.equipped.paint') === 'paint-gold' || ev('store.coins') !== before || !/Restore/.test(w.document.getElementById('stamp-toast').textContent)) p.push('locked gold paint should stay locked and explain how to unlock it');
  ev("store.equipped.paint = 'paint-blue'; saveStore(); switchTab('map'); goAtlas()");
  if (!q('.garage-hero svg')[0].innerHTML.includes('#3b8fe0')) p.push('home bus does not show the chosen paint');
  // back to the plain pre-shop state for the job loop
  ev("store.coins = 1; store.owned = {}; store.equipped = {garage:{}}; saveStore(); goAtlas()");
  if (!/🪙 1/.test(q('.gh-co')[0].textContent)) p.push('home does not show the coin count');
  return p;
}
const shopBad = shopCheck();
console.log('SHOP:', shopBad.length ? 'PROBLEMS ' + shopBad.join('; ') : 'ok (buy, take off, re-equip free, one per slot, decor toggles, locked rewards, coin count)');

const specialIds = JSON.parse(w.eval('JSON.stringify(store.dailySpecials.ids)'));
console.log('today specials:', specialIds.join(', '));
let total = 0, ok = 0; const bad = [];
const items = w.eval(`WORLDS.flatMap(x => [
  ...x.missions.map((m,i) => ({wid:x.id, i, comp:false})),
  ...((x.competitionMissions||[]).map((m,i) => ({wid:x.id, i, comp:true})))
])`);
console.log('legacy save loaded, xp =', w.eval('store.xp'), 'completed =', w.eval('store.completedMissions.join(",")'));

for (const { wid, i, comp } of items) {
  const m = `WORLDS.find(x=>x.id==${wid}).${comp ? 'competitionMissions' : 'missions'}[${i}]`;
  total++;
  const mid = w.eval(`${m}.id`);
  const hasEI = w.eval(`!!${m}.explainIt`);
  const hasChallenge = w.eval(`!!${m}.challenge`);
  const pic = w.eval(`${m}.picture || {}`);
  const steps = pic.steps || [];
  const fail = msg => { bad.push(`${mid}: ${msg}`); console.log(mid, 'FAIL', msg); };
  const startXp = w.eval('store.xp');
  const startCoins = w.eval('store.coins');
  const wasDone = w.eval(`store.completedMissions.includes(${m}.id)`);
  w.eval(comp ? `goCompetitionMission(${wid},${i})` : `goMission(${wid},${i})`);

  const expectedRail = 1 + (comp ? 0 : 1) + (hasEI ? 1 : 0) + 1;
  if (rail().length !== expectedRail) { fail(`rail has ${rail().length} steps, expected ${expectedRail}`); continue; }
  if (!/Fix it/.test(heading())) { fail('first step is not Fix it: ' + heading()); continue; }
  // Fix it
  const c = q('.stage-body .choice-btn')[0]; if (c) c.click();
  let b = btn(/Next/); if (!b) { fail('no Next on Fix it'); continue; } b.click();
  // Build it (competition jobs skip it)
  if (!comp && !/Build it/.test(heading())) { fail('second step is not Build it: ' + heading()); continue; }
  if (!comp && pic.type === 'buildSteps') {
    for (const st of steps) {
      const inp = q('.build-step-input').pop(); if (!inp) break;
      inp.value = st.answer; inp.dispatchEvent(new w.Event('input'));
      const chk = q('.stage-body button').find(x => /Check/.test(x.textContent)); if (chk) chk.click();
    }
  }
  if (!comp) { b = btn(/Next|ready|Complete/); if (!b) { fail('no Next on Build it'); continue; } b.click(); }
  // Explain it
  if (hasEI) {
    if (!/Explain it/.test(heading())) { fail('third step is not Explain it: ' + heading()); continue; }
    const ta = q('.explain-textarea')[0];
    const check = () => q('.stage-body button').find(x => /Check my explanation/.test(x.textContent));
    ta.value = 'no idea'; check().click();
    const hinted = /💡/.test(w.document.querySelector('.challenge-feedback').textContent);
    const terms = w.eval(`${m}.explainIt.markPoints.map(mp => mp.terms[0])`);
    ta.value = 'First I ' + terms.join(' and ') + ' then more.'; check().click();
    const passes = /Nice/.test(w.document.querySelector('.challenge-feedback').textContent);
    const recap = !!w.document.querySelector('.job-recap');
    if (!(hinted && passes && recap)) { fail(`explain hint=${hinted} passes=${passes} recap=${recap}`); continue; }
    b = btn(/Next/); if (!b) { fail('no Next after Explain It'); continue; } b.click();
  }
  // Try one / Final answer
  if (hasChallenge) {
    if (!/Try one/.test(heading())) { fail('last step is not Try one: ' + heading()); continue; }
    const ans = w.eval(`${m}.challenge.answer`);
    const inp = q('.challenge-input')[0];
    inp.value = 'zzz'; btn(/^Check$/).click();
    if (btn(/Finish/)) { fail('Finish shown after a wrong answer'); continue; }
    inp.value = ans; btn(/^Check$/).click();
    if (!hasEI && !w.document.querySelector('.job-recap')) { fail('no Cambridge recap on Try one'); continue; }
  } else {
    if (!/Final answer/.test(heading())) { fail('last step is not Final answer: ' + heading()); continue; }
  }
  b = btn(/Finish/); if (!b) { fail('no Finish button'); continue; } b.click();
  // Complete
  if (!/Job complete/.test(heading())) { fail('no completion screen'); continue; }
  const done = w.eval(`store.completedMissions.includes(${m}.id)`);
  const gained = w.eval('store.xp') - startXp;
  if (!done) { fail('not saved in completedMissions'); continue; }
  const coinGain = w.eval('store.coins') - startCoins;
  const restoredNow = !wasDone && !comp && w.eval(`WORLDS.find(x=>x.id==${wid}).missions.every(m=>store.completedMissions.includes(m.id))`);
  const expectCoins = wasDone ? 0 : 1 + (restoredNow ? 5 : 0);
  if (coinGain !== expectCoins) { fail(`coins +${coinGain}, expected +${expectCoins}`); continue; }
  if (!wasDone && !/🪙/.test(w.document.querySelector('.stage-body').textContent)) { fail('completion screen does not mention coins'); continue; }
  if (wasDone && gained !== 0) { fail('replay gave XP'); continue; }
  if (!wasDone && gained <= 0) { fail('no XP for first completion'); continue; }
  const wasSpecial = specialIds.includes(mid);
  if (wasSpecial && !w.document.querySelector('.special-note')) { fail('special job finished but no special note'); continue; }
  // extras
  const extras = q('.job-extra-btn');
  if (!extras.length) { fail('no extra tools'); continue; }
  let extrasOk = true;
  for (let k = 0; k < extras.length; k++) {
    q('.job-extra-btn')[k].click();
    const back = q('.stage-box .back-btn')[0];
    if (!back) { fail('extra ' + k + ' has no back button'); extrasOk = false; break; }
    back.click();
    if (!/Job complete/.test(heading())) { fail('extra ' + k + ' did not return'); extrasOk = false; break; }
  }
  if (!extrasOk) continue;
  console.log(`${mid}: rail=[${rail().join(' > ')}] xp+${gained} extras=${extras.length} OK`);
  ok++;
}

let rewardsBad = [];
// all bays restored -> free rewards unlock, total coins add up
{
  const p = [], ev = x => w.eval(x), tap = id => q(`.shop-item[data-id="${id}"]`)[0].click();
  const coins = ev('store.coins');
  const expectCoins = 1 + (total - 1) + 5 * ev('WORLDS.length');
  if (coins !== expectCoins) p.push('final coins ' + coins + ', expected ' + expectCoins + ' (1 start + ' + (total - 1) + ' new jobs + 5 per bay)');
  ev("switchTab('shop')");
  tap('paint-gold'); tap('gar-neon');
  if (ev('store.equipped.paint') !== 'paint-gold' || !ev('store.equipped.garage["gar-neon"]') || ev('store.coins') !== coins) p.push('free rewards did not unlock for free');
  const svg = q('#shop-root svg')[0].innerHTML;
  if (!svg.includes('#d4af37') || !svg.includes('GARAGE')) p.push('gold paint / neon sign not drawn');
  ev("switchTab('map')");
  rewardsBad = p;
}
console.log('REWARDS:', rewardsBad.length ? 'PROBLEMS ' + rewardsBad.join('; ') : 'ok (coins add up, gold paint + neon sign unlocked free)');
// specials: all three finished during the run -> exactly one bonus wrench, never twice
const dsNow = JSON.parse(w.eval('JSON.stringify(store.dailySpecials)'));
const bonus1 = w.eval('store.bonusWrenches');
const again = w.eval(`JSON.stringify(recordSpecialDone('${specialIds[0]}'))`);
const bonus2 = w.eval('store.bonusWrenches');
const specialsOk = dsNow.done.length === 3 && bonus1 === 1 && bonus2 === 1 && JSON.parse(again).bonusNow === false;
console.log('SPECIALS:', specialsOk ? 'ok (3/3 done, 1 bonus wrench, replay adds none)' : `PROBLEM done=${dsNow.done.length} bonus=${bonus1}/${bonus2}`);
// a new day brings a fresh set
w.eval("todayStr = () => '2099-01-01'");
w.eval('goAtlas()');
const fresh = JSON.parse(w.eval('JSON.stringify(store.dailySpecials)'));
const newDayOk = fresh.date === '2099-01-01' && fresh.ids.length === 3 && fresh.done.length === 0 && w.eval('store.bonusWrenches') === 1;
console.log('NEW DAY:', newDayOk ? 'ok (fresh 3 specials, wrench kept)' : 'PROBLEM ' + JSON.stringify(fresh));
// all jobs done -> bus drives out
w.eval('WORLDS.forEach(x=>x.missions.forEach(m=>{ if(!store.completedMissions.includes(m.id)) store.completedMissions.push(m.id); }))');
w.eval('goAtlas()');
const finished = /on the road/.test(w.document.querySelector('.garage-hero-foot').textContent) && !q('.big-btn').some(b => /Continue|Next job/.test(b.textContent));
console.log('ALL-DONE HOME:', finished ? 'ok' : 'PROBLEM');
// legacy data intact
const keep = w.eval('store.completedMissions.includes("1-1")');
console.log(`\nSUMMARY: ${ok}/${total} jobs OK` + (bad.length ? ' | PROBLEMS: ' + bad.join(' ; ') : ''));
if (errors.length) console.log('JS ERRORS:', errors.slice(0, 5));
if (!keep) console.log('LEGACY SAVE LOST');
process.exit(ok === total && !errors.length && keep && !homeBad.length && finished && specialsOk && newDayOk && !shopBad.length && !rewardsBad.length ? 0 : 1);
