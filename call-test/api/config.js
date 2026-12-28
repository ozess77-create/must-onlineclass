// 연결에 필요한 값. 주소와 키는 코드에 적지 않고 서버 설정값에서 읽는다.
// TURN(직접 연결이 막힌 통신망을 위한 중계)은 설정값이 있을 때만 켜진다.
module.exports = async (req, res) => {
  const iceServers = [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }];
  const id = process.env.TURN_KEY_ID, token = process.env.TURN_KEY_TOKEN;
  if (id && token) {
    try {
      const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${id}/credentials/generate-ice-servers`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ttl: 10800 }),
      });
      if (r.ok) iceServers.push(...[].concat((await r.json()).iceServers || []));
    } catch (e) { /* 중계 없이도 대부분 연결된다 */ }
  }
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({ url: process.env.SIGNAL_URL || '', key: process.env.SIGNAL_KEY || '', iceServers });
};
