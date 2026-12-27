'use strict';
/* =====================================================================
   Pandal Rush — Durga Puja Night
   ---------------------------------------------------------------------
   Original festival game for Coding in Christmas Round 2 (27 Dec 2026).
   All art is code-drawn on HTML5 Canvas, all sound is synthesized with
   WebAudio — zero external assets, zero dependencies, no build step.

   How the code is organised (read top to bottom):
     1. Data        stage table (difficulty curve) + item table
     2. Audio       synthesized dhak / kansar bell / conch / chimes
     3. Setup       run/stage lifecycle, spawning, crowd-wave patterns
     4. Achievements badge definitions + unlock toasts (persisted)
     5. Update      fixed-clamp simulation: movement, beat, collisions
     6. Draw        parallax pandal street, all original canvas art
     7. Input       keyboard / pointer / buttons, pause & accessibility
     8. Demo hook   ?demo=1 autopilot used for automated play-testing

   Difficulty curve (per stage): goal 8→16, crowd 3→6, crowd speed
   ×1.0→×1.65, rain from Ashtami, crowd-waves from Ashtami (first wave
   arrives early so every player meets the mechanic; repeat interval
   26s→20s→15s). Hearts refill each new night. Navami/Dashami add a
   fourth offering — the rare 70-point conch (shankha) — so the last
   two nights play differently, not just faster. Judge Tour guarantees
   one conch on Ashtami (extras may also spawn) so judges see it.
   ===================================================================== */
const cv=document.getElementById('game');let ctx=cv.getContext('2d');
const W=960,H=540;                 // logical game size (CSS scales it)
let DPR=1;                          // backing-store scale for crisp retina
const $=id=>document.getElementById(id);
const STAGES=[
 {name:'Shashthi', goal:8,  crowd:3, speed:1.0, rain:0,  wave:0,  fact:'Shashthi opens the festival: the goddess Durga is welcomed to her earthly home, and the pandals light up for the first night of pandal-hopping.'},
 {name:'Saptami',  goal:10, crowd:4, speed:1.15,rain:0,  wave:0,  fact:'On Saptami morning, the Nabapatrika — nine sacred plants tied together — is bathed in the river and installed beside the goddess.'},
 {name:'Ashtami',  goal:12, crowd:4, speed:1.3, rain:14, wave:26, fact:'Maha Ashtami is the grandest day: devotees offer anjali flowers, and the dhunuchi dance swirls fragrant smoke before the goddess.'},
 {name:'Navami',   goal:14, crowd:5, speed:1.45,rain:22, wave:20, fact:'Navami is the last full day of celebration — bhog feasts, drum beats and streets packed with joyful crowds until late night.'},
 {name:'Dashami',  goal:16, crowd:6, speed:1.65,rain:10, wave:15, fact:'Dashami bids farewell: sindoor khela, processions and immersion in the river — with the promise, “Asche bochor abar hobe” — she will return next year.'}
];
const ITEM_TYPES=[
 {kind:'light', emoji:'🪔',points:50,color:'#ffd76a',shape:'circle'},
 {kind:'sweet', emoji:'🍮',points:30,color:'#ffb3e2',shape:'triangle'},
 {kind:'flower',emoji:'🌼',points:20,color:'#ffe27a',shape:'square'},
 /* late-game wrinkle (Navami/Dashami only): rare, valuable conch */
 {kind:'conch', emoji:'🐚',points:70,color:'#b6f2ff',shape:'star',fromStage:3}
];
/* power-up cue shapes never reuse offering shapes (circle/triangle/square/star) */
const POWER_TYPES=[
 {kind:'shield',emoji:'🛡',shape:'diamond'},
 {kind:'magnet',emoji:'🧲',shape:'hexagon'},
 {kind:'slow',  emoji:'⏳',shape:'pentagon'}
];
let state='title',stageIdx=0,score=0,combo=1,comboTimer=0,hearts=3,collected=0;
let player,items=[],crowds=[],particles=[],floaters=[],rain=[],rockets=[];
let keys={},pointer=null,lastTime=0,beatPhase=0,spawnTimer=0,powerTimer=0,shake=0,muted=false;
let shield=0,magnet=0,slow=0,invuln=0,elapsed=0;
let fever=0,feverTime=0,danceCD=0,danceSpin=0,waveTimer=0,waveWarn=0,waveCount=0,parallax=0;
let reducedMotion=false,shapeCues=false;
let tour=false; // Judge Tour demo: Ashtami start, separate score (never overwrites best)
let tourChecks={conch:false,fever:false,dance:false};
let tourGoalAt=null; // pass15: when tour goal first reached with checks incomplete (hold clear max +20s)
let tourHoldWaveForced=false; // pass16: one guaranteed extra wave during the hold
function tourChecksDone(){ return tourChecks.conch&&tourChecks.fever&&tourChecks.dance; }
function tourHoldActive(){ return tour&&stageIdx===2&&tourGoalAt!==null&&!tourChecksDone(); }
const TOUR_STEPS=['1/3 Collect the 🐚 guaranteed conch','2/3 Collect on the beat to trigger 🔥 Fever','3/3 Dance into the crowd wave to scatter it (Space / DANCE)','✓ Tour checks complete!'];
function tourStepText(){ if(!tour)return '';
  if(!tourChecks.conch)return TOUR_STEPS[0];
  if(!tourChecks.fever)return TOUR_STEPS[1];
  if(!tourChecks.dance)return TOUR_STEPS[2];
  return TOUR_STEPS[3]; }
try{ reducedMotion=matchMedia('(prefers-reduced-motion: reduce)').matches; }catch(e){}
const BEAT_MS=560;               // dhak tempo (~107 BPM)
const BEAT_WINDOWS=[.16,.14,.12,.11,.11]; // wider early (±16% Shashthi → ±11% late, ~±90→±62 ms)
function beatWindow(){ return BEAT_WINDOWS[stageIdx]; }
const MAX_PARTICLES=340;         // performance cap
const MAX_CROWDS=22;             // hard cap so waves can never flood the street
const FEVER_SECONDS=8, DANCE_COOLDOWN=3, DANCE_RADIUS=150;
const stats={collected:0,onBeat:0,perfectBeat:0,danceHits:0,fevers:0,powers:0,heartsLost:0,heartsLostStage:0,stagesCleared:0,untouchableNights:0};
function resetStats(){ for(const k in stats)stats[k]=0; }
const STARS=Array.from({length:80},(_,i)=>({x:(i*137)%W,y:(i*89)%210,r:(i%3)*.6+.8,tw:i*.7}));

/* ---------- audio: synthesized dhak, kansar bell, conch, chimes ---------- */
let AC=null,master=null,limiterNode=null,audioOffsetMs=0;
try{ audioOffsetMs=+localStorage.getItem('pandalRushAudioOffset')||0; }catch(e){}
/* Audio graph: every voice -> master gain (capped) -> compressor/limiter
   -> destination, so stacked dhak+chimes+cheers can never clip or blast.
   Created/resumed only inside a user gesture (button/key/tap handlers). */
function audio(){ if(!AC){ try{ AC=new (window.AudioContext||window.webkitAudioContext)();
    master=AC.createGain(); master.gain.value=.8;
    const limiter=limiterNode=AC.createDynamicsCompressor();
    limiter.threshold.value=-14; limiter.knee.value=18; limiter.ratio.value=12;
    limiter.attack.value=.003; limiter.release.value=.18;
    master.connect(limiter).connect(AC.destination); }catch(e){} }
  if(AC&&AC.state==='suspended')AC.resume(); return AC; }
function tone(freq,dur,type,vol,slideTo){ if(muted||!audio())return; const t=AC.currentTime,o=AC.createOscillator(),g=AC.createGain();
  o.type=type;o.frequency.setValueAtTime(freq,t); if(slideTo)o.frequency.exponentialRampToValueAtTime(slideTo,t+dur);
  g.gain.setValueAtTime(vol,t);g.gain.exponentialRampToValueAtTime(.0001,t+dur);o.connect(g).connect(master);o.onended=()=>{o.disconnect();g.disconnect();};o.start(t);o.stop(t+dur); }
function noiseBurst(dur,vol,freq){ if(muted||!audio())return; const t=AC.currentTime,len=AC.sampleRate*dur,
  buf=AC.createBuffer(1,len,AC.sampleRate),d=buf.getChannelData(0);
  for(let i=0;i<len;i++)d[i]=(Math.random()*2-1)*(1-i/len);
  const src=AC.createBufferSource();src.buffer=buf;
  const f=AC.createBiquadFilter();f.type='bandpass';f.frequency.value=freq;
  const g=AC.createGain();g.gain.setValueAtTime(vol,t);g.gain.exponentialRampToValueAtTime(.0001,t+dur);
  src.connect(f).connect(g).connect(master);src.onended=()=>{src.disconnect();f.disconnect();g.disconnect();};src.start(t); }
function dhak(strong){ tone(strong?92:74,.22,'sine',.5,48); tone(strong?190:150,.08,'triangle',.18,90); noiseBurst(.05,.06,900); }
function kansar(){ tone(1568,.5,'sine',.10); tone(2093,.4,'sine',.06); tone(2637,.28,'sine',.035); } // bell shimmer on bar line
function conch(){ if(muted||!audio())return; const t=AC.currentTime,o=AC.createOscillator(),g=AC.createGain(),lfo=AC.createOscillator(),lg=AC.createGain();
  o.type='sawtooth';o.frequency.setValueAtTime(196,t);o.frequency.linearRampToValueAtTime(262,t+.5);
  lfo.frequency.value=9;lg.gain.value=7;lfo.connect(lg).connect(o.frequency);
  const f=AC.createBiquadFilter();f.type='lowpass';f.frequency.value=1100;
  g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.16,t+.18);g.gain.exponentialRampToValueAtTime(.0001,t+1.3);
  o.connect(f).connect(g).connect(master);o.onended=()=>{o.disconnect();f.disconnect();g.disconnect();lfo.disconnect();lg.disconnect();};o.start(t);lfo.start(t);o.stop(t+1.35);lfo.stop(t+1.35); }
function chime(step){ const scale=[523,587,659,784,880,1047,1175,1319];
  const f=scale[Math.min(step,7)]; tone(f,.35,'sine',.22); tone(f*2,.2,'sine',.07); }
function thud(){ tone(140,.3,'sawtooth',.25,60); noiseBurst(.18,.14,300); }
function cheer(){ noiseBurst(.9,.10,1400); [659,784,1047].forEach((f,i)=>setTimeout(()=>tone(f,.4,'triangle',.14),i*110)); }
function whoosh(){ noiseBurst(.35,.16,700); }

/* ---------- setup: run/stage lifecycle ---------- */
function resetPlayer(){ player={x:W/2,y:H-110,r:20,vx:0,vy:0,face:1,walk:0}; }
/* single place that changes state: keeps body[data-state] (HUD visibility),
   pause-button label and screen-reader announcements in sync */
function setState(next){ state=next; document.body.dataset.state=next;
  const paused=next==='paused';
  $('pauseBtn').textContent=paused?'▶ Resume (P)':'⏸ Pause (P)';
  $('pauseBtn').setAttribute('aria-pressed',paused); }
function announce(msg){ $('announcer').textContent=msg; }
/* Held-activation guard: a Space OR Enter press that began during
   play must never activate Begin/Play Again. Focus waits 650ms AND
   until both keys have been fully released; keyboard clicks
   (detail 0) on the guarded button are also swallowed while that
   original press is still held. Key repeats are preventDefault-ed
   in the keydown handler, so a held Enter cannot natively re-click
   a newly focused button either. A fresh press after release works
   normally. */
let focusTimer=null,spaceHeld=false,enterHeld=false,guardedButton=null;
function activationHeld(){ return spaceHeld||enterHeld; }
function focusSoon(id,expectedState){ clearTimeout(focusTimer);
  guardedButton=activationHeld()?id:null;
  const tryFocus=()=>{ if(state!==expectedState)return;
    if(activationHeld()){ focusTimer=setTimeout(tryFocus,100); return; }
    guardedButton=null;
    try{$(id).focus({preventScroll:true});}catch(e){} };
  focusTimer=setTimeout(tryFocus,650); }
function activationGuardBlocks(id,event){ return guardedButton===id&&activationHeld()&&(!event||event.detail===0); }
function clearField(){ items=[];crowds=[];floaters=[];rain=[];pointer=null;keys={}; }
/* gentle revellers wandering behind menu screens — first-impression life */
function spawnAmbient(){ if(crowds.length)return;
  for(let i=0;i<6;i++){spawnCrowd();crowds[i].ambient=true;crowds[i].vx*=.45;} }
function startGame(tourMode){ tour=!!tourMode;
  score=0;combo=1;comboTimer=0;hearts=3;stageIdx=tour?2:0;elapsed=0;
  fever=tour?68:0;feverTime=0; // tour: 2 on-beat collects trigger Fever
  collected=0;shield=magnet=slow=invuln=0; tourChecks={conch:false,fever:false,dance:false}; tourGoalAt=null; tourHoldWaveForced=false;
  danceCD=0;danceSpin=0;shake=0;resetStats();runBadges=[];clearField();resetPlayer();
  $('shareStatus').textContent=''; showStage(); }
function showStage(){ setState('stage'); const s=STAGES[stageIdx];
  clearField(); spawnAmbient();
  $('stageTitle').textContent='🌙 '+s.name+' Night · '+['ষষ্ঠী','সপ্তমী','অষ্টমী','নবমী','দশমী'][stageIdx];
  $('stageFact').textContent=(tour&&stageIdx===2?'👀 JUDGE TOUR (demo — score kept separate, no badges): 🐚 collect the conch → 🥁 on-beat grabs light 🔥 Fever → 💃 dance into the crowd wave. ':'')
    +s.fact+'  Goal: collect '+s.goal+' lights & offerings.'
    +(stageIdx>0?'  ❤ Hearts refilled.':'')
    +(stageIdx===3?'  🐚 New offering: the rare conch (70 pts) — collecting it BLASTS the crowd wave back!':'')
    +(s.wave?'  ⚠ Crowd waves will surge — dance (DANCE or Space) to scatter them!':'');
  $('stageBtn').textContent='Begin '+s.name+' ▶';
  $('titleScreen').classList.add('hidden');$('howScreen').classList.add('hidden');
  $('endScreen').classList.add('hidden');$('stageScreen').classList.remove('hidden');
  announce(s.name+' night. Goal: collect '+s.goal+' offerings.');
  fireworks(3); updateHUD();
  focusSoon('stageBtn','stage'); }
function beginStage(){ const s=STAGES[stageIdx]; collected=0;items=[];crowds=[];particles=[];floaters=[];rain=[];
  resetPlayer(); shield=magnet=slow=invuln=0; danceCD=0;danceSpin=0; spawnTimer=0; powerTimer=9;
  stats.heartsLostStage=0;
  /* first wave comes early (4s/4s/3s) so the boss mechanic is actually
     seen before a fast stage-clear; repeats use 26s/20s/15s */
  waveTimer=s.wave?[0,0,4,4,3][stageIdx]:0; waveWarn=0; waveCount=0; // first wave early: stages can end in ~15s
  for(let i=0;i<s.crowd;i++)spawnCrowd();
  for(let i=0;i<s.rain;i++)rain.push({x:Math.random()*W,y:Math.random()*H,v:340+Math.random()*220});
  if(tour&&stageIdx===2)spawnItem('conch'); // Judge Tour guarantees one conch (extras may spawn)
  for(let i=items.length;i<5;i++)spawnItem();
  $('stageScreen').classList.add('hidden'); setState('playing'); audio(); conch();
  announce(s.name+' night started.'); updateHUD(); if(typeof positionTourPill==='function')positionTourPill(); }
