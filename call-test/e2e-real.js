// 실제 신호 서버로 네 명이 이어지는지 확인한다. BASE 주소와 playwright 필요.
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const r = [...Array(32)].map(() => Math.floor(Math.random() * 16).toString(16)).join('');
  const t0 = Date.now();
  const ps = await Promise.all(['t', 's', 't', 't'].map(async (w, i) => {
    const p = await (await b.newContext()).newPage();
    p.on('pageerror', e => console.log('ERR', e.message));
    await p.goto(`${process.env.BASE}/#r=${r}&k=interview&d=50&w=${w}`);
    await p.fill('#name', '시험' + i);
    await p.waitForFunction(() => !document.getElementById('join').disabled);
    await p.click('#join'); return p;
  }));
  for (const p of ps) await p.waitForFunction(() => [...__call.peers.values()].filter(x => x.up).length === 3, null, { timeout: 40000 }).then(() => console.log('연결 3/3', Date.now() - t0, 'ms'), async () => console.log('실패', await p.evaluate(() => [...__call.peers.values()].map(x => x.pc.connectionState))));
  await new Promise(r => setTimeout(r, 4000));
  for (const p of ps) console.log(await p.evaluate(() => [...document.querySelectorAll('.tile video')].map(v => v.getVideoPlaybackQuality().totalVideoFrames)));
  await b.close();
})();
