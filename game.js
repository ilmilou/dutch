// Rules settings
const GIVE_CARD_AFTER_SNAP = true;   // snapping someone's card: you hand them one of yours

// Bot tuning. forget: chance per turn of losing each memory.
// snap: chance of spotting a match. blunder: chance of a wrong snap. guess: value assumed
// for an unseen card. take: highest discard worth picking up. call: score to call Dutch at.
const LEVELS = {
  Easy:   { forget: .2,  snap: .3,  blunder: .04,  guess: 4,   take: 2, call: 8 },
  Medium: { forget: .07, snap: .65, blunder: .01,  guess: 6,   take: 3, call: 5 },
  Hard:   { forget: 0,    snap: .95, blunder: 0,    guess: 6.5, take: 4, call: 6 },
};
const est = (me, c) => me.known.has(c.id) ? value(c) : me.lvl.guess;

// Pace (ms): raise these to slow the game further.
const BOT_PAUSE = 3500;   // wait before a bot picks up: your time to snap
const BOT_THINK = 1800;   // how long a bot looks at its drawn card

const $ = id => document.getElementById(id);
let paused = false, wantDutch = false;
const sleep = async ms => {
  for (let t = 0; t < ms || paused;) { await new Promise(r => setTimeout(r, 50)); if (!paused) t += 50; }
};
const CARD_SIZE = 1.2;    // make the cards bigger or smaller
function togglePause() { paused = !paused; $('paused').hidden = !paused; }
addEventListener('keydown', e => {
  if ($('rules').open) { e.stopImmediatePropagation(); return; }
  if (e.code === 'KeyP' && !e.repeat) togglePause();
  else if (paused) { e.preventDefault(); e.stopImmediatePropagation(); }
}, true);
$('pause').onclick = () => { $('pause').blur(); togglePause(); };
$('resume').onclick = togglePause;
function drawDutch() { $('dutch').textContent = wantDutch ? 'Dutch at end of turn ✓' : 'Call Dutch'; }
$('dutch').onclick = () => { wantDutch = !wantDutch; $('dutch').blur(); drawDutch(); };
const rand = a => a[Math.floor(Math.random() * a.length)];
const value = c => c.r === 'A' ? 1 : c.r === 'J' ? 11 : c.r === 'Q' ? 12 : c.r === 'K' ? ('HD'.includes(c.s) ? 0 : 13) : +c.r;

let P = [], deck = [], discard = [], drawn = null, turn = 0, caller = null;
let waiting = null;
let resumeAfterRules = false;
$('rules-button').onclick = () => {
  resumeAfterRules = P.length > 0 && !paused;
  if (resumeAfterRules) togglePause();
  $('rules').showModal();
};
$('rules-close').onclick = () => $('rules').close();
$('rules').addEventListener('close', () => {
  if (resumeAfterRules && paused) togglePause();
  resumeAfterRules = false;
});
$('rules').addEventListener('click', e => {
  if (e.target === $('rules')) $('rules').close();
});
const TOP = 64, BOTTOM = 124;   // space kept for the header and your prompt bar
const viewH = () => innerHeight - TOP - BOTTOM;
const lifted = new Set(), shown = new Set();

