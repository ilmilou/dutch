// Rules settings
const GIVE_CARD_AFTER_SNAP = true;   // snapping someone's card: you hand them one of yours
const SNAP_MS = 3500;                // length of the snap window

// Bot tuning. forget: chance per turn of losing each memory. react: fastest snap (ms).
// snap: chance of spotting a match. blunder: chance of a wrong snap. guess: value assumed
// for an unseen card. take: highest discard worth picking up. call: score to call Dutch at.
const LEVELS = {
  Easy:   { forget: .2,  react: 2500, snap: .3,  blunder: .04,  guess: 4,   take: 2, call: 8 },
  Medium: { forget: .07, react: 1600, snap: .65, blunder: .01,  guess: 6,   take: 3, call: 5 },
  Hard:   { forget: 0,   react: 800,  snap: .95, blunder: 0,    guess: 6.5, take: 4, call: 6 },
};
const est = (me, c) => me.known.has(c.id) ? value(c) : me.lvl.guess;

const $ = id => document.getElementById(id);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const rand = a => a[Math.floor(Math.random() * a.length)];
const value = c => c.r === 'A' ? 1 : c.r === 'J' ? 11 : c.r === 'Q' ? 12 : c.r === 'K' ? ('HD'.includes(c.s) ? 0 : 13) : +c.r;

let P = [], deck = [], discard = [], drawn = null, turn = 0, caller = null;
let waiting = null, snapOpen = false, snapping = false;
const lifted = new Set(), shown = new Set();

// ---------- 3D scene ----------
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, 1, .1, 100);
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.shadowMap.enabled = true;
document.body.prepend(renderer.domElement);
function resize() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  const d = Math.max(1, 1.5 / camera.aspect);
  camera.position.set(0, 15 * d, 11 * d); camera.lookAt(0, 0, .6); camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();
scene.add(new THREE.HemisphereLight(0xffffff, 0x333322, .85));
const sun = new THREE.DirectionalLight(0xffffff, .35);
sun.position.set(-5, 12, 4); sun.castShadow = true; scene.add(sun);
function disc(r, h, y, color) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 72), new THREE.MeshLambertMaterial({ color }));
  m.scale.x = 1.35; m.position.y = y; m.receiveShadow = true; scene.add(m);
}
disc(7.6, .5, -.42, 0x6b3f1f); disc(7, .5, -.35, 0x1d7a46);

const loader = new THREE.TextureLoader(), mats = {};
const mat = n => mats[n] || (mats[n] = new THREE.MeshBasicMaterial({ map: loader.load(TEXTURES[n]) }));
const edge = new THREE.MeshLambertMaterial({ color: 0xeeeeee });
const box = new THREE.BoxGeometry(1, 1.4, .02);
function makeCard(r, s, i) {
  const mesh = new THREE.Mesh(box, [edge, edge, edge, edge, mat(r + s), mat('back')]);
  mesh.rotation.order = 'YXZ'; mesh.rotation.x = Math.PI / 2; mesh.castShadow = true;
  const c = { id: i, r, s, mesh }; mesh.userData.card = c; scene.add(mesh); return c;
}

