// 仮想空間をアバターでプレイする。景色と地形は review.js、アバターは course-avatar.js を使い、
// 打球は画面に見えている地形（高さ・地面の種類・樹木）の上で計算する。長さはメートル。
import { databaseRead, databaseReadAll, databaseWrite } from './course-db.js';
import { countsForHandicap, handicapLabel, handicapOf, levelOfHandicap } from './handicap.js';
import { showScorecard } from './scorecard.js';
import { loadSavedRound, saveRound, removeSavedRound } from './round-save.js';
const play = window.playMode, scene = play.scene, { camera } = scene;
const $ = (id) => document.querySelector(id);
const ui = {
  name: $('#courseName'), hole: $('#holeSelect'), distance: $('#distance'), lie: $('#lie'), strokes: $('#strokes'), total: $('#total'), wind: $('#wind'),
  message: $('#message'), shot: $('#shot'), club: $('#club'), aimValue: $('#aimValue'), hit: $('#hit'), next: $('#next'),
};
const practice = Boolean(play.practice); // パットの練習グリーン
const golfer = createCourseAvatar({ headScale: 1.5 });
const greenInfo = createGreenInfo(scene);
const player = loadAvatar(), skillLevel = loadSkillLevel(player.id);
const golferOwner = currentPlayer(); // 遊んでいる人。player はアバター
const speed = headSpeed(player.hs, skillLevel);

const CLUBS = Object.fromEntries(Object.entries(CLUB_SPECS).map(([key, spec]) => [key, [...spec]]));
// ヘッドスピードに合わせて距離を伸び縮みさせる（パターを除く）。
for (const [key, club] of Object.entries(CLUBS)) if (key !== 'putter') club[1] *= headSpeedFactor(speed);
const LIE_NAMES = { tee: 'ティー', fairway: 'フェアウェイ', approach: '花道', firstcut: 'ファーストカット', rough: 'ラフ', deeprough: '深いラフ', bunker: 'バンカー', fringe: 'カラー', green: 'グリーン', water: '池', ob: 'OB', cartpath: 'カート道' };
const DECELERATION = { green: 1.1, fringe: 2.2, approach: 3.5, fairway: 4, tee: 4, firstcut: 6, rough: 9, deeprough: 18, ob: 9, bunker: 30, water: 30, cartpath: 1.4 };
const PUTT_BACKSWING_MS = 1900, PUTT_MAX = 2; // 1.9 秒で amount 1。そのまま同じ速さで PUTT_MAX まで
const CUP_RADIUS = .12, CUP_SPEED = 1.7; // 画面で遊びやすいように、実物より少し入りやすくする

const swing = { phase: 'ready', top: null, puttStrength: null, started: 0, progress: 0 };
const state = { holeIndex: 0, ball: { x: 0, y: 0 }, height: 0, strokes: 0, yaw: 0, aim: 0, grip: 0, shape: 0, approach: false, running: false, explosion: null, face: 0, sand: null, buried: false, motion: null, done: false, from: null, scores: [], redone: false, winds: [], wind: { x: 0, y: 0 } };

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const yards = (m) => Math.round(m / .9144);
const lieAt = (p) => scene.surfaceAt(p.x, p.y);
const ground = (p) => scene.terrainHeight(p.x, p.y);
const cup = () => scene.cupPosition();
const forwardOf = (yaw) => ({ x: Math.sin(yaw), y: Math.cos(yaw) });
const rightOf = (yaw) => ({ x: Math.cos(yaw), y: -Math.sin(yaw) });
const putting = () => ui.club.value === 'putter';

/* ---- 握り ---- */
// 短く握ると回転の半径が小さくなり、飛距離が落ちる。一方で芯に当てやすくなる（ずれと判定しない幅が広がる）。
// また、ロフトは同じで弾道が低くなるので、風に流されにくい（違いが分かるように、実際より強めに効かせる）。
// [短くする長さ（cm）, 表示名, 飛距離の割合, 風で流される割合, ずれの許容幅の倍率, ばらつきの割合]
const GRIPS = [[0, 'フル', 1, 1, 1, 1], [5, '短く（-5cm）', .95, .87, 1.15, .6], [10, 'さらに短く（-10cm）', .9, .75, 1.3, .5]];
const gripSelects = () => document.querySelectorAll('#grip, #scoutGrip');
const grip = () => (putting() ? GRIPS[0] : GRIPS[state.grip]);
// 選択欄とアバターを、今の握りに合わせる。パターは握りを変えない。
function syncGrip() {
  gripSelects().forEach((select) => { select.value = String(putting() ? 0 : state.grip); select.disabled = putting(); });
  golfer.choke = grip()[0];
  shapeSelects().forEach((select) => {
    const faces = explosive() ? (state.buried ? FACES.slice(0, 1) : FACES) : null, kind = faces ? `face${faces.length}` : 'shape';
    if (select.dataset.kind !== kind) {
      select.dataset.kind = kind;
      select.replaceChildren(...(faces ?? SHAPES).map(([label], index) => new Option(label, index)));
      select.parentElement.firstChild.textContent = faces ? 'フェース ' : '球筋 ';
    }
    select.value = String(putting() || running() ? 0 : faces ? faces.indexOf(face()) : state.shape);
    select.disabled = putting() || running();
  });
  syncApproach();
}
// 握りは振り上げる前と下見中に変えられる。
function setGrip(index) {
  if (busy() || swing.phase !== 'ready') return syncGrip();
  state.grip = index;
  syncGrip();
  if (scout) { scout.plan = predict(); describeScout(); }
  scene.requestDraw();
}

/* ---- 球筋 ---- */
// 選べる球筋は player-skill.js の SHAPES。狙いの線は打ち出す向きで、そこから曲がる。
const shapeSelects = () => document.querySelectorAll('#shape, #scoutShape');
const shape = () => (putting() || explosive() || running() ? SHAPES[0] : SHAPES[state.shape]);
// 球筋は振り上げる前と下見中に変えられる。
function setShape(index) {
  if (busy() || swing.phase !== 'ready') return syncGrip();
  if (explosive()) state.face = index; else state.shape = index;
  syncGrip();
  if (scout) { scout.plan = predict(); describeScout(); }
  scene.requestDraw();
}

/* ---- エクスプロージョン ---- */
// 定数と打球の判定は shot-model.js。ピンまで EXPLOSION_AUTO（m）以内のバンカーでは最初から選び、A で普通の打ち方と切り替える。
const EXPLOSION_AUTO = 40;
const inBunker = () => lieAt(state.ball) === 'bunker';
const buriedInBunker = () => state.buried && inBunker();
// 目玉は SW でしか出ない。
const stuckInSand = () => buriedInBunker() && !putting() && ui.club.value !== 'sw';
function explosive() {
  if (!inBunker() || !EXPLOSION_CLUBS.includes(ui.club.value)) return false;
  if (state.buried) return ui.club.value === 'sw';
  return state.explosion ?? dist(state.ball, cup()) <= EXPLOSION_AUTO;
}
const face = () => FACES[state.buried ? 0 : state.face];
// 打ち出し角、転がる割合、右へ打ち出す角度。
function flightOf() {
  const [, , launch, roll] = CLUBS[ui.club.value];
  const lieRoll = lieEffect(lieAt(state.ball), ui.club.value).roll;
  if (running()) return { launch: launch * RUNNING_LOFT, run: RUNNING_ROLL * lieRoll, push: 0 };
  if (!explosive()) return { launch, run: roll * lieRoll, push: 0 };
  const [, , push, loft, run] = face();
  return { launch: Math.max(launch, 45) + loft, run: state.buried ? BURIED_RUN : run, push };
}
// 100% で打った時の総距離。エクスプロージョンの距離の割合は powerOf に含める。
const fullDistance = () => CLUBS[ui.club.value][1] * grip()[2] * (explosive() ? 1 : lieDistance());

/* ---- ライ ---- */
const WOODS = ['driver', 'wood3', 'wood5', 'hybrid'], LONG_IRONS = ['iron4', 'iron5', 'iron6'];
const BAD_LIE_RATE = .25, BAD_LIE_DISTANCE = .9; // ラフとバンカーで、沈んでいる確率と飛距離の割合
// これより急なラフでは、球は止まらずに転がり落ちる（傾き。0.6 は約31度）
const SLIDE_GRADE = .6;
const DEEP_BURIED_RATE = .6; // 深いラフで沈んでいる確率
// ライがクラブに与える影響。distance は飛距離、spread はばらつき、mishit は芯を外す確率、roll は転がりの倍率。
function lieEffect(lie, club) {
  const effect = { distance: 1, spread: 1, mishit: 1, roll: 1 };
  if (lie === 'firstcut') return { ...effect, roll: 1.2 };
  if (lie === 'rough') {
    const distance = WOODS.includes(club) ? .75 : LONG_IRONS.includes(club) ? .8 : .9;
    return { distance, spread: 1.3, mishit: 1.3, roll: 1.5 }; // スピンが減るので、よく転がる
  }
  if (lie === 'deeprough') {
    // 草が深く、長いクラブほど抜けない。
    const distance = WOODS.includes(club) ? .3 : LONG_IRONS.includes(club) ? .4 : ['pw', 'gw', 'sw', 'lw'].includes(club) ? .65 : .5;
    return { distance, spread: 2, mishit: 2, roll: .5 };
  }
  if (lie === 'bunker') {
    const distance = club === 'sw' ? .9 : ['pw', 'gw', 'lw'].includes(club) ? .8 : WOODS.includes(club) ? .4 : .6;
    const hard = club === 'sw' ? 1.2 : 2;
    return { ...effect, distance, spread: hard, mishit: hard };
  }
  // 地面から直接打つドライバーは、芯を外しやすい。
  if (club === 'driver' && lie !== 'tee') effect.mishit = 1.5;
  return effect;
}
// 今のライでの飛距離の割合。沈んでいる分も含める。
const lieDistance = (club = ui.club.value) => lieEffect(lieAt(state.ball), club).distance * (state.buried ? BAD_LIE_DISTANCE : 1);
// つま先下がり・上がり。登録された傾斜データだけから、足元と球の先の高さの差を測る（データがなければ影響しない）。
// 正は球が足元より高い（つま先上がり）、負は低い（つま先下がり）。右打ちで、足は狙いの線の左側にある。
const TILT_SHOWN = .03, TILT_LIMIT = .15, TILT_CURVE = .8;
function sideTilt() {
  const lie = lieAt(state.ball);
  if (lie === 'tee' || lie === 'green') return 0;
  const r = rightOf(state.yaw + state.aim * Math.PI / 180);
  const at = (d) => scene.slopeHeight(state.ball.x + r.x * d, state.ball.y + r.y * d);
  return Math.max(-TILT_LIMIT, Math.min(TILT_LIMIT, (at(.5) - at(-1)) / 1.5));
}
// 曲がる量（キャリーに対する比、正は右）。つま先下がりは右（スライス）、上がりは左（フック）。
const tiltCurve = () => -sideTilt() * TILT_CURVE;
const lieName = () => {
  const lie = lieAt(state.ball), tilt = sideTilt();
  const sunk = lie === 'bunker' ? `目玉${stuckInSand() ? '・SWでないと出ません' : ''}` : '沈んでいる';
  const notes = [state.buried && sunk, Math.abs(tilt) >= TILT_SHOWN && (tilt > 0 ? 'つま先上がり' : 'つま先下がり')].filter(Boolean);
  return `${LIE_NAMES[lie] ?? lie}${notes.length ? `（${notes.join('・')}）` : ''}`;
};

