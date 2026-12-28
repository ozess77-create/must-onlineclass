'use strict';
/* 머스트 룸 화상수업 시험판
   - 영상·소리는 참가자끼리 바로 주고받는다(WebRTC). 서버에는 저장하지 않고 녹화도 없다.
   - Supabase Realtime 은 처음 서로를 찾을 때만 쓴다. DB 는 읽거나 쓰지 않는다.
   - 질문·화면 상태는 참가자끼리 연결된 통로로 보낸다. 선생님 메모는 어디로도 보내지 않는다. */
const $ = id => document.getElementById(id);
const rid = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => b.toString(16).padStart(2, '0')).join('');
const KIND = { '1on1': '1대1 수업', makeup: '보충 수업', interview: '3대1 모의면접' };
const MAX_PEOPLE = 4;
const SAMPLE_Q = {
  interview: ['우리 학교에 지원한 이유를 말해 보세요.', '가장 깊이 탐구한 주제와 그 과정을 설명해 보세요.', '의견이 달랐던 친구와 어떻게 풀었나요?', '최근에 읽은 책에서 동의하지 않는 부분이 있었나요?'],
  other: ['지난 시간에 고치기로 한 부분을 읽어 보세요.', '이 문단에서 가장 하고 싶은 말은 무엇인가요?'],
};
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };
const isMeet = u => /^https:\/\/meet\.google\.com\/[a-z0-9-]+(\?.*)?$/i.test(u || '');

/* ── 주소: #r=방&k=수업&d=분&w=역할&m=미트&n=이름 ── */
const P = new URLSearchParams(location.hash.slice(1));
const room = /^[0-9a-f]{32}$/.test(P.get('r') || '') ? P.get('r') : null;
const kind = KIND[P.get('k')] ? P.get('k') : '1on1';
const mins = Math.min(180, Math.max(10, parseInt(P.get('d'), 10) || 60));
const role = P.get('w') === 't' ? 't' : 's';
const meet = isMeet(P.get('m')) ? P.get('m') : '';
addEventListener('hashchange', () => location.reload());

function show(id) { for (const k of ['home', 'ready', 'call', 'end']) $(k).hidden = k !== id; $('top').hidden = id === 'call'; scrollTo(0, 0); }
async function copy(text, btn) {
  try { await navigator.clipboard.writeText(text); }
  catch { const t = document.createElement('textarea'); t.value = text; document.body.append(t); t.select(); document.execCommand('copy'); t.remove(); }
  const old = btn.textContent; btn.textContent = '복사했어요'; setTimeout(() => btn.textContent = old, 1600);
}
document.querySelectorAll('.meetLink').forEach(a => { if (meet) { a.href = meet; a.hidden = false; } });

