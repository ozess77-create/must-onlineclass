const {open,S,ok,phone,enter,up,O,fails}=require('./lib');(async()=>{const b=await open();const p=await b.mk(phone);await p.addInitScript(()=>{navigator.share=async d=>{window.__sh=d.url}});
await p.goto(O);await p.screenshot({path:'h1.png'});await p.click('#make .main');ok('암호 없이는 안 됨',/직원 암호/.test(await p.textContent('#makeErr')));
await p.fill('#code','x');await p.click('#make .main');await S(500);ok('틀린 암호',/맞지/.test(await p.textContent('#makeErr')));
await p.fill('#code','test-code');await p.click('#make .main');await p.waitForSelector('#links:visible');await p.screenshot({path:'h2.png'});await p.click('[data-copy=s]');const u=await p.evaluate(()=>window.__sh);ok('휴대폰 보내기',/#v=/.test(u));
ok('암호는 저장 안 함',!(await p.evaluate(()=>JSON.stringify(localStorage))).includes('test-code'));
await p.goto(O+'/?2');ok('두 번째는 암호 안 물음',!await p.isVisible('#codeBox'));await p.screenshot({path:'h3.png'});await p.click('#make .main');await p.waitForSelector('#links:visible');
const st=await p.evaluate(()=>localStorage.call_staff);const z=await b.mk();await z.goto(O+'/#v='+st);ok('잘린 링크 안내',/열 수 없는/.test(await z.textContent('#eTitle'))&&!await z.isVisible('#home'));const no=await z.evaluate(st=>new Promise(r=>{const w=new WebSocket('ws://localhost:8787/ws?v='+st);w.onmessage=e=>r(e.data)}),st);ok('직원 표로는 방에 못 들어감',/link/.test(no),no);await z.close();
const v=await p.evaluate(()=>{document.querySelector('[data-copy=s]').click();return new Promise(r=>setTimeout(()=>r(window.__sh),200))});
await p.click('#goTeacher');await p.waitForSelector('#ready:visible');await p.fill('#name','정예시');await p.waitForFunction(()=>!document.getElementById('join').disabled);await p.click('#join');
const s=await b.mk();await enter(s,v.split('#v=')[1],'김가상');ok('연결',await up(p,1)&&await up(s,1));await S(1200);ok('지난 시간 표시',/^0:0/.test(await s.textContent('#cTime')),await s.textContent('#cTime'));
await p.evaluate(()=>{localStorage.call_staff='bad.bad'});await p.goto(O+'/?3');await p.click('#make .main');await S(500);ok('표가 못 쓰게 되면 다시 물음',await p.isVisible('#codeBox'));
for(const x of [p,s])ok('오류 없음',!x.errs.length,x.errs.slice(0,2));console.log('실패',fails());await b.close();})().catch(e=>{console.error(e);process.exit(1)})
