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

   Difficulty curve (per stage): goal 8→16, crowd 3→8, crowd speed
   ×1.0→×1.65, rain from Ashtami, crowd-waves from Ashtami (first wave
   arrives early so every player meets the mechanic; repeat interval
   26s→20s→15s). +1 heart is restored each new night.
   ===================================================================== */
const cv=document.getElementById('game'),ctx=cv.getContext('2d');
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
 {kind:'flower',emoji:'🌼',points:20,color:'#ffe27a',shape:'square'}
];
let state='title',stageIdx=0,score=0,combo=1,comboTimer=0,hearts=3,collected=0;
let player,items=[],crowds=[],particles=[],floaters=[],rain=[],rockets=[];
let keys={},pointer=null,lastTime=0,beatPhase=0,spawnTimer=0,powerTimer=0,shake=0,muted=false;
let shield=0,magnet=0,slow=0,invuln=0,elapsed=0;
let fever=0,feverTime=0,danceCD=0,danceSpin=0,waveTimer=0,waveWarn=0,waveCount=0,parallax=0;
let reducedMotion=false,shapeCues=false;
let tour=false; // Judge Tour demo: Ashtami start, separate score (never overwrites best)
try{ reducedMotion=matchMedia('(prefers-reduced-motion: reduce)').matches; }catch(e){}
const BEAT_MS=560;               // dhak tempo (~107 BPM)
const BEAT_WINDOW=.11;           // on-beat if collected within ±14% of the beat centre
const MAX_PARTICLES=340;         // performance cap
const MAX_CROWDS=22;             // hard cap so waves can never flood the street
const FEVER_SECONDS=8, DANCE_COOLDOWN=3, DANCE_RADIUS=150;
const stats={collected:0,onBeat:0,danceHits:0,fevers:0,powers:0,heartsLost:0,heartsLostStage:0,stagesCleared:0};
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
function clearField(){ items=[];crowds=[];floaters=[];rain=[];pointer=null;keys={}; }
/* gentle revellers wandering behind menu screens — first-impression life */
function spawnAmbient(){ if(crowds.length)return;
  for(let i=0;i<6;i++){spawnCrowd();crowds[i].ambient=true;crowds[i].vx*=.45;} }
function startGame(tourMode){ tour=!!tourMode;
  score=0;combo=1;comboTimer=0;hearts=3;stageIdx=tour?2:0;elapsed=0;
  fever=tour?68:0;feverTime=0; // tour: 2 on-beat collects trigger Fevercollected=0;shield=magnet=slow=invuln=0;
  danceCD=0;danceSpin=0;shake=0;resetStats();runBadges=[];clearField();resetPlayer();
  $('shareStatus').textContent=''; showStage(); }
function showStage(){ setState('stage'); const s=STAGES[stageIdx];
  clearField(); spawnAmbient();
  $('stageTitle').textContent='🌙 '+s.name+' Night';
  $('stageFact').textContent=(tour&&stageIdx===2?'👀 JUDGE TOUR (demo — score kept separate): Fever meter is nearly full and the first crowd wave arrives in ~4 seconds. ':'')
    +s.fact+'  Goal: collect '+s.goal+' lights & offerings.'
    +(stageIdx>0?'  ❤ Hearts refilled.':'')
    +(s.wave?'  ⚠ Crowd waves will surge — dance (Space) to scatter them!':'');
  $('stageBtn').textContent='Begin '+s.name+' ▶';
  $('titleScreen').classList.add('hidden');$('howScreen').classList.add('hidden');
  $('endScreen').classList.add('hidden');$('stageScreen').classList.remove('hidden');
  announce(s.name+' night. Goal: collect '+s.goal+' offerings.');
  fireworks(3); updateHUD();
  try{$('stageBtn').focus({preventScroll:true});}catch(e){} }
function beginStage(){ const s=STAGES[stageIdx]; collected=0;items=[];crowds=[];particles=[];floaters=[];rain=[];
  resetPlayer(); shield=magnet=slow=invuln=0; danceCD=0;danceSpin=0; spawnTimer=0; powerTimer=9;
  stats.heartsLostStage=0;
  /* first wave comes early (4s/4s/3s) so the boss mechanic is actually
     seen before a fast stage-clear; repeats use 26s/20s/15s */
  waveTimer=s.wave?[0,0,4,4,3][stageIdx]:0; waveWarn=0; waveCount=0; // first wave early: stages can end in ~15s
  for(let i=0;i<s.crowd;i++)spawnCrowd();
  for(let i=0;i<s.rain;i++)rain.push({x:Math.random()*W,y:Math.random()*H,v:340+Math.random()*220});
  for(let i=0;i<5;i++)spawnItem();
  $('stageScreen').classList.add('hidden'); setState('playing'); audio(); conch();
  announce(s.name+' night started.'); updateHUD(); }