const seatAngle = p => p * Math.PI * 2 / P.length;
function spot(p, col, row) {   // table position for a seat; row 1 is nearest its owner
  const a = seatAngle(p), x = (col - .5) * 1.15, z = (row - .5) * 1.55;
  return [Math.sin(a) * 6.3 + Math.cos(a) * x + Math.sin(a) * z, Math.cos(a) * 4.5 - Math.sin(a) * x + Math.cos(a) * z, a];
}
function place(c, x, y, z, a, up) {
  c.to = { p: new THREE.Vector3(x, y, z), ry: a, rx: up ? -Math.PI / 2 : Math.PI / 2 };
}
function sync() {
  deck.forEach((c, i) => place(c, -.8, i * .012, 0, 0, false));
  discard.forEach((c, i) => place(c, .8, i * .012, 0, 0, true));
  P.forEach((pl, p) => pl.hand.forEach((c, i) => {
    if (!c) return;
    const [x, z, a] = spot(p, Math.floor(i / 2), i % 2);
    place(c, x, lifted.has(c.id) ? .8 : .02, z, a, shown.has(c.id));
  }));
  if (drawn) { const [x, z, a] = spot(turn, .5, -.9); place(drawn, x, 1.2, z, a, !P[turn].bot); }
  $('info').textContent = `Cards in deck: ${deck.length}` + (caller === null ? '' : `. ${P[caller].name} called Dutch`);
}
(function frame() {
  requestAnimationFrame(frame);
  for (const c of [...deck, ...discard, drawn, ...P.flatMap(p => p.hand)]) {
    if (!c || !c.to) continue;
    c.mesh.position.lerp(c.to.p, .14);
    c.mesh.rotation.x += (c.to.rx - c.mesh.rotation.x) * .14;
    c.mesh.rotation.y = c.to.ry;
  }
  P.forEach((pl, p) => {
    const [x, z] = spot(p, .5, p ? 1.7 : -.9), v = new THREE.Vector3(x, 0, z).project(camera);
    pl.tag.style.left = (v.x + 1) / 2 * innerWidth + 'px';
    pl.tag.style.top = (1 - v.y) / 2 * innerHeight + 'px';
    pl.tag.classList.toggle('on', p === turn);
  });
  renderer.render(scene, camera);
})();

// ---------- input ----------
const say = t => $('msg').textContent = t;
const log = t => $('log').insertAdjacentHTML('afterbegin', `<div>${t}</div>`);
const ray = new THREE.Raycaster();
renderer.domElement.addEventListener('pointerdown', e => {
  if (!waiting) return;
  ray.setFromCamera({ x: e.clientX / innerWidth * 2 - 1, y: 1 - e.clientY / innerHeight * 2 }, camera);
  const hit = ray.intersectObjects(scene.children).find(h => h.object.userData.card);
  if (!hit) return;
  const c = hit.object.userData.card;
  if (waiting.ok(c)) { const r = waiting.resolve; waiting = null; r(c); }
});
const pick = (text, ok) => { say(text); return new Promise(resolve => waiting = { ok, resolve }); };
function ask(text, labels) {
  say(text);
  return new Promise(res => labels.forEach(l => {
    const b = document.createElement('button'); b.textContent = l;
    b.onclick = () => { $('btns').innerHTML = ''; res(l); };
    $('btns').append(b);
  }));
}
function doSnap() { if (snapOpen) { snapping = true; $('snap').disabled = true; } }
$('snap').onclick = doSnap;
addEventListener('keydown', e => { if (e.code === 'Space') { e.preventDefault(); doSnap(); } });

