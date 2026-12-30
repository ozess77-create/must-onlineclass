/* 머스트 룸 화상수업 시험판 서버 (Cloudflare Workers)
   - 영상·소리는 Cloudflare Realtime SFU 가 나눠 준다. 저장하거나 녹화하지 않는다.
   - 열쇠는 코드에 없다. 설정값 SFU_APP_ID, SFU_APP_SECRET, STAFF_CODE (선택: TURN_KEY_ID, TURN_KEY_TOKEN)
   - 링크에는 수업·역할·기한이 서명과 함께 들어 있어 고쳐 쓰면 열리지 않는다. */
import { DurableObject } from 'cloudflare:workers';

const RTC = 'https://rtc.live.cloudflare.com/v1';
const KINDS = ['1on1', 'makeup', 'interview', 'meeting'];
const NEED = ['SFU_APP_ID', 'SFU_APP_SECRET', 'STAFF_CODE'];
const GB = 1e9, AWAY_MS = 30e3, ROOM_MAX_MS = 4 * 3600e3;
const isMeet = u => /^https:\/\/meet\.google\.com\/[a-z0-9-]+$/i.test(u);

const json = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const enc = new TextEncoder();
const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

/* 직원 암호나 앱 열쇠를 바꾸면 전에 만든 링크는 모두 못 쓰게 된다 */
const signKey = env => crypto.subtle.importKey('raw', enc.encode(`${env.SFU_APP_SECRET}\n${env.STAFF_CODE}`), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
async function makeToken(env, data) {
  const body = b64(enc.encode(JSON.stringify(data)));
  return `${body}.${b64(await crypto.subtle.sign('HMAC', await signKey(env), enc.encode(body)))}`;
}
async function readToken(env, token) {
  try {
    const [body, sig] = String(token).split('.');
    if (!await crypto.subtle.verify('HMAC', await signKey(env), unb64(sig), enc.encode(body))) return null;
    return JSON.parse(new TextDecoder().decode(unb64(body)));
  } catch { return null; }
}
async function sameText(a, b) {
  const [x, y] = await Promise.all([a, b].map(s => crypto.subtle.digest('SHA-256', enc.encode(s))));
  return crypto.subtle.timingSafeEqual(x, y);
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url), origin = req.headers.get('Origin');
    if (origin && origin !== url.origin) return json({ error: 'origin' }, 403);
    const missing = NEED.filter(k => !env[k]);
    if (url.pathname === '/api/links' && req.method === 'POST') {
      if (missing.length) return json({ error: 'setup', missing }, 503);
      return links(req, env);
    }
    if (url.pathname === '/ws' && req.headers.get('Upgrade') === 'websocket') {
      if (missing.length) return json({ error: 'setup' }, 503);
      const pass = await readToken(env, url.searchParams.get('v'));
      if (!pass?.r) return refuse('link');
      if (pass.e < Date.now()) return refuse('expired');
      const h = new Headers(req.headers); h.set('x-pass', b64(enc.encode(JSON.stringify(pass))));
      return env.ROOMS.get(env.ROOMS.idFromName(pass.r)).fetch(new Request(req, { headers: h }));
    }
    return json({ error: 'none' }, 404);
  },
};
function refuse(why) {
  const [a, b] = Object.values(new WebSocketPair());
  b.accept(); b.send(JSON.stringify({ t: 'no', why })); b.close(1000, why);
  return new Response(null, { status: 101, webSocket: a });
}

