'use strict';
/* 머스트 룸 화상수업 시험판
   - 영상·소리는 각자 Cloudflare 로 한 번만 보내고, 나머지 사람 것을 받아 온다. 저장도 녹화도 없다.
   - 누가 있는지, 질문, 화면 짚기는 수업방 서버(/ws)가 전한다. 선생님 메모는 어디로도 보내지 않는다. */
const $ = id => document.getElementById(id);
const rid = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => b.toString(16).padStart(2, '0')).join('');
const KIND = { '1on1': '1대1 수업', makeup: '보충 수업', interview: '3대1 모의면접', meeting: '직원 회의' };
const SAMPLE_Q = {
  interview: ['우리 학교에 지원한 이유를 말해 보세요.', '가장 깊이 탐구한 주제와 그 과정을 설명해 보세요.', '의견이 달랐던 친구와 어떻게 풀었나요?', '최근에 읽은 책에서 동의하지 않는 부분이 있었나요?'],
  other: ['지난 시간에 고치기로 한 부분을 읽어 보세요.', '이 문단에서 가장 하고 싶은 말은 무엇인가요?'],
};
// 아이패드와 큰 안드로이드 태블릿은 스스로를 PC 라고 알리므로 손가락으로 누르는지도 함께 본다
const phoneUA = /Android|iPhone|iPad/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh|X11; Linux/i.test(navigator.userAgent));
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };
const isMeet = u => /^https:\/\/meet\.google\.com\/[a-z0-9-]+$/i.test(u || '');

/* ── 주소: #v=서명된 표&n=이름. 표 안의 수업·역할·기한은 서버가 확인한다. ── */
const P = new URLSearchParams(location.hash.slice(1));
const pass = P.get('v') || '';
const T = (() => { try { return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(pass.split('.')[0].replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)))); } catch { return null; } })();
const room = T?.r || null, kind = KIND[T?.k] ? T.k : '1on1', mins = T?.d || 0, guest = !!T?.g;
const role = ['t', 'm'].includes(T?.w) ? T.w : 's';
const meet = isMeet(T?.m) ? T.m : '';
const noun = kind === 'meeting' ? '회의' : kind === 'interview' ? '면접' : '수업';
document.querySelector('.trial').hidden = !!T;   // 학생과 외부 면접관에게는 '직원 시험판'을 보이지 않는다
addEventListener('hashchange', () => location.reload());

function show(id) { document.body.dataset.v = id; for (const k of ['home', 'ready', 'call', 'end']) $(k).hidden = k !== id; $('top').hidden = id === 'call'; scrollTo(0, 0); }
async function copy(text, btn) {
  try { await navigator.clipboard.writeText(text); }
  catch { const t = document.createElement('textarea'); t.value = text; document.body.append(t); t.select(); document.execCommand('copy'); t.remove(); }
  const old = btn.textContent; btn.textContent = '복사했어요'; setTimeout(() => btn.textContent = old, 1600);
}
document.querySelectorAll('.meetLink').forEach(a => { if (meet) { a.href = meet; a.hidden = false; } });

/* 휴대폰은 카톡 등을 고르는 창을 열고, PC 는 복사한다 */
async function send(url, btn) {
  if (phoneUA && navigator.share) { try { await navigator.share({ url }); } catch (e) { if (e.name !== 'AbortError') copy(url, btn); } } else copy(url, btn);
}

/* 수업 화면 안에서 링크 보내기. 아직 아무도 없을 때는 가운데에, 그 뒤에는 '초대' 단추에 둔다. */
function invite(links) {
  const label = phoneUA && navigator.share ? '보내기' : '복사', names = [['s', '학생 링크'], ['g', '외부 면접관 링크'], ['t', kind === 'meeting' ? '참석자 링크' : kind === 'interview' ? '면접관 링크' : '선생님 링크']].filter(([k]) => links[k]);
  const url = k => `${location.origin}/#v=${links[k]}`, btn = (c, text, k) => { const b = document.createElement('button'); b.type = 'button'; b.className = c; b.textContent = text; b.onclick = () => send(url(k), b); return b; };
  $('invRows').replaceChildren(...names.map(([k, t]) => { const r = div('row'), b = document.createElement('b'); b.textContent = t; r.append(b, btn('btn line', label, k)); return r; }));
  $('waitInv').replaceChildren(...names.slice(0, names.length > 1 ? names.length - 1 : 1).map(([k, t], i) => btn(i ? 'btn line' : 'btn main', `${t} ${label}`, k)));
  if (links.s) { $('dInv').textContent = `학생 링크 ${label}`; $('dInv').onclick = () => send(url('s'), $('dInv')); }
  $('bInv').hidden = false; $('bInv').onclick = () => $('inv').showModal(); $('invClose').onclick = () => $('inv').close();
}

