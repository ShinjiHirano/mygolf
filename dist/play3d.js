// 仮想空間をアバターでプレイする。景色と地形は review.js、アバターは course-avatar.js を使い、
// 打球は画面に見えている地形（高さ・地面の種類・樹木）の上で計算する。長さはメートル。
const play = window.playMode, scene = play.scene, { camera } = scene;
const $ = (id) => document.querySelector(id);
const ui = {
  name: $('#courseName'), hole: $('#holeSelect'), distance: $('#distance'), lie: $('#lie'), strokes: $('#strokes'), total: $('#total'),
  message: $('#message'), club: $('#club'), aimValue: $('#aimValue'), marker: $('#marker'), hit: $('#hit'), next: $('#next'),
};
const golfer = createCourseAvatar({ headScale: 1.5 });

// [表示名, 100% の総距離の目安（m）, 打ち出し角, 着地後に転がる割合]
const CLUBS = {
  driver: ['Driver', 183, 13, .11], wood3: ['3 Wood', 162, 15, .1], wood5: ['5 Wood', 149, 17, .09], hybrid: ['Hybrid', 136, 19, .08],
  iron4: ['4 Iron', 128, 20, .08], iron5: ['5 Iron', 119, 22, .07], iron6: ['6 Iron', 111, 24, .07], iron7: ['7 Iron', 102, 27, .06],
  iron8: ['8 Iron', 94, 30, .05], iron9: ['9 Iron', 85, 33, .05], pw: ['PW', 72, 38, .04], gw: ['GW', 60, 41, .03],
  sw: ['SW', 44, 45, .02], lw: ['LW', 32, 50, .02], putter: ['Putter', 20, 0, 0],
};
const LIE_NAMES = { tee: 'ティー', fairway: 'フェアウェイ', approach: '花道', rough: 'ラフ', bunker: 'バンカー', fringe: 'カラー', green: 'グリーン', water: '池', ob: 'OB' };
const DECELERATION = { green: 1.1, fringe: 2.2, approach: 3.5, fairway: 4, tee: 4, rough: 9, ob: 9, bunker: 30, water: 30 };
const BACKSWING_MS = 780, PUTT_BACKSWING_MS = 1900, DOWNSWING_MS = 760, NO_IMPACT_MS = 980, TRUE_SCALE_MS = 250;
const CUP_RADIUS = .12, CUP_SPEED = 1.7; // 画面で遊びやすいように、実物より少し入りやすくする

const swing = { phase: 'ready', position: 0, top: null, puttStrength: null, started: 0, progress: 0 };
const state = { holeIndex: 0, ball: { x: 0, y: 0 }, height: 0, strokes: 0, yaw: 0, aim: 0, motion: null, done: false, from: null, scores: [] };

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const yards = (m) => Math.round(m / .9144);
const lieAt = (p) => scene.surfaceAt(p.x, p.y);
const ground = (p) => scene.terrainHeight(p.x, p.y);
const cup = () => scene.cupPosition();
const forwardOf = (yaw) => ({ x: Math.sin(yaw), y: Math.cos(yaw) });
const rightOf = (yaw) => ({ x: Math.cos(yaw), y: -Math.sin(yaw) });
const putting = () => ui.club.value === 'putter';

// 次に狙う点。届くならカップ、届かなければ経路の先の点。
function target() {
  const pin = cup(), route = scene.nodes(), remaining = dist(state.ball, pin);
  if (remaining <= CLUBS.driver[1] + 20) return pin;
  return route.slice(1).find((node) => dist(node, pin) < remaining - 40 && dist(node, state.ball) > 60) ?? pin;
}

function suggestClub() {
  const lie = lieAt(state.ball), remaining = dist(state.ball, cup());
  if (lie === 'green') return 'putter';
  if (lie === 'bunker') return remaining > 60 ? 'pw' : 'sw';
  const usable = Object.keys(CLUBS).filter((key) => key !== 'putter' && (key !== 'driver' || lie === 'tee'));
  return usable.reverse().find((key) => CLUBS[key][1] >= remaining) ?? usable.at(-1);
}