/* ── 1. 수업방 만들기 ── */
function home() {
  show('home');
  let made = null;
  $('meet').value = store.get('call_meet') || '';
  document.querySelectorAll('[name=kind]').forEach(r => r.onchange = () => $('mins').value = r.value === 'interview' ? '50' : '60');
  const link = w => { const q = new URLSearchParams({ r: made.r, k: made.k, d: made.d, w }); if (made.m) q.set('m', made.m); return location.origin + location.pathname + '#' + q; };
  $('make').noValidate = true;
  $('make').onsubmit = e => {
    e.preventDefault();
    const m = $('meet').value.trim();
    if (m && !isMeet(m)) { $('makeErr').textContent = '미트 주소는 https://meet.google.com/ 으로 시작해야 해요.'; $('meet').focus(); return; }
    $('makeErr').textContent = ''; store.set('call_meet', m);
    made = { r: rid(16), k: document.querySelector('[name=kind]:checked').value, d: $('mins').value, m };
    const iv = made.k === 'interview';
    $('tName').textContent = iv ? '면접관 링크' : '선생님 링크';
    $('tNote').textContent = iv ? '나머지 면접관 두 명에게 보내세요' : '다른 기기에서 선생님으로 들어올 때 씁니다';
    $('goTeacher').textContent = iv ? '면접관으로 들어가기' : '선생님으로 들어가기';
    $('make').hidden = true; $('links').hidden = false;
  };
  document.querySelectorAll('[data-copy]').forEach(b => b.onclick = () => copy(link(b.dataset.copy), b));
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
  $('join').disabled = !local.audio;
  $('micBox').hidden = !local.audio;
  if (local.audio) meter(local.audio);
  listDevices();
  return !!local.audio;
}
async function listDevices() {
  const d = await navigator.mediaDevices.enumerateDevices().catch(() => []);
  for (const [t, sel, box, cur] of [['videoinput', 'camSel', 'camPick', local.video], ['audioinput', 'micSel', 'micPick', local.audio]]) {
    const l = d.filter(x => x.kind === t && x.deviceId);
    $(box).hidden = l.length < 2;
    $(sel).replaceChildren(...l.map((x, i) => new Option(x.label || `${i + 1}번`, x.deviceId)));
    const id = cur?.getSettings?.().deviceId; if (id) $(sel).value = id;
  }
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
      if (m > 12) $('lvMsg').textContent = '마이크가 잘 들려요.';
      requestAnimationFrame(tick);
    })();
  } catch {}
}
function ready() {
  show('ready');
  $('rRole').textContent = role === 't' ? (kind === 'interview' ? '면접관으로 들어갑니다' : '선생님으로 들어갑니다') : '학생으로 들어갑니다';
  $('rKind').textContent = `${KIND[kind]} ${mins}분`;
  $('name').value = (P.get('n') || '').slice(0, 12) || store.get('call_name_' + role) || '';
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
const me = { id: rid(8), key: null, name: '', role };
const peers = new Map();
let cfg = null, chan = null, subscribed = false, outbox = [], startAt = 0, inCall = false, question = null, myQuestion = null, wake = null;
const log = [], net = { drops: 0, rtt: [], lost: 0, recv: 0, relay: false, joined: 0, failed: new Set() };

async function join() {
  const name = $('name').value.trim();
  if (!name) { $('readyErr').textContent = '이름을 적어 주세요.'; $('name').focus(); return; }
  if (!local.audio && !await openMedia()) return;
  $('join').disabled = true; $('join').textContent = '들어가는 중';
  store.set('call_name_' + role, name); me.name = name;
  try { me.key = sessionStorage.getItem('call_key') || rid(8); sessionStorage.setItem('call_key', me.key); } catch { me.key = rid(8); }
  try {
    for (const u of ['/config.json', '/api/config']) {   // 파일만 올린 시험판은 config.json, 서버가 있으면 api
      const r = await fetch(u, { cache: 'no-store' }).catch(() => null);
      if (r?.ok) { cfg = await r.json().catch(() => null); if (cfg?.url && cfg.key) break; }
    }
    if (!cfg?.url || !cfg.key) throw 0;
    cfg.iceServers = cfg.iceServers || [];
  } catch {
    $('readyErr').textContent = '수업방에 연결하지 못했어요. 인터넷을 확인하고 다시 눌러 주세요.';
    $('join').disabled = false; $('join').textContent = '수업 들어가기'; return;
  }
  meterOn++; inCall = true; net.joined = Date.now(); startAt = Date.now();
  me.id = rid(8);
  log.push({ key: me.key, name, role, in: new Date() });
  callUI(); show('call'); keepAwake();
  const sb = window.supabase.createClient(cfg.url, cfg.key, { auth: { persistSession: false, autoRefreshToken: false } });
  chan = sb.channel('room-call-' + room, { config: { broadcast: { self: false, ack: false } } });
  chan.on('broadcast', { event: 'm' }, x => onSignal(x.payload)).subscribe(st => {
    subscribed = st === 'SUBSCRIBED';
    if (!subscribed) return;
    signal({ t: 'hello', info: info() });
    outbox.splice(0).forEach(raw);
  });
}
const info = () => ({ key: me.key, name: me.name, role: me.role });
const raw = m => chan.send({ type: 'broadcast', event: 'm', payload: m });
function signal(m) { m.from = me.id; if (subscribed) raw(m); else outbox.push(m); }
const clean = i => ({ key: String(i?.key || '').slice(0, 32), name: String(i?.name || '').slice(0, 12) || '이름 없음', role: i?.role === 't' ? 't' : 's' });

function onSignal(m) {
  if (!inCall || !m || typeof m.from !== 'string' || m.from === me.id || (m.to && m.to !== me.id)) return;
  let p = peers.get(m.from);
  if (m.t === 'hello' || m.t === 'hi' || m.t === 'offer') {
    if (!p && m.info) {
      const i = clean(m.info);
      for (const o of peers.values()) if (o.info.key === i.key) drop(o);   // 새로고침해서 다시 들어온 사람
      if (peers.size >= MAX_PEOPLE - 1) { signal({ t: 'full', to: m.from }); return; }
      p = addPeer(m.from, i);
    }
    if (m.t === 'hello') { signal({ t: 'hi', to: m.from, info: info() }); if (p?.starter) p.kick(); }
  }
  if (m.t === 'full') { if (![...peers.values()].some(x => x.up)) leave('이미 네 명이 들어와 있어요', '수업방에는 네 명까지 들어갈 수 있어요.'); return; }
  if (!p) return;
  if (m.t === 'offer') p.onOffer(m); else if (m.t === 'answer') p.onAnswer(m);
  else if (m.t === 'ice') p.onIce(m.c); else if (m.t === 'again') p.kick(true);
  else if (m.t === 'meet') askMeet(p); else if (m.t === 'bye') drop(p);
}

/* 한 사람과의 연결. 번호가 큰 쪽(starter)만 연결을 걸어 서로 엇갈리지 않게 한다.
   소리·얼굴·화면 공유 자리를 처음부터 잡아 두어 수업 중에는 다시 협상하지 않는다. */
function addPeer(id, inf) {
  const pc = new RTCPeerConnection({ iceServers: cfg.iceServers });
  const p = { id, info: inf, pc, up: false, ever: false, starter: me.id > id, st: { mic: true, cam: true, screen: false }, since: Date.now(), tries: 0, n: 0, pend: [], tx: [], chain: Promise.resolve() };
  peers.set(id, p);
  p.dc = pc.createDataChannel('m', { negotiated: true, id: 0 });
  p.dc.onopen = () => { sendState(p); if (myQuestion) say({ t: 'q', text: myQuestion }, p); };
  p.dc.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch { return; } onSay(p, m); };
  const run = f => p.chain = p.chain.then(() => peers.get(id) === p && f()).catch(e => console.warn('연결', e));
  if (p.starter) p.tx = ['audio', 'video', 'video'].map(k => pc.addTransceiver(k, { direction: 'sendrecv' }));
  pc.onicecandidate = e => e.candidate && signal({ t: 'ice', to: id, c: e.candidate.toJSON() });
  const attach = async () => {
    const t = [local.audio, local.cam ? local.video : null, local.screen];
    await Promise.all(p.tx.map((x, i) => x.sender.replaceTrack(t[i])));
    tune();
  };
  p.attach = () => run(attach);
  const offer = restart => run(async () => {
    if (pc.signalingState === 'stable') { await attach(); await pc.setLocalDescription(await pc.createOffer({ iceRestart: restart })); p.n++; }
    signal({ t: 'offer', to: id, info: info(), n: p.n, sdp: pc.localDescription.sdp });
  });
  p.kick = restart => { if (p.starter) offer(!!restart); else signal({ t: 'again', to: id }); };
  p.onOffer = m => run(async () => {
    if (p.starter) return;
    if (!(m.n === p.n && pc.signalingState === 'stable')) {
      await pc.setRemoteDescription({ type: 'offer', sdp: m.sdp });
      p.tx = pc.getTransceivers(); p.tx.forEach(x => x.direction = 'sendrecv');
      await attach(); await pc.setLocalDescription(await pc.createAnswer()); p.n = m.n;
      for (const c of p.pend.splice(0)) await pc.addIceCandidate(c).catch(() => {});
    }
    signal({ t: 'answer', to: id, n: p.n, sdp: pc.localDescription.sdp });
  });
  p.onAnswer = m => run(async () => {
    if (pc.signalingState !== 'have-local-offer' || m.n !== p.n) return;
    await pc.setRemoteDescription({ type: 'answer', sdp: m.sdp });
    for (const c of p.pend.splice(0)) await pc.addIceCandidate(c).catch(() => {});
  });
  p.onIce = c => run(async () => { if (pc.remoteDescription) await pc.addIceCandidate(c).catch(() => {}); else p.pend.push(c); });
  pc.onconnectionstatechange = () => {
    const s = pc.connectionState;
    if (s === 'connected') {
      if (!p.up) { p.since = Date.now(); p.tries = 0; }
      if (!p.ever) log.push(p.log = { key: inf.key, name: inf.name, role: inf.role, in: new Date() });
      p.up = p.ever = true; tune();
    } else if (p.up && (s === 'disconnected' || s === 'failed')) { p.up = false; p.since = Date.now(); net.drops++; }
    draw();
  };
  makeTile(p); draw();
  if (p.starter) p.kick();
  return p;
}
function drop(p) { if (peers.get(p.id) !== p) return; peers.delete(p.id); if (p.log) p.log.out = new Date(); p.pc.close(); p.el.remove(); p.scr?.remove(); if (p.asked) { question = null; drawQ(); } tune(); draw(); }