function pickItemType(){ /* conch from Navami (stageIdx 3), ~18% there;
     Judge Tour also spawns it on Ashtami */
  if((stageIdx>=3||tour)&&Math.random()<.18)return ITEM_TYPES[3]; // tour extras beyond the guaranteed one
  return ITEM_TYPES[Math.random()<.55?0:(Math.random()<.5?1:2)]; }
function spawnItem(forceKind){ const t=forceKind
    ?ITEM_TYPES.find(i=>i.kind===forceKind):pickItemType();
  let x=0,y=0;  // street only (y 235..485): never on the idol, sky or stalls
  for(let tries=0;tries<12;tries++){ x=50+Math.random()*(W-100); y=235+Math.random()*250;
    if(x>790&&y>345)continue; // never under DANCE, incl. compact portrait button
    if(!player||Math.hypot(x-player.x,y-(player.y+36))>90)break; }
  items.push({x,y,r:16,bob:Math.random()*6.28,...t}); }
function spawnCrowd(edge,x,y,vx,vy,wave){ if(crowds.length>=MAX_CROWDS)return;
  const s=STAGES[stageIdx],side=Math.random()<.5?-40:W+40;
  let cx=x!==undefined?x:(edge?side:Math.random()*W);
  let cy=y!==undefined?y:160+Math.random()*(H-240);
  if(x===undefined&&player&&Math.hypot(cx-player.x,cy-player.y)<190)cx=(cx+W/2)%W; // fair spawn
  crowds.push({x:cx,y:cy,r:24+Math.random()*10,wave:!!wave,ttl:wave?14:Infinity,
    vx:vx!==undefined?vx:(side<0?1:-1)*(55+Math.random()*70)*s.speed,
    vy:vy!==undefined?vy:(Math.random()-.5)*40,hue:Math.random()*360,wob:Math.random()*6.28,kx:0,ky:0}); }
/* boss pattern: a choreographed crowd wave — line, V, or ring */
function spawnWave(){ const s=STAGES[stageIdx],kind=waveCount%3; waveCount++;
  const n=5+stageIdx,dir=Math.random()<.5?1:-1,sp=(82+stageIdx*13)*dir;
  if(kind===0){ const y=210+Math.random()*180;                       // horizontal line sweep
    for(let i=0;i<n;i++)spawnCrowd(true,dir>0?-40-i*56:W+40+i*56,y+Math.sin(i)*14,sp,0,true); }
  else if(kind===1){ const cy=300;                                   // V formation
    for(let i=0;i<n;i++){const off=i-(n-1)/2;
      spawnCrowd(true,dir>0?-40-Math.abs(off)*52:W+40+Math.abs(off)*52,cy+off*46,sp,off*9,true);} }
  else{ const cx=player?player.x:W/2,cy=player?player.y:320;         // ring closing in
    for(let i=0;i<n;i++){const a=i/n*Math.PI*2;
      const rx=cx+Math.cos(a)*430,ry=Math.max(140,Math.min(H-60,cy+Math.sin(a)*250));
      if(Math.hypot(rx-cx,ry-cy)<170)continue; // never spawn on top of keeper (instant heart loss)
      spawnCrowd(true,rx,ry,-Math.cos(a)*62,-Math.sin(a)*42,true);} }
  floater(W/2,250,'🎉 CROWD WAVE!','#ffb3e2',26); cheer(); } // banner on street, never over idol face
function spawnPower(){ if(items.filter(i=>i.power).length>=2)return;  // never flood the street
  const k=POWER_TYPES[Math.floor(Math.random()*3)];
  let px=60+Math.random()*(W-120),py=240+Math.random()*220;
  if(px>790&&py>345)px=760; // keep power-ups clear of DANCE button too
  items.push({x:px,y:py,r:17,bob:0,power:true,ttl:12,points:0,color:'#9be7ff',...k}); } // street only y 240..460
function burst(x,y,color,n,spread){ n=reducedMotion?Math.ceil((n||14)/3):(n||14);
  for(let i=0;i<n&&particles.length<MAX_PARTICLES;i++){const a=Math.random()*6.28,v=(40+Math.random()*150)*(spread||1);
  particles.push({x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v-40,life:.7,color,r:2+Math.random()*3});} }
function fireworks(n){ if(reducedMotion)n=Math.min(n,1);
  for(let i=0;i<n;i++)rockets.push({x:120+Math.random()*(W-240),y:H-190,vx:(Math.random()-.5)*40,
    vy:-(300+Math.random()*130),hue:Math.random()*360,fuse:.75+Math.random()*.4}); }
function floater(x,y,text,color,size){ floaters.push({x,y,text,color,life:1.2,size:size||17}); }
/* ---------- achievements: persisted badges + toast ---------- */
const BADGES=[
 {id:'first-light',icon:'🪔',name:'First Light',     test:()=>stats.collected>=1},
 {id:'beat-keeper',icon:'🥁',name:'Beat Keeper',     test:()=>stats.onBeat>=10},
 {id:'fever',      icon:'🔥',name:'Fever Dancer',    test:()=>stats.fevers>=1},
 {id:'scatter',    icon:'💃',name:'Crowd Scatterer', test:()=>stats.danceHits>=8},
 {id:'powered',    icon:'🧲',name:'Power Collector', test:()=>stats.powers>=3},
 {id:'untouchable',icon:'✨',name:'Untouchable Night',test:()=>stats.untouchableNights>=1},
 {id:'score5k',    icon:'🏆',name:'5,000 Club',      test:()=>score>=5000},
 {id:'puja',       icon:'🌅',name:'Puja Complete',   test:()=>stats.stagesCleared>=5}
];
let unlocked=new Set(),runBadges=[],toastTimer=null;
try{ unlocked=new Set(JSON.parse(localStorage.getItem('pandalRushBadges')||'[]')); }catch(e){}
function badgeLine(){ $('badgeLine').textContent=unlocked.size
  ?'🏅 Badges earned: '+unlocked.size+' / '+BADGES.length+' — collect them all!':''; }
function checkBadges(){ if(tour)return; // Judge Tour is a demo: never earns real badges
  for(const b of BADGES){
  if(!unlocked.has(b.id)&&b.test()){ unlocked.add(b.id); runBadges.push(b);
    try{localStorage.setItem('pandalRushBadges',JSON.stringify([...unlocked]));}catch(e){}
    const toast=$('toast'); toast.textContent='🏅 Badge unlocked: '+b.icon+' '+b.name;
    toast.classList.remove('hidden'); announce('Badge unlocked: '+b.name);
    clearTimeout(toastTimer); toastTimer=setTimeout(()=>toast.classList.add('hidden'),2600);
    chime(6); badgeLine(); } } }

/* HUD writes are cached: text only changes when the value changes, meter
   fills use transform (no layout thrash at 60fps) */
const hudCache={};
function setText(id,value){ if(hudCache[id]!==value){hudCache[id]=value;$(id).textContent=value;} }
function updateHUD(){ setText('score','⭐ Score '+score);
  setText('stage',(tour?'👀 Tour · ':'🌙 ')+STAGES[stageIdx].name);
  setText('hearts','❤'.repeat(Math.max(0,hearts))+'🖤'.repeat(Math.max(0,3-hearts)));
  setText('combo','🎵 Combo ×'+combo+(shield>0?'  🛡':'')+(magnet>0?'  🧲':'')+(slow>0?'  ⏳':''));
  setText('goal','🪔 Light '+Math.min(collected,STAGES[stageIdx].goal)+'/'+STAGES[stageIdx].goal);
  $('feverFill').style.transform='scaleX('+(feverTime>0?1:fever/100)+')';
  $('danceFill').style.transform='scaleX('+(1-Math.min(1,danceCD/DANCE_COOLDOWN))+')';
  $('feverPill').classList.toggle('hidden',feverTime<=0);
  $('wrap').classList.toggle('fever',feverTime>0);
  $('danceBtn').disabled=danceCD>0||state!=='playing';
  const ts=$('tourStep'),pillVisible=tour&&state==='playing'&&!(tourChecksDone()&&stageIdx!==2);
  ts.classList.toggle('hidden',!pillVisible); // pass15: no stale pill on Navami+
  $('rotateHint').classList.toggle('hidden',pillVisible); // pass16: pill below frame replaces rotate tip, never both
  setText('tourStep','👀 '+tourStepText()); }
function clearStage(){ stats.stagesCleared++;
  if(stats.heartsLostStage===0)stats.untouchableNights++; checkBadges();
  updateHUD(); fireworks(4); tourGoalAt=null;
  if(stageIdx>=STAGES.length-1){endGame(true);}
  else{stageIdx++;hearts=3;showStage();} } // hearts refilled each night
function endGame(win){ setState('end'); checkBadges();
  let best=0; try{ best=+localStorage.getItem('pandalRushBest')||0;
    if(!tour&&score>best){best=score;localStorage.setItem('pandalRushBest',best);} }catch(e){} // tour score never overwrites best
  $('endTitle').textContent=win?'🌅 Dashami Dawn — You Win!':'💨 The Flame Faded…';
  $('endText').textContent=(tour?'👀 Judge Tour demo finished — this score was kept separate from your best. ':'')
    +(win?'You kept the dhunuchi flame alive through all five nights of Durga Puja. Asche bochor abar hobe — see you next year!':'The crowd surge scattered the smoke on '+STAGES[stageIdx].name+' night. The pandal lights still wait for you…')
    +'  Final score: '+score+' · Best: '+best+(!tour&&score>0&&score===best?' 🏆 Personal best!':'')+' · Time: '+Math.round(elapsed)+'s'
    +' · On-beat: '+stats.onBeat+' (🌟 '+stats.perfectBeat+' perfect) · Fever ×'+stats.fevers+' · Dance hits: '+stats.danceHits;
  $('endBadges').innerHTML=runBadges.length
    ?runBadges.map(b=>'<span>'+b.icon+' '+b.name+'</span>').join('')
    :'<span>🏅 Badges: '+unlocked.size+' / '+BADGES.length+'</span>';
  $('bestLine').textContent=best?'· Best score: '+best:'';
  clearField(); spawnAmbient();
  $('endScreen').classList.remove('hidden'); updateHUD();
  announce((win?'You win! ':'Game over. ')+'Final score '+score+'.');
  focusSoon('againBtn','end');
  if(win){fireworks(7);cheer();conch();} }
/* share the result: native share sheet where available, clipboard fallback */
async function shareScore(){ const text='🪔 I scored '+score+' in Pandal Rush — Durga Puja Night! '
    +'Five nights, dhak-beat combos and Fever Mode. Can you keep the flame alive?';
  const url='https://basak-works.github.io/pandal-rush/';
  try{ if(navigator.share){ await navigator.share({title:'Pandal Rush',text,url});
      $('shareStatus').textContent='Shared! 🎉'; return; } throw 0; }
  catch(e){ if(e&&e.name==='AbortError')return;
    try{ await navigator.clipboard.writeText(text+' '+url);
      $('shareStatus').textContent='📋 Score copied — paste it anywhere to share!'; }
    catch(err){ $('shareStatus').textContent=text+' '+url; } } }

/* ---------- signature move: dhunuchi dance ---------- */
function tryDance(){ if(state!=='playing'||danceCD>0||!player)return;
  danceCD=DANCE_COOLDOWN; danceSpin=.5; invuln=Math.max(invuln,.65); whoosh(); kansar();
  burst(player.x,player.y,'#ffd76a',26,1.5); burst(player.x,player.y,'#ff5e8a',16,1.1);
  let hit=0,waveHit=0;
  for(const c of crowds){ const dx=c.x-player.x,dy=c.y-player.y,d=Math.hypot(dx,dy);
    if(d<DANCE_RADIUS){ c.kx=dx/(d||1)*430; c.ky=dy/(d||1)*300-60; hit++; if(c.wave)waveHit++; } }
  if(tour&&waveHit>0)tourChecks.dance=true; // step 3 needs a real wave hit — dancing at empty street never completes it
  stats.danceHits+=hit; if(hit){ checkBadges(); const pts=25*hit*(feverTime>0?2:1); score+=pts;
    floater(player.x,player.y-52,'💃 Dance! +'+pts,'#ffb3e2',20); chime(5); }
  else floater(player.x,player.y-52,'💃','#ffb3e2',20);
  updateHUD(); }