// 打つ前の準備。クラブと向きを選び直す。
function address() {
  state.motion = null; state.aim = 0; state.height = 0;
  golfer.reset();
  ui.club.value = suggestClub();
  const to = target();
  state.yaw = Math.atan2(to.x - state.ball.x, to.y - state.ball.y);
  resetSwing();
  update();
}

function loadHole(index) {
  state.holeIndex = index; scene.setHole(index);
  const tee = scene.nodes()[0];
  state.ball = { x: tee.x, y: tee.y }; state.strokes = 0; state.done = false; state.holed = false;
  ui.hole.value = String(index);
  ui.next.hidden = true;
  address();
  const hole = scene.hole();
  ui.message.textContent = `HOLE ${hole.number}・Par ${hole.par}。ティーショットです。`;
}

function update() {
  const lie = lieAt(state.ball);
  ui.distance.textContent = `${yards(dist(state.ball, cup()))} yd`;
  ui.lie.textContent = LIE_NAMES[lie] ?? lie;
  ui.strokes.textContent = state.strokes;
  ui.aimValue.textContent = `${state.aim > 0 ? '+' : ''}${state.aim.toFixed(1)}°`;
  const played = state.scores.filter(Boolean);
  ui.total.textContent = played.length ? `${played.reduce((s, v) => s + v.strokes - v.par, 0) >= 0 ? '+' : ''}${played.reduce((s, v) => s + v.strokes - v.par, 0)}（${played.length}H）` : '—';
  ui.hit.disabled = Boolean(state.motion) || state.done;
  scene.requestDraw();
}

/* ---- 視点 ---- */
// ボールの後ろから打ち出し方向を見る。飛んでいる間はボールを追う。
function placeCamera() {
  const onGreen = lieAt(state.ball) === 'green', flying = state.motion && !state.motion.waiting;
  const yaw = state.yaw + state.aim * Math.PI / 180;
  const back = flying ? (state.motion.putt ? 4.5 : 11) : onGreen ? 4.2 : 6;
  const lift = flying ? (state.motion.putt ? 2.4 : 4.5) : onGreen ? 2.3 : 2.5;
  const f = forwardOf(yaw), focus = state.ball;
  camera.mode = 'walk';
  camera.yaw = yaw; camera.fov = 62;
  camera.x = focus.x - f.x * back; camera.y = focus.y - f.y * back;
  camera.z = Math.max(scene.terrainHeight(camera.x, camera.y) + 1.6, ground(focus) + lift + state.height * .7);
  // ボールが画面の下寄りに来る角度で見下ろす。
  camera.pitch = -Math.atan2(camera.z - ground(focus) - state.height, back) + .2;
}