/* 여럿이면 보내는 화질을 낮춰 소리와 끊김 없는 연결을 먼저 지킨다 */
function tune() {
  const many = peers.size > 1;
  for (const p of peers.values()) p.tx.forEach((x, i) => {
    try {
      const q = x.sender.getParameters(); if (!q.encodings?.length) return;
      const e = q.encodings[0];
      if (i === 0) { e.priority = 'high'; e.networkPriority = 'high'; }
      if (i === 1) { e.maxBitrate = many ? 450000 : 1200000; e.scaleResolutionDownBy = many ? 2 : 1; }
      if (i === 2) e.maxBitrate = many ? 700000 : 1500000;
      x.sender.setParameters(q).catch(() => {});
    } catch {}
  });
}

/* 1초마다: 연결이 끊겼으면 다시 잇고, 남은 시간을 고친다 */
setInterval(() => {
  if (!inCall) return;
  for (const p of [...peers.values()]) {
    if (p.up) continue;
    const t = (Date.now() - p.since) / 1000;
    if (p.ever && t > 90) { drop(p); continue; }
    const at = p.ever ? 2 + p.tries * 6 : 7 + p.tries * 7;
    if (t > at) { p.tries++; p.kick(p.ever || p.tries > 1); }
  }
  clock(); warn();
}, 1000);