/* ── 1. 수업방 열기 ── */
function home() {
  show('home');
  let made = null;
  $('meet').value = store.get('call_meet') || '';
  $('codeBox').hidden = !!store.get('call_staff');
  document.querySelectorAll('[name=kind]').forEach(r => r.onchange = () => $('mins').value = r.value === 'interview' ? '50' : '0');
  const link = w => `${location.origin}/#v=${made.links[w]}`;
  $('make').noValidate = true;
  $('make').onsubmit = async e => {
    e.preventDefault();
    const m = $('meet').value.trim().replace(/[?#].*$/, ''), err = t => { $('makeErr').textContent = t; }, b = $('make').querySelector('.main');
    if (m && !isMeet(m)) { err('미트 주소는 https://meet.google.com/ 으로 시작해야 해요.'); $('more').open = true; $('meet').focus(); return; }
    if (!$('codeBox').hidden && !$('code').value) { err('직원 암호를 적어 주세요.'); $('code').focus(); return; }
    err(''); store.set('call_meet', m); b.disabled = true;
    const k = document.querySelector('[name=kind]:checked').value;
    const r = await fetch('/api/links', { method: 'POST', body: JSON.stringify({ code: $('code').value, staff: store.get('call_staff') || '', k, d: $('mins').value, days: $('days').value, m }) }).catch(() => null);
    const j = await r?.json().catch(() => null); b.disabled = false;
    if (!j?.links) {
      if (j?.error === 'ask') { store.set('call_staff', ''); $('codeBox').hidden = false; $('code').focus(); }
      err(j?.error === 'ask' ? '직원 암호를 다시 적어 주세요.' : j?.error === 'code' ? '직원 암호가 맞지 않아요.' : j?.error === 'wait' ? '여러 번 틀려 잠시 막았어요. 10분 뒤에 다시 해 주세요.'
        : j?.error === 'setup' ? `아직 넣지 않은 설정값이 있어요: ${j.missing.join(', ')}` : '수업방을 열지 못했어요. 인터넷을 확인하고 다시 눌러 주세요.');
      return;
    }
    store.set('call_staff', j.staff); $('code').value = ''; $('codeBox').hidden = true;
    made = j;
    const mt = k === 'meeting', iv = k === 'interview';
    $('tName').textContent = mt ? '참석자 링크' : iv ? '면접관 링크' : '선생님 링크';
    $('tNote').textContent = mt ? '회의에 들어올 직원에게 보내세요. 8명까지 들어옵니다' : iv ? '우리 선생님인 면접관에게 보내세요' : '다른 기기에서 선생님으로 들어올 때 씁니다';
    $('sRow').hidden = mt; $('gRow').hidden = !iv;
    const u = new Date(j.until);
    $('until').textContent = `${u.getMonth() + 1}월 ${u.getDate()}일 ${hm(u)}까지 열리는 링크입니다. 이번 달 사용량 ${(j.used / 1e9).toFixed(1)}GB / ${Math.round(j.limit / 1e9)}GB`;
    $('goTeacher').textContent = mt ? '회의 들어가기' : iv ? '면접관으로 들어가기' : '선생님으로 들어가기';
    $('make').hidden = true; $('links').hidden = false;
  };
  if (phoneUA && navigator.share) document.querySelectorAll('[data-copy]').forEach(b => { b.textContent = '보내기'; });
  document.querySelectorAll('[data-copy]').forEach(b => b.onclick = () => send(link(b.dataset.copy), b));
  $('goTeacher').onclick = () => { location.href = link('t'); };
  $('again').onclick = () => { $('make').hidden = false; $('links').hidden = true; };
}

/* ── 2. 들어가기 전 확인 ── */
const local = { audio: null, video: null, screen: null, mic: true, cam: true };
const V = { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 24, max: 30 } };
const A = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
let camId = '', micId = '', facing = { facingMode: 'user' };
const vc = () => ({ ...V, ...(camId ? { deviceId: { exact: camId } } : facing) });
const ac = () => ({ ...A, ...(micId ? { deviceId: { exact: micId } } : {}) });

async function openMedia() {
  $('readyErr').textContent = '';
  if (!navigator.mediaDevices || !window.RTCPeerConnection) {
    $('pvMsg').textContent = '이 브라우저에서는 화상수업을 쓸 수 없어요. 크롬이나 사파리로 열어 주세요.'; return false;
  }
  let s = null, err = null;
  try { s = await navigator.mediaDevices.getUserMedia({ audio: ac(), video: vc() }); }
  catch (e) {
    err = e;
    try { s = await navigator.mediaDevices.getUserMedia({ audio: ac() }); } catch (e2) { err = e2; }
  }
  if (s) {
    local.audio?.stop(); local.video?.stop();
    local.audio = s.getAudioTracks()[0] || null; local.video = s.getVideoTracks()[0] || null;
    if (local.audio) local.audio.enabled = local.mic;
  }
  local.cam = !!local.video;
  $('pv').srcObject = local.video ? new MediaStream([local.video]) : null;
  $('pvMsg').hidden = !!local.video;
  if (!local.audio) {
    $('pvMsg').textContent = '카메라와 마이크가 꺼져 있어요';
    $('readyErr').textContent = err && err.name === 'NotAllowedError'
      ? '카메라와 마이크를 허용해 주세요.\n주소창 왼쪽 단추 → 권한 → 카메라·마이크 허용 → 새로고침'
      : '마이크를 찾지 못했어요. 다른 앱이 쓰고 있는지 확인하고 새로고침해 주세요.';
  } else if (!local.video) $('pvMsg').textContent = '카메라 없이 목소리로 들어갑니다';
  $('camOk').hidden = !local.video; $('camMsg').textContent = local.video ? '얼굴이 가운데 오게 맞춰 주세요' : '카메라 없이 들어갈 수 있어요';
  $('join').disabled = !local.audio;
  $('micBox').hidden = !local.audio; $('micOk').hidden = true;
  if (local.audio) meter(local.audio);
  listDevices();
  return !!local.audio;
}
async function listDevices() {
  const d = await navigator.mediaDevices.enumerateDevices().catch(() => []);
  for (const [t, sels, cur] of [['videoinput', ['camSel', 'hCam'], local.video], ['audioinput', ['micSel', 'hMic'], local.audio], ['audiooutput', ['hSpk'], null]]) {
    const l = d.filter(x => x.kind === t && x.deviceId), id = t === 'audiooutput' ? spkId : cur?.getSettings?.().deviceId;
    for (const s of sels) {
      $(s).hidden = l.length < 2 || (t === 'audiooutput' && !HTMLMediaElement.prototype.setSinkId);
      $(s).replaceChildren(...l.map((x, i) => new Option(x.label || `${i + 1}번`, x.deviceId)));
      if (id && l.some(x => x.deviceId === id)) $(s).value = id;
    }
  }
}
navigator.mediaDevices?.addEventListener?.('devicechange', () => listDevices());
/* 들리는지 확인하는 짧은 소리. 막혀 있던 소리도 이때 풀린다. */
let spkId = '';
async function chime() {
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)(); await actx.resume();
    if (spkId && actx.setSinkId) await actx.setSinkId(spkId).catch(() => {});
    [[523, 0], [659, .18], [784, .36]].forEach(([f, at]) => {
      const o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime + at;
      o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.25, t + .03); g.gain.exponentialRampToValueAtTime(.001, t + .5);
      o.connect(g).connect(actx.destination); o.start(t); o.stop(t + .55);
    });
    return true;
  } catch { return false; }
}
let actx = null, meterOn = 0;
function meter(track) {
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const an = actx.createAnalyser(); an.fftSize = 512;
    actx.createMediaStreamSource(new MediaStream([track])).connect(an);
    const buf = new Uint8Array(an.fftSize), me = ++meterOn;
    (function tick() {
      if (me !== meterOn) return;
      an.getByteTimeDomainData(buf);
      let m = 0; for (const b of buf) m = Math.max(m, Math.abs(b - 128));
      $('lv').style.width = Math.min(100, m * 1.6) + '%';
      if (m > 12 && $('micOk').hidden) { $('micOk').hidden = false; $('lvMsg').textContent = '지금 목소리 크기예요'; }
      requestAnimationFrame(tick);
    })();
  } catch {}
}
const enterText = noun + ' 들어가기';
function ready() {
  show('ready');
  $('rRole').textContent = KIND[kind] + (mins ? ` ${mins}분` : '') + ' · ' + (role === 'm' ? '참석자로 들어가요' : role === 't' ? (kind === 'interview' ? '면접관으로 들어가요' : '선생님으로 들어가요') : '학생으로 들어가요');
  $('join').textContent = enterText;
  $('name').value = (P.get('n') || '').slice(0, 12) || store.get('call_name_' + role) || '';
  const door = kind === 'interview' ? '면접실 앞이에요' : kind === 'meeting' ? '회의실 앞이에요' : '수업방 앞이에요', hello = () => { const n = $('name').value.trim(); $('rKind').replaceChildren(...(n && role === 's' ? [n + ' 학생,', document.createElement('br')] : []), door); };
  hello(); $('name').oninput = hello;
  $('sndTest').onclick = async () => { $('sndMsg').textContent = await chime() ? '안 들리면 소리 크기와 이어폰을 확인해 주세요' : '이 기기에서는 미리 들어 볼 수 없어요'; $('sndTest').textContent = '다시 듣기'; };
  const ua = navigator.userAgent;
  if (/KAKAOTALK/i.test(ua)) {   // 카톡 안 브라우저는 카메라가 막히는 기기가 있어 기본 브라우저로 연다
    location.href = 'kakaotalk://web/openExternal?url=' + encodeURIComponent(location.href);
    $('readyErr').textContent = '카카오톡 안에서는 카메라가 안 될 수 있어요. 메뉴에서 다른 브라우저로 열기를 눌러 주세요.';
  }
  openMedia();
  $('camSel').onchange = e => { camId = e.target.value; openMedia(); };
  $('micSel').onchange = e => { micId = e.target.value; openMedia(); };
  $('pv').onclick = () => actx?.resume();
  $('join').onclick = join;
}

/* ── 3. 수업 ── */
const me = { id: '', key: '', name: '', role };
const peers = new Map();
let startAt = 0, inCall = false, question = null, myQuestion = null, wake = null, waiting = [];
const log = [], net = { drops: 0, rtt: [], lost: 0, recv: 0, relay: false, joined: 0, failed: new Set() };
const sleep = ms => new Promise(r => setTimeout(r, ms));