/* ---- 描画（review.js が景色を描いた後に呼ぶ） ---- */
play.overlay = (ctx) => {
  const { canvas } = scene, ready = !state.motion && !state.done;
  if (ready) drawAimLine(ctx);
  // アバター。打つ場所に立ち、ボールを右打ちで構える。
  const origin = golfer.anchor ?? state.ball, yaw = state.motion?.yaw ?? state.yaw + state.aim * Math.PI / 180;
  const f = forwardOf(yaw), r = rightOf(yaw), base = ground(origin), h = golfer.height;
  const world = ([along, up, side]) => ({ x: origin.x + (f.x * along + r.x * side) * h, y: origin.y + (f.y * along + r.y * side) * h, z: base + up * h + .03 });
  const stance = scene.project(world([0, .5, -.3]));
  if (stance) golfer.draw3d(ctx, stance.scale * h, (q) => {
    const point = scene.project(world(q));
    return point ? { x: point.x, y: point.y, depth: -point.depth } : { x: -9999, y: -9999, depth: 0 };
  });
  const ball = scene.project({ ...state.ball, z: ground(state.ball) + state.height + .03 });
  const shadow = scene.project({ ...state.ball, z: ground(state.ball) + .02 });
  if (!ball || !shadow || state.holed) return;
  const radius = Math.max(3.5, ball.scale * .035);
  if (state.height > .2) { ctx.fillStyle = '#05231788'; ctx.beginPath(); ctx.ellipse(shadow.x, shadow.y, radius, radius * .4, 0, 0, Math.PI * 2); ctx.fill(); }
  ctx.fillStyle = '#fffdf5'; ctx.strokeStyle = '#18342a'; ctx.lineWidth = Math.max(1, canvas.width / 900);
  ctx.beginPath(); ctx.arc(ball.x, ball.y - radius, radius, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
};

// 打ち出し方向の点線と、今の強さでの到達地点の目安。
function drawAimLine(ctx) {
  const yaw = state.yaw + state.aim * Math.PI / 180, f = forwardOf(yaw), { canvas } = scene;
  const amount = swing.top ?? swing.puttStrength;
  const reach = putting()
    ? (amount === null ? dist(state.ball, cup()) : puttRange(amount))
    : CLUBS[ui.club.value][1] * (amount ?? 1) * lieFactor(lieAt(state.ball));
  ctx.fillStyle = '#fff08a';
  const step = Math.max(.6, reach / 28);
  for (let d = step; d <= reach; d += step) {
    const p = { x: state.ball.x + f.x * d, y: state.ball.y + f.y * d };
    const q = scene.project({ ...p, z: ground(p) + .2 });
    if (!q) continue;
    ctx.beginPath(); ctx.arc(q.x, q.y, Math.max(2, Math.min(canvas.width / 260, q.scale * .09)), 0, Math.PI * 2); ctx.fill();
  }
  const end = { x: state.ball.x + f.x * reach, y: state.ball.y + f.y * reach };
  const q = scene.project({ ...end, z: ground(end) + .2 });
  if (!q) return;
  ctx.font = `800 ${Math.max(12, canvas.width / 70)}px system-ui`; ctx.textAlign = 'center'; ctx.lineWidth = 4; ctx.strokeStyle = '#0a2c1f';
  const label = `${yards(reach)} yd`;
  ctx.strokeText(label, q.x, q.y - 12); ctx.fillText(label, q.x, q.y - 12);
}

/* ---- 打球 ---- */
const lieFactor = (lie) => (lie === 'rough' ? .85 : lie === 'bunker' ? (ui.club.value === 'sw' ? .9 : .65) : 1);

// パットは 50% で平らな面ならカップまで。100% は残りの 2 倍（最低 20m）。
function puttRange(amount) {
  const remaining = dist(state.ball, cup());
  if (amount <= .5) return remaining * amount * 2;
  const max = Math.max(CLUBS.putter[1], remaining * 2), upper = amount - .5;
  return remaining + remaining * 2 * upper + 4 * (max - remaining * 2) * upper * upper;
}

// 中央からのずれを打球に変える。コース画面の判定と同じ考え方。
function judge(offset, amount, isPutt) {
  const safe = isPutt ? .1 : .16 - amount * .07;
  const miss = Math.max(0, Math.abs(offset) - safe) / (1 - safe);
  const perfect = Math.abs(offset) <= Math.min(.025, safe);
  return {
    power: perfect ? (isPutt ? 1.02 : 1.05) : miss ? Math.max(isPutt ? .72 : .5, 1 - miss * (isPutt ? .28 : .32 + amount * .18)) : 1,
    degrees: offset * (isPutt ? 3 : (1 + amount * .9) * 8.5),
    curve: isPutt ? 0 : offset * (1 + amount * .9) * -4 / 65,
    text: perfect ? '真芯！' : miss ? 'インパクトがずれました' : '芯で捉えました',
  };
}

// 樹冠か幹に当たるか。
const hitsTree = (p, z, trees) => trees.some((tree) => {
  const base = ground(tree), d = dist(p, tree);
  return (d < .5 && z < base + tree.height * .5) || (d < tree.radius * .8 && z > base + tree.height * .45 && z < base + tree.height);
});

function strike(result, amount, isPutt) {
  const [, carryMax, launch, roll] = CLUBS[ui.club.value];
  const yaw = state.yaw + state.aim * Math.PI / 180;
  const angle = yaw + result.degrees * Math.PI / 180;
  const f = forwardOf(angle), r = rightOf(angle);
  const lie = lieAt(state.ball);
  golfer.hit(state.ball, ui.club.value, isPutt);
  state.strokes += 1;
  state.from = { ...state.ball };
  ui.message.textContent = result.text;
  // インパクトまでの振りを見せてから、球を動かす。
  const motion = { waiting: isPutt ? 250 : 120, yaw, putt: isPutt, velocity: { x: 0, y: 0 }, time: 0 };
  if (isPutt) {
    const speed = Math.sqrt(2 * DECELERATION.green * Math.max(.1, puttRange(amount) * result.power));
    motion.phase = 'roll'; motion.velocity = { x: f.x * speed, y: f.y * speed };
  } else {
    const total = carryMax * amount * result.power * lieFactor(lie);
    const carry = total / (1 + roll), curve = carry * result.curve;
    motion.phase = 'fly';
    motion.start = { ...state.ball }; motion.startZ = ground(state.ball);
    motion.land = { x: state.ball.x + f.x * carry + r.x * curve, y: state.ball.y + f.y * carry + r.y * curve };
    motion.control = { x: state.ball.x + f.x * carry * .5, y: state.ball.y + f.y * carry * .5 };
    motion.apex = Math.max(1.2, carry * Math.tan(launch * Math.PI / 180) / 4);
    motion.duration = Math.max(.7, .8 * Math.sqrt(8 * motion.apex / 9.81));
    motion.rollSpeed = Math.sqrt(2 * DECELERATION.fairway * total * roll / (1 + roll));
    motion.trees = scene.generatedTrees();
  }
  state.motion = motion;
  update();
}

function fly(motion, dt) {
  motion.time += dt;
  const u = Math.min(1, motion.time / motion.duration), v = 1 - u;
  const previous = state.ball;
  state.ball = {
    x: v * v * motion.start.x + 2 * v * u * motion.control.x + u * u * motion.land.x,
    y: v * v * motion.start.y + 2 * v * u * motion.control.y + u * u * motion.land.y,
  };
  const z = motion.startZ + (ground(motion.land) - motion.startZ) * u + 4 * motion.apex * u * v;
  state.height = Math.max(0, z - ground(state.ball));
  const tree = u > .03 && hitsTree(state.ball, z, motion.trees);
  if (tree) {
    state.ball = previous; state.height = 0; motion.phase = 'roll'; motion.velocity = { x: 0, y: 0 };
    ui.message.textContent = '木に当たって落ちました。';
  } else if (u >= 1 || (u > .15 && z <= ground(state.ball))) {
    state.height = 0; motion.phase = 'roll';
    const dx = motion.land.x - motion.control.x, dy = motion.land.y - motion.control.y, length = Math.hypot(dx, dy) || 1;
    const soft = { bunker: 0, water: 0, rough: .45, ob: .45, green: .6 }[lieAt(state.ball)] ?? 1;
    motion.velocity = { x: dx / length * motion.rollSpeed * soft, y: dy / length * motion.rollSpeed * soft };
  }
}

function roll(motion, dt) {
  const p = state.ball, surface = lieAt(p);
  if (surface === 'water') return finish();
  const slope = { x: (ground({ x: p.x + .3, y: p.y }) - ground({ x: p.x - .3, y: p.y })) / .6, y: (ground({ x: p.x, y: p.y + .3 }) - ground({ x: p.x, y: p.y - .3 })) / .6 };
  const friction = DECELERATION[surface] ?? 4;
  motion.velocity.x -= slope.x * 7 * dt; motion.velocity.y -= slope.y * 7 * dt;
  const speed = Math.hypot(motion.velocity.x, motion.velocity.y);
  const next = Math.max(0, speed - friction * dt);
  if (speed > 0) { motion.velocity.x *= next / speed; motion.velocity.y *= next / speed; }
  state.ball = { x: p.x + motion.velocity.x * dt, y: p.y + motion.velocity.y * dt };
  motion.time += dt;
  if (dist(state.ball, cup()) < CUP_RADIUS && next < CUP_SPEED) return holeOut();
  if (next < .05 || motion.time > 20) finish();
}

function holeOut() {
  const pin = cup(), hole = scene.hole();
  state.ball = { x: pin.x, y: pin.y }; state.motion = null; state.done = true; state.holed = true;
  state.scores[state.holeIndex] = { strokes: state.strokes, par: hole.par };
  const diff = state.strokes - hole.par;
  const name = state.strokes === 1 ? 'ホールインワン' : ({ '-3': 'アルバトロス', '-2': 'イーグル', '-1': 'バーディー', 0: 'パー', 1: 'ボギー', 2: 'ダブルボギー' })[diff] ?? `+${diff}`;
  ui.message.textContent = `カップイン！ ${state.strokes} 打（${name}）`;
  ui.next.hidden = state.holeIndex >= scene.holeCount - 1;
  update();
}

function finish() {
  const surface = lieAt(state.ball);
  state.motion = null; state.height = 0;
  let note = `停止：${LIE_NAMES[surface]}です。`;
  if (surface === 'water' || surface === 'ob') {
    state.strokes += 1; state.ball = { ...state.from };
    note = `${LIE_NAMES[surface]}です。1打罰で、打った場所から打ち直します。`;
  }
  // 短いパットは入ったことにする（OK）。
  if (dist(state.ball, cup()) < .35 && lieAt(state.ball) === 'green') { state.strokes += 1; return holeOut(); }
  const before = ui.message.textContent;
  address();
  ui.message.textContent = `${before} ${note} ピンまで ${yards(dist(state.ball, cup()))} yd。`;
}

/* ---- 入力 ---- */
function renderMeter() { ui.marker.style.left = `${50 + swing.position * 47}%`; }
function resetSwing() { Object.assign(swing, { phase: 'ready', position: 0, top: null, puttStrength: null, progress: 0 }); renderMeter(); }
const held = () => Math.max(.05, Math.min(1, (performance.now() - swing.started) / (putting() ? PUTT_BACKSWING_MS : BACKSWING_MS)));
const busy = () => Boolean(state.motion) || state.done;

function press() {
  if (busy()) return;
  if (swing.phase === 'ready') {
    swing.phase = putting() ? 'putt-strength' : 'top'; swing.started = performance.now();
    return;
  }
  if (swing.phase !== 'impact' && swing.phase !== 'putt-impact') return;
  const isPutt = swing.phase === 'putt-impact';
  const left = DOWNSWING_MS - (performance.now() - swing.started);
  const offset = Math.max(-1, Math.min(1, left / 1000 * (isPutt ? .525 : 1.05)));
  const amount = isPutt ? swing.puttStrength : swing.top;
  resetSwing();
  strike(judge(offset, amount, isPutt), amount, isPutt);
}

function release() {
  if (swing.phase !== 'top' && swing.phase !== 'putt-strength') return;
  const isPutt = swing.phase === 'putt-strength', amount = held();
  if (isPutt) swing.puttStrength = amount; else swing.top = amount;
  swing.phase = isPutt ? 'putt-impact' : 'impact'; swing.started = performance.now(); swing.progress = 0;
}

function updateSwing(now) {
  if (swing.phase === 'top') { swing.top = held(); swing.position = swing.top * .8; }
  else if (swing.phase === 'putt-strength') { swing.puttStrength = held(); swing.position = -swing.puttStrength; }
  else if (swing.phase === 'impact' || swing.phase === 'putt-impact') {
    const isPutt = swing.phase === 'putt-impact', elapsed = now - swing.started, left = DOWNSWING_MS - elapsed;
    const speed = isPutt ? .525 : 1.05, near = TRUE_SCALE_MS / 1000 * speed;
    const start = Math.max(near + .05, (isPutt ? swing.puttStrength : swing.top * .8));
    swing.progress = elapsed / DOWNSWING_MS;
    swing.position = (isPutt ? -1 : 1) * Math.max(-1, left <= TRUE_SCALE_MS ? left / 1000 * speed : near + (start - near) * (left - TRUE_SCALE_MS) / (DOWNSWING_MS - TRUE_SCALE_MS));
    if (elapsed > NO_IMPACT_MS) { resetSwing(); ui.message.textContent = 'インパクトが入力されませんでした。もう一度、長押しから始めてください。'; scene.requestDraw(); }
  } else return;
  renderMeter();
}

const nudge = (delta) => { if (busy() || swing.phase !== 'ready') return; state.aim = Math.max(-45, Math.min(45, state.aim + delta)); update(); };
const cycleClub = (step) => {
  if (busy() || swing.phase !== 'ready') return;
  const keys = Object.keys(CLUBS);
  ui.club.value = keys[(keys.indexOf(ui.club.value) + step + keys.length) % keys.length];
  update();
};

ui.hit.addEventListener('pointerdown', (event) => { if (event.button !== 0) return; ui.hit.setPointerCapture(event.pointerId); press(); });
ui.hit.addEventListener('pointerup', release);
ui.hit.addEventListener('pointercancel', resetSwing);
ui.hit.addEventListener('contextmenu', (event) => event.preventDefault());
window.addEventListener('keydown', (event) => {
  const action = { ArrowLeft: () => nudge(-1), ArrowRight: () => nudge(1), ArrowUp: () => cycleClub(-1), ArrowDown: () => cycleClub(1), Escape: () => { resetSwing(); update(); }, Space: () => { if (!event.repeat) press(); } }[event.code];
  if (!action) return;
  event.preventDefault();
  action();
});
window.addEventListener('keyup', (event) => { if (event.code === 'Space') { event.preventDefault(); release(); } });
window.addEventListener('blur', () => { if (swing.phase === 'top' || swing.phase === 'putt-strength') resetSwing(); });
window.addEventListener('resize', () => scene.requestDraw());
$('#aimLeft').addEventListener('click', () => nudge(-1));
$('#aimRight').addEventListener('click', () => nudge(1));
ui.club.addEventListener('change', () => { ui.club.blur(); update(); });
ui.hole.addEventListener('change', () => { ui.hole.blur(); state.holed = false; loadHole(Number(ui.hole.value)); });
ui.next.addEventListener('click', () => { ui.next.blur(); state.holed = false; loadHole(state.holeIndex + 1); });
$('#restart').addEventListener('click', (event) => { event.currentTarget.blur(); state.holed = false; state.scores[state.holeIndex] = undefined; loadHole(state.holeIndex); });

let last = performance.now();
function tick(now) {
  const dt = Math.min(.034, (now - last) / 1000); last = now;
  updateSwing(now);
  const motion = state.motion;
  if (motion) {
    if (motion.waiting > 0) motion.waiting = Math.max(0, motion.waiting - dt * 1000);
    else if (motion.phase === 'fly') fly(motion, dt);
    else roll(motion, dt);
    ui.distance.textContent = `${yards(dist(state.ball, cup()))} yd`;
  }
  const moved = golfer.update(now, swing, ui.club.value, busy());
  if (moved || motion || swing.phase !== 'ready') { placeCamera(); scene.requestDraw(); }
  requestAnimationFrame(tick);
}

ui.name.textContent = `${play.review.title} — 仮想空間プレイ`;
Object.entries(CLUBS).forEach(([key, [label]]) => ui.club.append(new Option(label, key)));
for (let index = 0; index < scene.holeCount; index += 1) {
  scene.setHole(index);
  ui.hole.append(new Option(`HOLE ${scene.hole().number}・Par ${scene.hole().par}`, index));
}
// 狙いやクラブの変更がすぐ反映されるように、描く前に必ず視点を合わせる。
const draw = scene.requestDraw;
scene.requestDraw = () => { placeCamera(); draw(); };
loadHole(Math.min(scene.holeCount - 1, Math.max(0, Number(play.review.activeHole) || 0)));
golfer.update(performance.now(), swing, ui.club.value, false);
scene.requestDraw();
requestAnimationFrame(tick);
