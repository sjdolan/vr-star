// Can a fighter sit in a big ship's blind spot? node scripts/eval-swivel.mjs [seconds] [tries] [class...]   (needs vite on :5199, or PORT, and PW_PATH)
// A test fighter that flies like your ship (nose on the big ship, side thrusters, 0.3 s reaction) tries to stay 180 m dead astern of it.
// Prints: blind = share of the time no turret could reach it, longest = longest time in a row, dmg = damage it took.
// SW='{"enabled":false}' changes CONFIG.swivel for the run (that one = the old flying).
const PWM = await import(process.env.PW_PATH || 'playwright'); const { chromium } = PWM.default || PWM;
const SECS=+process.argv[2]||60,TRIES=+process.argv[3]||4,PORT=process.env.PORT||5199,classes=process.argv.length>4?process.argv.slice(4):['corvette','lance','bastion','hihat','tamburo','canticle'];
const b=await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader','--no-sandbox']});
async function run(cls){const p=await b.newPage({viewport:{width:320,height:180}});const errs=[];p.on('pageerror',e=>errs.push(String(e)));p.on('console',m=>{if(m.type()==='error'&&!/404|Failed to load/.test(m.text()))errs.push(m.text().slice(0,300))});
 await p.goto(`http://127.0.0.1:${PORT}/?lobby&once`);await p.waitForFunction(()=>window.__vrstar&&window.__vrstar.fighters,null,{timeout:120000});await p.waitForTimeout(4000);
 const r=await p.evaluate(async({cls,secs,sw})=>{const {CONFIG:CC}=await import('/src/config.js');if(CC.swivel)Object.assign(CC.swivel,sw);
  const {turretAllows}=await import('/src/weapons/turrets.js');
  const c=window.__vrstar;c.renderer.setAnimationLoop(null);c.game.state='playing';c.rhythm.begin(true);
  const spb=c.rhythm.spb,T0=c.elapsed+0.8,R=c.rhythm.cfg;
  c.rhythm.aiBeatReady=s=>{const x=(c.elapsed-T0)/spb,k=Math.floor(x);if(k<0||(x-k)*spb>0.06||s.__rhBeat===k)return false;s.__rhBeat=k;return Math.random()<R.aiFireChance;};
  c.rhythm.slotReady=(o,sl)=>{const h=spb/2,x=(c.elapsed-T0)/h,k=Math.floor(x);if(k<0||(x-k)*h>0.08||o.__rhSlot===k||!sl.includes(k%8))return false;o.__rhSlot=k;return true;};
  for(const f of c.fighters.all)f.configure(null);
  const B=c.fighters.all[0],S=c.fighters.all[1];B.configure({team:'A',name:'big',cls});S.configure({team:'B',name:'sit',cls:'talon'});
  c.ships=[c.player,B,S];c.player.dead=true;c.player.spectator=true;c.match.start(9);c.player.dead=true;c.player.spectator=true;
  const V=c.ship.position.constructor,dt=1/60;const vel=new V(),hist=[],g=new V(),w=new V(),fw=new V();
  const DIST=180;let nose=null,spd=30;const ng=new V(),NM=CC.thrusters.maxNudge;let init=false,back=new V(0,0,1);
  const drive=(f)=>{ if(B.dead)return;
   if(!init){init=true;f.position.copy(B.position).add(new V(0,0,DIST).applyQuaternion(B.quaternion));vel.copy(B.velocity);spd=B.velocity.length();}
   hist.push([B.position.clone(),B.quaternion.clone(),B.velocity.clone()]);if(hist.length>18)hist.shift();   // 0.3 s behind, like a person
   const[hp,hq,hv]=hist[0];g.copy(back).multiplyScalar(DIST).applyQuaternion(hq).add(hp).addScaledVector(hv,0.3);
   w.copy(g).sub(f.position).multiplyScalar(0.8).add(hv);const sp=w.length();if(sp>110)w.multiplyScalar(110/sp);
   // flies like your ship: goes where the nose points (nose kept within 35 deg of the big ship so it can shoot), plus side thrusters
   const to=B.position.clone().sub(f.position).normalize();const wn=w.clone().normalize();const an=wn.angleTo(to);if(an>0.61){const ax=to.clone().cross(wn);if(ax.lengthSq()<1e-6)ax.set(0,1,0);wn.copy(to).applyAxisAngle(ax.normalize(),0.61);}
   if(!nose)nose=to.clone();{const an2=nose.angleTo(wn),mr=85*Math.PI/180*dt;if(an2>1e-4){const ax=nose.clone().cross(wn);if(ax.lengthSq()>1e-9)nose.applyAxisAngle(ax.normalize(),Math.min(an2,mr));}}
   const wantS=Math.max(0,Math.min(110,w.dot(nose)));spd+=Math.max(-60*dt,Math.min(60*dt,wantS-spd));
   const lat=w.clone().addScaledVector(nose,-w.dot(nose));if(lat.length()>NM)lat.setLength(NM);ng.lerp(lat,Math.min(1,dt*3));vel.copy(nose).multiplyScalar(spd).add(ng);
   f.position.addScaledVector(vel,dt);Object.getPrototypeOf(f.velocity).copy.call(f.velocity,vel);
   f.quaternion.setFromRotationMatrix(new (c.ship.matrix.constructor)().lookAt(f.position,B.position,new V(0,1,0))); f.vel.copy(vel); };
  S.velocity.set=function(){return this;};S.mount=drive;S.active=true;
  const s={n:0,free:0,cov:0,maxFree:0};let run=0;const w0=performance.now();let y=w0;S.stats.damageTaken=0;B.stats.turretShots=0;
  let hitT=0;
  for(let i=0;i<secs*60;i++){c.elapsed+=dt;S.mount=drive;S.defenses.reset&&S.defenses.reset();B.defenses.reset&&B.defenses.reset();c.match.update(dt);c.entities.update(dt,c);
   if(B.dead||S.dead)continue;
   hitT-=dt;if(hitT<=0){hitT=0.7;B.hitAge=0;B.lastHitBy=S;}
   const T=(B.__ts||B.model&&B.turrets||[]);
   const ts=window.__ts&&window.__ts.get(B);
   s.n++;s.d=(s.d||0)+S.position.distanceTo(B.position);const l=S.position.clone().sub(B.position).normalize().applyQuaternion(B.quaternion.clone().invert());
   const parts=window.__parts||(window.__parts=(await import('/src/enemies/buildShip.js')).buildShipModel(cls,{ally:false,color:0xff0000,faction:B.faction&&B.faction!=='collective'?B.faction:null}).turrets.map(t=>Object.assign({},t,{blocked:t.blocked})));
   const n=parts.filter(t=>turretAllows(t,l)).length;s.cov+=n/parts.length;if(!n){s.free+=dt;run+=dt;s.maxFree=Math.max(s.maxFree,run);}else run=0;
   if(performance.now()-y>200){await new Promise(r=>setTimeout(r));y=performance.now();}
  }
  return{dist:Math.round(s.d/s.n),cls,blindPct:Math.round(100*s.free/(s.n*dt)),longest:+s.maxFree.toFixed(1),cov:Math.round(100*s.cov/s.n),shots:B.stats.turretShots,dmg:+S.stats.damageTaken.toFixed(0),ms:+((performance.now()-w0)/secs/60).toFixed(2),crashes:B.stats.crashes};
 },{cls,secs:SECS,sw:JSON.parse(process.env.SW||'{}')});await p.close();return{...r,errs:errs.slice(0,2)};}
const jobs=[];for(let i=0;i<TRIES;i++)for(const n of classes)jobs.push(n);const all={};
await Promise.all([0,1,2].map(async()=>{while(jobs.length){const n=jobs.shift();try{const o=await run(n);(all[n]=all[n]||[]).push(o);if(o.errs.length)console.log('ERR',n,o.errs);}catch(e){console.log('FAIL',n,String(e).slice(0,400));}}}));
for(const[n,a]of Object.entries(all)){const m=k=>+(a.reduce((x,o)=>x+o[k],0)/a.length).toFixed(1);console.log(n.padEnd(9),`blind ${m('blindPct')}%  longest ${m('longest')}s  dist ${m('dist')}  coverage ${m('cov')}%  shots ${m('shots')}  dmg ${m('dmg')}  crashes ${m('crashes')}  ms ${m('ms')}  (${a.length} runs)`);}
await b.close();