/* 직원 암호를 확인하고 수업방 링크를 만든다 */
async function links(req, env) {
  const meter = env.METER.get(env.METER.idFromName('all')), ip = req.headers.get('CF-Connecting-IP') || '';
  const q = await req.json().catch(() => ({}));
  // 한 번 맞게 넣은 기기는 30일 동안 다시 묻지 않는다. 암호 대신 서명된 표만 기기에 남는다.
  const known = q.staff ? await readToken(env, q.staff) : null;
  let staff = known?.staff && known.e > Date.now() ? q.staff : '';
  if (!staff) {
    if (!q.code) return json({ error: 'ask' }, 401);
    if (!await meter.mayTry(ip)) return json({ error: 'wait' }, 429);
    if (!await sameText(String(q.code), env.STAFF_CODE)) { await meter.wrong(ip); return json({ error: 'code' }, 403); }
    staff = await makeToken(env, { staff: 1, e: Date.now() + 30 * 86400e3 });
  }
  const k = KINDS.includes(q.k) ? q.k : '1on1', m = isMeet(q.m || '') ? q.m : '';
  const base = {
    r: b64(crypto.getRandomValues(new Uint8Array(16))), k, m,
    d: Math.min(180, Math.max(0, parseInt(q.d, 10) || 0)),   // 0 은 시간을 정하지 않은 수업
    e: Date.now() + Math.min(14, Math.max(1, parseInt(q.days, 10) || 1)) * 86400e3,
  };
  return json({ links: await roomLinks(env, base), staff, until: base.e, ...await meter.usage() });
}

/* 한 방의 링크 모음. t 선생님(회의는 참석자), s 학생, g 외부 면접관 */
async function roomLinks(env, { r, k, m, d, e }) {
  const who = k === 'meeting' ? { t: { w: 'm' } } : { t: { w: 't' }, s: { w: 's' }, ...(k === 'interview' ? { g: { w: 't', g: 1 } } : {}) };
  const out = {};
  for (const [n, v] of Object.entries(who)) out[n] = await makeToken(env, { r, k, m, d, e, ...v });
  return out;
}

/* 한 달 사용량. 무료분을 넘기 전에 스스로 멈춘다. 암호를 여러 번 틀린 곳도 잠시 막는다. */
export class Meter extends DurableObject {
  constructor(ctx, env) { super(ctx, env); this.bad = new Map(); }
  month() { return 'use-' + new Date().toISOString().slice(0, 7); }
  async usage() {
    const limit = (Number(this.env.MONTH_LIMIT_GB) || 700) * GB, used = await this.ctx.storage.get(this.month()) || 0;
    return { used, limit, open: used < limit, last: used < limit + 100 * GB };   // 진행 중인 수업은 100GB 더 봐준다
  }
  async add(n) {
    const k = this.month(); await this.ctx.storage.put(k, (await this.ctx.storage.get(k) || 0) + n);
    return this.usage();
  }
  mayTry(ip) { const b = this.bad.get(ip); return !b || b.n < 8 || Date.now() - b.at > 600e3; }
  wrong(ip) { const b = this.bad.get(ip); this.bad.set(ip, { n: b && Date.now() - b.at < 600e3 ? b.n + 1 : 1, at: Date.now() }); if (this.bad.size > 5000) this.bad.clear(); }
}