/* ---------- update ---------- */
function update(dt){ // ambient fireworks/particles run on every screen
  for(const r of rockets){ r.x+=r.vx*dt;r.y+=r.vy*dt;r.vy+=190*dt;r.fuse-=dt;
    if(r.fuse<=0&&!r.dead){r.dead=true;noiseBurst(.4,.07,500);
      for(let i=0;i<(reducedMotion?12:42)&&particles.length<MAX_PARTICLES;i++){
        const a=i/42*Math.PI*2,v=90+Math.random()*130;
        particles.push({x:r.x,y:r.y,vx:Math.cos(a)*v,vy:Math.sin(a)*v,life:1.1,
          color:`hsl(${r.hue+Math.random()*50} 95% 68%)`,r:2.4,spark:true});}} }
  rockets=rockets.filter(r=>!r.dead);
  if(state!=='playing'){ for(const p of particles){p.life-=dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy+=200*dt;}
    particles=particles.filter(p=>p.life>0);
    for(const f of floaters){f.life-=dt;f.y-=42*dt;} floaters=floaters.filter(f=>f.life>0);
    for(const c of crowds){ if(!c.ambient)continue; c.wob+=dt*4; c.x+=c.vx*dt;
      c.y+=Math.sin(c.wob)*14*dt; c.y=Math.max(230,Math.min(H-70,c.y));
      if(c.x<-70)c.x=W+60; if(c.x>W+70)c.x=-60; }
    return; }
  /* Timers (fever, power-ups, cooldowns, waves) run in REAL time; only
     world movement slows during slow-time. (Previously slow-time also
     slowed its own timer, stretching 6s into ~13s.) */
  const realDt=dt; elapsed+=realDt;
  const timeScale=slow>0?.45:1; dt*=timeScale;
  /* The beat lands when the beat bar reaches its centre mark — sound,
     HUD and the on-beat collect window all agree on that instant,
     because all three read the same beatPhase clock (no setTimeout
     scheduling to drift apart; under heavy lag the tempo eases with
     the clamped frame dt instead of desyncing). audioOffsetMs lets
     players calibrate for Bluetooth/output latency. */
  const prev=beatPhase; beatPhase+=realDt*1000/BEAT_MS;
  if(Math.floor(beatPhase-.5)>Math.floor(prev-.5)){
    const bar=Math.floor(beatPhase-.5)%4===0; dhak(bar); if(bar) kansar(); }
  $('beatfill').style.transform='scaleX('+(beatPhase%1)+')';
  if(feverTime>0){ feverTime-=realDt; if(feverTime<=0){fever=0;floater(player.x,player.y-52,'Fever ended','#ffd76a');} }
  comboTimer-=realDt; if(comboTimer<=0&&combo>1&&feverTime<=0){combo=1;}
  shield=Math.max(0,shield-realDt);magnet=Math.max(0,magnet-realDt);slow=Math.max(0,slow-realDt);
  invuln=Math.max(0,invuln-realDt);danceCD=Math.max(0,danceCD-realDt);danceSpin=Math.max(0,danceSpin-realDt);
  /* crowd-wave boss timer with warning */
  const s=STAGES[stageIdx];
  if(tour&&stageIdx===2&&tourGoalAt!==null&&(tourChecksDone()||elapsed-tourGoalAt>=20)){ clearStage(); return; }
  /* pass16: if step 3 is still open when the goal hold starts, force
     one more wave soon (2.5s, with the usual warning) instead of
     making judges wait out the full 26s Ashtami wave interval */
  if(tourHoldActive()&&!tourChecks.dance&&!tourHoldWaveForced){
    tourHoldWaveForced=true; waveTimer=Math.min(waveTimer>0?waveTimer:2.5,2.5); waveWarn=0; }
  if(s.wave){ waveTimer-=realDt;
    if(waveTimer<=2.2&&waveTimer>0&&waveWarn===0){waveWarn=1;
      floater(W/2,250,'⚠ Crowd wave incoming!','#ff8a8a',24); tone(440,.25,'square',.10,660);}
    if(waveTimer<=0){ spawnWave(); waveTimer=s.wave; waveWarn=0; } }
  let ax=0,ay=0; const ACC=1500;
  if(keys.ArrowLeft||keys.KeyA)ax-=ACC; if(keys.ArrowRight||keys.KeyD)ax+=ACC;
  if(keys.ArrowUp||keys.KeyW)ay-=ACC; if(keys.ArrowDown||keys.KeyS)ay+=ACC;
  if(pointer){ /* touch offset: steer FEET (pickup point, player.y+36) to
       18px above the finger, so the finger never hides keeper/offering */
    const dx=pointer.x-player.x,dy=(pointer.y-54)-player.y,d=Math.hypot(dx,dy);
    if(d>8){ax+=dx/d*ACC*1.4;ay+=dy/d*ACC*1.4;} }
  /* slow-time calms the street/crowd only — the keeper, beat and
     cooldowns stay in real time so the power-up feels like an advantage */
  player.vx=(player.vx+ax*realDt)*Math.pow(.0018,realDt);
  player.vy=(player.vy+ay*realDt)*Math.pow(.0018,realDt);
  const sp=Math.hypot(player.vx,player.vy),MAX=feverTime>0?375:330;
  if(sp>MAX){player.vx*=MAX/sp;player.vy*=MAX/sp;}
  player.x=Math.max(26,Math.min(W-26,player.x+player.vx*realDt));
  player.y=Math.max(168,Math.min(H-70,player.y+player.vy*realDt)); // feet stay on street, never on idol/sky
  if(Math.abs(player.vx)>20)player.face=player.vx>0?1:-1;
  player.walk+=sp*realDt*.06;
  parallax=reducedMotion?0:(player.x-W/2)/W;   // -0.5..0.5 camera lean
  if(particles.length<MAX_PARTICLES&&Math.random()<(reducedMotion?.18:.6))
    particles.push({x:player.x+player.face*20,y:player.y-16,vx:(Math.random()-.5)*22,
      vy:-34-Math.random()*26,life:1.1,color:feverTime>0?'#ffb03a':'#cfc4ff',
      r:2+Math.random()*2.6,smoke:true});
  spawnTimer-=realDt; if(spawnTimer<=0&&items.filter(i=>!i.power).length<7){spawnItem();spawnTimer=.8;}
  powerTimer-=realDt; if(powerTimer<=0){spawnPower();powerTimer=11+Math.random()*6;}
  for(const it of items){ it.bob+=dt*3;
    if(it.power){ it.ttl-=realDt; if(it.ttl<=0){it.dead=true;continue;} }
    if(magnet>0&&!it.power){const dx=player.x-it.x,dy=(player.y+36)-it.y,d=Math.hypot(dx,dy);
      if(d<200&&d>1){it.x+=dx/d*280*dt;it.y+=dy/d*280*dt;}}
    const d=Math.hypot(it.x-player.x,it.y-(player.y+36)); // pickup at keeper's feet, not head
    if(d<it.r+player.r+4&&!it.dead){ it.dead=true;
      if(it.power){ if(it.kind==='shield')shield=8; if(it.kind==='magnet')magnet=8; if(it.kind==='slow')slow=6;
        stats.powers++; checkBadges();
        floater(it.x,it.y-24,it.emoji+' Power!','#9be7ff'); chime(4); burst(it.x,it.y,'#9be7ff',18); }
      else{ const phase=((beatPhase-audioOffsetMs/BEAT_MS)%1+1)%1,
          beatDist=Math.abs(phase-.5),
          onBeat=beatDist<=beatWindow(), // wider on early nights, tightens late
          perfectBeat=beatDist<=beatWindow()/2; // pass16 depth: inner half = PERFECT
        stats.collected++; if(onBeat)stats.onBeat++; if(perfectBeat)stats.perfectBeat++;
        if(onBeat){combo=Math.min(8,combo+1);comboTimer=4;}
        else if(combo>1){combo--;} // off-beat: combo steps down, timer untouched
        if(feverTime<=0){ fever=Math.min(100,fever+(perfectBeat?22:onBeat?16:4));
          if(fever>=100){ feverTime=FEVER_SECONDS; stats.fevers++; if(tour)tourChecks.fever=true; combo=Math.max(combo,4); comboTimer=FEVER_SECONDS;
            floater(player.x,player.y-60,'🔥 FEVER MODE! ×2','#ffd76a',26);
            fireworks(2); cheer(); burst(player.x,player.y,'#ff9d2e',34,1.6); } }
        const pts=it.points*combo*(feverTime>0?2:1)+(perfectBeat?15:0); score+=pts; collected++;
        floater(it.x,it.y-24,'+'+pts+(perfectBeat?' 🌟 PERFECT BEAT!':onBeat?' 🎵 ON BEAT!':''),onBeat?'#ffd76a':'#fff',perfectBeat?22:onBeat?20:17);
        if(it.kind==='conch'){ conch(); if(tour)tourChecks.conch=true; let blown=0;
          for(const c of crowds){ const dx=c.x-player.x,dy=c.y-player.y,d=Math.hypot(dx,dy);
            if(d<240){ const ux=d>1?dx/d:player.face,uy=d>1?dy/d:0;
              c.kx=ux*(c.wave?560:420); c.ky=uy*360-70; blown++; } }
          floater(player.x,player.y-78,'🐚 CONCH BLAST!'+(blown?' ×'+blown:''),'#b6f2ff',22);
          burst(player.x,player.y,'#b6f2ff',30,1.7); }
        chime(combo-1); burst(it.x,it.y,it.color,16); checkBadges();
        if(collected>=STAGES[stageIdx].goal){
          /* pass15 Judge Tour pacing: hold Ashtami clear until the
             checklist is done, max +20s after goal, so judges can
             read/finish steps; normal game clears immediately */
          if(tour&&stageIdx===2&&!tourChecksDone()){
            if(tourGoalAt===null){ tourGoalAt=elapsed;
              floater(W/2,250,'👀 Finish the tour checks!','#6ae2ff',22); }
            if(elapsed-tourGoalAt<20){ updateHUD(); return; } }
          clearStage(); return; } }
      updateHUD(); } }
  items=items.filter(i=>!i.dead);
  for(const c of crowds){ c.wob+=dt*4; if(c.wave){c.ttl-=dt; if(c.ttl<=0)c.dead=true;} // slow-time also slows wave expiry
    c.x+=(c.vx+c.kx)*dt; c.y+=c.vy*dt+c.ky*dt+Math.sin(c.wob)*22*dt;
    c.kx*=Math.pow(.02,dt); c.ky*=Math.pow(.02,dt);
    if(c.wave){ if((c.x<-90&&c.vx+c.kx<0)||(c.x>W+90&&c.vx+c.kx>0))c.dead=true; } // direction-aware: incoming waves survive spawn
    else{ if(c.x<-70){c.x=W+60;c.y=160+Math.random()*(H-240);}
      if(c.x>W+70){c.x=-60;c.y=160+Math.random()*(H-240);} }
    if(c.y<140||c.y>H-60)c.vy*=-1;
    c.y=Math.max(178,Math.min(H-50,c.y));
    const d=Math.hypot(c.x-player.x,c.y-player.y);
    if(d<c.r+player.r-12&&invuln<=0&&danceSpin<=0&&!tourHoldActive()){  // forgiving hitbox; pass16 tour hold: goal already met, no heart loss/death while finishing checks
      if(shield>0){shield=0;invuln=1.6;floater(player.x,player.y-40,'🛡 Blocked!','#9be7ff');
        burst(player.x,player.y,'#9be7ff',20);chime(2);updateHUD();}
      else{ hearts--;stats.heartsLost++;stats.heartsLostStage++;
        invuln=1.8;combo=1;fever=Math.max(0,fever-35);
        if(!reducedMotion)shake=14; thud();burst(player.x,player.y,'#ff5e5e',22);
        floater(player.x,player.y-40,'💥 Crowd surge!','#ff8a8a'); updateHUD();
        if(hearts<=0){endGame(false);return;} } } }
  crowds=crowds.filter(c=>!c.dead);
  for(const r of rain){ r.y+=r.v*dt;r.x+=40*dt; if(r.y>H){r.y=90;r.x=Math.random()*W;} }
  for(const p of particles){p.life-=dt;p.x+=p.vx*dt;p.y+=p.vy*dt;
    if(p.smoke)p.r+=2.6*dt; else if(p.spark)p.vy+=170*dt; else p.vy+=260*dt;}
  particles=particles.filter(p=>p.life>0);
  for(const f of floaters){f.life-=dt;f.y-=42*dt;} floaters=floaters.filter(f=>f.life>0);
  shake=Math.max(0,shake-60*dt);
  updateHUD();
}

/* ---------- draw: detailed 2.5D canvas art (pass 7 visual overhaul) ----------
   Every figure is built from shaded, layered shapes — head with face and
   hair, torso with garment folds, two-segment arms with hands, animated
   legs and shoes, ground shadow — so nobody reads as a stick figure or
   a toy blob. All original, zero external assets. */
function shade(hex,amt){ const n=parseInt(hex.slice(1),16);
  const c=v=>Math.max(0,Math.min(255,v+amt));
  return `rgb(${c(n>>16)},${c(n>>8&255)},${c(n&255)})`; }
function gradV(x,y0,y1,c1,c2){ const g=ctx.createLinearGradient(x,y0,x,y1);
  g.addColorStop(0,c1);g.addColorStop(1,c2);return g; }
function ell(x,y,rx,ry,color){ ctx.fillStyle=color;ctx.beginPath();
  ctx.ellipse(x,y,rx,ry,0,0,7);ctx.fill(); }
function circ(x,y,r,color){ ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,r,0,7);ctx.fill(); }
/* tapered limb segment with round joints — arms/legs with real volume */
function limb(x1,y1,x2,y2,w1,w2,color){ const dx=x2-x1,dy=y2-y1,d=Math.hypot(dx,dy)||1,
  nx=-dy/d,ny=dx/d;
  ctx.fillStyle=color;ctx.beginPath();
  ctx.moveTo(x1+nx*w1/2,y1+ny*w1/2);ctx.lineTo(x2+nx*w2/2,y2+ny*w2/2);
  ctx.lineTo(x2-nx*w2/2,y2-ny*w2/2);ctx.lineTo(x1-nx*w1/2,y1-ny*w1/2);
  ctx.closePath();ctx.fill();
  circ(x1,y1,w1/2,color);circ(x2,y2,w2/2,color); }
function hand(x,y,r,skin){ circ(x,y,r,skin);
  ctx.strokeStyle=shade(skin,-38);ctx.lineWidth=1;
  ctx.beginPath();ctx.arc(x,y,r*.72,.4,2.4);ctx.stroke(); }

/* ---- one detailed person. o: {s height px, skin, main, accent, female,
   hair 0 short/1 bun/2 long/3 pagri, beard, step walk phase, armPose
   'walk'|'wave'|'phone'|'plate'|'keeper'|'dance', dir, t} ---- */