const NO = {
  full: ['자리가 모두 찼어요', `${noun}방에 들어올 수 있는 사람이 모두 들어와 있어요.`],
  hold: ['학생 자리를 비워 두었어요', '선생님은 세 명까지 들어올 수 있어요.'],
  link: ['열 수 없는 링크예요', '받은 링크를 처음부터 끝까지 다시 복사해서 열어 주세요.'],
  expired: ['기한이 지난 링크예요', '선생님께 새 링크를 받아 주세요.'],
  denied: ['들어갈 수 없어요', '담당 선생님께 확인해 주세요.'],
  over: ['이번 달 사용량을 다 썼어요', '구글 미트로 이어서 해 주세요.'],
  long: ['시간이 오래 지나 방을 닫았어요', '더 하려면 새 수업방을 만들어 주세요.'],
  moved: ['다른 창에서 들어왔어요', '이 창은 닫아도 됩니다.'],
};

/* 수업방 서버와의 연결. 끊기면 스스로 다시 붙고, 그동안 영상과 소리는 그대로 흐른다. */
const hub = { ws: null, on: false, want: false, tries: 0, heard: 0, n: 0, calls: new Map(), ice: null };
const tell = m => { if (hub.on) hub.ws.send(JSON.stringify(m)); };
function connect() {
  const ws = hub.ws = new WebSocket(`${location.origin.replace(/^http/, 'ws')}/ws?v=${encodeURIComponent(pass)}`);
  hub.heard = Date.now();
  ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', key: me.key, name: me.name, sid: sess?.up.sid || '' }));
  ws.onmessage = e => { if (hub.ws !== ws) return; hub.heard = Date.now(); if (e.data !== 'pong') onHub(JSON.parse(e.data)); };
  ws.onclose = e => {
    if (hub.ws !== ws) return;
    hub.on = false; for (const c of hub.calls.values()) c({ error: 'net' }); hub.calls.clear();
    if (e.reason === 'moved') return stop('moved');
    if (hub.want) setTimeout(() => hub.want && hub.ws === ws && connect(), Math.min(8000, 500 * 2 ** hub.tries++));
  };
}
setInterval(() => {
  if (!hub.want || hub.ws?.readyState !== 1) return;
  if (Date.now() - hub.heard > 15000) { const w = hub.ws; w.onclose({}); w.close(); } else hub.ws.send('ping');
}, 5000);
const ask = (op, sid, body) => new Promise(done => {
  if (!hub.on) return done({ error: 'net' });
  const n = ++hub.n, end = r => { clearTimeout(t); hub.calls.delete(n); done(r); }, t = setTimeout(end, 12000, { error: 'net' });
  hub.calls.set(n, end); tell({ t: 'sfu', n, op, sid, body });
});
function stop(why) {
  const [a, b] = NO[why] || NO.link; hub.want = false;
  if (inCall) return leave(a, b);
  hub.ws?.close(); joinReady(`${a}\n${b}`);
}
function joinReady(msg) { $('readyErr').textContent = msg || ''; $('join').disabled = false; $('join').textContent = enterText; }

async function join() {
  const name = $('name').value.trim();
  if (!name) { $('readyErr').textContent = '이름을 적어 주세요.'; $('name').focus(); return; }
  if (!local.audio && !await openMedia()) return;
  joinReady(); $('join').disabled = true; $('join').textContent = '들어가는 중';
  store.set('call_name_' + role, name); me.name = name;
  try { me.key = sessionStorage.getItem('call_key') || rid(16); sessionStorage.setItem('call_key', me.key); } catch { me.key = rid(16); }
  hub.want = true; hub.tries = 0; connect();
  setTimeout(() => { if (hub.want && !hub.on && !inCall) $('readyErr').textContent = '아직 연결하지 못했어요. 인터넷을 확인해 주세요. 계속 시도하고 있어요.'; }, 8000);
}
function enter() {
  meterOn++; inCall = true; net.joined = Date.now();
  log.push({ name: me.name, role, in: new Date() });
  callUI(); show('call'); keepAwake();
}
function onHub(m) {
  if (m.t === 'welcome') {
    hub.on = true; hub.tries = 0; hub.ice = m.ice; if (m.links) invite(m.links); $('readyErr').textContent = '';
    sendState(); if (inCall && !m.keep) restart();
  } else if (m.t === 'hold') $('join').textContent = m.host ? '선생님이 확인하면 들어가요' : '선생님이 오면 확인해 드려요';
  else if (m.t === 'room') { if (!inCall) enter(); me.id = m.me; onRoom(m); if (!sess) restart(); }
  else if (m.t === 'sfu') hub.calls.get(m.n)?.(m);
  else if (m.t === 'mark') mark(m.x, m.y, m.name, m.w);
  else if (m.t === 'meet') { if (meet) { meetAsked = m.name; warn(); } }
  else if (m.t === 'note') $('waitMsg').textContent = NO.full[0];
  else if (m.t === 'no') stop(m.why);
}
function onRoom(m) {
  startAt = m.start ? Date.now() - (m.now - m.start) : 0; waiting = m.wait;
  myQuestion = m.q?.by === me.id ? m.q.text : null; question = m.q && m.q.by !== me.id ? m.q.text : null; drawQ();
  const seen = new Set();
  for (const x of m.people) {
    seen.add(x.id);
    let p = peers.get(x.id);
    if (!p) { p = { id: x.id, tr: {}, up: false, ever: false, since: Date.now(), pkts: 0, moved: 0 }; peers.set(x.id, p); p.info = x; makeTile(p); }
    if (p.sid !== x.sid) p.tr = {};
    Object.assign(p, { info: { name: x.name, role: x.w, g: x.g }, sid: x.sid, pubs: x.pubs, st: x.st, on: x.on });
    for (const k of ['a', 'v', 's']) if (p.tr[k] && p.tr[k].name !== p.pubs[k]) delete p.tr[k];
  }
  for (const p of [...peers.values()]) if (!seen.has(p.id)) drop(p);
  tune(); draw(); warn(); sync();
}
function drop(p) {
  peers.delete(p.id); if (p.log) p.log.out = new Date(); p.el.remove(); p.scr?.remove();
  if (!peers.size && p.ever) {   // 끝나서 나간 것인지 끊긴 것인지 알 수 없으니 둘 다 알려 준다
    $('waitMsg').textContent = role === 's' ? '선생님이 나갔어요' : `${p.info.name}님이 나갔거나 끊겼어요`;
    $('waitSub').textContent = role === 's' ? `${noun}이 끝났으면 나가기를 눌러 주세요. 끊긴 거라면 저절로 다시 이어져요.`.replace('회의이', '회의가') : '끊긴 거라면 돌아오는 대로 저절로 다시 이어져요.';
  }
}

/* Cloudflare 와의 연결은 둘. up 으로 내 것을 보내고 dn 으로 다른 사람 것을 받는다. 일은 한 줄로 세워 차례로 한다.
   끊기면 고쳐 쓰지 않고 새로 만든다. */