function spawnItem(){ const t=ITEM_TYPES[Math.random()<.55?0:(Math.random()<.5?1:2)];
  let x=0,y=0;  // keep offerings reachable but not dropped on the keeper
  for(let tries=0;tries<8;tries++){ x=50+Math.random()*(W-100); y=130+Math.random()*(H-220);
    if(!player||Math.hypot(x-player.x,y-player.y)>90)break; }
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
  floater(W/2,150,'🎉 CROWD WAVE!','#ffb3e2',26); cheer(); }
function spawnPower(){ if(items.filter(i=>i.power).length>=2)return;  // never flood the street
  const kinds=[{kind:'shield',emoji:'🛡',shape:'circle'},{kind:'magnet',emoji:'🧲',shape:'triangle'},{kind:'slow',emoji:'⏳',shape:'square'}];
  const k=kinds[Math.floor(Math.random()*3)];
  items.push({x:60+Math.random()*(W-120),y:150+Math.random()*(H-250),r:17,bob:0,power:true,ttl:12,points:0,color:'#9be7ff',...k}); }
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
 {id:'untouchable',icon:'✨',name:'Untouchable Night',test:()=>stats.stagesCleared>=1&&stats.heartsLostStage===0},
 {id:'score5k',    icon:'🏆',name:'5,000 Club',      test:()=>score>=5000},
 {id:'puja',       icon:'🌅',name:'Puja Complete',   test:()=>stats.stagesCleared>=5}
];
let unlocked=new Set(),runBadges=[],toastTimer=null;
try{ unlocked=new Set(JSON.parse(localStorage.getItem('pandalRushBadges')||'[]')); }catch(e){}
function badgeLine(){ $('badgeLine').textContent=unlocked.size
  ?'🏅 Badges earned: '+unlocked.size+' / '+BADGES.length+' — collect them all!':''; }