function drawPerson(x,y,o){ const s=o.s,u=s/100,dir=o.dir||1;
  ctx.save();ctx.translate(x,y);ctx.scale(dir,1);
  const step=o.step||0,sw=Math.sin(step),sw2=Math.sin(step+Math.PI);
  const bobY=(o.grounded?.35:1)*(-Math.abs(Math.sin(step))*2.2*u
    +(o.idle?Math.sin((o.t||0)*2.4)*1.6*u:0)); /* idle breathing; keeper stays planted */
  /* ground shadow (unflipped ellipse, depth cue) */
  ell(0,2,s*(o.grounded?.36:.30),5.5*u+2,o.grounded?'rgba(0,0,0,.58)':'rgba(0,0,0,.45)');
  ell(0,2,s*(o.grounded?.24:.20),3.6*u+1.4,o.grounded?'rgba(0,0,0,.48)':'rgba(0,0,0,.35)');
  ctx.translate(0,bobY);
  const hipY=-s*.46,shY=-s*.74,headR=s*.115,headY=shY-headR*1.02;
  const skin=o.skin,skinD=shade(skin,-34);
  /* legs: dhoti/pajama (male) or sari skirt (female), animated stride */
  if(o.female){
    const g=gradV(0,hipY,0,o.main,shade(o.main,-52));
    ctx.fillStyle=g;ctx.beginPath();
    ctx.moveTo(-s*.105,hipY);ctx.quadraticCurveTo(-s*.20,-s*.20,-s*.215,-2*u);
    ctx.lineTo(s*.215,-2*u);ctx.quadraticCurveTo(s*.20,-s*.20,s*.105,hipY);
    ctx.closePath();ctx.fill();
    ctx.strokeStyle=shade(o.main,-66);ctx.lineWidth=1.4*u;   /* pleats */
    for(let i=-2;i<=2;i++){ctx.beginPath();
      ctx.moveTo(i*s*.045,hipY+3*u);
      ctx.quadraticCurveTo(i*s*.075,-s*.22,i*s*.085+sw*3*u,-3*u);ctx.stroke();}
    ctx.fillStyle=o.accent;ctx.fillRect(-s*.215,-7*u,s*.43,4.6*u); /* hem border */
    ell(-s*.09+sw*s*.05,-1.5*u,s*.055,2.6*u,'#3a1c10');            /* sandals */
    ell(s*.09+sw2*s*.05,-1.5*u,s*.055,2.6*u,'#3a1c10');
  }else{
    const legC=o.leg||'#f3e5c8';
    limb(-s*.055,hipY,-s*.07+sw*s*.085,-s*.24,s*.105,s*.085,shade(legC,-16));
    limb(s*.055,hipY,s*.07+sw2*s*.085,-s*.24,s*.105,s*.085,legC);
    limb(-s*.07+sw*s*.085,-s*.24,-s*.075+sw*s*.13,-4*u,s*.08,s*.06,shade(legC,-26));
    limb(s*.07+sw2*s*.085,-s*.24,s*.075+sw2*s*.13,-4*u,s*.08,s*.06,shade(legC,-8));
    ctx.fillStyle=o.accent;                                        /* dhoti border */
    ctx.fillRect(-s*.115+sw*s*.13,-9*u,s*.09,3.4*u);
    ctx.fillRect(s*.03+sw2*s*.13,-9*u,s*.09,3.4*u);
    ell(-s*.06+sw*s*.13,-2*u,s*.062,3*u,'#4a2410');                /* shoes */
    ell(s*.09+sw2*s*.13,-2*u,s*.062,3*u,'#5c2e14');
  }
  /* torso: kurta / blouse+sari drape, gradient + folds + collar */
  const tg=gradV(0,shY,hipY,shade(o.main,26),shade(o.main,-44));
  ctx.fillStyle=tg;ctx.beginPath();
  ctx.moveTo(-s*.135,shY+4*u);
  ctx.quadraticCurveTo(-s*.15,-s*.58,-s*.125,hipY+6*u);
  ctx.lineTo(s*.125,hipY+6*u);
  ctx.quadraticCurveTo(s*.15,-s*.58,s*.135,shY+4*u);
  ctx.quadraticCurveTo(0,shY-5*u,-s*.135,shY+4*u);ctx.closePath();ctx.fill();
  ctx.strokeStyle='rgba(0,0,0,.28)';ctx.lineWidth=1.3*u;
  for(const fx of[-.07,-.025,.03,.08]){ctx.beginPath();            /* cloth folds */
    ctx.moveTo(fx*s,shY+9*u);
    ctx.quadraticCurveTo(fx*s+3*u,-s*.58,fx*s+1*u,hipY+3*u);ctx.stroke();}
  ctx.strokeStyle='rgba(255,255,255,.20)';
  ctx.beginPath();ctx.moveTo(-s*.10,shY+8*u);
  ctx.quadraticCurveTo(-s*.115,-s*.58,-s*.095,hipY+2*u);ctx.stroke();
  if(o.female){ /* sari pallu diagonal with gold edge */
    ctx.fillStyle=shade(o.accent,6);ctx.beginPath();
    ctx.moveTo(-s*.135,shY+6*u);ctx.lineTo(s*.10,hipY+4*u);
    ctx.lineTo(s*.135,hipY-6*u);ctx.lineTo(-s*.07,shY+2*u);ctx.closePath();ctx.fill();
    ctx.strokeStyle='#ffd76a';ctx.lineWidth=2*u;ctx.beginPath();
    ctx.moveTo(-s*.135,shY+6*u);ctx.lineTo(s*.10,hipY+4*u);ctx.stroke();
  }else{ /* kurta placket, buttons, collar, waist sash */
    ctx.strokeStyle=o.accent;ctx.lineWidth=2.2*u;ctx.beginPath();
    ctx.moveTo(0,shY+4*u);ctx.lineTo(0,-s*.56);ctx.stroke();
    ctx.fillStyle='#ffd76a';
    for(let i=0;i<3;i++)circ(0,shY+11*u+i*8*u,1.9*u,'#ffd76a');
    ctx.strokeStyle=o.accent;ctx.lineWidth=3*u;ctx.beginPath();
    ctx.moveTo(-s*.055,shY+2*u);ctx.quadraticCurveTo(0,shY+11*u,s*.055,shY+2*u);ctx.stroke();
    ctx.fillStyle=shade(o.accent,-10);ctx.fillRect(-s*.128,hipY-3*u,s*.256,6*u);
    ctx.fillStyle='#ffd76a';ctx.fillRect(-s*.128,hipY-3*u,s*.256,1.8*u);
  }
  /* arms by pose (two-segment, sleeves + skin forearms + hands) */
  const shL={x:-s*.125,y:shY+7*u},shR={x:s*.125,y:shY+7*u};
  const sleeve=shade(o.main,-18);
  function arm(sh,el,ha){ limb(sh.x,sh.y,el.x,el.y,s*.085,s*.07,sleeve);
    circ(el.x,el.y,s*.038,o.accent);
    limb(el.x,el.y,ha.x,ha.y,s*.062,s*.05,skin); hand(ha.x,ha.y,s*.042,skin); }
  const pose=o.armPose||'walk',tt=o.t||0;
  if(pose==='keeper'){ /* both arms forward holding the dhunuchi */
    const hx=s*.30,hy=-s*.52+Math.sin(tt*3)*1.6*u;
    arm(shL,{x:-s*.02,y:-s*.52},{x:hx-7*u,y:hy+3*u});
    arm(shR,{x:s*.20,y:-s*.60},{x:hx+6*u,y:hy+3*u});
    drawDhunuchi(hx,hy,u,tt,o.fever);
  }else if(pose==='dance'){ const w=Math.sin(tt*9)*s*.05;
    arm(shL,{x:-s*.24,y:shY-s*.10},{x:-s*.17,y:shY-s*.30+w});
    arm(shR,{x:s*.24,y:shY-s*.10},{x:s*.30,y:shY-s*.26-w});
    drawDhunuchi(s*.32,shY-s*.30-w,u,tt,o.fever);
  }else if(pose==='wave'){ arm(shL,{x:-s*.19,y:-s*.56},{x:-s*.16+sw*s*.04,y:-s*.40});
    arm(shR,{x:s*.22,y:shY-s*.06},{x:s*.20+Math.sin(tt*7)*s*.05,y:shY-s*.26}); }
  else if(pose==='phone'){ arm(shL,{x:-s*.19,y:-s*.56},{x:-s*.15+sw2*s*.04,y:-s*.41});
    arm(shR,{x:s*.20,y:-s*.58},{x:s*.13,y:shY-2*u});
    ctx.save();ctx.translate(s*.135,shY-8*u);ctx.rotate(-.25);
    ctx.fillStyle='#14141f';ctx.fillRect(-4.4*u,-8*u,8.8*u,16*u);
    ctx.fillStyle='#bfe8ff';ctx.fillRect(-3.4*u,-6.8*u,6.8*u,13.6*u);
    circ(0,-4*u,1.6*u,'#ffd76a');ctx.restore(); }
  else if(pose==='plate'){ arm(shL,{x:-s*.19,y:-s*.56},{x:-s*.15+sw*s*.04,y:-s*.40});
    arm(shR,{x:s*.20,y:-s*.57},{x:s*.24,y:-s*.50});
    ell(s*.27,-s*.515,s*.105,3.6*u,'#c9a227');ell(s*.27,-s*.525,s*.09,3*u,'#e8c65a');
    for(let i=0;i<5;i++)circ(s*.27+(i-2)*s*.038,-s*.545-Math.abs(i-2)*-1.4*u,3.6*u,
      i%2?'#ff9d2e':'#ffd76a'); }
  else{ arm(shL,{x:-s*.185,y:-s*.565},{x:-s*.155+sw2*s*.055,y:-s*.405});
    arm(shR,{x:s*.185,y:-s*.565},{x:s*.155+sw*s*.055,y:-s*.405}); }
  /* neck + head: face, ears, hair */
  ctx.fillStyle=skinD;ctx.fillRect(-s*.032,shY-7*u,s*.064,10*u);
  ell(-headR*.98,headY+2*u,headR*.20,headR*.30,skinD);
  ell(headR*.98,headY+2*u,headR*.20,headR*.30,skinD);
  const hg=ctx.createRadialGradient(-headR*.35,headY-headR*.4,headR*.2,0,headY,headR*1.25);
  hg.addColorStop(0,shade(skin,30));hg.addColorStop(1,skinD);
  ctx.fillStyle=hg;ctx.beginPath();ctx.ellipse(0,headY,headR*.88,headR,0,0,7);ctx.fill();
  if(o.beard){ ctx.fillStyle='#241610';ctx.beginPath();
    ctx.ellipse(0,headY+headR*.52,headR*.78,headR*.62,0,.15*Math.PI,.85*Math.PI);
    ctx.quadraticCurveTo(0,headY+headR*1.28,-headR*.78,headY+headR*.52);ctx.fill();
    ell(0,headY+headR*.52,headR*.34,headR*.20,skin); }
  /* eyes, brows, nose, smile, blush */
  ctx.strokeStyle='#2a1608';ctx.lineWidth=1.7*u;ctx.lineCap='round';
  ctx.beginPath();ctx.moveTo(-headR*.52,headY-headR*.30);
  ctx.quadraticCurveTo(-headR*.34,headY-headR*.42,-headR*.16,headY-headR*.30);
  ctx.moveTo(headR*.16,headY-headR*.30);
  ctx.quadraticCurveTo(headR*.34,headY-headR*.42,headR*.52,headY-headR*.30);ctx.stroke();
  ell(-headR*.34,headY-headR*.08,headR*.15,headR*.19,'#fff');
  ell(headR*.34,headY-headR*.08,headR*.15,headR*.19,'#fff');
  circ(-headR*.32,headY-headR*.06,headR*.085,'#241610');
  circ(headR*.36,headY-headR*.06,headR*.085,'#241610');
  circ(-headR*.29,headY-headR*.11,headR*.03,'#fff');
  circ(headR*.39,headY-headR*.11,headR*.03,'#fff');
  ctx.strokeStyle=skinD;ctx.lineWidth=1.5*u;ctx.beginPath();
  ctx.moveTo(headR*.03,headY+headR*.02);
  ctx.quadraticCurveTo(headR*.12,headY+headR*.26,0,headY+headR*.32);ctx.stroke();
  ctx.strokeStyle='#8e3b1e';ctx.lineWidth=2*u;ctx.beginPath();
  ctx.arc(0,headY+headR*.38,headR*.34,.18*Math.PI,.82*Math.PI);ctx.stroke();
  ell(-headR*.58,headY+headR*.30,headR*.20,headR*.12,'rgba(255,110,110,.35)');
  ell(headR*.58,headY+headR*.30,headR*.20,headR*.12,'rgba(255,110,110,.35)');
  if(o.female){ circ(0,headY-headR*.34,2.1*u,'#c21807');       /* bindi */
    circ(-headR*.98,headY+headR*.34,2*u,'#ffd76a');            /* earrings */
    circ(headR*.98,headY+headR*.34,2*u,'#ffd76a');
    ctx.strokeStyle='#ffd76a';ctx.lineWidth=1.8*u;ctx.beginPath();
    ctx.arc(0,shY+3*u,s*.052,.15*Math.PI,.85*Math.PI);ctx.stroke(); }
  /* hair styles */
  const hair='#1d110a';
  if(o.hair===3){ /* pagri turban */
    ell(0,headY-headR*.72,headR*1.02,headR*.62,o.accent);
    ell(0,headY-headR*.92,headR*.78,headR*.5,shade(o.accent,24));
    ctx.strokeStyle=shade(o.accent,-44);ctx.lineWidth=1.6*u;
    for(let i=-1;i<=1;i++){ctx.beginPath();
      ctx.arc(i*headR*.3,headY-headR*.66,headR*.55,Math.PI*1.08,Math.PI*1.92);ctx.stroke();}
    circ(headR*.55,headY-headR*.95,3*u,'#ffd76a');
  }else{
    ctx.fillStyle=hair;ctx.beginPath();
    ctx.ellipse(0,headY-headR*.34,headR*.92,headR*.78,0,Math.PI*.98,Math.PI*2.02);
    ctx.quadraticCurveTo(headR*.6,headY-headR*.62,0,headY-headR*.55);
    ctx.quadraticCurveTo(-headR*.6,headY-headR*.62,-headR*.92,headY-headR*.34);
    ctx.closePath();ctx.fill();
    ctx.strokeStyle='rgba(255,220,170,.35)';ctx.lineWidth=1.4*u;ctx.beginPath();
    ctx.arc(-headR*.18,headY-headR*.52,headR*.55,Math.PI*1.15,Math.PI*1.62);ctx.stroke();
    if(o.hair===1){ circ(headR*.72,headY-headR*.78,headR*.40,hair);   /* bun */
      circ(headR*.72,headY-headR*.78,headR*.40,'rgba(0,0,0,0)');
      for(let i=0;i<5;i++)circ(headR*.72+Math.cos(i/5*6.28)*headR*.4,
        headY-headR*.78+Math.sin(i/5*6.28)*headR*.4,2.2*u,i%2?'#ffd76a':'#ff9d2e'); }
    if(o.hair===2){ ctx.fillStyle=hair;                                /* long hair */
      ctx.beginPath();ctx.moveTo(-headR*.9,headY-headR*.4);
      ctx.quadraticCurveTo(-headR*1.12,headY+headR*1.5,-headR*.72,headY+headR*2.1);
      ctx.lineTo(-headR*.42,headY+headR*.4);ctx.closePath();ctx.fill();
      ctx.beginPath();ctx.moveTo(headR*.9,headY-headR*.4);
      ctx.quadraticCurveTo(headR*1.12,headY+headR*1.5,headR*.72,headY+headR*2.1);
      ctx.lineTo(headR*.42,headY+headR*.4);ctx.closePath();ctx.fill(); }
  }
  if(o.rim){ /* golden rim light: keeper pops out of the crowd */
    ctx.strokeStyle='rgba(255,230,120,.9)';ctx.lineWidth=2.4*u;ctx.lineCap='round';
    ctx.beginPath();ctx.arc(0,headY,headR*1.02,Math.PI*1.05,Math.PI*1.95);ctx.stroke();
    ctx.beginPath();ctx.moveTo(-s*.145,shY+6*u);
    ctx.quadraticCurveTo(-s*.165,-s*.58,-s*.135,hipY+4*u);ctx.stroke();
    ctx.beginPath();ctx.moveTo(s*.145,shY+6*u);
    ctx.quadraticCurveTo(s*.165,-s*.58,s*.135,hipY+4*u);ctx.stroke(); }
  ctx.restore(); }

