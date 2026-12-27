'use strict';
/* ============ Pandal Rush — Durga Puja Night ============
   Original festival game. All art is code-drawn on canvas,
   all sound is synthesized with WebAudio. No external assets. */
const cv=document.getElementById('game'),ctx=cv.getContext('2d');
const W=960,H=540;
const $=id=>document.getElementById(id);
const STAGES=[
 {name:'Shashthi', goal:8,  crowd:3, speed:1.0, rain:0,  fact:'Shashthi opens the festival: the goddess Durga is welcomed to her earthly home, and the pandals light up for the first night of pandal-hopping.'},
 {name:'Saptami',  goal:10, crowd:4, speed:1.15,rain:0,  fact:'On Saptami morning, the Nabapatrika — nine sacred plants tied together — is bathed in the river and installed beside the goddess.'},
 {name:'Ashtami',  goal:12, crowd:5, speed:1.3, rain:14, fact:'Maha Ashtami is the grandest day: devotees offer anjali flowers, and the dhunuchi dance swirls fragrant smoke before the goddess.'},
 {name:'Navami',   goal:14, crowd:6, speed:1.45,rain:22, fact:'Navami is the last full day of celebration — bhog feasts, drum beats and streets packed with joyful crowds until late night.'},
 {name:'Dashami',  goal:16, crowd:8, speed:1.65,rain:10, fact:'Dashami bids farewell: sindoor khela, processions and immersion in the river — with the promise, “Asche bochor abar hobe” — she will return next year.'}
];
const ITEM_TYPES=[
 {kind:'light',emoji:'🪔',points:50, color:'#ffd76a'},
 {kind:'sweet',emoji:'🍮',points:30, color:'#ffb3e2'},
 {kind:'flower',emoji:'🌼',points:20,color:'#ffe27a'}
];
let state='title',stageIdx=0,score=0,combo=1,comboTimer=0,hearts=3,collected=0;
let player,items=[],crowds=[],particles=[],floaters=[],rain=[];
let keys={},pointer=null,lastTime=0,beatPhase=0,spawnTimer=0,powerTimer=0,shake=0,muted=false,shield=0,magnet=0,slow=0,invuln=0,elapsed=0;
const BEAT_MS=560; // dhak tempo

/* ---------- audio: synthesized dhak + chimes ---------- */
let AC=null;
function audio(){ if(!AC){ try{AC=new (window.AudioContext||window.webkitAudioContext)();}catch(e){} } if(AC&&AC.state==='suspended')AC.resume(); return AC; }
function tone(freq,dur,type,vol,slideTo){ if(muted||!audio())return; const t=AC.currentTime,o=AC.createOscillator(),g=AC.createGain();
  o.type=type;o.frequency.setValueAtTime(freq,t); if(slideTo)o.frequency.exponentialRampToValueAtTime(slideTo,t+dur);
  g.gain.setValueAtTime(vol,t);g.gain.exponentialRampToValueAtTime(.0001,t+dur);o.connect(g).connect(AC.destination);o.start(t);o.stop(t+dur); }
function dhak(strong){ tone(strong?92:74,.22,'sine',.5,48); tone(strong?190:150,.08,'triangle',.18,90); }
function chime(step){ const scale=[523,587,659,784,880,1047]; tone(scale[Math.min(step,5)],.35,'sine',.22); tone(scale[Math.min(step,5)]*2,.2,'sine',.07); }
function thud(){ tone(140,.3,'sawtooth',.25,60); }

/* ---------- setup ---------- */
function resetPlayer(){ player={x:W/2,y:H-110,r:20,vx:0,vy:0,face:1,walk:0}; }
function startGame(){ score=0;combo=1;hearts=3;stageIdx=0;elapsed=0; showStage(); }
function showStage(){ state='stage'; const s=STAGES[stageIdx];
  $('stageTitle').textContent='🌙 '+s.name+' Night';
  $('stageFact').textContent=s.fact+'  Goal: collect '+s.goal+' lights & offerings.';
  $('stageBtn').textContent='Begin '+s.name+' ▶';
  $('titleScreen').classList.add('hidden');$('endScreen').classList.add('hidden');$('stageScreen').classList.remove('hidden');
  updateHUD(); }
