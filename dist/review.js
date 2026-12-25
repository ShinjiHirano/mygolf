const canvas = document.querySelector('#virtualViewport');
const context = canvas.getContext('2d');
const ui = {
  title: document.querySelector('#reviewTitle'), holeMeta: document.querySelector('#holeMeta'), generationMeta: document.querySelector('#generationMeta'),
  hole: document.querySelector('#reviewHole'), points: document.querySelector('#pointList'), prompt: document.querySelector('#promptInput'), copyRequest: document.querySelector('#copyEditRequest'), status: document.querySelector('#rebuildStatus'),
  free: document.querySelector('#freeMode'), walk: document.querySelector('#walkMode'), tee: document.querySelector('#goTee'), green: document.querySelector('#goGreen'), greenReader: document.querySelector('#greenReader'), overview: document.querySelector('#overview'), showPoints: document.querySelector('#showPoints'), showGreenGuide: document.querySelector('#showGreenGuide'), showGreenMesh: document.querySelector('#showGreenMesh'), rerollCup: document.querySelector('#rerollCup'), slopeInput: document.querySelector('#slopeInput'), slopeRegister: document.querySelector('#slopeRegister'), slopeClear: document.querySelector('#slopeClear'), slopeList: document.querySelector('#slopeList'), slopeStatus: document.querySelector('#slopeStatus'), help: document.querySelector('#viewHelp'),
};

const reviewId = new URLSearchParams(location.search).get('review');
const storageKey = reviewId ? `fairway-atelier-review:${reviewId}` : null;
let review;
try { review = storageKey ? JSON.parse(localStorage.getItem(storageKey) ?? 'null') : null; } catch { review = null; }
// プレイ画面（play3d.html）はこの描画を借りる。視点と打球は play3d.js が動かす。
const play = window.playMode ?? null;
if (play) review = play.review;

if (!review?.sourceBrief?.holes?.length) {
  document.querySelector('.review-layout').innerHTML = '<p class="review-note">レビュー用レイアウトが見つかりません。元のレイアウトエディタから「仮想空間をレビュー」を押して開いてください。</p>';
  throw new Error('review snapshot is unavailable');
}

review.prompts ??= [];
review.history ??= [{ generation: review.generation ?? 0, prompt: '', createdAt: review.createdAt ?? new Date().toISOString() }];
const VIRTUAL_GENERATION_STORAGE_PREFIX = 'fairway-atelier-virtual-generation:';
const HOLE_01_GENERATION_PROMPT = {
  version: 4,
  label: 'HOLE 01 仮想空間生成指示 v4',
  prompt: `対象: HOLE 01 / Par 5

ティーからポイント001、ポイント002、グリーンへ続く既存ルートを基準にする。各ポイントの座標・高度・フェアウェイ中心線は固定する。

各区間で、フェアウェイ両側にフェアウェイ幅の約半分のラフを設ける。ラフ外側には低い樹木を均等に並べ、その外側をOBとする。OB境界には赤白の杭を配置する。

ティーから累積200yd地点の右ラフ中央寄りに、進行方向と平行な長さ20yd・幅10mのバンカーを設置する。

グリーンは半径20ydの円形とする。基本傾斜は受け・弱い（入口側を低くする）。芝目は奥から入口へ・弱い。アンジュレーションは中央に、半径5yd・最大高4.3cmで、中心から外周へ滑らかに低下する円形の盛り上がりを1つ設ける。

グリーン周囲はラフとする。最終進入線からグリーンへ入る中央約10mは、バンカー・池・深いラフ・樹木を置かず、寄せる余地を確保する。この進入余地は「花道」と呼ぶが、独立したレイアウト要素としては保存しない。左右のラフに幅5m・長さ10mのバンカーを置き、グリーン周りの左右バンカーは、長辺をグリーン正面と平行に向ける。`,
  green: {
    shape: { type: 'circle', radiusYd: 20 },
    baseSlope: { direction: 'receiver', strength: 'weak' },
    grain: { direction: 'back-to-front', strength: 'weak' },
    undulations: [{ type: 'mound', position: 'center', radiusYd: 5, heightCm: 4.3, falloff: 'smooth' }],
  },
  updatedAt: '2026-12-23',
};
function cloneGenerationDirective(value) { return JSON.parse(JSON.stringify(value)); }
function generationStorageKey() { return `${VIRTUAL_GENERATION_STORAGE_PREFIX}${encodeURIComponent(review.title)}`; }
function saveGenerationDirectives() {
  const directives = Object.fromEntries(review.sourceBrief.holes.flatMap(hole => hole.layout?.virtualSpaceGeneration ? [[hole.number, hole.layout.virtualSpaceGeneration]] : []));
  try {
    localStorage.setItem(generationStorageKey(), JSON.stringify({ courseTitle: review.title, directives }));
    if (storageKey) localStorage.setItem(storageKey, JSON.stringify(review));
  } catch { /* ブラウザの保存領域が使えない場合も、表示自体は継続する。 */ }
  if (window.opener && !window.opener.closed) window.opener.postMessage({ type: 'fairway-atelier:virtual-generation-directives', courseTitle: review.title, directives }, location.origin);
}
function restoreGenerationDirectives() {
  let stored = {};
  try {
    const record = JSON.parse(localStorage.getItem(generationStorageKey()) ?? 'null');
    if (record?.courseTitle === review.title && record.directives && typeof record.directives === 'object') stored = record.directives;
  } catch { /* 初回または壊れた保存値は無視する。 */ }
  review.sourceBrief.holes.forEach(hole => {
    const initial = review.title === 'セブンミリオンCC（個人用・諸元テスト）' && hole.number === 1 ? HOLE_01_GENERATION_PROMPT : null;
    const own = hole.layout?.virtualSpaceGeneration, kept = stored[hole.number];
    const saved = kept && (!own || String(kept.updatedAt ?? '') > String(own.updatedAt ?? '')) ? kept : own;
    const directive = initial && (!saved || Number(saved.version ?? 0) < initial.version) ? initial : saved;
    if (!directive) return;
    hole.layout ??= { nodes: defaultNodes(hole) };
    hole.layout.virtualSpaceGeneration = cloneGenerationDirective(directive);
    applyGenerationGeometryToLayout(hole, hole.layout.virtualSpaceGeneration);
  });
  saveGenerationDirectives();
}
restoreGenerationDirectives();
let holeIndex = Math.min(Math.max(0, Number(review.activeHole) || 0), review.sourceBrief.holes.length - 1);
let generationConfig;
let frameRequested = false;
const keys = new Set();
const camera = { x: 0, y: -70, z: 50, yaw: 0, pitch: .46, fov: 59, mode: 'free' };
let dragging = null;
let pitchCalibration = null;
let passivePointer = null;
let greenReaderArea = null;
let greenReaderBall = null;
const plateTextureCache = new Map();
let lastFrame = performance.now();