const say = (m, one) => { for (const p of one ? [one] : peers.values()) if (p.dc.readyState === 'open') p.dc.send(JSON.stringify(m)); };
const sendState = one => say({ t: 'state', mic: local.mic, cam: local.cam, screen: !!local.screen, ago: Date.now() - startAt }, one);
function onSay(p, m) {
  if (m.t === 'state') {
    p.st = { mic: !!m.mic, cam: !!m.cam, screen: !!m.screen };
    if (Number.isFinite(m.ago) && m.ago > 0 && m.ago < 6 * 3600e3) startAt = Math.min(startAt, Date.now() - m.ago);
    draw();
  } else if (m.t === 'q' && p.info.role === 't') {
    question = m.text ? String(m.text).slice(0, 200) : null; p.asked = !!question;
    if (question) myQuestion = null;
    drawQ();
  } else if (m.t === 'mark') { if (m.x >= 0 && m.x <= 1 && m.y >= 0 && m.y <= 1) mark(m.x, m.y, p.info.name, p.info.role); }
  else if (m.t === 'meet') askMeet(p);
  else if (m.t === 'bye') drop(p);
}

/* 화면 그리기 */
const div = (c, t) => { const d = document.createElement('div'); d.className = c; if (t) d.textContent = t; return d; };
function vid() {
  const v = document.createElement('video'); v.autoplay = true; v.playsInline = true;
  v.onresize = v.onloadedmetadata = () => fit(v); return v;
}
function fit(v) {   // 세로로 찍은 휴대폰 얼굴이 넓은 칸에서 잘리지 않게
  const b = v.parentNode?.getBoundingClientRect(); if (!b || !v.videoWidth || v.dataset.scr) return;
  v.classList.toggle('fit', (v.videoWidth / v.videoHeight) / (b.width / b.height) < .62);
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
}
function draw() {
  const all = [...peers.values()];
  for (const p of all) {
    const tr = p.pc.getTransceivers().map(x => x.receiver.track);
    if (tr[0] && !p.v.srcObject) { p.v.srcObject = new MediaStream(tr.slice(0, 2)); play(p.v); }
    p.off.hidden = p.up && p.st.cam;
    p.off.textContent = p.up ? '카메라를 껐어요' : p.ever ? '연결이 끊겨 다시 잇고 있어요' : '연결하고 있어요';
    p.nm.textContent = p.info.name + (p.info.role === 't' ? ' 선생님' : '') + (p.up && !p.st.mic ? ' · 마이크 꺼짐' : '');
    if (p.up && p.st.screen && tr[2]) {
      if (!p.scr) {
        p.scr = shareTile(p.info.name + ' 화면', tr[2]);
      }
    } else if (p.scr) { p.scr.remove(); p.scr = null; }
  }
  if (local.screen && !mine) mine = shareTile('내가 공유하는 화면', local.screen);
  if (!local.screen && mine) { mine.remove(); mine = null; }
  // 크게 볼 것: 공유 화면 > (면접관에게는) 학생. 학생에게는 면접관 셋이 고르게 보인다.
  const scr = all.find(p => p.scr), stu = all.find(p => p.info.role === 's');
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
  $('tiles').dataset.l = big && n > 1 ? 'big' + Math.min(3, n - 1) : n;
  $('wait').hidden = n > 0;
  requestAnimationFrame(refit);
}
function drawQ() { const q = myQuestion || question; $('qShow').hidden = !q; $('qShow').textContent = q || ''; drawList(); }
function clock() {
  const left = Math.ceil(mins - (Date.now() - startAt) / 60000), el = $('cTime');
  const txt = peers.size === 0 && Date.now() - startAt < 60000 ? `${mins}분 수업` : left > 0 ? `${left}분 남음` : left === 0 ? '마칠 시간이에요' : `${-left}분 지남`;
  if (el.textContent !== txt) el.textContent = txt;
  el.className = left <= 5 ? 'soon' : '';
}

