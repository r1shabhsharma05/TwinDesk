// TwinDesk — Copyright (C) 2026 inukaasith. GPL-3.0, see LICENSE.
// Drop in TwinDesk without Node.js, a phone made up here: off, nothing; turned on, it says hello; text and a file both ways, a
// notification, who it can send to; kept over a restart. With `several`: two devices, and ReZume's switch, followed both ways.
//   node core/engine/test/app-droproom.js [twindesk-engine] [several]   Linux; needs Xvfb
'use strict';
process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0'; process.removeAllListeners('warning');
const cp = require('child_process'), crypto = require('crypto'), fs = require('fs'), os = require('os'), path = require('path');
const { Win, until, sleep } = require('./app-window.js');
const args = process.argv.slice(2), several = args.includes('several'), ROOT = path.join(__dirname, '../../..');
const exe = args.find((a) => a !== 'several') || path.join(ROOT, 'core/engine/out/twindesk-engine');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'tdroom-')), data = path.join(home, 'data'), port = several ? 48592 : 48590, HERE = several ? ':149' : ':148';
const DEVS = [{ id: 'a'.repeat(32), name: 'My phone', os: 'ios' }, { id: 'b'.repeat(32), name: 'Desk PC', os: 'windows' }].slice(0, several ? 2 : 1), TOKEN = 'cd'.repeat(32);
let bad = 0;
const step = async (what, fn) => { const at = Date.now(); try { await fn(); console.log(`ok   ${what}, ${Date.now() - at} ms`); } catch (e) { bad++; console.log(`FAIL ${what}: ${e.message}`); } };
const is = (ok, what) => { if (!ok) throw new Error(typeof what === 'string' ? what : JSON.stringify(what)); };

