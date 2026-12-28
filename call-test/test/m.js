const {open,S,ok,phone,links,enter,up,playing,O,fails}=require('./lib');
(async()=>{const b=await open();const l=await links('meeting');const ps=[];
for(let i=0;i<8;i++){const p=await b.mk(i===7?phone:{});await p.addInitScript(()=>{const g=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);navigator.mediaDevices.getUserMedia=c=>g(c.video?{...c,video:{width:320,height:180,frameRate:5}}:c)});ps.push(p);}
const t0=Date.now();await Promise.all(ps.map((p,i)=>enter(p,l.t,'직원'+(i+1))));
const u=await Promise.all(ps.map(p=>up(p,7,45000)));ok('여덟 명 모두 서로 연결',u.every(Boolean),u.join()+' '+(Date.now()-t0)+'ms');await S(2000);
const f=await playing(ps[0]);ok('영상 일곱 개',f.length===7&&f.every(x=>x>0),f);
const n=await b.mk();await enter(n,l.t,'아홉째');await S(1500);ok('아홉째 거절',/자리가 모두/.test(await n.textContent('#readyErr')));await n.close();
await ps[0].screenshot({path:'m_pc.png'});await ps[7].screenshot({path:'m_ph.png'});
await ps[3].click('#bOut');await ps[3].click('#dlg .main');await S(1500);ok('한 명 나가면 여섯 칸',await ps[0].locator('.tile').count()===6);
for(const p of ps)ok('오류 없음',!p.errs.length,[...new Set(p.errs)].slice(0,3));
console.log('실패',fails());await b.close();})().catch(e=>{console.error(e);process.exit(1)});