/* 알림은 한 번에 하나만. 급한 것부터. */
let weak = 0, hideWeak = false, meetAsked = null, alertKey = '';
function warn() {
  const all = [...peers.values()], t = p => (Date.now() - p.since) / 1000;
  const bad = all.find(p => !p.up && t(p) > (p.ever ? 10 : 20));
  if (bad) net.failed.add(`${bad.info.name}님과 ${bad.ever ? '중간에 끊김' : '처음부터 연결 안 됨'}`);
  let k = '', msg, btn, act;
  if (needTap) [k, msg, btn, act] = ['tap', '소리가 막혀 있어요.', '소리 켜기', () => { needTap = false; document.querySelectorAll('.tile video').forEach(play); }];
  else if (meetAsked) [k, msg, btn, act] = ['meet', `${meetAsked} 선생님이 구글 미트로 옮기자고 해요.`, '미트 열기', goMeet];
  else if (local.audio?.readyState === 'ended') [k, msg, btn, act] = ['mic', '마이크가 꺼졌어요. 상대가 듣지 못해요.', '다시 켜기', () => fixMedia(true)];
  else if (bad) [k, msg, btn, act] = meet ? ['bad', `${bad.info.name}님과 연결이 안 돼요.`, '미트로 옮기기', role === 't' ? callMeet : goMeet] : ['bad', `${bad.info.name}님과 연결이 안 돼요. 와이파이를 바꿔 보세요.`, '다시 잇기', () => bad.kick(true)];
  else if (!subscribed && !all.length && Date.now() - net.joined > 12000) [k, msg, btn, act] = ['sig', '수업방에 연결하지 못했어요. 인터넷을 확인해 주세요.', '새로고침', () => location.reload()];
  else if (weak >= 3 && local.cam && !hideWeak) [k, msg, btn, act] = ['weak', '인터넷이 약해요. 카메라를 끄면 소리가 더 잘 들려요.', '카메라 끄기', () => { hideWeak = true; toggleCam(); }];
  const key = k + (msg || ''); if (key === alertKey) return; alertKey = key;
  const el = $('alert'); el.hidden = !k; if (!k) return;
  el.firstElementChild.textContent = msg; el.lastElementChild.textContent = btn;
  el.lastElementChild.onclick = () => { act(); alertKey = ''; warn(); };
}
function askMeet(p) { if (p.info.role === 't' && meet) { meetAsked = p.info.name; warn(); } }
function goMeet() { meetAsked = null; open(meet, '_blank', 'noopener'); leave('구글 미트로 옮겼어요', '미트가 열리지 않았으면 아래에서 눌러 주세요.'); }
function callMeet() { say({ t: 'meet' }); signal({ t: 'meet' }); setTimeout(goMeet, 0); }

