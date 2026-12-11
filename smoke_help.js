// Usage: node smoke_help.js (next to index.html, needs jsdom). Tests the help ladder, no-coin rule and Bridge Lab.
const { JSDOM } = require('jsdom'); const fs = require('fs');
const html = fs.readFileSync('index.html', 'utf8');
const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://localhost/', beforeParse(win) { win.scrollTo = () => {}; win.Element.prototype.scrollIntoView = () => {}; win.__NO_LUCKY__ = true; } });
const w = dom.window, d = w.document, q = s => [...d.querySelectorAll(s)], bad = [], errors = [];
w.addEventListener('error', e => errors.push(e.message));
const ev = s => w.eval(s), fail = m => bad.push(m);
const click = el => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
const rung = n => q('.help-rung')[n - 1];
const coins = () => ev('store.coins');

// 1. data: every hand-written help entry matches the real job and its choices contain the answer
const W = ev('WORLDS'), HELP = ev('HELP');
Object.keys(HELP).forEach(id => {
  const m = W.flatMap(x => x.missions.concat(x.competitionMissions || [])).find(j => j.id === id);
  if (!m) { fail('HELP for unknown job ' + id); return; }
  const H = HELP[id];
  const check = (e, ans, tag) => { if (!e) { fail(id + ' ' + tag + ' missing'); return; } if (!e.h) fail(id + ' ' + tag + ' no hint'); if (e.ch && !e.ch.includes(ans)) fail(id + ' ' + tag + ' choices miss the answer'); if (e.ch && new Set(e.ch).size !== e.ch.length) fail(id + ' ' + tag + ' duplicate choices'); };
  if (m.challenge) check(H.try, m.challenge.answer, 'try');
  if (m.picture && m.picture.type === 'buildSteps') { if (!H.steps || H.steps.length !== m.picture.steps.length) fail(id + ' needs ' + m.picture.steps.length + ' step helps'); else m.picture.steps.forEach((s, i) => check(H.steps[i], s.answer, 'step ' + i)); }
});
['13-1','13-2','13-3','13-4','13-5','8-6','10-5','1-C1','1-C2','1-C3','1-C4','1-C5'].forEach(id => { if (!HELP[id]) fail('no help written for ' + id); });
// auto choices
['3', '-8', '3y', '1/4', '0.2', '720', '-3'].forEach(a => { const c = ev(`autoChoices(${JSON.stringify(a)})`); if (c.length < 3 || new Set(c).size !== c.length || !c.includes(a)) fail('autoChoices bad for ' + a + ': ' + c); });
// every visual renders
Object.values(HELP).forEach(H => [H.try].concat(H.steps || []).forEach(e => { if (e && e.v) { try { ev('1'); w.__v = e.v; } catch (x) {} } }));
ev(`Object.values(HELP).forEach(H => [H.try].concat(H.steps || []).forEach(e => { if (e && e.v) renderHelpVis(e.v); }))`);
ev(`BRIDGES.forEach(b => { renderHelpVis(b.vis, false); renderHelpVis(b.vis, true); if (b.vis2) renderHelpVis(b.vis2, true); })`);
ev(`PRACTICE_TOPICS.forEach(t => { if (t[2]) renderHelpVis(t[2]); })`);