let sess = null, making = 0, again = 0;   // again: 잇달아 실패한 횟수. 늘수록 천천히 다시 한다
const source = { a: () => local.audio, v: () => local.cam ? local.video : null, s: () => local.screen };
function newPc(s) {
  const pc = new RTCPeerConnection({ iceServers: hub.ice || [], bundlePolicy: 'max-bundle' });
  pc.onconnectionstatechange = () => {
    if (sess !== s) return;
    const now = s.up.pc.connectionState === 'connected' && (!s.dn || s.dn.pc.connectionState === 'connected');
    if (s.ok && !now && s.got.size) net.drops++;
    if (s.ok !== now) { s.ok = now; s.since = Date.now(); if (now) s.ever = true; }
    if (pc.connectionState === 'failed') restart();
  };
  return pc;
}
const closeSess = s => { s?.up.pc.close(); s?.dn?.pc.close(); };
async function restart() {
  const turn = ++making; count(); closeSess(sess);
  for (const p of peers.values()) p.tr = {};
  const s = sess = { up: null, dn: null, tx: {}, pubs: {}, got: new Map(), line: Promise.resolve(), bad: 0, since: Date.now(), ok: false };
  s.up = { sid: '', pc: newPc(s) };
  if (again++) await sleep(Math.min(8000, 250 * 2 ** again));
  for (let wait = 500; turn === making && inCall; wait = Math.min(8000, wait * 2)) {
    const r = await ask('new', '', { side: 'up' });
    if (turn !== making || !inCall) return;
    if (r.error === 'over') return stop('over');
    if (r.ok?.sessionId) { s.up.sid = r.ok.sessionId; break; }
    await sleep(wait);
  }
  if (turn !== making || !inCall) return;
  s.since = Date.now();
  await publish('a'); await publish('v'); await publish('s'); sync();
}
/* 줄 세우기. 도중에 어긋나면 연결을 새로 만든다. */
function line(f) {
  const s = sess; if (!s?.up.sid) return Promise.resolve();
  return s.line = s.line.then(() => sess === s && f(s)).catch(e => { if (sess !== s) return; console.warn('연결', e); if (++s.bad > 2) restart(); else setTimeout(sync, 1000 * s.bad); });
}
const must = r => { if (r.error || !r.ok) throw new Error(r.error || '응답 없음'); return r.ok; };
async function offer(s, c, op, tracks) {
  try {
    await c.pc.setLocalDescription(await c.pc.createOffer());
    const r = must(await ask(op, c.sid, { sessionDescription: { type: 'offer', sdp: c.pc.localDescription.sdp }, tracks: tracks() }));
    await c.pc.setRemoteDescription(r.sessionDescription); return r;
  } catch (e) { s.bad = 9; throw e; }   // 제안이 절반만 된 연결은 다시 쓰지 않는다
}
const LAYERS = () => [
  { rid: 'f', maxBitrate: 1200000, active: true },
  { rid: 'h', scaleResolutionDownBy: 2, maxBitrate: 400000, active: true },
  { rid: 'q', scaleResolutionDownBy: 4, maxBitrate: 120000, active: true },
];
const publish = k => line(async s => {
  const track = source[k](); await unpub(s, k); if (!track) return;
  const tx = s.up.pc.addTransceiver(track, { direction: 'sendonly', sendEncodings: k === 'v' ? LAYERS() : k === 's' ? [{ maxBitrate: 1500000 }] : [{ priority: 'high', networkPriority: 'high' }] });
  const name = k + '-' + rid(6); s.tx[k] = tx;
  const r = await offer(s, s.up, 'push', () => [{ mid: tx.mid, trackName: name }]);
  const bad = r.tracks?.find(t => t.errorCode); if (bad) throw new Error(bad.errorCode);
  tune();
  (async () => {   // 실제로 나가기 시작한 뒤에 알려야 상대가 받아 올 수 있다
    for (let i = 0; i < 100 && sess === s && s.tx[k] === tx; i++) {
      let sent = 0; (await tx.sender.getStats()).forEach(x => { if (x.type === 'outbound-rtp') sent += x.bytesSent || 0; });
      if (sent) { s.pubs[k] = name; tell({ t: 'pub', sid: s.up.sid, pubs: s.pubs }); return; }
      await sleep(80);
    }
    if (sess === s && s.tx[k] === tx && s.ok) publish(k);
  })();
});
async function unpub(s, k) {
  const tx = s.tx[k]; if (!tx) return;
  delete s.tx[k]; if (s.pubs[k]) { delete s.pubs[k]; tell({ t: 'pub', sid: s.up.sid, pubs: s.pubs }); }
  const mid = tx.mid; tx.stop(); await offer(s, s.up, 'close', () => [{ mid }]);
}
/* 받아야 할 것과 받고 있는 것을 맞춘다 */
let syncing = 0;
function sync() {
  clearTimeout(syncing);
  syncing = setTimeout(() => line(async s => {
    if (!s.tx.a && local.audio) return;
    const want = new Map();
    for (const p of peers.values()) if (p.sid) for (const [k, name] of Object.entries(p.pubs)) want.set(p.sid + '/' + name, { p, k, name });
    const gone = [...s.got].filter(([id, g]) => !want.has(id) || g.stale);
    if (gone.length && gone.length === s.got.size) {   // 모두 나갔거나 모두 바뀌었으면 받는 쪽을 새로 만든다
      count(); s.dn.pc.close(); s.dn = null; s.got.clear(); s.q = null; s.bytes = s.told = 0; s.ok = s.up.pc.connectionState === 'connected';
    } else if (gone.length) {
      const live = s.dn.pc.getTransceivers();
      for (const [id, g] of gone) { live.find(t => t.mid === g.mid)?.stop(); s.got.delete(id); }
      await offer(s, s.dn, 'close', () => gone.map(([, g]) => ({ mid: g.mid })));
    }
    const add = [...want].filter(([id]) => !s.got.has(id));
    if (add.length) {
      if (!s.dn) {   // 받을 것이 생겼을 때 만든다. 30초 넘게 놀리면 Cloudflare 가 닫는다
        const n = must(await ask('new', '', { side: 'dn' })); if (sess !== s) return;
        s.dn = { sid: n.sessionId, pc: null }; s.dn.pc = newPc(s); s.since = Date.now();
      }
      const pc = s.dn.pc, r = await ask('pull', s.dn.sid, { tracks: add.map(([, x]) => ({ sessionId: x.p.sid, trackName: x.name, ...(x.k === 'v' ? { rid: size(x.p) } : {}) })) });
      if (r.error === 'gone') return void setTimeout(sync, 700);
      must(r);
      if (r.ok.requiresImmediateRenegotiation) {
        try {
          await pc.setRemoteDescription(r.ok.sessionDescription);
          await pc.setLocalDescription(await pc.createAnswer());
          must(await ask('answer', s.dn.sid, { sessionDescription: { type: 'answer', sdp: pc.localDescription.sdp } }));
        } catch (e) { s.bad = 9; throw e; }
      }
      let miss = false;
      for (const [id, x] of add) {
        const g = r.ok.tracks?.find(t => t.trackName === x.name && t.sessionId === x.p.sid);
        const tx = g && !g.errorCode && pc.getTransceivers().find(t => t.mid === g.mid);
        if (!tx) { miss = true; continue; }
        s.got.set(id, { mid: g.mid, rid: x.k === 'v' ? size(x.p) : '', at: Date.now() });
        if (x.p.pubs[x.k] === x.name) x.p.tr[x.k] = { name: x.name, track: tx.receiver.track, mid: g.mid, id };
      }
      if (miss) setTimeout(sync, 1000);
    }
    s.bad = 0; if (s.ok) again = 0; draw();
    // 칸 크기가 바뀌면 받는 화질도 바꾼다
    const turn = [];
    for (const p of peers.values()) { const g = p.tr.v && s.got.get(p.tr.v.id), z = size(p); if (g && g.rid !== z) { g.rid = z; turn.push({ sessionId: p.sid, trackName: p.tr.v.name, mid: g.mid, rid: z }); } }
    if (turn.length) await ask('size', s.dn.sid, { tracks: turn });
  }), 60);
}
/* 받을 화질: f 크게, h 보통, q 작게. 인터넷이 약하면 한 단계 낮춘다. */
function size(p) {
  const n = peers.size, phone = Math.min(innerWidth, innerHeight) < 600, share = document.querySelector('.tile.share');
  let z = share ? (n === 1 && !phone ? 1 : 2) : n === 1 || p.el.classList.contains('big') ? 0 : phone && n > 3 ? 2 : 1;
  if (weak >= 2) z = Math.min(2, z + 1);
  return 'fhq'[z];
}
/* 아무도 크게 보지 않는 큰 화면은 보내지 않아 올리는 인터넷을 아낀다 */
function tune() {
  const x = sess?.tx.v?.sender, on = peers.size <= 1 || (kind === 'interview' && role === 's');
  try { const q = x?.getParameters(); if (q?.encodings?.length === 3 && q.encodings[0].active !== on) { q.encodings[0].active = on; x.setParameters(q).catch(() => {}); } } catch {}
}