function hash(value) {
  let result = 2166136261;
  for (let index = 0; index < value.length; index += 1) result = Math.imul(result ^ value.charCodeAt(index), 16777619);
  return result >>> 0;
}
function randomFor(seed) {
  let value = seed >>> 0;
  return () => { value += 0x6D2B79F5; let next = value; next = Math.imul(next ^ next >>> 15, next | 1); next ^= next + Math.imul(next ^ next >>> 7, next | 61); return ((next ^ next >>> 14) >>> 0) / 4294967296; };
}
function hole() { return review.sourceBrief.holes[holeIndex]; }
function defaultNodes(currentHole) {
  const distance = currentHole.lengthYd * .9144;
  const suffix = String(currentHole.number).padStart(2, '0');
  return [{ id: `tee-h${suffix}`, kind: 'tee', x: 0, y: 0, z: 0, width: 30 }, { id: `green-h${suffix}`, kind: 'green', x: 0, y: distance, z: 0, width: 30 }];
}
function applyGenerationGeometryToLayout(currentHole, directive) {
  const radiusYd = directive?.green?.shape?.type === 'circle' ? Number(directive.green.shape.radiusYd) : NaN;
  if (!Number.isFinite(radiusYd) || radiusYd <= 0) return;
  currentHole.layout ??= { nodes: defaultNodes(currentHole) };
  const radius = radiusYd * .9144;
  currentHole.layout.green ??= { radiusX: radius, radiusY: radius, offsetX: 0, offsetY: 0, angle: 0 };
  currentHole.layout.green.radiusX = radius;
  currentHole.layout.green.radiusY = radius;
}
function nodes() { return hole().layout?.nodes ?? defaultNodes(hole()); }
function routeLength(route = nodes()) { return route.slice(1).reduce((sum, node, index) => sum + Math.hypot(node.x - route[index].x, node.y - route[index].y), 0); }
function routeAt(progress, route = nodes()) {
  let remaining = routeLength(route) * Math.max(0, Math.min(1, progress));
  for (let index = 1; index < route.length; index += 1) {
    const start = route[index - 1], end = route[index], length = Math.hypot(end.x - start.x, end.y - start.y) || 1;
    if (remaining <= length || index === route.length - 1) {
      const ratio = remaining / length;
      return { x: start.x + (end.x - start.x) * ratio, y: start.y + (end.y - start.y) * ratio, z: (start.z ?? 0) + ((end.z ?? 0) - (start.z ?? 0)) * ratio, width: start.width + (end.width - start.width) * ratio, direction: { x: (end.x - start.x) / length, y: (end.y - start.y) / length } };
    }
    remaining -= length;
  }
  return route[route.length - 1];
}
function routeAtDistance(distance, route = nodes()) {
  let remaining = Math.max(0, Math.min(routeLength(route), distance));
  for (let index = 1; index < route.length; index += 1) {
    const start = route[index - 1], end = route[index], length = Math.hypot(end.x - start.x, end.y - start.y) || 1;
    if (remaining <= length || index === route.length - 1) {
      const ratio = remaining / length;
      return {
        x: start.x + (end.x - start.x) * ratio, y: start.y + (end.y - start.y) * ratio,
        width: (start.width ?? 30) + ((end.width ?? start.width ?? 30) - (start.width ?? 30)) * ratio,
        direction: { x: (end.x - start.x) / length, y: (end.y - start.y) / length },
      };
    }
    remaining -= length;
  }
  return route.at(-1);
}
function closestRoute(point, route = nodes()) {
  let best = { distance: Infinity, progress: 0, lateral: 0, point: route[0], direction: { x: 0, y: 1 }, width: route[0].width };
  let covered = 0, total = routeLength(route) || 1;
  for (let index = 1; index < route.length; index += 1) {
    const start = route[index - 1], end = route[index], dx = end.x - start.x, dy = end.y - start.y, length = Math.hypot(dx, dy) || 1;
    const ratio = Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / (length * length)));
    const x = start.x + dx * ratio, y = start.y + dy * ratio, distance = Math.hypot(point.x - x, point.y - y);
    if (distance < best.distance) best = { distance, progress: (covered + length * ratio) / total, lateral: (point.x - x) * dy / length - (point.y - y) * dx / length, point: { x, y, z: (start.z ?? 0) + ((end.z ?? 0) - (start.z ?? 0)) * ratio }, direction: { x: dx / length, y: dy / length }, width: start.width + (end.width - start.width) * ratio };
    covered += length;
  }
  return best;
}
function routeLegAt(point) {
  const route = nodes();
  if (route.length < 2) return null;
  let best = null;
  for (let index = 1; index < route.length; index += 1) {
    const start = route[index - 1], end = route[index], dx = end.x - start.x, dy = end.y - start.y;
    const length = Math.hypot(dx, dy) || 1, ratio = ((point.x - start.x) * dx + (point.y - start.y) * dy) / (length * length);
    if (ratio < 0 || ratio > 1) continue;
    const x = start.x + dx * ratio, y = start.y + dy * ratio, lateral = (point.x - x) * dy / length - (point.y - y) * dx / length;
    if (!best || Math.abs(lateral) < Math.abs(best.lateral)) {
      const width = (start.width ?? 30) + ((end.width ?? start.width ?? 30) - (start.width ?? 30)) * ratio;
      best = { index, start, end, ratio, x, y, width, lateral, direction: { x: dx / length, y: dy / length }, length };
    }
  }
  return best;
}
function routeLegCorridor(point, extraWidth = 0) {
  const frame = routeLegAt(point);
  return frame && Math.abs(frame.lateral) <= frame.width + extraWidth ? frame : null;
}
function anchorPosition(anchor) {
  const frame = routeAt(anchor.progress ?? 0);
  const forward = anchor.forward ?? 0, lateral = anchor.lateral ?? 0;
  return { x: frame.x + frame.direction.x * forward + frame.direction.y * lateral, y: frame.y + frame.direction.y * forward - frame.direction.x * lateral };
}
function objectPosition(object) { return object.position ?? anchorPosition(object.anchor); }
function reviewBunkers() {
  // 編集依頼: HOLE 01 のティーから200yd、右ラフに長さ20yd・幅10mのバンカー。
  if (hole().number !== 1) return [];
  const frame = routeAtDistance(200 * .9144), right = { x: frame.direction.y, y: -frame.direction.x };
  const roughCenter = frame.width * .75;
  return [{
    position: { x: frame.x + right.x * roughCenter, y: frame.y + right.y * roughCenter },
    // rx は進行方向の半径（20ydの半分）、ry は横幅10mの半分。
    rx: 10 * .9144, ry: 5, rotation: Math.atan2(frame.direction.y, frame.direction.x),
  }];
}
function greenApproachGeometry() {
  // 編集依頼は現在レビュー中の HOLE 01 にだけ適用する。
  if (hole().number !== 1) return null;
  const route = nodes(), previous = route.at(-2), greenNode = route.at(-1), shape = hole().layout?.green ?? {};
  if (!previous || !greenNode) return null;
  const center = { x: greenNode.x + (shape.offsetX ?? 0), y: greenNode.y + (shape.offsetY ?? 0) };
  const dx = center.x - previous.x, dy = center.y - previous.y, length = Math.hypot(dx, dy) || 1;
  const direction = { x: dx / length, y: dy / length }, right = { x: direction.y, y: -direction.x };
  const rx = shape.radiusX ?? 16, ry = shape.radiusY ?? 11;
  const greenRadius = 1 / Math.hypot(direction.x / rx, direction.y / ry);
  const fringeRadius = greenRadius * 1.32;
  return {
    center, direction, right, fringeRadius,
    fairwayEnd: fringeRadius + 18, approachHalf: 5,
    roughHalf: Math.max((greenNode.width ?? 30) / 2 + 5, 18),
  };
}
function reviewGreenBunkers() {
  const approach = greenApproachGeometry();
  if (!approach) return [];
  // 花道の両側ラフに、グリーン正面へ長辺を向けた横長 10m × 5m のバンカーを置く。
  const bunkerBefore = approach.fringeRadius + 8, lateral = approach.approachHalf + 5 + 2;
  return [-1, 1].map(side => ({
    position: {
      x: approach.center.x - approach.direction.x * bunkerBefore + approach.right.x * lateral * side,
      y: approach.center.y - approach.direction.y * bunkerBefore + approach.right.y * lateral * side,
    },
    rx: 5, ry: 2.5, rotation: Math.atan2(approach.direction.y, approach.direction.x) + Math.PI / 2,
  }));
}
function virtualObjects() {
  const objects = hole().layout?.objects ?? {};
  return {
    waters: objects.waters ?? [], bunkers: [...(objects.bunkers ?? []), ...reviewBunkers(), ...reviewGreenBunkers()], trees: objects.trees ?? [], groves: objects.groves ?? [],
  };
}
function promptText() { return review.prompts.map(entry => entry.text).join('\n'); }
function rebuildConfig() {
  const text = promptText();
  const seed = hash(`${review.sourceBrief.generator?.seed ?? 1}|${hole().number}|${text}`);
  const lower = text.toLowerCase();
  generationConfig = {
    seed, random: randomFor(seed), treeBoost: /林|樹木|低木|木|forest|tree/.test(lower) ? 1 : 0,
    rough: /ラフ|荒い|深い|rough/.test(lower), warm: /夕|夕焼け|暖|sunset|gold/.test(lower), mist: /霧|mist|fog/.test(lower), hills: /丘|起伏|斜面|hill|slope/.test(lower),
  };
}
function greenTerrainDelta(x, y) {
  const greenSpec = hole().layout?.virtualSpaceGeneration?.green;
  if (!greenSpec) return 0;
  const route = nodes(), previous = route.at(-2), greenNode = route.at(-1), shape = hole().layout?.green;
  if (!previous || !greenNode || !shape) return 0;
  const center = { x: greenNode.x + (shape.offsetX ?? 0), y: greenNode.y + (shape.offsetY ?? 0) };
  const dx = x - center.x, dy = y - center.y, radiusX = shape.radiusX ?? 16, radiusY = shape.radiusY ?? 11;
  const radial = Math.hypot(dx / radiusX, dy / radiusY);
  if (radial > 1.32) return 0;
  const routeDx = center.x - previous.x, routeDy = center.y - previous.y, length = Math.hypot(routeDx, routeDy) || 1;
  const alongApproach = dx * routeDx / length + dy * routeDy / length;
  // 受けグリーンは入口側を低く、奥側を高くする。フリンジで滑らかに地形へ戻す。
  const slope = greenSpec.baseSlope?.direction === 'receiver' ? alongApproach * .016 : 0;
  const moundSpec = greenSpec.undulations?.find(item => item.type === 'mound' && item.position === 'center');
  const moundRadius = Number(moundSpec?.radiusYd) * .9144, moundHeight = Number(moundSpec?.heightCm) / 100;
  const moundDistance = Math.hypot(dx, dy);
  // 端部で高さと勾配がともに0になる余弦補間で、芝の下に滑らかなドームを作る。
  const mound = Number.isFinite(moundRadius) && Number.isFinite(moundHeight) && moundDistance < moundRadius
    ? moundHeight * (1 + Math.cos(Math.PI * moundDistance / moundRadius)) / 2
    : 0;
  const edgeBlend = radial <= 1 ? 1 : Math.max(0, (1.32 - radial) / .32);
  return (slope + mound) * edgeBlend;
}
// 生成指示の slopes で作る左右の傾斜。
// { area: 'rough', side: 'left' | 'right' | 'both', percent, fromYd, toYd }  percent が正なら外側へ上る土手
// { area: 'fairway', side: 'left' | 'right', percent, fromYd, toYd }         side の側が高い
// fromYd と toYd はティーからのルート上の距離。省くと全区間。
function slopeDelta(nearest) {
  const slopes = hole().layout?.virtualSpaceGeneration?.slopes;
  if (!slopes?.length) return 0;
  const along = nearest.progress * routeLength() / .9144, lateral = nearest.lateral, width = nearest.width;
  const frame = greenFrame(), point = nearest.point;
  // グリーンとその周りには傾斜を付けず、手前でなめらかに戻す。
  const fromGreen = frame ? Math.hypot(point.x - frame.center.x, point.y - frame.center.y) - Math.max(frame.radiusX, frame.radiusY) * 1.32 : Infinity;
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  return slopes.reduce((sum, slope) => {
    const fade = clamp((along - (slope.fromYd ?? -20)) / 10, 0, 1) * clamp(((slope.toYd ?? Infinity) - along) / 10, 0, 1) * clamp(fromGreen / 10, 0, 1);
    const grade = clamp(Number(slope.percent) || 0, -20, 20) / 100;
    if (slope.area === 'fairway') return sum + clamp(lateral, -width / 2, width / 2) * grade * (slope.side === 'left' ? -1 : 1) * fade;
    if (slope.area !== 'rough' || (slope.side === 'left' && lateral > 0) || (slope.side === 'right' && lateral < 0)) return sum;
    return sum + clamp(Math.abs(lateral) - width / 2, 0, width / 2) * grade * fade;
  }, 0);
}
function terrainHeight(x, y) {
  const nearest = closestRoute({ x, y });
  // 断面図で指定されたポイント高を主地形として扱う。通常はルート上の
  // 補間高だけを返し、任意の波状ノイズで上り下りを勝手に反転させない。
  const ground = nearest.point.z + slopeDelta(nearest) + greenTerrainDelta(x, y);
  if (!generationConfig.hills) return ground;
  // 「丘」「起伏」が明示された場合も、ルート中心線（distance=0）は不変。
  // フェアウェイ外側へ向かうほどだけ追加起伏を強くする。
  const random = generationConfig.seed / 0xFFFFFFFF;
  const falloff = Math.min(1, nearest.distance / 28);
  const undulation = Math.sin(x * .034 + random * 18) * 4 + Math.cos(y * .027 - random * 11) * 2.6 + Math.sin((x + y) * .012) * 1.4;
  return ground + undulation * falloff;
}
function greenFrame() {
  const route = nodes(), previous = route.at(-2), greenNode = route.at(-1), shape = hole().layout?.green ?? {};
  if (!previous || !greenNode) return null;
  const center = { x: greenNode.x + (shape.offsetX ?? 0), y: greenNode.y + (shape.offsetY ?? 0) };
  const dx = center.x - previous.x, dy = center.y - previous.y, length = Math.hypot(dx, dy) || 1;
  return { center, direction: { x: dx / length, y: dy / length }, right: { x: dy / length, y: -dx / length }, radiusX: shape.radiusX ?? 16, radiusY: shape.radiusY ?? 11 };
}
function cupCandidates() {
  const frame = greenFrame(); if (!frame) return [];
  const mound = hole().layout?.virtualSpaceGeneration?.green?.undulations?.some(item => item.type === 'mound' && item.position === 'center');
  const positions = [-.45, 0, .45], candidates = [];
  positions.forEach((alongFactor, row) => positions.forEach((lateralFactor, column) => {
    // 中央の盛り上がり頂点は、カップ候補から外す。
    if (mound && alongFactor === 0 && lateralFactor === 0) return;
    const x = frame.center.x + frame.direction.x * frame.radiusX * alongFactor + frame.right.x * frame.radiusY * lateralFactor;
    const y = frame.center.y + frame.direction.y * frame.radiusX * alongFactor + frame.right.y * frame.radiusY * lateralFactor;
    candidates.push({ id: `${row}-${column}`, x, y, alongFactor, lateralFactor });
  }));
  return candidates;
}
function cupPosition() {
  const candidates = cupCandidates(); if (!candidates.length) return null;
  review.cupSelections ??= {}; review.cupRound ??= 0;
  const key = String(hole().number);
  let selected = candidates.find(candidate => candidate.id === review.cupSelections[key]);
  if (!selected) {
    selected = candidates[hash(`${review.title}|${hole().number}|${review.cupRound}`) % candidates.length];
    review.cupSelections[key] = selected.id;
  }
  return selected;
}
function greenGridPositionName(frame, point) {
  const along = (point.x - frame.center.x) * frame.direction.x + (point.y - frame.center.y) * frame.direction.y;
  const lateral = (point.x - frame.center.x) * frame.right.x + (point.y - frame.center.y) * frame.right.y;
  const depth = along > frame.radiusX * .2 ? '奥' : along < -frame.radiusX * .2 ? '入口側' : '中央';
  const side = lateral > frame.radiusY * .2 ? '右' : lateral < -frame.radiusY * .2 ? '左' : '';
  return `${side}${depth}`;
}
function greenWorldPoint(frame, along, lateral) {
  return { x: frame.center.x + frame.direction.x * along + frame.right.x * lateral, y: frame.center.y + frame.direction.y * along + frame.right.y * lateral };
}
function isInsideGreen(frame, point) {
  const along = (point.x - frame.center.x) * frame.direction.x + (point.y - frame.center.y) * frame.direction.y;
  const lateral = (point.x - frame.center.x) * frame.right.x + (point.y - frame.center.y) * frame.right.y;
  return (along / frame.radiusX) ** 2 + (lateral / frame.radiusY) ** 2 <= 1;
}
function readerBallPosition(frame = greenFrame()) {
  if (!frame) return null;
  if (!greenReaderBall || !isInsideGreen(frame, greenReaderBall)) greenReaderBall = greenWorldPoint(frame, -frame.radiusX * .68, 0);
  return greenReaderBall;
}
function puttRead(frame = greenFrame(), cup = cupPosition()) {
  const ball = readerBallPosition(frame);
  if (!frame || !ball || !cup) return null;
  const dx = cup.x - ball.x, dy = cup.y - ball.y, distance = Math.hypot(dx, dy) || 1;
  const direction = { x: dx / distance, y: dy / distance }, left = { x: -direction.y, y: direction.x };
  const ballHeight = terrainHeight(ball.x, ball.y), cupHeight = terrainHeight(cup.x, cup.y);
  let cross = 0;
  for (let index = 1; index < 8; index += 1) {
    const ratio = index / 8, x = ball.x + dx * ratio, y = ball.y + dy * ratio;
    cross += terrainHeight(x + left.x * .8, y + left.y * .8) - terrainHeight(x - left.x * .8, y - left.y * .8);
  }
  cross /= 7;
  const elevation = cupHeight - ballHeight;
  const rise = Math.abs(elevation) < .018 ? 'ほぼ水平' : elevation > 0 ? `上り ${Math.round(elevation * 100)}cm` : `下り ${Math.round(-elevation * 100)}cm`;
  const breakDirection = Math.abs(cross) < .008 ? 'ほぼストレート' : cross > 0 ? '右へ曲がる（スライス）' : '左へ曲がる（フック）';
  return { ball, cup, distance, elevation, rise, cross, breakDirection };
}
function rerollCup() {
  review.cupSelections ??= {}; review.cupRound = Number(review.cupRound ?? 0) + 1;
  delete review.cupSelections[String(hole().number)];
  cupPosition(); saveGenerationDirectives();
  const frame = greenFrame(), cup = cupPosition();
  ui.status.textContent = `カップ位置を再抽選しました（${frame && cup ? greenGridPositionName(frame, cup) : ''}）。平面図・断面図と旗に反映しています。`; requestDraw();
}
function surfaceAt(x, y) {
  const currentObjects = virtualObjects();
  for (const water of currentObjects.waters) {
    const center = objectPosition(water); const dx = x - center.x, dy = y - center.y;
    if ((dx * dx) / ((water.rx ?? 15) ** 2) + (dy * dy) / ((water.ry ?? 15) ** 2) <= 1) return 'water';
  }
  for (const bunker of currentObjects.bunkers) {
    const center = objectPosition(bunker), dx = x - center.x, dy = y - center.y, rotation = bunker.rotation ?? 0;
    const along = dx * Math.cos(rotation) + dy * Math.sin(rotation), across = -dx * Math.sin(rotation) + dy * Math.cos(rotation);
    if ((along * along) / ((bunker.rx ?? 11) ** 2) + (across * across) / ((bunker.ry ?? 6) ** 2) <= 1) return 'bunker';
  }
  const route = nodes(), greenNode = route.at(-1), greenShape = hole().layout?.green ?? {};
  const greenX = greenNode.x + (greenShape.offsetX ?? 0), greenY = greenNode.y + (greenShape.offsetY ?? 0);
  const greenDistance = Math.hypot((x - greenX) / (greenShape.radiusX ?? 16), (y - greenY) / (greenShape.radiusY ?? 11));
  if (greenDistance <= 1) return 'green';
  if (greenDistance <= 1.32) return 'fringe';
  const approach = greenApproachGeometry();
  if (approach) {
    const dx = x - approach.center.x, dy = y - approach.center.y;
    const beforeGreen = -(dx * approach.direction.x + dy * approach.direction.y);
    const lateral = dx * approach.right.x + dy * approach.right.y;
    if (beforeGreen >= approach.fringeRadius && beforeGreen <= approach.fairwayEnd && Math.abs(lateral) <= approach.roughHalf) {
      return Math.abs(lateral) <= approach.approachHalf ? 'approach' : 'rough';
    }
  }
  const tee = route[0];
  if (Math.hypot(x - tee.x, y - tee.y) <= 13) return 'tee';
  const routeLeg = routeLegAt({ x, y });
  if (routeLeg) {
    const fairwayHalf = routeLeg.width / 2, roughWidth = fairwayHalf;
    if (Math.abs(routeLeg.lateral) <= fairwayHalf) return 'fairway';
    if (Math.abs(routeLeg.lateral) <= fairwayHalf + roughWidth) return 'rough';
    // 樹木列の外側をOBとして低彩度の地表で区別する。
    if (Math.abs(routeLeg.lateral) <= fairwayHalf + roughWidth + 30) return 'ob';
  }
  const nearest = closestRoute({ x, y });
  return nearest.distance <= nearest.width / 2 ? 'fairway' : 'rough';
}
function worldBounds() {
  const route = nodes();
  const xs = route.map(node => node.x), ys = route.map(node => node.y);
  return { minX: Math.min(...xs) - 95, maxX: Math.max(...xs) + 95, minY: Math.min(...ys) - 65, maxY: Math.max(...ys) + 85 };
}
function resizeCanvas() {
  const rect = canvas.getBoundingClientRect(), ratio = Math.min(2, devicePixelRatio || 1);
  const width = Math.max(1, Math.round(rect.width * ratio)), height = Math.max(1, Math.round(rect.height * ratio));
  if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
}
function project(point) {
  const dx = point.x - camera.x, dy = point.y - camera.y, dz = point.z - camera.z;
  const side = dx * Math.cos(camera.yaw) - dy * Math.sin(camera.yaw);
  const forward = dx * Math.sin(camera.yaw) + dy * Math.cos(camera.yaw);
  const vertical = dz * Math.cos(camera.pitch) - forward * Math.sin(camera.pitch);
  const depth = forward * Math.cos(camera.pitch) + dz * Math.sin(camera.pitch);
  if (depth <= .7) return null;
  const focal = canvas.width / (2 * Math.tan(camera.fov * Math.PI / 360));
  // 歩行時は pitch=0 の水平線を画面中央に置く。平坦な地表は中央より下へ
  // 収まり、中央より上へ出る地表はプレイヤーから見て上り坂として読める。
  return { x: canvas.width / 2 + side * focal / depth, y: canvas.height / 2 - vertical * focal / depth, depth, scale: focal / depth };
}
function colorFor(surface, depth, x, y) {
  const shade = Math.max(.45, Math.min(1.1, 1.2 - depth / 680));
  const noise = Math.sin(x * .17 + y * .11 + generationConfig.seed * .00001) * .5 + Math.cos(x * .053 - y * .091) * .5;
  let base;
  if (surface === 'fairway') {
    const stripe = Math.floor(closestRoute({ x, y }).progress * 18) % 2;
    base = stripe ? [91, 168, 80] : [75, 150, 72];
  } else if (surface === 'green') base = [133, 196, 93];
  else if (surface === 'fringe') base = [83, 151, 73];
  else if (surface === 'approach') base = [94, 165, 76];
  else if (surface === 'tee') base = [102, 174, 83];
  else if (surface === 'water') base = [29, 127, 176 + Math.round(noise * 10)];
  else if (surface === 'bunker') base = [205 + Math.round(noise * 10), 178 + Math.round(noise * 8), 112 + Math.round(noise * 5)];
  else if (surface === 'ob') base = [38, 79, 51];
  else base = generationConfig.rough ? [43, 101, 59] : [47, 119, 66];
  const texture = surface === 'fairway' || surface === 'green' || surface === 'tee' ? noise * 4 : noise * 11;
  return `rgb(${base.map(value => Math.max(0, Math.min(255, Math.round((value + texture) * shade)))).join(',')})`;
}
function generatedTrees() {
  const route = nodes(), bounds = worldBounds(), objects = virtualObjects(), result = [];
  objects.trees.forEach(tree => { const point = anchorPosition(tree.anchor); result.push({ ...point, height: tree.height ?? 14, radius: tree.canopyRadius ?? 5.5 }); });
  objects.groves.forEach(grove => { const center = anchorPosition(grove.anchor); for (let index = 0; index < 9; index += 1) { const angle = index * 2.4; result.push({ x: center.x + Math.cos(angle) * (4 + index % 3 * 4), y: center.y + Math.sin(angle) * (4 + index % 3 * 4), height: grove.height ?? 14, radius: 4.5 + index % 2 }); } });
  const routeNodes = nodes();
  for (let leg = 1; leg < routeNodes.length; leg += 1) {
    const first = routeNodes[leg - 1], second = routeNodes[leg], length = Math.hypot(second.x - first.x, second.y - first.y) || 1;
    const direction = { x: (second.x - first.x) / length, y: (second.y - first.y) / length }, right = { x: direction.y, y: -direction.x };
    const count = Math.max(4, Math.ceil(length / 11));
    for (let index = 1; index < count; index += 1) {
      const ratio = index / count, width = (first.width ?? 30) + ((second.width ?? first.width ?? 30) - (first.width ?? 30)) * ratio;
      const offset = width + 4.5;
      for (const side of [-1, 1]) {
        const stagger = (index % 2 ? .7 : -.7);
        result.push({
          x: first.x + direction.x * (length * ratio + stagger) + right.x * offset * side,
          y: first.y + direction.y * (length * ratio + stagger) + right.y * offset * side,
          height: 5.5 + (index % 3) * .9, radius: 3.8 + (index % 2) * .55,
        });
      }
    }
  }
  const random = randomFor(generationConfig.seed ^ 0x9E3779B9), count = 18 + generationConfig.treeBoost * 34;
  for (let index = 0; index < count; index += 1) {
    const x = bounds.minX + random() * (bounds.maxX - bounds.minX), y = bounds.minY + random() * (bounds.maxY - bounds.minY);
    // 全ポイント間の帯は、上で置く整った樹木列を見せるためランダム木を入れない。
    if (surfaceAt(x, y) === 'rough' && closestRoute({ x, y }).distance > 24 && !routeLegCorridor({ x, y }, 40)) result.push({ x, y, height: 9 + random() * 8, radius: 3.5 + random() * 3 });
  }
  return result;
}
function drawTree(tree) {
  const base = project({ x: tree.x, y: tree.y, z: terrainHeight(tree.x, tree.y) });
  const top = project({ x: tree.x, y: tree.y, z: terrainHeight(tree.x, tree.y) + tree.height });
  if (!base || !top || base.depth > 650) return;
  context.strokeStyle = '#583d24'; context.lineWidth = Math.max(1, base.scale * .7); context.beginPath(); context.moveTo(base.x, base.y); context.lineTo(top.x, top.y); context.stroke();
  const radius = Math.max(2, tree.radius * top.scale); const crown = context.createRadialGradient(top.x - radius * .25, top.y - radius * .3, 1, top.x, top.y, radius);
  crown.addColorStop(0, '#77b65d'); crown.addColorStop(1, '#174a30'); context.fillStyle = crown; context.beginPath(); context.arc(top.x, top.y, radius, 0, Math.PI * 2); context.fill();
}
function drawObStakes() {
  const route = nodes();
  if (route.length < 2) return;
  for (let leg = 1; leg < route.length; leg += 1) {
    const start = route[leg - 1], end = route[leg], dx = end.x - start.x, dy = end.y - start.y;
    const length = Math.hypot(dx, dy) || 1, direction = { x: dx / length, y: dy / length }, right = { x: direction.y, y: -direction.x };
    const count = Math.max(3, Math.ceil(length / 20));
    for (let index = 1; index < count; index += 1) {
      const ratio = index / count, width = (start.width ?? 30) + ((end.width ?? start.width ?? 30) - (start.width ?? 30)) * ratio;
      for (const side of [-1, 1]) {
        const offset = width + 12;
        const x = start.x + direction.x * length * ratio + right.x * offset * side, y = start.y + direction.y * length * ratio + right.y * offset * side;
        const base = project({ x, y, z: terrainHeight(x, y) + .05 }), top = project({ x, y, z: terrainHeight(x, y) + 1.35 });
        if (!base || !top) continue;
        context.strokeStyle = '#f4f1d8'; context.lineWidth = Math.max(1, top.scale * .25); context.beginPath(); context.moveTo(base.x, base.y); context.lineTo(top.x, top.y); context.stroke();
        context.strokeStyle = '#ce4d46'; context.lineWidth = Math.max(1, top.scale * .3); context.beginPath(); context.moveTo(top.x, top.y); context.lineTo((top.x + base.x) / 2, (top.y + base.y) / 2); context.stroke();
      }
    }
  }
}
function isTerrainOccluded(point, targetHeight) {
  if (!['walk', 'green-read'].includes(camera.mode)) return false;
  const dx = point.x - camera.x, dy = point.y - camera.y, distance = Math.hypot(dx, dy);
  if (distance < 8) return false;
  // 目線からタグまでの直線上で、途中の地表が視線より高ければ遮蔽する。
  const samples = Math.min(90, Math.max(3, Math.ceil(distance / 3)));
  for (let index = 1; index < samples; index += 1) {
    const progress = index / samples, x = camera.x + dx * progress, y = camera.y + dy * progress;
    const sightHeight = camera.z + (targetHeight - camera.z) * progress;
    if (terrainHeight(x, y) + .25 > sightHeight) return true;
  }
  return false;
}
function pointPlateTexture(id) {
  if (plateTextureCache.has(id)) return plateTextureCache.get(id);
  const texture = document.createElement('canvas'); texture.width = 480; texture.height = 120;
  const textureContext = texture.getContext('2d');
  textureContext.clearRect(0, 0, texture.width, texture.height);
  textureContext.fillStyle = '#183e25'; textureContext.font = '800 54px system-ui'; textureContext.textAlign = 'center'; textureContext.textBaseline = 'middle';
  textureContext.fillText(id, texture.width / 2, texture.height / 2 + 2);
  plateTextureCache.set(id, texture);
  return texture;
}
function drawTextureOnPlate(texture, corners) {
  // Canvas 2D のアフィン変換で、タグ画像をプレートの地面方向へ貼り付ける。
  // 遠景ほど投影先が小さくなるため、文字だけが空中に残らない。
  // カメラが進行方向から読む向きに貼る。画像の上辺をプレートの遠い辺、
  // 下辺を手前の辺に対応させ、左右を反転させない。
  const [nearLeft, , farRight, farLeft] = corners;
  context.save();
  context.setTransform(
    (farRight.x - farLeft.x) / texture.width, (farRight.y - farLeft.y) / texture.width,
    (nearLeft.x - farLeft.x) / texture.height, (nearLeft.y - farLeft.y) / texture.height,
    farLeft.x, farLeft.y,
  );
  context.drawImage(texture, 0, 0); context.restore();
}
function drawRoute() {
  const source = nodes();
  // 仮想空間レビューはレイアウト確認用。通過状態でルートを削らず、
  // カメラから見える部分を常に同じ基準ルートとして表示する。
  // ポイントだけを結ぶと、カメラ近傍にあるティー等が投影面の後ろへ入った時に
  // 区間全体が消える。ルートを短い線分へ分割し、投影できる部分を描き続ける。
  const sampleCount = Math.max(40, Math.ceil(routeLength() / 3));
  context.strokeStyle = '#efffc8a8'; context.lineWidth = 1.7; context.setLineDash([6, 7]); context.beginPath();
  let drawing = false;
  for (let index = 0; index <= sampleCount; index += 1) {
    const node = routeAt(index / sampleCount);
    const point = project({ x: node.x, y: node.y, z: terrainHeight(node.x, node.y) + .38 });
    if (!point) { drawing = false; continue; }
    if (drawing) context.lineTo(point.x, point.y); else { context.moveTo(point.x, point.y); drawing = true; }
  }
  context.stroke(); context.setLineDash([]);
  if (!ui.showPoints.checked) return;
  source.forEach((node, index) => {
    if (node.kind === 'green') return;
    const tagHeight = terrainHeight(node.x, node.y) + .65;
    if (isTerrainOccluded(node, tagHeight)) return;
    const previous = source[Math.max(0, index - 1)], next = source[Math.min(source.length - 1, index + 1)];
    const dx = next.x - previous.x, dy = next.y - previous.y, length = Math.hypot(dx, dy) || 1;
    const forward = { x: dx / length, y: dy / length }, lateral = { x: forward.y, y: -forward.x };
    // 番号3桁だけを示す、芝上の控えめなタグプレート。
    const center = { x: node.x, y: node.y }, corners = [[-.7, -.18], [.7, -.18], [.7, .18], [-.7, .18]].map(([side, along]) => {
      const x = center.x + lateral.x * side + forward.x * along, y = center.y + lateral.y * side + forward.y * along;
      return project({ x, y, z: terrainHeight(x, y) + .12 });
    });
    if (corners.some(point => !point)) return;
    const plateColor = node.kind === 'tee' ? '#eadb83' : node.kind === 'green' ? '#dff2d5' : '#bcdd69';
    context.fillStyle = plateColor; context.strokeStyle = '#244a30'; context.lineWidth = 1.2; context.beginPath(); corners.forEach((point, pointIndex) => pointIndex ? context.lineTo(point.x, point.y) : context.moveTo(point.x, point.y)); context.closePath(); context.fill(); context.stroke();
    // ID は空中へ浮かせず、画像テクスチャとしてプレートへ直接貼り付ける。
    const plateLabel = node.id.match(/\d+$/)?.[0] ?? node.id;
    drawTextureOnPlate(pointPlateTexture(plateLabel), corners);
  });
}
function drawGolfMarkers() {
  const route = nodes(), tee = route[0], cup = cupPosition();
  if (!cup) return;
  const teePoint = project({ x: tee.x, y: tee.y, z: terrainHeight(tee.x, tee.y) + .2 });
  if (teePoint) {
    context.fillStyle = '#f3e6a3'; context.beginPath(); context.ellipse(teePoint.x - 4, teePoint.y, 3, 2, 0, 0, Math.PI * 2); context.ellipse(teePoint.x + 4, teePoint.y, 3, 2, 0, 0, Math.PI * 2); context.fill();
  }
  const base = project({ x: cup.x, y: cup.y, z: terrainHeight(cup.x, cup.y) });
  // プレイでは足元から見るので、旗竿を実物に近い高さと太さにする。
  const top = project({ x: cup.x, y: cup.y, z: terrainHeight(cup.x, cup.y) + (play ? 2.3 : 4.5) });
  if (!base || !top) return;
  context.strokeStyle = '#f7f7df'; context.lineWidth = Math.max(1, play ? Math.min(5, base.scale * .035) : base.scale * .28); context.beginPath(); context.moveTo(base.x, base.y); context.lineTo(top.x, top.y); context.stroke();
  const flagSize = Math.max(4, play ? Math.min(canvas.width / 16, top.scale * .55) : top.scale * 1.7); context.fillStyle = generationConfig.warm ? '#f3cc58' : '#e96c59'; context.beginPath(); context.moveTo(top.x, top.y); context.lineTo(top.x + flagSize, top.y + flagSize * .35); context.lineTo(top.x, top.y + flagSize * .72); context.closePath(); context.fill();
}
function drawCupLocator() {
  const cup = cupPosition(); if (!cup) return;
  const base = project({ x: cup.x, y: cup.y, z: terrainHeight(cup.x, cup.y) + .04 });
  const top = project({ x: cup.x, y: cup.y, z: terrainHeight(cup.x, cup.y) + 1.1 });
  if (!base || !top) return;
  context.save(); context.strokeStyle = '#ff7fcb'; context.lineWidth = Math.max(2, top.scale * .35); context.beginPath(); context.moveTo(base.x, base.y); context.lineTo(top.x, top.y); context.stroke();
  context.fillStyle = '#ff7fcb'; context.beginPath(); context.arc(base.x, base.y, Math.max(4, base.scale * .5), 0, Math.PI * 2); context.fill();
  context.fillStyle = '#fff8ff'; context.font = `800 ${Math.max(11, canvas.width / 110)}px system-ui`; context.textAlign = 'center'; context.strokeStyle = '#4d123e'; context.lineWidth = 3; context.strokeText('CUP', top.x, top.y - 8); context.fillText('CUP', top.x, top.y - 8); context.restore();
}
function drawCupHole() {
  const cup = cupPosition(); if (!cup) return;
  const point = project({ x: cup.x, y: cup.y, z: terrainHeight(cup.x, cup.y) + .03 });
  if (!point) return;
  const radius = Math.max(3.5, Math.min(8, point.scale * .16));
  context.save(); context.fillStyle = '#102419'; context.strokeStyle = '#f3f1cd'; context.lineWidth = 1.5; context.beginPath(); context.ellipse(point.x, point.y, radius, radius * .52, 0, 0, Math.PI * 2); context.fill(); context.stroke(); context.restore();
}
function isGroundLevelView() {
  return camera.mode === 'walk' || (camera.mode === 'free' && camera.z <= terrainHeight(camera.x, camera.y) + 1.7);
}
function drawNearGround() {
  if (!isGroundLevelView()) return;
  // 近距離は通常の地形タイルを透視投影すると画面外まで引き伸ばされるため、
  // カメラ基準の細かな地表メッシュを使う。座標は実際の地形上にあるので、
  // 歩くと芝の濃淡と刈り込み模様が後方へ流れて見える。
  // 遠景タイルの開始位置より十分先まで重ね、メッシュの継ぎ目を画面内へ出さない。
  const distances = [1.2, 2, 3.4, 5.5, 8.5, 12.5, 18.5, 27, 38];
  const slices = 14;
  const forward = { x: Math.sin(camera.yaw), y: Math.cos(camera.yaw) };
  const right = { x: Math.cos(camera.yaw), y: -Math.sin(camera.yaw) };
  const groundPoint = (distance, fraction) => {
    const lateral = fraction * (distance * 1.65 + 3);
    const x = camera.x + forward.x * distance + right.x * lateral;
    const y = camera.y + forward.y * distance + right.y * lateral;
    return { x, y, z: terrainHeight(x, y) };
  };
  for (let band = distances.length - 2; band >= 0; band -= 1) {
    const far = distances[band + 1], near = distances[band];
    for (let slice = 0; slice < slices; slice += 1) {
      const left = -1 + slice / slices * 2, rightFraction = -1 + (slice + 1) / slices * 2;
      const corners = [groundPoint(far, left), groundPoint(far, rightFraction), groundPoint(near, rightFraction), groundPoint(near, left)];
      const screen = corners.map(project);
      if (screen.some(point => !point)) continue;
      const center = corners.reduce((total, point) => ({ x: total.x + point.x / 4, y: total.y + point.y / 4 }), { x: 0, y: 0 });
      const depth = screen.reduce((total, point) => total + point.depth / 4, 0);
      context.fillStyle = colorFor(surfaceAt(center.x, center.y), depth, center.x, center.y);
      context.beginPath(); screen.forEach((point, index) => index ? context.lineTo(point.x, point.y) : context.moveTo(point.x, point.y)); context.closePath(); context.fill();
    }
  }
}
// カメラの後ろまで伸びる面は、手前の端で切り取る。そうしないと足元のグリーンが丸ごと消える。
function clipNear(points) {
  const depthOf = point => ((point.x - camera.x) * Math.sin(camera.yaw) + (point.y - camera.y) * Math.cos(camera.yaw)) * Math.cos(camera.pitch) + (point.z - camera.z) * Math.sin(camera.pitch);
  const out = [];
  points.forEach((a, index) => {
    const b = points[(index + 1) % points.length], da = depthOf(a) - .9, db = depthOf(b) - .9;
    if (da >= 0) out.push(a);
    if ((da >= 0) !== (db >= 0)) { const m = da / (da - db); out.push({ x: a.x + (b.x - a.x) * m, y: a.y + (b.y - a.y) * m, z: a.z + (b.z - a.z) * m }); }
  });
  return out;
}
function drawGroundPolygon(points, fillStyle) {
  const world = points.map(point => ({ x: point.x, y: point.y, z: terrainHeight(point.x, point.y) + .16 }));
  const screen = (play ? clipNear(world) : world).map(project);
  if (screen.some(point => !point) || screen.length < 3) return;
  context.fillStyle = fillStyle; context.beginPath(); screen.forEach((point, index) => index ? context.lineTo(point.x, point.y) : context.moveTo(point.x, point.y)); context.closePath(); context.fill();
}
function drawProjectedGroundLine(points, color, width = 1, dash = [], heightAt = point => terrainHeight(point.x, point.y) + .24) {
  context.save(); context.strokeStyle = color; context.lineWidth = width; context.setLineDash(dash); context.beginPath();
  let drawing = false;
  points.forEach(point => {
    const screen = project({ x: point.x, y: point.y, z: heightAt(point) });
    if (!screen) { drawing = false; return; }
    if (drawing) context.lineTo(screen.x, screen.y); else { context.moveTo(screen.x, screen.y); drawing = true; }
  });
  context.stroke(); context.restore();
}
function drawScreenArrow(from, to, color, width) {
  if (!from || !to) return;
  const angle = Math.atan2(to.y - from.y, to.x - from.x), head = Math.max(5, width * 4);
  context.save(); context.strokeStyle = color; context.fillStyle = color; context.lineWidth = width;
  context.beginPath(); context.moveTo(from.x, from.y); context.lineTo(to.x, to.y); context.stroke();
  context.beginPath(); context.moveTo(to.x, to.y); context.lineTo(to.x - Math.cos(angle - .48) * head, to.y - Math.sin(angle - .48) * head); context.lineTo(to.x - Math.cos(angle + .48) * head, to.y - Math.sin(angle + .48) * head); context.closePath(); context.fill(); context.restore();
}
function drawGroundLabel(text, point, color) {
  const screen = project({ x: point.x, y: point.y, z: terrainHeight(point.x, point.y) + .48 });
  if (!screen) return;
  context.save(); context.font = `800 ${Math.max(11, canvas.width / 110)}px system-ui`; context.textAlign = 'center'; context.textBaseline = 'middle'; context.strokeStyle = '#063126'; context.lineWidth = 3; context.strokeText(text, screen.x, screen.y); context.fillStyle = color; context.fillText(text, screen.x, screen.y); context.restore();
}
function drawGreenPlanInset(frame, cup) {
  const panelWidth = 182, panelHeight = 206, x = Math.max(12, canvas.width - panelWidth - 12), y = canvas.height - panelHeight - 44;
  const centerX = x + panelWidth / 2, centerY = y + 100, radius = 53;
  context.save(); context.fillStyle = '#062b20e8'; context.fillRect(x, y, panelWidth, panelHeight);
  context.fillStyle = '#eaffd6'; context.font = `${Math.max(11, canvas.width / 112)}px system-ui`; context.textAlign = 'center'; context.fillText('グリーン平面図（奥→入口）', centerX, y + 17);
  context.fillStyle = '#76b85b'; context.beginPath(); context.arc(centerX, centerY, radius, 0, Math.PI * 2); context.fill(); context.strokeStyle = '#dfffc4'; context.lineWidth = 1.2; context.stroke();
  context.strokeStyle = '#f5a65b'; [14, 29, 43].forEach(value => { context.beginPath(); context.arc(centerX, centerY, value, 0, Math.PI * 2); context.stroke(); });
  drawScreenArrow({ x: centerX, y: centerY - 36 }, { x: centerX, y: centerY + 36 }, '#83d9ff', 2.6);
  drawScreenArrow({ x: centerX + 20, y: centerY - 28 }, { x: centerX + 20, y: centerY + 28 }, '#f4d46d', 1.8);
  context.fillStyle = '#83d9ff'; context.fillText('奥・高', centerX, centerY - radius - 7); context.fillText('入口・低', centerX, centerY + radius + 15);
  const cupAlong = (cup.x - frame.center.x) * frame.direction.x + (cup.y - frame.center.y) * frame.direction.y;
  const cupLateral = (cup.x - frame.center.x) * frame.right.x + (cup.y - frame.center.y) * frame.right.y;
  const cupX = centerX + cupLateral / frame.radiusY * radius, cupY = centerY - cupAlong / frame.radiusX * radius;
  context.fillStyle = '#ff7fcb'; context.beginPath(); context.arc(cupX, cupY, 5, 0, Math.PI * 2); context.fill(); context.fillStyle = '#ffffff'; context.fillText('CUP', cupX, cupY + 4);
  if (camera.mode === 'green-read') {
    const ball = readerBallPosition(frame);
    const ballAlong = (ball.x - frame.center.x) * frame.direction.x + (ball.y - frame.center.y) * frame.direction.y;
    const ballLateral = (ball.x - frame.center.x) * frame.right.x + (ball.y - frame.center.y) * frame.right.y;
    const ballX = centerX + ballLateral / frame.radiusY * radius, ballY = centerY - ballAlong / frame.radiusX * radius;
    context.fillStyle = '#ffffff'; context.strokeStyle = '#153729'; context.lineWidth = 1.5; context.beginPath(); context.arc(ballX, ballY, 5, 0, Math.PI * 2); context.fill(); context.stroke();
    context.fillStyle = '#ffffff'; context.fillText('BALL', ballX, ballY + 15);
  }
  context.textAlign = 'left'; context.fillStyle = '#eaffd6'; context.fillText(`CUP：${greenGridPositionName(frame, cup)}`, x + 10, y + panelHeight - 30); context.fillText('青：下り　黄：芝目　橙：盛り', x + 10, y + panelHeight - 10); context.restore();
}
function drawGreenProfiles(frame, cup) {
  const x = 18, y = canvas.height - 234, width = 356, height = 178;
  const read = puttRead(frame, cup); if (!read) return;
  const direction = { x: (read.cup.x - read.ball.x) / read.distance, y: (read.cup.y - read.ball.y) / read.distance };
  const left = { x: -direction.y, y: direction.x };
  const samples = Array.from({ length: 41 }, (_, index) => {
    const ratio = index / 40, point = { x: read.ball.x + (read.cup.x - read.ball.x) * ratio, y: read.ball.y + (read.cup.y - read.ball.y) * ratio };
    const cross = terrainHeight(point.x + left.x * .8, point.y + left.y * .8) - terrainHeight(point.x - left.x * .8, point.y - left.y * .8);
    return { ratio, height: terrainHeight(point.x, point.y), cross };
  });
  samples.forEach((sample, index) => {
    const before = samples[Math.max(0, index - 1)], after = samples[Math.min(samples.length - 1, index + 1)];
    sample.grade = (after.height - before.height) / Math.max(.01, (after.ratio - before.ratio) * read.distance);
  });
  const slopeChart = { x: x + 28, y: y + 30, width: 316, height: 48 }, breakChart = { x: x + 28, y: y + 117, width: 316, height: 48 };
  const drawFrame = chart => { context.strokeStyle = '#83b87a88'; context.lineWidth = 1; context.strokeRect(chart.x, chart.y, chart.width, chart.height); };
  const drawBaseline = chart => { const baseline = chart.y + chart.height / 2; context.strokeStyle = '#83b87a88'; context.setLineDash([3, 3]); context.beginPath(); context.moveTo(chart.x, baseline); context.lineTo(chart.x + chart.width, baseline); context.stroke(); context.setLineDash([]); return baseline; };
  const maxGrade = Math.max(.005, ...samples.map(item => Math.abs(item.grade)));
  const maxCross = Math.max(.01, ...samples.map(item => Math.abs(item.cross)));
  context.save(); context.fillStyle = '#062b20e8'; context.fillRect(x, y, width, height); context.font = `${Math.max(10, canvas.width / 130)}px system-ui`; context.textAlign = 'left';
  context.fillStyle = '#eaffd6'; context.font = `${Math.max(11, canvas.width / 112)}px system-ui`; context.fillText('パットラインの傾向（BALL → CUP）', x + 9, y + 16);
  drawFrame(slopeChart); const slopeBaseline = drawBaseline(slopeChart); context.strokeStyle = '#f5a65b'; context.lineWidth = 2; context.beginPath();
  samples.forEach((item, index) => { const px = slopeChart.x + item.ratio * slopeChart.width, py = slopeBaseline - item.grade / maxGrade * (slopeChart.height * .42); index ? context.lineTo(px, py) : context.moveTo(px, py); }); context.stroke();
  context.fillStyle = '#eaffd6'; context.font = `${Math.max(10, canvas.width / 130)}px system-ui`; context.fillText('進行傾斜：上＝上り　中央＝水平　下＝下り', slopeChart.x, y + 18); context.fillText('BALL', slopeChart.x, slopeChart.y + slopeChart.height + 13); context.textAlign = 'right'; context.fillText('CUP', slopeChart.x + slopeChart.width, slopeChart.y + slopeChart.height + 13);
  drawFrame(breakChart); const breakBaseline = drawBaseline(breakChart); context.strokeStyle = '#9feaff'; context.lineWidth = 2; context.beginPath();
  samples.forEach((item, index) => { const px = breakChart.x + item.ratio * breakChart.width, py = breakBaseline + item.cross / maxCross * (breakChart.height * .42); index ? context.lineTo(px, py) : context.moveTo(px, py); }); context.stroke();
  context.fillStyle = '#eaffd6'; context.textAlign = 'left'; context.fillText('左右の切れ：上＝フック　中央＝直進　下＝スライス', breakChart.x, y + 105); context.fillText('BALL', breakChart.x, breakChart.y + breakChart.height + 13); context.textAlign = 'right'; context.fillText('CUP', breakChart.x + breakChart.width, breakChart.y + breakChart.height + 13);
  context.restore();
}
function drawGreenGuide() {
  if (!ui.showGreenGuide.checked) return;
  const route = nodes(), greenNode = route.at(-1), previous = route.at(-2), shape = hole().layout?.green;
  if (!greenNode || !previous || !shape) return;
  const frame = greenFrame(), cup = cupPosition();
  // 読取画面では、グリーン面から浮いて見える矢印・同心円は使わない。
  // 実際の地表とカップを主役にし、読取情報は下の平面図・断面図へ集約する。
  if (camera.mode === 'green-read') {
    if (frame && cup) {
      drawGreenPlanInset(frame, cup);
      if (ui.showGreenMesh.checked) drawGreenProfiles(frame, cup);
    }
    return;
  }
  const center = { x: greenNode.x + (shape.offsetX ?? 0), y: greenNode.y + (shape.offsetY ?? 0) };
  const radiusX = shape.radiusX ?? 16, radiusY = shape.radiusY ?? 11;
  const dx = center.x - previous.x, dy = center.y - previous.y, length = Math.hypot(dx, dy) || 1;
  const direction = { x: dx / length, y: dy / length }, right = { x: direction.y, y: -direction.x };
  // 青は受け傾斜の下り方向（奥から入口）、黄は芝目の方向を示す。
  const slopeStart = { x: center.x + direction.x * 8, y: center.y + direction.y * 8 }, slopeEnd = { x: center.x - direction.x * 8, y: center.y - direction.y * 8 };
  const slopeFrom = project({ ...slopeStart, z: terrainHeight(slopeStart.x, slopeStart.y) + .32 }), slopeTo = project({ ...slopeEnd, z: terrainHeight(slopeEnd.x, slopeEnd.y) + .32 });
  drawScreenArrow(slopeFrom, slopeTo, '#83d9ff', 3.1);
  const grainStart = { x: center.x + direction.x * 6 + right.x * 7, y: center.y + direction.y * 6 + right.y * 7 };
  const grainEnd = { x: center.x - direction.x * 6 + right.x * 7, y: center.y - direction.y * 6 + right.y * 7 };
  const grainFrom = project({ ...grainStart, z: terrainHeight(grainStart.x, grainStart.y) + .31 }), grainTo = project({ ...grainEnd, z: terrainHeight(grainEnd.x, grainEnd.y) + .31 });
  drawScreenArrow(grainFrom, grainTo, '#f4d46d', 2.1);
  drawGroundLabel('芝目', { x: (grainStart.x + grainEnd.x) / 2, y: (grainStart.y + grainEnd.y) / 2 }, '#f4d46d');
  const mound = hole().layout?.virtualSpaceGeneration?.green?.undulations?.find(item => item.type === 'mound' && item.position === 'center');
  const moundRadius = Number(mound?.radiusYd) * .9144;
  if (Number.isFinite(moundRadius)) [moundRadius * .45, moundRadius * .75, moundRadius].forEach(radius => {
    drawProjectedGroundLine(Array.from({ length: 33 }, (_, index) => {
      const angle = index / 32 * Math.PI * 2;
      return { x: center.x + Math.cos(angle) * radius, y: center.y + Math.sin(angle) * radius };
    }), '#f5a65b', 1.25);
  });
  if (frame && cup) {
    drawGreenPlanInset(frame, cup);
  }
}
function drawGreenReaderSurface() {
  if (camera.mode !== 'green-read') return;
  const frame = greenFrame();
  if (!frame) return;
  const heightBounds = greenReaderHeightBounds(frame);
  // 通常地形（10m 方眼）より細かな、実際の地表に沿うグリーン面。
  // 線は描かず、アンジュレーションを地面そのものとして見せる。
  const spacing = .7, tiles = [];
  for (let along = -frame.radiusX; along < frame.radiusX; along += spacing) for (let lateral = -frame.radiusY; lateral < frame.radiusY; lateral += spacing) {
    const localCorners = [[along, lateral], [along + spacing, lateral], [along + spacing, lateral + spacing], [along, lateral + spacing]];
    if (!localCorners.every(([a, l]) => (a / frame.radiusX) ** 2 + (l / frame.radiusY) ** 2 <= 1.01)) continue;
    const points = localCorners.map(([a, l]) => {
      const x = frame.center.x + frame.direction.x * a + frame.right.x * l;
      const y = frame.center.y + frame.direction.y * a + frame.right.y * l;
      return project({ x, y, z: terrainHeight(x, y) + .18 });
    });
    if (points.some(point => !point)) continue;
    const depth = points.reduce((sum, point) => sum + point.depth, 0) / points.length;
    tiles.push({ points, depth, along, lateral });
  }
  tiles.sort((a, b) => b.depth - a.depth).forEach(tile => {
    const x = frame.center.x + frame.direction.x * (tile.along + spacing / 2) + frame.right.x * (tile.lateral + spacing / 2);
    const y = frame.center.y + frame.direction.y * (tile.along + spacing / 2) + frame.right.y * (tile.lateral + spacing / 2);
    context.fillStyle = greenReaderSurfaceColor(terrainHeight(x, y), heightBounds, x, y);
    context.beginPath(); tile.points.forEach((point, index) => index ? context.lineTo(point.x, point.y) : context.moveTo(point.x, point.y)); context.closePath(); context.fill();
  });
}
function greenReaderHeightBounds(frame) {
  const heights = [];
  for (let along = -frame.radiusX; along <= frame.radiusX; along += 2) for (let lateral = -frame.radiusY; lateral <= frame.radiusY; lateral += 2) {
    const point = greenWorldPoint(frame, along, lateral);
    if (isInsideGreen(frame, point)) heights.push(terrainHeight(point.x, point.y));
  }
  return { min: Math.min(...heights), max: Math.max(...heights) };
}
function greenReaderSurfaceColor(height, bounds, x, y) {
  const ratio = Math.max(0, Math.min(1, (height - bounds.min) / Math.max(.01, bounds.max - bounds.min)));
  // 高い面ほど明るく、低い面ほど濃くする。芝の色として保ちつつ高低差を読める。
  const low = [89, 165, 73], high = [178, 224, 101];
  const noise = Math.sin(x * .19 + y * .12) * 2;
  return `rgb(${low.map((value, index) => Math.round(value + (high[index] - value) * ratio + noise)).join(',')})`;
}
function drawReaderContours() {
  if (camera.mode !== 'green-read') return;
  const frame = greenFrame();
  if (!frame) return;
  const bounds = greenReaderHeightBounds(frame), interval = .04, step = 1;
  const first = Math.ceil(bounds.min / interval) * interval;
  context.save(); context.strokeStyle = '#efffd080'; context.lineWidth = Math.max(1, canvas.width / 1200);
  for (let level = first; level < bounds.max; level += interval) {
    context.beginPath();
    for (let along = -frame.radiusX; along < frame.radiusX; along += step) for (let lateral = -frame.radiusY; lateral < frame.radiusY; lateral += step) {
      const local = [[along, lateral], [along + step, lateral], [along + step, lateral + step], [along, lateral + step]];
      const world = local.map(([a, l]) => greenWorldPoint(frame, a, l));
      if (!world.every(point => isInsideGreen(frame, point))) continue;
      const heights = world.map(point => terrainHeight(point.x, point.y)), hits = [];
      [[0, 1], [1, 2], [2, 3], [3, 0]].forEach(([from, to]) => {
        const a = heights[from] - level, b = heights[to] - level;
        if (a === b || a * b > 0) return;
        const ratio = a / (a - b);
        hits.push({ x: world[from].x + (world[to].x - world[from].x) * ratio, y: world[from].y + (world[to].y - world[from].y) * ratio });
      });
      if (hits.length < 2) continue;
      const start = project({ ...hits[0], z: terrainHeight(hits[0].x, hits[0].y) + .205 });
      const end = project({ ...hits[hits.length - 1], z: terrainHeight(hits[hits.length - 1].x, hits[hits.length - 1].y) + .205 });
      if (start && end) { context.moveTo(start.x, start.y); context.lineTo(end.x, end.y); }
    }
    context.stroke();
  }
  context.restore();
}
function drawPuttReadSummary(read) {
  const x = 18, y = canvas.height - 320, width = 310, height = 70;
  const grade = Math.abs(read.elevation / read.distance * 100).toFixed(1);
  context.save(); context.fillStyle = '#062b20e8'; context.fillRect(x, y, width, height);
  context.fillStyle = '#eaffd6'; context.font = `800 ${Math.max(11, canvas.width / 112)}px system-ui`; context.textAlign = 'left';
  context.fillText('パット読取（白 BALL → 黒 CUP）', x + 10, y + 18);
  context.fillStyle = '#ffffff'; context.fillText(`${read.rise} ・ ${grade}% ・ ${read.distance.toFixed(1)}m`, x + 10, y + 39);
  context.fillStyle = read.breakDirection.includes('左') ? '#9feaff' : read.breakDirection.includes('右') ? '#ffd985' : '#dfffc4';
  context.fillText(`傾斜による曲がり：${read.breakDirection}`, x + 10, y + 58);
  context.restore();
}
function drawPuttReadOverlay() {
  if (camera.mode !== 'green-read') return;
  const read = puttRead();
  if (!read) return;
  const points = Array.from({ length: 25 }, (_, index) => {
    const ratio = index / 24;
    return { x: read.ball.x + (read.cup.x - read.ball.x) * ratio, y: read.ball.y + (read.cup.y - read.ball.y) * ratio };
  });
  drawProjectedGroundLine(points, '#f7ffe0', 1.7, [7, 5], point => terrainHeight(point.x, point.y) + .23);
  const ball = project({ x: read.ball.x, y: read.ball.y, z: terrainHeight(read.ball.x, read.ball.y) + .23 });
  if (ball) {
    const radius = Math.max(3.5, Math.min(7, ball.scale * .13));
    context.save(); context.fillStyle = '#ffffff'; context.strokeStyle = '#173427'; context.lineWidth = 1.5; context.beginPath(); context.arc(ball.x, ball.y, radius, 0, Math.PI * 2); context.fill(); context.stroke(); context.restore();
  }
  drawPuttReadSummary(read);
}
function drawGreenApproachSurface() {
  const approach = greenApproachGeometry();
  if (!approach) return;
  const pointAt = (beforeGreen, lateral) => ({
    x: approach.center.x - approach.direction.x * beforeGreen + approach.right.x * lateral,
    y: approach.center.y - approach.direction.y * beforeGreen + approach.right.y * lateral,
  });
  // 既存のフェアウェイリボンを短いラフ帯で覆い、中央だけを花道として残す。
  drawGroundPolygon([
    pointAt(approach.fairwayEnd, -approach.roughHalf), pointAt(approach.fringeRadius, -approach.roughHalf),
    pointAt(approach.fringeRadius, approach.roughHalf), pointAt(approach.fairwayEnd, approach.roughHalf),
  ], '#397943');
  drawGroundPolygon([
    pointAt(approach.fairwayEnd, -approach.approachHalf), pointAt(approach.fringeRadius, -approach.approachHalf),
    pointAt(approach.fringeRadius, approach.approachHalf), pointAt(approach.fairwayEnd, approach.approachHalf),
  ], '#619f51');
}
function drawSmoothCourseSurfaces() {
  // 全ポイント間で、フェアウェイ幅の半分を各側にラフとして連続描画する。
  const opening = nodes();
  for (let leg = 1; leg < opening.length; leg += 1) {
    const start = opening[leg - 1], end = opening[leg], dx = end.x - start.x, dy = end.y - start.y;
    const length = Math.hypot(dx, dy) || 1, direction = { x: dx / length, y: dy / length }, right = { x: direction.y, y: -direction.x };
    const samples = Math.max(16, Math.ceil(length / 6));
    for (let index = 0; index < samples; index += 1) {
      const points = [index / samples, (index + 1) / samples].map(ratio => {
        const width = (start.width ?? 30) + ((end.width ?? start.width ?? 30) - (start.width ?? 30)) * ratio;
        const center = { x: start.x + direction.x * length * ratio, y: start.y + direction.y * length * ratio };
        return { center, fairwayHalf: width / 2, outer: width };
      });
      for (const side of [-1, 1]) {
        const innerA = { x: points[0].center.x + right.x * points[0].fairwayHalf * side, y: points[0].center.y + right.y * points[0].fairwayHalf * side };
        const outerA = { x: points[0].center.x + right.x * points[0].outer * side, y: points[0].center.y + right.y * points[0].outer * side };
        const innerB = { x: points[1].center.x + right.x * points[1].fairwayHalf * side, y: points[1].center.y + right.y * points[1].fairwayHalf * side };
        const outerB = { x: points[1].center.x + right.x * points[1].outer * side, y: points[1].center.y + right.y * points[1].outer * side };
        drawGroundPolygon([innerA, innerB, outerB, outerA], index % 2 ? '#3d8547' : '#367b42');
      }
    }
  }
  const total = routeLength(), samples = Math.max(44, Math.ceil(total / 7)), greenApproach = greenApproachGeometry();
  const strips = [];
  for (let index = 0; index <= samples; index += 1) {
    const point = routeAt(index / samples), half = point.width / 2;
    if (greenApproach) {
      const dx = point.x - greenApproach.center.x, dy = point.y - greenApproach.center.y;
      const beforeGreen = -(dx * greenApproach.direction.x + dy * greenApproach.direction.y);
      // 花道・ラフ・グリーンの上へ、フェアウェイの縞模様を重ねない。
      if (beforeGreen < greenApproach.fairwayEnd) break;
    }
    strips.push({
      left: { x: point.x + point.direction.y * half, y: point.y - point.direction.x * half },
      right: { x: point.x - point.direction.y * half, y: point.y + point.direction.x * half },
    });
  }
  // 短い連続四角形を経路に沿ってつなぎ、タイル状の段差をなくす。
  for (let index = 0; index < strips.length - 1; index += 1) {
    const color = Math.floor(index / 3) % 2 ? '#66ad55' : '#559d4c';
    drawGroundPolygon([strips[index].left, strips[index + 1].left, strips[index + 1].right, strips[index].right], color);
  }
  drawGreenApproachSurface();
  const objects = virtualObjects();
  const ellipse = (center, rx, ry, color, rotation = 0) => drawGroundPolygon(Array.from({ length: 28 }, (_, index) => {
    const angle = index / 28 * Math.PI * 2;
    const localX = Math.cos(angle) * rx, localY = Math.sin(angle) * ry;
    return { x: center.x + localX * Math.cos(rotation) - localY * Math.sin(rotation), y: center.y + localX * Math.sin(rotation) + localY * Math.cos(rotation) };
  }), color);
  objects.waters.forEach(water => ellipse(objectPosition(water), water.rx ?? 15, water.ry ?? 18, '#267fac', water.rotation ?? 0));
  objects.bunkers.forEach(bunker => ellipse(objectPosition(bunker), bunker.rx ?? 11, bunker.ry ?? 6, '#d5b66f', bunker.rotation ?? 0));
  const end = nodes().at(-1), shape = hole().layout?.green ?? {};
  // 読取画面では上の細分化した実地形を使うため、平坦な楕円で覆わない。
  if (camera.mode !== 'green-read') ellipse({ x: end.x + (shape.offsetX ?? 0), y: end.y + (shape.offsetY ?? 0) }, shape.radiusX ?? 16, shape.radiusY ?? 11, '#91ce60');
}
function drawHorizonGuide() {
  if (!isGroundLevelView()) return;
  const y = canvas.height / 2;
  context.save(); context.setLineDash([10, 9]); context.strokeStyle = '#f4ffd988'; context.lineWidth = Math.max(1, canvas.width / 1200);
  context.beginPath(); context.moveTo(0, y); context.lineTo(canvas.width, y); context.stroke(); context.setLineDash([]);
  context.fillStyle = '#f4ffd9'; context.font = `800 ${Math.max(11, canvas.width / 95)}px system-ui`; context.textAlign = 'left'; context.strokeStyle = '#062218'; context.lineWidth = 3;
  context.strokeText('視線基準 0 m', 14, y - 8); context.fillText('視線基準 0 m', 14, y - 8); context.restore();
}
function drawScene() {
  resizeCanvas();
  const width = canvas.width, height = canvas.height, sky = context.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, generationConfig.warm ? '#6b4d55' : '#4d9bad'); sky.addColorStop(.58, generationConfig.warm ? '#e3a66d' : '#b8e0d0'); sky.addColorStop(1, '#275b3a'); context.fillStyle = sky; context.fillRect(0, 0, width, height);
  if (generationConfig.mist) { const mist = context.createLinearGradient(0, height * .34, 0, height); mist.addColorStop(0, '#e8f7e844'); mist.addColorStop(1, '#e8f7e800'); context.fillStyle = mist; context.fillRect(0, 0, width, height); }
  drawNearGround();
  const bounds = worldBounds(), step = 10, tiles = [];
  for (let y = Math.floor(bounds.minY / step) * step; y < bounds.maxY; y += step) for (let x = Math.floor(bounds.minX / step) * step; x < bounds.maxX; x += step) {
    const points = [{ x, y }, { x: x + step, y }, { x: x + step, y: y + step }, { x, y: y + step }].map(point => project({ ...point, z: terrainHeight(point.x, point.y) }));
    // 目の前のタイルは透視投影で無限に引き伸ばされるため、歩行時には
    // 上で描いた近景芝へ譲る。これで足元が水色に抜けるのを防ぐ。
    if (points.some(point => !point) || (isGroundLevelView() && points.some(point => point.depth < 12))) continue;
    const depth = points.reduce((sum, point) => sum + point.depth, 0) / points.length;
    if (depth < 2 || depth > 700) continue;
    tiles.push({ points, depth, surface: surfaceAt(x + step / 2, y + step / 2), x: x + step / 2, y: y + step / 2 });
  }
  tiles.sort((a, b) => b.depth - a.depth).forEach(tile => { context.fillStyle = colorFor(tile.surface, tile.depth, tile.x, tile.y); context.beginPath(); tile.points.forEach((point, index) => index ? context.lineTo(point.x, point.y) : context.moveTo(point.x, point.y)); context.closePath(); context.fill(); });
  if (!play) drawGreenReaderSurface();
  drawSmoothCourseSurfaces();
  play?.ground?.(context); // 地面に重ねる情報。木や旗より先に描く。
  if (!play) { drawReaderContours(); drawGreenGuide(); }
  // 起伏読取では、簡易描画で奥の木がグリーン手前へ重なるのを避けるため景観を隠す。
  if (camera.mode !== 'green-read') {
    generatedTrees().map(tree => ({ tree, point: project({ x: tree.x, y: tree.y, z: terrainHeight(tree.x, tree.y) }) })).filter(item => item.point).sort((a, b) => b.point.depth - a.point.depth).forEach(item => drawTree(item.tree));
    drawObStakes();
  }
  if (play) {
    drawGolfMarkers();
    drawCupHole();
    play.overlay?.(context);
  } else if (camera.mode === 'green-read') {
    drawPuttReadOverlay();
    drawCupHole();
    drawHorizonGuide();
  } else {
    drawRoute();
    drawGolfMarkers();
    drawHorizonGuide();
  }
  frameRequested = false;
}
function requestDraw() { if (!frameRequested) { frameRequested = true; requestAnimationFrame(drawScene); } }
function placeCamera(target) { Object.assign(camera, target); requestDraw(); }
function moveToInitialReviewView() {
  // 初期表示は自由視点のまま、ティーに立ったプレイヤー目線で次のポイントを向く。
  const tee = nodes()[0], next = nodes()[1] ?? tee;
  placeCamera({
    x: tee.x, y: tee.y, z: terrainHeight(tee.x, tee.y) + 1.65,
    yaw: Math.atan2(next.x - tee.x, next.y - tee.y), pitch: 0, fov: 62,
  });
}
function leaveGreenReaderForNavigation() { if (camera.mode === 'green-read') setMode('free'); }
function moveToOverview() { leaveGreenReaderForNavigation(); const bounds = worldBounds(); placeCamera({ x: (bounds.minX + bounds.maxX) / 2, y: bounds.minY - 75, z: 85, yaw: 0, pitch: .55, fov: 58 }); }
function moveToTee() {
  const route = nodes(), tee = route[0], next = route[1] ?? tee;
  setMode('walk');
  placeCamera({ x: tee.x, y: tee.y, z: terrainHeight(tee.x, tee.y) + 1.65, yaw: Math.atan2(next.x - tee.x, next.y - tee.y), pitch: 0, fov: 62 });
  ui.help.textContent = `ティーに立ち、次のポイント ${next.id} を見ています。W/A/S/D または矢印で歩けます。`;
}
function moveToGreen() {
  const frame = greenFrame(), cup = cupPosition();
  if (!frame || !cup) return;
  // グリーン入口寄りに立ち、カップへ向ける。カップの上には移動しない。
  const position = greenWorldPoint(frame, -frame.radiusX * .58, 0);
  setMode('walk');
  placeCamera({ x: position.x, y: position.y, z: terrainHeight(position.x, position.y) + 1.65, yaw: Math.atan2(cup.x - position.x, cup.y - position.y), pitch: 0, fov: 62 });
  ui.help.textContent = `グリーン入口側に立ち、カップ（${greenGridPositionName(frame, cup)}）を見ています。W/A/S/D または矢印で歩けます。`;
}
function moveToGreenReader() {
  const route = nodes(), previous = route.at(-2), end = route.at(-1), shape = hole().layout?.green ?? {};
  if (!previous || !end) return;
  const center = { x: end.x + (shape.offsetX ?? 0), y: end.y + (shape.offsetY ?? 0) };
  const dx = center.x - previous.x, dy = center.y - previous.y, length = Math.hypot(dx, dy) || 1;
  const direction = { x: dx / length, y: dy / length }, radius = Math.max(shape.radiusX ?? 16, shape.radiusY ?? 11);
  // 花道側の少し上空から、実際のグリーン面を斜めに見下ろす。
  const viewDistance = radius + 12, viewHeight = 8;
  const x = center.x - direction.x * viewDistance, y = center.y - direction.y * viewDistance;
  greenReaderArea = { center, radiusX: (shape.radiusX ?? radius) + 12, radiusY: (shape.radiusY ?? radius) + 12 };
  // 読取の基準となるボールは、まず入口側中央に置く。グリーン面のクリックで移動できる。
  const frameForBall = greenFrame();
  greenReaderBall = frameForBall ? greenWorldPoint(frameForBall, -frameForBall.radiusX * .68, 0) : null;
  setMode('green-read'); ui.showGreenGuide.checked = true; ui.showGreenMesh.checked = true;
  placeCamera({ x, y, z: terrainHeight(x, y) + viewHeight, yaw: Math.atan2(center.x - x, center.y - y), pitch: -Math.atan2(viewHeight, viewDistance), fov: 65 });
  const frame = greenFrame(), cup = cupPosition();
  ui.help.textContent = `グリーン読取：白いボールから黒いカップ穴への上り下り・曲がりを読みます。カップは${frame && cup ? greenGridPositionName(frame, cup) : '未設定'}。グリーン面をクリックするとボール位置を変更できます。`;
}
function setMode(mode) {
  camera.mode = mode;
  pitchCalibration = null;
  if (mode !== 'green-read') { greenReaderArea = null; greenReaderBall = null; }
  ui.free.classList.toggle('is-active', mode === 'free'); ui.walk.classList.toggle('is-active', mode === 'walk'); ui.greenReader.classList.toggle('is-active', mode === 'green-read');
  ui.help.textContent = mode === 'walk' ? 'プレイヤー目線の一人称視点です。前進中に画面をクリックすると、その方向へ進みます。ドラッグ中は上下も見られ、離すと水平視線へ戻ります。Shift でさらに加速します。' : mode === 'green-read' ? 'グリーン読取：白いボールから黒いカップ穴へのラインを読みます。グリーン面をクリックしてボール位置を置き、上り下り・曲がりと等高線を確認します。' : 'ドラッグで視線を回転。W/A/S/D または矢印で移動、Q/E で上下、ホイールで拡大縮小。';
  if (mode === 'walk') {
    // 現在地と向きは保ち、高度だけをプレイヤーの目線へ合わせる。
    camera.z = terrainHeight(camera.x, camera.y) + 1.65;
    camera.pitch = 0;
    camera.fov = Math.max(62, camera.fov);
  }
  requestDraw();
}
function updateMovement(now) {
  const seconds = Math.min(.05, (now - lastFrame) / 1000); lastFrame = now;
  if (pitchCalibration) {
    const progress = Math.min(1, (now - pitchCalibration.startedAt) / pitchCalibration.duration);
    // ease-out で「すーっと」水平へ戻し、最後だけ急に止まらないようにする。
    const eased = 1 - (1 - progress) ** 3;
    camera.pitch = pitchCalibration.from * (1 - eased);
    if (progress === 1) { camera.pitch = 0; pitchCalibration = null; }
    requestDraw();
  }
  const forward = (keys.has('w') || keys.has('arrowup') ? 1 : 0) - (keys.has('s') || keys.has('arrowdown') ? 1 : 0);
  const side = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
  const vertical = (keys.has('q') ? 1 : 0) - (keys.has('e') ? 1 : 0);
  if (forward || side || (vertical && camera.mode === 'free')) {
    // レビューでは実際の歩行速度よりも確認のテンポを優先する。
    const speed = (camera.mode === 'walk' ? 22 : camera.mode === 'green-read' ? 8 : 42) * (keys.has('shift') ? 1.8 : 1) * seconds;
    camera.x += Math.sin(camera.yaw) * forward * speed + Math.cos(camera.yaw) * side * speed;
    camera.y += Math.cos(camera.yaw) * forward * speed - Math.sin(camera.yaw) * side * speed;
    if (camera.mode === 'green-read' && greenReaderArea) {
      const dx = camera.x - greenReaderArea.center.x, dy = camera.y - greenReaderArea.center.y;
      const radial = Math.hypot(dx / greenReaderArea.radiusX, dy / greenReaderArea.radiusY);
      if (radial > 1) { camera.x = greenReaderArea.center.x + dx / radial; camera.y = greenReaderArea.center.y + dy / radial; }
    }
    if (camera.mode === 'free') {
      // 自由視点でもプレイヤーの目線高（地表＋1.6m）より下へ潜らない。
      // 水平移動で高い地形へ入った場合も同じ下限を使う。
      camera.z = Math.max(terrainHeight(camera.x, camera.y) + 1.6, camera.z + vertical * speed);
    }
    else camera.z = terrainHeight(camera.x, camera.y) + (camera.mode === 'green-read' ? 8 : 1.65);
    requestDraw();
  }
  requestAnimationFrame(updateMovement);
}
function renderReviewInfo() {
  ui.title.textContent = `${review.title} — 仮想空間レビュー`;
  ui.hole.replaceChildren(); review.sourceBrief.holes.forEach((item, index) => { const option = document.createElement('option'); option.value = index; option.textContent = `HOLE ${String(item.number).padStart(2, '0')} ・ Par ${item.par}`; ui.hole.append(option); });
  ui.hole.value = String(holeIndex); ui.holeMeta.textContent = `HOLE ${String(hole().number).padStart(2, '0')} ・ Par ${hole().par}`; ui.generationMeta.textContent = '編集レビュー';
  ui.points.replaceChildren(); nodes().forEach(node => { const token = document.createElement('code'); token.textContent = node.id; ui.points.append(token); });
}
/* ---- 傾斜データ ---- */
// 傾斜は、生成指示への回答（このデータ）を登録して作る。形の意味は slopeDelta を参照。
const SLOPE_REQUEST = [
  '【傾斜の指定がある場合の回答形式】',
  '対象ホールの傾斜すべてを、次の JSON で返してください（レビュー画面の「傾斜データの登録」に貼り付けます）。',
  '{"slopes":[{"area":"rough","side":"both","percent":10},{"area":"fairway","side":"right","percent":6,"fromYd":200,"toYd":330}]}',
  'area: rough / fairway。side: rough は坂を付ける側 left / right / both、fairway は高い側 left / right（ティーからグリーンを向いて）。',
  'percent: 傾き（-20〜20、0 は不可）。rough は正なら外側へ上り、負なら下る。fairway は正の値。fromYd / toYd: ティーからの距離（省略で全区間）。',
];
function parseSlopes(text) {
  let data;
  try { data = JSON.parse(text.replace(/^\s*```(?:json)?|```\s*$/g, '')); } catch { throw new Error('JSON として読めません。'); }
  const list = Array.isArray(data) ? data : data?.slopes;
  if (!Array.isArray(list) || !list.length || list.length > 30) throw new Error('slopes に 1〜30 件の傾斜を指定してください。');
  return list.map((item, index) => {
    const fail = (reason) => { throw new Error(`${index + 1} 件目: ${reason}`); };
    const { area, side, percent, fromYd, toYd } = item ?? {};
    if (!['rough', 'fairway'].includes(area)) fail('area は rough か fairway です。');
    if (!(area === 'rough' ? ['left', 'right', 'both'] : ['left', 'right']).includes(side)) fail('side を確認してください。');
    if (!Number.isFinite(percent) || !percent || Math.abs(percent) > 20 || (area === 'fairway' && percent < 0)) fail('percent を確認してください。');
    if ([fromYd, toYd].some((v) => v !== undefined && !Number.isFinite(v)) || (toYd ?? Infinity) <= (fromYd ?? 0)) fail('fromYd と toYd を確認してください。');
    return { area, side, percent, ...(fromYd === undefined ? {} : { fromYd }), ...(toYd === undefined ? {} : { toYd }) };
  });
}
function describeSlopes() {
  const sides = { left: '左', right: '右', both: '左右' };
  const lines = (hole().layout?.virtualSpaceGeneration?.slopes ?? []).map((s) => {
    const range = s.fromYd === undefined && s.toYd === undefined ? '全区間' : `${s.fromYd ?? 0}〜${s.toYd ?? '終点'}yd`;
    return s.area === 'rough' ? `${sides[s.side]}ラフ：外側へ${s.percent > 0 ? '上る' : '下る'} ${Math.abs(s.percent)}%（${range}）` : `フェアウェイ：${sides[s.side]}が高い ${s.percent}%（${range}）`;
  });
  ui.slopeList.textContent = lines.join('\n') || 'このホールに傾斜データはありません。';
}
function setSlopes(slopes) {
  const target = hole();
  target.layout ??= { nodes: defaultNodes(target) };
  target.layout.virtualSpaceGeneration = { prompt: '', ...target.layout.virtualSpaceGeneration, slopes, updatedAt: new Date().toISOString() };
  saveGenerationDirectives(); describeSlopes(); requestDraw();
}
function registerSlopes() {
  try { setSlopes(parseSlopes(ui.slopeInput.value)); ui.slopeStatus.textContent = '登録しました。このホールの傾斜を置き換えています。'; }
  catch (error) { ui.slopeStatus.textContent = error.message; }
}

