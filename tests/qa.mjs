// Pandal Rush automated QA / soak test — no dependencies (Node 18+).
// Usage:
//   CHROME=/path/to/chrome node tests/qa.mjs
// Serves the game itself, drives headless Chrome over CDP, exercises
// title → all 5 stages → win/game-over, pause/mute/restart, dance
// cooldown, crowd-wave cap, fever, badges, audio-offset slider,
// accessibility toggles, touch double-tap vs drag, mobile layouts,
// FPS, and fails on any console error.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';

const PORT = 8766, CDP = 9334;
const chromeCandidates = [process.env.CHROME,
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  process.env.HOME + '/.cache/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell'];
const CHROME = chromeCandidates.find(p => p && existsSync(p));
if (!CHROME) { console.error('Set CHROME=/path/to/chrome'); process.exit(2); }
const sleep = ms => new Promise(r => setTimeout(r, ms));
// headless frame pacing can dilate game time (dt clamp) — poll, don't assume
async function waitDanceReady(s){ for(let i=0;i<40;i++){
  if(await s.ev(`__pandalRush.danceCD===0`))return true; await sleep(250);} return false; }
let pass = 0, fail = 0;
const check = (name, ok, extra = '') => {
  console.log((ok ? '✓ ' : '✗ ') + name + (extra ? ' — ' + extra : ''));
  ok ? pass++ : fail++;
};

const server = spawn('python3', ['-m', 'http.server', String(PORT)], { stdio: 'ignore' });
await sleep(700);
async function launch(url, width = 1280, height = 800) {
  const proc = spawn(CHROME, ['--headless', '--no-sandbox', '--disable-gpu',
    `--remote-debugging-port=${CDP}`, `--window-size=${width},${height}`, 'about:blank'],
    { stdio: 'ignore' });
  let targets;
  for (let i = 0; i < 50; i++) {
    try { targets = await (await fetch(`http://127.0.0.1:${CDP}/json`)).json(); break; }
    catch { await sleep(200); }
  }
  const ws = new WebSocket(targets[0].webSocketDebuggerUrl);
  await new Promise(r => ws.addEventListener('open', r, { once: true }));
  let id = 0; const pending = new Map(); const events = [];
  ws.addEventListener('message', e => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    else if (m.method) events.push(m);
  });
  const send = (method, params = {}) => new Promise(res => {
    const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params }));
  });
  await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `
    window.__toSpeakers=false;
    const __origConnect=AudioNode.prototype.connect;
    AudioNode.prototype.connect=function(dest,...rest){
      if(dest instanceof AudioDestinationNode)window.__toSpeakers=true;
      return __origConnect.call(this,dest,...rest); };` });
  await send('Emulation.setDeviceMetricsOverride',
    { width, height, deviceScaleFactor: 2, mobile: width < 600 });
  await send('Page.navigate', { url }); await sleep(900);
  const ev = async expr => {
    const r = await send('Runtime.evaluate',
      { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.result?.exceptionDetails)
      throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 400));
    return r.result?.result?.value;
  };
  const errors = () => events.filter(e =>
    e.method === 'Runtime.exceptionThrown' ||
    (e.method === 'Log.entryAdded' && e.params.entry.level === 'error') ||
    (e.method === 'Runtime.consoleAPICalled' && e.params.type === 'error'));
  return { ev, errors, close: () => { try { ws.close(); } catch {} proc.kill(); } };
}

const base = `http://localhost:${PORT}/index.html`;
let s = await launch(base + '?demo=1');
await sleep(1500);
check('demo autopilot reaches playing', await s.ev(`__pandalRush.state`) === 'playing');
await s.ev(`window.__pandalRushAutopilot=false`);
check('HUD visible while playing',
  await s.ev(`getComputedStyle(document.querySelector('#hud')).visibility`) === 'visible');
// pause / resume / mute
await s.ev(`dispatchEvent(new KeyboardEvent('keydown',{code:'KeyP'}))`);
check('P pauses + label flips', await s.ev(
  `__pandalRush.state==='paused' && document.querySelector('#pauseBtn').textContent.includes('Resume')`));
await s.ev(`dispatchEvent(new KeyboardEvent('keydown',{code:'KeyP'}))`);
check('P resumes', await s.ev(`__pandalRush.state`) === 'playing');
await s.ev(`dispatchEvent(new KeyboardEvent('keydown',{code:'KeyM'}))`);
check('M mutes + aria-pressed', await s.ev(
  `document.querySelector('#muteBtn').getAttribute('aria-pressed')==='true'`));