/* 1초마다: 내 연결이 끊겼으면 새로 만들고, 남은 시간을 고친다 */
setInterval(() => {
  if (!inCall) return;
  if (sess?.up.sid && !sess.ok && Date.now() - sess.since > (sess.ever ? 3000 : 15000) && hub.on) restart();
  clock(); warn();
}, 1000);

const say = tell;
const sendState = () => tell({ t: 'state', mic: local.mic, cam: local.cam });

/* 화면 그리기 */
const div = (c, t) => { const d = document.createElement('div'); d.className = c; if (t) d.textContent = t; return d; };
function vid() {
  const v = document.createElement('video'); v.autoplay = true; v.playsInline = true;
  v.onresize = v.onloadedmetadata = () => fit(v); return v;
}
function fit(v) {   // 세로로 찍은 휴대폰 얼굴이 넓은 칸에서 잘리지 않게
  const b = v.parentNode?.getBoundingClientRect(); if (!b || !v.videoWidth || v.dataset.scr) return;
  v.classList.toggle('fit', (v.videoWidth / v.videoHeight) / (b.width / b.height) < .62 && b.width > 200);
}
function refit() { document.querySelectorAll('.tile video').forEach(fit); document.querySelectorAll('.sheet').forEach(sizeSheet); }
addEventListener('resize', refit);

/* 함께 보는 화면. 누르면 그 자리에 이름표 붙은 점이 모두에게 잠깐 보인다. */
let zoomed = false, mine = null;
const sheetMedia = track => { const v = vid(); v.muted = true; v.dataset.scr = 1; v.srcObject = new MediaStream([track]); play(v); return v; };
function sizeSheet(s) {
  const pane = s.parentNode, m = s.firstElementChild, ar = (m.videoWidth || 16) / (m.videoHeight || 9), W = pane.clientWidth, H = pane.clientHeight;
  const w = zoomed ? Math.max(W, H * ar, 900) : Math.min(W, H * ar);
  s.style.width = w + 'px'; s.style.height = w / ar + 'px';
}
function shareTile(label, track) {
  const t = div('tile share'), pane = div('pane'), s = div('sheet'), b = document.createElement('button'), m = sheetMedia(track);
  b.type = 'button'; b.className = 'zoom'; b.textContent = zoomed ? '작게' : '크게';
  b.onclick = () => { zoomed = !zoomed; document.querySelectorAll('.zoom').forEach(x => x.textContent = zoomed ? '작게' : '크게'); draw(); requestAnimationFrame(() => { pane.scrollLeft = (pane.scrollWidth - pane.clientWidth) / 2; }); };
  s.append(m); pane.append(s); t.append(pane, div('nm', label), b); $('tiles').append(t);
  m.addEventListener('resize', () => sizeSheet(s)); m.addEventListener('loadedmetadata', () => sizeSheet(s));
  s.onclick = e => {
    const r = s.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    mark(x, y, me.name, role); say({ t: 'mark', x, y });
  };
  return t;
}
function mark(x, y, name, w) {
  const s = document.querySelector('.big .sheet') || document.querySelector('.sheet'); if (!s) return;
  const d = div('mark' + (w === 't' ? ' t' : '')), b = document.createElement('b'), i = document.createElement('i'); i.textContent = name; b.append(i); d.append(b); d.style.left = x * 100 + '%'; d.style.top = y * 100 + '%';
  s.append(d); setTimeout(() => d.remove(), 3000);
}
function play(v) { v.play().catch(e => { if (e.name === 'NotAllowedError') needTap = true; }); }
let needTap = false;
function makeTile(p) {
  p.el = div('tile'); p.v = vid(); p.off = div('off'); p.nm = div('nm');
  p.el.append(p.v, p.off, p.nm); $('tiles').append(p.el);
  if (spkId) p.v.setSinkId?.(spkId).catch(() => {});
}
const title = i => i.role === 't' ? (i.g || kind === 'interview' ? ' 면접관' : ' 선생님') : '';
function plate(p) {   // 이름표. 말하는 사람은 검게 바뀐다
  const off = p.up && !p.st.mic, key = [p.info.name, p.info.role, off, kind].join(); if (p.nmKey === key) return; p.nmKey = key;
  const t = document.createElement('span'); t.textContent = p.info.name; p.nm.replaceChildren(t);
  const sub = p.info.role === 's' ? '학생' : kind === 'interview' ? (role === 's' ? '' : '면접관') : title(p.info).trim();
  if (sub) { const s = document.createElement('small'); s.textContent = sub; p.nm.append(s); }
  if (off) { const s = document.createElement('small'); s.className = 'mute'; s.textContent = '마이크 꺼짐'; p.nm.append(s); }
}
function draw() {
  const all = [...peers.values()];
  for (const p of all) {
    const tr = ['a', 'v'].map(k => p.tr[k]?.track).filter(Boolean), old = p.v.srcObject?.getTracks() || [];
    if (tr.length && (tr.length !== old.length || tr.some(t => !old.includes(t)))) { p.v.srcObject = new MediaStream(tr); play(p.v); }
    p.off.hidden = p.up && p.st.cam;
    p.off.textContent = p.up ? '카메라를 껐어요' : p.ever ? '연결이 끊겨 다시 잇고 있어요' : '연결하고 있어요';
    plate(p);
    const scr = p.tr.s?.track;
    if (p.scr && p.scr.track !== scr) { p.scr.remove(); p.scr = null; }
    if (scr && !p.scr) { p.scr = shareTile(p.info.name + ' 화면', scr); p.scr.track = scr; }
  }
  if (local.screen && !mine) mine = shareTile('내가 공유하는 화면', local.screen);
  if (!local.screen && mine) { mine.remove(); mine = null; }
  // 크게 볼 것: 공유 화면 > (면접관에게는) 학생. 학생에게는 면접관 셋이 고르게 보인다.
  const scr = all.find(p => p.scr), stu = kind === 'interview' && all.find(p => p.info.role === 's');
  const big = scr?.scr || mine || (all.length > 1 && role === 't' ? stu?.el : null);
  const order = [];
  if (big) order.push(big);
  if (mine && mine !== big) order.push(mine);
  for (const p of all) { if (p.scr && p.scr !== big) order.push(p.scr); if (p.el !== big) order.push(p.el); }
  order.forEach((el, i) => { el.style.order = i; el.classList.toggle('big', el === big && order.length > 1); });
  const kids = [...$('tiles').children]; if (order.some((el, i) => kids[i] !== el)) order.forEach(el => { const vs = el.querySelector('video'); $('tiles').append(el); if (vs) play(vs); });
  if (!scr && !mine) zoomed = false;
  $('tiles').classList.toggle('zoomed', zoomed);
  const n = order.length;
  const L = $('tiles').dataset.l = big && n > 1 ? 'big' + Math.min(4, n - 1) : String(n);
  Object.assign($('call').dataset, { l: L.startsWith('big') ? 'big' : L, share: scr || mine ? '1' : '', role });
  $('wait').hidden = n > 0;
  requestAnimationFrame(refit);
}
function drawQ() { const q = myQuestion || question; $('qShow').hidden = !q; $('qShow').textContent = q || ''; $('desk').classList.toggle('asked', !!q); drawList(); }
const ms = x => `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, '0')}`;
function clock() {
  const gone = startAt ? Math.max(0, (Date.now() - startAt) / 1000) : 0, left = mins * 60 - gone, over = mins && left <= 0;
  const [lab, txt] = !startAt ? [kind === 'meeting' ? '' : role === 's' ? '선생님이 오면 시간이 흘러요' : '학생이 들어오면 시간이 흘러요', mins ? ms(mins * 60) : '']
    : !mins ? [noun + ' 시간', ms(gone)] : over ? [-left < 60 ? '마칠 시간이에요' : '시간이 지났어요', '+' + ms(-left)] : [left <= 300 ? '곧 끝나요' : '남은 시간', ms(Math.ceil(left))];
  for (const [id, t] of [['dLab', kind === 'interview' ? lab.replace('선생님이 오면', '면접관이 오면') : lab], ['cTime', txt]]) if ($(id).textContent !== t) $(id).textContent = t;
  $('pbBox').hidden = !mins; $('pb').style.width = Math.max(0, Math.min(100, (mins * 60 - gone) / (mins * 60 || 1) * 100)) + '%';
  $('dInv').hidden = !$('dInv').onclick || !peers.size || [...peers.values()].some(p => p.info.role === 's');
}