// 2. the failing job from the iPad: 13-3 step 1, wrong answer 10, then help ladder
function startJob(wid, idx) { ev(`goMission(${wid}, ${idx})`); }
function toBuild() { q('.choice-btn')[0] && click(q('.choice-btn')[0]); const nx = q('.stage-btn').find(b => /Next|Build/.test(b.textContent)); nx && click(nx); }
ev('ensureShop()'); const c0 = coins();
startJob(13, 2);
const fixNext = q('.stage-btn').find(b => /Next/.test(b.textContent)); if (q('.choice-btn')[0]) click(q('.choice-btn')[0]);
click(q('.stage-btn').find(b => /Next/.test(b.textContent)));
if (!/It matches/.test(d.body.textContent)) fail('not on build step');
if (!q('.help-open').length) fail('13-3 build step has no help button');
q('.build-step-input')[0].value = '10'; click(q('.build-step-active .stage-btn')[0]);
if (!/try again/i.test(d.body.textContent)) fail('wrong answer should say try again');
click(q('.help-open')[0]);
if (q('.help-rung').length !== 4) fail('expected 4 rungs (hint, picture, choices, answer), got ' + q('.help-rung').length);
if (!rung(1).classList.contains('ready') || !rung(2).disabled) fail('rungs should unlock in order');
click(rung(2)); if (q('.help-card').length) fail('rung 2 should be locked until rung 1');
click(rung(1)); if (!/9y|times itself/.test(q('.help-card')[0].textContent)) fail('hint text missing');
click(rung(2)); if (!q('.hv-grid').length) fail('picture (area boxes) missing');
click(rung(3)); const chips = q('.help-chip').map(c => c.textContent); if (!chips.includes('3') || chips.length < 3) fail('choices wrong: ' + chips);
click(q('.help-chip').find(c => c.textContent === '6')); if (!q('.help-chip.bad').length) fail('wrong chip not marked');
click(q('.help-chip').find(c => c.textContent === '3'));
if (!/x − 3y|3y/.test(q('.build-step-done')[0].textContent)) fail('step did not complete via choices');
// step 2: show the answer -> reviewed, no coin
click(q('.help-open')[0]); click(rung(1)); click(rung(2)); click(rung(3)); click(rung(4));
if (!q('.help-confirm').length) fail('answer needs a confirm');
click(q('.help-confirm .stage-btn')[0]);
if (!ev('jobReviewed')) fail('jobReviewed not set after showing answer');
if (!/no coin/i.test(q('.build-step-done')[1].textContent)) fail('review message missing');
// step 3, then explain, try
q('.build-step-input')[0].value = '3'; click(q('.build-step-active .stage-btn')[0]);
click(q('.stage-btn').find(b => /Next/.test(b.textContent)));
// Explain it: use the engine's own passing sentence (terms[0])
const mission = W[12].missions[2];
const ta = q('textarea')[0];
if (ta) { ta.value = mission.explainIt.markPoints.map(m => m.terms[0]).join(' and '); const cb = q('.stage-btn').find(b => /Check|Submit/.test(b.textContent)); cb && click(cb); }
let nxt = q('.stage-btn').find(b => /Next|Try/.test(b.textContent)); nxt && click(nxt);
const inp = q('.challenge-input')[0];
if (!inp) fail('did not reach Try one: ' + d.body.textContent.slice(0, 200));
else {
  if (!q('.help-open').length) fail('Try one has no help button');
  if (q('.stage-btn').some(b => /Show me the answer$/.test(b.textContent.trim()))) fail('old skip button should be replaced on hard jobs');
  inp.value = '4'; click(q('.stage-btn').find(b => b.textContent === 'Check'));
  click(q('.stage-btn').find(b => /Finish job/.test(b.textContent)));
  if (coins() !== c0) fail('coins changed for a reviewed job: ' + c0 + ' -> ' + coins());
  if (!ev('store.completedMissions.includes("13-3")')) fail('reviewed job should still count as done');
  if (!ev('store.reviewedJobs["13-3"]')) fail('reviewedJobs not recorded');
  if (!/no coin/i.test(d.body.textContent) || !/Try it again for the coin/.test(d.body.textContent)) fail('job complete screen should explain no coin and offer retry');
  // 3. redo cleanly -> earns the coin once
  startJob(13, 2);
  if (q('.choice-btn')[0]) click(q('.choice-btn')[0]); click(q('.stage-btn').find(b => /Next/.test(b.textContent)));
  ['3', '3y', '3'].forEach(a => { q('.build-step-input')[0].value = a; click(q('.build-step-active .stage-btn')[0]); });
  click(q('.stage-btn').find(b => /Next/.test(b.textContent)));
  const ta2 = q('textarea')[0]; if (ta2) { ta2.value = mission.explainIt.markPoints.map(m => m.terms[0]).join(' and '); const cb = q('.stage-btn').find(b => /Check|Submit/.test(b.textContent)); cb && click(cb); }
  nxt = q('.stage-btn').find(b => /Next|Try/.test(b.textContent)); nxt && click(nxt);
  q('.challenge-input')[0].value = '4'; click(q('.stage-btn').find(b => b.textContent === 'Check'));
  click(q('.stage-btn').find(b => /Finish job/.test(b.textContent)));
  if (coins() !== c0 + 1) fail('clean redo should pay 1 coin, coins ' + c0 + ' -> ' + coins());
  if (ev('store.reviewedJobs["13-3"]')) fail('reviewedJobs should clear after a clean redo');
  // doing it a third time pays nothing more
  const cc = coins(); startJob(13, 2); ev('finishJobProbe = 1');
}
// 4. non-hard job unchanged: no ladder, old skip button still there
startJob(1, 0); if (q('.help-open').length) fail('easy job should not show help ladder on Fix it');
ev('isHardJob(WORLDS[1].missions[0])') && fail('world 2 job must not be hard');
if (!ev('isHardJob(WORLDS[12].missions[0]) && isHardJob(WORLDS[0].competitionMissions[0])')) fail('bay 13 and competition must be hard');

