// TwinDesk — Copyright (C) 2026 inukaasith. GPL-3.0, see LICENSE.
// droproom.cpp against shared/drop.js: made-up meshes of computers and phones, some on the one, some on the other, each link up
// and down; what every room sends, shows and keeps is the same as from a mesh of shared/drop.js alone. Then what only the host
// did: a program is shown, not opened; a copy for Downloads; who has Drop off.
// node test/droproom.js <program> [meshes] [seed]
'use strict';
const assert = require('node:assert/strict'), cp = require('node:child_process'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), crypto = require('node:crypto');
const [, , exe, count = 20, seed = 1] = process.argv;
let n = +seed;
const rand = (m) => ((n = (Math.imul(n, 1664525) + 1013904223) >>> 0) >>> 8) % m, pick = (l) => l[rand(l.length)];
let now = 1000, given = '';
Date.now = () => now; crypto.randomUUID = () => given;
const { DropRoom } = require('../../../shared/drop.js');
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'td-drop-'));
console.warn = () => {};

class Cpp { // one room in the program
  constructor() { this.p = cp.spawn(exe, [], { stdio: ['pipe', 'pipe', 'inherit'] }); this.buf = ''; this.wait = []; this.p.stdout.setEncoding('utf8'); this.p.stdout.on('data', (d) => { this.buf += d; for (let k; (k = this.buf.indexOf('\n')) >= 0;) { const l = this.buf.slice(0, k); this.buf = this.buf.slice(k + 1); this.wait.shift()[0](JSON.parse(l)); } }); this.p.on('exit', (c) => { this.code = c; for (const w of this.wait) w[1](new Error('it ended: ' + c)); }); }
  say(m) { return new Promise((ok, no) => { if (this.code !== undefined) return no(new Error('it has ended')); this.wait.push([ok, no]); this.p.stdin.write(JSON.stringify({ ...m, at: now }) + '\n'); }); }
  end() { return new Promise((ok) => { this.p.on('exit', ok); this.p.stdin.end(); }); }
}
const IDS = ['A', 'B', 'C', 'P', 'Q'], PHONES = ['P', 'Q'], NAMES = ['cat.PNG', 'CON.txt', '..hid', 'Report\u202efdp.exe', 'a b .tar.gz', 'na\u00efve\u{1F600}.pdf', 'x'.repeat(260) + '.jpg', 'run.sh', 'dot.'];
const sorted = (x) => (Array.isArray(x) ? x.map(sorted) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, sorted(x[k])])) : x);
const plain = (x) => JSON.parse(JSON.stringify(x));