/* 말하는 사람 알아보기. 잠깐 쉬어도 이름표가 깜빡이지 않게 조금 남겨 둔다. */
let hearing = false;
setInterval(async () => {
  const s = sess; if (!inCall || !s?.dn || hearing) return; hearing = true;
  const st = await s.dn.pc.getStats().catch(() => null); hearing = false; if (!st || sess !== s) return;
  const lv = new Map(); st.forEach(x => { if (x.type === 'inbound-rtp' && x.kind === 'audio') lv.set(x.mid, x.audioLevel || 0); });
  const now = Date.now(); let top = null, most = .02;
  for (const p of peers.values()) { const v = p.up && p.st.mic && p.tr.a ? lv.get(p.tr.a.mid) || 0 : 0; if (v > most) { most = v; top = p; } }
  if (top) top.spoke = now;
  const last = top || [...peers.values()].filter(p => now - (p.spoke || 0) < 900).sort((x, y) => y.spoke - x.spoke)[0];
  for (const p of peers.values()) p.nm.classList.toggle('on', p === last);
}, 400);

/* 알림은 한 번에 하나만. 급한 것부터. */
let weak = 0, hideWeak = false, meetAsked = null, alertKey = '';
function warn() {
  const all = [...peers.values()], t = p => (Date.now() - p.since) / 1000;
  const cut = sess && !sess.ok && (Date.now() - sess.since) / 1000 > (net.recv ? 8 : 15);
  const bad = !cut && all.find(p => !p.up && t(p) > (p.ever ? 10 : 20));
  if (cut) net.failed.add('내 인터넷 끊김');
  if (bad) net.failed.add(`${bad.info.name}님과 ${bad.ever ? '중간에 끊김' : '처음부터 연결 안 됨'}`);
  let k = '', msg, btn, act, no = null;
  if (needTap) [k, msg, btn, act] = ['tap', '소리가 막혀 있어요.', '소리 켜기', () => { needTap = false; document.querySelectorAll('.tile video').forEach(play); }];
  else if (meetAsked) [k, msg, btn, act] = ['meet', `${meetAsked}님이 구글 미트로 옮기자고 해요.`, '미트 열기', goMeet];
  else if (waiting.length) { const w = waiting[0]; [k, msg, btn, act, no] = ['door' + w.id, `${w.name}님이 들어오려고 해요.`, '들여보내기', () => tell({ t: 'admit', id: w.id, yes: true }), () => tell({ t: 'admit', id: w.id })]; }
  else if (local.audio?.readyState === 'ended') [k, msg, btn, act] = ['mic', '마이크가 꺼졌어요. 상대가 듣지 못해요.', '다시 켜기', () => fixMedia(true)];
  else if (local.cam && local.video?.readyState === 'ended') [k, msg, btn, act] = ['cam', '카메라가 꺼졌어요. 상대에게 내 얼굴이 안 보여요.', '다시 켜기', () => fixMedia()];
  else if (cut || bad) { const who = cut ? '연결이 끊겨 다시 잇고 있어요.' : `${bad.info.name}님의 연결이 끊겼어요.`; [k, msg, btn, act] = meet ? ['bad', who, '미트로 옮기기', role === 's' || guest ? goMeet : callMeet] : ['bad', who, '다시 잇기', () => restart()]; }
  else if (weak >= 3 && local.cam && !hideWeak) [k, msg, btn, act] = ['weak', '인터넷이 약해요. 카메라를 끄면 소리가 더 잘 들려요.', '카메라 끄기', () => { hideWeak = true; toggleCam(); }];
  const key = k + (msg || ''); if (key === alertKey) return; alertKey = key;
  const el = $('alert'); el.hidden = !k; if (!k) return;
  const [text, deny, yes] = el.children; text.textContent = msg; yes.textContent = btn; deny.hidden = !no; deny.onclick = no;
  yes.onclick = () => { act(); alertKey = ''; warn(); };
}
function goMeet() { meetAsked = null; open(meet, '_blank', 'noopener'); leave('구글 미트로 옮겼어요', '미트가 열리지 않았으면 아래에서 눌러 주세요.'); }
function callMeet() { say({ t: 'meet' }); setTimeout(goMeet, 0); }

/* 2초마다 연결 품질 확인. 소리가 4초 넘게 안 오면 끊긴 것으로 본다. */
async function count() {   // 받은 양을 서버에 알려 한 달 무료분을 넘지 않게 한다
  const s = sess; if (!s) return;
  const n = s.bytes || 0; if (n > (s.told || 0)) { tell({ t: 'use', b: Math.round((n - (s.told || 0)) * 1.1) }); s.told = n; }
}
setInterval(count, 30000);
setInterval(async () => {
  const s = sess; if (!inCall || !s?.dn) return;
  const st = await s.dn.pc.getStats().catch(() => null); if (!st || sess !== s) return;
  let lost = 0, recv = 0, slow = false; const audio = new Map();
  st.forEach(x => {
    if (x.type === 'inbound-rtp') { lost += x.packetsLost || 0; recv += x.packetsReceived || 0; if (x.kind === 'audio') audio.set(x.mid, x.packetsReceived || 0); }
    if (x.type === 'transport') {
      s.bytes = x.bytesReceived || 0;
      const pair = st.get(x.selectedCandidatePairId);
      if (pair?.currentRoundTripTime != null) { const ms = pair.currentRoundTripTime * 1000; net.rtt.push(ms); if (ms > 500) slow = true; }
      if (st.get(pair?.localCandidateId)?.candidateType === 'relay') net.relay = true;
    }
  });
  const o = s.q || { lost, recv }, dl = Math.max(0, lost - o.lost), dr = Math.max(0, recv - o.recv); s.q = { lost, recv };
  net.lost += dl; net.recv += dr;
  const before = weak; weak = (dr + dl > 30 && dl / (dr + dl) > .08) || slow ? Math.min(6, weak + 1) : Math.max(0, weak - .5);
  if ((before >= 2) !== (weak >= 2)) sync();
  const now = Date.now();
  for (const p of peers.values()) {
    const n = p.tr.a ? audio.get(p.tr.a.mid) || 0 : 0, was = p.up;
    if (n && n !== p.pkts) p.moved = now;
    p.pkts = n;
    p.up = now - p.moved < 4500;
    if (p.up !== was) { p.since = now; if (p.up && !p.ever) { p.ever = true; log.push(p.log = { name: p.info.name, role: p.info.role, g: p.info.g, in: new Date() }); } draw(); }
    const g = p.tr.a && s.got.get(p.tr.a.id);   // 나는 멀쩡한데 이 사람 것만 안 오면 다시 받아 온다
    if (!p.up && p.on && s.ok && g && now - g.at > 9000) { for (const t of Object.values(p.tr)) { const x = s.got.get(t.id); if (x) x.stale = true; } p.tr = {}; sync(); }
  }
}, 2000);