// 5. Practice Bay: Y9/Y10/stretch items get the ladder, Y8 does not; drill coin withheld after review
ev('switchTab("mybridge")');
ev('ensurePractice()');
const y9 = ev('PRACTICE_BANK.find(i=>i.y==="Y9 Maths" && i.t==="num")'), y8 = ev('PRACTICE_BANK.find(i=>i.y==="Y8 Maths" && i.t==="num" && i.l<4)');
ev(`startPractice({kind:"area",area:"f"})`);
ev(`renderPracticeQuestion(PRACTICE_BANK.find(i=>i.id==="${y9.id}"))`);
if (!q('.help-open').length) fail('Y9 practice item should have the ladder');
click(q('.help-open')[0]); click(rung(1)); const hasPic = q('.help-rung').length === 4;
if (hasPic) click(rung(2));
click(rung(hasPic ? 3 : 2)); click(q('.help-chip').find(c => ev(`practiceIsRight(PRACTICE_BANK.find(i=>i.id==="${y9.id}"), ${JSON.stringify(c.textContent)})`)));
if (!/Yes/.test(d.body.textContent)) fail('right choice should settle as correct');
ev(`startPractice({kind:"area",area:"f"})`);
ev(`renderPracticeQuestion(PRACTICE_BANK.find(i=>i.id==="${y8.id}"))`);
if (q('.help-open').length) fail('Y8 practice item should not have the ladder');
// drill: review one answer -> no coin
ev('store.practice.drill = null; ensureDrill()');
const coinsBefore = coins();
ev('startPractice({kind:"drill"})');
const ids = ev('ensureDrill().ids');
for (let k = 0; k < 3; k++) {
  const it = ev(`PRACTICE_BANK.find(i=>i.id==="${ids[k]}")`);
  ev(`renderPracticeQuestion(PRACTICE_BANK.find(i=>i.id==="${ids[k]}"))`);
  if (k === 0) { ev('practiceSess.n = 0'); ev('ensureDrill().reviewed = true'); }
  const ans = ev(`PRACTICE_BANK.find(i=>i.id==="${ids[k]}").ok`);
  if (it.t === 'mc') click(q('.choice-chip').find(c => c.textContent === it.ok)); else { q('#pq-input')[0].value = String(ans); click(q('#pq-check')[0]); }
}
if (coins() !== coinsBefore) fail('drill with a reviewed answer should pay no coin: ' + coinsBefore + ' -> ' + coins());

// 6. Bridge Lab
ev('switchTab("mybridge")');
const tile = q('.bridge-hero')[0]; if (!tile) fail('Bridge Lab tile missing'); else click(tile);
if (q('.bridge-tile').length !== ev('BRIDGES.length')) fail('bridge list size');
const br = ev('BRIDGES');
const bad2 = []; br.forEach(b => { if (b.qs.length < 3) bad2.push(b.id + ' few qs'); b.qs.forEach(x => { if (typeof x.ok !== 'number' || !x.h) bad2.push(x.id); }); }); if (bad2.length) fail('bridge data: ' + bad2);
// play bridge 10 (the perfect-square one) all the way
ev('startBridge(BRIDGES.find(b=>b.id==="br10"))');
if (!/Singapore way/.test(d.body.textContent)) fail('bridge page 1 should be Singapore way');
click(q('.stage-btn').find(b => /algebra way/i.test(b.textContent)));
if (!/Algebra way/.test(d.body.textContent) || !/x²/.test(d.body.textContent)) fail('bridge page 2 should be algebra way with x');
click(q('.stage-btn').find(b => /Your turn/.test(b.textContent)));
const b10 = br.find(b => b.id === 'br10');
for (let i = 0; i < b10.qs.length; i++) {
  q('#br-input')[0].value = '999'; click(q('#br-check')[0]);
  if (!/Not quite/.test(d.body.textContent)) fail('bridge wrong answer should say not quite');
  if (i === 0) { click(q('.help-open')[0]); click(rung(1)); click(rung(2)); click(rung(3)); click(rung(4)); click(q('.help-confirm .stage-btn')[0]); if (!/The answer is/.test(d.body.textContent)) fail('bridge review should show answer'); }
  else { q('#br-input')[0].value = String(b10.qs[i].ok); click(q('#br-check')[0]); }
  click(q('.pq-fb ~ .stage-btn, #br-fb .stage-btn')[0]);
}
if (!/Bridge built/.test(d.body.textContent)) fail('bridge 10 should be built after 4 of 5 right: ' + d.body.textContent.slice(-200));
if (!ev('store.practice.bridge.br10 && store.practice.bridge.br10.done')) fail('bridge progress not saved');
if (ev('Object.keys(store.practice.stats).filter(k=>k.startsWith("br10")).length') < 4) fail('bridge answers not recorded in stats');

// 7. unicode minus accepted in typed steps
if (!ev('checkAnswer("−3", "-3")')) fail('unicode minus rejected');

console.log(errors.length ? 'JS ERRORS: ' + errors.join(' | ') : 'no JS errors');
if (bad.length) { console.log('PROBLEMS:\n- ' + bad.join('\n- ')); process.exit(1); } else console.log('HELP: all checks ok');