async function mesh(round) { // the same happens to both meshes, step by step
  const js = {}, cc = {}, links = new Set(['A B', 'B C', 'A P', 'C Q']), up = new Set(IDS), queue = [];
  const near = (id) => IDS.filter((x) => x !== id && up.has(x) && up.has(id) && (links.has(id + ' ' + x) || links.has(x + ' ' + id)));
  const members = (id) => [...up].filter((x) => x !== id).map((x) => ({ id: x, name: 'Dev ' + x, os: PHONES.includes(x) ? 'android' : 'linux', online: true }));
  let out = [];
  for (const id of IDS) {
    const s = { drop: { on: true, blocked: {} } }, dir = path.join(base, `j${round}`, id), dir2 = path.join(base, `c${round}`, id);
    fs.mkdirSync(dir, { recursive: true }); fs.mkdirSync(dir2, { recursive: true });
    const keep = round % 3 === 2 ? 6 : 500;
    js[id] = new DropRoom({ selfId: id, name: 'Dev ' + id, os: 'linux', dir, settings: () => s, save() {}, neighbors: () => near(id), send: (to, m) => { out.push({ to, m: plain(m) }); return true; }, isLeaf: (x) => PHONES.includes(x), members: () => members(id), now: () => now, keep,
      onNew: (it) => out.push({ note: it.name || 'Drop', body: (it.text || it.file.name).slice(0, 200) }) });
    cc[id] = new Cpp();
    cc[id].made = { do: 'make', self: id, name: 'Dev ' + id, os: 'linux', dir: dir2, phones: PHONES, settings: { on: true, blocked: {} }, keep };
    await cc[id].say(cc[id].made);
  }
  const answers = { view: (r) => r.view(), read: (r) => (r.read(), { ok: true }), clear: (r) => (r.clear(), { ok: true }), del: (r, a) => ({ ok: r.del(a.id, a.all === true) }), set: (r, a) => { if (typeof a.on === 'boolean') r.setOn(a.on); if (a.block) r.block(a.block.id, a.block.on, a.block.name); return { ok: true }; },
    send: (r, a) => { const x = r.post(a); return x.ok ? { ...x, off: r.offFor(a.to) } : x; }, files: (r, a) => { const x = r.post({ to: a.to, file: { path: a.paths[0] } }); if (x.why === 'off') return x; return x.ok ? { ok: true, sent: 1, big: [], bad: [], off: r.offFor(a.to) } : { ok: false, sent: 0, big: x.why === 'big' ? [path.basename(a.paths[0])] : [], bad: x.why === 'read' ? [path.basename(a.paths[0])] : [] }; } };
  async function step(id, m) {
    now += 10; given = crypto.createHash('md5').update(`${round} ${now}`).digest('hex');
    out = [];
    const r = js[id];
    if (m.do === 'up') r.up(m.who); else if (m.do === 'heard') r.heard(m.m.t, m.m, m.from); else if (m.do === 'act') { const a = answers[m.a.do](r, m.a); out.push({ answer: a }); }
    const want = plain(out), got = await cc[id].say({ ...m, id: given, near: near(id), members: members(id) });
    const short = (x) => JSON.stringify(x, (k, v) => (typeof v === 'string' && v.length > 200 ? v.slice(0, 40) + `… ${v.length} ` + crypto.createHash('md5').update(v).digest('hex') : v), 1); // what differs can be read
    assert.equal(short(sorted(got.out)), short(sorted(want)), `${id} ${short(m).slice(0, 300)}`);
    assert.equal(got.state.unread, r.state().unread); assert.equal(got.state.on, r.state().on);
    for (const x of want) if (x.to && up.has(x.to)) queue.push([x.to, { do: 'heard', m: x.m, from: id }]);
  }
  const settle = async () => { while (queue.length) { const [id, m] = queue.shift(); if (up.has(id)) await step(id, m); } };
  const act = (id, a) => step(id, { do: 'act', a });
  const file = path.join(base, 'src' + round); fs.mkdirSync(file);
  for (let k = 0; k < 40; k++) {
    const id = pick(IDS), w = rand(14), some = () => { const l = js[id].items || []; return l.length ? pick(l).id : 'nothing-there'; };
    if (w < 4) await act(id, { do: 'send', to: pick(['*', '*', ...IDS, '', 'bad id']), text: pick([' hello \n', 'é'.repeat(9000), '', 'https://x.y', '\u{1F600}']) });
    else if (w < 6) { const f = path.join(file, pick(NAMES).slice(0, 200)); fs.writeFileSync(f, crypto.randomBytes(rand(4000))); if (!rand(9)) fs.truncateSync(f, 5 * 1024 * 1024 + 1); await act(id, { do: 'files', to: pick(['*', 'A', 'Q']), paths: [rand(8) ? f : f + 'no'] }); }
    else if (w === 6) await act(id, { do: 'del', id: some(), all: !!rand(2) });
    else if (w === 7) await act(id, { do: 'read' });
    else if (w === 8) await act(id, { do: 'set', block: { id: pick(['A', 'P', 'Q', id, 'no good']), on: !!rand(2), name: 'B' } });
    else if (w === 9) { if (up.has(id)) { up.delete(id); now += rand(2) ? 6000 : 0; } }
    else if (w === 10 || w === 11) { for (const x of IDS) if (!up.has(x)) { up.add(x); for (const y of near(x)) { await step(x, { do: 'up', who: y }); await step(y, { do: 'up', who: x }); } } }
    else if (w === 12) await act(id, rand(4) ? { do: 'set', on: !!rand(3) } : { do: 'clear' });
    else { // what another one made up
      const from = pick(near(id).concat('X')), item = { id: pick(['forged-00000' + rand(99), some(), 'short', 5]), from: pick([...IDS, from, 'X', 'Y', '']), name: 'Your laptop', os: 'mac', at: pick([now, 5, 1e15, '77', 0, -1, null, 12.6]), to: pick(['*', 'A', 'Q', undefined, 'no good']), text: pick(['made up', 'made up', 7, undefined]) };
      if (rand(2)) item.file = { name: pick([...NAMES, 9]), size: pick([3, 3, 3, 4, -1, 1e9]), mime: pick(['image/png', 'a/b', 5]), data: pick(['YWJj', 'YWJj', 'YWJj', 'YW Jj', 'YWJj===', '']) };
      await step(id, { do: 'heard', from, m: pick([{ t: 'drop.msg', item }, { t: 'drop.msg', item }, { t: 'drop.msgs', items: [item, null, 4] }, { ...item, t: 'drop.del' }, { t: 'drop.hi', ids: 5 }, { t: 'drop.msg' }, { t: 'drop.hi', ids: [item.id], gone: [item.id], since: 9 }, { t: 'drop.who' }]) });
    }
    if (rand(3)) await settle();
  }
  await settle();
  for (const id of IDS) if (!js[id].isOn) await act(id, { do: 'set', on: true }); // one that's off reads what it kept only then
  await settle();
  for (const id of IDS) {
    await act(id, { do: 'view' });
    await cc[id].say({ ...cc[id].made, id: 'x' }); // started again: it's all kept
    await act(id, { do: 'view' });
    const r = cc[id];
    for (const x of js[id].items || []) if (js[id].filePath(x.id)) assert.ok(fs.readFileSync(js[id].filePath(x.id)).equals(fs.readFileSync(path.join(r.made.dir, 'drop', 'files', x.id, x.file.path))));
    // … and by shared/drop.js too, as it was before
    r.p.stdin.end(); await new Promise((ok) => r.p.on('exit', ok)); assert.equal(r.code, 0);
    const again = new DropRoom({ selfId: id, name: '', dir: r.made.dir, settings: () => js[id].settings() });
    if (js[id].items) assert.deepEqual((again._load(), again.items.map((x) => x.id)), js[id].items.map((x) => x.id));
  }
}