// ---------- card moves ----------
const owner = c => P.findIndex(p => p.hand.includes(c));
const cards = p => P[p].hand.filter(Boolean);
const forget = c => P.forEach(p => p.known.delete(c.id));
function give(p, c) { const i = P[p].hand.indexOf(null); if (i < 0) P[p].hand.push(c); else P[p].hand[i] = c; }
function fromDeck() {
  if (!deck.length) {
    const top = discard.pop();
    deck = discard.sort(() => Math.random() - .5); discard = [top]; deck.forEach(forget);
  }
  return deck.pop();
}
async function peek(p, c) {
  P[p].known.add(c.id); lifted.add(c.id); if (!P[p].bot) shown.add(c.id); sync();
  await sleep(P[p].bot ? 700 : 2500);
  lifted.delete(c.id); shown.delete(c.id); sync();
}
function swapCards(a, b) {
  const pa = owner(a), pb = owner(b), i = P[pa].hand.indexOf(a), j = P[pb].hand.indexOf(b);
  P[pa].hand[i] = b; P[pb].hand[j] = a; sync();
}
async function power(p, c) {
  const me = P[p];
  if (c.r === 'Q' && cards(p).length) {
    const t = me.bot ? cards(p).find(k => !me.known.has(k.id)) || rand(cards(p))
      : await pick('Queen: click one of your cards to peek', k => owner(k) === p);
    log(`${me.name} peeks with a queen`); await peek(p, t);
  }
  if (c.r === 'J') {
    const all = P.flatMap((_, i) => cards(i));
    let a, b;
    if (me.bot) {
      if (all.length < 2 || new Set(all.map(owner)).size < 2) return;
      const others = all.filter(k => owner(k) !== p);
      if (me.level !== 'Easy') {   // trade its worst card for a good one it has seen
        a = cards(p).sort((x, y) => est(me, y) - est(me, x))[0];
        b = a && others.filter(k => me.known.has(k.id) && value(k) < est(me, a)).sort((x, y) => value(x) - value(y))[0];
      }
      if (!b) {   // Easy swaps at random; Hard would rather scramble two opponents
        const pool = me.level === 'Hard' && new Set(others.map(owner)).size > 1 ? others : all;
        a = rand(pool); b = rand(pool.filter(k => owner(k) !== owner(a)));
      }
    } else {
      if (all.length < 2 || new Set(all.map(owner)).size < 2) return;
      a = await pick('Jack: click the first card to swap', k => owner(k) >= 0);
      lifted.add(a.id); sync();
      b = await pick('Now click a card belonging to another player', k => owner(k) >= 0 && owner(k) !== owner(a));
    }
    lifted.add(a.id).add(b.id); sync(); await sleep(700);
    log(`${me.name} swaps cards between ${P[owner(a)].name} and ${P[owner(b)].name}`);
    swapCards(a, b); await sleep(500); lifted.clear(); sync();
  }
}
async function snap(p, c) {
  const me = P[p], o = owner(c), top = discard[discard.length - 1];
  shown.add(c.id); lifted.add(c.id); sync(); await sleep(800);
  shown.delete(c.id); lifted.delete(c.id);
  if (c.r !== top.r) {
    const n = o === p ? 1 : 2;
    for (let i = 0; i < n; i++) give(p, fromDeck());
    log(`${me.name} snaps wrong and picks up ${n}`); sync(); return;
  }
  P[o].hand[P[o].hand.indexOf(c)] = null; discard.push(c); sync();
  log(`${me.name} snaps ${o === p ? 'their own' : P[o].name + '’s'} ${c.r}`);
  if (o !== p && GIVE_CARD_AFTER_SNAP && cards(p).length) {
    const g = me.bot ? cards(p).sort((a, b) => (me.known.has(b.id) ? value(b) : 6) - (me.known.has(a.id) ? value(a) : 6))[0]
      : await pick('Click one of your cards to give them', k => owner(k) === p);
    me.hand[me.hand.indexOf(g)] = null; give(o, g); sync();
  }
  await power(p, c);
}
async function snapWindow() {
  snapOpen = true; snapping = false; $('snap').disabled = false;
  say('Snap now if you know a matching card');
  const at = P.map(pl => pl.bot ? pl.lvl.react + Math.random() * 900 : Infinity);
  for (let t = 100; t <= SNAP_MS; t += 100) {
    await sleep(100);
    if (snapping) {
      const c = await pick('Click the card you want to snap', k => owner(k) >= 0);
      await snap(0, c); t = 0; snapping = false; $('snap').disabled = false; continue;
    }
    for (let p = 1; p < P.length; p++) {
      if (!(t - 100 < at[p] && at[p] <= t)) continue;
      const me = P[p], top = discard[discard.length - 1];
      let c = Math.random() < me.lvl.snap && P.flatMap((_, i) => cards(i))
        .find(k => me.known.has(k.id) && k.r === top.r && (owner(k) === p || value(k) < 7));
      if (!c && Math.random() < me.lvl.blunder) c = rand(cards(p).filter(k => !me.known.has(k.id)));
      if (c) await snap(p, c);
    }
  }
  snapOpen = false; $('snap').disabled = true;
}