/* smoking dhunuchi: clay bowl, stem, glowing coals, flame, smoke curls */
function drawDhunuchi(x,y,u,t,fever){ ctx.save();ctx.translate(x,y);
  const fl=1+Math.sin(t*11)*.16;
  const g=ctx.createRadialGradient(0,-9*u,2,0,-9*u,(fever?52:38)*u);
  g.addColorStop(0,fever?'rgba(255,150,40,.75)':'rgba(255,190,80,.6)');
  g.addColorStop(1,'rgba(255,150,40,0)');
  ctx.fillStyle=g;ctx.beginPath();ctx.arc(0,-9*u,(fever?52:38)*u,0,7);ctx.fill();
  ctx.strokeStyle='rgba(230,220,255,.38)';ctx.lineWidth=2.8*u;ctx.lineCap='round';
  for(let i=0;i<2;i++){ctx.beginPath();                              /* smoke curls */
    const ph=t*2.2+i*2.4;
    ctx.moveTo((i?4:-3)*u,-16*u);
    ctx.bezierCurveTo(Math.sin(ph)*10*u,-24*u,Math.cos(ph)*13*u,-31*u,
      Math.sin(ph+1.4)*11*u,-38*u);ctx.stroke();}
  limb(0,4*u,0,15*u,4.6*u,3.4*u,'#7a3c14');                          /* stem */
  ell(0,16*u,8*u,2.8*u,'#5c2a0c');                                   /* foot */
  const bg=gradV(0,-8*u,6*u,'#c96a2e','#7a3410');                    /* bowl */
  ctx.fillStyle=bg;ctx.beginPath();
  ctx.moveTo(-13*u,-7*u);ctx.quadraticCurveTo(-11*u,5*u,0,6*u);
  ctx.quadraticCurveTo(11*u,5*u,13*u,-7*u);ctx.closePath();ctx.fill();
  ell(0,-7*u,13*u,3.6*u,'#e08a44');ell(0,-7.6*u,10.6*u,2.8*u,'#3a1c08');
  for(let i=0;i<6;i++)circ((i-2.5)*3.6*u,-8*u-(i%2)*1.6*u,2*u,      /* embers */
    i%2?'#ffb03a':'#ff6a1a');
  ctx.fillStyle='#ff8a1a';ctx.beginPath();                           /* flame */
  ctx.moveTo(-4.6*u,-8*u);ctx.quadraticCurveTo(-3*u,-20*u*fl,0,-27*u*fl);
  ctx.quadraticCurveTo(3.4*u,-19*u*fl,4.6*u,-8*u);
  ctx.quadraticCurveTo(0,-5*u,-4.6*u,-8*u);ctx.fill();
  ctx.fillStyle='#ffd76a';ctx.beginPath();
  ctx.moveTo(-2.4*u,-8*u);ctx.quadraticCurveTo(0,-17*u*fl,2.4*u,-8*u);
  ctx.quadraticCurveTo(0,-6*u,-2.4*u,-8*u);ctx.fill();
  ctx.restore(); }

/* ---- Durga idol: chalchitra arch, ten arms with weapons, jewellery,
   pleated sari, tall mukut, detailed lion vahana on a platform ---- */
function drawIdol(cx,cy){ ctx.save();ctx.translate(cx,cy);ctx.scale(.84,.84);
  const glow=ctx.createRadialGradient(0,-10,10,0,-10,150);
  glow.addColorStop(0,'rgba(255,205,90,.5)');glow.addColorStop(1,'rgba(255,205,90,0)');
  ctx.fillStyle=glow;ctx.beginPath();ctx.arc(0,-10,150,0,7);ctx.fill();
  /* chalchitra: scalloped halo arch with peacock-feather dots */
  for(let ring=0;ring<2;ring++){ const R=104-ring*13;
    ctx.strokeStyle=ring?'#e8b23a':'#b8860b';ctx.lineWidth=ring?3:5;
    ctx.beginPath();ctx.arc(0,26,R,Math.PI*.96,Math.PI*2.04);ctx.stroke();
    for(let i=0;i<=16;i++){const a=Math.PI+(i/16)*Math.PI;
      const px=Math.cos(a)*R,py=26+Math.sin(a)*R;
      circ(px,py,ring?3.4:5,i%3===0?'#ff5e8a':(i%3===1?'#ffd76a':'#3ec6a7'));
      circ(px,py,1.6,'#fff3c9');} }
  circ(0,-92,10,'#ffd76a');circ(0,-92,5.4,'#c21807');circ(0,-92,2.2,'#fff3c9');
  /* ten arms fanned, each hand holding a weapon/emblem */
  const skin='#f6cf9e',skinD='#d9a568';
  const weapons=['trishul','chakra','sword','bow','lotus'];
  for(let side=-1;side<=1;side+=2)for(let i=0;i<5;i++){
    const sx=side*17,sy=-34+i*11,hx=side*(62+i*9),hy=-72+i*24;
    /* curved fan arms: one smooth quadratic sweep shoulder→hand,
       bowing outward, instead of two straight stick segments */
    ctx.strokeStyle=skinD;ctx.lineWidth=10.5;ctx.lineCap='round';
    ctx.beginPath();ctx.moveTo(sx,sy);
    ctx.quadraticCurveTo(side*(52+i*5),sy-22+i*8,hx,hy);ctx.stroke();
    ctx.strokeStyle=skin;ctx.lineWidth=7.5;
    ctx.beginPath();ctx.moveTo(side*38,sy-12+i*6);
    ctx.quadraticCurveTo(side*(56+i*5),sy-20+i*8,hx,hy);ctx.stroke();
    circ(side*44,sy-14+i*7,6,'#ffd76a');               /* armlet */
    hand(hx,hy,6,skin);
    ctx.save();ctx.translate(hx,hy);ctx.scale(side,1);
    ctx.strokeStyle='#e8e8f0';ctx.fillStyle='#ffd76a';ctx.lineWidth=2.6;ctx.lineCap='round';
    const w=weapons[i];
    if(w==='trishul'){ctx.beginPath();ctx.moveTo(0,16);ctx.lineTo(0,-24);
      ctx.moveTo(-7,-12);ctx.quadraticCurveTo(-7,-26,0,-28);
      ctx.quadraticCurveTo(7,-26,7,-12);ctx.stroke();}
    else if(w==='chakra'){ctx.beginPath();ctx.arc(0,-12,11,0,7);ctx.stroke();
      for(let k=0;k<8;k++){const a=k/8*6.28;ctx.beginPath();
        ctx.moveTo(Math.cos(a)*11,-12+Math.sin(a)*11);
        ctx.lineTo(Math.cos(a)*15,-12+Math.sin(a)*15);ctx.stroke();}
      circ(0,-12,3,'#ff5e8a');}
    else if(w==='sword'){ctx.beginPath();ctx.moveTo(0,8);ctx.lineTo(9,-26);
      ctx.lineTo(13,-24);ctx.lineTo(4,10);ctx.closePath();
      ctx.fillStyle='#dfe6f2';ctx.fill();ctx.fillStyle='#8e1400';
      ctx.fillRect(-5,7,11,4);}
    else if(w==='bow'){ctx.beginPath();ctx.arc(-4,-8,20,-1.15,1.15);ctx.stroke();
      ctx.strokeStyle='#fff';ctx.lineWidth=1.2;ctx.beginPath();
      ctx.moveTo(6.6,-25.4);ctx.lineTo(6.6,9.4);ctx.stroke();}
    else{for(let k=-2;k<=2;k++){ctx.save();ctx.rotate(k*.42);
      ell(0,-14,4.6,9,k%2?'#ff8ab0':'#ffb3d1');ctx.restore();}
      ctx.strokeStyle='#3e9e4f';ctx.beginPath();ctx.moveTo(0,2);ctx.lineTo(0,-6);ctx.stroke();}
    ctx.restore(); }
  /* sari body with pleats + gold border, blouse, necklaces */
  const sg=gradV(0,-44,86,'#d42a12','#7a0e00');
  ctx.fillStyle=sg;ctx.beginPath();
  ctx.moveTo(-24,-42);ctx.quadraticCurveTo(-34,10,-40,84);
  ctx.lineTo(40,84);ctx.quadraticCurveTo(34,10,24,-42);
  ctx.quadraticCurveTo(0,-52,-24,-42);ctx.closePath();ctx.fill();
  ctx.strokeStyle='rgba(60,0,0,.45)';ctx.lineWidth=2;
  for(let i=-3;i<=3;i++){ctx.beginPath();ctx.moveTo(i*7,-30);
    ctx.quadraticCurveTo(i*10,26,i*11.5,82);ctx.stroke();}
  ctx.strokeStyle='#ffd76a';ctx.lineWidth=4;ctx.beginPath();
  ctx.moveTo(-40,80);ctx.quadraticCurveTo(0,90,40,80);ctx.stroke();
  ctx.fillStyle='#f2a81c';ctx.beginPath();               /* gold sash */
  ctx.moveTo(-25,-40);ctx.lineTo(30,44);ctx.lineTo(38,32);ctx.lineTo(-14,-46);
  ctx.closePath();ctx.fill();
  ctx.strokeStyle='#ffd76a';ctx.lineWidth=2.6;
  for(const r of[15,21,27]){ctx.beginPath();
    ctx.arc(0,-46,r,.22*Math.PI,.78*Math.PI);ctx.stroke();}
  circ(0,-24,4.4,'#ff5e8a');circ(0,-24,2,'#fff3c9');
  /* head: serene face, long hair, tall mukut */
  ctx.fillStyle='#1d110a';ctx.beginPath();
  ctx.moveTo(-19,-58);ctx.quadraticCurveTo(-27,-6,-20,26);ctx.lineTo(-9,-20);
  ctx.closePath();ctx.fill();ctx.beginPath();
  ctx.moveTo(19,-58);ctx.quadraticCurveTo(27,-6,20,26);ctx.lineTo(9,-20);
  ctx.closePath();ctx.fill();
  const hg=ctx.createRadialGradient(-6,-72,4,0,-62,26);
  hg.addColorStop(0,'#ffe3ba');hg.addColorStop(1,skinD);
  ctx.fillStyle=hg;ctx.beginPath();ctx.ellipse(0,-62,17,21,0,0,7);ctx.fill();
  ctx.strokeStyle='#5c2a10';ctx.lineWidth=2;ctx.lineCap='round';
  ctx.beginPath();ctx.moveTo(-12,-72);ctx.quadraticCurveTo(-7,-76,-2,-72);
  ctx.moveTo(2,-72);ctx.quadraticCurveTo(7,-76,12,-72);ctx.stroke();
  for(const ex of[-7,7]){ ell(ex,-66,4.4,3,'#fff');circ(ex,-66,2.2,'#241610');
    ctx.strokeStyle='#241610';ctx.lineWidth=1.6;ctx.beginPath();
    ctx.arc(ex,-67.5,4.6,Math.PI*1.08,Math.PI*1.92);ctx.stroke(); }
  ell(0,-79,2.6,4.4,'#c21807');                          /* third eye */
  ctx.strokeStyle='#b98a52';ctx.lineWidth=1.8;ctx.beginPath();
  ctx.moveTo(1,-63);ctx.quadraticCurveTo(3,-57,0,-55);ctx.stroke();
  ctx.strokeStyle='#a83a1e';ctx.lineWidth=2.6;ctx.beginPath();
  ctx.arc(0,-52,6,.2*Math.PI,.8*Math.PI);ctx.stroke();
  ell(-11,-57,4,2.6,'rgba(255,110,110,.4)');ell(11,-57,4,2.6,'rgba(255,110,110,.4)');
  circ(-18,-54,3,'#ffd76a');circ(18,-54,3,'#ffd76a');    /* earrings */
  const mg=gradV(0,-124,-78,'#ffe27a','#c98a12');        /* mukut */
  ctx.fillStyle=mg;ctx.beginPath();
  ctx.moveTo(-17,-78);ctx.lineTo(-13,-104);ctx.lineTo(-6,-88);
  ctx.lineTo(0,-126);ctx.lineTo(6,-88);ctx.lineTo(13,-104);ctx.lineTo(17,-78);
  ctx.quadraticCurveTo(0,-70,-17,-78);ctx.closePath();ctx.fill();
  ctx.strokeStyle='#8e5a00';ctx.lineWidth=1.6;ctx.stroke();
  circ(0,-96,4.6,'#ff5e8a');circ(-10,-88,3,'#3ec6a7');circ(10,-88,3,'#3ec6a7');
  circ(0,-114,3.2,'#fff3c9');
  /* lion vahana: mane, body, paws, tail */
  ctx.save();ctx.translate(-58,66);
  ctx.strokeStyle='#b96a12';ctx.lineWidth=5;ctx.lineCap='round';
  ctx.beginPath();ctx.moveTo(26,2);ctx.quadraticCurveTo(44,-8,40,-26);ctx.stroke();
  circ(40,-28,5,'#8e4d08');
  ell(2,6,30,15,'#d98e2b');ell(2,1,28,12,'#e8a83e');
  limb(-18,14,-20,28,10,8,'#c97e1e');limb(16,14,18,28,10,8,'#c97e1e');
  ell(-21,30,8,4,'#a86410');ell(19,30,8,4,'#a86410');
  for(let i=0;i<12;i++){const a=i/12*6.28;               /* mane spikes */
    ctx.fillStyle=i%2?'#a86410':'#c97e1e';ctx.beginPath();
    ctx.moveTo(-26+Math.cos(a)*13,-8+Math.sin(a)*13);
    ctx.lineTo(-26+Math.cos(a+.26)*21,-8+Math.sin(a+.26)*21);
    ctx.lineTo(-26+Math.cos(a+.52)*13,-8+Math.sin(a+.52)*13);
    ctx.closePath();ctx.fill();}
  circ(-26,-8,13,'#f2c79b');
  circ(-30,-11,2,'#241610');circ(-21,-11,2,'#241610');
  ell(-26,-3,4.6,3.2,'#fff3e0');circ(-26,-5.4,2,'#8e3b1e');
  ctx.strokeStyle='#8e3b1e';ctx.lineWidth=1.6;ctx.beginPath();
  ctx.arc(-26,-2,3.4,.15*Math.PI,.85*Math.PI);ctx.stroke();
  ctx.restore();
  /* platform steps + marigold offerings */
  ctx.fillStyle='#4a1458';ctx.fillRect(-96,88,192,10);
  ctx.fillStyle='#5c1a6e';ctx.fillRect(-108,98,216,10);
  ctx.fillStyle='#ffd76a';ctx.fillRect(-96,88,192,2.4);
  for(let i=0;i<9;i++)circ(-72+i*18,84,4.6,i%2?'#ff9d2e':'#ffd76a');
  ctx.restore(); }

