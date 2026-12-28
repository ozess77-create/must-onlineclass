// 시험용 가짜 SFU: Cloudflare Realtime API 와 같은 모양으로 답한다
const http=require('http');const {RTCPeerConnection,MediaStreamTrack,RTCRtpCodecParameters,useSdesMid,useSdesRTPStreamId,useRepairedRtpStreamId,useAbsSendTime}=require('werift');
const S=new Map();let N=0,off=false;const stats={calls:[],reqs:0};
const wait=async(f,t=5000)=>{const e=Date.now()+t;while(!f()){if(Date.now()>e)return false;await new Promise(r=>setTimeout(r,20));}return true;};
const mkpc=()=>new RTCPeerConnection({bundlePolicy:'max-bundle',iceAdditionalHostAddresses:['127.0.0.1'],iceUseIpv6:false,codecs:{audio:[new RTCRtpCodecParameters({mimeType:'audio/opus',clockRate:48000,channels:2})],video:[new RTCRtpCodecParameters({mimeType:'video/VP8',clockRate:90000,rtcpFeedback:[{type:'nack'},{type:'nack',parameter:'pli'},{type:'goog-remb'}]})]},headerExtensions:{video:[useSdesMid(),useSdesRTPStreamId(),useRepairedRtpStreamId()],audio:[useSdesMid()]}});
const keep=(s,txt)=>txt.split(/(?=^m=)/m).map(x=>{const mid=(x.match(/a=mid:(\S+)/)||[])[1];const sim=s.sim?.[mid];if(!sim||/a=simulcast/.test(x)||!/recvonly/.test(x))return x;return x+sim.map(r=>`a=rid:${r} recv\r\n`).join('')+`a=simulcast:recv ${sim.join(';')}\r\n`;}).join('');
const sdp=d=>({type:d.type,sdp:d.sdp});
http.createServer(async(q,r)=>{
 let b='';for await(const c of q)b+=c;b=b?JSON.parse(b):{};const u=q.url;const send=(o,c=200)=>{r.writeHead(c,{'content-type':'application/json'});r.end(JSON.stringify(o));};
 try{
 if(u==='/_kill'){for(const s of S.values())s.pc.close();S.clear();return send({});}
 if(u==='/_stats')return send({...stats,sessions:S.size});
 if(q.headers.authorization!=='Bearer secret-x')return send({errorCode:'auth'},401);
 stats.reqs++;
 if(u.includes('/turn/'))return send({iceServers:[]});
 let m;if(u.endsWith('/sessions/new')){const id='s'+(++N)+Math.random().toString(36).slice(2);const pc=mkpc();S.set(id,{id,pc,pub:new Map(),sub:new Map(),busy:false});return send({sessionId:id},201);}
 m=u.match(/sessions\/([^/]+)\/(.+)$/);const s=S.get(m[1]);if(!s)return send({errorCode:'session_error'},410);
 stats.calls.push(m[2]+(b.sessionDescription?'+sdp':''));
 if(s.busy)return send({errorCode:'not_acceptable'},406);
 if(s.pending&&m[2]!=='renegotiate')return send({errorCode:'renegotiation_pending'},406);
 s.busy=true;try{
 if(m[2]==='tracks/new'&&b.sessionDescription){
  s.sim=s.sim||{};for(const x of b.sessionDescription.sdp.split(/(?=^m=)/m)){const m2=x.match(/a=simulcast:send (\S+)/),mid=(x.match(/a=mid:(\S+)/)||[])[1];if(m2)s.sim[mid]=m2[1].split(';').map(r=>r.replace('~',''));}
  await s.pc.setRemoteDescription(b.sessionDescription);
  for(const t of b.tracks){const tx=s.pc.getTransceivers().find(x=>x.mid===t.mid);const p={tx,layers:{},cb:new Set()};s.pub.set(t.trackName,p);
   const add=tr=>{const rid=tr.rid||'';if(p.layers[rid])return;p.layers[rid]=tr;tr.onReceiveRtp.subscribe(k=>{p.ssrc=p.ssrc||{};p.ssrc[rid]=k.header.ssrc;p.last=p.last||{};p.last[rid]=Date.now();for(const c of p.cb)c(rid,k);});};
   tx.onTrack.subscribe(add);tx.receiver.tracks?.forEach(add);
   p.pli=rid=>{if(p.ssrc?.[rid])tx.receiver.sendRtcpPLI(p.ssrc[rid]).catch(e=>console.log('pli',e.message));};}
  await s.pc.setLocalDescription(await s.pc.createAnswer());
  return send({requiresImmediateRenegotiation:false,tracks:b.tracks.map(t=>({mid:t.mid,trackName:t.trackName})),sessionDescription:{type:'answer',sdp:keep(s,s.pc.localDescription.sdp)}});
 }
 if(m[2]==='tracks/new'){const out=[];
  for(const t of b.tracks){const o=S.get(t.sessionId),p=o?.pub.get(t.trackName);if(!p){out.push({...t,errorCode:'not_found_track_error'});continue;}
   const kind=p.tx.kind,tr=new MediaStreamTrack({kind});const tx=s.pc.addTransceiver(tr,{direction:'sendonly'});
   const sub={p,want:t.simulcast?.preferredRid||'',cur:null,sn:1,ts:0};out.push({...t,_tx:tx});
   sub.cb=(rid,k)=>{const live=Object.keys(p.layers).filter(x=>Date.now()-(p.last?.[x]||0)<1500);const order=live.sort();
     const pick=live.includes(sub.want)?sub.want:order.find(x=>x>sub.want)??order[order.length-1];
     if(rid!==pick)return;const key=kind==='audio'||(()=>{const d=k.payload;let i=1;if(d[0]&0x80){const x=d[1];i=2;if(x&0x80){i+=d[2]&0x80?2:1;}if(x&0x40)i++;if(x&0x30)i++;}return (d[0]&0x10)&&!(d[i]&1);})();
     if(sub.cur!==rid){if(!key){if(Date.now()-(sub.p0||0)>500){sub.p0=Date.now();p.pli(rid);}return;}sub.cur=rid;sub.d=(sub.sn-k.header.sequenceNumber)&0xffff;sub.dt=(sub.ts+3000-k.header.timestamp)>>>0;}
     const c=k.clone?k.clone():k;c.header.sequenceNumber=(k.header.sequenceNumber+sub.d)&0xffff;c.header.timestamp=(k.header.timestamp+sub.dt)>>>0;sub.sn=(c.header.sequenceNumber+1)&0xffff;sub.ts=c.header.timestamp;c.header.extensions=[];c.header.extension=false;tr.writeRtp(c);};
   p.cb.add(sub.cb);tx.sender.onPictureLossIndication?.subscribe(()=>sub.cur!==null&&p.pli(sub.cur));sub.tx=tx;s.sub.set(tx,sub);}
  const need=out.some(x=>x._tx);if(need){await s.pc.setLocalDescription(await s.pc.createOffer());s.pending=true;}
  return send({requiresImmediateRenegotiation:need,tracks:out.map(({_tx,...t})=>({...t,mid:_tx?.mid})),...(need?{sessionDescription:{type:'offer',sdp:keep(s,s.pc.localDescription.sdp.split(/(?=^m=)/m).map(x=>/a=sendonly/.test(x)?x.replace(/a=extmap:.*\r\n/g,''):x).join(''))}}:{})});
 }
 if(m[2]==='renegotiate'){await s.pc.setRemoteDescription(b.sessionDescription);s.pending=false;return send({});}
 if(m[2]==='tracks/close'){for(const t of b.tracks){for(const[tx,x]of s.sub)if(tx.mid===t.mid){x.p.cb.delete(x.cb);s.sub.delete(tx);}for(const[n,p]of s.pub)if(p.tx.mid===t.mid)s.pub.delete(n);}
  await s.pc.setRemoteDescription(b.sessionDescription);await s.pc.setLocalDescription(await s.pc.createAnswer());return send({tracks:b.tracks,sessionDescription:{type:'answer',sdp:keep(s,s.pc.localDescription.sdp)}});}
 if(m[2]==='tracks/update'){for(const t of b.tracks)for(const[tx,x]of s.sub)if(tx.mid===t.mid)x.want=t.simulcast.preferredRid;return send({tracks:b.tracks});}
 send({errorCode:'nope'},404);
 }finally{s.busy=false;}
 }catch(e){console.log('SFU',u,e.stack);send({errorCode:'internal'},500);}
}).listen(8790,()=>console.log('sfu 8790'));
process.on('uncaughtException',e=>console.log('EXC',e.message));process.on('unhandledRejection',e=>console.log('REJ',e?.message));