function beginStage(){ const s=STAGES[stageIdx]; collected=0;items=[];crowds=[];particles=[];floaters=[];rain=[];
  resetPlayer(); shield=magnet=slow=invuln=0; spawnTimer=0; powerTimer=9;
  for(let i=0;i<s.crowd;i++)spawnCrowd();
  for(let i=0;i<s.rain;i++)rain.push({x:Math.random()*W,y:Math.random()*H,v:340+Math.random()*220});
  for(let i=0;i<5;i++)spawnItem();
  $('stageScreen').classList.add('hidden'); state='playing'; audio(); updateHUD(); }
function spawnItem(){ const t=ITEM_TYPES[Math.random()<.55?0:(Math.random()<.5?1:2)];
  items.push({x:50+Math.random()*(W-100),y:120+Math.random()*(H-210),r:16,bob:Math.random()*6.28,...t}); }
function spawnCrowd(edge){ const s=STAGES[stageIdx],side=Math.random()<.5?-40:W+40;
  crowds.push({x:edge?side:Math.random()*W,y:150+Math.random()*(H-230),r:24+Math.random()*10,
    vx:(side<0?1:-1)*(55+Math.random()*70)*s.speed,vy:(Math.random()-.5)*40,hue:Math.random()*360,wob:Math.random()*6.28}); }
function spawnPower(){ const kinds=[{kind:'shield',emoji:'🛡'},{kind:'magnet',emoji:'🧲'},{kind:'slow',emoji:'⏳'}];
  const k=kinds[Math.floor(Math.random()*3)];
  items.push({x:60+Math.random()*(W-120),y:140+Math.random()*(H-240),r:17,bob:0,power:true,points:0,color:'#9be7ff',...k}); }
function burst(x,y,color,n){ for(let i=0;i<(n||14);i++){const a=Math.random()*6.28,v=40+Math.random()*150;
  particles.push({x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v-40,life:.7,color,r:2+Math.random()*3});} }
function floater(x,y,text,color){ floaters.push({x,y,text,color,life:1.1}); }
function updateHUD(){ $('score').textContent='Score '+score; $('stage').textContent='🌙 '+STAGES[stageIdx].name;
  $('hearts').textContent='❤'.repeat(Math.max(0,hearts))+'🖤'.repeat(Math.max(0,3-hearts));
  $('combo').textContent='Combo ×'+combo+(shield>0?'  🛡':'')+(magnet>0?'  🧲':'')+(slow>0?'  ⏳':'');
  $('goal').textContent='Light '+collected+'/'+STAGES[stageIdx].goal; }
function endGame(win){ state='end';
  let best=0; try{ best=+localStorage.getItem('pandalRushBest')||0;
    if(score>best){best=score;localStorage.setItem('pandalRushBest',best);} }catch(e){}
  $('endTitle').textContent=win?'🌅 Dashami Dawn — You Win!':'💨 The Flame Faded…';
  $('endText').textContent=(win?'You kept the dhunuchi flame alive through all five nights of Durga Puja. Asche bochor abar hobe — see you next year!':'The crowd surge scattered the smoke on '+STAGES[stageIdx].name+' night. The pandal lights still wait for you…')
    +'  Final score: '+score+' · Best: '+best+' · Time: '+Math.round(elapsed)+'s';
  $('endScreen').classList.remove('hidden'); if(win){chime(3);setTimeout(()=>chime(5),180);} }