/* ---- offerings drawn as shaded objects, never emoji ---- */
function drawItem(it,y,t){ ctx.save();ctx.translate(it.x,y);
  ell(0,17,15,4,'rgba(0,0,0,.4)');
  const g=ctx.createRadialGradient(0,0,2,0,0,36);
  g.addColorStop(0,it.color+'b8');g.addColorStop(1,it.color+'00');
  ctx.fillStyle=g;ctx.beginPath();ctx.arc(0,0,36,0,7);ctx.fill();
  if(it.power&&it.ttl<3&&Math.floor(it.ttl*4)%2===0)ctx.globalAlpha=.35;
  if(it.kind==='light'){ const fl=1+Math.sin(t*10+it.bob)*.18;   /* clay diya */
    ctx.fillStyle=gradV(0,-2,14,'#d97c36','#8e4212');ctx.beginPath();
    ctx.moveTo(-17,-3);ctx.quadraticCurveTo(-14,12,0,13);
    ctx.quadraticCurveTo(14,12,17,-3);ctx.closePath();ctx.fill();
    ell(0,-3,17,4.6,'#f0a04e');ell(0,-3.8,13.6,3.4,'#5c2a08');
    ctx.fillStyle='#ff8a1a';ctx.beginPath();
    ctx.moveTo(-5,-4);ctx.quadraticCurveTo(-3,-19*fl,0,-26*fl);
    ctx.quadraticCurveTo(3.6,-18*fl,5,-4);ctx.quadraticCurveTo(0,-1,-5,-4);ctx.fill();
    ctx.fillStyle='#ffe9a8';ctx.beginPath();
    ctx.moveTo(-2.6,-4);ctx.quadraticCurveTo(0,-15*fl,2.6,-4);
    ctx.quadraticCurveTo(0,-2,-2.6,-4);ctx.fill();
  }else if(it.kind==='sweet'){                                     /* sandesh plate */
    ell(0,9,19,5.4,'#b8860b');ell(0,7.6,17,4.6,'#e8c65a');
    for(const[px,py,c]of[[-8,2,'#fff3e0'],[8,2,'#ffd9ec'],[0,-4,'#fff8ec']]){
      ell(px,py,8.6,7.4,c);ell(px-2.6,py-2.6,3.4,2.4,'rgba(255,255,255,.85)');
      circ(px,py-6.4,2.2,'#c21807');}
  }else if(it.kind==='flower'){                                    /* marigold */
    ctx.strokeStyle='#3e9e4f';ctx.lineWidth=3;ctx.beginPath();
    ctx.moveTo(0,16);ctx.quadraticCurveTo(3,8,0,2);ctx.stroke();
    ell(-6,11,6,2.8,'#3e9e4f');ell(6,13,6,2.8,'#2e7d3c');
    for(let ring=0;ring<3;ring++){const n=10-ring*2,R=13-ring*4;
      for(let i=0;i<n;i++){const a=i/n*6.28+ring*.5;
        ell(Math.cos(a)*R*.72,-4+Math.sin(a)*R*.72,R*.42,R*.30,
          ring===2?'#ffd76a':(i%2?'#ff9d2e':'#ffb03a'));}}
    circ(0,-4,4.6,'#e06a00');
  }else if(it.kind==='conch'){                                     /* shankha conch shell */
    ctx.save();ctx.rotate(-.5);
    ctx.fillStyle=gradV(0,-16,16,'#ffffff','#cfd8dc');ctx.beginPath();
    ctx.moveTo(-4,-17);ctx.quadraticCurveTo(15,-14,16,1);
    ctx.quadraticCurveTo(16,15,2,16);ctx.quadraticCurveTo(-13,16,-14,4);
    ctx.quadraticCurveTo(-15,-7,-4,-17);ctx.closePath();ctx.fill();
    ctx.strokeStyle='rgba(90,110,130,.55)';ctx.lineWidth=1.8;ctx.stroke();
    for(let i=0;i<3;i++){ctx.beginPath();
      ctx.arc(1,1,11-i*3.4,-.6,2.4);ctx.strokeStyle=i?'rgba(120,150,175,.5)':'#8fb6c9';ctx.stroke();}
    ell(3,2,4.6,6.4,'#f6c9d8');ell(3,2,2.2,3.6,'#c97b9a');
    ctx.fillStyle='#fff';ctx.beginPath();
    ctx.moveTo(-4,-17);ctx.lineTo(-9,-23);ctx.lineTo(1,-19);ctx.closePath();ctx.fill();
    ctx.restore();
    circ(11,-13,2.4,'#ffe9a8');circ(-13,-9,1.8,'#b6f2ff');
  }else if(it.kind==='shield'){ ctx.fillStyle=gradV(0,-16,16,'#bfe8ff','#3a7bd5');
    ctx.beginPath();ctx.moveTo(0,-17);ctx.lineTo(14,-11);
    ctx.quadraticCurveTo(14,8,0,17);ctx.quadraticCurveTo(-14,8,-14,-11);
    ctx.closePath();ctx.fill();ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.stroke();
    ctx.fillStyle='#ffd76a';ctx.beginPath();
    ctx.moveTo(0,-9);ctx.lineTo(3,-2);ctx.lineTo(10,-2);ctx.lineTo(4.6,2.4);
    ctx.lineTo(6.4,9);ctx.lineTo(0,5);ctx.lineTo(-6.4,9);ctx.lineTo(-4.6,2.4);
    ctx.lineTo(-10,-2);ctx.lineTo(-3,-2);ctx.closePath();ctx.fill();
  }else if(it.kind==='magnet'){ ctx.lineWidth=11;ctx.lineCap='butt';
    ctx.strokeStyle='#d42a12';ctx.beginPath();ctx.arc(0,-2,11,Math.PI,0);ctx.stroke();
    ctx.strokeStyle='#e8e8f0';ctx.beginPath();
    ctx.moveTo(-11,-2);ctx.lineTo(-11,10);ctx.moveTo(11,-2);ctx.lineTo(11,10);ctx.stroke();
    ctx.strokeStyle='rgba(255,255,255,.5)';ctx.lineWidth=3;ctx.beginPath();
    ctx.arc(0,-2,11,Math.PI*1.15,Math.PI*1.55);ctx.stroke();
  }else{ ctx.strokeStyle='#ffd76a';ctx.lineWidth=3.4;             /* hourglass */
    ctx.beginPath();ctx.moveTo(-10,-15);ctx.lineTo(10,-15);ctx.lineTo(-10,15);
    ctx.lineTo(10,15);ctx.closePath();ctx.stroke();
    ctx.fillStyle='#ffb03a';ctx.beginPath();
    ctx.moveTo(-6,-12);ctx.lineTo(6,-12);ctx.lineTo(0,-1);ctx.closePath();ctx.fill();
    ctx.beginPath();ctx.moveTo(-7,13);ctx.quadraticCurveTo(0,4,7,13);
    ctx.closePath();ctx.fill(); }
  ctx.globalAlpha=1;ctx.restore(); }

const SKINS=['#f2c79b','#e0aa72','#c98a52','#a86a38','#8a5426'];
/* crowd wears cooler colours only (blues/purples/teals/greens) so the
   keeper's red-and-gold kurta is unmistakable at a glance */
const OUTFITS=[['#1565c0','#9be7ff'],['#7b1fa2','#d1b3ff'],['#00838f','#b6ffb0'],
  ['#2e7d32','#c8e6c9'],['#283593','#9be7ff'],['#5e35b1','#b39ddb'],
  ['#00695c','#a7ffeb'],['#4527a0','#d1b3ff'],['#0277bd','#b3e5fc'],
  ['#33691e','#dcedc8'],['#4a148c','#b39ddb'],['#006064','#84ffff']];
function crowdLook(c){ const seed=Math.floor(c.hue*7)%997;
  const female=seed%5<2,oc=OUTFITS[seed%OUTFITS.length];
  return{skin:SKINS[seed%SKINS.length],main:oc[0],accent:oc[1],female,
    hair:female?(seed%2?1:2):(seed%7===0?3:0),beard:!female&&seed%4===0,
    leg:seed%3===0?'#e8dcc0':'#f7efdb',
    armPose:['walk','wave','phone','plate'][seed%4]}; }

function shapeOutline(x,y,r,shape,color){ ctx.save();ctx.strokeStyle=color;ctx.lineWidth=3;
  ctx.beginPath();
  if(shape==='circle')ctx.arc(x,y,r,0,7);
  else if(shape==='triangle'){ctx.moveTo(x,y-r);ctx.lineTo(x+r,y+r*.85);ctx.lineTo(x-r,y+r*.85);ctx.closePath();}
  else if(shape==='square')ctx.rect(x-r*.85,y-r*.85,r*1.7,r*1.7);
  else if(shape==='diamond'){ctx.moveTo(x,y-r);ctx.lineTo(x+r*.8,y);ctx.lineTo(x,y+r);ctx.lineTo(x-r*.8,y);ctx.closePath();}
  else if(shape==='star'){for(let i=0;i<10;i++){const a=-Math.PI/2+i*Math.PI/5,rr=i%2?r*.48:r;
      const px=x+Math.cos(a)*rr,py=y+Math.sin(a)*rr;i?ctx.lineTo(px,py):ctx.moveTo(px,py);}ctx.closePath();}
  else{const n=shape==='hexagon'?6:5; /* pentagon / hexagon */
    for(let i=0;i<n;i++){const a=-Math.PI/2+i/n*Math.PI*2;
      const px=x+Math.cos(a)*r,py=y+Math.sin(a)*r;i?ctx.lineTo(px,py):ctx.moveTo(px,py);}ctx.closePath();}
  ctx.stroke();ctx.restore(); }
const GRAD={};
(function buildGradients(){
  const sky=ctx.createLinearGradient(0,0,0,H);
  sky.addColorStop(0,'#160838');sky.addColorStop(.5,'#34105e');sky.addColorStop(1,'#57184a');
  GRAD.sky=sky;
  const skyF=ctx.createLinearGradient(0,0,0,H);
  skyF.addColorStop(0,'#2a0b45');skyF.addColorStop(.5,'#3a1466');skyF.addColorStop(1,'#5c1a4d');
  GRAD.skyFever=skyF;
  const st=ctx.createLinearGradient(0,206,0,H);
  st.addColorStop(0,'#3d1660');st.addColorStop(.45,'#2a0f4a');st.addColorStop(1,'#15052e');
  GRAD.street=st;
  const vg=ctx.createRadialGradient(W/2,H/2,H*.44,W/2,H/2,H*.98);
  vg.addColorStop(0,'#00000000');vg.addColorStop(1,'#05010fa8');
  GRAD.vignette=vg;
})();
let bgCanvas=null; /* pre-rendered static scene: premium art, 60fps */
function fitCanvas(){ bgCanvas=null; DPR=Math.min(1.5,window.devicePixelRatio||1);
  cv.width=Math.round(W*DPR); cv.height=Math.round(H*DPR); }
addEventListener('resize',fitCanvas); fitCanvas();

/* pandal facade: pillars, scalloped arch, curtains, chandelier, banners */
function drawPandal(t){ const px=parallax*-26;
  ctx.save();ctx.translate(px,0);
  /* side buildings with lit windows + rooftop water tanks */
  for(const[bx,bw,bh]of[[6,150,168],[804,150,178],[150,96,120],[714,96,112]]){
    ctx.fillStyle=gradV(0,206-bh,206,'#241047','#170736');
    ctx.fillRect(bx,206-bh,bw,bh);
    ctx.fillStyle='#12042a';ctx.fillRect(bx-4,202-bh,bw+8,7);
    ell(bx+bw*.72,196-bh,15,7,'#1c0a3d');ctx.fillRect(bx+bw*.72-13,196-bh,26,9);
    for(let wy=0;wy<Math.floor(bh/30);wy++)for(let wx=0;wx<Math.floor(bw/30);wx++){
      const lit=(wx*7+wy*13+bx)%4!==0;
      ctx.fillStyle=lit?'rgba(255,205,110,.78)':'rgba(120,100,180,.35)';
      ctx.fillRect(bx+12+wx*30,218-bh+wy*30,13,17);
      ctx.fillStyle='rgba(0,0,0,.35)';ctx.fillRect(bx+18+wx*30,218-bh+wy*30,1.6,17);} }
  /* facade */
  ctx.fillStyle=gradV(0,20,212,'#4a1458','#2a0a40');ctx.fillRect(288,34,384,178);
  ctx.fillStyle='#5c1a6e';ctx.beginPath();                    /* pediment */
  ctx.moveTo(272,40);ctx.lineTo(480,-16);ctx.lineTo(688,40);ctx.closePath();ctx.fill();
  ctx.strokeStyle='#ffd76a';ctx.lineWidth=3;ctx.beginPath();
  ctx.moveTo(272,40);ctx.lineTo(480,-16);ctx.lineTo(688,40);ctx.stroke();
  circ(480,14,11,'#ffd76a');circ(480,14,6,'#c21807');
  for(let i=0;i<=18;i++){const x=288+i*(384/18);              /* roof bulbs */
    circ(x,38-Math.sin(i/18*Math.PI)*30,3.6,i%2?'#ff5e8a':'#ffd76a');}
  /* scalloped arch opening */
  ctx.fillStyle='#160430';ctx.beginPath();
  ctx.moveTo(356,212);ctx.lineTo(356,110);
  for(let i=0;i<7;i++){const x0=356+i*(248/7);
    ctx.arc(x0+248/14,110,248/14,Math.PI,0);}
  ctx.lineTo(604,212);ctx.closePath();ctx.fill();
  ctx.strokeStyle='#e8b23a';ctx.lineWidth=4;ctx.beginPath();
  ctx.moveTo(356,212);ctx.lineTo(356,110);
  for(let i=0;i<7;i++){const x0=356+i*(248/7);
    ctx.arc(x0+248/14,110,248/14,Math.PI,0);}
  ctx.lineTo(604,212);ctx.stroke();
  /* curtains tied back */
  for(const side of[-1,1]){ const cx0=480+side*124;
    const cg=gradV(0,84,212,'#a8122e','#5c0818');
    ctx.fillStyle=cg;ctx.beginPath();
    ctx.moveTo(cx0,86);ctx.quadraticCurveTo(cx0-side*34,140,cx0-side*16,212);
    ctx.lineTo(cx0+side*8,212);ctx.quadraticCurveTo(cx0-side*6,150,cx0+side*10,92);
    ctx.closePath();ctx.fill();
    ctx.strokeStyle='rgba(0,0,0,.4)';ctx.lineWidth=2;
    for(let i=1;i<4;i++){ctx.beginPath();
      ctx.moveTo(cx0-side*i*7,92+i*4);
      ctx.quadraticCurveTo(cx0-side*(20-i*3),150,cx0-side*(12-i*2),208);ctx.stroke();}
    ctx.strokeStyle='#ffd76a';ctx.lineWidth=3;ctx.beginPath();
    ctx.moveTo(cx0-side*22,158);ctx.quadraticCurveTo(cx0,166,cx0+side*4,156);ctx.stroke(); }
  /* pillars with capitals + bases */
  for(const pxp of[306,338,622,654]){
    const pg=ctx.createLinearGradient(pxp,0,pxp+20,0);
    pg.addColorStop(0,'#a8843e');pg.addColorStop(.45,'#f2e2b0');pg.addColorStop(1,'#8e6c2a');
    ctx.fillStyle=pg;ctx.fillRect(pxp,58,20,154);
    ctx.fillStyle='#c21807';ctx.fillRect(pxp-3,50,26,12);ctx.fillRect(pxp-3,200,26,12);
    ctx.fillStyle='#ffd76a';ctx.fillRect(pxp-3,60,26,3);ctx.fillRect(pxp-3,198,26,3);
    ctx.strokeStyle='rgba(90,60,10,.5)';ctx.lineWidth=1.6;
    for(let i=1;i<4;i++){ctx.beginPath();ctx.moveTo(pxp+i*5,64);ctx.lineTo(pxp+i*5,198);ctx.stroke();} }
  /* side banners */
  for(const[bx,c1]of[[252,'#c21807'],[682,'#1565c0']]){
    ctx.fillStyle=c1;ctx.beginPath();ctx.moveTo(bx,66);ctx.lineTo(bx+26,66);
    ctx.lineTo(bx+26,150);ctx.lineTo(bx+13,138);ctx.lineTo(bx,150);ctx.closePath();ctx.fill();
    ctx.strokeStyle='#ffd76a';ctx.lineWidth=2;ctx.stroke();
    circ(bx+13,92,7,'#ffd76a');circ(bx+13,92,3.6,c1);
    ctx.fillStyle='#ffd76a';ctx.fillRect(bx+5,112,16,3);ctx.fillRect(bx+5,120,16,3); }
  /* chandelier */
  ctx.strokeStyle='#c9a227';ctx.lineWidth=2;ctx.beginPath();
  ctx.moveTo(480,64);ctx.lineTo(480,86);ctx.stroke();
  ell(480,96,34,8,'rgba(255,215,106,.28)');
  for(let i=-3;i<=3;i++){const lx=480+i*11,ly=92+Math.abs(i)*2.6;
    circ(lx,ly,3.4,'#ffe9a8');circ(lx,ly,6.4,'rgba(255,205,90,.30)');}
  /* garland swags across facade (never over idol face: idol drawn after) */
  for(const[gy,sag]of[[52,20],[70,26]]){
    for(let i=0;i<=30;i++){const fx=i/30,x=300+fx*360;
      const y=gy+Math.sin(fx*Math.PI)*sag;
      circ(x,y,4.6,i%2?'#ff9d2e':'#ffd76a');circ(x,y-1.4,1.8,'#fff3c9');} }
  drawIdol(480,124);
  ctx.restore(); }