// dance cooldown (wait out any autopilot dance first)
await waitDanceReady(s);
await s.ev(`__pandalRush.dance()`);
check('dance starts cooldown', await s.ev(`__pandalRush.danceCD>2.5 && document.querySelector('#danceBtn').disabled`));
check('dance cooldown ends ~3s', await waitDanceReady(s));
// every stage + wave cap
for (let i = 0; i < 5; i++) {
  await s.ev(`__pandalRush.gotoStage(${i})`); await sleep(250);
  check('stage ' + (i + 1) + ' plays', await s.ev(`__pandalRush.state`) === 'playing',
    await s.ev(`__pandalRush.stage`));
}
await s.ev(`for(let i=0;i<10;i++)__pandalRush.waveNow()`);
check('crowd hard cap ≤22 after 10 waves', await s.ev(`__pandalRush.crowds<=22`),
  'crowds=' + await s.ev(`__pandalRush.crowds`));
check('audio actually connected to speakers (__toSpeakers instrumented)', await s.ev(
  `window.__toSpeakers===true`),
  JSON.stringify(await s.ev(`__pandalRush.audioGraph`)));
await s.ev(`__pandalRush.gotoStage(2);__pandalRush.waveNow()`); await sleep(1200);
check('wave members survive spawn (direction-aware cull)', await s.ev(`__pandalRush.waveMembers`)>=4,
  'wave='+await s.ev(`__pandalRush.waveMembers`));
// pass 8 street bounds: offerings/power-ups never on idol/sky, feet collect
const bounds = await s.ev(`__pandalRush.sampleSpawns()`);
check('offerings spawn on street only (y 235..485)',
  bounds.itemMin >= 235 && bounds.itemMax <= 485, JSON.stringify(bounds));
check('power-ups spawn on street only (y 240..460)',
  bounds.powerMin >= 240 && bounds.powerMax <= 460, JSON.stringify(bounds));
await s.ev(`__pandalRush.gotoStage(0);__pandalRush.setPlayer(480,0)`);
await sleep(350);
check('keeper clamped to street top (y>=168)', await s.ev(`__pandalRush.playerY`) >= 168,
  'y=' + await s.ev(`__pandalRush.playerY`));
await s.ev(`__pandalRush.setPlayer(480,9999)`); await sleep(350);
check('keeper clamped to street bottom (y<=478)', await s.ev(`__pandalRush.playerY`) <= 478,
  'y=' + await s.ev(`__pandalRush.playerY`));
await s.ev(`__pandalRush.gotoStage(0);__pandalRush.setPlayer(480,340);
  __pandalRush.clearItems();__pandalRush.placeItem(480,340-70)`);
await sleep(500);
check('offering at head height is NOT collected (feet pickup)',
  await s.ev(`__pandalRush.collected`) === 0,
  'collected='+await s.ev(`__pandalRush.collected`)+' items='+await s.ev(`__pandalRush.itemCount`));
await s.ev(`__pandalRush.placeItem(480,340+36)`); await sleep(500);
check('offering at feet IS collected', await s.ev(`__pandalRush.collected`) >= 1);
// fever via grant + collect
await s.ev(`__pandalRush.gotoStage(0);__pandalRush.grantFever();__pandalRush.collectGoal()`);
await sleep(600);
check('fever triggers', await s.ev(`__pandalRush.fever`) === 'FEVER');
// win path
await s.ev(`__pandalRush.gotoStage(4);__pandalRush.collectGoal()`);
await sleep(700);
check('Dashami goal → win screen', await s.ev(
  `__pandalRush.state==='end' && !document.querySelector('#endScreen').classList.contains('hidden')`));
check('badges recorded', await s.ev(`__pandalRush.badges.length>0`),
  await s.ev(`__pandalRush.badges.join(',')`));
await s.ev(`document.querySelector('#shareBtn').click()`); await sleep(600);
check('Share Score fallback gives visible status (share/clipboard/text)', await s.ev(
  `document.querySelector('#shareStatus').textContent.length>0`),
  await s.ev(`document.querySelector('#shareStatus').textContent.slice(0,60)`));
// restart from end screen
await s.ev(`document.querySelector('#againBtn').click()`); await sleep(300);
check('Play Again → stage screen', await s.ev(`__pandalRush.state`) === 'stage');
// game-over path
await s.ev(`__pandalRush.begin();__pandalRush.setHearts(1);__pandalRush.hurtNow()`);
await sleep(600);
check('last heart lost → game over', await s.ev(`__pandalRush.state`) === 'end');
// audio offset slider persists
await s.ev(`(()=>{const sl=document.querySelector('#audioOffset');sl.value=120;
  sl.dispatchEvent(new Event('input',{bubbles:true}));})()`);