/* ---- 風 ---- */
// ホールごとに向きと強さ（1.2〜6.0 m/s）を決める。打ち直しても同じ風。x, y は風が吹いていく向き。
function randomWind() {
  const angle = Math.random() * Math.PI * 2, strength = 1.2 + Math.random() * 4.8;
  return { x: Math.sin(angle) * strength, y: Math.cos(angle) * strength };
}
// 風で流される距離（m）。コース画面と同じく、遠くへ打つほど大きい。パットには影響しない。
function windDrift(range) {
  const factor = 1.45 * Math.pow(Math.min(range, 220) / 220, 1.35) * grip()[3];
  return { x: state.wind.x * factor, y: state.wind.y * factor };
}
// 今の狙いから見た風。矢印の上は追い風、下は向かい風。
function windView() {
  const yaw = scout ? scout.view.yaw : state.yaw + state.aim * Math.PI / 180, f = forwardOf(yaw), r = rightOf(yaw);
  const right = state.wind.x * r.x + state.wind.y * r.y, ahead = state.wind.x * f.x + state.wind.y * f.y;
  const angle = Math.atan2(right, ahead), index = (Math.round(angle / (Math.PI / 4)) + 8) % 8;
  return {
    angle, strength: Math.hypot(state.wind.x, state.wind.y),
    arrow: ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'][index],
    name: ['追い風', '左後ろから', '左から', '左前から', '向かい風', '右前から', '右から', '右後ろから'][index],
  };
}

// 画面の右上に、風の向きを大きな矢印で示す。
function drawWind(ctx) {
  const { canvas } = scene, size = canvas.width / 22, x = canvas.width - size * 1.7, y = size * 1.5, wind = windView();
  ctx.save();
  ctx.fillStyle = '#062a20cc'; ctx.beginPath(); ctx.roundRect(x - size * 1.4, y - size * 1.2, size * 2.8, size * 3, size * .25); ctx.fill();
  ctx.translate(x, y); ctx.rotate(wind.angle);
  ctx.fillStyle = '#ffe47b'; ctx.beginPath();
  [[0, -.9], [.5, -.2], [.18, -.2], [.18, .9], [-.18, .9], [-.18, -.2], [-.5, -.2]].forEach(([px, py], i) => (i ? ctx.lineTo(px * size, py * size) : ctx.moveTo(px * size, py * size)));
  ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#f4ffe9'; ctx.textAlign = 'center'; ctx.font = `800 ${size * .42}px system-ui`;
  ctx.fillText(`${wind.strength.toFixed(1)} m/s`, x, y + size * 1.3);
  ctx.fillText(wind.name, x, y + size * 1.7);
}

// 次に狙う点。届くならカップ、届かなければ経路の先の点。
function target() {
  const pin = cup(), route = scene.nodes(), remaining = dist(state.ball, pin);
  if (remaining <= CLUBS.driver[1] + 20) return pin;
  return route.slice(1).find((node) => dist(node, pin) < remaining - 40 && dist(node, state.ball) > 60) ?? pin;
}

function suggestClub() {
  const lie = lieAt(state.ball), remaining = dist(state.ball, cup());
  if (lie === 'green') return 'putter';
  if (lie === 'bunker') return !state.buried && remaining > 60 ? 'pw' : 'sw';
  if (lie === 'deeprough') return 'sw';
  const usable = Object.keys(CLUBS).filter((key) => key !== 'putter' && (key !== 'driver' || lie === 'tee'));
  return usable.reverse().find((key) => CLUBS[key][1] * lieDistance(key) >= remaining) ?? usable.at(-1);
}

// 打つ前の準備。クラブと向きを選び直す。plugged は、球が空中から直接バンカーに落ちた時。
function address({ plugged = false } = {}) {
  state.motion = null; state.aim = 0; state.grip = 0; state.shape = 0; state.approach = false; state.running = false; state.explosion = null; state.face = 0; state.sand = null; state.height = 0;
  golfer.reset();
  // ライの良し悪しは、球が止まった時に決まる。目玉は、直接落ちた時だけで、転がって入った球はならない。
  const lie = lieAt(state.ball), canSink = ['rough', 'deeprough'].includes(lie) || (lie === 'bunker' && plugged);
  state.buried = canSink && Math.random() < (lie === 'deeprough' ? DEEP_BURIED_RATE : BAD_LIE_RATE);
  ui.club.value = practice ? 'putter' : suggestClub();
  const to = target();
  state.yaw = Math.atan2(to.x - state.ball.x, to.y - state.ball.y);
  resetSwing();
  update();
}

function loadHole(index) {
  endScout();
  hideFinish();
  state.holeIndex = index; scene.setHole(index);
  state.wind = state.winds[index] ??= randomWind();
  const tee = scene.nodes()[0];
  ui.shot.textContent = '—';
  state.ball = { x: tee.x, y: tee.y }; state.buried = false; state.strokes = 0; state.done = false; state.holed = false;
  ui.hole.value = String(index);
  ui.next.hidden = true;
  address();
  const hole = scene.hole();
  ui.message.textContent = `HOLE ${hole.number}・Par ${hole.par}。ティーショットです。`;
  if (practice) newBall();
  keepRound();
}

function update() {
  ui.distance.textContent = pinDistance();
  ui.lie.textContent = lieName();
  ui.strokes.textContent = state.strokes;
  const wind = windView();
  ui.wind.textContent = `${wind.arrow} ${wind.strength.toFixed(1)} m/s ${wind.name}`;
  ui.aimValue.textContent = `${state.aim > 0 ? '+' : ''}${state.aim.toFixed(1)}°`;
  syncGrip();
  const played = state.scores.filter(Boolean);
  ui.total.textContent = played.length ? `${played.reduce((s, v) => s + v.strokes - v.par, 0) >= 0 ? '+' : ''}${played.reduce((s, v) => s + v.strokes - v.par, 0)}（${played.length}H）` : '—';
  ui.hit.disabled = Boolean(state.motion) || state.done;
  $('#scout').disabled = ui.hit.disabled;
  if (practice) ui.total.textContent = `${putts.made} / ${putts.balls} 球`;
  scene.requestDraw();
}

/* ---- 下見 ---- */
// 打つ前に、高い所からホールを見渡し、クリックした場所へ移って見回す。打数やライには影響しない。
let scout = null; // { view: 今の視点, mark: 指定した地点, hover: 指している地点, move: 移動中の情報 }
const EYE = 1.65;