function drawStall(x,flip,kind,t){ ctx.save();ctx.translate(x,0);ctx.scale(flip,1);
  ell(52,262,58,8,'rgba(0,0,0,.45)');
  ctx.fillStyle='#3a1c4d';ctx.fillRect(4,206,96,54);          /* counter body */
  ctx.fillStyle='#5c2a6e';ctx.fillRect(4,206,96,9);
  ctx.strokeStyle='rgba(0,0,0,.4)';ctx.lineWidth=2;
  for(let i=1;i<4;i++){ctx.beginPath();ctx.moveTo(4+i*24,215);ctx.lineTo(4+i*24,258);ctx.stroke();}
  limb(10,206,14,164,6,5,'#6e4514');limb(94,206,90,164,6,5,'#6e4514');
  for(let i=0;i<7;i++){                                        /* striped awning */
    ctx.fillStyle=i%2?'#f7efdb':'#c21807';ctx.beginPath();
    ctx.moveTo(-4+i*16,166);ctx.lineTo(12+i*16,166);
    ctx.lineTo(8+i*16,146);ctx.lineTo(-8+i*16,146);ctx.closePath();ctx.fill();}
  ctx.strokeStyle='#ffd76a';ctx.lineWidth=2.4;ctx.beginPath();
  ctx.moveTo(-6,167);ctx.lineTo(110,167);ctx.stroke();
  for(let i=0;i<8;i++)circ(2+i*14,171,3.2,i%2?'#ffd76a':'#ff5e8a');
  /* goods */
  if(kind==='sweet'){ for(let r=0;r<3;r++)for(let i=0;i<5-r;i++)
      circ(22+i*15+r*7,198-r*11,7.4,r%2?'#ffd9ec':'#fff3e0');
    ell(80,200,15,5,'#e8c65a');for(let i=0;i<4;i++)circ(72+i*6,193,4,'#ffb03a');
  }else{ for(let r=0;r<3;r++)for(let i=0;i<6-r;i++)
      circ(18+i*14+r*7,198-r*10,6.6,(i+r)%2?'#ff9d2e':'#ffd76a');
    ell(82,196,13,9,'#8e4212');circ(82,188,4,'#ff8a1a'); }
  circ(52,182,5,'#ffe9a8');circ(52,182,11,'rgba(255,205,90,.35)'); /* hanging bulb */
  ctx.restore(); }

function drawStatic(t){
  ctx.fillStyle=GRAD.sky;ctx.fillRect(-20,-20,W+40,H+40);
  
  const mg=ctx.createRadialGradient(862,62,8,862,62,58);
  mg.addColorStop(0,'rgba(255,238,184,.55)');mg.addColorStop(1,'rgba(255,238,184,0)');
  ctx.fillStyle=mg;ctx.beginPath();ctx.arc(862,62,58,0,7);ctx.fill();
  circ(862,62,27,'#ffeeb8');circ(851,54,23,'#2a0f57');
  drawPandal(t);
  /* street: perspective stone tiles + warm reflection */
  ctx.fillStyle=GRAD.street;ctx.fillRect(-20,206,W+40,H-206+20);
  ctx.strokeStyle='rgba(255,215,106,.13)';ctx.lineWidth=1.4;
  for(let i=0;i<=12;i++){ctx.beginPath();
    ctx.moveTo(i*96-80+0,H);ctx.lineTo(392+i*15,206);ctx.stroke();}
  for(let r=0;r<6;r++){const y=222+r*r*7.4+r*13;ctx.beginPath();
    ctx.moveTo(-20,y);ctx.lineTo(W+20,y);ctx.stroke();}
  const rg=ctx.createRadialGradient(480,300,20,480,330,330);
  rg.addColorStop(0,'rgba(255,190,80,.20)');rg.addColorStop(1,'rgba(255,190,80,0)');
  ctx.fillStyle=rg;ctx.fillRect(120,206,720,H-206);
  /* festival carpet runner from pandal steps + rangoli + lamp posts */
  ctx.fillStyle='rgba(140,18,40,.55)';ctx.beginPath();
  ctx.moveTo(408,212);ctx.lineTo(552,212);ctx.lineTo(660,H);ctx.lineTo(300,H);
  ctx.closePath();ctx.fill();
  ctx.strokeStyle='rgba(255,215,106,.75)';ctx.lineWidth=3;ctx.beginPath();
  ctx.moveTo(408,212);ctx.lineTo(300,H);ctx.moveTo(552,212);ctx.lineTo(660,H);ctx.stroke();
  ctx.strokeStyle='rgba(255,215,106,.35)';ctx.lineWidth=2;ctx.beginPath();
  ctx.moveTo(432,212);ctx.lineTo(348,H);ctx.moveTo(528,212);ctx.lineTo(612,H);ctx.stroke();
  for(let i=0;i<7;i++){const fy=238+i*46,fw=26+i*13;
    ctx.save();ctx.translate(480,fy);ctx.scale(1,.34);
    ctx.strokeStyle=i%2?'rgba(255,157,46,.3)':'rgba(255,215,106,.3)';ctx.lineWidth=3;
    ctx.beginPath();ctx.arc(0,0,fw,0,7);ctx.stroke();
    for(let k=0;k<8;k++){const a=k/8*6.28;
      circ(Math.cos(a)*fw,Math.sin(a)*fw,4.4,k%2?'rgba(255,157,46,.3)':'rgba(255,215,106,.3)');}
    ctx.restore();}
  for(const lx of[150,810]){const px2=lx+0;
    limb(px2,330,px2,196,7,5,'#2a1845');
    ctx.strokeStyle='#c9a227';ctx.lineWidth=3;ctx.beginPath();
    ctx.moveTo(px2,200);ctx.quadraticCurveTo(px2+(lx<480?26:-26),192,px2+(lx<480?34:-34),208);ctx.stroke();
    const hx=px2+(lx<480?34:-34);
    circ(hx,220,17,'rgba(255,205,90,.30)');
    ctx.fillStyle='#c21807';ctx.beginPath();
    ctx.moveTo(hx-10,208);ctx.lineTo(hx+10,208);ctx.lineTo(hx+7,230);ctx.lineTo(hx-7,230);
    ctx.closePath();ctx.fill();
    circ(hx,219,5.4,'#ffe9a8');
    ctx.strokeStyle='#ffd76a';ctx.lineWidth=2;ctx.beginPath();
    ctx.moveTo(hx-7,230);ctx.lineTo(hx-4,240);ctx.moveTo(hx,230);ctx.lineTo(hx,242);
    ctx.moveTo(hx+7,230);ctx.lineTo(hx+4,240);ctx.stroke();}
  drawStall(14+0,1,'sweet',t);
  drawStall(946+0,-1,'flower',t);
}
function renderBG(){ const main=ctx,saveParallax=parallax;parallax=0;
  bgCanvas=document.createElement('canvas');
  bgCanvas.width=Math.round(1080*DPR);bgCanvas.height=Math.round(H*DPR);
  ctx=bgCanvas.getContext('2d');
  ctx.setTransform(DPR,0,0,DPR,60*DPR,0);
  drawStatic(0);
  ctx=main;parallax=saveParallax; }
function draw(){ ctx.setTransform(DPR,0,0,DPR,0,0); ctx.save();
  if(shake>0)ctx.translate((Math.random()-.5)*shake,(Math.random()-.5)*shake);
  const t=performance.now()/1000;
  if(!bgCanvas)renderBG();
  ctx.drawImage(bgCanvas,parallax*-30-60,0,1080,H);
  if(feverTime>0){ctx.fillStyle='rgba(255,110,30,.10)';ctx.fillRect(0,0,W,H);}
  ctx.save();ctx.translate(parallax*-12,0);
  for(const st of STARS){ctx.globalAlpha=reducedMotion?.7:.4+.45*Math.sin(t*2+st.tw);
    circ(st.x,st.y,st.r,'#ffffff');}
  ctx.globalAlpha=1;ctx.restore();
  /* string lights across street */
  ctx.save();ctx.translate(parallax*-40,0);
  for(let row=0;row<3;row++){ctx.beginPath();
    for(let x=-40;x<=W+40;x+=16){const y=88+row*36+Math.sin(x/95+row*1.3)*14;
      x===-40?ctx.moveTo(x,y):ctx.lineTo(x,y);}
    ctx.strokeStyle='rgba(255,255,255,.22)';ctx.lineWidth=1.2;ctx.stroke();
    for(let x=-24;x<W+40;x+=30){const y=88+row*36+Math.sin(x/95+row*1.3)*14+6;
      const tw=reducedMotion?.92:.68+.32*Math.sin(t*4+x*.11+row*2);
      ctx.globalAlpha=tw;
      const c=['#ffd76a','#ff5e8a','#6ae2ff','#9dff70'][((x/30+row)%4+4)%4|0];
      circ(x,y,6.4,c+'55');circ(x,y,3.4,c);}}
  ctx.globalAlpha=1;ctx.restore();
  /* people sorted by depth; keeper interleaved correctly.
     Offerings are drawn AFTER all people (below) so a lamp/sweet/
     marigold is never hidden behind a reveller. */
  const drawCrowd=c=>{ const depth=.72+(c.y-130)/(H-180)*.5;
    const s=(c.r*3.55)*depth,look=crowdLook(c);
    drawPerson(c.x,c.y+s*.46,{s,...look,dir:c.vx>=0?1:-1,
      step:reducedMotion?0:c.wob*2.4,t}); };
  const drawKeeper=()=>{ if(!player||(state!=='playing'&&state!=='paused'))return;
    const p=player,s=118;
    const lamp=ctx.createRadialGradient(p.x,p.y,6,p.x,p.y,feverTime>0?175:125);
    lamp.addColorStop(0,feverTime>0?'rgba(255,150,40,.42)':'rgba(255,205,90,.30)');
    lamp.addColorStop(1,'rgba(255,205,90,0)');
    ctx.fillStyle=lamp;ctx.beginPath();ctx.arc(p.x,p.y,feverTime>0?175:125,0,7);ctx.fill();
    if(feverTime>0&&!reducedMotion){ctx.save();ctx.translate(p.x,p.y-8);
      ctx.rotate(t*1.6);ctx.strokeStyle='rgba(255,176,58,.5)';ctx.lineWidth=4;
      for(let i=0;i<8;i++){const a=i/8*6.28;ctx.beginPath();
        ctx.moveTo(Math.cos(a)*58,Math.sin(a)*58);
        ctx.lineTo(Math.cos(a)*74,Math.sin(a)*74);ctx.stroke();}
      ctx.restore();}
    ctx.save();
    if(invuln>0&&danceSpin<=0&&!reducedMotion&&Math.floor(elapsed*12)%2===0)ctx.globalAlpha=.45;
    if(danceSpin>0){ctx.save();ctx.translate(p.x,p.y-6);
      if(!reducedMotion)ctx.rotate((.5-danceSpin)/.5*Math.PI*2);
      ctx.beginPath();ctx.arc(0,0,66,0,7);ctx.strokeStyle='rgba(255,179,226,.75)';
      ctx.lineWidth=5;ctx.stroke();
      ctx.beginPath();ctx.arc(0,0,50,0,7);ctx.strokeStyle='rgba(255,215,106,.65)';
      ctx.lineWidth=3.4;ctx.stroke();ctx.restore();}
    if(shield>0){ctx.beginPath();ctx.arc(p.x,p.y-6,52,0,7);
      ctx.strokeStyle='rgba(155,231,255,.9)';ctx.lineWidth=3.4;ctx.stroke();
      ctx.beginPath();ctx.arc(p.x,p.y-6,46,0,7);
      ctx.strokeStyle='rgba(155,231,255,.35)';ctx.lineWidth=7;ctx.stroke();}
    /* yellow ground ellipse + bobbing triangle: "you are here" */
    ctx.save();ctx.globalAlpha=invuln>0&&danceSpin<=0&&!reducedMotion&&Math.floor(elapsed*12)%2===0?.45:1;
    ctx.fillStyle='rgba(255,230,0,.18)';
    ctx.beginPath();ctx.ellipse(p.x,p.y+39,40,11,0,0,7);ctx.fill();
    ctx.strokeStyle='#ffe600';ctx.lineWidth=3;
    ctx.beginPath();ctx.ellipse(p.x,p.y+39,40,11,0,0,7);ctx.stroke();
    ctx.restore();
    drawPerson(p.x,p.y+36,{s,grounded:true,skin:'#e8b07c',
      main:feverTime>0?'#e65100':'#b71c1c',accent:'#ffd76a',female:false,
      hair:0,beard:false,leg:'#f7efdb',dir:p.face,rim:true,
      idle:Math.hypot(p.vx,p.vy)<24&&!reducedMotion,
      step:reducedMotion?0:p.walk*2.2,t,fever:feverTime>0,
      armPose:danceSpin>0?'dance':'keeper'});
    /* beat ring: contracts onto the feet, gold inside the on-beat window */
    if(state==='playing'){ const ph=((beatPhase-audioOffsetMs/BEAT_MS)%1+1)%1;
      const dist=Math.abs(ph-.5),inWin=dist<=beatWindow(),perfect=dist<=beatWindow()/2;
      const rr=reducedMotion?44:30+dist*150;
      ctx.save();ctx.globalAlpha=inWin?.95:.45;
      ctx.strokeStyle=inWin?'#ffd76a':'#cdb4ff';ctx.lineWidth=inWin?4:2.4;
      ctx.beginPath();ctx.ellipse(p.x,p.y+36,rr,rr*.32,0,0,7);ctx.stroke();
      if(inWin){ctx.fillStyle='#ffd76a';ctx.font='bold 13px Verdana';ctx.textAlign='center';
        ctx.fillText(perfect?'🌟 PERFECT BEAT':'🎵 ON BEAT',p.x,p.y+60);} ctx.restore(); }
    const triY=p.y-86+(reducedMotion?0:Math.sin(t*4)*4);
    ctx.fillStyle='#ffe600';ctx.strokeStyle='rgba(90,60,0,.85)';ctx.lineWidth=1.6;
    ctx.beginPath();ctx.moveTo(p.x-10,triY);ctx.lineTo(p.x+10,triY);
    ctx.lineTo(p.x,triY+15);ctx.closePath();ctx.fill();ctx.stroke();
    ctx.restore(); };
  const sorted=[...crowds].sort((a,b)=>a.y-b.y);
  let keeperDrawn=false;
  for(const c of sorted){ if(!keeperDrawn&&player&&c.y>player.y){drawKeeper();keeperDrawn=true;}
    drawCrowd(c); }
  if(!keeperDrawn)drawKeeper();
  /* offerings + power-ups on top of everyone: always readable */
  for(const it of items){const y=it.y+(reducedMotion?0:Math.sin(it.bob)*5);
    drawItem(it,y,t); if(it.kind==='conch'){ctx.font='bold 18px Verdana';ctx.textAlign='center';ctx.lineWidth=4;ctx.strokeStyle='rgba(16,5,42,.95)';ctx.strokeText('🐚 CONCH',it.x,y-30);ctx.fillStyle='#b6f2ff';ctx.fillText('🐚 CONCH',it.x,y-30);}
    /* cue on top of art+glow (dark halo, then white) so it stays readable */
    if(shapeCues){shapeOutline(it.x,y,29,it.shape,'rgba(10,3,32,.9)');
      shapeOutline(it.x,y,29,it.shape,'#ffffff');}}
  for(const r of rockets){circ(r.x,r.y,3.2,`hsl(${r.hue} 95% 72%)`);
    circ(r.x,r.y+7,2,`hsl(${r.hue} 95% 60%)`);}
  for(const p of particles){ctx.globalAlpha=Math.max(0,Math.min(1,p.life))*(p.smoke?.42:1);
    circ(p.x,p.y,p.r,p.color);}
  ctx.globalAlpha=1;
  for(const f of floaters){ctx.globalAlpha=Math.min(1,f.life);
    ctx.font='bold '+(f.size||17)+'px Verdana';ctx.textAlign='center';
    ctx.lineWidth=4.5;ctx.strokeStyle='rgba(16,5,42,.9)';ctx.strokeText(f.text,f.x,f.y);
    ctx.fillStyle=f.color;ctx.fillText(f.text,f.x,f.y);}
  ctx.globalAlpha=1;ctx.strokeStyle='rgba(155,231,255,.55)';ctx.lineWidth=1.4;ctx.beginPath();
  for(const r of rain){ctx.moveTo(r.x,r.y);ctx.lineTo(r.x-4,r.y+15);}ctx.stroke();
  ctx.fillStyle=GRAD.vignette;ctx.fillRect(0,0,W,H);
  if(state==='paused'){ctx.fillStyle='rgba(16,5,42,.72)';ctx.fillRect(0,0,W,H);
    ctx.fillStyle='#ffd76a';ctx.font='bold 42px Georgia';ctx.textAlign='center';
    ctx.fillText('⏸ Paused',W/2,H/2);ctx.font='bold 26px Verdana';ctx.fillStyle='#fff7e6';ctx.fillText('Press P or tap Resume',W/2,H/2+48);}
  ctx.restore(); }