check('audio offset applies', await s.ev(`__pandalRush.audioOffsetMs`) === 120);
// accessibility toggles
await s.ev(`document.querySelector('#motionBtn').click();
            document.querySelector('#cbBtn').click()`);
check('reduced-motion + shape-cues toggles', await s.ev(
  `document.querySelector('#motionBtn').getAttribute('aria-pressed')==='true' &&
   document.querySelector('#cbBtn').getAttribute('aria-pressed')==='true'`));

// pass 10: dead-reset regression, toast off idol, distinct shape cues, conch wrinkle
await s.ev(`__pandalRush.gotoStage(0);__pandalRush.dirtyRunState();
  document.querySelector('#restartBtn').click()`);
await sleep(300);
check('restart resets collected + power timers (dead-comment regression)', await s.ev(
  `__pandalRush.collected===0 && Object.values(__pandalRush.powerTimers).every(v=>v===0)`),
  JSON.stringify(await s.ev(`__pandalRush.powerTimers`)));
await s.ev(`document.querySelector('#stageBtn').click()`); await sleep(300);
check('badge toast sits low, off the idol (bottom band of wrap)', await s.ev(
  `(()=>{const t=document.querySelector('#toast');t.textContent='🏅 Badge unlocked: 🪔 First Light';
    t.classList.remove('hidden');const r=t.getBoundingClientRect(),
    w=document.querySelector('#wrap').getBoundingClientRect();
    const ok=r.top>w.top+w.height*.55&&r.bottom<=w.bottom&&r.left>=w.left&&r.right<=w.right;
    t.classList.add('hidden');return ok})()`));
check('shape cues: offering vs power-up shapes all distinct', await s.ev(
  `(()=>{const o=__pandalRush.itemShapes.map(x=>x.split(':')[1]);
    const pw=__pandalRush.powerShapes.map(x=>x.split(':')[1]);
    return new Set([...o,...pw]).size===o.length+pw.length
      && __pandalRush.itemShapes.includes('conch:star')})()`),
  await s.ev(`__pandalRush.itemShapes.concat(__pandalRush.powerShapes).join(' ')`));
const kindsEarly = await s.ev(`__pandalRush.sampleKinds(2)`);
const kindsLate = await s.ev(`__pandalRush.sampleKinds(3)`);
check('conch offering: absent before Navami, present Navami/Dashami',
  !kindsEarly.conch && kindsLate.conch > 40 && kindsLate.conch < 180,
  JSON.stringify({early:kindsEarly,late:kindsLate}));
await s.ev(`__pandalRush.gotoStage(3);__pandalRush.clearItems();__pandalRush.placeConch()`);
await sleep(500);
check('conch collects toward goal', await s.ev(`__pandalRush.collected`) >= 1,
  'collected='+await s.ev(`__pandalRush.collected`)+' score='+await s.ev(`__pandalRush.score`));


// pass 11: touch offset, false badge, DANCE cover/keyboard, reduced-motion
// fever, conch blast, beat ring window wider early
await s.ev(`__pandalRush.gotoStage(0)`);
check('beat window wider early (Shashthi .16 > Dashami .11)',
  await s.ev(`__pandalRush.beatWindow`) === .16);
await s.ev(`__pandalRush.gotoStage(4)`);
check('beat window tightens late', await s.ev(`__pandalRush.beatWindow`) === .11);
// pass16 perfect-beat depth: inner half of window counts separately
await s.ev(`__pandalRush.gotoStage(0);__pandalRush.clearItems();__pandalRush.clearCrowds()`);
const perfectBefore = await s.ev(`__pandalRush.stats.perfectBeat`);
await s.ev(`__pandalRush.setPlayer(480,430);__pandalRush.setBeatPhase(10.5+__pandalRush.audioOffsetMs/560);__pandalRush.placeItem(480,466)`); // offset-aware: lands on beat centre
await sleep(350);
check('pass16 perfect beat (inner half) tracked + on-beat',
  await s.ev(`__pandalRush.stats.perfectBeat`) > perfectBefore &&
  await s.ev(`__pandalRush.stats.onBeat`) >= 1,
  'perfect='+await s.ev(`__pandalRush.stats.perfectBeat`));
const untBefore = await s.ev(`__pandalRush.stats.untouchableNights`);
await s.ev(`__pandalRush.gotoStage(1);__pandalRush.clearItems();
  __pandalRush.placeItem(480,466)`); await sleep(500);