/* ---------- update ---------- */
function update(dt){ if(state!=='playing')return; elapsed+=dt;
  const timeScale=slow>0?.45:1; dt*=timeScale;
  const prev=beatPhase; beatPhase+=dt*1000/BEAT_MS;
  if(Math.floor(beatPhase)>Math.floor(prev)){ dhak(Math.floor(beatPhase)%4===0); }
  $('beatfill').style.width=((beatPhase%1)*100)+'%';
  comboTimer-=dt; if(comboTimer<=0&&combo>1){combo=1;updateHUD();}
  shield=Math.max(0,shield-dt);magnet=Math.max(0,magnet-dt);slow=Math.max(0,slow-dt);invuln=Math.max(0,invuln-dt);
  let ax=0,ay=0; const ACC=1500;
  if(keys.ArrowLeft||keys.KeyA)ax-=ACC; if(keys.ArrowRight||keys.KeyD)ax+=ACC;
  if(keys.ArrowUp||keys.KeyW)ay-=ACC; if(keys.ArrowDown||keys.KeyS)ay+=ACC;
  if(pointer){ const dx=pointer.x-player.x,dy=pointer.y-player.y,d=Math.hypot(dx,dy);
    if(d>8){ax+=dx/d*ACC*1.4;ay+=dy/d*ACC*1.4;} }
  player.vx=(player.vx+ax*dt)*Math.pow(.0018,dt); player.vy=(player.vy+ay*dt)*Math.pow(.0018,dt);
  const sp=Math.hypot(player.vx,player.vy),MAX=330;
  if(sp>MAX){player.vx*=MAX/sp;player.vy*=MAX/sp;}
  player.x=Math.max(26,Math.min(W-26,player.x+player.vx*dt));
  player.y=Math.max(112,Math.min(H-34,player.y+player.vy*dt));
  if(Math.abs(player.vx)>20)player.face=player.vx>0?1:-1;
  player.walk+=sp*dt*.06;
  if(Math.random()<.55)particles.push({x:player.x+player.face*20,y:player.y-16,vx:(Math.random()-.5)*22,vy:-34-Math.random()*26,life:1.1,color:'#cfc4ff',r:3+Math.random()*4,smoke:true});
  spawnTimer-=dt; if(spawnTimer<=0&&items.filter(i=>!i.power).length<7){spawnItem();spawnTimer=.8;}
  powerTimer-=dt; if(powerTimer<=0){spawnPower();powerTimer=11+Math.random()*6;}
  for(const it of items){ it.bob+=dt*3;
    if(magnet>0&&!it.power){const dx=player.x-it.x,dy=player.y-it.y,d=Math.hypot(dx,dy);
      if(d<190&&d>1){it.x+=dx/d*260*dt;it.y+=dy/d*260*dt;}}
    const d=Math.hypot(it.x-player.x,it.y-player.y);
    if(d<it.r+player.r+4&&!it.dead){ it.dead=true;
      if(it.power){ if(it.kind==='shield')shield=8; if(it.kind==='magnet')magnet=8; if(it.kind==='slow')slow=6;
        floater(it.x,it.y-24,it.emoji+' Power!', '#9be7ff'); chime(4); burst(it.x,it.y,'#9be7ff',18); }
      else{ const onBeat=Math.abs((beatPhase%1))<.16||Math.abs((beatPhase%1)-1)<.16;
        if(onBeat){combo=Math.min(8,combo+1);comboTimer=4;}
        const pts=it.points*combo; score+=pts; collected++;
        floater(it.x,it.y-24,'+'+pts+(onBeat?' 🎵':''),onBeat?'#ffd76a':'#fff');
        chime(combo-1); burst(it.x,it.y,it.color,16);
        if(collected>=STAGES[stageIdx].goal){ updateHUD();
          if(stageIdx>=STAGES.length-1){endGame(true);} else {stageIdx++;hearts=Math.min(3,hearts+1);showStage();}
          return; } }
      updateHUD(); } }
  items=items.filter(i=>!i.dead);
  for(const c of crowds){ c.wob+=dt*4; c.x+=c.vx*dt; c.y+=c.vy*dt+Math.sin(c.wob)*22*dt;
    if(c.x<-60){c.x=W+50;c.y=150+Math.random()*(H-230);} if(c.x>W+60){c.x=-50;c.y=150+Math.random()*(H-230);}
    c.y=Math.max(120,Math.min(H-50,c.y));
    const d=Math.hypot(c.x-player.x,c.y-player.y);
    if(d<c.r+player.r-6&&invuln<=0){ if(shield>0){shield=0;invuln=1.6;floater(player.x,player.y-40,'🛡 Blocked!','#9be7ff');burst(player.x,player.y,'#9be7ff',20);chime(2);}
      else{ hearts--;invuln=1.8;combo=1;shake=14;thud();burst(player.x,player.y,'#ff5e5e',22);
        floater(player.x,player.y-40,'💥 Crowd surge!','#ff8a8a'); updateHUD();
        if(hearts<=0){endGame(false);return;} } } }
  for(const r of rain){ r.y+=r.v*dt;r.x+=40*dt; if(r.y>H){r.y=90;r.x=Math.random()*W;} }
  for(const p of particles){p.life-=dt;p.x+=p.vx*dt;p.y+=p.vy*dt;if(!p.smoke)p.vy+=260*dt;else p.r+=6*dt;}
  particles=particles.filter(p=>p.life>0);
  for(const f of floaters){f.life-=dt;f.y-=42*dt;} floaters=floaters.filter(f=>f.life>0);
  shake=Math.max(0,shake-60*dt);
}