function highView() {
  const yaw = state.yaw + state.aim * Math.PI / 180, f = forwardOf(yaw);
  const x = state.ball.x - f.x * 80, y = state.ball.y - f.y * 80;
  return { x, y, z: ground(state.ball) + 60, yaw, pitch: -.37, high: true }; // ボールが画面の下端に入る角度
}
// 視点を from から to へ、少し時間をかけて動かす。
function glide(to) { scout.move = { from: { ...scout.view }, to, started: performance.now() }; }
function stepScout(now) {
  const move = scout?.move;
  if (!move) return false;
  const m = Math.min(1, (now - move.started) / 800), ease = m * m * (3 - 2 * m);
  const turn = Math.atan2(Math.sin(move.to.yaw - move.from.yaw), Math.cos(move.to.yaw - move.from.yaw));
  scout.view = { ...move.to, yaw: move.from.yaw + turn * ease };
  for (const key of ['x', 'y', 'z', 'pitch']) scout.view[key] = move.from[key] + (move.to[key] - move.from[key]) * ease;
  if (m === 1) scout.move = null;
  return true;
}
// 下見のままクラブを替えると、予測も引き直す。
function scoutClub(key) {
  if (!scout) return;
  ui.club.value = key;
  syncGrip();
  scout.plan = predict();
  describeScout();
  scene.requestDraw();
}
// 下見のまま打つ方向を変える。上空の視点は狙いと一緒に回り、地上の視点は動かさない。
function scoutAim(delta) {
  nudge(delta);
  scout.plan = predict();
  if (scout.move?.to.high || (!scout.move && scout.view.high)) { scout.move = null; scout.view = highView(); }
  describeScout();
  scene.requestDraw();
}
function startScout() {
  if (!canAim()) return;
  const start = { x: camera.x, y: camera.y, z: camera.z, yaw: camera.yaw, pitch: camera.pitch, high: false };
  scout = { view: start, mark: null, hover: null, move: null };
  $('#scoutClub').value = ui.club.value;
  scout.plan = predict();
  glide(highView());
  showScout(true);
}
function endScout() {
  if (!scout) return;
  scout = null; showScout(false); update();
}
function showScout(on) {
  $('#scoutBar').hidden = !on; $('#shotControls').hidden = on;
  scene.canvas.style.cursor = on ? 'crosshair' : '';
  describeScout();
}
function describeScout() {
  if (!scout) return;
  const point = scout.hover ?? scout.mark;
  $('#scoutInfo').textContent = point
    ? `ボールから ${yards(dist(state.ball, point))} yd・ピンまで ${yards(dist(point, cup()))} yd（${LIE_NAMES[lieAt(point)] ?? lieAt(point)}・高さ ${(ground(point) - ground(state.ball)).toFixed(1)} m）`
    : '地面をクリックするとそこへ移動します。ドラッグで見回せます。';
  $('#scoutAim').disabled = !scout.mark;
  const { land, stop, hitTree } = scout.plan, [short, gripName] = grip();
  const style = explosive() ? `・エクスプロージョン（${face()[0]}）` : shape()[1] ? `・${shape()[0]}` : '';
  const label = `${ui.club.selectedOptions[0].textContent}${short ? `・${gripName}` : ''}${style}`;
  const where = (p) => `${yards(dist(state.ball, p))} yd（${LIE_NAMES[lieAt(p)] ?? lieAt(p)}）`;
  $('#scoutPlan').textContent = land
    ? `${label}・向き ${ui.aimValue.textContent}・${running() ? '転がしの最大' : approaching() ? 'アプローチの最大' : explosive() ? '肩まで' : 'ハーフトップ（100%）'}・芯で打った場合：${hitTree ? '木に当たります' : `着弾 ${where(land)}`} → 停止 ${where(stop)}・ピンまで ${yards(dist(stop, cup()))} yd`
    : `${label}・向き ${ui.aimValue.textContent}・カップに届く強さの想定：停止 ${where(stop)}・カップまで ${dist(stop, cup()).toFixed(1)} m`;
}
// 予測の弾道を地面に点線で、着弾点と停止位置を輪で示す。
function drawPlan(ctx) {
  const { land, stop, hitTree } = scout.plan, { canvas } = scene;
  const to = land ?? stop, reach = dist(state.ball, to);
  ctx.fillStyle = '#fff08a';
  for (let i = 1; i <= 30; i += 1) {
    const p = { x: state.ball.x + (to.x - state.ball.x) * i / 30, y: state.ball.y + (to.y - state.ball.y) * i / 30 };
    const q = reach > .5 && scene.project({ ...p, z: ground(p) + .3 });
    if (q) { ctx.beginPath(); ctx.arc(q.x, q.y, Math.max(2, canvas.width / 420), 0, Math.PI * 2); ctx.fill(); }
  }
  const ring = (point, color, text, below) => {
    const q = scene.project({ ...point, z: ground(point) + .3 });
    if (!q) return;
    const radius = Math.max(7, canvas.width / 110);
    ctx.strokeStyle = color; ctx.lineWidth = Math.max(3, canvas.width / 360); ctx.beginPath(); ctx.ellipse(q.x, q.y, radius, radius * .6, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.font = `800 ${Math.max(12, canvas.width / 66)}px system-ui`; ctx.textAlign = below ? 'left' : 'right'; ctx.lineWidth = 4; ctx.strokeStyle = '#0a2c1f';
    const x = q.x + (below ? radius : -radius) * 1.3;
    ctx.strokeText(text, x, q.y + 5); ctx.fillStyle = color; ctx.fillText(text, x, q.y + 5);
  };
  if (land) ring(land, '#ff8a70', hitTree ? '木に当たる' : '着弾', false);
  ring(stop, '#8fe8ff', '停止', true);
}
// 画面の点の先にある地面。空を指している時は null。
function groundAt(clientX, clientY) {
  const { canvas } = scene, rect = canvas.getBoundingClientRect();
  const focal = canvas.width / (2 * Math.tan(camera.fov * Math.PI / 360));
  const side = ((clientX - rect.left) * canvas.width / rect.width - canvas.width / 2) / focal;
  const up = (canvas.height / 2 - (clientY - rect.top) * canvas.height / rect.height) / focal;
  const forward = Math.cos(camera.pitch) - up * Math.sin(camera.pitch), dz = up * Math.cos(camera.pitch) + Math.sin(camera.pitch);
  const f = forwardOf(camera.yaw), r = rightOf(camera.yaw);
  const at = (t) => ({ x: camera.x + (r.x * side + f.x * forward) * t, y: camera.y + (r.y * side + f.y * forward) * t, z: camera.z + dz * t });
  const above = (t) => { const p = at(t); return p.z - ground(p); };
  for (let t = 1, step = .5; t < 700; t += step, step = Math.min(4, step * 1.08)) {
    if (above(t + step) > 0) continue;
    let low = t, high = t + step;
    for (let k = 0; k < 12; k += 1) { const mid = (low + high) / 2; if (above(mid) > 0) low = mid; else high = mid; }
    const p = at(high);
    return { x: p.x, y: p.y };
  }
  return null;
}
function goTo(point) {
  scout.mark = point; scout.hover = null;
  glide({ x: point.x, y: point.y, z: ground(point) + EYE, yaw: scout.view.yaw, pitch: -.04, high: false });
  describeScout();
}
function lookAround(dx, dy) {
  scout.move = null;
  scout.view.yaw += dx;
  scout.view.pitch = Math.max(-.9, Math.min(.5, scout.view.pitch + dy));
  scene.requestDraw();
}
// ボール、ピン、指定した地点を、遠くからでも分かる目印で示す。
function drawScoutMarks(ctx) {
  const mark = (point, label, color) => {
    const foot = scene.project({ ...point, z: ground(point) + .1 }), top = scene.project({ ...point, z: ground(point) + 3 });
    if (!foot || !top) return;
    const size = scene.canvas.width / 80, y = Math.min(top.y, foot.y - size * 2);
    ctx.strokeStyle = color; ctx.lineWidth = Math.max(2, size / 5); ctx.beginPath(); ctx.moveTo(foot.x, foot.y); ctx.lineTo(foot.x, y); ctx.stroke();
    ctx.font = `800 ${size * 1.2}px system-ui`; ctx.textAlign = 'center'; ctx.lineWidth = 4; ctx.strokeStyle = '#0a2c1f';
    ctx.strokeText(label, foot.x, y - 5); ctx.fillStyle = color; ctx.fillText(label, foot.x, y - 5);
  };
  mark(state.ball, 'ボール', '#ffffff');
  mark(cup(), 'ピン', '#ffe47b');
  if (scout.mark && dist(scout.mark, camera) > 3) mark(scout.mark, '指定地点', '#8fe8ff');
}

/* ---- 打球の視点 ---- */
// 空中の球は、打った側の引いた視点で弾道全体を見せ、落ちる手前から球に寄る。
const ZOOM_FROM = .72, PULL_BACK_MS = 600, REST_MS = 900; // 寄り始める飛行の割合、引く時間、止まった所を見せる時間
const smooth = (t) => { const u = Math.max(0, Math.min(1, t)); return u * u * (3 - 2 * u); };
const mix = (a, b, w) => a + (b - a) * w;
// 弾道の水平位置と高さ（u は飛行の割合）。
function flightPoint(motion, u) {
  const v = 1 - u, { start, control, land } = motion;
  return {
    x: v * v * start.x + 2 * v * u * control.x + u * u * land.x,
    y: v * v * start.y + 2 * v * u * control.y + u * u * land.y,
    z: motion.startZ + (ground(land) - motion.startZ) * u + 4 * motion.apex * u * v,
  };
}
// 打った人の後ろから、アバター・頂点・落下点がすべて画面に入る所まで下がる。
// 視点を低く保つので、高い球は空へ上がって見える。
// 真後ろからだと弾道が縦の直線に見えるので、少し右へずらして弧に見せる。
const VIEW_ASIDE = .35; // 下がった距離に対する、右へずらす距離
function wideView(motion) {
  const { start } = motion, base = ground(start), f = forwardOf(motion.yaw), r = rightOf(motion.yaw);
  const halfAcross = 31 * Math.PI / 180, halfUp = Math.atan(Math.tan(halfAcross) * scene.canvas.height / scene.canvas.width);
  const points = [{ ...start, z: base }, { ...start, z: base + golfer.height }];
  for (let i = 1; i <= 16; i += 1) {
    const p = flightPoint(motion, i / 16);
    points.push({ ...p, z: Math.max(p.z, ground(p)) });
  }
  let view;
  for (let back = 8; back < 120; back *= 1.15) {
    const x = start.x - f.x * back + r.x * back * VIEW_ASIDE, y = start.y - f.y * back + r.y * back * VIEW_ASIDE, z = Math.max(scene.terrainHeight(x, y) + 1.6, base + 2.5 + back * .18);
    const seen = points.map((p) => {
      const forward = (p.x - x) * f.x + (p.y - y) * f.y, side = (p.x - x) * r.x + (p.y - y) * r.y;
      return { across: Math.atan2(side, forward), up: Math.atan2(p.z - z, forward) };
    });
    const across = seen.map((q) => q.across), up = seen.map((q) => q.up);
    const left = Math.min(...across), right = Math.max(...across), low = Math.min(...up), high = Math.max(...up);
    view = { x, y, z, yaw: motion.yaw + (left + right) / 2, pitch: low + halfUp * .8 };
    if (right - left <= halfAcross * 1.7 && high - low <= halfUp * 1.6) break;
  }
  return view;
}
function flightCamera(motion) {
  const now = performance.now();
  if (!motion.view) motion.view = { from: { x: camera.x, y: camera.y, z: camera.z, yaw: camera.yaw, pitch: camera.pitch }, wide: wideView(motion), since: now, zoom: null };
  const { from, wide } = motion.view;
  if (motion.view.zoom === null && (motion.phase !== 'fly' || motion.time >= motion.duration * ZOOM_FROM)) motion.view.zoom = now;
  // 構えた視点から引いた視点へ。
  const pull = smooth((now - motion.view.since) / PULL_BACK_MS), far = {};
  for (const key of ['x', 'y', 'z', 'yaw', 'pitch']) far[key] = mix(from[key], wide[key], pull);
  // 球に寄った視点。
  const span = Math.max(600, motion.duration * (1 - ZOOM_FROM) * 1000);
  const w = motion.view.zoom === null ? 0 : smooth((now - motion.view.zoom) / span);
  const f = forwardOf(motion.yaw), ball = { ...state.ball, z: ground(state.ball) + state.height };
  const nearX = ball.x - f.x * 8, nearY = ball.y - f.y * 8;
  const near = { x: nearX, y: nearY, z: Math.max(scene.terrainHeight(nearX, nearY) + 1.6, ground(ball) + 3.2 + state.height * .7) };
  const x = mix(far.x, near.x, w), y = mix(far.y, near.y, w);
  // 移る途中は少し浮かせて、地面や木をかすめないようにする。
  const rise = Math.sin(Math.PI * w) * Math.min(6, dist(far, near) * .05);
  const z = Math.max(scene.terrainHeight(x, y) + 1.6, mix(far.z, near.z, w) + rise);
  // 向きは早めに球へ合わせ、移る途中で球が画面から外れないようにする。
  const aim = Math.min(1, w * 1.6), level = Math.max(.1, Math.hypot(ball.x - x, ball.y - y));
  const toBall = Math.atan2(ball.x - x, ball.y - y), turn = Math.atan2(Math.sin(toBall - far.yaw), Math.cos(toBall - far.yaw));
  Object.assign(camera, { x, y, z, yaw: far.yaw + turn * aim, pitch: mix(far.pitch, Math.atan2(ball.z - z, level) + .2, aim), fov: 62, mode: 'walk' });
}

/* ---- 視点 ---- */
// ボールの後ろから打ち出し方向を見る。転がっている間はボールを追う。
function placeCamera() {
  if (scout) {
    const { x, y, z, yaw, pitch, high } = scout.view;
    Object.assign(camera, { x, y, z, yaw, pitch, fov: 62, mode: high || z > scene.terrainHeight(x, y) + 3 ? 'free' : 'walk' });
    return;
  }
  if (state.motion?.startZ !== undefined && !state.motion.waiting) return flightCamera(state.motion);
  // 砂が舞っている間は、打った場所を見せるためにカメラを残す。
  const splashing = state.sand && performance.now() < state.sand.started + SAND_MS;
  const onGreen = !splashing && lieAt(state.ball) === 'green', flying = !splashing && state.motion && !state.motion.waiting;
  const yaw = state.yaw + state.aim * Math.PI / 180;
  // カップインした後は、近くから打った場合、アバターの全身とカップが入る位置に下がる。
  const celebrating = state.holed && golfer.anchor && dist(golfer.anchor, state.ball) < 25;
  const back = flying ? (state.motion.putt ? 4.5 : 11) : celebrating ? 6 : onGreen ? 4.2 : 6;
  const lift = flying ? (state.motion.putt ? 2.4 : 4.5) : celebrating ? 2.5 : onGreen ? 2.3 : 2.5;
  const f = forwardOf(yaw), focus = splashing ? state.sand.origin : celebrating ? golfer.anchor : state.ball;
  camera.mode = 'walk';
  camera.yaw = yaw; camera.fov = 62;
  camera.x = focus.x - f.x * back; camera.y = focus.y - f.y * back;
  const height = splashing ? 0 : state.height;
  camera.z = Math.max(scene.terrainHeight(camera.x, camera.y) + 1.6, ground(focus) + lift + height * .7);
  // ボールが画面の下寄りに来る角度で見下ろす。
  camera.pitch = -Math.atan2(camera.z - ground(focus) - height, back) + .2;
}

/* ---- グリーン情報 ---- */
let showGreen = true;
// 起伏の濃淡は、下見中と、カップに近づいた時に出す。
const greenVisible = () => showGreen && (Boolean(scout) || dist(state.ball, cup()) < 60);
// パット読みは、グリーンかカラーで構えている時だけ。
const reading = () => !scout && !state.motion && !state.done && ['green', 'fringe'].includes(lieAt(state.ball));
play.ground = (ctx) => {
  if (!greenVisible()) return;
  greenInfo.drawSurface(ctx);
  if (reading()) greenInfo.drawLine(ctx, state.ball, cup());
};
function drawGreenPanels(ctx) {
  if (!showGreen || state.motion || state.done) return;
  const pin = cup(), read = reading();
  // 下見中と、アプローチで近づいた時は平面図だけを出す。
  if (!read && !scout && dist(state.ball, pin) >= 60) return;
  const dx = pin.x - state.ball.x, dy = pin.y - state.ball.y, length = Math.hypot(dx, dy) || 1;
  greenInfo.drawPanels(ctx, { ball: read ? state.ball : null, cup: pin, up: { x: dx / length, y: dy / length } });
}
function toggleGreen() {
  showGreen = !showGreen;
  document.querySelectorAll('#greenInfo, #scoutGreen').forEach((button) => button.setAttribute('aria-pressed', String(showGreen)));
  scene.requestDraw();
}

/* ---- アバターの見せ方 ---- */
// ラインや狙いの目安が隠れないようにする。「自動」は、グリーンとカラーで構えている間だけ半透明。
const AVATAR_VIEWS = [['auto', '自動'], ['faded', '半透明'], ['hidden', '非表示']];
const AVATAR_VIEW_KEY = 'fairway.avatarView';
let avatarView = 0;
try { avatarView = Math.max(0, AVATAR_VIEWS.findIndex(([id]) => id === localStorage.getItem(AVATAR_VIEW_KEY))); } catch { /* 保存できない環境では自動 */ }
const layer = document.createElement('canvas');
function labelAvatarView() { $('#avatarView').textContent = `アバター：${AVATAR_VIEWS[avatarView][1]}`; }
function cycleAvatarView() {
  avatarView = (avatarView + 1) % AVATAR_VIEWS.length;
  try { localStorage.setItem(AVATAR_VIEW_KEY, AVATAR_VIEWS[avatarView][0]); } catch { /* 表示の切り替えは続ける */ }
  labelAvatarView(); scene.requestDraw();
}
// 体の部品が透けて重ならないように、別の画面に描いてからまとめて薄くする。
function drawGolferView(ctx, unitSize, place) {
  const [view] = AVATAR_VIEWS[avatarView];
  if (view === 'hidden') return;
  const onGreen = !state.holed && ['green', 'fringe'].includes(lieAt(golfer.anchor ?? state.ball));
  if (view === 'auto' && !onGreen) { golfer.draw3d(ctx, unitSize, place); return; }
  const { width, height } = scene.canvas;
  if (layer.width !== width || layer.height !== height) Object.assign(layer, { width, height });
  const off = layer.getContext('2d');
  off.clearRect(0, 0, width, height);
  golfer.draw3d(off, unitSize, place);
  ctx.save(); ctx.globalAlpha = .35; ctx.drawImage(layer, 0, 0); ctx.restore();
}

/* ---- 描画（review.js が景色を描いた後に呼ぶ） ---- */
play.still = () => swing.phase !== 'ready' && !state.motion && !scout;
play.overlay = (ctx) => {
  const { canvas } = scene, ready = !state.motion && !state.done;
  if (scout) { drawPlan(ctx); drawScoutMarks(ctx); if (!practice) drawWind(ctx); drawGreenPanels(ctx); return; }
  if (ready) drawAimLine(ctx);
  if (!practice) drawWind(ctx);
  drawAvatarAndBall(ctx);
  drawSand(ctx);
  drawGreenPanels(ctx);
};

function drawAvatarAndBall(ctx) {
  const { canvas } = scene;
  drawTrail(ctx);
  // アバター。打つ場所に立ち、ボールを右打ちで構える。
  const origin = golfer.anchor ?? state.ball, yaw = state.motion?.yaw ?? state.yaw + state.aim * Math.PI / 180;
  const f = forwardOf(yaw), r = rightOf(yaw), base = ground(origin), h = golfer.height;
  const world = ([along, up, side]) => ({ x: origin.x + (f.x * along + r.x * side) * h, y: origin.y + (f.y * along + r.y * side) * h, z: base + up * h + .03 });
  const stance = scene.project(world([0, .5, -.3]));
  if (stance) drawGolferView(ctx, stance.scale * h, (q) => {
    const point = scene.project(world(q));
    return point ? { x: point.x, y: point.y, depth: -point.depth } : { x: -9999, y: -9999, depth: 0 };
  });
  const ball = scene.project({ ...state.ball, z: ground(state.ball) + state.height + .03 });
  const shadow = scene.project({ ...state.ball, z: ground(state.ball) + .02 });
  if (!ball || !shadow || state.holed) return;
  // 引いた視点でも見失わない大きさにする。
  const radius = Math.max(3.5, ball.scale * .035, state.motion?.trail ? canvas.width / 260 : 0);
  if (state.height > .2) { ctx.fillStyle = '#05231788'; ctx.beginPath(); ctx.ellipse(shadow.x, shadow.y, radius, radius * .4, 0, 0, Math.PI * 2); ctx.fill(); }
  ctx.fillStyle = '#fffdf5'; ctx.strokeStyle = '#18342a'; ctx.lineWidth = Math.max(1, canvas.width / 900);
  // 沈んでいる間は、穴の手前の縁より下を隠す。
  const sink = state.motion?.sink ?? 0, pin = cup(), hole = sink && scene.project({ ...pin, z: ground(pin) + .03 });
  let down = 0;
  ctx.save();
  if (hole) {
    const rx = scene.cupScreenRadius(hole.scale), ry = rx * .52;
    ctx.beginPath(); ctx.moveTo(hole.x - rx, 0); ctx.lineTo(hole.x + rx, 0); ctx.lineTo(hole.x + rx, hole.y); ctx.ellipse(hole.x, hole.y, rx, ry, 0, 0, Math.PI); ctx.closePath(); ctx.clip();
    down = sink * (hole.y + ry - ball.y + radius * 2);
  }
  ctx.beginPath(); ctx.arc(ball.x, ball.y - radius + down, radius, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.restore();
}

// 打った球が通った跡。
function drawTrail(ctx) {
  const trail = state.motion?.trail;
  if (!trail) return;
  ctx.save(); ctx.strokeStyle = '#fff6c8b0'; ctx.lineWidth = Math.max(1.5, scene.canvas.width / 600); ctx.lineJoin = 'round';
  ctx.beginPath();
  let drawing = false;
  for (const point of trail) {
    const q = scene.project(point);
    if (!q) { drawing = false; continue; }
    if (drawing) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y);
    drawing = true;
  }
  ctx.stroke(); ctx.restore();
}
// 打ち出し方向の点線と、今の強さでの到達地点の目安。
function drawAimLine(ctx) {
  const yaw = state.yaw + state.aim * Math.PI / 180, f = forwardOf(yaw), { canvas } = scene;
  const amount = swing.top ?? swing.puttStrength;
  const reach = putting()
    // 構えではカップまで、振り上げ中は今の強さが平らな面で届く距離を、狙いの線の上に示す。
    ? (amount === null ? dist(state.ball, cup()) : puttRange(amount))
    : stuckInSand() ? 0 : fullDistance() * (amount === null ? standardPower() : powerOf(amount));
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
  const label = putting() ? `${amount === null ? '' : '平らなら '}${reach.toFixed(1)} m` : `${yards(reach)} yd${running() ? '（転がし）' : approaching() ? `（アプローチ${amount === null ? '・肩まで' : `・手元 ${handsName(amount)}`}）` : ''}`;
  const text = !explosive() ? label : amount !== null && amount < EXPLOSION_MIN_SIZE ? '腰まで振り上げないと出ません' : `${yards(reach)} yd（${face()[0]}）`;
  ctx.strokeText(text, q.x, q.y - 12); ctx.fillText(text, q.x, q.y - 12);
  if (putting() || stuckInSand()) return;
  // 風に流された後の着弾点の目安。
  const { run, push } = flightOf(), carry = reach / (1 + run), drift = windDrift(running() ? carry : reach);
  const out = yaw + push * Math.PI / 180, ahead = forwardOf(out), r = rightOf(out), bend = carry * tiltCurve();
  const offset = { x: ahead.x * carry + r.x * bend + drift.x, y: ahead.y * carry + r.y * bend + drift.y };
  const moved = landingOn(offset, descentOf(flightOf().launch)).point;
  const w = scene.project({ ...moved, z: ground(moved) + .2 });
  if (!w) return;
  ctx.strokeStyle = '#ff8a70'; ctx.lineWidth = Math.max(3, canvas.width / 400);
  ctx.beginPath(); ctx.arc(w.x, w.y, Math.max(6, canvas.width / 130), 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#ffd2c4'; ctx.strokeStyle = '#0a2c1f'; ctx.lineWidth = 4;
  ctx.strokeText('着弾（風・傾斜・高低差込み）', w.x, w.y + canvas.width / 55); ctx.fillText('着弾（風・傾斜・高低差込み）', w.x, w.y + canvas.width / 55);
}

/* ---- 高低差 ---- */
// offset は平地でのキャリーの分の移動。球は落下角の直線に沿って下りてくるとみなし、地面と交わる所を着弾点にする。
// 打ち上げは手前に、打ち下ろしは奥に落ちる。手前の丘や木に当たる場合は、飛行の計算（flightStep）で扱う。
const CARRY_MIN = .4, CARRY_MAX = 1.6; // 平地のキャリーに対する、着弾点を探す範囲
function landingOn(offset, descent) {
  const at = (k) => ({ x: state.ball.x + offset.x * k, y: state.ball.y + offset.y * k });
  const fall = Math.hypot(offset.x, offset.y) * Math.tan(descent * Math.PI / 180), base = ground(state.ball);
  const above = (k) => (1 - k) * fall - (ground(at(k)) - base);
  let low = CARRY_MIN, high = CARRY_MIN;
  while (high < CARRY_MAX && above(high) > 0) { low = high; high += .02; }
  for (let i = 0; i < 12; i += 1) { const middle = (low + high) / 2; if (above(middle) > 0) low = middle; else high = middle; }
  return { scale: high, point: at(high) };
}
// 転がしは低い球なので、打ち出した角度のまま下りる。
const descentOf = (launch) => (running() ? launch : Math.max(CLUBS[ui.club.value][4], launch));

/* ---- 打球 ---- */

// パットの強さは、平らなグリーンで転がる距離。上り下りの分は、打つ人が読んで加減する。
// 振り上げた時間に比例して伸び、amount .5 でカップまでの距離、1 で 2 倍、上限の PUTT_MAX で 4 倍。
const puttRange = (amount) => dist(state.ball, cup()) * amount * 2;

// 中央からのずれを打球に変え、熟練度のばらつきを加える（shot-model.js）。下見の予測にはばらつきを加えない。
const judge = (offset, reach, over, isPutt) => judgeShot({ offset, reach, over, isPutt, half: isPutt ? 0 : runway(HALF_TOP), club: ui.club.value, widthRate: grip()[4] });
const scatter = (result, over, isPutt) => scatterShot(result, {
  level: skillLevel, club: ui.club.value, over, isPutt, steady: grip()[5], lie: lieEffect(lieAt(state.ball), ui.club.value), aimed: shape(),
});

// 樹冠か幹に当たるか。
const hitsTree = (p, z, trees) => trees.some((tree) => {
  const base = ground(tree), d = dist(p, tree);
  return (d < .5 && z < base + tree.height * .5) || (d < tree.radius * .8 && z > base + (tree.crownFrom ?? tree.height * .45) && z < base + tree.height);
});

// 打つ瞬間の条件から、飛び方と転がり方の元になる値を作る。実打と予測の両方で使う。
function launchBall(amount, result, isPutt) {
  const [, carryMax] = CLUBS[ui.club.value];
  // ホームランは砂を取れていないので、フェースの開きに関係なく、低く強く飛び出す。
  const flight = result.homer ? { launch: 15, run: .25, push: 0, descent: 30 } : flightOf();
  const yaw = state.yaw + state.aim * Math.PI / 180;
  const angle = yaw + (result.degrees + flight.push) * Math.PI / 180;
  const f = forwardOf(angle), r = rightOf(angle);
  const motion = { waiting: isPutt ? 250 : 120, yaw, putt: isPutt, velocity: { x: 0, y: 0 }, time: 0, start: { ...state.ball } };
  if (isPutt) {
    const speed = Math.sqrt(2 * DECELERATION.green * Math.max(.1, puttRange(amount) * result.power));
    motion.phase = 'roll'; motion.velocity = { x: f.x * speed, y: f.y * speed };
  } else if (stuckInSand() || result.stuck) {
    motion.phase = 'roll'; // 砂に負けて、その場に残る
  } else {
    const total = result.homer ? carryMax * grip()[2] * .9 : fullDistance() * amount * result.power;
    const { run, launch } = flight;
    const carry = total / (1 + run), curve = carry * (result.curve + shape()[1] * (result.bend ?? 1) + tiltCurve());
    // 風の影響は飛行の後半ほど大きく出る（制御点には含めず、落下点だけをずらす）。
    // 転がしは空中にいる分（キャリー）だけ風を受ける。
    const drift = windDrift(running() ? carry : total);
    motion.phase = 'fly';
    motion.startZ = ground(state.ball);
    const offset = { x: f.x * carry + r.x * curve + drift.x, y: f.y * carry + r.y * curve + drift.y };
    const { scale, point } = landingOn(offset, flight.descent ?? descentOf(launch));
    motion.land = point;
    motion.control = { x: state.ball.x + f.x * carry * scale * .5, y: state.ball.y + f.y * carry * scale * .5 };
    motion.apex = Math.max(running() ? .1 : 1.2, carry * Math.tan(launch * Math.PI / 180) / 4);
    motion.duration = Math.max(running() ? .3 : .7, .8 * Math.sqrt(8 * motion.apex / 9.81));
    motion.rollSpeed = Math.sqrt(2 * DECELERATION.fairway * total * run / (1 + run));
    motion.trees = scene.generatedTrees();
    motion.trail = [{ ...state.ball, z: motion.startZ }];
  }
  return motion;
}

function strike(result, amount, isPutt) {
  golfer.hit(state.ball, ui.club.value, isPutt);
  if (practice && !state.strokes) putts.balls += 1;
  state.strokes += 1;
  state.from = { ...state.ball };
  state.fromBuried = state.buried;
  ui.message.textContent = stuckInSand() ? '目玉は SW でないと出ません。' : result.text;
  if (explosive() && !result.homer) splash();
  // インパクトまでの振りを見せてから、球を動かす。
  state.motion = launchBall(amount, result, isPutt);
  update();
}

// インパクトで舞い上がる砂。
const SAND_MS = 800;
function splash() {
  state.sand = {
    started: performance.now() + 120, origin: { ...state.ball }, yaw: state.yaw + state.aim * Math.PI / 180,
    bits: Array.from({ length: 70 }, () => ({ along: .3 + Math.random() * 2.2, side: (Math.random() - .5) * .9, up: .8 + Math.random() * 2.2, size: .015 + Math.random() * .025 })),
  };
}
function drawSand(ctx) {
  const sand = state.sand;
  if (!sand) return;
  const u = (performance.now() - sand.started) / SAND_MS;
  if (u >= 1) { state.sand = null; return; }
  if (u < 0) return;
  const f = forwardOf(sand.yaw), r = rightOf(sand.yaw), base = ground(sand.origin);
  ctx.fillStyle = `rgba(232, 210, 160, ${1 - u * u})`;
  for (const bit of sand.bits) {
    const q = scene.project({ x: sand.origin.x + (f.x * bit.along + r.x * bit.side) * u, y: sand.origin.y + (f.y * bit.along + r.y * bit.side) * u, z: base + bit.up * 2 * u * (1 - u) + .03 });
    if (!q) continue;
    ctx.beginPath(); ctx.arc(q.x, q.y, Math.max(1.5, q.scale * bit.size), 0, Math.PI * 2); ctx.fill();
  }
}

// 飛行を dt 秒進める。着地したら転がりに移る。
function flightStep(motion, ball, dt) {
  motion.time += dt;
  const u = Math.min(1, motion.time / motion.duration), v = 1 - u;
  let next = {
    x: v * v * motion.start.x + 2 * v * u * motion.control.x + u * u * motion.land.x,
    y: v * v * motion.start.y + 2 * v * u * motion.control.y + u * u * motion.land.y,
  };
  const z = motion.startZ + (ground(motion.land) - motion.startZ) * u + 4 * motion.apex * u * v;
  let height = Math.max(0, z - ground(next));
  if (u > .03 && hitsTree(next, z, motion.trees)) {
    next = ball; height = 0; motion.phase = 'roll'; motion.velocity = { x: 0, y: 0 }; motion.hitTree = true;
  } else if (u >= 1 || (u > .15 && z <= ground(next))) {
    height = 0; motion.phase = 'roll';
    const dx = motion.land.x - motion.control.x, dy = motion.land.y - motion.control.y, length = Math.hypot(dx, dy) || 1;
    const soft = { bunker: 0, water: 0, firstcut: .9, rough: .45, ob: .45, green: .6, deeprough: .15 }[lieAt(next)] ?? 1;
    motion.velocity = { x: dx / length * motion.rollSpeed * soft, y: dy / length * motion.rollSpeed * soft };
  }
  if (motion.phase === 'roll') motion.plugged = lieAt(next) === 'bunker'; // 空中から直接、砂に落ちた
  return { ball: next, height };
}

// 転がりを dt 秒進める。done は 'stop'（止まった・池）か 'cup'。
function rollStep(motion, p, dt) {
  const surface = lieAt(p);
  if (surface === 'water' || (surface === 'ob' && scene.isCliff(p.x, p.y))) return { ball: p, done: 'stop' };
  const slope = { x: (ground({ x: p.x + .3, y: p.y }) - ground({ x: p.x - .3, y: p.y })) / .6, y: (ground({ x: p.x, y: p.y + .3 }) - ground({ x: p.x, y: p.y - .3 })) / .6 };
  const grade = Math.hypot(slope.x, slope.y), sliding = surface === 'rough' && grade >= SLIDE_GRADE;
  const friction = sliding ? 7 * grade * .5 : DECELERATION[surface] ?? 4;
  motion.velocity.x -= slope.x * 7 * dt; motion.velocity.y -= slope.y * 7 * dt;
  const speed = Math.hypot(motion.velocity.x, motion.velocity.y);
  const next = Math.max(0, speed - friction * dt);
  if (speed > 0) { motion.velocity.x *= next / speed; motion.velocity.y *= next / speed; }
  const ball = { x: p.x + motion.velocity.x * dt, y: p.y + motion.velocity.y * dt };
  motion.time += dt;
  if (!motion.noCup && dist(ball, cup()) < CUP_RADIUS && next < CUP_SPEED) return { ball, done: 'cup' };
  return { ball, done: (next < .05 && !sliding) || motion.time > 20 ? 'stop' : null };
}

function fly(motion, dt) {
  const step = flightStep(motion, state.ball, dt);
  state.ball = step.ball; state.height = step.height;
  motion.trail.push({ ...step.ball, z: ground(step.ball) + step.height });
  if (motion.phase === 'roll') motion.landed = step.ball; // キャリーの終わり
  if (motion.hitTree) ui.message.textContent = '木に当たって落ちました。';
}

function roll(motion, dt) {
  const step = rollStep(motion, state.ball, dt);
  state.ball = step.ball;
  if (step.done === 'cup') startDrop(motion);
  else if (step.done) {
    // 空中を飛んだ球は、止まった所を少し見せてから次へ進む。
    if (motion.trail) Object.assign(motion, { phase: 'rest', until: performance.now() + REST_MS });
    else finish();
  }
}

// カップイン。すぐに球を消さず、沈むところを見せる。ふつうは、そのまま落ちる。
// 縁をかすめる線（中心から RIM_LINE より横）を、中心より先まで行く勢いで来た球だけ、縁を回り込んでから沈む。
const DROP_SECONDS = .55, STRAIGHT_DROP_SECONDS = .35, RIM_LINE = .085;
// カップがないものとして転がした時に、中心より先まで行くか。
function passesCup(motion) {
  const pin = cup(), rest = { velocity: { ...motion.velocity }, time: motion.time, noCup: true };
  let ball = { ...state.ball };
  for (let done = null; !done;) ({ ball, done } = rollStep(rest, ball, 1 / 60));
  return (ball.x - pin.x) * motion.velocity.x + (ball.y - pin.y) * motion.velocity.y > 0;
}
function startDrop(motion) {
  const pin = cup(), x = state.ball.x - pin.x, y = state.ball.y - pin.y, radius = Math.hypot(x, y);
  // 中心から外れて入るほど、縁を長く回る。回る向きは、転がってきた向きのまま。
  // 進む線が中心から横にずれている長さ。入った位置はいつも判定の端なので、位置ではなく線で見る。
  const cross = x * motion.velocity.y - y * motion.velocity.x, aside = Math.abs(cross) / (Math.hypot(motion.velocity.x, motion.velocity.y) || 1);
  const rim = passesCup(motion) ? Math.max(0, Math.min(1, (aside - RIM_LINE) / (CUP_RADIUS - RIM_LINE))) : 0;
  const turn = rim && (Math.sign(cross) || 1) * (1.6 + 1.6 * rim);
  Object.assign(motion, { phase: 'drop', sink: 0, drop: { time: 0, radius, angle: Math.atan2(y, x), turn } });
}
function drop(motion, dt) {
  const { radius, angle, turn } = motion.drop, pin = cup();
  motion.drop.time += dt;
  const u = Math.min(1, motion.drop.time / (turn ? DROP_SECONDS : STRAIGHT_DROP_SECONDS)), at = angle + turn * u * (2 - u);
  const from = radius * (turn ? 1 - .7 * u * u : (1 - u) ** 2); // 中心からの距離
  state.ball = { x: pin.x + Math.cos(at) * from, y: pin.y + Math.sin(at) * from };
  motion.sink = Math.max(0, (u - .55) / .45);
  if (u >= 1) { state.ball = { x: pin.x, y: pin.y }; recordShot(motion); holeOut(); }
}

// 今のクラブと向きで、芯で打った場合の着弾点と停止位置。パットはカップに届く強さ。
function predict() {
  const isPutt = putting(), amount = isPutt ? .5 : standardPower();
  const motion = launchBall(amount, { power: 1, degrees: 0, curve: 0 }, isPutt);
  let ball = { ...state.ball };
  while (motion.phase === 'fly') ball = flightStep(motion, ball, 1 / 60).ball;
  const land = isPutt ? null : ball;
  motion.time = 0;
  for (let done = null; !done;) ({ ball, done } = rollStep(motion, ball, 1 / 60));
  return { land, stop: ball, hitTree: Boolean(motion.hitTree) };
}

// カップまでの距離の表示。練習グリーンでは m で示す。
function pinDistance() {
  const length = dist(state.ball, cup()), text = practice ? `${length.toFixed(1)} m` : `${yards(length)} yd`;
  return `${text}${scene.cupTier() ? `（${scene.cupTier()}）` : ''}`;
}

/* ---- パットの練習 ---- */
const PRACTICE_DISTANCES = [1, 2, 3, 5, 8, 12];
const putts = { balls: 0, made: 0, from: null };
// カップから選んだ距離で、グリーン上の場所を探す。
function practiceSpot() {
  const pin = cup(), choice = $('#practiceDistance').value;
  let length = choice ? Number(choice) : 1 + Math.random() * 11;
  for (let tries = 0; ; tries += 1) {
    const angle = Math.random() * Math.PI * 2;
    const spot = { x: pin.x + Math.sin(angle) * length, y: pin.y + Math.cos(angle) * length };
    if (lieAt(spot) === 'green') return spot;
    if (tries % 40 === 39) length *= .9; // グリーンに収まらない時は、少し近づける
  }
}
function newBall(same = false) {
  endScout();
  hideFinish();
  if (!same || !putts.from) putts.from = practiceSpot();
  state.ball = { ...putts.from }; state.buried = false; state.strokes = 0; state.done = false; state.holed = false;
  ui.shot.textContent = '—';
  address();
  ui.message.textContent = `${scene.hole().name}。カップまで ${pinDistance()} です。`;
}

function holeOut({ tapIn = false } = {}) {
  const pin = cup(), hole = scene.hole();
  state.ball = { x: pin.x, y: pin.y }; state.motion = null; state.done = true; state.holed = true;
  if (practice) {
    const first = state.strokes === 1;
    if (first) putts.made += 1;
    ui.message.textContent = `${tapIn ? '惜しい！タップインしました。' : 'カップイン！'} ${state.strokes} 打`;
    ui.next.hidden = false;
    showFinish(first, 'ワンパット', tapIn);
    update();
    return;
  }
  if (state.scores[state.holeIndex]) state.redone = true;
  state.scores[state.holeIndex] = { number: hole.number, strokes: state.strokes, par: hole.par };
  const diff = state.strokes - hole.par;
  const name = state.strokes === 1 ? 'ホールインワン' : ({ '-3': 'アルバトロス', '-2': 'イーグル', '-1': 'バーディー', 0: 'パー', 1: 'ボギー', 2: 'ダブルボギー' })[diff] ?? `+${diff}`;
  ui.message.textContent = `${tapIn ? '惜しい！タップインしました。' : 'カップイン！'} ${state.strokes} 打（${name}）`;
  ui.next.hidden = state.holeIndex >= scene.holeCount - 1;
  showFinish(diff <= 0, name, tapIn);
  update();
  keepRound();
  finishRound();
}

/* ---- ラウンドの記録 ---- */
// 全ホールのスコアがそろったら記録して、スコアカードを出す。打ち直した時は同じ記録を書き換える。
const round = { id: `round-${Date.now()}`, record: null };
const CARD_DELAY_MS = 2500; // カップインの表示を見てから出す
const roundComplete = () => Array.from({ length: scene.holeCount }, (_, i) => state.scores[i]).every(Boolean);
// プレイ中のスコアカード。終えていないホールは空欄にして、プレー中のホールに色を付ける。
function openProgressCard() {
  if (practice || swing.phase !== 'ready' || document.querySelector('dialog[open]')) return;
  const holes = [...ui.hole.options].map((option, i) => state.scores[i] ?? { number: Number(option.dataset.number), par: Number(option.dataset.par) });
  const current = holes[state.holeIndex], playing = !state.scores[state.holeIndex];
  showScorecard({ courseTitle: play.review.title, player: `${golferOwner.name}（${player.name} Lv.${skillLevel}）`, holes, redone: state.redone },
    { current: current.number, note: playing ? `HOLE ${current.number} をプレー中（ここまで ${state.strokes} 打）` : '' });
}
function openCard() {
  if (!round.record) return;
  showScorecard(round.record, { note: round.note, actions: [{ label: 'トップへ戻る', run: () => { location.href = './'; } }] });
}
async function finishRound() {
  $('#card').hidden = !roundComplete();
  if (!roundComplete()) return;
  const holes = state.scores.map((score) => ({ ...score }));
  const total = (key) => holes.reduce((sum, hole) => sum + hole[key], 0);
  round.record = {
    id: round.id, playedAt: round.record?.playedAt ?? new Date().toISOString(),
    courseId: play.review.courseId ?? 'sample', courseTitle: play.review.title,
    playerId: golferOwner.id, player: `${golferOwner.name}（${player.name} Lv.${skillLevel}）`, holes, par: total('par'), strokes: total('strokes'), redone: state.redone,
  };
  const shown = round.record;
  try {
    // ハンディキャップには、打ち直しなしで回り終えた時の打数を使う。打ち直しても記録に残す。
    const official = (await databaseRead('rounds', shown.id))?.official ?? (shown.redone ? undefined : shown.strokes);
    Object.assign(shown, { avatarId: player.id, official });
    await databaseWrite('rounds', shown);
    removeSavedRound(round.id);
    round.note = `このスコアを記録しました。${await updateSkill(shown)}`;
  } catch (error) { round.note = `スコアを記録できませんでした: ${error.message}`; }
  setTimeout(() => { if (state.holed && round.record === shown) openCard(); }, CARD_DELAY_MS);
}

// 記録からハンディキャップを計算し直してレベルに反映し、スコアカードに添える文を返す。
async function updateSkill(record) {
  if (record.holes.length !== 18) return '18ホール未満のためハンデの対象外です。';
  if (!countsForHandicap(record)) return '打ち直しがあるためハンデの対象外です。';
  const rounds = roundsOf(await databaseReadAll('rounds'), record.playerId);
  const before = handicapOf(rounds.filter((item) => item.id !== record.id), record.avatarId), after = handicapOf(rounds, record.avatarId);
  const level = levelOfHandicap(after), previous = levelOfHandicap(before);
  if (!saveSkillLevel(record.avatarId, level)) return 'レベルは保存できませんでした。';
  const first = record.redone ? `ハンデには打ち直し前の ${record.official} 打を使います。` : '';
  const change = after < before ? `ハンデ ${handicapLabel(before)} → ${handicapLabel(after)}` : `ハンデ ${handicapLabel(after)}（変更なし）`;
  return `${first}${change}${level > previous ? `・Lv.${previous} → Lv.${level} に上がりました！` : `・Lv.${level}`}`;
}

// 打った場所からの直線距離。パットは m、ほかは yd で、キャリーも添える。
const shotDistance = (motion) => (motion.putt ? `${dist(motion.start, state.ball).toFixed(1)} m` : `${yards(dist(motion.start, state.ball))} yd`);
function recordShot(motion) {
  ui.shot.textContent = `${shotDistance(motion)}${motion.landed ? `（キャリー ${yards(dist(motion.start, motion.landed))} yd）` : ''}`;
}

function finish() {
  recordShot(state.motion); // 池・OB で戻す前の位置で測る
  const surface = lieAt(state.ball), plugged = Boolean(state.motion.plugged);
  state.motion = null; state.height = 0;
  let note = '';
  const penalty = surface === 'water' || surface === 'ob';
  if (penalty) {
    state.strokes += 1; state.ball = { ...state.from };
    note = `${LIE_NAMES[surface]}です。1打罰で、打った場所から打ち直します。`;
  }
  // 短いパットは入ったことにする（OK）。
  if (dist(state.ball, cup()) < .35 && lieAt(state.ball) === 'green') { state.strokes += 1; return holeOut({ tapIn: true }); }
  const before = ui.message.textContent;
  address({ plugged });
  if (penalty) { state.buried = state.fromBuried; ui.club.value = suggestClub(); update(); }
  // 目玉の救済。目玉から打って砂に残っても、次は普通のバンカーになる。
  else if (state.fromBuried && surface === 'bunker' && lieAt(state.from) === 'bunker') { state.buried = false; ui.club.value = suggestClub(); update(); }
  if (!penalty) note = `停止：${lieName()}です。`;
  ui.message.textContent = `${before} 飛距離 ${ui.shot.textContent}。${note} ピンまで ${pinDistance()}。`;
  keepRound();
}

/* ---- 中断と再開 ---- */
// 球が止まるたびに保存する。打った球が止まる前に画面を離れた時は、打つ前から再開する。
let restoring = false, kept = false;
function keepRound() {
  if (practice || restoring) return;
  const played = state.scores.some(Boolean);
  // ホールを終えた後は、次の未プレーのホールのティーから再開する。
  let holeIndex = state.holeIndex;
  if (state.done) {
    const count = scene.holeCount;
    const next = Array.from({ length: count }, (_, i) => (state.holeIndex + 1 + i) % count).find((i) => !state.scores[i]);
    if (next === undefined) return; // 全ホール終了。記録できたら finishRound が消す
    holeIndex = next;
  }
  const strokes = state.done ? 0 : state.strokes;
  if (!played && !strokes) { removeSavedRound(round.id); kept = false; return; }
  kept = saveRound({
    id: round.id, playedAt: round.record?.playedAt, savedAt: new Date().toISOString(), review: play.review, avatarId: player.id,
    holeIndex, holeNumber: Number(ui.hole.options[holeIndex].dataset.number), strokes,
    ball: strokes ? state.ball : null, buried: strokes ? state.buried : false,
    scores: state.scores, winds: state.winds, redone: state.redone,
  });
  // 再読み込みした時も、続きから始める。
  if (kept) history.replaceState(null, '', '?resume=1');
}
function resumeRound(saved) {
  restoring = true;
  Object.assign(round, { id: saved.id, record: saved.playedAt ? { playedAt: saved.playedAt } : null });
  Object.assign(state, { scores: saved.scores.map((score) => score ?? undefined), winds: saved.winds.map((wind) => wind ?? undefined), redone: saved.redone });
  loadHole(saved.holeIndex);
  if (saved.ball) {
    state.ball = { ...saved.ball }; state.strokes = saved.strokes;
    address();
    state.buried = saved.buried; ui.club.value = suggestClub(); update();
  }
  ui.message.textContent = `中断したところから再開します。HOLE ${scene.hole().number}・${state.strokes + 1}打目です。`;
  restoring = false;
  keepRound();
}

/* ---- カップインの表示 ---- */
// 景色の上に重ねた別の canvas に描く。景色を描き直さないので、紙吹雪がなめらかに動く。
const finishCanvas = $('#finish'), finishContext = finishCanvas.getContext('2d');
const CONFETTI_MS = 4500, CONFETTI_COLORS = ['#ff6b6b', '#ffd93d', '#6bcb77', '#4d96ff', '#ff8fd2', '#ffffff'];
let celebration = null;

function showFinish(parOrBetter, name, tapIn) {
  // タップインは惜しかった一打なので、紙吹雪は出さない。
  const pieces = parOrBetter && !tapIn ? Array.from({ length: 180 }, () => ({
    x: Math.random(), y: -Math.random() * .9, fall: .22 + Math.random() * .3, sway: .01 + Math.random() * .03,
    spin: 3 + Math.random() * 9, phase: Math.random() * 7, size: .007 + Math.random() * .009,
    color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
  })) : [];
  celebration = { started: performance.now(), text: tapIn ? '惜しい！' : parOrBetter ? 'おめでとう！' : 'カップイン！', sub: tapIn ? 'タップインしました。' : parOrBetter ? `${name}です` : '', pieces, still: false };
  finishCanvas.hidden = false;
  $('#finishActions').hidden = false;
}
function hideFinish() { celebration = null; finishCanvas.hidden = true; $('#finishActions').hidden = true; }
function drawFinish(now) {
  if (!celebration || celebration.still) return;
  const width = scene.canvas.width, height = scene.canvas.height;
  if (finishCanvas.width !== width || finishCanvas.height !== height) { finishCanvas.width = width; finishCanvas.height = height; }
  const ctx = finishContext, seconds = (now - celebration.started) / 1000;
  ctx.clearRect(0, 0, width, height);
  if (now - celebration.started < CONFETTI_MS) {
    for (const p of celebration.pieces) {
      const y = (p.y + p.fall * seconds) * height;
      if (y < -20 || y > height) continue;
      ctx.save();
      ctx.translate((p.x + Math.sin(seconds * 2 + p.phase) * p.sway) * width, y);
      ctx.rotate(seconds * p.spin * .4 + p.phase);
      ctx.fillStyle = p.color;
      const size = p.size * width;
      ctx.fillRect(-size / 2, -size * .3, size, size * .6 * Math.abs(Math.cos(seconds * p.spin + p.phase)) + 1);
      ctx.restore();
    }
  } else celebration.still = true; // 紙吹雪が終わったら、文字だけを残す
  // 文字は少し大きくなりながら現れる。
  const grow = Math.min(1, seconds / .35), size = width / 11 * (.6 + .4 * grow * (2 - grow));
  ctx.font = `900 ${size}px system-ui`; ctx.textAlign = 'center'; ctx.lineJoin = 'round';
  ctx.lineWidth = size / 7; ctx.strokeStyle = '#0a3020'; ctx.strokeText(celebration.text, width / 2, height * .22);
  ctx.fillStyle = '#ffe47b'; ctx.fillText(celebration.text, width / 2, height * .22);
  if (!celebration.sub) return;
  const y = height * .22 + size * .85;
  ctx.font = `900 ${size * .6}px system-ui`; ctx.lineWidth = size / 11;
  ctx.strokeText(celebration.sub, width / 2, y); ctx.fillStyle = '#ffffff'; ctx.fillText(celebration.sub, width / 2, y);
}

/* ---- 入力 ---- */
function resetSwing() { Object.assign(swing, { phase: 'ready', top: null, puttStrength: null, progress: 0 }); }
// ショットの振り幅 size は、手元の高さに合わせる（腰 .25、肩 .5、トップ 1）。テイクバックはヘッドが等速で上がる。
// 飛距離とインパクトまでの時間は、その高さまでの助走の距離（ヘッドの道のり。トップを 1）で決まる。
// 肩の高さ（ハーフトップ）でクラブの飛距離（100%）になる。それより上は飛距離が伸び（トップで 110%）、失敗が増える。
// アプローチは肩の高さまでで、ゆっくり振り上げる。肩で通常の最大の 3 割になるように抑える。
const APPROACH_BACKSWING_MS = 1800, APPROACH_TOP = .5, APPROACH_MAX = .3;
const approaching = () => state.approach && !putting() && !inBunker();
// 転がしは 5〜9 番アイアンだけ。ほかのクラブにしている間は普通の打ち方になる。
const RUNNING_BACKSWING_MS = 1400;
const canRun = () => Object.hasOwn(RUNNING_RATE, ui.club.value) && !inBunker();
const running = () => state.running && canRun();
const runway = (size) => golfer.runway(ui.club.value, size);
const overswing = (size) => overswingOf(runway, size);
const powerOf = (size) => (explosive()
  // エクスプロージョンは振り幅で距離を加減できない。肩より上だけ少し伸びる。
  ? EXPLOSION_RATE * face()[1] * (state.buried ? BURIED_DISTANCE : 1) * (1 + TOP_BONUS * overswing(size))
  : running() ? Math.min(1, runway(size) / runway(RUNNING_TOP)) * RUNNING_RATE[ui.club.value]
  : approaching() ? runway(size) * APPROACH_MAX / runway(APPROACH_TOP) : powerAt(runway, size));
// 下見や構えで示す飛距離。通常はハーフトップ、アプローチは肩の高さ、転がしは腰の高さ。
const standardPower = () => powerOf(running() ? RUNNING_TOP : HALF_TOP);
const HANDS = [[.14, '膝'], [.21, '膝と腰の間'], [.32, '腰'], [.45, '腰と肩の間'], [.7, '肩'], [.9, '肩より上'], [Infinity, 'トップ']];
const handsName = (size) => HANDS.find(([limit]) => size < limit)[1];
const held = (at = performance.now()) => {
  const ratio = (limit) => Math.min(1, Math.max(0, at - swing.started) / limit);
  if (putting()) return Math.max(.05, Math.min(PUTT_MAX, (at - swing.started) / PUTT_BACKSWING_MS));
  if (running()) return Math.max(.03, sizeAt(runway, ratio(RUNNING_BACKSWING_MS) * runway(RUNNING_TOP)));
  if (approaching()) return Math.max(.03, sizeAt(runway, ratio(APPROACH_BACKSWING_MS) * runway(APPROACH_TOP)));
  return Math.max(.03, sizeAt(runway, ratio(BACKSWING_MS)));
};
// アプローチの切り替え。振り上げる前だけ変えられ、打つたびに通常へ戻る。
function syncApproach() {
  // バンカーでは、エクスプロージョンと普通の打ち方の切り替えになる。
  const button = $('#approach'), sand = inBunker();
  button.textContent = sand ? 'エクスプロージョン（A）' : 'アプローチ（A）';
  button.setAttribute('aria-pressed', String(sand ? explosive() : approaching()));
  button.disabled = putting() || (sand && (state.buried || !EXPLOSION_CLUBS.includes(ui.club.value)));
  const run = $('#running');
  run.setAttribute('aria-pressed', String(running()));
  run.disabled = !canRun();
}
function toggleApproach() {
  if (busy() || scout || swing.phase !== 'ready' || putting() || $('#approach').disabled) return;
  if (inBunker()) state.explosion = !explosive(); else { state.approach = !state.approach; state.running = false; }
  syncGrip();
  scene.requestDraw();
}
function toggleRunning() {
  if (busy() || scout || swing.phase !== 'ready' || !canRun()) return;
  state.running = !state.running; state.approach = false;
  syncGrip();
  scene.requestDraw();
}
const busy = () => Boolean(state.motion) || state.done;
// 下見をしている間は打てない。

// at はキーやボタンを実際に押した時刻。描画中で処理が後になっても、その分を遅れにしない。
function press(at = performance.now()) {
  if (busy() || scout) return;
  if (swing.phase === 'ready') {
    swing.phase = putting() ? 'putt-strength' : 'top'; swing.started = at;
    return;
  }
  if (swing.phase !== 'impact' && swing.phase !== 'putt-impact') return;
  const isPutt = swing.phase === 'putt-impact';
  const left = swing.downMs - (at - swing.started);
  const offset = impactOffset(left, isPutt);
  const amount = isPutt ? swing.puttStrength : powerOf(swing.top);
  const reach = isPutt ? amount : runway(swing.top), over = isPutt ? 0 : overswing(swing.top);
  const sand = !isPutt && explosive(), short = sand && swing.top < EXPLOSION_MIN_SIZE;
  resetSwing();
  const result = short ? { stuck: true, text: '振り幅が小さく、砂に負けて出ませんでした。' }
    : sand ? scatterExplosion(judgeExplosion({ offset, widthRate: grip()[4] }), { level: skillLevel, steady: grip()[5] })
      : scatter(judge(offset, reach, over, isPutt), over, isPutt);
  // 目玉は球が沈んでいるのでホームランにならず、打ち損じると出ない。
  if (result.homer && buriedInBunker()) Object.assign(result, { homer: false, stuck: true, text: '打ち込めず、砂から出ませんでした（遅い）' });
  strike(result, amount, isPutt);
}

function release(at = performance.now()) {
  if (swing.phase !== 'top' && swing.phase !== 'putt-strength') return;
  const isPutt = swing.phase === 'putt-strength', amount = held(at);
  if (isPutt) swing.puttStrength = amount; else swing.top = amount;
  swing.downMs = isPutt ? DOWNSWING_MS : downswingTime(runway(amount)) + golfer.topPause(ui.club.value, amount);
  swing.phase = isPutt ? 'putt-impact' : 'impact'; swing.started = at; swing.progress = 0;
}

function updateSwing(now) {
  if (swing.phase === 'top') swing.top = held();
  else if (swing.phase === 'putt-strength') swing.puttStrength = held();
  else if (swing.phase === 'impact' || swing.phase === 'putt-impact') {
    const elapsed = now - swing.started;
    swing.progress = elapsed / swing.downMs; // 1 でクラブがボールに届く
    if (elapsed > swing.downMs + LATE_MS) { resetSwing(); ui.message.textContent = '押すのが遅すぎて、打てませんでした。もう一度、長押しから始めてください。'; scene.requestDraw(); }
  }
}

// 狙いは振り上げる前だけ変えられる。角度は -180°〜180° で一周する。
const canAim = () => !busy() && swing.phase === 'ready';
const setAim = (degrees) => { if (!canAim()) return; state.aim = ((degrees + 180) % 360 + 360) % 360 - 180; update(); };
const nudge = (delta) => setAim(state.aim + delta);
const aimAtPin = () => { const pin = cup(); setAim(Math.atan2(pin.x - state.ball.x, pin.y - state.ball.y) * 180 / Math.PI - state.yaw * 180 / Math.PI); };
const cycleClub = (step) => {
  if (practice || busy() || swing.phase !== 'ready') return;
  const keys = Object.keys(CLUBS);
  ui.club.value = keys[(keys.indexOf(ui.club.value) + step + keys.length) % keys.length];
  update();
};

ui.hit.addEventListener('pointerdown', (event) => { if (event.button !== 0) return; ui.hit.setPointerCapture(event.pointerId); press(event.timeStamp); });
ui.hit.addEventListener('pointerup', (event) => release(event.timeStamp));
ui.hit.addEventListener('pointercancel', resetSwing);
ui.hit.addEventListener('contextmenu', (event) => event.preventDefault());
window.addEventListener('keydown', (event) => {
  // スコアカードを開いている間は、打つ操作を受け付けない。
  if (document.querySelector('dialog[open]')) return;
  const step = event.shiftKey ? 5 : .5;
  const action = { ArrowLeft: () => nudge(-step), ArrowRight: () => nudge(step), ArrowUp: () => cycleClub(-1), ArrowDown: () => cycleClub(1), Escape: () => { resetSwing(); update(); }, Space: () => { if (!event.repeat) press(event.timeStamp); } }[event.code];
  if (event.code === 'KeyB') { if (!event.repeat) openProgressCard(); return; }
  if (event.code === 'KeyG') { toggleGreen(); return; }
  if (event.code === 'KeyV') { if (!event.repeat) cycleAvatarView(); return; }
  if (event.code === 'KeyA') { if (!event.repeat) toggleApproach(); return; }
  if (event.code === 'KeyR') { if (!event.repeat) toggleRunning(); return; }
  if (event.code === 'KeyS') { if (!event.repeat && !putting()) setShape(($('#shape').selectedIndex + 1) % $('#shape').options.length); return; }
  if (event.code === 'KeyC') { if (!putting()) setGrip((state.grip + 1) % GRIPS.length); return; }
  if (!action) return;
  event.preventDefault();
  // 下見中の ← → は打つ方向、↑ ↓ は視線の上下。Esc は打つ視点へ戻る。
  if (scout) {
    if (event.code === 'Escape') endScout();
    else if (event.code === 'ArrowLeft' || event.code === 'ArrowRight') scoutAim(event.code === 'ArrowLeft' ? -step : step);
    else if (event.code !== 'Space') lookAround(0, event.code === 'ArrowUp' ? .05 : -.05);
    describeScout();
    return;
  }
  action();
});
window.addEventListener('keyup', (event) => { if (event.code === 'Space' && !document.querySelector('dialog[open]')) { event.preventDefault(); release(event.timeStamp); } });
window.addEventListener('blur', () => { if (swing.phase === 'top' || swing.phase === 'putt-strength') resetSwing(); });
window.addEventListener('resize', () => scene.requestDraw());
document.querySelectorAll('#greenInfo, #scoutGreen').forEach((button) => button.addEventListener('click', () => { button.blur(); toggleGreen(); }));
labelAvatarView();
$('#avatarView').addEventListener('click', (event) => { event.currentTarget.blur(); cycleAvatarView(); });
$('#approach').addEventListener('click', (event) => { event.currentTarget.blur(); toggleApproach(); });
$('#progressCard').addEventListener('click', (event) => { event.currentTarget.blur(); openProgressCard(); });
$('#running').addEventListener('click', (event) => { event.currentTarget.blur(); toggleRunning(); });
$('#aimLeft').addEventListener('click', (event) => nudge(event.shiftKey ? -5 : -.5));
$('#aimRight').addEventListener('click', (event) => nudge(event.shiftKey ? 5 : .5));
$('#aimPin').addEventListener('click', (event) => { event.currentTarget.blur(); aimAtPin(); });
// 画面を左右にドラッグすると、大まかに向きを変える。向きの感覚は仮想空間レビューと同じ。
let dragX = null, look = null;
scene.canvas.addEventListener('pointerdown', (event) => {
  if (event.button !== 0 || !scout) return;
  look = { x: event.clientX, y: event.clientY, moved: 0 }; scene.canvas.setPointerCapture(event.pointerId);
});
scene.canvas.addEventListener('pointermove', (event) => {
  if (!scout) return;
  if (!look) { scout.hover = groundAt(event.clientX, event.clientY); describeScout(); return; }
  const dx = event.clientX - look.x, dy = event.clientY - look.y;
  look.moved += Math.abs(dx) + Math.abs(dy); look.x = event.clientX; look.y = event.clientY;
  if (look.moved > 6) lookAround(dx * .005, -dy * .004);
});
scene.canvas.addEventListener('pointerup', (event) => {
  const clicked = scout && look && look.moved <= 6;
  look = null;
  const point = clicked && groundAt(event.clientX, event.clientY);
  if (point) goTo(point);
});
scene.canvas.addEventListener('pointercancel', () => { look = null; });
scene.canvas.addEventListener('pointerleave', () => { if (scout) { scout.hover = null; describeScout(); } });
$('#scout').addEventListener('click', (event) => { event.currentTarget.blur(); resetSwing(); startScout(); });
$('#scoutHigh').addEventListener('click', (event) => { event.currentTarget.blur(); glide(highView()); });
$('#scoutBack').addEventListener('click', (event) => { event.currentTarget.blur(); endScout(); });
$('#scoutAim').addEventListener('click', (event) => {
  event.currentTarget.blur();
  const point = scout?.mark;
  if (!point) return;
  endScout();
  setAim(Math.atan2(point.x - state.ball.x, point.y - state.ball.y) * 180 / Math.PI - state.yaw * 180 / Math.PI);
});
scene.canvas.addEventListener('pointerdown', (event) => { if (event.button !== 0 || !canAim()) return; dragX = event.clientX; scene.canvas.setPointerCapture(event.pointerId); });
scene.canvas.addEventListener('pointermove', (event) => {
  if (dragX === null) return;
  // 画面の端から端で 120°。
  nudge((event.clientX - dragX) * 120 / scene.canvas.clientWidth);
  dragX = event.clientX;
});
['pointerup', 'pointercancel'].forEach((type) => scene.canvas.addEventListener(type, () => { dragX = null; }));
ui.club.addEventListener('change', () => { ui.club.blur(); update(); });
$('#leave').addEventListener('click', (event) => {
  // 保存できていれば後で続けられるので、確認しない。
  if ((state.strokes || state.scores.some(Boolean)) && !kept && !practice && !(roundComplete() && round.record) && !window.confirm('このラウンドは保存できません。スコアは残りません。トップへ戻りますか？')) event.preventDefault();
});
ui.hole.addEventListener('change', () => { ui.hole.blur(); state.holed = false; loadHole(Number(ui.hole.value)); });
ui.next.addEventListener('click', () => { ui.next.blur(); if (practice) { newBall(); return; } state.holed = false; loadHole(state.holeIndex + 1); });
$('#again').addEventListener('click', (event) => { event.currentTarget.blur(); if (practice) { newBall(true); return; } state.holed = false; state.redone = true; state.scores[state.holeIndex] = undefined; $('#card').hidden = true; loadHole(state.holeIndex); });
$('#card').addEventListener('click', (event) => { event.currentTarget.blur(); openCard(); });

const MOTION_STEP = 1 / 60, MAX_ELAPSED = .25;
let last = performance.now();
function tick(now) {
  // 描画が重くても、球は実際に経った時間だけ進める（タブを離れた後などは .25 秒まで）。
  const dt = Math.min(MAX_ELAPSED, (now - last) / 1000); last = now;
  updateSwing(now);
  drawFinish(now);
  if (stepScout(now)) scene.requestDraw();
  const motion = state.motion;
  if (motion) {
    if (motion.waiting > 0) motion.waiting = Math.max(0, motion.waiting - dt * 1000);
    else {
      // 細かく区切って計算する。途中で止まる・入るなどしたら、そこで終える。
      for (let rest = dt; rest > 1e-6 && state.motion === motion; rest -= MOTION_STEP) {
        const step = Math.min(rest, MOTION_STEP);
        if (motion.phase === 'fly') fly(motion, step);
        else if (motion.phase === 'drop') drop(motion, step);
        else if (motion.phase === 'roll') roll(motion, step);
        else if (now >= motion.until) finish();
      }
    }
    ui.distance.textContent = pinDistance();
    if (state.motion && !motion.waiting) ui.shot.textContent = shotDistance(motion);
  }
  const moved = golfer.update(now, swing, ui.club.value, busy());
  if (moved || motion || swing.phase !== 'ready') { placeCamera(); scene.requestDraw(); }
  requestAnimationFrame(tick);
}

ui.name.textContent = `${play.review.title} — 仮想空間プレイ`;
$('#skill').textContent = `${golferOwner.name}・${player.name} Lv.${skillLevel}（${skillName(skillLevel)}）・HS ${speed.toFixed(1)}m/s`;
Object.entries(CLUBS).forEach(([key, [label]]) => { ui.club.append(new Option(label, key)); $('#scoutClub').append(new Option(label, key)); });
shapeSelects().forEach((select) => {
  select.addEventListener('change', () => { select.blur(); setShape(Number(select.value)); });
});
gripSelects().forEach((select) => {
  GRIPS.forEach(([, label], index) => select.append(new Option(label, index)));
  select.addEventListener('change', () => { select.blur(); setGrip(Number(select.value)); });
});
$('#scoutClub').addEventListener('change', (event) => { event.target.blur(); scoutClub(event.target.value); });
for (let index = 0; index < scene.holeCount; index += 1) {
  scene.setHole(index);
  const option = new Option(practice ? scene.hole().name : `HOLE ${scene.hole().number}・Par ${scene.hole().par}`, index);
  option.dataset.number = scene.hole().number;
  option.dataset.par = scene.hole().par;
  ui.hole.append(option);
}
$('#progressCard').hidden = practice;
if (!practice) $('#leave').textContent = '中断してトップへ';
// 練習グリーンでは、使わない操作と表示を隠し、球の置き直しを出す。
if (practice) {
  const select = $('#practiceDistance');
  select.append(...PRACTICE_DISTANCES.map((m) => new Option(`${m} m`, m)), new Option('おまかせ（1〜12 m）', ''));
  select.value = '3';
  select.addEventListener('change', () => { select.blur(); if (!state.motion) newBall(); });
  $('#practiceBar').hidden = false;
  $('#toRange').hidden = false;
  [ui.club.parentElement, $('#grip').parentElement, $('#shape').parentElement, $('#approach'), $('#running'), ui.wind.parentElement].forEach((node) => { node.hidden = true; });
  ui.hole.previousElementSibling?.remove();
  ui.hole.closest('div').querySelector('dt').textContent = 'グリーン';
  ui.total.parentElement.querySelector('dt').textContent = '1パットで入った数';
  ui.next.textContent = '次の球'; $('#again').textContent = '同じ場所から';
  ui.name.textContent = 'パット練習';
  document.title = 'パット練習 | Fairway Atelier';
  document.querySelector('.help').textContent = 'Space を長押しで振り上げ、離して切り返し、パターがボールに届く瞬間にもう一度押します。← → で向きを調整し（Shift で 5°）、G でグリーンの高低と下りの向き、V でアバターの表示を切り替えます。外れた球はそのまま続けて打てます。';
  const move = (same) => (event) => { event.currentTarget.blur(); if (!state.motion) newBall(same); };
  $('#sameBall').addEventListener('click', move(true));
  $('#nextBall').addEventListener('click', move(false));
  $('#moveCup').addEventListener('click', (event) => {
    event.currentTarget.blur();
    if (state.motion) return;
    scene.review.cupRound = (scene.review.cupRound ?? 0) + 1;
    delete scene.review.cupSelections?.[String(scene.hole().number)];
    newBall();
  });
}
// 狙いやクラブの変更がすぐ反映されるように、描く前に必ず視点を合わせる。
const draw = scene.requestDraw;
scene.requestDraw = () => { placeCamera(); draw(); };
const saved = !practice && new URLSearchParams(location.search).has('resume') ? loadSavedRound() : null;
if (saved) resumeRound(saved);
else loadHole(Math.min(scene.holeCount - 1, Math.max(0, Number(play.review.activeHole) || 0)));
golfer.update(performance.now(), swing, ui.club.value, false);
scene.requestDraw();
requestAnimationFrame(tick);