/* 단추 */
function press(b, off, label) { $(b).classList.toggle('isoff', off); $(b).setAttribute('aria-pressed', String(!off)); $(b).querySelector('span').textContent = label; }
function drawSelf() {
  press('bMic', !local.mic, local.mic ? '마이크' : '꺼짐'); press('bCam', !local.cam, local.cam ? '카메라' : '꺼짐');
  $('bScr').classList.toggle('on', !!local.screen); $('bScr').querySelector('span').textContent = local.screen ? '공유 끝내기' : '화면 공유';
  $('me').srcObject = local.cam && local.video ? new MediaStream([local.video]) : null;
  document.querySelector('.self').classList.toggle('nocam', !local.cam);
  $('meName').textContent = local.cam ? '나' : '카메라 꺼짐';
}
/* 카메라·마이크·화면이 바뀌면 그것만 다시 보낸다. 켜져 있는 채로 기기만 바뀌면 자리를 그대로 쓴다. */
const reattach = async (...ks) => {
  drawSelf(); sendState(); draw();
  for (const k of ks) await publish(k);
};
function toggleMic() { local.mic = !local.mic; if (local.audio) local.audio.enabled = local.mic; drawSelf(); sendState(); }
let camBusy = false;
async function toggleCam() {
  if (camBusy) return; camBusy = true;
  try {
    if (local.cam) { local.cam = false; local.video?.stop(); local.video = null; }
    else { local.video = (await navigator.mediaDevices.getUserMedia({ video: vc() })).getVideoTracks()[0]; local.cam = true; }
  } catch { local.cam = false; }
  camBusy = false; reattach('v');
}
async function fixMedia(force) {   // 전화가 오거나 앱을 오가면 휴대폰이 마이크·카메라를 끊는다
  const a = force || local.audio?.readyState === 'ended', v = local.cam && local.video?.readyState === 'ended';
  if (!a && !v) return;
  try {
    const s = await navigator.mediaDevices.getUserMedia({ audio: a ? ac() : false, video: v ? vc() : false });
    if (a) { local.audio = s.getAudioTracks()[0]; local.audio.enabled = local.mic; }
    if (v) local.video = s.getVideoTracks()[0];
    reattach(...(a ? ['a'] : []), ...(v ? ['v'] : []));
  } catch {}
}
/* 수업 중에 카메라·마이크를 다시 켜거나 다른 것으로 바꾼다. 연결은 그대로 두고 보내는 것만 갈아 끼운다. */
async function swap(k, id) {
  const cam = k === 'v', was = cam ? camId : micId; if (camBusy) return false; camBusy = true;
  if (cam) camId = id; else micId = id;
  const get = () => navigator.mediaDevices.getUserMedia(cam ? { video: vc() } : { audio: ac() });
  let s = null, good = true;
  (cam ? local.video : local.audio)?.stop();   // 휴대폰은 카메라를 둘 한꺼번에 못 켠다
  try { s = await get(); } catch { good = false; if (cam) camId = was; else micId = was; try { s = await get(); } catch {} }
  if (!inCall) { s?.getTracks().forEach(t => t.stop()); camBusy = false; return false; }
  const t = s?.getTracks()[0] || null;
  if (cam) { local.video = t; local.cam = !!t; } else { local.audio = t; if (t) { local.mic = good || local.mic; t.enabled = local.mic; } }
  camBusy = false; drawSelf(); sendState();
  const tx = sess?.tx[k];
  if (t && tx?.sender.track) { try { await tx.sender.replaceTrack(t); } catch { await publish(k); } } else if (t || cam) await publish(k);
  listDevices(); return !!t && good;
}
function help() {
  const say2 = (id, t) => { $(id).textContent = t; };
  say2('hSndMsg', '소리를 다시 켜요'); say2('hMicMsg', local.mic ? '마이크를 다시 켜요' : '지금 마이크가 꺼져 있어요'); say2('hCamMsg', local.cam ? '카메라를 다시 켜요' : '지금 카메라가 꺼져 있어요'); say2('hNetMsg', '연결을 새로 이어요. 몇 초 걸려요');
  listDevices(); $('help').showModal();
}
const fixing = async (id, f, yes, no) => { $(id).textContent = '잠깐만요'; $(id).textContent = await f() ? yes : no; };
$('bHelp').onclick = help; $('helpClose').onclick = () => $('help').close();
$('hSnd').onclick = () => { needTap = false; document.querySelectorAll('.tile video').forEach(v => { if (!v.dataset.scr) { v.muted = false; v.volume = 1; } play(v); }); fixing('hSndMsg', chime, '방금 난 소리가 안 들렸다면 기기의 소리 크기를 올려 주세요', '기기의 소리 크기와 이어폰을 확인해 주세요'); };
$('hSpk').onchange = async e => { spkId = e.target.value; for (const v of document.querySelectorAll('.tile video')) await v.setSinkId?.(spkId).catch(() => {}); fixing('hSndMsg', chime, '여기로 소리를 바꿨어요', '바꾸지 못했어요'); };
const micFix = id => fixing('hMicMsg', () => { local.mic = true; return swap('a', id); }, '다시 켰어요. 말해 보세요', '켜지 못했어요. 다른 앱이 쓰고 있는지 확인해 주세요');
const camFix = id => fixing('hCamMsg', () => { local.cam = true; return swap('v', id); }, '다시 켰어요', '켜지 못했어요. 다른 앱이 쓰고 있는지 확인해 주세요');
$('hMicBtn').onclick = () => micFix(micId); $('hMic').onchange = e => micFix(e.target.value);
$('hCamBtn').onclick = () => camFix(camId); $('hCam').onchange = e => camFix(e.target.value);
$('hNet').onclick = () => { again = 0; restart(); $('hNetMsg').textContent = '다시 잇고 있어요. 돌아가서 잠깐 기다려 주세요'; };
async function toggleScreen() {
  if (local.screen) { local.screen.stop(); local.screen = null; reattach('s'); return; }
  try {
    const t = (await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { max: 10 } } })).getVideoTracks()[0];
    t.contentHint = 'detail'; t.onended = () => { if (local.screen === t) { local.screen = null; reattach('s'); } };
    local.screen = t; reattach('s');
  } catch {}
}
async function keepAwake() { try { wake = await navigator.wakeLock?.request('screen'); } catch {} }
let hidAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { hidAt = Date.now(); return; }
  if (!inCall) return;
  const long = hidAt && Date.now() - hidAt > 20000 && phoneUA;   // 휴대폰은 화면을 가리면 카메라를 멈추고, 30초 멈춘 영상은 끊긴다
  keepAwake(); fixMedia().then(() => long && reattach('a', 'v')); document.querySelectorAll('.tile video, #me').forEach(play);
});
addEventListener('online', () => { if (!inCall) return; if (hub.ws?.readyState !== 1) { hub.tries = 0; } if (sess && !sess.ok) sess.since = Math.min(sess.since, Date.now() - 3000); });