/* 3초마다 연결 품질 확인 */
setInterval(async () => {
  if (!inCall) return;
  let lost = 0, recv = 0, slow = false;
  for (const p of peers.values()) {
    if (!p.up) continue;
    const s = await p.pc.getStats().catch(() => null); if (!s) continue;
    let l = 0, r = 0, pair = null;
    s.forEach(x => {
      if (x.type === 'inbound-rtp') { l += x.packetsLost || 0; r += x.packetsReceived || 0; }
      if (x.type === 'candidate-pair' && x.nominated && x.state === 'succeeded') pair = x;
    });
    const o = p.q || { l, r }; p.q = { l, r }; lost += Math.max(0, l - o.l); recv += Math.max(0, r - o.r);
    if (pair) {
      if (pair.currentRoundTripTime != null) { const ms = pair.currentRoundTripTime * 1000; net.rtt.push(ms); if (ms > 500) slow = true; }
      if (s.get(pair.localCandidateId)?.candidateType === 'relay') net.relay = true;
    }
  }
  net.lost += lost; net.recv += recv;
  weak = (recv + lost > 30 && lost / (recv + lost) > .08) || slow ? weak + 1 : 0;
}, 3000);

/* 단추 */
function press(b, off, label) { $(b).classList.toggle('isoff', off); $(b).setAttribute('aria-pressed', String(!off)); $(b).querySelector('span').textContent = label; }
function drawSelf() {
  press('bMic', !local.mic, local.mic ? '마이크' : '꺼짐'); press('bCam', !local.cam, local.cam ? '카메라' : '꺼짐');
  $('bScr').classList.toggle('on', !!local.screen); $('bScr').querySelector('span').textContent = local.screen ? '공유 끝내기' : '화면 공유';
  $('me').srcObject = local.cam && local.video ? new MediaStream([local.video]) : null;
  document.querySelector('.self').classList.toggle('nocam', !local.cam);
  $('meName').textContent = local.cam ? '나' : '카메라 꺼짐';
}
const reattach = () => { for (const p of peers.values()) if (p.tx.length) p.attach(); drawSelf(); sendState(); draw(); };
function toggleMic() { local.mic = !local.mic; if (local.audio) local.audio.enabled = local.mic; drawSelf(); sendState(); }
let camBusy = false;
async function toggleCam() {
  if (camBusy) return; camBusy = true;
  try {
    if (local.cam) { local.cam = false; local.video?.stop(); local.video = null; }
    else { local.video = (await navigator.mediaDevices.getUserMedia({ video: vc() })).getVideoTracks()[0]; local.cam = true; }
  } catch { local.cam = false; }
  camBusy = false; reattach();
}
async function fixMedia(force) {   // 전화가 오거나 앱을 오가면 휴대폰이 마이크·카메라를 끊는다
  const a = force || local.audio?.readyState === 'ended', v = local.cam && local.video?.readyState === 'ended';
  if (!a && !v) return;
  try {
    const s = await navigator.mediaDevices.getUserMedia({ audio: a ? ac() : false, video: v ? vc() : false });
    if (a) { local.audio = s.getAudioTracks()[0]; local.audio.enabled = local.mic; }
    if (v) local.video = s.getVideoTracks()[0];
    reattach();
  } catch {}
}
async function toggleScreen() {
  if (local.screen) { local.screen.stop(); local.screen = null; reattach(); return; }
  try {
    const t = (await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { max: 10 } } })).getVideoTracks()[0];
    t.contentHint = 'detail'; t.onended = () => { if (local.screen === t) { local.screen = null; reattach(); } };
    local.screen = t; reattach();
  } catch {}
}
async function keepAwake() { try { wake = await navigator.wakeLock?.request('screen'); } catch {} }
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !inCall) return;
  keepAwake(); fixMedia(); document.querySelectorAll('.tile video, #me').forEach(play);
});
addEventListener('online', () => inCall && peers.forEach(p => { if (!p.up) p.kick(true); }));