check('no false Untouchable badge mid-night (only on stage clear)',
  await s.ev(`__pandalRush.stats.untouchableNights`) === untBefore);
const badgesBeforeTour = await s.ev(`__pandalRush.badges.length`);
await s.ev(`__pandalRush.start(true);__pandalRush.begin();
  __pandalRush.clearItems();__pandalRush.placeItem(480,466)`); await sleep(500);
check('Judge Tour earns no real badges',
  await s.ev(`__pandalRush.badges.length`) === badgesBeforeTour);
await s.ev(`__pandalRush.gotoStage(3);__pandalRush.clearItems();
  __pandalRush.placeCrowd(560,430,true);__pandalRush.placeConch()`); await sleep(150);
check('conch collect blasts crowd/wave back',
  await s.ev(`Math.max(0,...__pandalRush.crowdKnock())`) > 80,
  JSON.stringify(await s.ev(`__pandalRush.crowdKnock()`)));
await s.ev(`__pandalRush.setReducedMotion(true)`);
check('reduced-motion toggle stops Fever pill pulse', await s.ev(
  `document.body.classList.contains('reduced-motion') &&
   getComputedStyle(document.querySelector('#feverPill')).animationName==='none'`));
await s.ev(`__pandalRush.gotoStage(0)`);
await waitDanceReady(s);
await s.ev(`document.querySelector('#danceBtn').focus();
  document.querySelector('#danceBtn').click()`); // native Space/Enter path
check('DANCE button keyboard click dances + blurs back to game', await s.ev(
  `__pandalRush.danceCD>0 && document.activeElement.id!=='danceBtn'`));
check('offerings never spawn under DANCE button corner',
  (await s.ev(`__pandalRush.sampleSpawns()`)).danceCorner === 0);
await s.ev(`(()=>{const cv=document.querySelector('#game'),r=cv.getBoundingClientRect();
  cv.dispatchEvent(new PointerEvent('pointerdown',
    {clientX:r.left+r.width/2,clientY:r.top+r.height/2,pointerId:7,bubbles:true}));})()`);
check('touch steering offset: feet target 54px above finger', await s.ev(
  `Math.abs(__pandalRush.pointerTarget.y-(270-54))<2 &&
   Math.abs(__pandalRush.pointerTarget.x-480)<2`),
  JSON.stringify(await s.ev(`__pandalRush.pointerTarget`)));
await s.ev(`document.querySelector('#game').dispatchEvent(
  new PointerEvent('pointerup',{pointerId:7,bubbles:true}))`);

// pass 12: delayed end-screen focus + autopilot touch-offset correction
await s.ev(`__pandalRush.gotoStage(4);__pandalRush.collectGoal()`);
for(let i=0;i<20&&await s.ev(`__pandalRush.state`)!=='end';i++)await sleep(100);
check('end screen does not focus Play Again immediately (Space cannot skip it)',
  await s.ev(`__pandalRush.state==='end'&&document.activeElement.id!=='againBtn'`));
await sleep(800);
check('Play Again receives focus after the delay',
  await s.ev(`document.activeElement.id`)==='againBtn');
await s.ev(`__pandalRush.gotoStage(0);__pandalRush.clearItems();
  __pandalRush.setPlayer(480,300);__pandalRush.placeItem(480,400);
  window.__pandalRushAutopilot=true`);
await sleep(150); // one 120ms autopilot tick, before next spawn can steal target
check('autopilot pointer best.y+18 puts feet target on offering',
  await s.ev(`Math.abs(__pandalRush.pointerTarget.x-480)<2&&
    Math.abs(__pandalRush.pointerTarget.y-(400-36))<2`),
  JSON.stringify(await s.ev(`__pandalRush.pointerTarget`)));
await s.ev(`window.__pandalRushAutopilot=false`);

// pass 13: held-Space guard, Judge Tour steps, grounded keeper, toast wrap
await s.ev(`__pandalRush.gotoStage(4);
  dispatchEvent(new KeyboardEvent('keydown',{code:'Space'}));
  __pandalRush.collectGoal()`);
for(let i=0;i<20&&await s.ev(`__pandalRush.state`)!=='end';i++)await sleep(100);
await sleep(900);
check('held Space: Play Again not focused while original press held',
  await s.ev(`__pandalRush.state==='end'&&__pandalRush.spaceHeld===true&&document.activeElement.id!=='againBtn'`));
