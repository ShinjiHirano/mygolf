import { createGroundDetail } from './ground-detail.js';

const canvas = document.querySelector('#virtualViewport');
const context = canvas.getContext('2d');
const ui = {
  holePrompt: document.querySelector('#holePrompt'),
  title: document.querySelector('#reviewTitle'), holeMeta: document.querySelector('#holeMeta'), generationMeta: document.querySelector('#generationMeta'),
  hole: document.querySelector('#reviewHole'), points: document.querySelector('#pointList'), prompt: document.querySelector('#promptInput'), copyRequest: document.querySelector('#copyEditRequest'), status: document.querySelector('#rebuildStatus'),
  free: document.querySelector('#freeMode'), walk: document.querySelector('#walkMode'), tee: document.querySelector('#goTee'), green: document.querySelector('#goGreen'), greenReader: document.querySelector('#greenReader'), overview: document.querySelector('#overview'), showPoints: document.querySelector('#showPoints'), showGreenGuide: document.querySelector('#showGreenGuide'), showGreenMesh: document.querySelector('#showGreenMesh'), rerollCup: document.querySelector('#rerollCup'), slopeInput: document.querySelector('#slopeInput'), slopeRegister: document.querySelector('#slopeRegister'), slopeClear: document.querySelector('#slopeClear'), slopeList: document.querySelector('#slopeList'), slopeStatus: document.querySelector('#slopeStatus'), help: document.querySelector('#viewHelp'),
  sendRequest: document.querySelector('#sendEditRequest'), proposalSection: document.querySelector('#proposalSection'), proposalStatus: document.querySelector('#proposalStatus'), proposalApply: document.querySelector('#proposalApply'),
};

const reviewId = new URLSearchParams(location.search).get('review');
const storageKey = reviewId ? `fairway-atelier-review:${reviewId}` : null;
let review;
try { review = storageKey ? JSON.parse(localStorage.getItem(storageKey) ?? 'null') : null; } catch { review = null; }
// プレイ画面（play/）はこの描画を借りる。視点と打球は play3d.js が動かす。
const play = window.playMode ?? null;
if (play) review = play.review;

if (!review?.sourceBrief?.holes?.length) {
  document.querySelector('.review-layout').innerHTML = '<p class="review-note">レビュー用レイアウトが見つかりません。元のレイアウトエディタから「仮想空間をレビュー」を押して開いてください。</p>';
  throw new Error('review snapshot is unavailable');
}

review.prompts ??= [];
review.history ??= [{ generation: review.generation ?? 0, prompt: '', createdAt: review.createdAt ?? new Date().toISOString() }];
const VIRTUAL_GENERATION_STORAGE_PREFIX = 'fairway-atelier-virtual-generation:';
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
    const own = hole.layout?.virtualSpaceGeneration, kept = stored[hole.number];
    const directive = kept && (!own || String(kept.updatedAt ?? '') > String(own.updatedAt ?? '')) ? kept : own;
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
// 近くの地面の質感。崖は芝を生やさず、岩肌にする。
const groundDetail = createGroundDetail({ context, canvas, camera, project, terrainHeight, surfaceAt: (x, y) => {
  // 地面を塗らないコースの範囲外には、何も重ねない。
  const bounds = worldBounds();
  if (x < bounds.minX || x > bounds.maxX || y < bounds.minY || y > bounds.maxY) return null;
  return isCliff(x, y) ? 'cliff' : surfaceAt(x, y);
} });