let rafId=null;
function loop(ts){ const dt=Math.min(.05,(ts-lastTime)/1000||0); lastTime=ts;
  update(dt); draw(); rafId=requestAnimationFrame(loop); }
rafId=requestAnimationFrame(loop);
document.addEventListener('visibilitychange',()=>{
  if(document.hidden&&state==='playing'){setState('paused');keys={};pointer=null;spaceHeld=false;enterHeld=false;
    announce('Paused — tab hidden.');updateHUD();} });

/* ---------- input ---------- */
/* Focus guard: if a button/slider has keyboard focus, Space/Enter belong
   to that control (native behaviour) — the game must not also react.
   Buttons blur after click so Space during play always means "dance". */
function focusIsControl(e){ const t=e.target;
  return t&&(t.tagName==='BUTTON'||t.tagName==='INPUT'||t.tagName==='SELECT'); }
addEventListener('keydown',e=>{
  if(e.code==='Space')spaceHeld=true;
  if(e.code==='Enter')enterHeld=true;
  if((e.code==='Space'||e.code==='Enter')&&e.repeat){e.preventDefault();return;} // held key never re-activates a button/screen
  if(focusIsControl(e)&&(e.code==='Space'||e.code==='Enter'))return;
  if(e.target&&e.target.type==='range'&&e.code.startsWith('Arrow'))return; keys[e.code]=true;
  if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code))e.preventDefault();
  if(e.repeat)return;                       // held keys don't re-trigger actions
  if(e.code==='Escape'&&!$('howScreen').classList.contains('hidden')){
    $('howScreen').classList.add('hidden');$('titleScreen').classList.remove('hidden');return; }
  if(e.code==='KeyP'||e.code==='Escape')togglePause();
  if(e.code==='KeyM')toggleMute();
  if(e.code==='Space'||e.code==='ShiftLeft'||e.code==='ShiftRight'){
    if(state==='playing'){audio();tryDance();} }
  if(e.code==='Enter'){ e.preventDefault();
    if(state==='title')startGame();
    else if(state==='stage')beginStage(); else if(state==='end')startGame(); }});
addEventListener('keyup',e=>{keys[e.code]=false;if(e.code==='Space')spaceHeld=false;if(e.code==='Enter')enterHeld=false;});
addEventListener('blur',()=>{keys={};pointer=null;spaceHeld=false;enterHeld=false;});
function toGame(e){const r=cv.getBoundingClientRect();
  return{x:(e.clientX-r.left)*W/r.width,y:(e.clientY-r.top)*H/r.height};}
let lastTap=0,lastTapPos=null,downPos=null;
cv.addEventListener('pointerdown',e=>{pointer=toGame(e);downPos=pointer;
  try{cv.setPointerCapture(e.pointerId);}catch(err){}
  const now=performance.now();
  /* double-tap = dance, but only a deliberate double-tap in nearly the
     same spot — steering drags must never false-trigger it */
  if(now-lastTap<320&&lastTapPos&&
     Math.hypot(pointer.x-lastTapPos.x,pointer.y-lastTapPos.y)<60)tryDance();
  lastTap=now;lastTapPos=pointer;});
cv.addEventListener('pointermove',e=>{if(pointer){pointer=toGame(e);
  if(downPos&&Math.hypot(pointer.x-downPos.x,pointer.y-downPos.y)>70)lastTap=0;}});
cv.addEventListener('pointerup',()=>{pointer=null;downPos=null;});
cv.addEventListener('pointercancel',()=>{pointer=null;downPos=null;});
function togglePause(){ if(state==='playing'){setState('paused');keys={};pointer=null;
    announce('Paused.');}
  else if(state==='paused'){setState('playing');announce('Resumed.');}
  updateHUD(); }
function toggleMute(){ muted=!muted;
  $('muteBtn').textContent=muted?'🔇 Muted (M)':'🔊 Sound (M)';
  $('muteBtn').setAttribute('aria-pressed',muted); }
function syncToggles(){ document.body.classList.toggle('reduced-motion',reducedMotion);
  $('motionBtn').setAttribute('aria-pressed',reducedMotion);
  $('cbBtn').setAttribute('aria-pressed',shapeCues); }
function bind(id,fn){ $(id).onclick=e=>{if(activationGuardBlocks(id,e))return;fn();e.currentTarget.blur();}; }
bind('startBtn',()=>{audio();startGame();});
bind('tourBtn',()=>{audio();startGame(true);});
bind('howBtn',()=>{$('titleScreen').classList.add('hidden');
  $('howScreen').classList.remove('hidden');
  try{$('howBackBtn').focus({preventScroll:true});}catch(e){}});
bind('howBackBtn',()=>{audio();startGame();});
bind('stageBtn',beginStage);
bind('againBtn',()=>{audio();startGame();});
bind('shareBtn',shareScore);
bind('pauseBtn',togglePause);
bind('muteBtn',toggleMute);
bind('motionBtn',()=>{reducedMotion=!reducedMotion;syncToggles();});
bind('cbBtn',()=>{shapeCues=!shapeCues;syncToggles();});
$('danceBtn').addEventListener('pointerdown',e=>{e.preventDefault();audio();tryDance();});
$('danceBtn').addEventListener('click',e=>{audio();tryDance();e.currentTarget.blur();}); // keyboard Enter/Space on focused DANCE also dances, then focus returns to game
bind('restartBtn',()=>{audio();startGame();});
/* audio latency calibration: shifts the on-beat window, persisted */
const offsetSlider=$('audioOffset'),offsetLabel=$('audioOffsetVal');
function syncOffset(){ offsetSlider.value=audioOffsetMs;
  offsetLabel.textContent=(audioOffsetMs>0?'+':'')+audioOffsetMs+' ms'; }
offsetSlider.addEventListener('input',()=>{ audioOffsetMs=+offsetSlider.value;
  try{localStorage.setItem('pandalRushAudioOffset',audioOffsetMs);}catch(e){}
  syncOffset(); });
offsetSlider.addEventListener('pointerup',e=>e.currentTarget.blur());
syncOffset();
try{ const b=+localStorage.getItem('pandalRushBest')||0;
  if(b)$('bestLine').textContent='· Best score: '+b; }catch(e){}
syncToggles(); resetPlayer(); spawnAmbient(); badgeLine();
function positionTourPill(){ const ts=$('tourStep');
  if(matchMedia('(orientation:portrait) and (max-width:640px)').matches){
    ts.style.top=($('wrap').getBoundingClientRect().bottom+8)+'px'; } // just under frame
  else ts.style.top=''; }
addEventListener('resize',positionTourPill); addEventListener('orientationchange',positionTourPill);
positionTourPill();
document.body.dataset.state=state; updateHUD();
try{$('startBtn').focus({preventScroll:true});}catch(e){}
/* demo mode (?demo=1): autopilot for screenshots / automated play-test */
const DEMO=new URLSearchParams(location.search).has('demo');
if(DEMO){
  setTimeout(()=>{ startGame(); beginStage();
    setInterval(()=>{ if(window.__pandalRushAutopilot===false)return;
      if(state==='stage')beginStage();
      if(state==='playing'){ if(danceCD<=0&&crowds.some(c=>
          Math.hypot(c.x-player.x,c.y-player.y)<120))tryDance();
        if(items.length){ let best=null,bd=1e9;
          for(const it of items){const d=Math.hypot(it.x-player.x,it.y-(player.y+36));
            if(d<bd){bd=d;best=it;}}
          if(best)pointer={x:best.x,y:best.y+18}; } } },120); // pointer.y-54=best.y-36, so feet (player.y+36) land on offering
  },400);
}
/* test hook (read-only state for automated checks; extra controls only
   exist in ?demo=1 so normal play can never reach them) */
window.__pandalRush={get state(){return state},get score(){return score},
  get stage(){return STAGES[stageIdx].name},get collected(){return collected},
  get hearts(){return hearts},get combo(){return combo},
  get fever(){return feverTime>0?'FEVER':Math.round(fever)},
  get crowds(){return crowds.length},get items(){return items.length},
  get stats(){return {...stats}},get badges(){return [...unlocked]},
  get danceCD(){return danceCD},get tour(){return tour},get tourStep(){return tourStepText()},get tourChecks(){return {...tourChecks}},get tourGoalAt(){return tourGoalAt},get tourChecksDone(){return tourChecksDone()},get tourHold(){return tourHoldActive()},get tourHoldWaveForced(){return tourHoldWaveForced},get spaceHeld(){return spaceHeld},get enterHeld(){return enterHeld},get keeperGroundY(){return player?player.y+36:null},get pickupY(){return player?player.y+36:null},get waveTimer(){return waveTimer},
  get beatPhase(){return beatPhase},get beatWindow(){return beatWindow()},get audioOffsetMs(){return audioOffsetMs},
  get pointerTarget(){return pointer?{x:pointer.x,y:pointer.y-54}:null},
  get playerY(){return player?player.y:null},get itemCount(){return items.length},
  get itemKinds(){return items.map(i=>i.kind)},
  get shapeCues(){return shapeCues},
  get powerTimers(){return{shield,magnet,slow,invuln}},
  get itemShapes(){return ITEM_TYPES.map(t=>t.kind+':'+t.shape)},
  get powerShapes(){return POWER_TYPES.map(t=>t.kind+':'+t.shape)},
  get audioGraph(){return AC?{state:AC.state,masterOut:master?master.numberOfOutputs:0,limiterOut:limiterNode?limiterNode.numberOfOutputs:0,dest:!!(limiterNode&&AC.destination)}:null},
  get waveMembers(){return crowds.filter(c=>c.wave).length},
  start:startGame,begin:beginStage,dance:tryDance,pause:togglePause};
if(DEMO)Object.assign(window.__pandalRush,{
  gotoStage:i=>{stageIdx=Math.max(0,Math.min(4,i));showStage();beginStage();},
  setHearts:n=>{hearts=n;updateHUD();},
  setBeatPhase:v=>{beatPhase=v;},
  grantFever:()=>{fever=99;},
  waveNow:()=>spawnWave(),
  collectGoal:()=>{collected=STAGES[stageIdx].goal-1;
    items.push({x:player.x,y:player.y+36,r:16,bob:0,...ITEM_TYPES[0]});},
  /* pass-8 bounds probes (demo only) */
  sampleSpawns:()=>{const keep=items,iy=[],py=[];let danceCorner=0;
    for(let i=0;i<300;i++){items=[];spawnItem();iy.push(items[0].y);if(items[0].x>790&&items[0].y>345)danceCorner++;
      items=[];spawnPower();py.push(items[0].y);}
    items=keep;
    return{danceCorner,itemMin:Math.min(...iy),itemMax:Math.max(...iy),
      powerMin:Math.min(...py),powerMax:Math.max(...py)};},
  setPlayer:(x,y)=>{player.x=x;player.y=y;player.vx=0;player.vy=0;},
  clearItems:()=>{items=[];},
  clearCrowds:()=>{crowds=[];},
  placeItem:(x,y)=>{items.push({x,y,r:16,bob:0,...ITEM_TYPES[0]});},
  dirtyRunState:()=>{collected=7;shield=5;magnet=5;slow=5;invuln=5;},
  sampleKinds:(stage,n=600)=>{const keep=stageIdx,counts={};stageIdx=stage;
    for(let i=0;i<n;i++){const k=pickItemType().kind;counts[k]=(counts[k]||0)+1;}
    stageIdx=keep;return counts;},
  placeConch:(x,y)=>{items.push({x:x??player.x,y:y??player.y+36,r:16,bob:0,...ITEM_TYPES[3]});},
  crowdKnock:()=>crowds.map(c=>Math.round(Math.hypot(c.kx,c.ky))),
  placeCrowd:(x,y,wave)=>crowds.push({x,y,r:24,vx:0,vy:0,hue:0,wob:0,kx:0,ky:0,wave:!!wave,ttl:14}),
  setReducedMotion:v=>{reducedMotion=!!v;syncToggles();},
  hurtNow:()=>{invuln=0;shield=0;danceSpin=0;
    crowds.push({x:player.x,y:player.y,r:24,vx:0,vy:0,hue:0,wob:0,kx:0,ky:0});}
});