/* ---------- draw: all original code-drawn art ---------- */
function draw(){ ctx.save();
  if(shake>0)ctx.translate((Math.random()-.5)*shake,(Math.random()-.5)*shake);
  const sky=ctx.createLinearGradient(0,0,0,H); sky.addColorStop(0,'#1b0b45');sky.addColorStop(.55,'#3a1466');sky.addColorStop(1,'#5c1a4d');
  ctx.fillStyle=sky;ctx.fillRect(-20,-20,W+40,H+40);
  ctx.fillStyle='#fff8'; for(let i=0;i<70;i++){const x=(i*137)%W,y=(i*89)%210;ctx.fillRect(x,y,2,2);}
  ctx.beginPath();ctx.arc(862,64,30,0,7);ctx.fillStyle='#ffeeb8';ctx.fill();
  ctx.beginPath();ctx.arc(850,56,26,0,7);ctx.fillStyle='#2a0f57';ctx.fill();
  ctx.fillStyle='#20083f'; ctx.fillRect(330,58,300,150);
  ctx.beginPath();ctx.moveTo(310,62);ctx.lineTo(480,6);ctx.lineTo(650,62);ctx.closePath();ctx.fillStyle='#2c0d52';ctx.fill();
  const glow=ctx.createRadialGradient(480,140,8,480,140,95);glow.addColorStop(0,'#ffd76acc');glow.addColorStop(1,'#ffd76a00');
  ctx.fillStyle=glow;ctx.beginPath();ctx.arc(480,140,95,0,7);ctx.fill();
  ctx.beginPath();ctx.arc(480,150,58,Math.PI,0);ctx.lineTo(538,208);ctx.lineTo(422,208);ctx.closePath();ctx.fillStyle='#12042a';ctx.fill();
  ctx.font='52px serif';ctx.textAlign='center';ctx.fillText('🙏',480,168);
  ctx.fillStyle='#180736';[0,120,700,820].forEach((x,i)=>ctx.fillRect(x,86+(i%2)*26,118,150));
  ctx.fillStyle='#ffd76a99';for(let i=0;i<36;i++){ctx.fillRect((i*61)%W,104+(i*37)%110,7,9);}
  for(let row=0;row<3;row++){ctx.beginPath();for(let x=0;x<=W;x+=16){const y=96+row*34+Math.sin(x/90+row)*13;x===0?ctx.moveTo(x,y):ctx.lineTo(x,y);}
    ctx.strokeStyle='#ffffff33';ctx.stroke();
    for(let x=8;x<W;x+=32){const y=96+row*34+Math.sin(x/90+row)*13+5;
      ctx.beginPath();ctx.arc(x,y,3.4,0,7);ctx.fillStyle=['#ffd76a','#ff5e8a','#6ae2ff','#9dff70'][(x/32+row)%4|0];ctx.fill();}}
  const st=ctx.createLinearGradient(0,208,0,H);st.addColorStop(0,'#33104f');st.addColorStop(1,'#170631');
  ctx.fillStyle=st;ctx.fillRect(-20,208,W+40,H-208+20);
  ctx.strokeStyle='#ffd76a2e';for(let i=0;i<9;i++){ctx.beginPath();ctx.moveTo(i*130-40,H);ctx.lineTo(430+i*14,208);ctx.stroke();}
  // marigold garlands on the pandal
  for(let g=0;g<5;g++){for(let i=0;i<=14;i++){const x=350+g*62+Math.sin(i/14*Math.PI)*10,y=66+i*10;
    ctx.beginPath();ctx.arc(x,y,4.4,0,7);ctx.fillStyle=i%2?'#ff9d2e':'#ffd76a';ctx.fill();}}
  // street food stalls
  [[26,'🍢'],[856,'🍧']].forEach(([x,e])=>{ctx.fillStyle='#2c0d52';ctx.fillRect(x,196,78,58);
    ctx.fillStyle='#c21807';ctx.beginPath();ctx.moveTo(x-6,198);ctx.lineTo(x+39,172);ctx.lineTo(x+84,198);ctx.closePath();ctx.fill();
    ctx.fillStyle='#ffd76a';ctx.fillRect(x+6,222,66,6);ctx.font='24px serif';ctx.fillText(e,x+39,220);});
  for(const it of items){const y=it.y+Math.sin(it.bob)*5;
    const g=ctx.createRadialGradient(it.x,y,2,it.x,y,30);g.addColorStop(0,it.color+'cc');g.addColorStop(1,it.color+'00');
    ctx.fillStyle=g;ctx.beginPath();ctx.arc(it.x,y,30,0,7);ctx.fill();
    ctx.font='30px serif';ctx.fillText(it.emoji,it.x,y+10);}
  for(const c of crowds){ctx.save();ctx.translate(c.x,c.y+Math.sin(c.wob)*3);
    const dir=c.vx>0?1:-1,step=Math.sin(c.wob*2)*7;
    ctx.strokeStyle='#2a1845';ctx.lineWidth=6;ctx.lineCap='round';
    ctx.beginPath();ctx.moveTo(-4,c.r*.8);ctx.lineTo(-6+step,c.r*1.25);ctx.moveTo(5,c.r*.8);ctx.lineTo(7-step,c.r*1.25);ctx.stroke(); // legs
    ctx.fillStyle=`hsl(${c.hue} 65% 42%)`;ctx.beginPath();ctx.ellipse(0,6,c.r*.72,c.r*.95,0,0,7);ctx.fill(); // festive outfit
    ctx.fillStyle=`hsl(${(c.hue+140)%360} 80% 62%)`;ctx.fillRect(-c.r*.72,c.r*.28,c.r*1.44,5); // sash
    ctx.strokeStyle='#f2c79b';ctx.lineWidth=5;
    ctx.beginPath();ctx.moveTo(dir*c.r*.55,-2);ctx.lineTo(dir*c.r*1.05,-c.r*.55+Math.sin(c.wob*2)*4);ctx.stroke(); // waving arm
    ctx.fillStyle='#f2c79b';ctx.beginPath();ctx.arc(0,-c.r*.78,c.r*.42,0,7);ctx.fill(); // head
    ctx.fillStyle='#241047';ctx.beginPath();ctx.arc(0,-c.r*.92,c.r*.43,Math.PI,0);ctx.fill(); // hair
    ctx.font='15px serif';ctx.fillText('🎉',dir*c.r*1.05,-c.r*.72);ctx.restore();}
  if(player&&(state==='playing'||state==='paused')){const p=player,bob=Math.abs(Math.sin(p.walk))*4;
    ctx.save();ctx.translate(p.x,p.y-bob);ctx.scale(p.face,1);
    if(invuln>0&&Math.floor(elapsed*12)%2===0)ctx.globalAlpha=.4;
    if(shield>0){ctx.beginPath();ctx.arc(0,0,36,0,7);ctx.strokeStyle='#9be7ff';ctx.lineWidth=3;ctx.stroke();}
    ctx.fillStyle='#c21807';ctx.beginPath();ctx.ellipse(0,12,15,20,0,0,7);ctx.fill();
    ctx.fillStyle='#ffd76a';ctx.fillRect(-15,22,30,5);
    ctx.fillStyle='#f2c79b';ctx.beginPath();ctx.arc(0,-14,12,0,7);ctx.fill();
    ctx.fillStyle='#1c1030';ctx.beginPath();ctx.arc(0,-19,12,Math.PI,0);ctx.fill();
    ctx.strokeStyle='#f2c79b';ctx.lineWidth=6;ctx.beginPath();ctx.moveTo(8,2);ctx.lineTo(24,-8);ctx.stroke();
    ctx.font='26px serif';ctx.fillText('🪔',30,-12);
    ctx.restore();}
  for(const p of particles){ctx.globalAlpha=Math.max(0,Math.min(1,p.life));ctx.fillStyle=p.color;
    ctx.beginPath();ctx.arc(p.x,p.y,p.r,0,7);ctx.fill();}
  ctx.globalAlpha=1;ctx.font='bold 17px Verdana';
  for(const f of floaters){ctx.globalAlpha=Math.min(1,f.life);ctx.fillStyle=f.color;ctx.fillText(f.text,f.x,f.y);}
  ctx.globalAlpha=1;ctx.strokeStyle='#9be7ff88';ctx.lineWidth=1.4;ctx.beginPath();
  for(const r of rain){ctx.moveTo(r.x,r.y);ctx.lineTo(r.x-4,r.y+15);}ctx.stroke();
  if(state==='paused'){ctx.fillStyle='#10052ab8';ctx.fillRect(0,0,W,H);ctx.fillStyle='#ffd76a';
    ctx.font='bold 42px Georgia';ctx.fillText('⏸ Paused',W/2,H/2);}
  ctx.restore(); }