// ---------- 3D scene ----------
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, 1, 1, 100);
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.shadowMap.enabled = true;
document.body.prepend(renderer.domElement);
// Table: a regular shape with one side per player. SEAT_AT is how far out each row of cards sits.
const SEAT_AT = { 3: 3.1, 4: 4.6, 5: 5, 6: 5.5 };
const sides = () => P.length || 4;
const corners = (n, apothem) => Array.from({ length: n }, (_, k) => {
  const a = Math.PI / n + k * Math.PI * 2 / n, r = apothem / Math.cos(Math.PI / n);
  return new THREE.Vector3(Math.sin(a) * r, 0, Math.cos(a) * r);
});
function resize() {   // back the camera off just far enough to see the whole table
  renderer.setSize(innerWidth, viewH());
  renderer.domElement.style.marginTop = TOP + 'px';
  camera.aspect = innerWidth / viewH(); camera.updateProjectionMatrix();
  const rim = corners(sides(), SEAT_AT[sides()] + 1.85);
  const mid = (Math.min(...rim.map(v => v.z)) + Math.max(...rim.map(v => v.z))) / 2;
  for (let d = 10; d < 90; d += .25) {
    camera.position.set(0, d * .82, mid + d * .57); camera.lookAt(0, 0, mid); camera.updateMatrixWorld();
    if (rim.every(v => { const q = v.clone().project(camera); return Math.abs(q.x) < .99 && Math.abs(q.y) < .99; })) break;
  }
}
addEventListener('resize', resize); resize();
scene.add(new THREE.HemisphereLight(0xffffff, 0x333322, .85));
const sun = new THREE.DirectionalLight(0xffffff, .35);
sun.position.set(-5, 12, 4); sun.castShadow = true; scene.add(sun);
let table = [];
function buildTable() {
  table.forEach(m => scene.remove(m));
  const n = sides(), apothem = SEAT_AT[n] + 1.4;
  table = [[apothem + .45, -.42, 0x6b3f1f], [apothem, -.35, 0x1d7a46]].map(([a, y, color]) => {
    const r = a / Math.cos(Math.PI / n);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, .5, n, 1, false, Math.PI / n), new THREE.MeshLambertMaterial({ color }));
    m.position.y = y; m.receiveShadow = true; scene.add(m); return m;
  });
  resize();
}
buildTable();

const loader = new THREE.TextureLoader(), mats = {};
const mat = n => mats[n] || (mats[n] = new THREE.MeshBasicMaterial({ map: texture(n) }));
function texture(n) {
  const t = loader.load(TEXTURES[n]); t.anisotropy = 8;
  if (n === 'back') { t.center.set(.5, .5); t.rotation = Math.PI; }   // upright from your seat
  return t;
}
const edge = new THREE.MeshLambertMaterial({ color: 0xeeeeee });
const box = new THREE.BoxGeometry(1, 1.45, .02);
function makeCard(r, s, i) {
  const mesh = new THREE.Mesh(box, [edge, edge, edge, edge, mat(r + s), mat('back')]);
  mesh.rotation.order = 'YXZ'; mesh.rotation.x = Math.PI / 2; mesh.castShadow = true; mesh.scale.set(CARD_SIZE, CARD_SIZE, 1);
  const c = { id: i, r, s, mesh }; mesh.userData.card = c; scene.add(mesh); return c;
}

const seatAngle = p => p * Math.PI * 2 / P.length;
// A point at a seat: `side` runs along the player's edge, `out` moves away from the centre.
function spot(p, side, out) {
  const a = seatAngle(p), r = SEAT_AT[sides()] + out;
  return [Math.sin(a) * r + Math.cos(a) * side, Math.cos(a) * r - Math.sin(a) * side, a];
}
function place(c, x, y, z, a, up) {
  c.to = { p: new THREE.Vector3(x, y, z), ry: a, rx: up ? -Math.PI / 2 : Math.PI / 2 };
}
function sync() {
  deck.forEach((c, i) => place(c, -.75, i * .022 + (lifted.has(c.id) ? .8 : 0), 0, 0, shown.has(c.id)));
  discard.forEach((c, i) => place(c, .75, i * .022 + (lifted.has(c.id) ? .8 : 0), 0, 0, true));
  P.forEach((pl, p) => pl.hand.forEach((c, i) => {
    if (!c) return;
    // one row; extra penalty cards squeeze up and overlap so it never gets wider
    const len = Math.max(4, pl.hand.length), gap = Math.min(1.3, 3.9 / (len - 1));
    const [x, z, a] = spot(p, (i - (len - 1) / 2) * gap, 0);
    place(c, x, lifted.has(c.id) ? .8 : .02 + i * .022, z, a, shown.has(c.id));
  }));
  if (drawn) { const [x, z, a] = spot(turn, 0, -1.9); place(drawn, x, 1.2, z, a, !P[turn].bot); }
  $('info').textContent = `Cards in deck: ${deck.length}`;
  $('banner').textContent = caller === null ? '' : `${P[caller].name} called DUTCH! Last turns`;
}
(function frame() {
  requestAnimationFrame(frame);
  for (const c of [...deck, ...discard, drawn, ...P.flatMap(p => p.hand)]) {
    if (!c || !c.to) continue;
    if (paused) continue;
    const at = c.mesh.position, to = c.to.p;
    const travelling = Math.hypot(to.x - at.x, to.z - at.z) > .25;
    at.x += (to.x - at.x) * .08; at.z += (to.z - at.z) * .08;
    at.y += ((travelling ? Math.max(to.y, 1) + .8 : to.y) - at.y) * .2;
    c.mesh.rotation.x += (c.to.rx - c.mesh.rotation.x) * .08;
    c.mesh.rotation.y = c.to.ry;
  }
  P.forEach((pl, p) => {
    const [x, z] = spot(p, 0, p ? 1.15 : -1.35), v = new THREE.Vector3(x, 0, z).project(camera);
    pl.tag.style.left = (v.x + 1) / 2 * innerWidth + 'px';
    pl.tag.style.top = TOP + (1 - v.y) / 2 * viewH() + 'px';
    pl.tag.classList.toggle('on', p === turn);
  });
  renderer.render(scene, camera);
})();