(async () => {
  for (const d of ['data', 'tmp']) fs.mkdirSync(path.join(home, d));
  fs.writeFileSync(path.join(data, 'paired.json'), JSON.stringify(DEVS.map((d) => ({ ...d, tokenHash: crypto.createHash('sha256').update(TOKEN).digest('hex'), pairedAt: Date.now(), lastSeen: Date.now() }))));
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ rev: 99, app: { tcpPort: port, udpPort: port + 1 }, updates: { auto: false }, clipboard: { enabled: false } }));
  if (several) fs.writeFileSync(path.join(data, 'multi.json'), '{"on":true}');
  const x = cp.spawn('Xvfb', [HERE, '-screen', '0', '1280x800x24', '-nolisten', 'tcp'], { stdio: 'ignore' });
  await sleep(800);
  const env = { TWINDESK_SHELL_QUIET: '1', DISPLAY: HERE, GDK_BACKEND: 'x11', WAYLAND_DISPLAY: '', XDG_SESSION_TYPE: 'x11', DBUS_SESSION_BUS_ADDRESS: 'unix:path=/nowhere', TMPDIR: path.join(home, 'tmp'), TMP: path.join(home, 'tmp'), TEMP: path.join(home, 'tmp') };
  let w = new Win(exe, path.join(ROOT, 'linux'), data, env);
  const clean = () => { if (w.code === null) w.p.kill('SIGKILL'); x.kill(); fs.rmSync(home, { recursive: true, force: true }); };
  setTimeout(() => { console.log('FAIL it took too long\n' + w.log.slice(-2500)); clean(); process.exit(2); }, 55000).unref();

  const join = async (d) => {
    const o = { heard: [], id: d.id };
    o.ws = await until('a connection', () => new Promise((ok) => { const s = new WebSocket('wss://127.0.0.1:' + port); s.onopen = () => ok(s); s.onerror = () => ok(null); }));
    o.send = (m) => o.ws.send(JSON.stringify(m));
    o.told = (what, fn, ms = 8000) => until(() => `${what}: ${JSON.stringify(o.heard.slice(-6)).slice(0, 900)}`, () => o.heard.find(fn), ms);
    o.ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.t === 'ping') return o.send({ t: 'pong', ts: m.ts }); o.heard.push(m); };
    o.send({ t: 'hello', v: 1, ...d, token: TOKEN, mesh: several && d.os === 'windows' ? 1 : undefined });
    await o.told('welcomed', (m) => m.t === 'welcome');
    return o;
  };
  const drop = (a) => w.call('drop', a), item = (m) => ({ from: DEVS[0].id, name: 'x', os: 'ios', at: Date.now(), to: '*', ...m });
  try {
    await w.up();
    let p = await join(DEVS[0]), pc;
    await step('off: nothing is said or kept', async () => {
      await until('its state', () => w.state.drop); is(w.state.drop.on === false, w.state.drop);
      p.send({ t: 'drop.msg', item: item({ id: 'early-00000001', text: 'early' }) }); await sleep(300);
      const v = await drop({ do: 'view' }); is(!v.on && !v.items.length, v); is((await drop({ do: 'send', text: 'x' })).why === 'off', 'sent while off'); is(!p.heard.some((m) => /^drop\./.test(m.t)), p.heard);
    });
    await step('turned on: hello, and who it can send to', async () => {
      if (several) pc = await join(DEVS[1]);
      await drop({ do: 'set', on: true }); await until('on', () => w.state.drop.on); await p.told('hello', (m) => m.t === 'drop.hi');
      const who = await p.told('who', (m) => m.t === 'drop.who'); is(who.members.length === (several ? 2 : 1) && who.members[0].online && !who.members.some((d) => d.id === p.id), who);
      p.send({ t: 'drop.hi', ids: [], gone: [] });
      is(JSON.parse(fs.readFileSync(path.join(data, 'settings.json'))).drop.on === true, 'not kept');
    });
    await step('text both ways, a notification', async () => {
      const rev = w.state.drop.rev; p.send({ t: 'drop.msg', item: item({ id: 'text-000000001', text: 'From the phone' }) });
      await until('a new one', () => w.state.drop.rev !== rev && w.state.drop.unread === 1);
      const v = await drop({ do: 'view' }), i = v.items[0]; is(i.text === 'From the phone' && i.name === 'My phone' && !i.mine && v.members.some((d) => d.id === p.id && d.online), v);
      await until('a notification', () => w.notes.some((n) => n.title === 'My phone' && n.body === 'From the phone'));
      if (several) is((await pc.told('passed on', (m) => m.t === 'drop.msg')).item.text === 'From the phone', 'another one');
      await drop({ do: 'read' }); await until('read', () => w.state.drop.unread === 0);
      const r = await drop({ do: 'send', to: p.id, text: 'From here' }); is(r.ok && !r.off.length, r);
      is((await p.told('it there', (m) => m.t === 'drop.msg')).item.text === 'From here', p.heard);
    });
    await step('a file each way', async () => {
      const body = crypto.randomBytes(70000), f = path.join(home, 'Plan.pdf'); fs.writeFileSync(f, body);
      w.answers.dialog = [f]; const r = await drop({ do: 'files', to: '*' }); is(r.ok && r.sent === 1, r);
      const m = await p.told('it there', (y) => y.t === 'drop.msg' && y.item.file); is(m.item.file.name === 'Plan.pdf' && Buffer.from(m.item.file.data, 'base64').equals(body), 'another one');
      const big = crypto.randomBytes(5 * 1024 * 1024); p.send({ t: 'drop.msg', item: item({ id: 'file-000000001', file: { name: 'cat.png', size: big.length, mime: 'image/png', data: big.toString('base64') } }) });
      await until('it here', () => fs.existsSync(path.join(data, 'drop/files/file-000000001/cat.png')) && fs.readFileSync(path.join(data, 'drop/files/file-000000001/cat.png')).equals(big), 9000);
      is((await drop({ do: 'thumb', id: 'file-000000001' })).startsWith('data:image/png;base64,'), 'no picture');
      await drop({ do: 'open', id: 'file-000000001' }); await until('opened', () => w.opened.some((o) => /cat\.png$/.test(o)));
    });
    if (several) await step('ReZume’s switch: turned on at the phone, off here, on here', async () => {
      const on = () => w.state.rezume.on, said = (v) => (m) => m.t === 'pair.sync' && m.key === 'rezume' && m.value === v;
      is(!on(), w.state.rezume); p.heard.length = 0; p.send({ t: 'pair.sync', key: 'rezume', value: true });
      await until('on here, with that one', () => on() && w.state.rezume.meshWith.with === p.id); await p.told('its policy', (m) => m.t === 'rz.policy' && m.on);
      is(!p.heard.some(said(false)), 'turned off there again'); p.heard.length = 0;
      await w.call('setReZume', { on: false }); await p.told('off there', said(false)); p.heard.length = 0;
      await w.call('setReZume', { on: true }); await p.told('on there', said(true)); p.heard.length = 0;
      p.send({ t: 'pair.sync', feature: 'rezume', dir: 'in', on: false }); await until('its receive is our send', () => w.state.rezume.send === false && w.state.rezume.receive === true);
      pc.send({ t: 'pair.sync', key: 'rezume', value: false }); await sleep(200); is(on(), 'turned off by one it isn’t with'); p.send({ t: 'pair.sync', key: 'rezume', value: false }); await until('off here', () => !on()); await sleep(200); is(!p.heard.some((m) => m.t === 'pair.sync'), 'said back');
    });
    else await step('ReZume’s switch: both ways', async () => {
      p.heard.length = 0; await w.call('setReZume', { on: true }); await p.told('on there', (m) => m.t === 'pair.sync' && m.key === 'rezume' && m.value === true);
      p.send({ t: 'pair.sync', key: 'rezume', value: false }); await until('off here', () => !w.state.rezume.on);
    });
    await step('deleted for everyone, and kept over a restart', async () => {
      const v = await drop({ do: 'view' }), mine = v.items.find((i) => i.text === 'From here'); is((await drop({ do: 'del', id: mine.id, all: true })).ok, 'not deleted');
      await p.told('deleted there', (m) => m.t === 'drop.del' && m.id === mine.id);
      const ids = (await drop({ do: 'view' })).items.map((i) => i.id); await sleep(500);
      w.p.kill('SIGKILL'); await until('ended', () => w.code !== null || w.p.signalCode); w = new Win(exe, path.join(ROOT, 'linux'), data, env); await w.up();
      const now = (await drop({ do: 'view' })).items.map((i) => i.id); is(ids.length >= 3 && JSON.stringify(ids) === JSON.stringify(now), { ids, now });
      p = await join(DEVS[0]); const hi = await p.told('hello', (m) => m.t === 'drop.hi'); is(hi.gone.includes(mine.id), hi);
    });
  } catch (e) { bad++; console.log('FAIL ' + e.message + '\n' + w.log.slice(-1500)); }
  clean();
  process.exit(bad ? 1 : 0);
})();