async function host() {
  const c = new Cpp(), dir = path.join(base, 'host'); fs.mkdirSync(path.join(dir, 'Downloads'), { recursive: true });
  const near = ['X', 'Y'], members = [{ id: 'X', name: 'Dev X', online: true }, { id: 'Y', name: 'Dev Y', online: true }], act = async (a) => (await c.say({ do: 'act', a, id: crypto.randomBytes(16).toString('hex') })).out;
  await c.say({ do: 'make', self: 'H', name: 'H', os: 'win', dir, phones: [], settings: { on: true }, near, members });
  for (const who of near) await c.say({ do: 'up', who });
  const put = (id, name, mime) => c.say({ do: 'heard', from: 'X', m: { t: 'drop.msg', item: { id, from: 'X', at: now, to: '*', file: { name, size: 1, mime, data: 'eA==' } } } });
  await put('host-exe-00001', 'setup.EXE', ''); await put('host-pdf-00001', 'notes.pdf', ''); await put('host-png-00001', 'a.png', 'image/png');
  let r = await act({ do: 'open', id: 'host-exe-00001' }); assert.ok(r[0].reveal && r[1].answer.shown, JSON.stringify(r));
  r = await act({ do: 'open', id: 'host-pdf-00001' }); assert.ok(r[0].open && !r[1].answer.shown);
  for (const want of ['notes.pdf', 'notes (2).pdf']) { r = await act({ do: 'save', id: 'host-pdf-00001' }); assert.equal(path.basename(r[1].answer.path), want); assert.equal(fs.readFileSync(r[1].answer.path, 'utf8'), 'x'); }
  assert.equal((await act({ do: 'thumb', id: 'host-png-00001' }))[0].answer, 'data:image/png;base64,eA=='); assert.equal((await act({ do: 'thumb', id: 'host-pdf-00001' }))[0].answer, '');
  const off = async (to) => (await act({ do: 'send', to, text: 'hi' })).pop().answer.off;
  assert.deepEqual(await off('*'), []); now += 60000; assert.deepEqual(await off('*'), ['Dev Y']); assert.deepEqual(await off('X'), []);
  await c.say({ do: 'heard', from: 'Y', m: { t: 'drop.hi', ids: [], gone: [] } }); assert.deepEqual(await off('Y'), []);
  // More than goes in one piece: the rest follows.
  for (let k = 0; k < 4; k++) { const f = path.join(dir, `big${k}`); fs.writeFileSync(f, Buffer.alloc(3e6, k)); await act({ do: 'files', to: '*', paths: [f] }); }
  let got = []; const take = (o) => { for (const x of o.out) if (x.to === 'Y') { assert.ok(JSON.stringify(x.m).length < 9e6); got = got.concat(x.m.items); } };
  take(await c.say({ do: 'heard', from: 'Y', m: { t: 'drop.hi', ids: [], gone: [] } })); const first = got.length;
  for (let k = 0; k < 9; k++) { now += 300; take(await c.say({ do: '' })); }
  assert.ok(first < got.length); assert.equal(got.filter((x) => x.file && x.file.size === 3e6).length, 4); assert.equal(new Set(got.map((x) => x.id)).size, got.length);
  assert.equal(await c.end(), 0);
}

function* diff(a, b) { a = String(a).split('\n'); b = String(b).split('\n'); for (let k = 0, m = 0; k < Math.max(a.length, b.length) && m < 12; k++) if (a[k] !== b[k]) m++, yield [k, a[k], b[k]]; }

(async () => {
  for (let k = 0; k < +count; k++) await mesh(k);
  await host();
  fs.rmSync(base, { recursive: true, force: true });
  console.log(`droproom: ok, ${count} meshes`);
})().catch((e) => { console.error(`droproom: seed ${seed}: ${e.stack.slice(0, 4000)}\n${e.actual ? require('node:util').inspect([...diff(e.actual, e.expected)]) : ''}`); process.exit(1); });