await s.ev(`document.querySelector('#againBtn').click()`);
check('held Space: keyboard click on guarded Play Again swallowed',
  await s.ev(`__pandalRush.state`)==='end');
await s.ev(`dispatchEvent(new KeyboardEvent('keyup',{code:'Space'}))`);
await sleep(350);
check('held Space: focus arrives after release, screen not skipped',
  await s.ev(`__pandalRush.state==='end'&&document.activeElement.id==='againBtn'`));
await s.ev(`__pandalRush.start(true);__pandalRush.begin();__pandalRush.clearItems()`);
check('Judge Tour step 1 asks for guaranteed conch',
  await s.ev(`__pandalRush.tourStep.includes('1/3')&&document.querySelector('#tourStep').textContent.includes('conch')`),
  await s.ev(`__pandalRush.tourStep`));
await s.ev(`__pandalRush.placeConch()`); await sleep(450);
check('Judge Tour step advances after conch collect',
  await s.ev(`__pandalRush.tourChecks.conch===true&&__pandalRush.tourStep.includes('2/3')`),
  await s.ev(`__pandalRush.tourStep`));
await s.ev(`__pandalRush.grantFever();__pandalRush.clearItems();__pandalRush.placeItem(480,466)`);
await sleep(450);
check('Judge Tour step advances after Fever triggers',
  await s.ev(`__pandalRush.tourChecks.fever===true&&__pandalRush.tourStep.includes('3/3')`),
  await s.ev(`__pandalRush.tourStep`));
await waitDanceReady(s);
await s.ev(`__pandalRush.clearCrowds();__pandalRush.dance()`);
check('Judge Tour step 3 NOT completed by dancing with zero wave hits',
  await s.ev(`__pandalRush.tourChecks.dance===false&&__pandalRush.tourStep.includes('3/3')`),
  await s.ev(`__pandalRush.tourStep`));
await waitDanceReady(s);
await s.ev(`__pandalRush.clearCrowds();__pandalRush.placeCrowd(520,430,true);__pandalRush.dance()`);
check('Judge Tour checks complete after dance hits the crowd wave',
  await s.ev(`__pandalRush.tourChecks.dance===true&&__pandalRush.tourStep.includes('complete')`),
  await s.ev(`__pandalRush.tourStep`));
check('pass15 tour complete text has no stale finish-Ashtami', await s.ev(
  `__pandalRush.tourStep==='✓ Tour checks complete!'`));
check('pass15 footer stray dot only when best exists', await s.ev(
  `(()=>{const b=document.querySelector('#bestLine').textContent;
    const f=document.querySelector('footer').textContent.trim();
    return (b===''||b.startsWith('· Best score:'))&&!f.endsWith('·')})()`));
// pass15 pacing: goal reached with checks incomplete holds Ashtami
await s.ev(`__pandalRush.start(true);__pandalRush.begin();__pandalRush.clearItems();__pandalRush.collectGoal();__pandalRush.placeItem(480,466)`);
await sleep(500);
check('pass15 tour holds Ashtami clear until checks complete', await s.ev(
  `__pandalRush.state==='playing'&&__pandalRush.stage==='Ashtami'&&__pandalRush.tourGoalAt!==null&&!__pandalRush.tourChecksDone`),
  await s.ev(`__pandalRush.stage+'/'+__pandalRush.state+' goalAt='+__pandalRush.tourGoalAt`));
// pass16: hold is invulnerable (1 heart + direct hit cannot kill) and
// forces a second wave soon if dance check is still open
check('pass16 hold forces second wave (timer pulled to ≤2.5s)',
  await s.ev(`__pandalRush.tourHold===true&&__pandalRush.tourHoldWaveForced===true&&__pandalRush.waveTimer<=2.6`),
  'waveIn='+await s.ev(`__pandalRush.waveTimer`));
await s.ev(`__pandalRush.setHearts(1);__pandalRush.hurtNow()`); await sleep(600);
check('pass16 tour hold invulnerability: no death after goal',
  await s.ev(`__pandalRush.state==='playing'&&__pandalRush.stage==='Ashtami'&&__pandalRush.hearts===1`),
  await s.ev(`__pandalRush.stage+'/'+__pandalRush.state+' hearts='+__pandalRush.hearts`));