// ---------- input ----------
const say = t => $('msg').textContent = t;
const log = t => $('log').insertAdjacentHTML('afterbegin', `<div>${t}</div>`);
const ray = new THREE.Raycaster();
// Click an empty space in your row: the next card to its right slides into it.
// With no card to the right, the row shifts along and the space moves to the left end.
function shiftGap() {
  const hand = P[0]?.hand, at = new THREE.Vector3();
  if (!hand || !ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), at)) return;
  const len = Math.max(4, hand.length), gap = Math.min(1.3, 3.9 / (len - 1));
  const i = Math.round(at.x / gap + (len - 1) / 2);
  if (Math.abs(at.z - SEAT_AT[sides()]) > CARD_SIZE * .75 || i < 0 || i >= len || hand[i] !== null) return;
  const j = hand.findIndex((c, k) => k > i && c);
  if (j < 0) hand.unshift(hand.pop());
  else [hand[i], hand[j]] = [hand[j], hand[i]];
  sync();
}
renderer.domElement.addEventListener('pointerdown', e => {
  ray.setFromCamera({ x: e.clientX / innerWidth * 2 - 1, y: 1 - (e.clientY - TOP) / viewH() * 2 }, camera);
  const hit = ray.intersectObjects(scene.children).find(h => h.object.userData.card);
  if (!hit) return shiftGap();
  if (!waiting && !armed) return;
  const c = hit.object.userData.card;
  if (armed) { if (owner(c) >= 0) humanSnap(c); return; }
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
let canSnap = false, armed = false, snapBusy = false, snapped = false;
function drawSnap() {
  $('snap').disabled = !canSnap;
  $('snap').textContent = armed ? 'Cancel snap (Esc)' : 'Snap! (space)';
  $('snapmsg').textContent = armed ? 'Click the card to snap' : canSnap ? 'Know a match? Snap it.' : '';
}
function setSnap(on) { canSnap = on; if (!on) armed = false; drawSnap(); }
const toggleSnap = () => { if (canSnap) { armed = !armed; drawSnap(); } };
$('snap').onclick = () => { $('snap').blur(); toggleSnap(); };
addEventListener('keydown', e => {
  if (e.code === 'Space') { e.preventDefault(); toggleSnap(); }
  if (e.code === 'Escape' && armed) toggleSnap();
});
// Runs your snap on top of whatever you were doing, then puts that prompt back.
async function humanSnap(c) {
  const prev = waiting, text = $('msg').textContent;
  waiting = null; snapBusy = true; setSnap(false); $('btns').inert = true;
  await snap(0, c);
  waiting = prev; say(text); $('btns').inert = false; snapBusy = false; snapped = true; setSnap(true);
}
async function memorise() {
  const mine = c => owner(c) === 0, seen = [];
  const show = c => { seen.push(c); shown.add(c.id); lifted.add(c.id); P[0].known.add(c.id); sync(); };
  const hide = () => { seen.forEach(c => { shown.delete(c.id); lifted.delete(c.id); }); $('timer').textContent = ''; sync(); };
  const countdown = async () => {
    let remaining = 3000, last = Date.now();
    while (remaining > 0) {
      const now = Date.now();
      if (!paused) remaining -= now - last;
      last = now;
      const display = Math.max(0, Math.floor(remaining));
      $('timer').textContent = `${Math.floor(display / 1000)}s ${String(display % 1000).padStart(3, '0')}ms`;
      await new Promise(resolve => setTimeout(resolve, 10));
    }
  };
  const first = await pick('Click your first card to memorise', mine);
  show(first);
  let second = null;
  pick('Now click your second card before time runs out', c => mine(c) && c !== first).then(c => { second = c; show(c); say('Memorise them!'); });
  await countdown(); hide();
  if (!second) {   // too slow: the second card still gets its own look
    waiting = null;
    show(await pick('Click your second card', c => mine(c) && c !== first));
    await countdown(); hide();
  }
}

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
  await sleep(P[p].bot ? 1500 : 2500);
  lifted.delete(c.id); shown.delete(c.id); sync();
}
function swapCards(a, b) {
  const pa = owner(a), i = P[pa].hand.indexOf(a), pb = owner(b);
  if (pb >= 0) {
    const j = P[pb].hand.indexOf(b);
    P[pa].hand[i] = b; P[pb].hand[j] = a;
  } else if (b === deck[deck.length - 1]) {
    P[pa].hand[i] = b; deck[deck.length - 1] = a;
  }
  sync();
}
async function power(p, c) {
  const me = P[p];
  if (c.r === 'Q') {
    const options = [...P.flatMap((_, i) => cards(i)), deck[deck.length - 1], discard[discard.length - 1]].filter(Boolean);
    const t = me.bot ? rand(options.filter(k => !me.known.has(k.id))) || rand(options)
      : await pick('Queen: click any card on the table to peek', k => options.includes(k));
    log(`${me.name} peeks with a queen`); await peek(p, t);
  }
  if (c.r === 'J') {
    const hands = P.flatMap((_, i) => cards(i));
    const otherHands = (k, from) => owner(k) >= 0 && owner(k) !== owner(from);
    if (!hands.length || (!deck.length && new Set(hands.map(owner)).size < 2)) return;
    let a, b;
    if (me.bot) {
      const others = hands.filter(k => owner(k) !== p);
      if (me.level !== 'Easy') {
        a = cards(p).sort((x, y) => est(me, y) - est(me, x))[0];
        b = a && others.filter(k => me.known.has(k.id) && value(k) < est(me, a)).sort((x, y) => value(x) - value(y))[0];
        const top = deck[deck.length - 1];
        if (!b && a && top && me.known.has(top.id) && value(top) < est(me, a)) b = top;
      }
      if (!b) {
        const pool = me.level === 'Hard' && new Set(others.map(owner)).size > 1 ? others : hands;
        a = rand(pool);
        const choices = hands.filter(k => otherHands(k, a));
        if (deck.length) choices.push(deck[deck.length - 1]);
        b = rand(choices);
      }
    } else {
      a = await pick('Jack: click any hand card to swap', k => owner(k) >= 0);
      lifted.add(a.id); sync();
      b = await pick('Now click another player’s card or the top of the unseen pile',
        k => otherHands(k, a) || k === deck[deck.length - 1]);
    }
    if (!a || !b) return;
    lifted.add(a.id).add(b.id); sync(); await sleep(1600);
    const ownerName = k => owner(k) >= 0 ? P[owner(k)].name : 'the unseen pile';
    log(`${me.name} swaps cards between ${ownerName(a)} and ${ownerName(b)}`);
    swapCards(a, b); await sleep(1100); lifted.clear(); sync();
  }
}
async function snap(p, c) {
  const me = P[p], o = owner(c), top = discard[discard.length - 1];
  shown.add(c.id); lifted.add(c.id); sync(); await sleep(1400);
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
// Each bot gets one look per discard, resolved just before the next card is picked up,
// so you are never racing them. Several players can snap the same discard.
let pending = false;
async function botSnaps() {
  if (!pending) return;
  pending = false; setSnap(false);
  for (let p = 1; p < P.length; p++) {
    const me = P[p], top = () => discard[discard.length - 1];
    const matches = P.flatMap((_, i) => cards(i))
      .filter(k => me.known.has(k.id) && k.r === top().r && (owner(k) === p || value(k) < 7));
    for (const c of matches) if (owner(c) >= 0 && c.r === top().r && Math.random() < me.lvl.snap) await snap(p, c);
    if (Math.random() < me.lvl.blunder) {
      const c = rand(cards(p).filter(k => !me.known.has(k.id)));
      if (c) await snap(p, c);
    }
  }
}

// Holds the game before a bot picks up. The clock stops while you're snapping.
async function gap() {
  say(''); setSnap(discard.length > 0);
  for (let t = 0; t < BOT_PAUSE || armed || snapBusy;) {
    await sleep(100);
    if (!armed && !snapBusy) t += 100;
  }
}

// ---------- turns ----------
async function takeTurn(p) {
  const me = P[p], top = discard[discard.length - 1];
  $('who').textContent = me.bot ? `${me.name}’s go` : 'YOUR GO';
  $('who').className = me.bot ? '' : 'mine';
  let fromPile, target = null;
  if (me.bot) {
    await gap();
    await botSnaps();
    setSnap(false);
    me.known.forEach(id => { if (Math.random() < me.lvl.forget) me.known.delete(id); });
    const up = discard[discard.length - 1];
    fromPile = !!up && value(up) <= me.lvl.take && cards(p).some(k => est(me, k) > value(up));
  } else {
    wantDutch = false; drawDutch(); $('dutch').hidden = caller !== null;
    setSnap(!!discard.length);
    const c = await pick('Click the deck or the discard pile', k => k === deck[deck.length - 1] || (cards(p).length && k === discard[discard.length - 1]) || (!deck.length && k === discard[discard.length - 1]));
    fromPile = discard.includes(c);
    await botSnaps();
  }
  drawn = fromPile ? discard.pop() : fromDeck(); sync();
  if (!me.bot) setSnap(!fromPile && discard.length > 0);
  log(`${me.name} draws from the ${fromPile ? 'discard pile' : 'deck'}`);
  if (me.bot) {
    await sleep(BOT_THINK);
    const worst = cards(p).sort((a, b) => est(me, b) - est(me, a))[0];
    if (worst && (fromPile || value(drawn) < est(me, worst))) target = worst;
  } else {
    const c = await pick(fromPile ? 'Click one of your cards to swap it' : 'Swap with one of your cards, or click the discard pile to throw it away',
      k => owner(k) === p || (!fromPile && (k === drawn || discard.includes(k))));
    setSnap(false);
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
  pending = true;
  setSnap(true);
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
  buildTable();
  for (let k = 0; k < 4; k++) for (const pl of P) { pl.hand.push(deck.pop()); sync(); await sleep(70); }
  P.slice(1).forEach(pl => { pl.known.add(pl.hand[1].id).add(pl.hand[3].id); });
  await memorise();
  discard.push(deck.pop()); sync();
  let left = Infinity;
  while (left > 0) {
    await takeTurn(turn);
    const me = P[turn], mayCall = caller === null;
    if (!me.bot) {   // nothing left to do: end the turn after half a second
      do await sleep(500); while (armed || snapBusy);
      $('dutch').hidden = true;
    }
    if (!mayCall) left--;
    else if (me.bot ? cards(turn).reduce((t, c) => t + est(me, c), 0) <= me.lvl.call : wantDutch) {
      caller = turn; left = n - 1; log(`<b>${me.name} calls Dutch!</b>`); sync();
    }
    turn = (turn + 1) % n;
  }
  await gap();   // last chance to snap before the reveal
  await botSnaps();
  setSnap(false);
  P.forEach((pl, p) => {
    cards(p).forEach(c => shown.add(c.id));
    pl.score = cards(p).reduce((s, c) => s + value(c), 0); pl.tag.textContent = `${pl.name}: ${pl.score}`;
  });
  sync();
  const best = Math.min(...P.map(p => p.score));
  // Wrong call: the caller takes one more card and adds it to their score. A tie for lowest is safe.
  const who = P[caller];
  if (who.score > best) {
    say(`${who.name === 'You' ? 'You were' : who.name + ' was'} not the lowest: one penalty card`);
    await sleep(2000);
    const extra = fromDeck(); give(caller, extra); shown.add(extra.id);
    who.score += value(extra); who.tag.textContent = `${who.name}: ${who.score}`;
    log(`${who.name} takes a penalty ${extra.r}, final score ${who.score}`); sync();
  }
  await ask(`${P.filter(p => p.score === best).map(p => p.name).join(' and ')} won with ${best}`, ['Play again']);
  location.reload();
}