/* 수업방 하나. 누가 있는지, 누가 어떤 영상을 보내는지 기억하고 서로에게 알린다. */
export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.seats = {}; this.q = null; this.start = 0; this.born = 0;
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    ctx.blockConcurrencyWhile(async () => Object.assign(this, await ctx.storage.get('room') || {}));
  }
  save() { return this.ctx.storage.put('room', { seats: this.seats, q: this.q, start: this.start, born: this.born, k: this.k }); }
  meter() { return this.env.METER.get(this.env.METER.idFromName('all')); }

  async fetch(req) {
    const pass = JSON.parse(new TextDecoder().decode(unb64(req.headers.get('x-pass'))));
    const [a, b] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(b); b.serializeAttachment({ pass });
    return new Response(null, { status: 101, webSocket: a });
  }

  socks() { return this.ctx.getWebSockets().map(ws => ({ ws, key: ws.deserializeAttachment()?.key })).filter(x => x.key); }
  send(ws, m) { try { ws.send(JSON.stringify(m)); } catch { /* 이미 닫힌 연결 */ } }
  to(test, m) { for (const { ws, key } of this.socks()) { const s = this.seats[key]; if (s && test(s)) this.send(ws, m); } }
  /* 바뀔 때마다 전체 모습을 보낸다. 하나를 놓쳐도 다음 번에 맞춰진다. */
  tell() {
    const all = Object.values(this.seats), wait = all.filter(s => !s.ok).map(({ id, name }) => ({ id, name }));
    const people = all.filter(s => s.ok).map(({ id, name, w, g, on, sid, pubs, st }) => ({ id, name, w, g, on, sid, pubs, st }));
    for (const { ws, key } of this.socks()) {
      const s = this.seats[key]; if (!s) continue;
      this.send(ws, s.ok
        ? { t: 'room', me: s.id, people: people.filter(p => p.id !== s.id), wait: s.w === 't' && !s.g ? wait : [], q: this.q, start: this.start, now: Date.now() }
        : { t: 'hold', host: all.some(x => x.w === 't' && !x.g && x.on) });
    }
  }

  async webSocketMessage(ws, raw) {
    let m; try { if (raw.length > 200e3) return; m = JSON.parse(raw); } catch { return; }
    const at = ws.deserializeAttachment();
    if (m.t === 'hello') return this.hello(ws, at, m);
    const s = this.seats[at.key]; if (!s) return;
    if (m.t === 'bye') return this.remove(at.key);
    if (!s.ok) return;
    if (m.t === 'sfu') return this.send(ws, { t: 'sfu', n: m.n, ...await this.sfu(s, m).catch(() => ({ error: 'net' })) });
    if (m.t === 'pub') {
      if (!s.sid || m.sid !== s.sid) return;
      s.pubs = Object.fromEntries(['a', 'v', 's'].filter(k => typeof m.pubs?.[k] === 'string').map(k => [k, m.pubs[k].slice(0, 64)]));
    } else if (m.t === 'state') s.st = { mic: !!m.mic, cam: !!m.cam };
    else if (m.t === 'q') { if (s.w !== 't') return; this.q = m.text ? { by: s.id, text: String(m.text).slice(0, 200) } : null; }
    else if (m.t === 'mark') { const { x, y } = m; if (x >= 0 && x <= 1 && y >= 0 && y <= 1) this.to(o => o.ok && o !== s, { t: 'mark', x, y, name: s.name, w: s.w }); return; }
    else if (m.t === 'meet') { if (s.w !== 's' && !s.g) this.to(o => o.ok && o !== s, { t: 'meet', name: s.name }); return; }
    else if (m.t === 'admit') {
      if (s.w !== 't' || s.g) return;
      const [key, o] = Object.entries(this.seats).find(([, x]) => x.id === m.id && !x.ok) || [];
      if (!o) return;
      if (!m.yes) { this.to(x => x === o, { t: 'no', why: 'denied' }); return this.remove(key); }
      if (this.full(o.w)) return this.send(ws, { t: 'note', why: 'full' });
      o.ok = true; this.begin();
    } else if (m.t === 'use') {
      const n = Math.min(5e8, Math.max(0, Number(m.b) || 0));   // 30초에 500MB 를 넘는 값은 믿지 않는다
      const u = await this.meter().add(n);
      if (!u.last) this.to(() => true, { t: 'no', why: 'over' });
      return;
    } else return;
    await this.save(); this.tell();
  }

  count() { return Object.values(this.seats).filter(s => s.ok).length; }
  get max() { return this.k === 'meeting' ? 8 : 4; }
  /* 학생이 아직 없으면 마지막 한 자리는 학생 것으로 비워 둔다. 면접관이 먼저 다 차서 학생이 못 들어오는 일을 막는다. */
  full(w) { const ok = Object.values(this.seats).filter(s => s.ok); return ok.length >= this.max - (this.k !== 'meeting' && w !== 's' && !ok.some(s => s.w === 's') ? 1 : 0); }
  /* 시계는 학생과 선생님이 함께 있을 때부터 흐른다. 회의는 두 명이 모이면 흐른다. */
  begin() { const ok = Object.values(this.seats).filter(s => s.ok), has = w => ok.some(s => s.w === w); if (!this.start && (this.k === 'meeting' ? ok.length > 1 : has('s') && has('t'))) this.start = Date.now(); }

  async hello(ws, at, m) {
    const { pass } = at, key = String(m.key || ''); this.k = pass.k;
    if (at.key || !/^[0-9a-f]{16,64}$/.test(key)) return;
    const no = why => { this.send(ws, { t: 'no', why }); ws.close(1000, why); };
    let s = this.seats[key];
    if (!s && !(await this.meter().usage()).open) return no('over');
    if (s && (s.w !== pass.w || !!s.g !== !!pass.g)) { delete this.seats[key]; s = null; }
    const guest = !!pass.g, name = String(m.name || '').trim().slice(0, 12) || '이름 없음';
    if (!s) {   // 창이 꺼져 새 창으로 다시 들어온 사람: 비어 있는 자기 자리(방이 찼으면 같은 이름의 자리)를 바로 이어받는다
      const old = Object.entries(this.seats).find(([, o]) => o.w === pass.w && !!o.g === guest && o.name === name && (!o.on || (!guest && this.full(pass.w))));
      if (old) {
        for (const o of this.socks()) if (o.key === old[0]) { o.ws.serializeAttachment({}); o.ws.close(1000, 'moved'); }
        delete this.seats[old[0]]; if (this.q?.by === old[1].id) this.q = null;
      }
    }
    if (!s && !guest && this.full(pass.w)) return no(this.count() >= this.max ? 'full' : 'hold');
    if (!s && Object.keys(this.seats).length >= this.max + 4) return no('full');
    for (const o of this.socks()) if (o.key === key) { o.ws.serializeAttachment({}); o.ws.close(1000, 'moved'); }
    s = this.seats[key] = s || { id: b64(crypto.getRandomValues(new Uint8Array(6))), w: pass.w, g: guest, ok: !guest, sid: '', pubs: {}, st: { mic: true, cam: true } };
    Object.assign(s, { name, on: true, off: 0 });
    if (m.sid !== s.sid) { s.sid = ''; s.pubs = {}; }   // 새로고침: 전에 보내던 영상은 끝났다
    ws.serializeAttachment({ pass, key });
    this.born = this.born || Date.now(); this.begin();
    await this.save(); await this.wake();
    this.send(ws, { t: 'welcome', keep: !!s.sid, ice: await this.ice(), links: pass.w === 's' || guest ? null : await roomLinks(this.env, pass) });   // 링크는 우리 직원에게만
    this.tell();
  }

  async ice() {
    const out = [{ urls: 'stun:stun.cloudflare.com:3478' }], { TURN_KEY_ID: id, TURN_KEY_TOKEN: token } = this.env;
    if (!id || !token) return out;
    try {
      const r = await fetch(`${this.env.RTC_BASE || RTC}/turn/keys/${id}/credentials/generate-ice-servers`, {
        method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ ttl: 6 * 3600 }),
      });
      if (!r.ok) return out;
      // 브라우저는 53번 문을 막아 두어 넣으면 연결만 늦어진다
      return [].concat((await r.json()).iceServers).map(s => ({ ...s, urls: [].concat(s.urls).filter(u => !/:53(\?|$)/.test(u)) }));
    } catch { return out; }
  }

  /* 브라우저 대신 SFU 에 부탁한다. 자기 연결만, 이 방 사람의 영상만 다룰 수 있다. */
  async sfu(s, { op, sid, body = {} }) {
    const call = async (method, path, data) => {
      const r = await fetch(`${this.env.RTC_BASE || RTC}/apps/${this.env.SFU_APP_ID}/${path}`, {
        method, headers: { Authorization: `Bearer ${this.env.SFU_APP_SECRET}`, 'Content-Type': 'application/json' }, body: data && JSON.stringify(data),
      });
      const j = await r.json().catch(() => ({}));
      return r.ok && !j.errorCode ? { ok: j } : { error: j.errorCode || 'http' + r.status };
    };
    if (op === 'new') {
      if (!(await this.meter().usage()).last) return { error: 'over' };
      const r = await call('POST', 'sessions/new');
      if (!r.ok) return r;
      if (body.side === 'dn') s.dn = r.ok.sessionId; else { s.sid = r.ok.sessionId; s.dn = ''; s.pubs = {}; this.tell(); }
      await this.save(); return r;
    }
    if (!sid || (sid !== s.sid && sid !== s.dn)) return { error: 'old' };
    const at = `sessions/${sid}/`, sd = body.sessionDescription;
    if (op === 'push') return call('POST', at + 'tracks/new', { sessionDescription: sd, tracks: (body.tracks || []).slice(0, 4).map(t => ({ location: 'local', mid: t.mid, trackName: t.trackName })) });
    if (op === 'pull') {
      const seats = Object.values(this.seats).filter(o => o.ok && o !== s);
      const tracks = (body.tracks || []).slice(0, 32).filter(t => seats.some(o => o.sid === t.sessionId && Object.values(o.pubs).includes(t.trackName)));
      if (!tracks.length) return { error: 'gone' };
      return call('POST', at + 'tracks/new', { tracks: tracks.map(t => ({ location: 'remote', sessionId: t.sessionId, trackName: t.trackName, ...(t.rid ? { simulcast: { preferredRid: String(t.rid), priorityOrdering: 'asciibetical', ridNotAvailable: 'asciibetical' } } : {}) })) });
    }
    if (op === 'answer') return call('PUT', at + 'renegotiate', { sessionDescription: sd });
    if (op === 'close') return call('PUT', at + 'tracks/close', { sessionDescription: sd, tracks: (body.tracks || []).map(t => ({ mid: t.mid })), force: false });
    if (op === 'size') return call('PUT', at + 'tracks/update', { tracks: (body.tracks || []).slice(0, 32).map(t => ({ location: 'remote', sessionId: t.sessionId, trackName: t.trackName, mid: t.mid, simulcast: { preferredRid: String(t.rid), priorityOrdering: 'asciibetical', ridNotAvailable: 'asciibetical' } })) });
    return { error: 'op' };
  }

  async remove(key) {
    const s = this.seats[key]; if (!s) return;
    delete this.seats[key]; if (this.q?.by === s.id) this.q = null;
    if (!Object.keys(this.seats).length) { this.start = this.born = 0; this.q = null; await this.ctx.storage.deleteAll(); return; }
    await this.save(); this.tell();
  }
  async webSocketClose(ws) {
    const key = ws.deserializeAttachment()?.key, s = key && this.seats[key];
    if (!s || this.socks().some(o => o.key === key && o.ws !== ws && o.ws.readyState === 1)) return;
    s.on = false; s.off = Date.now();   // 잠깐 끊긴 사람의 자리는 30초 동안 남겨 둔다
    await this.save(); await this.wake(); this.tell();
  }
  webSocketError(ws) { return this.webSocketClose(ws); }

  wake() {
    const off = Object.values(this.seats).filter(s => !s.on).map(s => s.off + AWAY_MS);
    return this.ctx.storage.setAlarm(Math.min(this.born + ROOM_MAX_MS, ...off));
  }
  async alarm() {
    const now = Date.now();
    if (this.born && now >= this.born + ROOM_MAX_MS) {   // 켜 두고 잊은 방
      this.to(() => true, { t: 'no', why: 'long' });
      this.seats = {}; this.start = this.born = 0; this.q = null;
      return this.ctx.storage.deleteAll();
    }
    for (const [k, s] of Object.entries(this.seats)) if (!s.on && now >= s.off + AWAY_MS) await this.remove(k);
    if (Object.keys(this.seats).length) await this.wake();
  }
}