await s.ev(`__pandalRush.clearItems();__pandalRush.placeConch()`); await sleep(450);
await s.ev(`__pandalRush.grantFever();__pandalRush.clearItems();__pandalRush.placeItem(480,466)`); await sleep(450);
await waitDanceReady(s);
await s.ev(`__pandalRush.clearCrowds();__pandalRush.placeCrowd(520,430,true);__pandalRush.dance()`);
await sleep(500);
check('pass15 held tour clears to Navami once checks complete, pill hidden there', await s.ev(
  `__pandalRush.tourChecksDone===true&&__pandalRush.stage==='Navami'&&document.querySelector('#tourStep').classList.contains('hidden')`),
  await s.ev(`__pandalRush.stage+'/'+__pandalRush.state+' '+__pandalRush.tourStep`));
check('keeper ground line aligns with pickup/beat-ring feet',
  await s.ev(`__pandalRush.keeperGroundY===__pandalRush.pickupY&&__pandalRush.keeperGroundY===__pandalRush.playerY+36`));
check('badge toast wraps instead of truncating', await s.ev(
  `(()=>{const t=document.querySelector('#toast');
    t.textContent='🏅 Badge unlocked: ✨ Untouchable Night — a very long badge name that must wrap fully on small screens';
    t.classList.remove('hidden');const cs=getComputedStyle(t);
    const ok=cs.whiteSpace==='normal'&&t.scrollWidth<=t.clientWidth+1&&t.getBoundingClientRect().height>34;
    t.classList.add('hidden');return ok})()`));

// pass 14: held-Enter guard (like Space) + repeat preventDefault
await s.ev(`__pandalRush.gotoStage(4);
  dispatchEvent(new KeyboardEvent('keydown',{code:'Enter'}));
  __pandalRush.collectGoal()`);
for(let i=0;i<20&&await s.ev(`__pandalRush.state`)!=='end';i++)await sleep(100);
await sleep(900);
check('held Enter: Play Again not focused while original press held',
  await s.ev(`__pandalRush.state==='end'&&__pandalRush.enterHeld===true&&document.activeElement.id!=='againBtn'`));
check('held Enter repeat is preventDefault-ed and does not skip end screen',
  await s.ev(`(()=>{const e=new KeyboardEvent('keydown',{code:'Enter',repeat:true,cancelable:true});
    dispatchEvent(e);return e.defaultPrevented&&__pandalRush.state==='end'})()`));
await s.ev(`document.querySelector('#againBtn').click()`);
check('held Enter: keyboard click on guarded Play Again swallowed',
  await s.ev(`__pandalRush.state`)==='end');
await s.ev(`dispatchEvent(new KeyboardEvent('keyup',{code:'Enter'}))`);
await sleep(350);
check('held Enter: focus arrives after release, screen not skipped',
  await s.ev(`__pandalRush.state==='end'&&document.activeElement.id==='againBtn'`));
check('Space/Enter key repeats are preventDefault-ed (no native re-activation)',
  await s.ev(`(()=>{const a=new KeyboardEvent('keydown',{code:'Space',repeat:true,cancelable:true});
    const b=new KeyboardEvent('keydown',{code:'Enter',repeat:true,cancelable:true});
    dispatchEvent(a);dispatchEvent(b);
    const ok=a.defaultPrevented&&b.defaultPrevented&&__pandalRush.state==='end';
    dispatchEvent(new KeyboardEvent('keyup',{code:'Space'}));
    dispatchEvent(new KeyboardEvent('keyup',{code:'Enter'}));return ok})()`));
await s.ev(`dispatchEvent(new KeyboardEvent('keydown',{code:'Enter'}));
  dispatchEvent(new KeyboardEvent('keyup',{code:'Enter'}))`);
check('fresh Enter after release still advances end screen',
  await s.ev(`__pandalRush.state`)==='stage');

// touch: double-tap dances, steering drag does not
await s.ev(`__pandalRush.gotoStage(0)`);
await waitDanceReady(s);
await s.ev(`(()=>{const cv=document.querySelector('#game'),r=cv.getBoundingClientRect();
  const tap=(x,y)=>cv.dispatchEvent(new PointerEvent('pointerdown',
    {clientX:r.left+x,clientY:r.top+y,pointerId:1,bubbles:true}));
  tap(300,300);tap(305,302);
  cv.dispatchEvent(new PointerEvent('pointerup',{pointerId:1,bubbles:true}));})()`);
check('double-tap dances', await s.ev(`__pandalRush.danceCD>0`));
await waitDanceReady(s); await sleep(600); // clear double-tap window deterministically
await s.ev(`(()=>{const cv=document.querySelector('#game'),r=cv.getBoundingClientRect();
  const fire=(type,x,y)=>cv.dispatchEvent(new PointerEvent(type,
    {clientX:r.left+x,clientY:r.top+y,pointerId:2,bubbles:true}));
  fire('pointerdown',200,300);fire('pointermove',520,300);fire('pointerup',520,300);})()`);