/* 선생님 질문과 메모 */
let qs = [];
function drawList() {
  if (role !== 't') return;
  $('qs').replaceChildren(...qs.map(t => {
    const r = div('q'), s = document.createElement('span'), b = document.createElement('button');
    s.textContent = t; b.type = 'button'; const on = (myQuestion || question) === t;
    b.textContent = on ? '내리기' : '학생에게 보이기'; b.setAttribute('aria-pressed', String(on));
    b.onclick = () => { myQuestion = on ? null : t; question = null; say({ t: 'q', text: myQuestion }); drawQ(); };
    r.append(s, b); return r;
  }));
}
const panel = on => { $('panel').hidden = !on; $('bPan').classList.toggle('on', on); requestAnimationFrame(refit); };

function callUI() {
  $('cTitle').textContent = KIND[kind];
  $('waitMsg').textContent = role === 't' ? '아직 아무도 없어요' : '선생님을 기다리고 있어요';
  $('waitSub').textContent = role === 't' ? '상대가 들어오면 바로 얼굴이 보여요.' : '선생님이 들어오면 바로 시작돼요.';
  $('bScr').hidden = !navigator.mediaDevices.getDisplayMedia || /Android|iPhone|iPad/i.test(navigator.userAgent);
  $('bPan').hidden = role !== 't'; $('bMeet').hidden = !meet;
  if (role === 't') {
    qs = [...SAMPLE_Q[kind === 'interview' ? 'interview' : 'other']]; drawList();
    const mk = 'call_memo_' + room; $('memo').value = store.get(mk) || ''; $('memo').oninput = () => store.set(mk, $('memo').value);
    panel(innerWidth > 1000);
  }
  drawSelf(); clock(); draw();
}
$('bMic').onclick = toggleMic; $('bCam').onclick = toggleCam; $('bScr').onclick = toggleScreen;
$('bPan').onclick = () => panel($('panel').hidden); $('pClose').onclick = () => panel(false);
$('qAdd').onsubmit = e => { e.preventDefault(); const t = $('qNew').value.trim(); if (t) { qs.unshift(t); $('qNew').value = ''; drawList(); } };
function ask(msg, yes, fn) { const d = $('dlg'); d.querySelector('p').textContent = msg; const [n, y] = d.querySelectorAll('button'); y.textContent = yes; n.onclick = () => d.close(); y.onclick = () => { d.close(); fn(); }; d.showModal(); }
$('bOut').onclick = () => ask('수업에서 나갈까요?', '나가기', () => leave());
$('bMeet').onclick = () => role === 't' ? ask('모두에게 구글 미트로 옮기자고 알리고 미트를 엽니다.', '미트로 옮기기', callMeet) : ask('구글 미트를 열고 여기서 나갑니다.', '미트 열기', goMeet);
addEventListener('pagehide', () => { if (inCall) { say({ t: 'bye' }); signal({ t: 'bye' }); } });