function loop(ts){ const dt=Math.min(.05,(ts-lastTime)/1000||0); lastTime=ts; update(dt); draw(); requestAnimationFrame(loop); }
requestAnimationFrame(loop);

/* ---------- input ---------- */
addEventListener('keydown',e=>{ keys[e.code]=true;
  if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code))e.preventDefault();
  if(e.code==='KeyP')togglePause(); if(e.code==='KeyM')toggleMute();
  if(e.code==='Enter'||e.code==='Space'){ if(state==='title')startGame(); else if(state==='stage')beginStage(); else if(state==='end')startGame(); }});
addEventListener('keyup',e=>keys[e.code]=false);
function toGame(e){const r=cv.getBoundingClientRect();return{x:(e.clientX-r.left)*W/r.width,y:(e.clientY-r.top)*H/r.height};}
cv.addEventListener('pointerdown',e=>{pointer=toGame(e);cv.setPointerCapture(e.pointerId);});
cv.addEventListener('pointermove',e=>{if(pointer)pointer=toGame(e);});
cv.addEventListener('pointerup',()=>pointer=null); cv.addEventListener('pointercancel',()=>pointer=null);
function togglePause(){ if(state==='playing')state='paused'; else if(state==='paused')state='playing'; }
function toggleMute(){ muted=!muted; $('muteBtn').textContent=muted?'🔇 Muted (M)':'🔊 Sound (M)'; }
$('startBtn').onclick=()=>{audio();startGame();};
$('stageBtn').onclick=beginStage;
$('againBtn').onclick=startGame;
$('pauseBtn').onclick=togglePause;
$('muteBtn').onclick=toggleMute;
$('restartBtn').onclick=()=>{audio();startGame();};
resetPlayer(); updateHUD();
/* demo mode (?demo=1): autopilot for screenshots / automated play-test */
if(new URLSearchParams(location.search).has('demo')){
  setTimeout(()=>{ startGame(); beginStage();
    setInterval(()=>{ if(state==='stage')beginStage();
      if(state==='playing'&&items.length){ let best=null,bd=1e9;
        for(const it of items){const d=Math.hypot(it.x-player.x,it.y-player.y);if(d<bd){bd=d;best=it;}}
        if(best)pointer={x:best.x,y:best.y}; } },120);
  },400);
}
/* test hook (read-only state for automated checks) */
window.__pandalRush={get state(){return state},get score(){return score},get stage(){return STAGES[stageIdx].name},
  get collected(){return collected},get hearts(){return hearts},start:startGame,begin:beginStage};