await sleep(500);
await s.ev(`(()=>{const cv=document.querySelector('#game'),r=cv.getBoundingClientRect();
  cv.dispatchEvent(new PointerEvent('pointerdown',
    {clientX:r.left+525,clientY:r.top+300,pointerId:2,bubbles:true}));
  cv.dispatchEvent(new PointerEvent('pointerup',{pointerId:2,bubbles:true}));})()`);
check('steering drag does not dance', await s.ev(`__pandalRush.danceCD===0`), 'cd='+await s.ev(`__pandalRush.danceCD`));
// FPS
const fps = await s.ev(`new Promise(res=>{let n=0;const t0=performance.now();
  (function f(){n++;performance.now()-t0<3000?requestAnimationFrame(f):res(Math.round(n/3))})()})`);
check('FPS ≥ 50 while playing', fps >= 50, fps + ' fps');
check('zero console errors (desktop soak)', s.errors().length === 0,
  JSON.stringify(s.errors()).slice(0, 200));
s.close(); await sleep(600);

// fresh title: HUD hidden, Space on focused Start works natively
s = await launch(base);
check('HUD hidden on title', await s.ev(
  `getComputedStyle(document.querySelector('#hud')).visibility`) === 'hidden');
check('Start focused for keyboard players', await s.ev(
  `document.activeElement.id`) === 'startBtn');
check('Judge Tour button present + labelled', await s.ev(
  `!!document.querySelector('#tourBtn') && document.querySelector('#tourBtn').textContent.includes('Judge Tour')`));
await s.ev(`document.querySelector('#tourBtn').click()`); await sleep(300);
check('Judge Tour → Ashtami stage screen, demo labelled', await s.ev(
  `__pandalRush.tour===true && __pandalRush.stage==='Ashtami' &&
   document.querySelector('#stageFact').textContent.includes('JUDGE TOUR')`));
await s.ev(`document.querySelector('#stageBtn').click()`); await sleep(300);
check('Judge Tour playing, Fever nearly full, wave early', await s.ev(
  `__pandalRush.state==='playing' && __pandalRush.fever>=60 && __pandalRush.waveTimer<=5`),
  'fever='+await s.ev(`__pandalRush.fever`)+' waveIn='+await s.ev(`__pandalRush.waveTimer`));
check('Judge Tour starts with a guaranteed conch', await s.ev(
  `__pandalRush.itemKinds.includes('conch')`),
  await s.ev(`__pandalRush.itemKinds.join(',')`));
await s.ev(`document.querySelector('#restartBtn').click()`); await sleep(300);
check('Restart exits tour → Shashthi normal run', await s.ev(
  `__pandalRush.tour===false && __pandalRush.stage==='Shashthi'`));
await s.ev(`document.querySelector('#howBtn') ? null : null`);
// back to title for How-to checks
await s.ev(`location.reload()`); await sleep(900);
await s.ev(`document.querySelector('#howBtn').click()`);
check('How-to opens', await s.ev(
  `!document.querySelector('#howScreen').classList.contains('hidden')`));
await s.ev(`dispatchEvent(new KeyboardEvent('keydown',{code:'Escape'}))`);
check('Escape closes How-to', await s.ev(
  `document.querySelector('#howScreen').classList.contains('hidden')`));
check('zero console errors (title)', s.errors().length === 0);
s.close(); await sleep(600);

// mobile portrait: rotate hint; landscape: no hint
s = await launch(base, 360, 640);
check('portrait phone shows rotate hint', await s.ev(
  `getComputedStyle(document.querySelector('#rotateHint')).display`) === 'block');
check('portrait Start button fully on-screen', await s.ev(
  `(()=>{const b=document.querySelector('#startBtn').getBoundingClientRect();
    return b.top>=0&&b.bottom<=innerHeight&&b.left>=0&&b.right<=innerWidth})()`));
check('portrait Judge Tour button fully visible (fixed safe-centre menu)', await s.ev(
  `(()=>{const b=document.querySelector('#tourBtn').getBoundingClientRect();
    const cs=getComputedStyle(document.querySelector('#titleScreen'));
    return b.top>=0&&b.bottom<=innerHeight&&b.left>=0&&b.right<=innerWidth
      &&cs.position==='fixed'&&cs.justifyContent.includes('safe')
      &&cs.backgroundImage.includes('radial-gradient')})()`),
  await s.ev(`(()=>{const cs=getComputedStyle(document.querySelector('#titleScreen'));
    return cs.position+' / '+cs.justifyContent})()`));