/* ── 4. 나간 뒤 ── */
const hm = d => `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
function leave(title, sub) {
  if (!inCall) return;
  say({ t: 'bye' }); signal({ t: 'bye' });
  const met = log.length > 1 || net.failed.size > 0, long = Math.max(1, Math.round((Date.now() - net.joined) / 60000));
  log.filter(l => l.key === me.key).forEach(l => l.out = l.out || new Date());
  inCall = false;
  const c = chan; setTimeout(() => c?.unsubscribe(), 300); chan = { send() {} }; subscribed = false; outbox = [];
  const live = [...peers.values()]; peers.clear(); setTimeout(() => live.forEach(p => p.pc.close()), 200); $('tiles').replaceChildren();
  for (const k of ['audio', 'video', 'screen']) { local[k]?.stop(); local[k] = null; }
  wake?.release?.(); wake = null; $('dlg').close();
  $('eTitle').textContent = title || '수업에서 나왔어요';
  $('eSub').textContent = sub || (role === 't' ? `${long}분 동안 있었어요.` : '수고했어요. 끊겨서 나왔다면 다시 들어가면 됩니다.');
  $('eLogBox').hidden = role !== 't';
  const seen = [];   // 끊겼다 다시 들어온 사람은 한 줄로
  for (const l of log) { const o = seen.find(x => x.key === l.key); if (o) { o.out = l.out; o.again++; } else seen.push({ ...l, again: 0 }); }
  $('eLog').replaceChildren(...seen.map(l => { const r = div(''); const a = document.createElement('span'), b = document.createElement('span'); a.textContent = l.name + (l.role === 't' ? ' 선생님' : ' 학생'); b.textContent = `${hm(l.in)} ~ ${l.out ? hm(l.out) : ''}` + (l.again ? ` (다시 들어옴 ${l.again}번)` : ''); r.append(a, b); return r; }));
  $('eMemo').textContent = $('memo').value; $('eMemoBox').hidden = role !== 't' || !$('memo').value.trim();
  const avg = net.rtt.length ? Math.round(net.rtt.reduce((a, b) => a + b, 0) / net.rtt.length) : null;
  const loss = net.recv ? (net.lost / (net.recv + net.lost) * 100).toFixed(1) : null;
  $('eNet').textContent = !met ? '아직 아무와도 연결되지 않았어요.' : `끊긴 횟수 ${net.drops}번\n평균 지연 ${avg ?? '-'}ms (150ms 아래면 좋아요)\n손실 ${loss ?? '-'}% (3% 아래면 좋아요)\n연결 방식 ${net.relay ? '중계' : '직접'}\n연결 실패 ${net.failed.size ? [...net.failed].join(', ') : '없음'}`;
  if (navigator.connection?.type === 'cellular') $('netKind').value = '휴대폰 LTE·5G';
  $('copyNet').onclick = e => copy(`[화상수업 시험] ${KIND[kind]} ${long}분, ${seen.length}명\n${$('eNet').textContent}\n${/iPhone|iPad/.test(navigator.userAgent) ? '아이폰·아이패드' : /Android/.test(navigator.userAgent) ? '안드로이드' : 'PC'}, ${$('netKind').value}`, e.target);
  $('copyMemo').onclick = e => copy($('memo').value, e.target);
  show('end');
}
$('rejoin').onclick = () => location.reload();

window.__call = { peers, net, local };   // 시험 점검용
if (room) ready(); else home();