// ---------- turns ----------
async function takeTurn(p) {
  const me = P[p], top = discard[discard.length - 1];
  let fromPile, target = null;
  if (me.bot) {
    await sleep(600);
    me.known.forEach(id => { if (Math.random() < me.lvl.forget) me.known.delete(id); });
    fromPile = !!top && value(top) <= me.lvl.take && cards(p).some(k => est(me, k) > value(top));
  } else {
    const c = await pick('Your turn: click the deck or the discard pile', k => k === deck[deck.length - 1] || (cards(p).length && k === discard[discard.length - 1]) || (!deck.length && k === discard[discard.length - 1]));
    fromPile = discard.includes(c);
  }
  drawn = fromPile ? discard.pop() : fromDeck(); sync();
  log(`${me.name} draws from the ${fromPile ? 'discard pile' : 'deck'}`);
  if (me.bot) {
    await sleep(800);
    const worst = cards(p).sort((a, b) => est(me, b) - est(me, a))[0];
    if (worst && (fromPile || value(drawn) < est(me, worst))) target = worst;
  } else {
    const c = await pick(fromPile ? 'Click one of your cards to swap it' : 'Swap with one of your cards, or click the discard pile to throw it away',
      k => owner(k) === p || (!fromPile && (k === drawn || discard.includes(k))));
    if (owner(c) === p) target = c;
  }
  let out = drawn;
  if (target) {
    me.hand[me.hand.indexOf(target)] = drawn; out = target;
    me.known.add(drawn.id);
    if (fromPile) P.forEach(q => q.known.add(drawn.id));   // everyone saw it
    else P.forEach((q, i) => { if (i !== p) q.known.delete(drawn.id); });
  }
  drawn = null; discard.push(out); sync();
  log(`${me.name} discards ${out.r}`);
  await power(p, out);
  await snapWindow();
}
async function play(bots) {
  const n = bots.length + 1;
  let i = 0;
  for (const s of 'SHDC') for (const r of 'A 2 3 4 5 6 7 8 9 10 J Q K'.split(' ')) deck.push(makeCard(r, s, i++));
  deck.sort(() => Math.random() - .5);
  for (let p = 0; p < n; p++) {
    const tag = document.createElement('div'); tag.className = 'tag'; $('labels').append(tag);
    const b = bots[p - 1];
    P.push({ name: b ? b.name : 'You', bot: !!b, level: b?.level, lvl: b && LEVELS[b.level], hand: [], known: new Set(), tag });
    tag.textContent = b ? `${b.name} (${b.level.toLowerCase()})` : 'You';
  }
  for (let k = 0; k < 4; k++) for (const pl of P) { pl.hand.push(deck.pop()); sync(); await sleep(70); }
  P.slice(1).forEach(pl => { pl.known.add(pl.hand[1].id).add(pl.hand[3].id); });
  const first = await pick('Choose your first card to memorise', k => owner(k) === 0);
  await peek(0, first);
  await peek(0, await pick('Choose your second card', k => owner(k) === 0 && k !== first));
  discard.push(deck.pop()); sync();
  let left = Infinity;
  while (left > 0) {
    await takeTurn(turn);
    if (caller !== null) left--;
    else {
      const me = P[turn];
      const call = me.bot ? cards(turn).reduce((s, c) => s + est(me, c), 0) <= me.lvl.call
        : await ask('End your turn?', ['End turn', 'Call Dutch']) === 'Call Dutch';
      if (call) { caller = turn; left = n - 1; log(`<b>${me.name} calls Dutch!</b>`); sync(); }
    }
    turn = (turn + 1) % n;
  }
  P.forEach((pl, p) => {
    cards(p).forEach(c => shown.add(c.id));
    pl.score = cards(p).reduce((s, c) => s + value(c), 0); pl.tag.textContent = `${pl.name}: ${pl.score}`;
  });
  sync();
  const best = Math.min(...P.map(p => p.score));
  await ask(`${P.filter(p => p.score === best).map(p => p.name).join(' and ')} won with ${best}`, ['Play again']);
  location.reload();
}