check('zero console errors (mobile portrait)', s.errors().length === 0);
await s.ev(`document.querySelector('#howBtn').click()`); await sleep(300);
check('portrait How-to back button reachable on-screen', await s.ev(
  `(()=>{const b=document.querySelector('#howBackBtn').getBoundingClientRect();
    return b.bottom<=innerHeight+2&&b.top>=-2})()`));
s.close(); await sleep(600);
s = await launch(base + '?demo=1', 360, 640); await sleep(1200);
check('portrait DANCE button compact + inside game wrap', await s.ev(
  `(()=>{const d=document.querySelector('#danceBtn').getBoundingClientRect(),
    w=document.querySelector('#wrap').getBoundingClientRect();
    return __pandalRush.state==='playing'&&d.width<=52&&d.height<=52&&
      d.left>=w.left&&d.right<=w.right&&d.top>=w.top&&d.bottom<=w.bottom})()`),
  await s.ev(`(()=>{const d=document.querySelector('#danceBtn').getBoundingClientRect();
    return Math.round(d.width)+'x'+Math.round(d.height)})()`));
check('portrait HUD pills + meters/beat/DANCE do not overlap', await s.ev(
  `(()=>{const ids=['#score','#stage','#hearts','#combo','#goal','#meters','#beatbar','#danceBtn'];
    const rs=ids.map(id=>document.querySelector(id).getBoundingClientRect());
    const overlap=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
    for(let i=0;i<rs.length;i++)for(let j=i+1;j<rs.length;j++)
      if(overlap(rs[i],rs[j]))return false;
    return true})()`));
await s.ev(`window.__pandalRushAutopilot=false;__pandalRush.start(true);__pandalRush.begin()`);
await sleep(300);
check('portrait Judge Tour pill sits below game frame (never covers street/warning)', await s.ev(
  `(()=>{const p=document.querySelector('#tourStep').getBoundingClientRect(),
    w=document.querySelector('#wrap').getBoundingClientRect();
    return !document.querySelector('#tourStep').classList.contains('hidden')
      &&p.top>=w.bottom&&p.top-w.bottom<=20&&p.bottom<=innerHeight&&p.left>=0&&p.right<=innerWidth&&getComputedStyle(document.querySelector('#tourStep')).fontSize==='12px'})()`),
  await s.ev(`(()=>{const p=document.querySelector('#tourStep').getBoundingClientRect(),
    w=document.querySelector('#wrap').getBoundingClientRect();
    return 'pill '+Math.round(p.top)+'-'+Math.round(p.bottom)+' wrapBottom '+Math.round(w.bottom)})()`));
check('pass16 portrait rotate tip hidden while tour pill visible', await s.ev(
  `!document.querySelector('#tourStep').classList.contains('hidden')&&
   getComputedStyle(document.querySelector('#rotateHint')).display==='none'`));
check('portrait badge toast sits below game frame (never covers keeper/street)', await s.ev(
  `(()=>{const t=document.querySelector('#toast');
    t.textContent='🏅 Badge unlocked: ✨ Untouchable Night';
    t.classList.remove('hidden');
    const r=t.getBoundingClientRect(),w=document.querySelector('#wrap').getBoundingClientRect();
    const ok=r.top>=w.bottom&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth;
    t.classList.add('hidden');return ok})()`));
await s.ev(`window.__pandalRushAutopilot=false;__pandalRush.gotoStage(4);__pandalRush.collectGoal()`);
await sleep(700);
check('portrait end screen title + buttons on-screen', await s.ev(
  `(()=>{const r=id=>document.querySelector(id).getBoundingClientRect();
    const t=r('#endTitle'),a=r('#againBtn'),sh=r('#shareBtn');
    return __pandalRush.state==='end'&&t.top>=-2&&a.bottom<=innerHeight+2&&sh.bottom<=innerHeight+2})()`));
s.close(); await sleep(600);
s = await launch(base, 740, 360);
check('landscape phone hides rotate hint', await s.ev(
  `getComputedStyle(document.querySelector('#rotateHint')).display`) === 'none');
await s.ev(`__pandalRush.begin ? __pandalRush.begin() : document.querySelector('#startBtn').click()`);
await sleep(400);
check('landscape beat bar on-screen', await s.ev(
  `(()=>{const b=document.querySelector('#beatbar').getBoundingClientRect();
    return b.bottom<=innerHeight&&b.top>=0})()`));
s.close();

server.kill();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
