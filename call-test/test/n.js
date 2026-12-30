// 시계, 질문지 남기기, 도움(기기 다시 켜기·바꾸기·다시 잇기), 말하는 사람, 끝난 화면
const {open,S,ok,phone,links,enter,up,playing,O,fails}=require('./lib');
(async()=>{const b=await open();const l=await links('interview',50);
const pad={viewport:{width:820,height:1180},hasTouch:true,userAgent:'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15'};
const t=await b.mk(),g=await b.mk(pad);await g.addInitScript(()=>Object.defineProperty(navigator,'maxTouchPoints',{get:()=>5}));const s=await b.mk(phone);
await s.goto(O+'/#v='+l.s);await s.fill('#name','이샘플');await s.click('#sndTest');await S(300);ok('소리 들어 보기',/안 들리면/.test(await s.textContent('#sndMsg')));
await enter(t,l.t,'정예시');const t2=await b.mk();await enter(t2,l.t,'한샘플');ok('면접관 둘 연결',await up(t,1));await S(1500);
ok('학생이 없으면 시계가 안 흐름',await t.textContent('#cTime')==='50:00',await t.textContent('#cTime'));ok('학생 링크 단추',await t.isVisible('#dInv'));await t2.click('#bOut');await t2.click('#dlg .main');await S(400);await t2.close();
await enter(g,l.g,'문가상');await t.waitForSelector('#alert .deny:visible');await t.click('#alert button:not(.deny)');
await s.click('#join');ok('셋 연결',(await Promise.all([t,s,g].map(p=>up(p,2,30000)))).every(Boolean));await S(1200);
ok('학생이 오면 흐름',/^49:5/.test(await t.textContent('#cTime')));ok('학생이 오면 링크 단추 사라짐',!await t.isVisible('#dInv'));
ok('아이패드를 휴대폰처럼 다룸',await g.evaluate(()=>phoneUA));
await s.waitForSelector('.nm.on',{timeout:6000}).then(()=>ok('말하는 사람 이름표',true),()=>ok('말하는 사람 이름표',false));
await t.fill('#qNew','요일마다 다른 까닭은?');await t.click('#qAdd .line');await S(400);ok('넣기만 하면 학생에게 안 보임',!await s.isVisible('#qShow'));
await t.fill('#qNew','가장 어려웠던 점은?');await t.click('#qNow');await S(500);ok('바로 보이기',await s.textContent('#qShow')==='가장 어려웠던 점은?');ok('다른 면접관 질문지에도 보이는 중',/가장 어려웠던/.test(await g.textContent('#qs .on')));
const same=await s.evaluate(()=>(window.__s=__call.sess,1));
await s.click('#bHelp');await s.click('#hSnd');await S(300);await s.click('#hMicBtn');await S(1200);ok('마이크 다시 켜기',/다시 켰어요/.test(await s.textContent('#hMicMsg')),await s.textContent('#hMicMsg'));
await s.click('#hCamBtn');await S(1200);ok('카메라 다시 켜기',/다시 켰어요/.test(await s.textContent('#hCamMsg')));
if(await s.isVisible('#hMic')){await s.selectOption('#hMic',{index:1});await S(1200);ok('다른 마이크로',/다시 켰어요/.test(await s.textContent('#hMicMsg')));}
ok('연결은 그대로',await s.evaluate(()=>__call.sess===window.__s&&__call.sess.ok));await S(1500);let f=await playing(t);ok('바꾼 뒤에도 영상',f.every(x=>x>3),f);
await s.click('#hNet');await S(300);await s.click('#helpClose');ok('다시 잇기',await s.waitForFunction(()=>__call.sess!==window.__s&&__call.sess.ok,null,{timeout:15000}).then(()=>1,()=>0)&&await up(s,2)&&await up(t,2));
await s.click('#bCam');await S(800);await s.click('#bHelp');await s.click('#hCamBtn');await S(2500);await s.click('#helpClose');f=await playing(t);ok('꺼 둔 카메라를 도움에서 켜기',f.every(x=>x>3),f);
await t.reload();await t.waitForFunction(()=>!document.getElementById('join').disabled);await t.click('#join');await up(t,2);ok('새로고침해도 질문 남음',/요일마다/.test(await t.textContent('#qs')));
const c0=await t.textContent('#cTime');ok('새로고침해도 시계 이어짐',c0!=='50:00',c0);
for(const [p,n,seen] of [[s,'학생',false],[g,'외부 면접관',false],[t,'우리 직원',true]]){await p.click('#bOut');await p.click('#dlg .main');await S(500);ok(n+' 끝 화면 시험용 숫자 '+(seen?'있음':'없음'),(await p.isVisible('#eNetBox'))===seen);}
for(const p of [t,s,g]){const e=p.errs.filter(x=>!/RTCP mux/.test(x));if(e.length<p.errs.length)console.log('참고 받는 쪽을 새로 이음(가짜 SFU에서 전부터 있던 일)',p.errs.length-e.length);ok('오류 없음',!e.length,[...new Set(e)].slice(0,3));}
console.log('실패',fails());await b.close();})().catch(e=>{console.error(e);process.exit(1)});
