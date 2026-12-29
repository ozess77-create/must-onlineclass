const {open,S,ok,phone,links,enter,up,O,fails}=require('./lib');(async()=>{const b=await open();const l=await links('interview',50);
const c=await b.newContext({viewport:{width:1280,height:800},permissions:['clipboard-read','clipboard-write']});const t=await c.newPage();t.errs=[];t.on('pageerror',e=>t.errs.push(e.message));
await enter(t,l.t,'정예시');await S(1000);await t.screenshot({path:'v1.png'});ok('기다리는 화면에 링크',await t.locator('#waitInv button').count()===2);
await t.click('#waitInv button');await S(200);const su=await t.evaluate(()=>navigator.clipboard.readText());const s=await b.mk(phone);await enter(s,su.split('#v=')[1],'김가상');ok('복사한 학생 링크로 연결',await up(t,1)&&await up(s,1));
ok('학생으로 들어옴',!await s.isVisible('#bPan')&&!await s.isVisible('#bInv')&&await s.evaluate(()=>!document.querySelector('#invRows button')));
await t.click('#bInv');await S(200);await t.screenshot({path:'v2.png'});await t.locator('#invRows button').nth(1).click();const gu=await t.evaluate(()=>navigator.clipboard.readText());await t.click('#invClose');
const g=await b.mk();await enter(g,gu.split('#v=')[1],'외부');await t.waitForSelector('#alert .deny:visible');await t.click('#alert button:not(.deny)');ok('외부 면접관 링크',await up(g,2));ok('외부 면접관은 초대 못 함',!await g.isVisible('#bInv'));
const lm=await links('meeting');const m=await b.mk(phone);await m.addInitScript(()=>{navigator.share=async d=>{window.__sh=d.url}});await enter(m,lm.t,'직원');await S(900);await m.screenshot({path:'v3.png'});await m.click('#waitInv button');ok('회의 링크 보내기',/#v=/.test(await m.evaluate(()=>window.__sh)));
const lt=await links('1on1');const p=await b.mk(phone);await enter(p,lt.t,'선생님폰');await S(900);await p.screenshot({path:'v4.png'});ok('폰 단추 줄 넘치지 않음',await p.evaluate(()=>document.querySelector('.ctl').scrollWidth<=innerWidth));
for(const x of [t,s,g,m,p])ok('오류 없음',!x.errs.length,x.errs.slice(0,2));console.log('실패',fails());await b.close();})().catch(e=>{console.error(String(e).slice(0,400));process.exit(1)})