function checkBadges(){ for(const b of BADGES){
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
  setText('goal','🪔 Light '+collected+'/'+STAGES[stageIdx].goal);
  $('feverFill').style.transform='scaleX('+(feverTime>0?1:fever/100)+')';
  $('danceFill').style.transform='scaleX('+(1-Math.min(1,danceCD/DANCE_COOLDOWN))+')';
  $('feverPill').classList.toggle('hidden',feverTime<=0);
  $('wrap').classList.toggle('fever',feverTime>0);
  $('danceBtn').disabled=danceCD>0||state!=='playing'; }
function endGame(win){ setState('end'); checkBadges();
  let best=0; try{ best=+localStorage.getItem('pandalRushBest')||0;
    if(!tour&&score>best){best=score;localStorage.setItem('pandalRushBest',best);} }catch(e){} // tour score never overwrites best
  $('endTitle').textContent=win?'🌅 Dashami Dawn — You Win!':'💨 The Flame Faded…';
  $('endText').textContent=(tour?'👀 Judge Tour demo finished — this score was kept separate from your best. ':'')
    +(win?'You kept the dhunuchi flame alive through all five nights of Durga Puja. Asche bochor abar hobe — see you next year!':'The crowd surge scattered the smoke on '+STAGES[stageIdx].name+' night. The pandal lights still wait for you…')
    +'  Final score: '+score+' · Best: '+best+' · Time: '+Math.round(elapsed)+'s'
    +' · On-beat: '+stats.onBeat+' · Fever ×'+stats.fevers+' · Dance hits: '+stats.danceHits;
  $('endBadges').innerHTML=runBadges.length
    ?runBadges.map(b=>'<span>'+b.icon+' '+b.name+'</span>').join('')
    :'<span>🏅 Badges: '+unlocked.size+' / '+BADGES.length+'</span>';
  $('bestLine').textContent='Best score: '+best;
  clearField(); spawnAmbient();
  $('endScreen').classList.remove('hidden'); updateHUD();
  announce((win?'You win! ':'Game over. ')+'Final score '+score+'.');
  try{$('againBtn').focus({preventScroll:true});}catch(e){}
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
  let hit=0;
  for(const c of crowds){ const dx=c.x-player.x,dy=c.y-player.y,d=Math.hypot(dx,dy);
    if(d<DANCE_RADIUS){ c.kx=dx/(d||1)*430; c.ky=dy/(d||1)*300-60; hit++; } }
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
      c.y+=Math.sin(c.wob)*14*dt; c.y=Math.max(150,Math.min(H-70,c.y));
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
  if(s.wave){ waveTimer-=realDt;
    if(waveTimer<=2.2&&waveTimer>0&&waveWarn===0){waveWarn=1;
      floater(W/2,120,'⚠ Crowd wave incoming!','#ff8a8a',24); tone(440,.25,'square',.10,660);}
    if(waveTimer<=0){ spawnWave(); waveTimer=s.wave; waveWarn=0; } }
  let ax=0,ay=0; const ACC=1500;
  if(keys.ArrowLeft||keys.KeyA)ax-=ACC; if(keys.ArrowRight||keys.KeyD)ax+=ACC;
  if(keys.ArrowUp||keys.KeyW)ay-=ACC; if(keys.ArrowDown||keys.KeyS)ay+=ACC;
  if(pointer){ const dx=pointer.x-player.x,dy=pointer.y-player.y,d=Math.hypot(dx,dy);
    if(d>8){ax+=dx/d*ACC*1.4;ay+=dy/d*ACC*1.4;} }
  /* slow-time calms the street/crowd only — the keeper, beat and
     cooldowns stay in real time so the power-up feels like an advantage */
  player.vx=(player.vx+ax*realDt)*Math.pow(.0018,realDt);
  player.vy=(player.vy+ay*realDt)*Math.pow(.0018,realDt);
  const sp=Math.hypot(player.vx,player.vy),MAX=feverTime>0?375:330;
  if(sp>MAX){player.vx*=MAX/sp;player.vy*=MAX/sp;}
  player.x=Math.max(26,Math.min(W-26,player.x+player.vx*realDt));
  player.y=Math.max(122,Math.min(H-40,player.y+player.vy*realDt));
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
    if(magnet>0&&!it.power){const dx=player.x-it.x,dy=player.y-it.y,d=Math.hypot(dx,dy);
      if(d<200&&d>1){it.x+=dx/d*280*dt;it.y+=dy/d*280*dt;}}
    const d=Math.hypot(it.x-player.x,it.y-player.y);
    if(d<it.r+player.r+4&&!it.dead){ it.dead=true;
      if(it.power){ if(it.kind==='shield')shield=8; if(it.kind==='magnet')magnet=8; if(it.kind==='slow')slow=6;
        stats.powers++; checkBadges();
        floater(it.x,it.y-24,it.emoji+' Power!','#9be7ff'); chime(4); burst(it.x,it.y,'#9be7ff',18); }
      else{ const phase=((beatPhase-audioOffsetMs/BEAT_MS)%1+1)%1,
          onBeat=Math.abs(phase-.5)<=BEAT_WINDOW;   // forgiving ±14% window
        stats.collected++; if(onBeat)stats.onBeat++;
        if(onBeat){combo=Math.min(8,combo+1);comboTimer=4;}
        else if(combo>1){combo--;} // off-beat: combo steps down, timer untouched
        if(feverTime<=0){ fever=Math.min(100,fever+(onBeat?16:4));
          if(fever>=100){ feverTime=FEVER_SECONDS; stats.fevers++; combo=Math.max(combo,4); comboTimer=FEVER_SECONDS;
            floater(player.x,player.y-60,'🔥 FEVER MODE! ×2','#ffd76a',26);
            fireworks(2); cheer(); burst(player.x,player.y,'#ff9d2e',34,1.6); } }
        const pts=it.points*combo*(feverTime>0?2:1); score+=pts; collected++;
        floater(it.x,it.y-24,'+'+pts+(onBeat?' 🎵':''),onBeat?'#ffd76a':'#fff');
        chime(combo-1); burst(it.x,it.y,it.color,16); checkBadges();
        if(collected>=STAGES[stageIdx].goal){ stats.stagesCleared++; checkBadges();
          updateHUD(); fireworks(4);
          if(stageIdx>=STAGES.length-1){endGame(true);}
          else{stageIdx++;hearts=3;showStage();} // hearts refilled each night: fair, forgiving curve
          return; } }
      updateHUD(); } }
  items=items.filter(i=>!i.dead);
  for(const c of crowds){ c.wob+=dt*4; if(c.wave){c.ttl-=dt; if(c.ttl<=0)c.dead=true;} // slow-time also slows wave expiry
    c.x+=(c.vx+c.kx)*dt; c.y+=c.vy*dt+c.ky*dt+Math.sin(c.wob)*22*dt;
    c.kx*=Math.pow(.02,dt); c.ky*=Math.pow(.02,dt);
    if(c.wave){ if((c.x<-90&&c.vx+c.kx<0)||(c.x>W+90&&c.vx+c.kx>0))c.dead=true; } // direction-aware: incoming waves survive spawn
    else{ if(c.x<-70){c.x=W+60;c.y=160+Math.random()*(H-240);}
      if(c.x>W+70){c.x=-60;c.y=160+Math.random()*(H-240);} }
    if(c.y<140||c.y>H-60)c.vy*=-1;
    c.y=Math.max(130,Math.min(H-50,c.y));
    const d=Math.hypot(c.x-player.x,c.y-player.y);
    if(d<c.r+player.r-12&&invuln<=0&&danceSpin<=0){  // forgiving hitbox: grazes don't hurt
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

/* ---------- draw: all original code-drawn art, parallax layers ---------- */
/* Stylised Durga idol silhouette inside the pandal arch: chalchitra
   halo-arch, mukut (crown), serene face with third eye, trishul.
   Abstract and respectful — drawn, not an emoji or copied image. */
function drawIdol(cx,cy){ ctx.save(); ctx.translate(cx,cy); ctx.scale(1.3,1.3);
  ctx.strokeStyle='#ffd76a'; ctx.lineWidth=3;
  ctx.beginPath(); ctx.arc(0,6,46,Math.PI*.95,Math.PI*2.05); ctx.stroke();   // chalchitra arch
  for(let i=0;i<=10;i++){ const a=Math.PI+(i/10)*Math.PI;
    ctx.beginPath(); ctx.arc(Math.cos(a)*46,6+Math.sin(a)*46,3,0,7);
    ctx.fillStyle=i%2?'#ff5e8a':'#ffd76a'; ctx.fill(); }
  ctx.fillStyle='#8e1400';                                                    // sari silhouette
  ctx.beginPath(); ctx.moveTo(-26,58); ctx.quadraticCurveTo(-20,8,-9,-6);
  ctx.lineTo(9,-6); ctx.quadraticCurveTo(20,8,26,58); ctx.closePath(); ctx.fill();
  ctx.strokeStyle='#ffd76a'; ctx.lineWidth=2;
  ctx.beginPath(); ctx.moveTo(-26,58); ctx.quadraticCurveTo(0,48,26,58); ctx.stroke();
  ctx.strokeStyle='#f2c79b'; ctx.lineWidth=4; ctx.lineCap='round';            // ten arms (dashabhuja), fanned
  for(let i=0;i<5;i++){ const ay=-16+i*9,ax=30+i*3;
    ctx.beginPath(); ctx.moveTo(-9,-2+i*3); ctx.quadraticCurveTo(-24,ay+4,-ax,ay);
    ctx.moveTo(9,-2+i*3); ctx.quadraticCurveTo(24,ay+4,ax,ay); ctx.stroke();
    ctx.fillStyle='#ffd76a'; ctx.beginPath(); ctx.arc(-ax,ay,2.4,0,7); ctx.arc(ax,ay,2.4,0,7); ctx.fill(); }
  ctx.fillStyle='#d98e2b';                                                    // lion vahana at her feet
  ctx.beginPath(); ctx.ellipse(-24,54,15,8,0,0,7); ctx.fill();
  ctx.beginPath(); ctx.arc(-38,46,8,0,7); ctx.fillStyle='#b96a12'; ctx.fill();
  ctx.fillStyle='#f2c79b'; ctx.beginPath(); ctx.arc(-39,45,5,0,7); ctx.fill();
  ctx.strokeStyle='#e8e8f0'; ctx.lineWidth=2.4;                               // trishul
  ctx.beginPath(); ctx.moveTo(34,34); ctx.lineTo(34,-30);
  ctx.moveTo(27,-18); ctx.quadraticCurveTo(27,-32,34,-34);
  ctx.quadraticCurveTo(41,-32,41,-18); ctx.stroke();
  ctx.fillStyle='#f7d7ae'; ctx.beginPath(); ctx.ellipse(0,-18,13,16,0,0,7); ctx.fill(); // face
  ctx.fillStyle='#1c1030'; ctx.beginPath(); ctx.arc(-5,-20,1.7,0,7);
  ctx.arc(5,-20,1.7,0,7); ctx.fill();                                         // eyes
  ctx.fillStyle='#c21807'; ctx.beginPath(); ctx.ellipse(0,-27,2,3.4,0,0,7); ctx.fill(); // third eye
  ctx.strokeStyle='#8e1400'; ctx.lineWidth=1.6;
  ctx.beginPath(); ctx.arc(0,-11,4.5,.15*Math.PI,.85*Math.PI); ctx.stroke();  // gentle smile
  ctx.fillStyle='#ffd76a';                                                    // mukut crown
  ctx.beginPath(); ctx.moveTo(-13,-30); ctx.lineTo(-8,-46); ctx.lineTo(-3,-34);
  ctx.lineTo(0,-52); ctx.lineTo(3,-34); ctx.lineTo(8,-46); ctx.lineTo(13,-30);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle='#ff5e8a'; ctx.beginPath(); ctx.arc(0,-38,3,0,7); ctx.fill();
  ctx.restore(); }
function shapeOutline(x,y,r,shape,color){ ctx.save();ctx.strokeStyle=color;ctx.lineWidth=3;
  ctx.beginPath();
  if(shape==='circle')ctx.arc(x,y,r,0,7);
  else if(shape==='triangle'){ctx.moveTo(x,y-r);ctx.lineTo(x+r,y+r*.85);ctx.lineTo(x-r,y+r*.85);ctx.closePath();}
  else ctx.rect(x-r*.85,y-r*.85,r*1.7,r*1.7);
  ctx.stroke();ctx.restore(); }
const GRAD={};
(function buildGradients(){
  const sky=ctx.createLinearGradient(0,0,0,H);
  sky.addColorStop(0,'#1b0b45');sky.addColorStop(.55,'#3a1466');sky.addColorStop(1,'#5c1a4d');
  GRAD.sky=sky;
  const skyF=ctx.createLinearGradient(0,0,0,H);
  skyF.addColorStop(0,'#2a0b45');skyF.addColorStop(.55,'#3a1466');skyF.addColorStop(1,'#5c1a4d');
  GRAD.skyFever=skyF;
  const glow=ctx.createRadialGradient(480,140,8,480,140,105);
  glow.addColorStop(0,'#ffd76acc');glow.addColorStop(1,'#ffd76a00');
  GRAD.pandalGlow=glow;
  const st=ctx.createLinearGradient(0,208,0,H);
  st.addColorStop(0,'#33104f');st.addColorStop(1,'#170631');
  GRAD.street=st;
  const vg=ctx.createRadialGradient(W/2,H/2,H*.42,W/2,H/2,H*.95);
  vg.addColorStop(0,'#00000000');vg.addColorStop(1,'#05010fb8');
  GRAD.vignette=vg;
})();
function fitCanvas(){ DPR=Math.min(1.5,window.devicePixelRatio||1); // crisp, but capped for 60fps
  cv.width=Math.round(W*DPR); cv.height=Math.round(H*DPR); }
addEventListener('resize',fitCanvas); fitCanvas();
function draw(){ ctx.setTransform(DPR,0,0,DPR,0,0); ctx.save();
  if(shake>0)ctx.translate((Math.random()-.5)*shake,(Math.random()-.5)*shake);
  const t=performance.now()/1000;
  ctx.fillStyle=feverTime>0?GRAD.skyFever:GRAD.sky;ctx.fillRect(-20,-20,W+40,H+40);
  /* far layer: stars + moon (slow parallax) */
  ctx.save();ctx.translate(parallax*-14,0);
  for(const st of STARS){ctx.globalAlpha=reducedMotion?.7:.45+.4*Math.sin(t*2+st.tw);ctx.fillStyle='#fff';
    ctx.beginPath();ctx.arc(st.x,st.y,st.r,0,7);ctx.fill();}
  ctx.globalAlpha=1;
  ctx.beginPath();ctx.arc(862,64,30,0,7);ctx.fillStyle='#ffeeb8';ctx.fill();
  ctx.beginPath();ctx.arc(850,56,26,0,7);ctx.fillStyle='#2a0f57';ctx.fill();
  ctx.restore();
  /* mid layer: skyline + pandal (medium parallax) */
  ctx.save();ctx.translate(parallax*-30,0);
  ctx.fillStyle='#180736';[0,120,700,820].forEach((x,i)=>ctx.fillRect(x,86+(i%2)*26,118,150));
  ctx.fillStyle='#ffd76a99';for(let i=0;i<36;i++){ctx.fillRect((i*61)%W,104+(i*37)%110,7,9);}
  ctx.fillStyle='#20083f';ctx.fillRect(330,58,300,150);
  ctx.beginPath();ctx.moveTo(310,62);ctx.lineTo(480,6);ctx.lineTo(650,62);ctx.closePath();
  ctx.fillStyle='#2c0d52';ctx.fill();
  ctx.strokeStyle='#ffd76a';ctx.lineWidth=2;
  for(let i=0;i<=12;i++){const x=330+i*25;ctx.beginPath();ctx.arc(x,58-Math.sin(i/12*Math.PI)*34,3,0,7);
    ctx.fillStyle=i%2?'#ff5e8a':'#ffd76a';ctx.fill();}               // roof bulbs
  ctx.fillStyle=GRAD.pandalGlow;ctx.beginPath();ctx.arc(480,140,105,0,7);ctx.fill();
  ctx.beginPath();ctx.arc(480,150,58,Math.PI,0);ctx.lineTo(538,208);ctx.lineTo(422,208);
  ctx.closePath();ctx.fillStyle='#12042a';ctx.fill();
  for(let g=0;g<5;g++){ if(g===2)continue; // no garland across the goddess's face
    for(let i=0;i<=14;i++){const x=350+g*62+Math.sin(i/14*Math.PI)*10,y=66+i*10;
    ctx.beginPath();ctx.arc(x,y,4.4,0,7);ctx.fillStyle=i%2?'#ff9d2e':'#ffd76a';ctx.fill();}}
  ctx.textAlign='center'; drawIdol(480,128); // raised so lion clears street; idol last, garlands never cross her face
  ctx.restore();
  /* string lights (twinkling, near parallax) */
  ctx.save();ctx.translate(parallax*-46,0);
  for(let row=0;row<3;row++){ctx.beginPath();
    for(let x=-40;x<=W+40;x+=16){const y=96+row*34+Math.sin(x/90+row)*13;
      x===-40?ctx.moveTo(x,y):ctx.lineTo(x,y);}
    ctx.strokeStyle='#ffffff33';ctx.lineWidth=1;ctx.stroke();
    for(let x=-24;x<W+40;x+=32){const y=96+row*34+Math.sin(x/90+row)*13+5;
      const tw=.65+.35*Math.sin(t*4+x*.11+row*2);
      ctx.globalAlpha=reducedMotion?.9:tw;
      ctx.beginPath();ctx.arc(x,y,3.6,0,7);
      ctx.fillStyle=['#ffd76a','#ff5e8a','#6ae2ff','#9dff70'][((x/32+row)%4+4)%4|0];ctx.fill();}}
  ctx.globalAlpha=1;ctx.restore();
  /* street with light reflections */
  ctx.fillStyle=GRAD.street;ctx.fillRect(-20,208,W+40,H-208+20);
  ctx.strokeStyle='#ffd76a2e';ctx.lineWidth=1;
  for(let i=0;i<9;i++){ctx.beginPath();ctx.moveTo(i*130-40+parallax*-60,H);ctx.lineTo(430+i*14,208);ctx.stroke();}
  ctx.globalAlpha=.10;ctx.fillStyle='#ffd76a';
  ctx.beginPath();ctx.ellipse(480+parallax*-30,250,190,26,0,0,7);ctx.fill();ctx.globalAlpha=1;
  [[26,'🍢'],[856,'🍧']].forEach(([x,e])=>{const sx=x+parallax*-52;
    ctx.fillStyle='#2c0d52';ctx.fillRect(sx,196,78,58);
    ctx.fillStyle='#c21807';ctx.beginPath();ctx.moveTo(sx-6,198);ctx.lineTo(sx+39,172);ctx.lineTo(sx+84,198);ctx.closePath();ctx.fill();
    ctx.fillStyle='#ffd76a';ctx.fillRect(sx+6,222,66,6);
    ctx.font='24px serif';ctx.fillText(e,sx+39,220);});
  /* items: glow + optional shape cue (colour-blind safe) */
  for(const it of items){const y=it.y+(reducedMotion?0:Math.sin(it.bob)*5);
    const g=ctx.createRadialGradient(it.x,y,2,it.x,y,32);
    g.addColorStop(0,it.color+'cc');g.addColorStop(1,it.color+'00');
    ctx.fillStyle=g;ctx.beginPath();ctx.arc(it.x,y,32,0,7);ctx.fill();
    if(it.power&&it.ttl<3&&Math.floor(it.ttl*4)%2===0)ctx.globalAlpha=.35;
    ctx.beginPath();ctx.arc(it.x,y,19,0,7);ctx.fillStyle='#10052a99';ctx.fill(); // contrast disc behind glyph
    ctx.strokeStyle=it.color;ctx.lineWidth=2;ctx.stroke();
    if(shapeCues)shapeOutline(it.x,y,23,it.shape,'#ffffff');
    ctx.font='30px serif';ctx.fillText(it.emoji,it.x,y+10);ctx.globalAlpha=1;}
  /* crowd revellers */
  for(const c of crowds){ctx.save();ctx.translate(c.x,c.y+(reducedMotion?0:Math.sin(c.wob)*3));
    const dir=c.vx>0?1:-1,step=reducedMotion?0:Math.sin(c.wob*2)*7;
    ctx.fillStyle='#00000055';ctx.beginPath();ctx.ellipse(0,c.r*1.3,c.r*.8,6,0,0,7);ctx.fill();
    ctx.strokeStyle='#2a1845';ctx.lineWidth=6;ctx.lineCap='round';
    ctx.beginPath();ctx.moveTo(-4,c.r*.8);ctx.lineTo(-6+step,c.r*1.25);
    ctx.moveTo(5,c.r*.8);ctx.lineTo(7-step,c.r*1.25);ctx.stroke();
    ctx.fillStyle=`hsl(${c.hue} 65% 42%)`;
    ctx.beginPath();ctx.ellipse(0,6,c.r*.72,c.r*.95,0,0,7);ctx.fill();
    ctx.fillStyle=`hsl(${(c.hue+140)%360} 80% 62%)`;ctx.fillRect(-c.r*.72,c.r*.28,c.r*1.44,5);
    ctx.strokeStyle='#f2c79b';ctx.lineWidth=5;
    ctx.beginPath();ctx.moveTo(dir*c.r*.55,-2);
    ctx.lineTo(dir*c.r*1.05,-c.r*.55+Math.sin(c.wob*2)*4);ctx.stroke();
    ctx.fillStyle='#f2c79b';ctx.beginPath();ctx.arc(0,-c.r*.78,c.r*.42,0,7);ctx.fill();
    ctx.fillStyle='#241047';ctx.beginPath();ctx.arc(0,-c.r*.92,c.r*.43,Math.PI,0);ctx.fill();
    ctx.font='15px serif';ctx.fillText('🎉',dir*c.r*1.05,-c.r*.72);ctx.restore();}
  /* player: dhunuchi keeper with flame light + dance spin */
  if(player&&(state==='playing'||state==='paused')){const p=player,bob=Math.abs(Math.sin(p.walk))*4;
    const lamp=ctx.createRadialGradient(p.x,p.y,4,p.x,p.y,feverTime>0?150:105);
    lamp.addColorStop(0,feverTime>0?'#ff9d2e55':'#ffd76a3d');lamp.addColorStop(1,'#ffd76a00');
    ctx.fillStyle=lamp;ctx.beginPath();ctx.arc(p.x,p.y,feverTime>0?150:105,0,7);ctx.fill();
    ctx.fillStyle='#00000066';ctx.beginPath();ctx.ellipse(p.x,p.y+34,20,6,0,0,7);ctx.fill();
    ctx.save();ctx.translate(p.x,p.y-bob);
    if(danceSpin>0){if(!reducedMotion)ctx.rotate((.5-danceSpin)/.5*Math.PI*2);
      ctx.beginPath();ctx.arc(0,0,58,0,7);ctx.strokeStyle='#ffb3e2aa';ctx.lineWidth=4;ctx.stroke();
      ctx.beginPath();ctx.arc(0,0,44,0,7);ctx.strokeStyle='#ffd76a88';ctx.stroke();}
    ctx.scale(p.face,1);
    if(invuln>0&&danceSpin<=0&&Math.floor(elapsed*12)%2===0)ctx.globalAlpha=.4;
    if(shield>0){ctx.beginPath();ctx.arc(0,0,36,0,7);ctx.strokeStyle='#9be7ff';ctx.lineWidth=3;ctx.stroke();}
    ctx.beginPath();ctx.ellipse(0,4,21,30,0,0,7);ctx.strokeStyle='#ffd76acc';ctx.lineWidth=2.5;ctx.stroke(); // keeper outline: never lost in crowd
    ctx.fillStyle=feverTime>0?'#e65100':'#c21807';
    ctx.beginPath();ctx.ellipse(0,12,15,20,0,0,7);ctx.fill();
    ctx.fillStyle='#ffd76a';ctx.fillRect(-15,22,30,5);
    ctx.fillStyle='#f2c79b';ctx.beginPath();ctx.arc(0,-14,12,0,7);ctx.fill();
    ctx.fillStyle='#1c1030';ctx.beginPath();ctx.arc(0,-19,12,Math.PI,0);ctx.fill();
    ctx.strokeStyle='#f2c79b';ctx.lineWidth=6;
    ctx.beginPath();ctx.moveTo(8,2);ctx.lineTo(24,-8);ctx.stroke();
    ctx.font='26px serif';ctx.fillText('🪔',30,-12);
    ctx.restore();}
  for(const r of rockets){ctx.fillStyle=`hsl(${r.hue} 95% 72%)`;
    ctx.beginPath();ctx.arc(r.x,r.y,3,0,7);ctx.fill();}
  for(const p of particles){ctx.globalAlpha=Math.max(0,Math.min(1,p.life))*(p.smoke?.45:1);ctx.fillStyle=p.color;
    ctx.beginPath();ctx.arc(p.x,p.y,p.r,0,7);ctx.fill();}
  ctx.globalAlpha=1;
  for(const f of floaters){ctx.globalAlpha=Math.min(1,f.life);
    ctx.font='bold '+(f.size||17)+'px Verdana';
    ctx.lineWidth=4;ctx.strokeStyle='#10052add';ctx.strokeText(f.text,f.x,f.y); // dark outline: readable over rain/crowds
    ctx.fillStyle=f.color;ctx.fillText(f.text,f.x,f.y);}
  ctx.globalAlpha=1;ctx.strokeStyle='#9be7ff88';ctx.lineWidth=1.4;ctx.beginPath();
  for(const r of rain){ctx.moveTo(r.x,r.y);ctx.lineTo(r.x-4,r.y+15);}ctx.stroke();
  /* vignette lighting */
  ctx.fillStyle=GRAD.vignette;ctx.fillRect(0,0,W,H);
  if(state==='paused'){ctx.fillStyle='#10052ab8';ctx.fillRect(0,0,W,H);ctx.fillStyle='#ffd76a';
    ctx.font='bold 42px Georgia';ctx.fillText('⏸ Paused',W/2,H/2);}
  ctx.restore(); }
let rafId=null;
function loop(ts){ const dt=Math.min(.05,(ts-lastTime)/1000||0); lastTime=ts;
  update(dt); draw(); rafId=requestAnimationFrame(loop); }
rafId=requestAnimationFrame(loop);
document.addEventListener('visibilitychange',()=>{
  if(document.hidden&&state==='playing'){setState('paused');keys={};pointer=null;
    announce('Paused — tab hidden.');updateHUD();} });

/* ---------- input ---------- */
/* Focus guard: if a button/slider has keyboard focus, Space/Enter belong
   to that control (native behaviour) — the game must not also react.
   Buttons blur after click so Space during play always means "dance". */
function focusIsControl(e){ const t=e.target;
  return t&&(t.tagName==='BUTTON'||t.tagName==='INPUT'||t.tagName==='SELECT'); }
addEventListener('keydown',e=>{
  if(focusIsControl(e)&&(e.code==='Space'||e.code==='Enter'))return;
  keys[e.code]=true;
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
addEventListener('keyup',e=>keys[e.code]=false);
addEventListener('blur',()=>{keys={};pointer=null;});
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
function syncToggles(){ $('motionBtn').setAttribute('aria-pressed',reducedMotion);
  $('cbBtn').setAttribute('aria-pressed',shapeCues); }
function bind(id,fn){ $(id).onclick=e=>{fn();e.currentTarget.blur();}; }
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
bind('restartBtn',()=>{audio();startGame();});
/* audio latency calibration: shifts the on-beat window, persisted */
const offsetSlider=$('audioOffset'),offsetLabel=$('audioOffsetVal');
function syncOffset(){ offsetSlider.value=audioOffsetMs;
  offsetLabel.textContent=(audioOffsetMs>0?'+':'')+audioOffsetMs+' ms'; }
offsetSlider.addEventListener('input',()=>{ audioOffsetMs=+offsetSlider.value;
  try{localStorage.setItem('pandalRushAudioOffset',audioOffsetMs);}catch(e){}
  syncOffset(); });
offsetSlider.addEventListener('change',e=>e.currentTarget.blur());
syncOffset();
try{ const b=+localStorage.getItem('pandalRushBest')||0;
  if(b)$('bestLine').textContent='Best score: '+b; }catch(e){}
syncToggles(); resetPlayer(); spawnAmbient(); badgeLine();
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
          for(const it of items){const d=Math.hypot(it.x-player.x,it.y-player.y);
            if(d<bd){bd=d;best=it;}}
          if(best)pointer={x:best.x,y:best.y}; } } },120);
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
  get danceCD(){return danceCD},get tour(){return tour},get waveTimer(){return waveTimer},
  get beatPhase(){return beatPhase},get audioOffsetMs(){return audioOffsetMs},
  get audioGraph(){return AC?{state:AC.state,masterOut:master?master.numberOfOutputs:0,limiterOut:limiterNode?limiterNode.numberOfOutputs:0,dest:!!(limiterNode&&AC.destination)}:null},
  get waveMembers(){return crowds.filter(c=>c.wave).length},
  start:startGame,begin:beginStage,dance:tryDance,pause:togglePause};
if(DEMO)Object.assign(window.__pandalRush,{
  gotoStage:i=>{stageIdx=Math.max(0,Math.min(4,i));showStage();beginStage();},
  setHearts:n=>{hearts=n;updateHUD();},
  grantFever:()=>{fever=99;},
  waveNow:()=>spawnWave(),
  collectGoal:()=>{collected=STAGES[stageIdx].goal-1;
    items.push({x:player.x,y:player.y,r:16,bob:0,...ITEM_TYPES[0]});},
  hurtNow:()=>{invuln=0;shield=0;danceSpin=0;
    crowds.push({x:player.x,y:player.y,r:24,vx:0,vy:0,hue:0,wob:0,kx:0,ky:0});}
});