async function copyEditRequest() {
  const request = ui.prompt.value.trim();
  if (!request) { ui.status.textContent = 'まず、修正したい内容を書いてください。'; return; }
  const yaw = ((camera.yaw * 180 / Math.PI % 360) + 360) % 360;
  const pitch = camera.pitch * 180 / Math.PI;
  const text = [
    '【仮想空間レビューの修正依頼】',
    `コース: ${review.title}`,
    `対象: HOLE ${String(hole().number).padStart(2, '0')} / Par ${hole().par}`,
    `表示視点: ${camera.mode === 'walk' ? '歩行（プレイヤー目線）' : '自由視点'} / 位置 x:${camera.x.toFixed(1)}, y:${camera.y.toFixed(1)}, z:${camera.z.toFixed(1)} / 向き:${yaw.toFixed(0)}° / 仰角:${pitch.toFixed(0)}°`,
    `参照可能なポイントID: ${nodes().map(node => node.id).join(', ')}`,
    '',
    '修正希望:',
    request,
    '',
    '※必要なら、この依頼と一緒に現在の画面のスクリーンショットを添付します。',
    '',
    ...SLOPE_REQUEST,
  ].join('\n');
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const fallback = document.createElement('textarea'); fallback.value = text; fallback.style.position = 'fixed'; fallback.style.opacity = '0'; document.body.append(fallback); fallback.select(); document.execCommand('copy'); fallback.remove();
  }
  ui.status.textContent = '修正依頼をコピーしました。このチャットへ貼り付け、必要なら画面のスクリーンショットも添付してください。';
}