function hash(value) {
  let result = 2166136261;
  for (let index = 0; index < value.length; index += 1) result = Math.imul(result ^ value.charCodeAt(index), 16777619);
  return result >>> 0;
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
function nodes() { const route = hole().layout?.nodes ?? defaultNodes(hole()); route.markers = hole().layout?.markers; return route; }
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
// 配置の基準はプロンプトで指定したポイント。{ pointId, distance, lateral } の distance はそのポイントから
// 経路に沿った距離（m、正はグリーン側）、lateral は中心線からの距離（m、正は右）。
function pointAlong(nodes, pointId) {
  // 目印ポイント（nodes.markers）は、経路ポイントからパス沿いに distance 進んだ位置。
  const marker = nodes.markers?.find(item => item.id === pointId);
  if (marker) return pointAlong(nodes, marker.pointId) + marker.distance;
  let along = 0;
  for (let index = 0; index < nodes.length; index += 1) {
    if (index) along += Math.hypot(nodes[index].x - nodes[index - 1].x, nodes[index].y - nodes[index - 1].y);
    if (nodes[index].id === pointId) return along;
  }
  return 0;
}
function resolveAnchor(nodes, anchor) {
  if (!anchor.pointId) return anchor;
  const total = routeLength(nodes) || 1, at = pointAlong(nodes, anchor.pointId) + (anchor.distance ?? 0);
  const clamped = Math.max(0, Math.min(total, at));
  return { progress: clamped / total, forward: at - clamped, lateral: anchor.lateral ?? 0 };
}
// 区間の from / to（{ pointId, distance }）を、ティーからの距離 fromYd / toYd にする。
function resolveFeatures(nodes, features = {}) {
  const yd = end => Math.max(0, pointAlong(nodes, end.pointId) + (end.distance ?? 0)) / .9144;
  return Object.fromEntries(Object.entries(features).map(([type, value]) => [type, Array.isArray(value)
    ? value.map(item => ({ ...item, ...(item.from ? { fromYd: yd(item.from) } : {}), ...(item.to ? { toYd: yd(item.to) } : {}) }))
    : value]));
}
function anchorPosition(target) {
  const anchor = resolveAnchor(nodes(), target);
  const frame = routeAt(anchor.progress ?? 0);
  const forward = anchor.forward ?? 0, lateral = anchor.lateral ?? 0;
  return { x: frame.x + frame.direction.x * forward + frame.direction.y * lateral, y: frame.y + frame.direction.y * forward - frame.direction.x * lateral };
}
function objectPosition(object) { return object.position ?? anchorPosition(object.anchor); }
// コース要素（ラフ・OB・樹木の列・花道）は layout.features に書かれたものだけを使う。
function courseFeatures() { return resolveFeatures(nodes(), hole().layout?.features); }
// ティーから alongYd の地点の side（'left' | 'right'）に当てはまる指定。
function featuresAt(list, alongYd, side) {
  return (list ?? []).filter(item => (item.side === side || item.side === 'both') && alongYd >= (item.fromYd ?? -Infinity) && alongYd <= (item.toYd ?? Infinity));
}
function roughWidthAt(alongYd, side) { return Math.max(0, ...featuresAt(courseFeatures().rough, alongYd, side).map(item => item.width)); }
// deep を付けたラフは、出すのが難しい深いラフ。幅はファーストカットの外から測る。
function deepRoughAt(alongYd, side) { return Math.max(0, ...featuresAt(courseFeatures().rough, alongYd, side).filter(item => item.deep).map(item => item.width)); }
// OB境界のルート中心からの距離。指定がなければ Infinity。
function obDistanceAt(alongYd, side) { return Math.min(Infinity, ...featuresAt(courseFeatures().ob, alongYd, side).map(item => item.distance)); }
// グリーン奥のOB境界。グリーン中心から奥への距離（m）。指定がなければ Infinity。
function obBehindGreen() { return Math.min(Infinity, ...(courseFeatures().ob ?? []).filter(item => item.side === 'back').map(item => item.distance)); }
// side "all" の OB は、区間全体がコース幅いっぱいの崖（球は入った所で止まる）。
function cliffs() { return (courseFeatures().ob ?? []).filter(item => item.side === 'all'); }
function isCliffAt(alongYd) { return cliffs().some(item => alongYd >= (item.fromYd ?? Infinity) && alongYd <= (item.toYd ?? -Infinity)); }
function isCliff(x, y) { return isCliffAt(closestRoute({ x, y }).progress * routeLength() / .9144); }
// features.noFairway は、フェアウェイのない区間（ティーから先のラフなど）。
function noFairwayAt(alongYd) { return (courseFeatures().noFairway ?? []).some(item => alongYd >= (item.fromYd ?? -Infinity) && alongYd <= (item.toYd ?? Infinity)); }
function firstCutAt(start, end, ratio) { return (start.firstCut ?? 0) + ((end.firstCut ?? 0) - (start.firstCut ?? 0)) * ratio; }
function greenApproachGeometry() {
  const spec = courseFeatures().approach;
  if (!spec) return null;
  const route = nodes(), previous = route.at(-2), greenNode = route.at(-1), shape = hole().layout?.green ?? {};
  if (!previous || !greenNode) return null;
  const center = { x: greenNode.x + (shape.offsetX ?? 0), y: greenNode.y + (shape.offsetY ?? 0) };
  const dx = center.x - previous.x, dy = center.y - previous.y, length = Math.hypot(dx, dy) || 1;
  const direction = { x: dx / length, y: dy / length }, right = { x: direction.y, y: -direction.x };
  const greenRadius = greenFrame().radiusX;
  const fringeRadius = greenRadius * 1.32;
  const approachHalf = spec.width / 2, total = routeLength() / .9144;
  const roughOuter = side => (greenNode.width ?? 30) / 2 + (greenNode.firstCut ?? 0) + roughWidthAt(total, side);
  return {
    center, direction, right, fringeRadius, approachHalf,
    fairwayEnd: fringeRadius + spec.length,
    roughLeft: Math.max(approachHalf, roughOuter('left')), roughRight: Math.max(approachHalf, roughOuter('right')),
  };
}
// 経路に固定した池・バンカーは、レイアウト編集画面と同じく rx を進行方向に向ける。
function orientedHazard(object) {
  if (!object.anchor) return object;
  const { direction } = routeAt(resolveAnchor(nodes(), object.anchor).progress ?? 0);
  return { ...object, rotation: Math.atan2(direction.y, direction.x) + (object.angle ?? 0) * Math.PI / 180 };
}
function virtualObjects() {
  const objects = hole().layout?.objects ?? {};
  return {
    waters: (objects.waters ?? []).map(orientedHazard), bunkers: (objects.bunkers ?? []).map(orientedHazard), trees: objects.trees ?? [], groves: objects.groves ?? [],
  };
}
function promptText() { return review.prompts.map(entry => entry.text).join('\n'); }
function rebuildConfig() {
  groundDetail.reset();
  const text = promptText();
  const seed = hash(`${review.sourceBrief.generator?.seed ?? 1}|${hole().number}|${text}`);
  const lower = text.toLowerCase();
  // 文章の単語からコース要素は作らない。変わるのは空の見え方だけ。
  generationConfig = { seed, warm: /夕|夕焼け|暖|sunset|gold/.test(lower), mist: /霧|mist|fog/.test(lower) };
}
// layout.green.twin { radius, spread, rise } は、左右に並ぶ2つの円をつないだグリーン（m）。
// spread は円の中心の間隔、rise は右の円が左の円より高い量。
function greenLevel(frame, point) {
  const dx = point.x - frame.center.x, dy = point.y - frame.center.y;
  const along = dx * frame.direction.x + dy * frame.direction.y, lateral = dx * frame.right.x + dy * frame.right.y;
  if (!frame.twin) return Math.hypot(along / frame.radiusX, lateral / frame.radiusY);
  return Math.min(...[-.5, .5].map(side => Math.hypot(along, lateral - side * frame.twin.spread))) / frame.twin.radius;
}
// layout.green.raise は砲台グリーンの高さ（m）。グリーンとカラーを持ち上げ、外側は skirt m かけて元の地面へ下ろす。
const SKIRT = 6;
function raiseDelta(x, y) {
  const shape = hole().layout?.green;
  if (!shape?.raise) return 0;
  const frame = greenFrame();
  if (!frame) return 0;
  const level = greenLevel(frame, { x, y });
  if (level <= 1.32) return shape.raise;
  const beyond = Math.hypot(x - frame.center.x, y - frame.center.y) * (1 - 1.32 / level), ratio = beyond / (shape.skirt ?? SKIRT);
  return ratio >= 1 ? 0 : shape.raise * (1 - ratio);
}
// 砲台の斜面。遠景の粗い面に隠れないように、輪に区切って重ねて描く。
function drawRaisedSkirt() {
  const shape = hole().layout?.green, frame = shape?.raise && greenFrame();
  if (!frame) return;
  const edge = greenOutline(frame, 1.32), skirt = shape.skirt ?? SKIRT;
  const out = (point, offset) => {
    const dx = point.x - frame.center.x, dy = point.y - frame.center.y, k = 1 + offset / (Math.hypot(dx, dy) || 1);
    return { x: frame.center.x + dx * k, y: frame.center.y + dy * k };
  };
  for (let ring = 2; ring >= 0; ring -= 1) edge.forEach((point, index) => {
    const next = edge[(index + 1) % edge.length], a = skirt * ring / 3, b = skirt * (ring + 1) / 3;
    drawGroundPolygon([out(point, a), out(next, a), out(next, b), out(point, b)], ['#2f6a37', '#35743c', '#3b7d42'][ring]);
  });
}
function greenTerrainDelta(x, y) {
  const greenSpec = hole().layout?.virtualSpaceGeneration?.green;
  if (!greenSpec) return 0;
  const route = nodes(), previous = route.at(-2), greenNode = route.at(-1), shape = hole().layout?.green;
  if (!previous || !greenNode || !shape) return 0;
  const center = { x: greenNode.x + (shape.offsetX ?? 0), y: greenNode.y + (shape.offsetY ?? 0) };
  const dx = x - center.x, dy = y - center.y;
  const frame = greenFrame(), twin = frame.twin;
  const radial = greenLevel(frame, { x, y });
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
  // 右の円への段差は、2つの円の中心の間でなめらかに上る。
  const across = twin ? Math.max(0, Math.min(1, (dx * frame.right.x + dy * frame.right.y) / twin.spread + .5)) : 0;
  const rise = twin ? twin.rise * (1 - Math.cos(Math.PI * across)) / 2 : 0;
  // 2段グリーン。段の境（中心から奥へ offset m）の前後 length m で、奥の段へなめらかに上る。
  const tier = frame.tier;
  const alongAxis = dx * frame.direction.x + dy * frame.direction.y;
  const step = tier ? Math.max(0, Math.min(1, (alongAxis - (tier.offset ?? 0)) / tier.length + .5)) : 0;
  const tierRise = tier ? tier.rise * (1 - Math.cos(Math.PI * step)) / 2 : 0;
  return (slope + mound + rise + tierRise) * edgeBlend;
}
// features.greenSurround は、グリーンの周りを時計の時刻で区切った帯（12時が奥、3時が右、6時が手前）。
// グリーンの縁の gap m 外にカート道、その外に上り斜面（percent）・樹木・OB を置く。
const SURROUND_REACH = 24; // カート道の外で、斜面とOBが続く幅 m
function surround() { return hole().layout?.features?.greenSurround ?? null; }
function surroundAngles(spec) {
  const start = spec.fromClock * Math.PI / 6, sweep = ((spec.toClock - spec.fromClock + 12) % 12 || 12) * Math.PI / 6;
  return { start, sweep };
}
function greenEdgeRadius(frame, angle) { return 1 / Math.hypot(Math.cos(angle) / frame.radiusX, Math.sin(angle) / frame.radiusY); }
function surroundPoint(frame, angle, beyond) {
  const radius = greenEdgeRadius(frame, angle) + beyond;
  return greenWorldPoint(frame, Math.cos(angle) * radius, Math.sin(angle) * radius);
}
// 範囲の中なら { beyond: グリーンの縁からの距離, turn: 始まりからの角度, sweep }。外なら null。
function surroundAt(x, y) {
  const spec = surround(), frame = spec && greenFrame();
  if (!frame) return null;
  const dx = x - frame.center.x, dy = y - frame.center.y;
  const along = dx * frame.direction.x + dy * frame.direction.y, lateral = dx * frame.right.x + dy * frame.right.y;
  const angle = Math.atan2(lateral, along), { start, sweep } = surroundAngles(spec);
  const turn = ((angle - start) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
  if (turn > sweep + 1e-6) return null;
  const beyond = Math.hypot(along, lateral) - greenEdgeRadius(frame, angle);
  return { spec, beyond, turn, sweep, outer: spec.gap + spec.pathWidth };
}
function surroundHeight(x, y) {
  const at = surroundAt(x, y);
  if (!at || at.beyond <= at.outer) return 0;
  const climb = at.beyond - at.outer;
  // 両端と遠くでは、なめらかに元の地形へ戻す。
  const ends = Math.min(1, Math.min(at.turn, at.sweep - at.turn) / .25);
  const far = Math.max(0, Math.min(1, (SURROUND_REACH + 8 - climb) / 8));
  return Math.min(climb, 12) * at.spec.percent / 100 * ends * far;
}
function inSurroundOb(x, y) {
  const at = surroundAt(x, y);
  return Boolean(at?.spec.ob && at.beyond > at.outer && at.beyond <= at.outer + SURROUND_REACH);
}
// 生成指示の slopes で作る左右の傾斜。
// { area: 'rough', side: 'left' | 'right' | 'both', percent, fromYd, toYd }  percent が正なら外側へ上る土手
// { area: 'fairway', side: 'left' | 'right', percent, fromYd, toYd }         side の側が高い
// fromYd と toYd はティーからのルート上の距離。省くと全区間。
// 代わりに from / to（{ pointId, distance }）でポイントを基準にもできる。distance は m で、正はグリーン側。
function resolvedSlopes() {
  const route = nodes(), ids = new Set([...route, ...(route.markers ?? [])].map(item => item.id));
  // 基準のポイントが削除された指定は、別の区間に化けないように使わない。
  const slopes = (hole().layout?.virtualSpaceGeneration?.slopes ?? []).filter(item => [item.from, item.to].every(end => !end || ids.has(end.pointId)));
  return resolveFeatures(route, { slopes }).slopes;
}
// 傾きの上限（%）。ラフは約 42 度の急坂まで。フェアウェイは、これより急だと球が止まらなくなる。
const SLOPE_LIMIT = { rough: 90, fairway: 20 }; // 登録時の上限は course-data.js と合わせる
function slopeDelta(nearest) {
  const slopes = resolvedSlopes();
  if (!slopes.length) return 0;
  const along = nearest.progress * routeLength() / .9144, lateral = nearest.lateral, width = nearest.width;
  const frame = greenFrame(), point = nearest.point;
  // グリーンとその周りには傾斜を付けず、手前でなめらかに戻す。
  const fromGreen = frame ? Math.hypot(point.x - frame.center.x, point.y - frame.center.y) - Math.max(frame.radiusX, frame.radiusY) * 1.32 : Infinity;
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  return slopes.reduce((sum, slope) => {
    // aroundGreen のラフの坂は、グリーン脇ではフェアウェイの端でなく、グリーンの縁の少し外（greenGap m）から立ち上げる。
    // 始まりが縁より外なのでグリーンは平らなまま。手前 30m で、ふだんの位置からなめらかに寄せる。
    const around = frame && slope.aroundGreen && slope.area === 'rough';
    const nearGreen = around ? 1 : clamp(fromGreen / 10, 0, 1);
    let start = width / 2 + (slope.area === 'rough' ? slope.gap ?? 0 : 0);
    if (around) {
      const radius = Math.max(frame.radiusX, frame.radiusY), before = (1 - nearest.progress) * routeLength();
      start += (Math.min(start, radius + (slope.greenGap ?? 1)) - start) * clamp(1 - (before - radius) / 30, 0, 1);
    }
    const fade = clamp((along - (slope.fromYd ?? -20)) / 10, 0, 1) * clamp(((slope.toYd ?? Infinity) - along) / 10, 0, 1) * nearGreen;
    const limit = SLOPE_LIMIT[slope.area] ?? 0, grade = clamp(Number(slope.percent) || 0, -limit, limit) / 100;
    if (slope.area === 'fairway') return sum + clamp(lateral, -width / 2, width / 2) * grade * (slope.side === 'left' ? -1 : 1) * fade;
    if (slope.area !== 'rough' || (slope.side === 'left' && lateral > 0) || (slope.side === 'right' && lateral < 0)) return sum;
    return sum + clamp(Math.abs(lateral) - start, 0, slope.reach ?? width / 2) * grade * fade;
  }, 0);
}
function terrainHeight(x, y) {
  const nearest = closestRoute({ x, y });
  // 断面図で指定されたポイント高を主地形として扱う。通常はルート上の
  // 補間高だけを返し、任意の波状ノイズで上り下りを勝手に反転させない。
  const slope = slopeDelta(nearest), bank = surroundHeight(x, y);
  return nearest.point.z + (bank > 0 ? Math.max(slope, bank) : slope) + greenTerrainDelta(x, y) + raiseDelta(x, y);
}
function greenFrame() {
  const route = nodes(), previous = route.at(-2), greenNode = route.at(-1), shape = hole().layout?.green ?? {};
  if (!previous || !greenNode) return null;
  const center = { x: greenNode.x + (shape.offsetX ?? 0), y: greenNode.y + (shape.offsetY ?? 0) };
  const dx = center.x - previous.x, dy = center.y - previous.y, length = Math.hypot(dx, dy) || 1;
  // direction・right はグリーンの軸。angle（度、正は左回り）だけ進行方向 approach から回す。
  const approach = { x: dx / length, y: dy / length }, turn = (shape.angle ?? 0) * Math.PI / 180;
  const direction = { x: approach.x * Math.cos(turn) - approach.y * Math.sin(turn), y: approach.x * Math.sin(turn) + approach.y * Math.cos(turn) };
  return { center, approach, direction, right: { x: direction.y, y: -direction.x },
    // radiusX は軸の方向、radiusY はその左右の半分の長さ。
    twin: shape.twin, tier: shape.tier, radiusX: shape.twin?.radius ?? shape.radiusX ?? 16, radiusY: shape.twin ? shape.twin.spread / 2 + shape.twin.radius : shape.radiusY ?? 11 };
}
function cupCandidates() {
  const frame = greenFrame(); if (!frame) return [];
  const mound = hole().layout?.virtualSpaceGeneration?.green?.undulations?.some(item => item.type === 'mound' && item.position === 'center');
  const positions = [-.45, 0, .45], candidates = [];
  positions.forEach((alongFactor, row) => positions.forEach((lateralFactor, column) => {
    // 中央の盛り上がり頂点は、カップ候補から外す。
    if (mound && alongFactor === 0 && lateralFactor === 0) return;
    // 2円グリーンは、中央の段差の斜面にはカップを切らない。
    if (frame.twin && lateralFactor === 0) return;
    // 2段グリーンは、段の斜面にはカップを切らない。
    if (frame.tier && Math.abs(frame.radiusX * alongFactor - (frame.tier.offset ?? 0)) < frame.tier.length / 2 + .5) return;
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
  // 2段グリーンは、上段か下段かがいちばん大事なので先に示す。
  const tier = greenTierName(frame, point);
  return tier ? `${tier}・${side}${depth}` : `${side}${depth}`;
}
function greenTierName(frame, point) {
  if (!frame.tier) return '';
  const along = (point.x - frame.center.x) * frame.direction.x + (point.y - frame.center.y) * frame.direction.y;
  return (along > (frame.tier.offset ?? 0)) === (frame.tier.rise > 0) ? '上段' : '下段';
}
function greenWorldPoint(frame, along, lateral) {
  return { x: frame.center.x + frame.direction.x * along + frame.right.x * lateral, y: frame.center.y + frame.direction.y * along + frame.right.y * lateral };
}
function isInsideGreen(frame, point) { return greenLevel(frame, point) <= 1; }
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
// 池とバンカーは楕円。shape が "rect" なら四角（rx・ry は辺の半分の長さ）。u・v は半分の長さを 1 とした位置。
function inShape(object, u, v) { return object.shape === 'rect' ? Math.max(Math.abs(u), Math.abs(v)) <= 1 : u * u + v * v <= 1; }
function surfaceAt(x, y) {
  const currentObjects = virtualObjects();
  for (const water of currentObjects.waters) {
    const center = objectPosition(water), dx = x - center.x, dy = y - center.y, rotation = water.rotation ?? 0;
    const along = dx * Math.cos(rotation) + dy * Math.sin(rotation), across = -dx * Math.sin(rotation) + dy * Math.cos(rotation);
    if (inShape(water, along / (water.rx ?? 15), across / (water.ry ?? 15))) return 'water';
  }
  for (const bunker of currentObjects.bunkers) {
    const center = objectPosition(bunker), dx = x - center.x, dy = y - center.y, rotation = bunker.rotation ?? 0;
    const along = dx * Math.cos(rotation) + dy * Math.sin(rotation), across = -dx * Math.sin(rotation) + dy * Math.cos(rotation);
    if (inShape(bunker, along / (bunker.rx ?? 11), across / (bunker.ry ?? 6))) return 'bunker';
  }
  const route = nodes();
  const greenDistance = greenLevel(greenFrame(), { x, y });
  if (greenDistance <= 1) return 'green';
  if (greenDistance <= 1.32) return 'fringe';
  const ring = surroundAt(x, y);
  if (ring && ring.beyond >= ring.spec.gap && ring.beyond <= ring.outer) return 'cartpath';
  if (inSurroundOb(x, y)) return 'ob';
  const back = obBehindGreen();
  if (back < Infinity && closestRoute({ x, y }).progress >= 1 - 1e-6) {
    const frame = greenFrame();
    const beyond = (x - frame.center.x) * frame.approach.x + (y - frame.center.y) * frame.approach.y;
    // 奥のOBまでの間は、フェアウェイではなくラフにする。
    const across = (x - frame.center.x) * frame.approach.y - (y - frame.center.y) * frame.approach.x;
    const sideOb = obDistanceAt(routeLength() / .9144, across < 0 ? 'left' : 'right');
    if (beyond > 0) return beyond > back || Math.abs(across) > sideOb ? 'ob' : 'rough';
  }
  const approach = greenApproachGeometry();
  if (approach) {
    const dx = x - approach.center.x, dy = y - approach.center.y;
    const beforeGreen = -(dx * approach.direction.x + dy * approach.direction.y);
    const lateral = dx * approach.right.x + dy * approach.right.y;
    if (beforeGreen >= approach.fringeRadius && beforeGreen <= approach.fairwayEnd && lateral >= -approach.roughLeft && lateral <= approach.roughRight) {
      return Math.abs(lateral) <= approach.approachHalf ? 'approach' : 'rough';
    }
  }
  const tee = route[0];
  if (Math.hypot(x - tee.x, y - tee.y) <= 13) return 'tee';
  const nearest = closestRoute({ x, y }), routeLeg = routeLegAt({ x, y });
  const lateral = routeLeg ? routeLeg.lateral : (Math.sign(nearest.lateral) || 1) * nearest.distance;
  const alongYd = nearest.progress * routeLength() / .9144, side = lateral < 0 ? 'left' : 'right';
  const fairwayHalf = (routeLeg ?? nearest).width / 2;
  const firstCut = routeLeg ? firstCutAt(routeLeg.start, routeLeg.end, routeLeg.ratio) : 0;
  if (isCliffAt(alongYd)) return 'ob';
  if (!noFairwayAt(alongYd)) {
    if (Math.abs(lateral) <= fairwayHalf) return 'fairway';
    if (Math.abs(lateral) <= fairwayHalf + firstCut) return 'firstcut';
  }
  // 左右のOBは、ティーより手前とグリーンより奥には作らない。
  if ((routeLeg || (nearest.progress > 0 && nearest.progress < 1)) && Math.abs(lateral) > obDistanceAt(alongYd, side)) return 'ob';
  // フェアウェイのない区間にはファーストカットもないので、深いラフは幅の端（中心線から width/2）から測る。
  const deep = deepRoughAt(alongYd, side), outside = Math.abs(lateral) - fairwayHalf - (noFairwayAt(alongYd) ? 0 : firstCut);
  if (deep && outside > 0 && outside <= deep) return 'deeprough';
  // 指定のない地面は、指定されたラフと同じ扱いにする。
  return 'rough';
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
  else if (surface === 'deeprough') base = [78, 104, 46];
  else if (surface === 'firstcut') base = [68, 141, 70];
  else if (surface === 'cartpath') base = [172, 170, 160];
  else base = [47, 119, 66];
  const texture = surface === 'fairway' || surface === 'green' || surface === 'tee' ? noise * 4 : noise * 11;
  return `rgb(${base.map(value => Math.max(0, Math.min(255, Math.round((value + texture) * shade)))).join(',')})`;
}
// 葉は球の邪魔になる高さから付ける。指定（crownFrom）がない木は、地上 1m から梢まで。
const CROWN_FROM = 1;
// 列の木は、低・中・高の 3 種を混ぜる。[高さ m, 列の radius に掛ける枝の広がり]
const ROW_TREES = [[2, .5], [4, .75], [6, 1]];
const ROW_DEPTH_JITTER = 2.5; // 列の位置から前後にずらす最大の幅 m
const LEAF_COLORS = [['#77b65d', '#174a30'], ['#9cbc4f', '#3d5a22'], ['#5ea977', '#10433a']];
// 何度描いても同じ並びになるように、番号から 0 以上 1 未満の値を作る。
function treeNoise(a, b, c) {
  let n = Math.imul(a + 1, 374761393) ^ Math.imul(b + 1, 668265263) ^ Math.imul(c + 1, 1274126177);
  n = Math.imul(n ^ (n >>> 13), 1103515245);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
function rowTree(point, radius, series, index) {
  const kind = Math.floor(treeNoise(series, index, 1) * ROW_TREES.length), [height, spread] = ROW_TREES[kind];
  return { ...point, height, radius: radius * spread, leaf: Math.floor(treeNoise(series, index, 2) * LEAF_COLORS.length) };
}
// 列は隙間なく並べる。間隔が SPARSE_FROM m 以上の指定だけは、まばらな並びとしてそのまま使う。
const SPARSE_FROM = 20;
const rowSpacing = (spacing, radius) => (spacing >= SPARSE_FROM ? spacing : Math.min(spacing, Math.max(3, radius * 1.5)));
const depthJitter = (series, index) => (treeNoise(series, index, 3) * 2 - 1) * ROW_DEPTH_JITTER;
function generatedTrees() {
  const objects = virtualObjects(), result = [];
  objects.trees.forEach(tree => { const point = anchorPosition(tree.anchor); result.push({ ...point, height: tree.height ?? 14, radius: tree.canopyRadius ?? 5.5, crownFrom: tree.canopyBase }); });
  objects.groves.forEach(grove => { const center = anchorPosition(grove.anchor); for (let index = 0; index < 9; index += 1) { const angle = index * 2.4; result.push({ x: center.x + Math.cos(angle) * (4 + index % 3 * 4), y: center.y + Math.sin(angle) * (4 + index % 3 * 4), height: grove.height ?? 14, radius: 4.5 + index % 2 }); } });
  const total = routeLength();
  (courseFeatures().treeRows ?? []).forEach((row, rowIndex) => {
    // toYd がホールの距離を超える列は、最後の向きのまま奥へ伸ばす（指定がなければ終点まで）。
    const from = Math.max(0, (row.fromYd ?? 0) * .9144), to = row.toYd === undefined ? total : Math.min(total + 60, row.toYd * .9144);
    const spacing = rowSpacing(row.spacing, row.radius);
    // side "back" は、グリーン中心から奥へ distance m の位置に、進行方向を横切って並べる。
    if (row.side === 'back') {
      const green = greenFrame(), width = row.width ?? 40, series = rowIndex * 2;
      if (!green) return;
      for (let lateral = -width / 2, index = 0; lateral <= width / 2; lateral += spacing, index += 1) {
        const beyond = row.distance + depthJitter(series, index);
        result.push(rowTree({ x: green.center.x + green.approach.x * beyond + green.approach.y * lateral, y: green.center.y + green.approach.y * beyond - green.approach.x * lateral }, row.radius, series, index));
      }
      return;
    }
    for (let along = from + spacing / 2, index = 0; along < to; along += spacing, index += 1) {
      const last = routeAtDistance(Math.min(along, total - .01)), past = Math.max(0, along - total);
      const point = { x: last.x + last.direction.x * past, y: last.y + last.direction.y * past }, right = { x: last.direction.y, y: -last.direction.x };
      for (const side of row.side === 'both' ? [-1, 1] : [row.side === 'left' ? -1 : 1]) {
        const series = rowIndex * 2 + (side > 0 ? 1 : 0), distance = row.distance + depthJitter(series, index);
        result.push(rowTree({ x: point.x + right.x * distance * side, y: point.y + right.y * distance * side }, row.radius, series, index));
      }
    }
  });
  const spec = surround(), frame = spec && greenFrame();
  if (!frame) return result.map(withCrown);
  // 指定の樹木の列が、グリーンやカート道に重ならないようにする。
  const kept = result.filter(tree => {
    if (greenLevel(frame, tree) <= 1.4) return false;
    const at = surroundAt(tree.x, tree.y);
    return !at || at.beyond > at.outer + .5;
  });
  if (spec.trees) {
    const { start, sweep } = surroundAngles(spec), outer = spec.gap + spec.pathWidth;
    [2, 7, 12].forEach((offset, row) => {
      const radius = Math.max(frame.radiusX, frame.radiusY) * .75 + outer + offset;
      const count = Math.max(2, Math.round(sweep * radius / rowSpacing(spec.trees.spacing, spec.trees.radius)));
      for (let index = 0; index < count; index += 1) {
        const angle = start + (index + (row % 2 ? .75 : .25)) / count * sweep;
        // カート道に寄りすぎないように、手前へのずれは小さくする。
        const series = 100 + row, depth = Math.max(-1, depthJitter(series, index));
        kept.push(rowTree(surroundPoint(frame, angle, outer + offset + depth), spec.trees.radius, series, index));
      }
    });
  }
  return kept.map(withCrown);
}
function withCrown(tree) {
  return { ...tree, crownFrom: tree.crownFrom ?? Math.min(CROWN_FROM, tree.height / 2) };
}
function drawTree(tree) {
  const base = project({ x: tree.x, y: tree.y, z: terrainHeight(tree.x, tree.y) });
  const top = project({ x: tree.x, y: tree.y, z: terrainHeight(tree.x, tree.y) + tree.height });
  if (!base || !top || base.depth > 650) return;
  // 手前の地面より上に出ている部分だけを描く。台地から谷の木を見ると、梢だけが見える。
  const ground = terrainHeight(tree.x, tree.y), visible = lowestVisible(tree);
  if (visible >= ground + tree.height) return;
  const cutAt = visible > ground ? project({ x: tree.x, y: tree.y, z: visible }) : null;
  context.save();
  if (cutAt) { context.beginPath(); context.rect(0, 0, canvas.width, cutAt.y); context.clip(); }
  context.strokeStyle = '#583d24'; context.lineWidth = Math.max(1, base.scale * .4); context.beginPath(); context.moveTo(base.x, base.y); context.lineTo(top.x, top.y); context.stroke();
  // 葉の始まる高さ（crownFrom）から梢までを葉で描く。
  const low = project({ x: tree.x, y: tree.y, z: ground + tree.crownFrom });
  const radius = Math.max(2, tree.radius * top.scale), middle = low ? (top.y + low.y) / 2 : top.y, half = low ? Math.max(2, (low.y - top.y) / 2) : radius;
  const crown = context.createRadialGradient(top.x - radius * .25, middle - half * .3, 1, top.x, middle, Math.max(radius, half));
  const [light, dark] = LEAF_COLORS[tree.leaf ?? 0];
  crown.addColorStop(0, light); crown.addColorStop(1, dark); context.fillStyle = crown;
  // 近くの木は芯を小さめにし、まわりに葉のかたまりを重ねて、輪郭を不ぞろいにする。
  const clumps = base.depth < 40 ? 70 : base.depth < 110 ? 24 : 0, core = clumps ? .82 : 1;
  context.beginPath(); context.ellipse(top.x, middle, radius * core, half * core, 0, 0, Math.PI * 2); context.fill();
  if (clumps) drawLeafClumps(tree, clumps, top.x, middle, radius, half, light, dark);
  context.restore();
}
function drawLeafClumps(tree, count, x, y, radius, half, light, dark) {
  const series = Math.round(tree.x * 10), index = Math.round(tree.y * 10), size = Math.min(radius, half) * (count > 40 ? .17 : .27);
  // 下の葉から描き、上の明るい葉を手前に重ねる。
  const leaves = Array.from({ length: count }, (_, k) => {
    const angle = treeNoise(series, index, k * 3 + 10) * Math.PI * 2, reach = Math.sqrt(treeNoise(series, index, k * 3 + 11)) * (1 - size / Math.max(radius, half) * .5);
    return { u: Math.cos(angle) * reach, v: Math.sin(angle) * reach, size: size * (.7 + treeNoise(series, index, k * 3 + 12) * .7) };
  }).sort((a, b) => b.v - a.v);
  leaves.forEach((leaf, k) => {
    const lit = -leaf.v - leaf.u * .5 + (k % 3 - 1) * .35;
    context.fillStyle = lit > .25 ? light : dark;
    context.globalAlpha = lit > .25 ? Math.min(.85, .3 + lit * .4) : lit < -.3 ? .8 : .45;
    context.beginPath();
    for (let corner = 0; corner < 7; corner += 1) {
      const turn = (corner / 7) * Math.PI * 2 + k, out = leaf.size * (corner % 2 ? .65 : 1.2);
      const px = x + leaf.u * radius + Math.cos(turn) * out, py = y + leaf.v * half + Math.sin(turn) * out;
      if (corner) context.lineTo(px, py); else context.moveTo(px, py);
    }
    context.closePath(); context.fill();
  });
  context.globalAlpha = 1;
}
function drawObStake(x, y) {
  const base = project({ x, y, z: terrainHeight(x, y) + .05 }), top = project({ x, y, z: terrainHeight(x, y) + 1.35 });
  if (!base || !top || isTerrainOccluded({ x, y }, terrainHeight(x, y) + 1.35)) return;
  context.strokeStyle = '#f4f1d8'; context.lineWidth = Math.max(1, top.scale * .25); context.beginPath(); context.moveTo(base.x, base.y); context.lineTo(top.x, top.y); context.stroke();
  context.strokeStyle = '#ce4d46'; context.lineWidth = Math.max(1, top.scale * .3); context.beginPath(); context.moveTo(top.x, top.y); context.lineTo((top.x + base.x) / 2, (top.y + base.y) / 2); context.stroke();
}
function drawObStakes() {
  const total = routeLength();
  const spec = surround(), frame = spec && greenFrame();
  if (frame && spec.ob) {
    const { start, sweep } = surroundAngles(spec), count = Math.ceil(sweep / .3);
    for (let index = 0; index <= count; index += 1) {
      const p = surroundPoint(frame, start + sweep * index / count, spec.gap + spec.pathWidth + .2);
      drawObStake(p.x, p.y);
    }
  }
  (courseFeatures().ob ?? []).forEach(line => {
    if (line.side === 'all') {
      for (const yd of [line.fromYd, line.toYd]) {
        const point = routeAtDistance(yd * .9144), right = { x: point.direction.y, y: -point.direction.x };
        for (let lateral = -40; lateral <= 40; lateral += 5) drawObStake(point.x + right.x * lateral, point.y + right.y * lateral);
      }
      return;
    }
    if (line.side === 'back') {
      const frame = greenFrame();
      for (let lateral = -40; lateral <= 40; lateral += 5) { drawObStake(frame.center.x + frame.approach.x * line.distance + frame.approach.y * lateral, frame.center.y + frame.approach.y * line.distance - frame.approach.x * lateral); }
      return;
    }
    const from = Math.max(0, (line.fromYd ?? 0) * .9144), to = Math.min(total, (line.toYd ?? Infinity) * .9144);
    for (let along = from + 10; along < to; along += 20) {
      const point = routeAtDistance(along), right = { x: point.direction.y, y: -point.direction.x };
      for (const side of line.side === 'both' ? [-1, 1] : [line.side === 'left' ? -1 : 1]) {
        drawObStake(point.x + right.x * line.distance * side, point.y + right.y * line.distance * side);
      }
    }
    // グリーン奥の OB がある時は、左右の杭を奥の境界まで続ける。
    const behind = obBehindGreen(), frame = behind < Infinity && greenFrame();
    if (frame && (line.toYd ?? Infinity) * .9144 >= total) {
      for (const side of line.side === 'both' ? [-1, 1] : [line.side === 'left' ? -1 : 1]) {
        for (let beyond = 0; beyond <= behind; beyond += 6) drawObStake(frame.center.x + frame.approach.x * beyond + frame.approach.y * line.distance * side, frame.center.y + frame.approach.y * beyond - frame.approach.x * line.distance * side);
      }
    }
  });
}
// その地点で、手前の地面に隠れずに見える最も低い高さ。
function lowestVisible(point) {
  const dx = point.x - camera.x, dy = point.y - camera.y, distance = Math.hypot(dx, dy);
  if (distance < 8) return -Infinity;
  const samples = Math.min(90, Math.max(3, Math.ceil(distance / 3)));
  let lowest = -Infinity;
  for (let index = 1; index < samples; index += 1) {
    const progress = index / samples, ground = terrainHeight(camera.x + dx * progress, camera.y + dy * progress) + .25;
    lowest = Math.max(lowest, camera.z + (ground - camera.z) / progress);
  }
  return lowest;
}
// 目線からその高さまでの直線上で、途中の地表が視線より高ければ遮蔽する。
function isTerrainOccluded(point, targetHeight) { return lowestVisible(point) > targetHeight; }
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
  // 目印ポイントも、経路ポイントと同じプレートで色を変えて示す。
  const total = routeLength(source) || 1;
  const markers = (source.markers ?? []).map(marker => {
    const progress = Math.max(0, Math.min(1, pointAlong(source, marker.id) / total));
    return { ...routeAt(progress, source), id: marker.id, kind: 'marker', previous: routeAt(Math.max(0, progress - .01), source), next: routeAt(Math.min(1, progress + .01), source) };
  });
  const points = source.map((node, index) => ({ ...node, previous: source[Math.max(0, index - 1)], next: source[Math.min(source.length - 1, index + 1)] }));
  [...points, ...markers].forEach(node => {
    if (node.kind === 'green') return;
    const tagHeight = terrainHeight(node.x, node.y) + .65;
    if (isTerrainOccluded(node, tagHeight)) return;
    const { previous, next } = node;
    const dx = next.x - previous.x, dy = next.y - previous.y, length = Math.hypot(dx, dy) || 1;
    const forward = { x: dx / length, y: dy / length }, lateral = { x: forward.y, y: -forward.x };
    // 目印は配置の基準にするので、遠くからも分かるように立て札を立てる。文字の大きさは距離で変えない。
    if (node.kind === 'marker') {
      const ground = terrainHeight(node.x, node.y);
      const foot = project({ x: node.x, y: node.y, z: ground }), head = project({ x: node.x, y: node.y, z: ground + 2.5 });
      if (foot && head) {
        context.strokeStyle = '#ffb35c'; context.lineWidth = 2.5; context.beginPath(); context.moveTo(foot.x, foot.y); context.lineTo(head.x, head.y); context.stroke();
        context.font = '800 18px system-ui'; context.textAlign = 'center'; context.textBaseline = 'middle';
        const half = context.measureText(node.id).width / 2 + 7;
        context.fillStyle = '#ffb35c'; context.fillRect(head.x - half, head.y - 24, half * 2, 24);
        context.fillStyle = '#2b1a05'; context.fillText(node.id, head.x, head.y - 12);
      }
    }
    // 番号3桁だけを示す、芝上の控えめなタグプレート。
    const center = { x: node.x, y: node.y }, corners = [[-.7, -.18], [.7, -.18], [.7, .18], [-.7, .18]].map(([side, along]) => {
      const x = center.x + lateral.x * side + forward.x * along, y = center.y + lateral.y * side + forward.y * along;
      // 板は水平に置く。崖の縁で奥の辺が下がると、文字が上下逆になる。
      return project({ x, y, z: terrainHeight(center.x, center.y) + .12 });
    });
    if (corners.some(point => !point)) return;
    const plateColor = node.kind === 'tee' ? '#eadb83' : node.kind === 'marker' ? '#ffb35c' : '#bcdd69';
    context.fillStyle = plateColor; context.strokeStyle = '#244a30'; context.lineWidth = 1.2; context.beginPath(); corners.forEach((point, pointIndex) => pointIndex ? context.lineTo(point.x, point.y) : context.moveTo(point.x, point.y)); context.closePath(); context.fill(); context.stroke();
    // ID は空中へ浮かせず、画像テクスチャとしてプレートへ直接貼り付ける。
    // 表示はレイアウト編集画面の呼び名（TEE・P1…、目印は M1…）にそろえる。
    const plateLabel = node.kind === 'marker' ? node.id : node.kind === 'tee' ? 'TEE' : `P${source.findIndex(item => item.id === node.id)}`;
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
// 画面に描く穴の半径。プレイでは、入ったと判定する範囲（中心から 12cm）に近い大きさにして、外れて見えないようにする。
function cupScreenRadius(scale) {
  return play ? Math.max(3.5, Math.min(canvas.width / 40, scale * .1)) : Math.max(3.5, Math.min(8, scale * .16));
}
function drawCupHole() {
  const cup = cupPosition(); if (!cup) return;
  const point = project({ x: cup.x, y: cup.y, z: terrainHeight(cup.x, cup.y) + .03 });
  if (!point) return;
  const radius = cupScreenRadius(point.scale);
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
      queueGround(corners, colorFor(surfaceAt(center.x, center.y), depth, center.x, center.y));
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
// 地面の面は一度集めてから、遠い距離帯から順に塗る。手前の地面が奥を隠すので、打ち下ろしや崖がそのとおりに見える。
let groundQueue = [];
function queueGround(world, fillStyle) { groundQueue.push({ world, fillStyle }); }
function drawGroundPolygon(points, fillStyle) { queueGround(points.map(point => ({ x: point.x, y: point.y, z: terrainHeight(point.x, point.y) + .16 })), fillStyle); }
function paintGround() {
  const ahead = point => (point.x - camera.x) * Math.sin(camera.yaw) + (point.y - camera.y) * Math.cos(camera.yaw);
  const items = groundQueue.map(item => { const distances = item.world.map(ahead); return { ...item, distances, min: Math.min(...distances), max: Math.max(...distances) }; });
  groundQueue = [];
  // 距離帯は、近いほど細かくする。
  const edges = [-Infinity, 4];
  while (edges.at(-1) < 900) edges.push(edges.at(-1) * 1.25 + 1);
  edges.push(Infinity);
  // 面のうち、視線方向の距離が limit の手前側（sign=1）か奥側（sign=-1）の部分を残す。
  const cut = (points, limit, sign) => points.flatMap((a, index) => {
    const b = points[(index + 1) % points.length], da = (limit - ahead(a)) * sign, db = (limit - ahead(b)) * sign, kept = da >= 0 ? [a] : [];
    if ((da >= 0) !== (db >= 0)) { const m = da / (da - db); kept.push({ x: a.x + (b.x - a.x) * m, y: a.y + (b.y - a.y) * m, z: a.z + (b.z - a.z) * m }); }
    return kept;
  });
  // 読取画面は起伏を読むので、質感を重ねない。
  const textured = camera.mode !== 'green-read';
  if (textured) groundDetail.begin();
  for (let band = edges.length - 2; band >= 0; band -= 1) {
    // 帯の境目にすき間が出ないよう、奥へ少し重ねる。
    const near = edges[band], far = edges[band + 1] * 1.01;
    for (const item of items) {
      if (item.max < near || item.min > far) continue;
      let points = item.world;
      if (item.min < near) points = cut(points, near, -1);
      if (item.max > far) points = cut(points, far, 1);
      const screen = clipNear(points).map(project);
      if (screen.length < 3 || screen.some(point => !point)) continue;
      context.fillStyle = item.fillStyle; context.beginPath(); screen.forEach((point, index) => index ? context.lineTo(point.x, point.y) : context.moveTo(point.x, point.y)); context.closePath(); context.fill();
    }
    if (textured) groundDetail.paint(near);
  }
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
  // 軸を斜めにしたグリーンは、平面図の形と中の目印も同じ向きに回す（文字は回さない）。
  const turn = (hole().layout?.green?.angle ?? 0) * Math.PI / 180;
  const spin = (px, py) => ({ x: centerX + (px - centerX) * Math.cos(turn) + (py - centerY) * Math.sin(turn), y: centerY - (px - centerX) * Math.sin(turn) + (py - centerY) * Math.cos(turn) });
  context.fillStyle = '#76b85b'; context.strokeStyle = '#dfffc4'; context.lineWidth = 1.2;
  context.save(); context.translate(centerX, centerY); context.rotate(-turn); context.translate(-centerX, -centerY);
  if (frame.twin) {
    const scale = radius / frame.radiusY;
    [-.5, .5].forEach(side => { context.beginPath(); context.arc(centerX + side * frame.twin.spread * scale, centerY, frame.twin.radius * scale, 0, Math.PI * 2); context.fill(); context.stroke(); });
  } else {
    const scale = radius / Math.max(frame.radiusX, frame.radiusY);
    context.beginPath(); context.ellipse(centerX, centerY, frame.radiusY * scale, frame.radiusX * scale, 0, 0, Math.PI * 2); context.fill(); context.stroke();
    context.strokeStyle = '#f5a65b';
    if (frame.tier) {
      // 段の境を破線で示す。
      const y = centerY - (frame.tier.offset ?? 0) * scale;
      context.setLineDash([4, 3]); context.beginPath(); context.moveTo(centerX - frame.radiusY * scale, y); context.lineTo(centerX + frame.radiusY * scale, y); context.stroke(); context.setLineDash([]);
    } else if (frame.radiusX === frame.radiusY) [14, 29, 43].forEach(value => { context.beginPath(); context.arc(centerX, centerY, value, 0, Math.PI * 2); context.stroke(); });
  }
  drawScreenArrow({ x: centerX, y: centerY - 36 }, { x: centerX, y: centerY + 36 }, '#83d9ff', 2.6);
  drawScreenArrow({ x: centerX + 20, y: centerY - 28 }, { x: centerX + 20, y: centerY + 28 }, '#f4d46d', 1.8);
  context.restore();
  context.fillStyle = '#83d9ff'; context.fillText('奥・高', centerX, centerY - radius - 7); context.fillText('入口・低', centerX, centerY + radius + 15);
  const cupAlong = (cup.x - frame.center.x) * frame.direction.x + (cup.y - frame.center.y) * frame.direction.y;
  const cupLateral = (cup.x - frame.center.x) * frame.right.x + (cup.y - frame.center.y) * frame.right.y;
  const alongSpan = Math.max(frame.radiusX, frame.radiusY), lateralSpan = alongSpan;
  const { x: cupX, y: cupY } = spin(centerX + cupLateral / lateralSpan * radius, centerY - cupAlong / alongSpan * radius);
  context.fillStyle = '#ff7fcb'; context.beginPath(); context.arc(cupX, cupY, 5, 0, Math.PI * 2); context.fill(); context.fillStyle = '#ffffff'; context.fillText('CUP', cupX, cupY + 4);
  if (camera.mode === 'green-read') {
    const ball = readerBallPosition(frame);
    const ballAlong = (ball.x - frame.center.x) * frame.direction.x + (ball.y - frame.center.y) * frame.direction.y;
    const ballLateral = (ball.x - frame.center.x) * frame.right.x + (ball.y - frame.center.y) * frame.right.y;
    const { x: ballX, y: ballY } = spin(centerX + ballLateral / lateralSpan * radius, centerY - ballAlong / alongSpan * radius);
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
  if (!frame.twin) {
    greenPatches(frame).forEach(patch => {
      const x = patch.points.reduce((sum, p) => sum + p.x / 4, 0), y = patch.points.reduce((sum, p) => sum + p.y / 4, 0);
      queueGround(patch.points.map(p => ({ ...p, z: terrainHeight(p.x, p.y) + .18 })), greenReaderSurfaceColor(terrainHeight(x, y), heightBounds, x, y));
    });
    return;
  }
  const spacing = .7, tiles = [];
  for (let along = -frame.radiusX; along < frame.radiusX; along += spacing) for (let lateral = -frame.radiusY; lateral < frame.radiusY; lateral += spacing) {
    const localCorners = [[along, lateral], [along + spacing, lateral], [along + spacing, lateral + spacing], [along, lateral + spacing]];
    if (!localCorners.every(([a, l]) => greenLevel(frame, greenWorldPoint(frame, a, l)) <= 1.005)) continue;
    const points = localCorners.map(([a, l]) => {
      const x = frame.center.x + frame.direction.x * a + frame.right.x * l;
      const y = frame.center.y + frame.direction.y * a + frame.right.y * l;
      return { x, y, z: terrainHeight(x, y) + .18 };
    });
    const screen = points.map(project);
    if (screen.some(point => !point)) continue;
    const depth = screen.reduce((sum, point) => sum + point.depth, 0) / screen.length;
    tiles.push({ points, depth, along, lateral });
  }
  tiles.sort((a, b) => b.depth - a.depth).forEach(tile => {
    const x = frame.center.x + frame.direction.x * (tile.along + spacing / 2) + frame.right.x * (tile.lateral + spacing / 2);
    const y = frame.center.y + frame.direction.y * (tile.along + spacing / 2) + frame.right.y * (tile.lateral + spacing / 2);
    queueGround(tile.points, greenReaderSurfaceColor(terrainHeight(x, y), heightBounds, x, y));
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
  // 低い面も、フェアウェイより明るい芝にする（2段グリーンの下段が地面に紛れない）。
  const low = [132, 194, 88], high = [196, 232, 112];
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
    pointAt(approach.fairwayEnd, -approach.roughLeft), pointAt(approach.fringeRadius, -approach.roughLeft),
    pointAt(approach.fringeRadius, approach.roughRight), pointAt(approach.fairwayEnd, approach.roughRight),
  ], '#397943');
  drawGroundPolygon([
    pointAt(approach.fairwayEnd, -approach.approachHalf), pointAt(approach.fringeRadius, -approach.approachHalf),
    pointAt(approach.fringeRadius, approach.approachHalf), pointAt(approach.fairwayEnd, approach.approachHalf),
  ], '#619f51');
}
// 2つの円の外周をつないだ輪郭。右の円の外側の弧、左の円の外側の弧の順にたどる。
function twinOutline(frame) {
  const { radius, spread } = frame.twin, join = Math.acos(spread / 2 / radius);
  return [1, -1].flatMap(side => Array.from({ length: 25 }, (_, index) => {
    const angle = -(Math.PI - join) + index / 24 * 2 * (Math.PI - join);
    return greenWorldPoint(frame, side * Math.sin(angle) * radius, side * (spread / 2 + Math.cos(angle) * radius));
  }));
}
// グリーンの輪郭。level は greenLevel の値（1 がグリーンの縁、1.32 がカラーの外縁）。
function greenOutline(frame, level) {
  if (frame.twin) return twinOutline({ ...frame, twin: { ...frame.twin, radius: frame.twin.radius * level } });
  return Array.from({ length: 48 }, (_, index) => {
    const angle = index / 48 * Math.PI * 2;
    return greenWorldPoint(frame, Math.cos(angle) * frame.radiusX * level, Math.sin(angle) * frame.radiusY * level);
  });
}
// 楕円のグリーンを、進行方向と左右に区切った面。段のある面も地形に沿い、縁は滑らかになる。
function greenPatches(frame) {
  const count = Math.ceil(frame.radiusX * 2), parts = 6, patches = [];
  const alongAt = index => -frame.radiusX * Math.cos(Math.PI * index / count);
  const at = (along, ratio) => greenWorldPoint(frame, along, ratio * frame.radiusY * Math.sqrt(Math.max(0, 1 - (along / frame.radiusX) ** 2)));
  for (let index = 0; index < count; index += 1) {
    const a = alongAt(index), b = alongAt(index + 1);
    for (let part = 0; part < parts; part += 1) {
      const left = part / parts * 2 - 1, right = (part + 1) / parts * 2 - 1;
      patches.push({ along: (a + b) / 2, points: [at(a, left), at(b, left), at(b, right), at(a, right)] });
    }
  }
  return patches;
}
// side "back" のラフは、グリーンの奥の縁から width m まで。横幅はグリーン地点の左右のラフに合わせる。
function drawBackRough() {
  const width = Math.max(0, ...(courseFeatures().rough ?? []).filter(item => item.side === 'back').map(item => item.width));
  const frame = greenFrame();
  if (!width || !frame) return;
  const end = nodes().at(-1), total = routeLength() / .9144;
  const half = side => (end.width ?? 30) / 2 + (end.firstCut ?? 0) + roughWidthAt(total, side);
  const right = { x: frame.approach.y, y: -frame.approach.x };
  const at = (beyond, lateral) => ({ x: frame.center.x + frame.approach.x * beyond + right.x * lateral, y: frame.center.y + frame.approach.y * beyond + right.y * lateral });
  const turn = (hole().layout?.green?.angle ?? 0) * Math.PI / 180;
  const far = Math.hypot(frame.radiusX * Math.cos(turn), frame.radiusY * Math.sin(turn)) + width, rows = Math.ceil(far / 4), columns = 10, left = half('left'), span = left + half('right');
  for (let row = 0; row < rows; row += 1) for (let column = 0; column < columns; column += 1) {
    const a = far * row / rows, b = far * (row + 1) / rows, c = -left + span * column / columns, d = -left + span * (column + 1) / columns;
    drawGroundPolygon([at(a, c), at(b, c), at(b, d), at(a, d)], row % 2 ? '#3d8547' : '#367b42');
  }
}

function drawSmoothCourseSurfaces() {
  // フェアウェイの外側に、ファーストカットと指定されたラフを帯で描く。
  const opening = nodes(), courseLength = routeLength() / .9144;
  let coveredYd = 0;
  for (let leg = 1; leg < opening.length; leg += 1) {
    const start = opening[leg - 1], end = opening[leg], dx = end.x - start.x, dy = end.y - start.y;
    const length = Math.hypot(dx, dy) || 1, direction = { x: dx / length, y: dy / length }, right = { x: direction.y, y: -direction.x };
    const samples = Math.max(16, Math.ceil(length / 6));
    for (let index = 0; index < samples; index += 1) {
      const ratios = [index / samples, (index + 1) / samples];
      const alongYd = Math.min(courseLength, coveredYd + length * (index + .5) / samples / .9144);
      for (const side of [-1, 1]) {
        const rough = roughWidthAt(alongYd, side < 0 ? 'left' : 'right');
        const edges = ratios.map(ratio => {
          const half = ((start.width ?? 30) + ((end.width ?? start.width ?? 30) - (start.width ?? 30)) * ratio) / 2;
          const cut = half + firstCutAt(start, end, ratio);
          return [half, cut, cut + rough].map(offset => ({ x: start.x + direction.x * length * ratio + right.x * offset * side, y: start.y + direction.y * length * ratio + right.y * offset * side }));
        });
        const deepWidth = deepRoughAt(alongYd, side < 0 ? 'left' : 'right'), bare = noFairwayAt(alongYd), deep = deepWidth > 0 && !bare;
        if (rough > 0) drawGroundPolygon([edges[0][1], edges[1][1], edges[1][2], edges[0][2]], deep ? (index % 2 ? '#56712f' : '#4b652a') : index % 2 ? '#3d8547' : '#367b42');
        if (!noFairwayAt(alongYd)) drawGroundPolygon([edges[0][0], edges[1][0], edges[1][1], edges[0][1]], index % 2 ? '#4d964a' : '#488f47');
        if (bare && deepWidth) {
          const inner = ratios.map(ratio => {
            const half = ((start.width ?? 30) + ((end.width ?? start.width ?? 30) - (start.width ?? 30)) * ratio) / 2;
            return [half, half + deepWidth].map(offset => ({ x: start.x + direction.x * length * ratio + right.x * offset * side, y: start.y + direction.y * length * ratio + right.y * offset * side }));
          });
          drawGroundPolygon([inner[0][0], inner[1][0], inner[1][1], inner[0][1]], index % 2 ? '#56712f' : '#4b652a');
        }
      }
    }
    coveredYd += length / .9144;
  }
  drawBackRough();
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
  const ringSpec = surround();
  for (let index = 0; index < strips.length - 1; index += 1) {
    const color = Math.floor(index / 3) % 2 ? '#66ad55' : '#559d4c';
    // 横にも区切って地形に沿わせる。1枚の面だと、両端が斜面で上がったとき中央がグリーンより高く描かれる。
    const across = (strip, ratio) => ({ x: strip.left.x + (strip.right.x - strip.left.x) * ratio, y: strip.left.y + (strip.right.y - strip.left.y) * ratio });
    const between = (ratio, t) => {
      const from = across(strips[index], ratio), to = across(strips[index + 1], ratio);
      return { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t };
    };
    const slices = ringSpec || courseFeatures().noFairway ? 5 : 1;
    for (let slice = 0; slice < slices; slice += 1) for (let part = 0; part < 10; part += 1) {
      const t = slice / slices, u = (slice + 1) / slices;
      const middle = between((part + .5) / 10, (t + u) / 2), ring = ringSpec && surroundAt(middle.x, middle.y);
      if (ring && ring.beyond >= ringSpec.gap) continue;
      const bare = noFairwayAt(closestRoute(middle).progress * routeLength() / .9144);
      drawGroundPolygon([between(part / 10, t), between(part / 10, u), between((part + 1) / 10, u), between((part + 1) / 10, t)], bare ? (index % 2 ? '#3d8547' : '#367b42') : color);
    }
  }
  drawGreenApproachSurface();
  // 崖は芝の上に重ねて描く。近景でも欠けないよう、短く区切る。
  cliffs().forEach(item => {
    const from = item.fromYd * .9144, to = Math.min(routeLength(), item.toYd * .9144), count = Math.max(1, Math.ceil((to - from) / 5));
    const edge = (index) => {
      const point = routeAtDistance(from + (to - from) * index / count);
      // 横も区切る。端から端まで 1 枚にすると、左右の斜面の高さに引っ張られて地面から浮き、空に見える。
      return Array.from({ length: 25 }, (_, step) => step * 5 - 60).map(lateral => ({ x: point.x + point.direction.y * lateral, y: point.y - point.direction.x * lateral }));
    };
    for (let index = 0; index < count; index += 1) {
      const near = edge(index), far = edge(index + 1);
      for (let step = 1; step < near.length; step += 1) drawGroundPolygon([near[step - 1], near[step], far[step], far[step - 1]], index % 2 ? '#75604a' : '#6a5641');
    }
  });
  // 崖の縁（edge）。台地の端に岩の帯を置き、その先の影で地面の途切れを示す。
  cliffs().filter(item => item.edge).forEach(item => {
    const at = pointAlong(nodes(), item.edge.pointId) + (item.edge.distance ?? 0);
    const band = (lateral, offset) => {
      const along = at + offset + Math.sin(lateral * 1.7) * .25 + Math.sin(lateral * .53) * .35, point = routeAtDistance(Math.max(0, Math.min(routeLength(), along)));
      return { x: point.x + point.direction.y * lateral, y: point.y - point.direction.x * lateral };
    };
    for (let lateral = -60; lateral < 60; lateral += 2) {
      const strip = (from, to, color) => drawGroundPolygon([band(lateral, from), band(lateral + 2, from), band(lateral + 2, to), band(lateral, to)], color);
      strip(-2.2, -.7, lateral % 4 ? '#a08b6c' : '#8c775b');
      strip(-.7, .1, '#2b2118');
    }
  });
  const spec = surround(), ringFrame = spec && greenFrame();
  if (ringFrame) {
    const { start, sweep } = surroundAngles(spec), count = Math.ceil(sweep / .09), outer = spec.gap + spec.pathWidth;
    const band = (from, to, color, alternate = color) => {
      for (let index = 0; index < count; index += 1) {
        const a = start + sweep * index / count, b = start + sweep * (index + 1) / count;
        drawGroundPolygon([surroundPoint(ringFrame, a, from), surroundPoint(ringFrame, b, from), surroundPoint(ringFrame, b, to), surroundPoint(ringFrame, a, to)], index % 2 ? alternate : color);
      }
    };
    for (let beyond = outer; beyond < outer + SURROUND_REACH; beyond += 2) {
      const even = (beyond - outer) % 4 < 2;
      band(beyond, beyond + 2, spec.ob ? (even ? '#2b5a39' : '#264f33') : (even ? '#3d8547' : '#367b42'), spec.ob ? (even ? '#275336' : '#224a30') : undefined);
    }
    band(spec.gap, outer, '#b5b2a6', '#aba89c');
  }
  drawRaisedSkirt();
  // カラー。グリーンとフェアウェイの境が分かるように、どの表示でも描く。
  const collarFrame = greenFrame(), inner = greenOutline(collarFrame, 1), outer = greenOutline(collarFrame, 1.32);
  inner.forEach((point, index) => {
    const next = (index + 1) % inner.length;
    drawGroundPolygon([point, inner[next], outer[next], outer[index]], '#3f7d42');
  });
  const objects = virtualObjects();
  const ellipse = (center, rx, ry, color, rotation = 0) => drawGroundPolygon(Array.from({ length: 28 }, (_, index) => {
    const angle = index / 28 * Math.PI * 2;
    const localX = Math.cos(angle) * rx, localY = Math.sin(angle) * ry;
    return { x: center.x + localX * Math.cos(rotation) - localY * Math.sin(rotation), y: center.y + localX * Math.sin(rotation) + localY * Math.cos(rotation) };
  }), color);
  // 四角は、地形に沿うように細かく区切って描く。
  const rectangle = (center, rx, ry, color, rotation = 0) => {
    const at = (u, v) => ({ x: center.x + u * rx * Math.cos(rotation) - v * ry * Math.sin(rotation), y: center.y + u * rx * Math.sin(rotation) + v * ry * Math.cos(rotation) });
    const columns = Math.ceil(rx), rows = Math.ceil(ry);
    for (let i = 0; i < columns; i += 1) for (let j = 0; j < rows; j += 1) {
      const u = i / columns * 2 - 1, u2 = (i + 1) / columns * 2 - 1, v = j / rows * 2 - 1, v2 = (j + 1) / rows * 2 - 1;
      drawGroundPolygon([at(u, v), at(u2, v), at(u2, v2), at(u, v2)], color);
    }
  };
  const hazard = (object, rx, ry, color) => (object.shape === 'rect' ? rectangle : ellipse)(objectPosition(object), object.rx ?? rx, object.ry ?? ry, color, object.rotation ?? 0);
  objects.waters.forEach(water => hazard(water, 15, 18, '#267fac'));
  objects.bunkers.forEach(bunker => hazard(bunker, 11, 6, '#d5b66f'));
  const end = nodes().at(-1), shape = hole().layout?.green ?? {};
  // 読取画面では上の細分化した実地形を使うため、平坦な楕円で覆わない。
  if (camera.mode !== 'green-read' && shape.twin) drawGroundPolygon(twinOutline(greenFrame()), '#91ce60');
  else if (camera.mode !== 'green-read') {
    const frame = greenFrame();
    // 2段グリーンは、下段・段の斜面・上段の色を変えて、段が分かるようにする。
    const tier = frame.tier;
    greenPatches(frame).forEach(patch => {
      const beyond = tier ? patch.along - (tier.offset ?? 0) : 0;
      const color = !tier ? '#91ce60' : Math.abs(beyond) <= tier.length / 2 ? '#78b14f' : beyond > 0 ? '#a8dc6c' : '#91ce60';
      drawGroundPolygon(patch.points, color);
    });
  }
}
function drawHorizonGuide() {
  if (!isGroundLevelView()) return;
  const y = canvas.height / 2;
  context.save(); context.setLineDash([10, 9]); context.strokeStyle = '#f4ffd988'; context.lineWidth = Math.max(1, canvas.width / 1200);
  context.beginPath(); context.moveTo(0, y); context.lineTo(canvas.width, y); context.stroke(); context.setLineDash([]);
  context.fillStyle = '#f4ffd9'; context.font = `800 ${Math.max(11, canvas.width / 95)}px system-ui`; context.textAlign = 'left'; context.strokeStyle = '#062218'; context.lineWidth = 3;
  context.strokeText('視線基準 0 m', 14, y - 8); context.fillText('視線基準 0 m', 14, y - 8); context.restore();
}
// プレイのスイング中は景色が変わらないので、一度描いたものを使い回し、アバターなどだけを描き直す。
// 毎回すべてを描くと表示が遅れ、クラブが届くのを見て押してもタイミングが遅くなる。
let stillScene = null;
const stillKey = () => [canvas.width, canvas.height, camera.x, camera.y, camera.z, camera.yaw, camera.pitch, camera.fov].join();
function drawScene() {
  resizeCanvas();
  const still = Boolean(play?.still?.());
  if (!still) stillScene = null;
  else if (stillScene?.key === stillKey()) {
    context.drawImage(stillScene.image, 0, 0);
    play.overlay?.(context);
    frameRequested = false;
    return;
  }
  const width = canvas.width, height = canvas.height, sky = context.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, generationConfig.warm ? '#6b4d55' : '#4d9bad'); sky.addColorStop(.58, generationConfig.warm ? '#e3a66d' : '#b8e0d0'); sky.addColorStop(1, '#275b3a'); context.fillStyle = sky; context.fillRect(0, 0, width, height);
  if (generationConfig.mist) { const mist = context.createLinearGradient(0, height * .34, 0, height); mist.addColorStop(0, '#e8f7e844'); mist.addColorStop(1, '#e8f7e800'); context.fillStyle = mist; context.fillRect(0, 0, width, height); }
  drawNearGround();
  const bounds = worldBounds(), step = 10, tiles = [];
  // 急斜面は大きなマス目だと地形とずれ、カラーやバンカーに食い込む。高低差のある所は細かく分ける。
  const addTile = (x, y, size) => {
    const world = [{ x, y }, { x: x + size, y }, { x: x + size, y: y + size }, { x, y: y + size }].map(point => ({ ...point, z: terrainHeight(point.x, point.y) }));
    const heights = [...world.map(point => point.z), terrainHeight(x + size / 2, y + size / 2)];
    if (size > step / 4 && Math.max(...heights) - Math.min(...heights) > 2) {
      for (const dy of [0, size / 2]) for (const dx of [0, size / 2]) addTile(x + dx, y + dy, size / 2);
      return;
    }
    const points = world.map(project);
    // 目の前のタイルは透視投影で無限に引き伸ばされるため、歩行時には
    // 上で描いた近景芝へ譲る。これで足元が水色に抜けるのを防ぐ。
    if (points.some(point => !point) || (isGroundLevelView() && points.some(point => point.depth < 12))) return;
    const depth = points.reduce((sum, point) => sum + point.depth, 0) / points.length;
    if (depth < 2 || depth > 700) return;
    // バンカーと池は輪郭どおりの面を上に重ねる。粗いマス目まで塗ると、四角くはみ出して見える。
    const middle = surfaceAt(x + size / 2, y + size / 2);
    tiles.push({ world, depth, surface: middle === 'bunker' || middle === 'water' ? 'rough' : middle, x: x + size / 2, y: y + size / 2 });
  };
  for (let y = Math.floor(bounds.minY / step) * step; y < bounds.maxY; y += step) for (let x = Math.floor(bounds.minX / step) * step; x < bounds.maxX; x += step) addTile(x, y, step);
  tiles.sort((a, b) => b.depth - a.depth).forEach(tile => queueGround(tile.world, colorFor(tile.surface, tile.depth, tile.x, tile.y)));
  drawSmoothCourseSurfaces();
  // 読取のグリーン面は、フェアウェイの帯より後に描く。
  if (!play) drawGreenReaderSurface();
  paintGround();
  play?.ground?.(context); // 地面に重ねる情報。木や旗より先に描く。
  if (!play) drawReaderContours();
  // 起伏読取では、簡易描画で奥の木がグリーン手前へ重なるのを避けるため景観を隠す。
  if (camera.mode !== 'green-read') {
    generatedTrees().map(tree => ({ tree, point: project({ x: tree.x, y: tree.y, z: terrainHeight(tree.x, tree.y) }) })).filter(item => item.point).sort((a, b) => b.point.depth - a.point.depth).forEach(item => drawTree(item.tree));
    drawObStakes();
  }
  if (!play) drawGreenGuide(); // 平面図が木に隠れないよう、後で描く。
  if (play) {
    drawGolfMarkers();
    drawCupHole();
    if (still) {
      const image = stillScene?.image ?? document.createElement('canvas');
      image.width = canvas.width; image.height = canvas.height;
      image.getContext('2d').drawImage(canvas, 0, 0);
      stillScene = { image, key: stillKey() };
    }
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
function moveToOverview() { leaveGreenReaderForNavigation(); const bounds = worldBounds(); placeCamera({ x: (bounds.minX + bounds.maxX) / 2, y: bounds.minY - 75, z: 85, yaw: 0, pitch: -.55, fov: 58 }); }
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
  greenReaderArea = { center, radiusX: radius + 12, radiusY: radius + 12 };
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
// 歩いては入れない崖の範囲。縁（edge）があれば縁の 1m 手前から、なければ区間の始まりから、区間の終わりまで。
function inCliffGap(x, y) {
  const along = closestRoute({ x, y }).progress * routeLength();
  return cliffs().some(item => {
    const from = item.edge ? pointAlong(nodes(), item.edge.pointId) + (item.edge.distance ?? 0) - 1 : (item.fromYd ?? Infinity) * .9144;
    return along > from && along < (item.toYd ?? -Infinity) * .9144;
  });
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
    const before = { x: camera.x, y: camera.y };
    camera.x += Math.sin(camera.yaw) * forward * speed + Math.cos(camera.yaw) * side * speed;
    camera.y += Math.cos(camera.yaw) * forward * speed - Math.sin(camera.yaw) * side * speed;
    // 歩行は崖の手前で止まる。すでに中にいる場合（自由視点から切り替えたとき）は、歩いて出られる。
    if (camera.mode === 'walk' && !inCliffGap(before.x, before.y) && inCliffGap(camera.x, camera.y)) Object.assign(camera, before);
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
  ui.points.replaceChildren(); [...nodes(), ...(nodes().markers ?? [])].forEach(node => { const token = document.createElement('code'); token.textContent = node.id; ui.points.append(token); });
}
/* ---- コースデータの登録 ---- */
// 幅・グリーン・要素・傾斜は、修正依頼への回答（このデータ）を登録して作る。傾斜の形の意味は slopeDelta を参照。
const DATA_REQUEST = [
  '【回答形式】',
  '対象ホールで変更する項目だけを、次の形の JSON で返してください（レビュー画面の「コースデータの登録」に貼り付けます）。',
  '書いた項目は丸ごと置き換わります（残すものも含めて書く）。書かない項目は変わりません。',
  '"prompt" は必ず含めてください。このホールを最初から作り直せる統合版の文章で、「統合版プロンプト」に今回の修正を反映し、数値と基準ポイントも書きます。',
  '{"widths":{"ポイントID":25},"green":{"radiusYd":15},"features":{"rough":[{"side":"both","width":10}],"ob":[{"side":"both","distance":30}],"treeRows":[{"side":"both","distance":35,"spacing":11,"height":6,"radius":4}],"approach":{"length":18,"width":10}},"bunkers":[{"anchor":{"pointId":"M1","distance":0,"lateral":12},"rx":15,"ry":3.5,"angle":0}],"waters":[],"slopes":[{"area":"rough","side":"both","percent":10}]}',
  'widths: ポイントでのフェアウェイ幅（m、12〜80）。ポイント間はなめらかに変化する。目印ポイント（M…）には指定できない。',
  'green: 円は {"radiusYd":15}。左右に並ぶ2つの円をつないだ形は {"twin":{"radius":10,"spread":10,"rise":0.5}}（m。spread は中心の間隔で 4〜直径-2。幅は spread+2×radius。rise は右の円が高い量で、spread の 7% まで。負なら左が高い）。受けグリーンは "receiver": true を加える。',
  'green: 楕円は {"oval":{"width":10,"length":20}}（m。length は進行方向）。2段グリーンは "tier":{"rise":0.35,"length":4,"offset":0} を加える（rise は奥の段が高い量 m、-0.8〜0.8。length は段の斜面の長さ 2〜10。offset は段の境の位置で、中心から奥へ m）。twin には使えない。',
  'green: 軸を斜めにするには "angle" を加える（度、-90〜90、正は左回り。60 なら奥の端がティーから見て 10 時、手前の端が 4 時）。段は軸に沿う。',
  'green: 砲台（周りより高いグリーン）は "raise"（高くする量 m、0〜4）を加える。"skirt" は元の地面まで下りる斜面の長さ（m、2〜20、省略時 6）。',
  'features.noFairway: フェアウェイのない区間（ラフになる）。[{"to":{"pointId":"M1","distance":0}}] ならティーから M1 まで。区間は from / to または fromYd / toYd。',
  'features.greenSurround: グリーンの周りのカート道とその外側。{"fromClock":8,"toClock":3,"gap":4,"pathWidth":2,"percent":30,"ob":true,"trees":{"spacing":5,"height":7,"radius":3}}。時刻は 12 が奥、3 が右、6 が手前で、fromClock から時計回りに toClock まで。gap はグリーンの縁から道まで m、percent は道の外の上り傾斜、ob はその外を OB にする。',
  'features.rough の side "back" は、グリーンの奥の縁から width m までのラフ（区間の指定は使わない）。',
  'features.rough の左右の指定に "deep": true を加えると、出すのが難しい深いラフになる（濃い色で描き、球は転がらず、飛距離が大きく落ちる）。',
  'features.treeRows の side "back" は、グリーン中心から奥へ distance m の位置に、横幅 width m（5〜150、省略時 40）で樹木を横に並べる（区間の指定は使わない）。',
  'features.ob の side "back" は、グリーン中心から奥へ distance m の位置に引く OB 境界（区間の指定は使わない）。',
  'features.ob の side "all" は、from〜to の区間がコース幅いっぱいの OB（崖。distance は不要）。"edge":{"pointId":"M1","distance":0} を加えると、その位置（台地の端）に崖の縁を描く。',
  'features: side は left / right / both。区間を限る場合は fromYd / toYd、または from / to（{"pointId":"M1","distance":0}）。',
  'bunkers / waters: 中心は anchor（distance は経路に沿って m、正はグリーン側。lateral は中心線から m、正は右）。rx は進行方向の半分の長さ、ry は半分の幅（m）。angle は度で、正は左回り。楕円ではなく四角にするには "shape":"rect" を加える。',
  'treeRows と greenSurround.trees の木は、高さ 2m・4m・6m を混ぜ、前後に最大 2.5m ずらして描く（height は使わない。radius は高さ 6m の木の枝の半径）。どの木も、指定がなければ地上 1m から葉が付く。',
  'treeRows と greenSurround.trees の spacing は、20 未満なら隙間なく並べる（実際の間隔は radius の 1.5 倍まで詰める）。まばらにする指示がある時だけ 20 以上にする。指定がなければ spacing は 5 にする。',
  'waters の水路は、{"from":{anchor と同じ形},"to":{同じ形},"width":1} でも指定できる（始点から終点まで幅 width m。斜めの水路に使う）。',
  'trees: 1本ずつ置く木。[{"anchor":{"pointId":"M1","distance":0,"lateral":0},"height":20,"radius":5}]（anchor はバンカーと同じ。height は高さ、radius は枝の半径 m）。"crownFrom" は葉の始まる高さ m（省略時は梢だけが葉）。葉のある高さには球が当たる。',
  'slopes の rough は "reach" で、坂が上る長さ（m、1〜60）を指定できる。省略時はフェアウェイ幅の半分。上った先は平ら。',
  'slopes の rough は "gap" で、フェアウェイの端から何 m 外で坂が始まるかを指定できる（0〜60、省略時 0）。',
  'slopes: area は rough / fairway。side は rough が坂を付ける側 left / right / both、fairway が高い側 left / right。percent は傾き（%。rough は -90〜90 で正は外側へ上る。fairway は 20 まで。30 度は約 58%、40 度は約 84%）。区間は features と同じ指定。グリーン脇のラフにも坂を付ける場合は "aroundGreen": true（指定がなければグリーンの周りは平ら）。坂が始まるグリーンの縁からの距離は "greenGap"（m、0〜30、省略時 1）。',
];
function currentData() {
  const layout = hole().layout ?? {}, route = nodes();
  return JSON.stringify({
    widths: Object.fromEntries(route.map((node) => [node.id, node.width])),
    green: {
      ...(layout.green?.twin ? { twin: layout.green.twin }
        : layout.green && layout.green.radiusX !== layout.green.radiusY ? { oval: { width: layout.green.radiusY * 2, length: layout.green.radiusX * 2 } }
        : { radiusYd: Math.round((layout.green?.radiusX ?? 16) / .9144 * 10) / 10 }),
      ...(layout.green?.tier ? { tier: layout.green.tier } : {}),
      ...(layout.green?.angle ? { angle: layout.green.angle } : {}),
      ...(layout.green?.raise ? { raise: layout.green.raise, ...(layout.green.skirt ? { skirt: layout.green.skirt } : {}) } : {}),
      ...(layout.virtualSpaceGeneration?.green?.baseSlope?.direction === 'receiver' ? { receiver: true } : {}),
    },
    features: layout.features ?? {}, bunkers: layout.objects?.bunkers ?? [], waters: layout.objects?.waters ?? [],
    trees: (layout.objects?.trees ?? []).map(({ anchor, height, canopyRadius, canopyBase }) => ({ anchor, height, radius: canopyRadius, ...(canopyBase === undefined ? {} : { crownFrom: canopyBase }) })),
    slopes: layout.virtualSpaceGeneration?.slopes ?? [],
  });
}
// 送る前に全文を確かめられるようにする。プレイ画面にはこの欄がない。
function showRequestPreview() {
  const box = document.querySelector('#requestPreviewBox');
  if (box?.open) document.querySelector('#requestPreview').value = editRequestText(true);
}
// 「修正内容」には、そのホールの統合版プロンプトを入れておく。続きを書き足すか、書き換えて送る。
// 書きかけはホールごとに持ち、統合版が新しくなった時は、送った後に触っていなければ差し替える。
const requestDrafts = new Map();
const savedPrompt = () => hole().layout?.virtualSpaceGeneration?.prompt ?? '';
function fillRequestBox() {
  if (!ui.prompt) return;
  const saved = savedPrompt();
  let draft = requestDrafts.get(hole().number);
  if (!draft || (draft.base !== saved && (draft.text === draft.base || draft.text === draft.sent))) {
    draft = { base: saved, text: saved };
    requestDrafts.set(hole().number, draft);
  }
  ui.prompt.value = draft.text;
}
function describeSlopes() {
  const sides = { left: '左', right: '右', both: '左右' };
  const lines = (hole().layout?.virtualSpaceGeneration?.slopes ?? []).map((s) => {
    const end = (point, yd, fallback) => point ? `${point.pointId}${point.distance ? `${point.distance > 0 ? '+' : ''}${point.distance}m` : ''}` : yd === undefined ? fallback : `${yd}yd`;
    const range = [s.fromYd, s.toYd, s.from, s.to].every((v) => v === undefined) ? '全区間' : `${end(s.from, s.fromYd, 'ティー')}〜${end(s.to, s.toYd, '終点')}`;
    return s.area === 'rough' ? `${sides[s.side]}ラフ：外側へ${s.percent > 0 ? '上る' : '下る'} ${Math.abs(s.percent)}%（${range}）・グリーン脇は${s.aroundGreen ? `縁の ${s.greenGap ?? 1}m 外から` : '平ら'}` : `フェアウェイ：${sides[s.side]}が高い ${s.percent}%（${range}）`;
  });
  ui.slopeList.textContent = lines.join('\n') || 'このホールに傾斜データはありません。';
  ui.holePrompt.value = hole().layout?.virtualSpaceGeneration?.prompt ?? '';
  fillRequestBox();
  showRequestPreview();
}
function setSlopes(slopes) {
  const target = hole();
  target.layout ??= { nodes: defaultNodes(target) };
  target.layout.virtualSpaceGeneration = { prompt: '', ...target.layout.virtualSpaceGeneration, slopes, updatedAt: new Date().toISOString() };
  saveGenerationDirectives(); groundDetail.reset(); describeSlopes(); requestDraw();
}
// 検査は course-data.js にある（ローカルサーバーも同じ検査を使う）。
// from / to で指定した水路を、ほかの池と同じ anchor・angle・rx・ry に直す。目印の位置はこの画面だけが知っている。
function waterFromLine(line) {
  const from = anchorPosition(line.from), to = anchorPosition(line.to);
  const middle = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }, total = routeLength() || 1;
  const near = closestRoute(middle), along = near.progress * total, frame = routeAt(near.progress);
  const dx = middle.x - frame.x, dy = middle.y - frame.y;
  const forward = dx * frame.direction.x + dy * frame.direction.y, lateral = dx * frame.direction.y - dy * frame.direction.x;
  const turn = (Math.atan2(to.y - from.y, to.x - from.x) - Math.atan2(frame.direction.y, frame.direction.x)) * 180 / Math.PI;
  const round = value => Math.round(value * 10) / 10;
  return { anchor: { pointId: line.from.pointId, distance: round(along + forward - pointAlong(nodes(), line.from.pointId)), lateral: round(lateral) }, rx: round(Math.max(.5, Math.hypot(to.x - from.x, to.y - from.y) / 2)), ry: line.width / 2, angle: round(((turn + 540) % 360) - 180), shape: 'rect' };
}
function parseCourseData(text) {
  const data = window.courseData.parse(text, { route: nodes(), markers: nodes().markers ?? [] });
  if (data.waters) data.waters = data.waters.map(item => (item.from ? waterFromLine(item) : item));
  return data;
}
function applyCourseData(data) {
  const target = hole();
  target.layout ??= { nodes: defaultNodes(target) };
  const layout = target.layout;
  layout.nodes ??= defaultNodes(target);
  layout.nodes.forEach((node) => { node.width = data.widths?.[node.id] ?? node.width; });
  if (data.features) layout.features = data.features;
  for (const key of ['bunkers', 'waters']) if (data[key]) layout.objects = { ...layout.objects, [key]: data[key] };
  // 1本ずつ置く木。保存形式では樹冠の半径を canopyRadius と呼ぶ。
  if (data.trees) layout.objects = { ...layout.objects, trees: data.trees.map(({ anchor, height, radius, crownFrom }) => ({ anchor, height, canopyRadius: radius, ...(crownFrom === undefined ? {} : { canopyBase: crownFrom }) })) };
  if (data.green) {
    const { twin, oval, tier } = data.green, radius = twin ? twin.radius : oval ? oval.width / 2 : data.green.radiusYd * .9144;
    const { twin: previousTwin, tier: previousTier, raise: previousRaise, skirt: previousSkirt, ...shape } = layout.green ?? {};
    layout.green = { offsetX: 0, offsetY: 0, ...shape, angle: data.green.angle ?? 0, radiusX: twin ? twin.spread / 2 + radius : oval ? oval.length / 2 : radius, radiusY: radius,
      ...(data.green.raise ? { raise: data.green.raise, ...(data.green.skirt ? { skirt: data.green.skirt } : {}) } : {}),
      ...(twin ? { twin: { radius: twin.radius, spread: twin.spread, rise: twin.rise } } : {}),
      ...(tier ? { tier: { rise: tier.rise, length: tier.length, offset: tier.offset ?? 0 } } : {}) };
  }
  if (data.green || data.slopes || data.prompt !== undefined) {
    const directive = { prompt: '', ...layout.virtualSpaceGeneration, updatedAt: new Date().toISOString() };
    if (data.prompt !== undefined) directive.prompt = data.prompt;
    if (data.slopes) directive.slopes = data.slopes;
    if (data.green) {
      directive.green = { ...directive.green, shape: data.green.twin ? { type: 'twin' } : data.green.oval ? { type: 'oval' } : { type: 'circle', radiusYd: data.green.radiusYd } };
      if (data.green.receiver === true) directive.green.baseSlope = { direction: 'receiver', strength: 'weak' };
      if (data.green.receiver === false) delete directive.green.baseSlope;
    }
    layout.virtualSpaceGeneration = directive;
  }
  saveGenerationDirectives(); rebuildConfig(); describeSlopes(); requestDraw();
  // コース画面の下書きへ渡す。受け取られると返事が来る。
  window.opener?.postMessage({ type: 'fairway-atelier:virtual-layout', courseTitle: review.title, holeNumber: target.number, layout: { widths: data.widths, green: layout.green, features: layout.features, objects: layout.objects } }, location.origin);
}
function registerCourseData() {
  try {
    applyCourseData(parseCourseData(ui.slopeInput.value));
    ui.slopeStatus.textContent = 'この画面に反映しました。コース画面の下書きには届いていません。';
    waitForCourseScreen();
  } catch (error) { ui.slopeStatus.textContent = error.message; reportApply('failed', error.message); }
}
// コース画面の返事を待つ。返事がなければ、届いていないことをはっきり伝える。
let replyTimer = null;
function waitForCourseScreen() {
  clearTimeout(replyTimer);
  replyTimer = setTimeout(() => courseScreenReplied(false, '返事がありません。コース画面を Ctrl+Shift+R で再読み込みし、「仮想空間をレビュー」を開き直してください。'), 1500);
}
function courseScreenReplied(ok, reason) {
  clearTimeout(replyTimer);
  const message = ok ? 'この画面とコース画面の下書きに反映しました。残すには、コース画面で「変更をコースへ反映」を押してください。' : `コース画面の下書きには届いていません。${reason}`;
  ui.slopeStatus.textContent = message;
  reportApply(ok ? 'applied' : 'failed', ok ? '' : reason);
}

function markRequestSent() {
  const draft = requestDrafts.get(hole().number);
  if (draft) draft.sent = draft.text;
}

async function copyEditRequest() {
  const text = editRequestText();
  if (!text) return;
  markRequestSent();
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const fallback = document.createElement('textarea'); fallback.value = text; fallback.style.position = 'fixed'; fallback.style.opacity = '0'; document.body.append(fallback); fallback.select(); document.execCommand('copy'); fallback.remove();
  }
  ui.status.textContent = '修正依頼をコピーしました。このチャットへ貼り付け、必要なら画面のスクリーンショットも添付してください。';
}
function editRequestText(preview = false) {
  const request = ui.prompt.value.trim() || (preview ? '（「修正内容」に書いた文章がここに入ります）' : '');
  if (!request) { ui.status.textContent = 'まず、修正したい内容を書いてください。'; return ''; }
  const saved = savedPrompt().trim();
  if (!preview && request === saved) { ui.status.textContent = '今の文章のままです。追記か書き換えをしてから送ってください。'; return ''; }
  const yaw = ((camera.yaw * 180 / Math.PI % 360) + 360) % 360;
  const pitch = camera.pitch * 180 / Math.PI;
  return [
    '【仮想空間レビューの修正依頼】',
    `コース: ${review.title}`,
    `対象: HOLE ${String(hole().number).padStart(2, '0')} / Par ${hole().par}`,
    `表示視点: ${camera.mode === 'walk' ? '歩行（プレイヤー目線）' : '自由視点'} / 位置 x:${camera.x.toFixed(1)}, y:${camera.y.toFixed(1)}, z:${camera.z.toFixed(1)} / 向き:${yaw.toFixed(0)}° / 仰角:${pitch.toFixed(0)}°`,
    `参照可能なポイントID: ${[...nodes(), ...(nodes().markers ?? [])].map(node => node.id).join(', ')}`,
    // 画面の P1・P2… は ID の番号ではなく、ティーから数えた順番。
    `画面の表示名: ${nodes().slice(1, -1).map((node, index) => `P${index + 1}=${node.id}`).join(', ') || '（中間ポイントなし）'}`,
    '',
    '修正希望:',
    ...(saved ? ['（統合版プロンプトに追記・書き換えをした文章です。統合版プロンプトとの違いが、今回の修正です。）'] : []),
    request,
    '',
    '※必要なら、この依頼と一緒に現在の画面のスクリーンショットを添付します。',
    '',
    `今のデータ: ${currentData()}`,
    `統合版プロンプト:\n${hole().layout?.virtualSpaceGeneration?.prompt || '（まだありません）'}`,
    '',
    ...DATA_REQUEST,
  ].join('\n');
}

/* ---- ローカルサーバー経由の依頼と提案（サーバーがある時だけ表示する） ---- */
let proposal = null;
async function api(path, method = 'GET', body) {
  const response = await fetch(`/api/${path}`, { method, cache: 'no-store', ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) });
  if (!response.ok) throw new Error((await response.json().catch(() => ({}))).detail ?? `サーバーのエラー (${response.status})`);
  return response.json();
}
async function sendEditRequest() {
  const text = editRequestText();
  if (!text) return;
  const route = nodes();
  try {
    await api('requests', 'POST', { courseTitle: review.title, holeNumber: hole().number, route: route.map(({ id }) => ({ id })), markers: (route.markers ?? []).map(({ id }) => ({ id })), text });
    markRequestSent();
    ui.status.textContent = `依頼を送りました。チャットで「HOLE ${String(hole().number).padStart(2, '0')} の依頼を処理して」と伝えてください。`;
    await refreshProposal();
  } catch (error) { ui.status.textContent = `依頼を送れませんでした: ${error.message}`; }
}
const PROPOSAL_STATES = { pending: '依頼を送りました。提案を待っています。', answered: '提案が届いています。', applied: 'この提案は反映済みです。', failed: 'この提案は反映できませんでした。' };
function showProposal() {
  ui.proposalStatus.textContent = proposal ? `${PROPOSAL_STATES[proposal.state]}${proposal.message ? ` ${proposal.message}` : ''}` : 'このホールの依頼はまだありません。';
  ui.proposalApply.hidden = !proposal?.result;
  ui.proposalApply.textContent = proposal?.state === 'answered' ? '提案を反映' : 'もう一度反映';
}
async function refreshProposal() {
  const query = new URLSearchParams({ course: review.title, hole: hole().number });
  const number = hole().number;
  try {
    const { request } = await api(`requests/latest?${query}`);
    if (number !== hole().number) return;
    proposal = request; showProposal();
  } catch { ui.proposalStatus.textContent = 'サーバーに接続できません。'; ui.proposalApply.hidden = true; }
}
// 反映するのは、表示中のホールの提案だけ。
let applyingId = null;
function applyProposal() {
  if (!proposal?.result || proposal.holeNumber !== hole().number) return;
  applyingId = proposal.id;
  ui.slopeInput.value = JSON.stringify(proposal.result);
  registerCourseData();
}
function reportApply(state, message) {
  const id = applyingId;
  if (!id) return;
  api(`requests/${id}/status`, 'POST', { state, message }).then(refreshProposal).catch(() => {});
}
async function startProposalSync() {
  try { if (!(await api('health')).ok) return; } catch { return; }
  ui.sendRequest.hidden = false; ui.proposalSection.hidden = false;
  ui.sendRequest.addEventListener('click', sendEditRequest);
  ui.proposalApply.addEventListener('click', applyProposal);
  ui.hole.addEventListener('change', () => { proposal = null; showProposal(); refreshProposal(); });
  refreshProposal();
  setInterval(() => { if (!document.hidden) refreshProposal(); }, 3000);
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
    review, camera, project, terrainHeight, surfaceAt, isCliff: (x, y) => isCliff(x, y) || inSurroundOb(x, y), slopeHeight: (x, y) => slopeDelta(closestRoute({ x, y })), generatedTrees, cupPosition, cupScreenRadius, cupTier: () => { const frame = greenFrame(), cup = cupPosition(); return frame && cup ? greenTierName(frame, cup) : ''; }, nodes, hole, requestDraw, canvas,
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
document.querySelector('#requestPreviewBox')?.addEventListener('toggle', showRequestPreview);
document.querySelector('#promptInput')?.addEventListener('input', (event) => {
  const draft = requestDrafts.get(hole().number);
  if (draft) draft.text = event.target.value;
  showRequestPreview();
});
ui.slopeRegister.addEventListener('click', () => { applyingId = null; registerCourseData(); });
startProposalSync();
window.addEventListener('message', (event) => {
  if (event.origin !== location.origin) return;
  if (event.data?.type === 'fairway-atelier:virtual-layout-applied') courseScreenReplied(true);
  if (event.data?.type === 'fairway-atelier:virtual-layout-rejected') courseScreenReplied(false, String(event.data.reason ?? ''));
});
ui.slopeClear.addEventListener('click', () => { setSlopes([]); ui.slopeStatus.textContent = 'このホールの傾斜データを削除しました。'; });
ui.hole.addEventListener('change', () => { holeIndex = Number(ui.hole.value); rebuildConfig(); renderReviewInfo(); describeSlopes(); ui.slopeStatus.textContent = ''; ui.status.textContent = ''; moveToOverview(); });
window.addEventListener('resize', requestDraw);

rebuildConfig(); renderReviewInfo(); describeSlopes(); moveToInitialReviewView(); requestAnimationFrame(updateMovement); requestDraw();
}