/* 선생님 질문과 메모 */
let qs = [];
const keepQs = () => store.set('call_qs_' + room, JSON.stringify(qs));
const showQ = t => say({ t: 'q', text: t });
function drawList() {
  if (role !== 't') return;
  const now = myQuestion || question;
  $('qs').replaceChildren(...(now && !qs.includes(now) ? [now, ...qs] : qs).map(t => {   // 다른 면접관이 보인 질문도 함께 보인다
    const on = now === t, b = document.createElement('button'), s = document.createElement('span'), e = document.createElement('em');
    b.type = 'button'; b.className = 'q' + (on ? ' on' : ''); b.setAttribute('aria-pressed', String(on));
    s.textContent = t; e.textContent = on ? '보이는 중' : ''; b.onclick = () => showQ(on ? null : t);
    b.append(s, e); return b;
  }));
}
function addQ(show) { const t = $('qNew').value.trim(); if (!t) return $('qNew').focus(); if (!qs.includes(t)) qs.unshift(t); keepQs(); $('qNew').value = ''; if (show) showQ(t); drawList(); $('qs').scrollTop = 0; }
const panel = on => { $('panel').hidden = !on; $('bPan').classList.toggle('on', on); drawQ(); requestAnimationFrame(refit); };

function callUI() {
  $('cTitle').textContent = KIND[kind] + (mins ? ` ${mins}분` : ''); $('call').dataset.role = role; $('idle').hidden = role !== 's' || kind !== 'interview';
  $('waitMsg').textContent = role !== 's' ? '아직 아무도 없어요' : '선생님을 기다리고 있어요';
  $('waitSub').textContent = role !== 's' && !guest ? '링크를 보내세요. 들어오면 바로 얼굴이 보여요.' : '선생님이 들어오면 바로 시작돼요.';
  $('bScr').hidden = !navigator.mediaDevices.getDisplayMedia || phoneUA;
  $('bPan').hidden = role !== 't'; $('hMeetRow').hidden = !meet;
  if (role === 't') {
    try { qs = JSON.parse(store.get('call_qs_' + room)) || []; } catch {} if (!qs.length) qs = [...SAMPLE_Q[kind === 'interview' ? 'interview' : 'other']]; drawList();
    const mk = 'call_memo_' + room; $('memo').value = store.get(mk) || ''; $('memo').oninput = () => store.set(mk, $('memo').value);
    panel(innerWidth > 1000 || (innerWidth > 760 && innerHeight > innerWidth));
  }
  drawSelf(); clock(); draw();
}
$('bMic').onclick = toggleMic; $('bCam').onclick = toggleCam; $('bScr').onclick = toggleScreen;
$('bPan').onclick = () => panel($('panel').hidden); $('pClose').onclick = () => panel(false);
$('qAdd').onsubmit = e => { e.preventDefault(); addQ(false); }; $('qNow').onclick = () => addQ(true);
function confirmBox(msg, yes, fn) { const d = $('dlg'); d.querySelector('p').textContent = msg; const [n, y] = d.querySelectorAll('button'); y.textContent = yes; n.onclick = () => d.close(); y.onclick = () => { d.close(); fn(); }; d.showModal(); }
$('bOut').onclick = () => confirmBox(noun + '에서 나갈까요?', '나가기', () => leave());
$('bMeet').onclick = () => { $('help').close(); role !== 's' && !guest ? confirmBox('모두에게 구글 미트로 옮기자고 알리고 미트를 엽니다.', '미트로 옮기기', callMeet) : confirmBox('구글 미트를 열고 여기서 나갑니다.', '미트 열기', goMeet); };
addEventListener('pagehide', () => { if (inCall) count(); });

/* ── 4. 나간 뒤 ── */
const hm = d => `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
function leave(head, sub) {
  if (!inCall) return;
  count(); say({ t: 'bye' });
  const met = log.length > 1 || net.failed.size > 0, long = Math.max(1, Math.round((Date.now() - net.joined) / 60000));
  log.slice(0, 1).forEach(l => l.out = l.out || new Date());
  inCall = false;
  hub.want = hub.on = false; making++; const w = hub.ws; setTimeout(() => w?.close(), 300);
  closeSess(sess); sess = null; peers.clear(); waiting = []; $('tiles').replaceChildren(); $('alert').hidden = true; alertKey = '';
  for (const k of ['audio', 'video', 'screen']) { local[k]?.stop(); local[k] = null; }
  wake?.release?.(); wake = null; $('dlg').close(); $('inv').close(); $('help').close();
  $('eTitle').textContent = head || noun + '에서 나왔어요';
  $('eSub').textContent = sub || (role !== 's' ? `${long}분 동안 있었어요.` : '수고했어요. 끊겨서 나왔다면 다시 들어오면 되고, 끝났으면 이 창을 닫아도 됩니다.');
  $('eLogBox').hidden = $('eNetBox').hidden = role === 's' || guest;   // 시험용 숫자는 우리 직원에게만
  $('rejoin').className = role === 's' || guest ? 'btn line wide' : 'btn main';
  const seen = [];   // 끊겼다 다시 들어온 사람은 한 줄로
  for (const l of log) { const o = seen.find(x => x.name === l.name && x.role === l.role); if (o) { o.out = l.out; o.again++; } else seen.push({ ...l, again: 0 }); }
  $('eLog').replaceChildren(...seen.map(l => { const r = div(''); const a = document.createElement('span'), b = document.createElement('span'); a.textContent = l.name + (l.role === 's' ? ' 학생' : title(l)); b.textContent = `${hm(l.in)} ~ ${l.out ? hm(l.out) : ''}` + (l.again ? ` (다시 들어옴 ${l.again}번)` : ''); r.append(a, b); return r; }));
  $('eMemo').textContent = $('memo').value; $('eMemoBox').hidden = role !== 't' || !$('memo').value.trim();
  const avg = net.rtt.length ? Math.round(net.rtt.reduce((a, b) => a + b, 0) / net.rtt.length) : null;
  const loss = net.recv ? (net.lost / (net.recv + net.lost) * 100).toFixed(1) : null;
  $('eNet').textContent = !met ? '아직 아무와도 연결되지 않았어요.' : `끊긴 횟수 ${net.drops}번\n평균 지연 ${avg == null ? '재지 못함' : avg + 'ms (150ms 아래면 좋아요)'}\n손실 ${loss == null ? '재지 못함' : loss + '% (3% 아래면 좋아요)'}\n연결 방식 ${net.relay ? '우회' : '바로'}\n연결 실패 ${net.failed.size ? [...net.failed].join(', ') : '없음'}`;
  if (navigator.connection?.type === 'cellular') $('netKind').value = '휴대폰 LTE·5G';
  $('copyNet').onclick = e => copy(`[룸 화상 시험] ${KIND[kind]} ${long}분, ${seen.length}명\n${$('eNet').textContent}\n${/iPhone|iPad/.test(navigator.userAgent) ? '아이폰·아이패드' : /Android/.test(navigator.userAgent) ? '안드로이드' : 'PC'}, ${$('netKind').value}`, e.target);
  $('copyMemo').onclick = e => copy($('memo').value, e.target);
  show('end');
}
$('rejoin').onclick = () => location.reload();

window.__call = { peers, net, local, hub, get sess() { return sess; }, size, restart };   // 시험 점검용
if (room) ready();
else if (pass) { show('end'); [$('eTitle').textContent, $('eSub').textContent] = NO.link; $('eMore').hidden = $('rejoin').hidden = true; }   // 잘린 링크
else home();