function calibratePitch() { if (camera.mode === 'walk' && Math.abs(camera.pitch) > .001) pitchCalibration = { from: camera.pitch, startedAt: performance.now(), duration: 700 }; }
function isGroundForward() { return keys.has('w') || keys.has('arrowup'); }
function alignWalkHeadingToClick(clientX, clientY) {
  if (camera.mode !== 'walk' || !isGroundForward()) return;
  const rect = canvas.getBoundingClientRect();
  if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return;
  const screenX = (clientX - rect.left) / rect.width * canvas.width;
  const focal = canvas.width / (2 * Math.tan(camera.fov * Math.PI / 360));
  // クリックした画面上の水平角を、歩行中の進行方向へ採用する。
  camera.yaw += Math.atan((screenX - canvas.width / 2) / focal);
  requestDraw();
}
function placeReaderBallAtScreen(clientX, clientY) {
  if (camera.mode !== 'green-read') return;
  const frame = greenFrame(); if (!frame) return;
  const rect = canvas.getBoundingClientRect();
  const targetX = (clientX - rect.left) / rect.width * canvas.width, targetY = (clientY - rect.top) / rect.height * canvas.height;
  let nearest = null;
  for (let along = -frame.radiusX; along <= frame.radiusX; along += .55) for (let lateral = -frame.radiusY; lateral <= frame.radiusY; lateral += .55) {
    const point = greenWorldPoint(frame, along, lateral);
    if (!isInsideGreen(frame, point)) continue;
    const screen = project({ ...point, z: terrainHeight(point.x, point.y) + .22 });
    if (!screen) continue;
    const distance = Math.hypot(screen.x - targetX, screen.y - targetY);
    if (!nearest || distance < nearest.distance) nearest = { point, distance };
  }
  if (!nearest || nearest.distance > 42) return;
  greenReaderBall = nearest.point;
  const read = puttRead();
  if (read) ui.status.textContent = `ボール位置を更新：${read.rise}、${read.breakDirection}。`;
  requestDraw();
}
if (play) {
  play.scene = {
    review, camera, project, terrainHeight, surfaceAt, slopeHeight: (x, y) => slopeDelta(closestRoute({ x, y })), generatedTrees, cupPosition, nodes, hole, requestDraw, canvas,
    setHole(index) { holeIndex = index; rebuildConfig(); },
    greenCenter() { return greenFrame()?.center; },
    holeCount: review.sourceBrief.holes.length,
  };
  rebuildConfig();
} else {
canvas.addEventListener('pointerdown', event => { pitchCalibration = null; passivePointer = { x: event.clientX, y: event.clientY }; dragging = { x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY }; canvas.setPointerCapture(event.pointerId); });
canvas.addEventListener('pointermove', event => {
  if (!dragging) {
    if (camera.mode === 'green-read' && isGroundForward() && passivePointer) { camera.yaw += (event.clientX - passivePointer.x) * .006; requestDraw(); }
    passivePointer = { x: event.clientX, y: event.clientY };
    return;
  }
  const dx = event.clientX - dragging.x, dy = event.clientY - dragging.y; dragging.x = event.clientX; dragging.y = event.clientY; camera.yaw += dx * .006; camera.pitch = Math.max(-.75, Math.min(1.12, camera.pitch + dy * .006)); requestDraw();
});
canvas.addEventListener('pointerup', event => {
  const wasClick = dragging && Math.hypot(event.clientX - dragging.startX, event.clientY - dragging.startY) < 6;
  dragging = null; calibratePitch();
  if (wasClick) {
    if (camera.mode === 'walk') alignWalkHeadingToClick(event.clientX, event.clientY);
    else placeReaderBallAtScreen(event.clientX, event.clientY);
  }
}); canvas.addEventListener('pointercancel', () => { dragging = null; calibratePitch(); });
canvas.addEventListener('wheel', event => { event.preventDefault(); camera.fov = Math.max(34, Math.min(82, camera.fov + event.deltaY * .035)); requestDraw(); }, { passive: false });
window.addEventListener('keydown', event => { if (event.target.matches('textarea, select')) return; keys.add(event.key.toLowerCase()); if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(event.key)) event.preventDefault(); });
window.addEventListener('keyup', event => keys.delete(event.key.toLowerCase()));
ui.free.addEventListener('click', () => setMode('free')); ui.walk.addEventListener('click', () => setMode('walk')); ui.tee.addEventListener('click', moveToTee); ui.green.addEventListener('click', moveToGreen); ui.greenReader.addEventListener('click', moveToGreenReader); ui.overview.addEventListener('click', moveToOverview); ui.showPoints.addEventListener('change', requestDraw); ui.showGreenGuide.addEventListener('change', requestDraw); ui.showGreenMesh.addEventListener('change', requestDraw); ui.rerollCup.addEventListener('click', rerollCup); ui.copyRequest.addEventListener('click', copyEditRequest);
ui.slopeRegister.addEventListener('click', registerSlopes);
ui.slopeClear.addEventListener('click', () => { setSlopes([]); ui.slopeStatus.textContent = 'このホールの傾斜データを削除しました。'; });
ui.hole.addEventListener('change', () => { holeIndex = Number(ui.hole.value); rebuildConfig(); renderReviewInfo(); describeSlopes(); ui.slopeStatus.textContent = ''; moveToOverview(); });
window.addEventListener('resize', requestDraw);

rebuildConfig(); renderReviewInfo(); describeSlopes(); moveToInitialReviewView(); requestAnimationFrame(updateMovement); requestDraw();
}
