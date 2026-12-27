// コース管理（system/course.html）。諸元 JSON の登録、レイアウトの編集、仮想空間を開く操作だけを持つ。
import { databaseDelete, databaseRead, databaseReadAll, databaseWrite, newestFirst, updatedLabel } from './course-db.js';

const $ = selector => document.querySelector(selector);
const ui = Object.fromEntries([
  'status', 'importCourse', 'courseFile', 'savedCourses', 'deleteSavedCourse', 'saveCourseJson', 'playCourse', 'courseHint', 'holeTable', 'holeList',
  'layoutEditorDialog', 'layoutHole', 'layoutPreview', 'layoutPreviewSummary', 'layoutProfile', 'layoutProfileSummary', 'layoutNodeInfo',
  'addLayoutNode', 'deleteLayoutNode', 'addLayoutMarker', 'deleteLayoutMarker', 'resetLayoutToBrief', 'saveLayoutJson', 'openVirtualReview', 'openVirtualPlay', 'applyLayoutChanges',
].map(id => [id, $(`#${id}`)]));
const setMessage = text => { ui.status.textContent = text; };

const COURSE_BRIEF_FORMAT = 'fairway-atelier-course-brief';
const COURSE_BRIEF_VERSION = 1;
let layoutDraft = null;
let selectedLayoutNodeIndex = 1;
let selectedLayoutSegmentIndex = 0;
let layoutDrag = null;
let selectedLayoutMarker = null;
let layoutPreviewProjection = null;
let layoutProfileMaximumDistance = null;
let layoutProfileHeightRange = null;

const state = { courseTitle: '', activeCourseId: 'bundled', activeCourseSource: null };

// 同じ seed と諸元からは必ず同じ架空コースを組み立てる。実在レイアウトを
// 復元しないため、入力に含まれない配置・起伏・ピン位置はここで創作する。
function seededRandom(seed) {
  let value = seed >>> 0;
  return () => {
    value += 0x6D2B79F5;
    let result = value;
    result = Math.imul(result ^ result >>> 15, result | 1);
    result ^= result + Math.imul(result ^ result >>> 7, result | 61);
    return ((result ^ result >>> 14) >>> 0) / 4294967296;
  };
}

// 仮想空間のコース要素。レイアウト編集かプロンプトの変換で指定したものだけを描く。
const FEATURE_TYPES = {
  rough: { label: 'ラフ', fields: [['width', 'ファーストカット外の幅 m', 1, 60, 10]] },
  ob: { label: 'OB境界', fields: [['distance', 'ルート中心から m', 5, 150, 30]] },
  treeRows: { label: '樹木の列', fields: [['distance', 'ルート中心から m', 5, 150, 35], ['spacing', '間隔 m', 3, 60, 11], ['height', '高さ m', 2, 30, 6]] },
  approach: { label: '花道', fields: [['length', 'カラー手前の長さ m', 1, 80, 18], ['width', '幅 m', 2, 40, 10]] },
};
const FEATURE_SIDES = { both: '左右', left: '左', right: '右' };

function referencedPointIds(layout) {
  const anchors = Object.values(layout.objects ?? {}).flat().map(object => object?.anchor?.pointId);
  const ends = Object.values(layout.features ?? {}).flat().flatMap(item => [item?.from?.pointId, item?.to?.pointId]);
  return [...anchors, ...ends].filter(Boolean);
}

function validateFeatures(features, fail) {
  if (!features || typeof features !== 'object' || Array.isArray(features)) fail('features');
  Object.entries(features).forEach(([type, value]) => {
    if (type === 'noFairway') {
      const end = point => point === undefined || (typeof point?.pointId === 'string' && isNumberIn(point.distance ?? 0, -800, 800));
      if (!Array.isArray(value) || value.length > 10 || !value.every(item => item && end(item.from) && end(item.to) && [item.fromYd, item.toYd].every(yd => yd === undefined || isNumberIn(yd, 0, 800)))) fail('features.noFairway の区間');
      return;
    }
    if (type === 'greenSurround') {
      if (!value || !isNumberIn(value.fromClock, 0, 12) || !isNumberIn(value.toClock, 0, 12) || !isNumberIn(value.gap, 0, 20) || !isNumberIn(value.pathWidth, .5, 6) || !isNumberIn(value.percent, 0, 60)) fail('features.greenSurround の値');
      if (value.trees && (!isNumberIn(value.trees.spacing, 3, 30) || !isNumberIn(value.trees.height, 2, 30) || !isNumberIn(value.trees.radius, .5, 15))) fail('features.greenSurround.trees の値');
      return;
    }
    if (!FEATURE_TYPES[type]) fail(`features.${type}`);
    if (type !== 'approach' && (!Array.isArray(value) || value.length > 40)) fail(`features.${type}`);
    (type === 'approach' ? [value] : value).forEach(item => {
      const cliff = type === 'ob' && item?.side === 'all';
      if (!item || !cliff && FEATURE_TYPES[type].fields.some(([key, , min, max]) => !isNumberIn(item[key], min, max))) fail(`features.${type} の値`);
      if (type !== 'approach' && !FEATURE_SIDES[item.side] && !(type === 'ob' && ['back', 'all'].includes(item.side)) && !(type === 'rough' && item.side === 'back')) fail(`features.${type}.side`);
      if (type === 'treeRows' && !isNumberIn(item.radius, .5, 15)) fail('features.treeRows.radius');
      if (['from', 'to'].some(key => item[key] !== undefined && (typeof item[key]?.pointId !== 'string' || !isNumberIn(item[key].distance ?? 0, -800, 800)))) fail(`features.${type} の基準ポイント`);
      if (['fromYd', 'toYd'].some(key => item[key] !== undefined && !isNumberIn(item[key], 0, 800))) fail(`features.${type} の区間`);
    });
  });
}

function validateCourseBrief(pack) {
  const fail = message => { throw new Error(`コース諸元が不正です: ${message}`); };
  if (pack?.format !== COURSE_BRIEF_FORMAT || pack?.version !== COURSE_BRIEF_VERSION) fail('format または version');
  if (typeof pack.title !== 'string' || !pack.title.trim() || pack.title.length > 80) fail('title');
  if (pack.rights?.visibility !== 'local-only' || typeof pack.rights.sourceNote !== 'string' || !pack.rights.sourceNote.trim()) fail('rights');
  if (!Number.isInteger(pack.generator?.seed) || pack.generator.seed < 0 || pack.generator.seed > 0xFFFFFFFF) fail('generator.seed');
  if (!['hills', 'parkland', 'coastal'].includes(pack.generator.style)) fail('generator.style');
  if (!Array.isArray(pack.holes) || pack.holes.length < 1 || pack.holes.length > 18) fail('holes');
  const doglegs = ['none', 'left', 'right'];
  const elevations = ['level', 'uphill', 'downhill'];
  const hazardNames = ['water-left', 'water-right', 'bunker-left', 'bunker-right'];
  const treeDensities = ['none', 'low', 'medium', 'high'];
  const greenCharacters = ['flat', 'subtle', 'two-tier', 'bold'];
  pack.holes.forEach((hole, index) => {
    if (!hole || hole.number !== index + 1) fail(`holes[${index}].number`);
    if (!Number.isInteger(hole.par) || hole.par < 3 || hole.par > 5) fail(`holes[${index}].par`);
    if (!Number.isFinite(hole.lengthYd) || hole.lengthYd < 80 || hole.lengthYd > 700) fail(`holes[${index}].lengthYd`);
    if (hole.layout !== undefined) {
      const nodes = hole.layout?.nodes;
      if (!hole.layout || typeof hole.layout !== 'object' || Array.isArray(hole.layout) || !Array.isArray(nodes) || nodes.length < 2 || nodes.length > 20) fail(`holes[${index}].layout.nodes`);
      nodes.forEach((node, nodeIndex) => {
        if (!node || typeof node.id !== 'string' || !node.id || !isNumberIn(node.x, -750, 750) || !isNumberIn(node.y, -750, 750) || !isNumberIn(node.z, -80, 80) || !isNumberIn(node.width, 12, 80)) fail(`holes[${index}].layout.nodes[${nodeIndex}]`);
      });
      if (new Set(nodes.map(node => node.id)).size !== nodes.length) fail(`holes[${index}].layout.nodes の pointId 重複`);
      const ids = new Set(nodes.map(node => node.id));
      const markers = hole.layout.markers ?? [];
      if (!Array.isArray(markers) || markers.length > 40 || markers.some(marker => !marker || !/^M\d+$/.test(marker.id) || !ids.has(marker.pointId) || !isNumberIn(marker.distance, -800, 800))) fail(`holes[${index}].layout.markers`);
      markers.forEach(marker => ids.add(marker.id));
      if (referencedPointIds(hole.layout).some(id => !ids.has(id))) fail(`holes[${index}].layout の基準ポイントがありません`);
      if (nodes[0].kind !== 'tee' || nodes[nodes.length - 1].kind !== 'green') fail(`holes[${index}].layout.nodes の始点または終点`);
    }
    if (hole.layout?.features !== undefined) validateFeatures(hole.layout.features, message => fail(`holes[${index}].layout.${message}`));
    if (hole.dogleg !== undefined && !doglegs.includes(hole.dogleg)) fail(`holes[${index}].dogleg`);
    if (hole.doglegStrength !== undefined && (!Number.isInteger(hole.doglegStrength) || hole.doglegStrength < 0 || hole.doglegStrength > 3)) fail(`holes[${index}].doglegStrength`);
    if (hole.elevation !== undefined && !elevations.includes(hole.elevation)) fail(`holes[${index}].elevation`);
    if (hole.elevationStrength !== undefined && (!Number.isInteger(hole.elevationStrength) || hole.elevationStrength < 0 || hole.elevationStrength > 3)) fail(`holes[${index}].elevationStrength`);
    if (hole.terrain !== undefined && (!hole.terrain || typeof hole.terrain !== 'object' || Array.isArray(hole.terrain) || !Number.isInteger(hole.terrain.hill ?? 0) || !Number.isInteger(hole.terrain.valley ?? 0) || (hole.terrain.hill ?? 0) < 0 || (hole.terrain.hill ?? 0) > 3 || (hole.terrain.valley ?? 0) < 0 || (hole.terrain.valley ?? 0) > 3)) fail(`holes[${index}].terrain`);
    if (hole.treeDensity !== undefined && !treeDensities.includes(hole.treeDensity)) fail(`holes[${index}].treeDensity`);
    if (hole.greenCharacter !== undefined && !greenCharacters.includes(hole.greenCharacter)) fail(`holes[${index}].greenCharacter`);
    if (hole.hazards !== undefined && (!Array.isArray(hole.hazards) || hole.hazards.some(hazard => !hazardNames.includes(hazard)))) fail(`holes[${index}].hazards`);
  });
}

function generatorNote(hole) {
  return `${hole.lengthYd}yd・Par ${hole.par} の諸元から生成した架空ホールです。`;
}

function routeLength(nodes) {
  return nodes.slice(1).reduce((total, node, index) => total + Math.hypot(node.x - nodes[index].x, node.y - nodes[index].y), 0);
}

function layoutHoleIdPrefix(hole) {
  return `h${String(Number(hole.number) || 0).padStart(2, '0')}`;
}

function initialRouteNodes(hole) {
  const lengthM = hole.lengthYd * .9144;
  const prefix = layoutHoleIdPrefix(hole);
  return [
    { id: `tee-${prefix}`, kind: 'tee', x: 0, y: 0, z: 0, width: 30 },
    { id: `green-${prefix}`, kind: 'green', x: 0, y: lengthM, z: 0, width: 30 },
  ];
}

function normalizeRoutePointIds(hole, nodes) {
  const used = new Set();
  const prefix = layoutHoleIdPrefix(hole);
  nodes.forEach((node, index) => {
    const endpointId = index === 0 ? `tee-${prefix}` : index === nodes.length - 1 ? `green-${prefix}` : null;
    if (typeof node.id !== 'string' || !node.id || used.has(node.id)) node.id = endpointId ?? nextRoutePointId(hole, nodes, used);
    used.add(node.id);
  });
}

function nextRoutePointId(hole, nodes, reserved = new Set()) {
  const prefix = `pt-${layoutHoleIdPrefix(hole)}-`;
  const used = new Set([...reserved, ...nodes.map(node => node.id)]);
  let serial = 1;
  while (used.has(`${prefix}${String(serial).padStart(3, '0')}`)) serial += 1;
  return `${prefix}${String(serial).padStart(3, '0')}`;
}

function routeNodesFor(hole) {
  return hole.layout?.nodes ?? initialRouteNodes(hole);
}

function routePointAt(nodes, progress) {
  const total = routeLength(nodes);
  let remaining = total * Math.max(0, Math.min(1, progress));
  for (let index = 1; index < nodes.length; index += 1) {
    const start = nodes[index - 1], end = nodes[index], length = Math.hypot(end.x - start.x, end.y - start.y);
    if (remaining <= length || index === nodes.length - 1) {
      const ratio = length ? remaining / length : 0;
      return { x: start.x + (end.x - start.x) * ratio, y: start.y + (end.y - start.y) * ratio, z: start.z + (end.z - start.z) * ratio, width: start.width + (end.width - start.width) * ratio };
    }
    remaining -= length;
  }
  return nodes[nodes.length - 1];
}

function routeFrameAt(nodes, progress, lateral = 0) {
  const here = routePointAt(nodes, progress), before = routePointAt(nodes, Math.max(0, progress - .002)), after = routePointAt(nodes, Math.min(1, progress + .002));
  const dx = after.x - before.x, dy = after.y - before.y, length = Math.hypot(dx, dy) || 1;
  return { x: here.x + dy / length * lateral, y: here.y - dx / length * lateral, z: here.z, rotation: Math.atan2(dy, dx) };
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
function routeAnchorFrame(nodes, target) {
  const anchor = resolveAnchor(nodes, target);
  const frame = routeFrameAt(nodes, anchor.progress, anchor.lateral);
  const forward = anchor.forward ?? 0;
  return { ...frame, x: frame.x + Math.cos(frame.rotation) * forward, y: frame.y + Math.sin(frame.rotation) * forward };
}

function routeAnchorForPoint(nodes, point) {
  const total = routeLength(nodes) || 1;
  let covered = 0, best = { distance: Infinity, progress: 0, lateral: 0, forward: 0 };
  for (let index = 1; index < nodes.length; index += 1) {
    const start = nodes[index - 1], end = nodes[index], dx = end.x - start.x, dy = end.y - start.y, length = Math.hypot(dx, dy) || 1;
    const rawRatio = ((point.x - start.x) * dx + (point.y - start.y) * dy) / (length * length);
    const ratio = Math.max(0, Math.min(1, rawRatio));
    const forward = index === 1 && rawRatio < 0 ? rawRatio * length : index === nodes.length - 1 && rawRatio > 1 ? (rawRatio - 1) * length : 0;
    const x = start.x + dx * ratio + dx / length * forward, y = start.y + dy * ratio + dy / length * forward;
    const lateral = (point.x - x) * dy / length - (point.y - y) * dx / length;
    const distance = Math.hypot(point.x - x, point.y - y);
    if (distance < best.distance) best = { distance, progress: (covered + length * ratio) / total, lateral, forward };
    covered += length;
  }
  return { progress: best.progress, lateral: best.lateral, forward: best.forward };
}

// ノード間を「幅を持つカプセル（線分＋両端の丸）」として扱う。
// 直角の折れ目も各区間の和集合になるため、表示とライ判定の基準にできる。
function routeBandRadius(node, includeFirstCut = false) {
  return node.width / 2 + (includeFirstCut ? (node.firstCut ?? 0) : 0);
}

function routeSurfaceAt(nodes, point) {
  let inFirstCut = false;
  for (let index = 1; index < nodes.length; index += 1) {
    const start = nodes[index - 1], end = nodes[index];
    const dx = end.x - start.x, dy = end.y - start.y, lengthSq = dx * dx + dy * dy || 1;
    const ratio = Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSq));
    const closestX = start.x + dx * ratio, closestY = start.y + dy * ratio;
    const distance = Math.hypot(point.x - closestX, point.y - closestY);
    const fairwayRadius = routeBandRadius({ width: start.width + (end.width - start.width) * ratio });
    const firstCut = (start.firstCut ?? 0) + ((end.firstCut ?? 0) - (start.firstCut ?? 0)) * ratio;
    if (distance <= fairwayRadius) return 'フェアウェイ';
    if (distance <= fairwayRadius + firstCut) inFirstCut = true;
  }
  return inFirstCut ? 'ファーストカット' : 'ラフ';
}

// 画面の左右ではなく、ホールを進む向きから見た左右を返す。
// 視点を回しても「左ラフ／右ラフ」の説明が変わらないための基準。
function routeSideForPoint(nodes, point) {
  let best = null;
  for (let index = 1; index < nodes.length; index += 1) {
    const start = nodes[index - 1], end = nodes[index], dx = end.x - start.x, dy = end.y - start.y;
    const length = Math.hypot(dx, dy) || 1;
    const ratio = Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / (length * length)));
    const x = start.x + dx * ratio, y = start.y + dy * ratio;
    const lateral = (point.x - x) * dy / length - (point.y - y) * dx / length;
    const distance = Math.hypot(point.x - x, point.y - y);
    if (!best || distance < best.distance) best = { distance, lateral };
  }
  return best ? (best.lateral >= 0 ? '右' : '左') : null;
}

function buildHoleFromBrief(briefHole, random, style) {
  const routeNodes = routeNodesFor(briefHole).map(node => ({ ...node }));
  routeNodes.markers = briefHole.layout?.markers;
  const lengthM = routeLength(routeNodes);
  const teeNode = routeNodes[0], greenNode = routeNodes[routeNodes.length - 1];
  const layout = briefHole.layout;
  const doglegX = greenNode.x;
  const greenX = greenNode.x + (layout?.green?.offsetX ?? 0);
  const greenY = greenNode.y + (layout?.green?.offsetY ?? 0);
  const hazardInput = briefHole.hazards ?? [];
  const hasWater = hazardInput.some(hazard => hazard.startsWith('water-'));
  // バンカーは諸元で明示されたもの、または編集画面で配置したものだけを使う。
  // ハザード指定のないホールへ仮バンカーを補完しない。
  const hasBunker = hazardInput.some(hazard => hazard.startsWith('bunker-'));
  const waterSide = hazardInput.find(hazard => hazard.startsWith('water-'))?.endsWith('left') ? -1 : 1;
  const bunkerSide = hazardInput.find(hazard => hazard.startsWith('bunker-'))?.endsWith('right') ? 1 : -1;
  const treeDensity = layout ? 'none' : (briefHole.treeDensity ?? 'none');
  const treeCount = { none: 0, low: 2, medium: 5, high: 8 }[treeDensity];
  const trees = Array.from({ length: treeCount }, (_, index) => {
    const progress = .16 + (index + random()) / Math.max(1, treeCount) * .70;
    const side = index % 2 ? 1 : -1;
    const centerX = doglegX * Math.sin(progress * Math.PI / 2);
    return {
      x: centerX + side * (24 + random() * 24), y: greenY * progress,
      trunkRadius: 1 + random() * .25, trunkHeight: 2.2 + random() * .5,
      canopyRadius: 4.7 + random() * 1.4, canopyBase: 2.8 + random() * .6, canopyTop: 11.5 + random() * 3,
    };
  });
  const greenShape = layout?.green ?? { radiusX: 16, radiusY: 11, offsetX: 0, offsetY: 0, angle: 0 };
  const greenRadius = Math.max(greenShape.radiusX, greenShape.radiusY);
  const finalSegment = routeNodes.length > 1 ? { x: greenNode.x - routeNodes[routeNodes.length - 2].x, y: greenNode.y - routeNodes[routeNodes.length - 2].y } : { x: 0, y: 1 };
  const greenRotation = Math.atan2(finalSegment.y, finalSegment.x) + (greenShape.angle ?? 0) * Math.PI / 180;
  const objects = layout?.objects;
  const anchoredHazard = (object, fallback) => object ? (() => { const point = routeAnchorFrame(routeNodes, object.anchor); return { x: point.x, y: point.y, rx: object.rx, ry: object.ry, shape: object.shape, rotation: point.rotation + (object.angle ?? 0) * Math.PI / 180 }; })() : fallback;
  const waterObjects = objects?.waters ?? (objects?.water ? [objects.water] : []);
  const bunkerObjects = objects?.bunkers ?? (objects?.bunker ? [objects.bunker] : []);
  const placedTrees = (objects?.trees ?? []).map(tree => {
    const point = routeAnchorFrame(routeNodes, tree.anchor);
    return { x: point.x, y: point.y, trunkRadius: 1.1, trunkHeight: tree.height * .22, canopyRadius: tree.canopyRadius, canopyBase: tree.canopyBase ?? tree.height * .28, canopyTop: tree.height };
  });
  const groveTrees = (objects?.groves ?? []).flatMap(grove => Array.from({ length: 9 }, (_, index) => {
    const angle = index * 2.4, radius = 4 + (index % 3) * 4;
    const forward = Math.sin(angle) * radius, lateral = Math.cos(angle) * radius;
    const base = resolveAnchor(routeNodes, grove.anchor);
    const point = routeAnchorFrame(routeNodes, { ...base, progress: base.progress + forward / Math.max(1, lengthM), lateral: base.lateral + lateral });
    return { x: point.x, y: point.y, trunkRadius: 1, trunkHeight: 2.5, canopyRadius: 4.6 + (index % 2), canopyBase: 3, canopyTop: grove.height };
  }));
  return {
    par: briefHole.par, lengthYd: briefHole.lengthYd, measuredLengthYd: lengthM / .9144, generated: true, doglegX,
    tee: { x: teeNode.x, y: teeNode.y }, green: { x: greenX, y: greenY, r: greenRadius, radiusX: greenShape.radiusX, radiusY: greenShape.radiusY, rotation: greenRotation }, routeNodes,
    // lengthYd と初期の「残り」表示を一致させるため、生成時のピンはグリーン中心に置く。
    pin: { x: greenX, y: greenY },
    // 諸元JSONを読み込んだ直後は完全フラット。高低差はレイアウト編集のノードZでだけ与える。
    terrain: { slopeX: 0, slopeY: 0, speed: 2, undulation: 0, grainX: 0, grainY: 0 },
    fairway: {
      slopeX: 0, slopeY: 0, routeNodes, features: [],
    },
    hazards: {
      waters: waterObjects.length
        ? waterObjects.map(object => anchoredHazard(object))
        : (hasWater ? [{ x: doglegX * .52 + waterSide * 28, y: greenY * .5, rx: 14, ry: 16, rotation: 0 }] : []),
      bunkers: bunkerObjects.length
        ? bunkerObjects.map(object => anchoredHazard(object))
        : (hasBunker ? [{ x: greenX + bunkerSide * (greenRadius + 10), y: greenY - 16, rx: 11, ry: 6, rotation: 0 }] : []),
    },
    trees: layout ? [...placedTrees, ...groveTrees] : trees, note: generatorNote(briefHole),
  };
}

function buildCourseFromBrief(brief) {
  validateCourseBrief(brief);
  const random = seededRandom(brief.generator.seed);
  const holes = brief.holes.map(hole => buildHoleFromBrief(hole, random, brief.generator.style));
  return { title: brief.title.trim().slice(0, 40), holes, trees: holes.map(hole => hole.trees) };
}

function layoutStrengthText(value) {
  return ['なし', '弱い', '標準', '強い'][value] ?? '標準';
}

function currentLayoutHole() {
  return layoutDraft?.holes[Number(ui.layoutHole.value)];
}

function editableRoute(hole) {
  if (!hole.layout) hole.layout = { nodes: initialRouteNodes(hole) };
  normalizeRoutePointIds(hole, hole.layout.nodes);
  hole.layout.green ??= { radiusX: 16, radiusY: 11, offsetX: 0, offsetY: 0, angle: 0 };
  hole.layout.green.offsetX ??= 0; hole.layout.green.offsetY ??= 0; hole.layout.green.angle ??= 0;
  hole.layout.objects ??= { waters: [], bunkers: [], trees: [], groves: [] };
  const objects = hole.layout.objects;
  objects.waters ??= objects.water ? [objects.water] : [];
  objects.bunkers ??= objects.bunker ? [objects.bunker] : [];
  objects.trees ??= []; objects.groves ??= [];
  delete objects.water;
  delete objects.bunker;
  hole.layout.markers ??= [];
  hole.layout.nodes.markers = hole.layout.markers;
  return hole.layout.nodes;
}

function resetLayoutViewport() {
  layoutPreviewProjection = null;
  layoutProfileMaximumDistance = null;
  layoutProfileHeightRange = null;
}

function layoutCanvasProjection(nodes) {
  if (layoutPreviewProjection) return layoutPreviewProjection;
  const padding = 54, width = ui.layoutPreview.width, height = ui.layoutPreview.height;
  const tee = nodes[0];
  // ティーを常に下辺中央の基準点にする。全体の外接範囲を基準にすると、
  // ノードを横へ動かすたびにティーまで逆方向へ動いて見えてしまう。
  const lateralExtent = Math.max(36, ...nodes.map(node => Math.abs(node.x - tee.x) + node.width / 2 + 28));
  const aheadExtent = Math.max(80, ...nodes.map(node => node.y - tee.y + 72));
  const behindExtent = Math.max(28, ...nodes.map(node => tee.y - node.y + 28));
  const scale = Math.min((width - padding * 2) / (lateralExtent * 2), (height - padding * 2) / (aheadExtent + behindExtent));
  layoutPreviewProjection = {
    project: point => ({ x: width / 2 + (point.x - tee.x) * scale, y: height - padding - (point.y - tee.y) * scale }),
    unproject: point => ({ x: tee.x + (point.x - width / 2) / scale, y: tee.y + (height - padding - point.y) / scale }),
    scale,
  };
  return layoutPreviewProjection;
}

function drawLayoutPreview() {
  const preview = ui.layoutPreview;
  const previewContext = preview.getContext('2d');
  const index = Number(ui.layoutHole.value);
  if (!layoutDraft || !Number.isInteger(index) || !layoutDraft.holes[index]) return;
  const generated = buildCourseFromBrief(layoutDraft).holes[index];
  const width = preview.width, height = preview.height;
  previewContext.clearRect(0, 0, width, height);
  const sky = previewContext.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, '#1a6646'); sky.addColorStop(1, '#09382d');
  previewContext.fillStyle = sky; previewContext.fillRect(0, 0, width, height);
  const briefHole = layoutDraft.holes[index];
  const nodes = editableRoute(briefHole);
  const { project, scale } = layoutCanvasProjection(nodes);
  const tee = project(generated.tee), green = project(generated.green);
  // 編集中の池はソースオブジェクトから直接描く。選択枠の有無に関係なく、
  // 作成直後から水面として見えるようにする。
  const placedWaters = briefHole.layout.objects.waters;
  const previewWaters = placedWaters.length ? placedWaters.map(water => {
    const frame = routeAnchorFrame(nodes, water.anchor);
    return { x: frame.x, y: frame.y, rx: water.rx, ry: water.ry, shape: water.shape, rotation: frame.rotation + (water.angle ?? 0) * Math.PI / 180 };
  }) : generated.hazards.waters;
  const drawRibbon = (extra, color) => {
    const left = [], right = [];
    nodes.forEach((node, nodeIndex) => {
      const previous = nodes[Math.max(0, nodeIndex - 1)], next = nodes[Math.min(nodes.length - 1, nodeIndex + 1)];
      const dx = next.x - previous.x, dy = next.y - previous.y, length = Math.hypot(dx, dy) || 1, half = node.width / 2 + extra(node);
      left.push(project({ x: node.x + dy / length * half, y: node.y - dx / length * half }));
      right.push(project({ x: node.x - dy / length * half, y: node.y + dx / length * half }));
    });
    previewContext.beginPath(); [...left, ...right.reverse()].forEach((point, pointIndex) => pointIndex ? previewContext.lineTo(point.x, point.y) : previewContext.moveTo(point.x, point.y)); previewContext.closePath(); previewContext.fillStyle = color; previewContext.fill();
  };
  drawFeatureBands(previewContext, project, nodes, resolveFeatures(nodes, briefHole.layout.features));
  drawRibbon(node => node.firstCut ?? 0, '#4d9d58');
  drawRibbon(() => 0, '#70bf68');
  generated.fairway.features.forEach(feature => {
    const p = project(feature);
    const radius = Math.max(18, feature.radius * scale);
    const gradient = previewContext.createRadialGradient(p.x - radius * .2, p.y - radius * .2, 2, p.x, p.y, radius);
    if (feature.height >= 0) { gradient.addColorStop(0, '#e6f6a980'); gradient.addColorStop(1, '#92c56d00'); }
    else { gradient.addColorStop(0, '#174d47aa'); gradient.addColorStop(1, '#174d4700'); }
    previewContext.fillStyle = gradient; previewContext.beginPath(); previewContext.arc(p.x, p.y, radius, 0, Math.PI * 2); previewContext.fill();
    previewContext.fillStyle = feature.height >= 0 ? '#dff4a8' : '#8bd2ca'; previewContext.font = '700 19px system-ui'; previewContext.textAlign = 'center'; previewContext.fillText(feature.height >= 0 ? '山' : '谷', p.x, p.y + 7);
  });
  previewWaters.forEach(water => {
    const p = project(water), rx = water.rx * scale, ry = water.ry * scale, rotation = -water.rotation;
    previewContext.save(); previewContext.globalAlpha = 1; previewContext.globalCompositeOperation = 'source-over';
    previewContext.beginPath(); traceHazard(previewContext, p, rx, ry, rotation, water.shape);
    previewContext.fillStyle = '#238fbd'; previewContext.fill(); previewContext.strokeStyle = '#b6efff'; previewContext.lineWidth = 3; previewContext.stroke();
    previewContext.fillStyle = '#e5faff'; previewContext.font = '800 12px system-ui'; previewContext.textAlign = 'center'; previewContext.fillText('池', p.x, p.y + 4); previewContext.restore();
  });
  generated.hazards.bunkers.forEach(bunker => {
    const p = project(bunker); previewContext.fillStyle = '#e6ca7c'; previewContext.beginPath(); traceHazard(previewContext, p, bunker.rx * scale, bunker.ry * scale, -bunker.rotation, bunker.shape); previewContext.fill();
  });
  generated.trees.forEach(tree => { const p = project(tree); previewContext.fillStyle = '#17472e'; previewContext.beginPath(); previewContext.arc(p.x, p.y, 7, 0, Math.PI * 2); previewContext.fill(); });
  // グリーンはフェアウェイ端と独立しているため、常に明確な緑の楕円として描く。
  // （以前は ellipse の開始・終了角が同じになり、塗りが見えなくなっていた。）
  previewContext.fillStyle = '#91d761'; previewContext.beginPath(); previewContext.ellipse(green.x, green.y, generated.green.radiusX * scale, generated.green.radiusY * scale, -generated.green.rotation, 0, Math.PI * 2); previewContext.fill();
  previewContext.strokeStyle = '#efffcd'; previewContext.lineWidth = 3; previewContext.stroke();
  const greenOffset = Math.hypot(briefHole.layout.green.offsetX, briefHole.layout.green.offsetY);
  previewContext.fillStyle = '#effbea'; previewContext.font = '700 13px system-ui'; previewContext.textAlign = 'center'; previewContext.fillText('GREEN', green.x, green.y - generated.green.radiusY * scale - 8);
  previewContext.fillStyle = '#ecf8e2'; previewContext.fillRect(tee.x - 10, tee.y - 4, 20, 8);
  // 編集図では旗竿を描かず、グリーン中央のカップだけを示す。
  previewContext.fillStyle = '#fff9d7'; previewContext.beginPath(); previewContext.arc(green.x, green.y, 4, 0, Math.PI * 2); previewContext.fill(); previewContext.strokeStyle = '#356a31'; previewContext.lineWidth = 2; previewContext.stroke();
  nodes.forEach((node, nodeIndex) => {
    const p = project(node), selected = nodeIndex === selectedLayoutNodeIndex;
    previewContext.fillStyle = node.kind === 'tee' ? '#f5e69a' : node.kind === 'green' ? '#f3fff0' : '#c6f477';
    previewContext.strokeStyle = selected ? '#ffdf72' : '#063b2d'; previewContext.lineWidth = selected ? 5 : 3;
    previewContext.beginPath(); previewContext.arc(p.x, p.y, selected ? 12 : 9, 0, Math.PI * 2); previewContext.fill(); previewContext.stroke();
    const isGreenEnd = nodeIndex === nodes.length - 1;
    const pointRole = nodeIndex === 0 ? 'TEE' : isGreenEnd ? (greenOffset > .05 ? 'END' : 'GREEN') : `P${nodeIndex}`;
    previewContext.fillStyle = '#effbea'; previewContext.font = selected ? '800 13px system-ui' : '700 12px system-ui'; previewContext.textAlign = 'center';
    previewContext.fillText(`${pointRole} · ${node.id}`, p.x, p.y - 17);
  });
  drawFeatureLines(previewContext, project, nodes, briefHole.layout, generated.green);
  nodes.markers.forEach(marker => {
    const p = project(routePointAt(nodes, markerProgress(nodes, marker))), size = marker.id === selectedLayoutMarker ? 10 : 7;
    previewContext.fillStyle = '#7fe4ff'; previewContext.strokeStyle = marker.id === selectedLayoutMarker ? '#ffdf72' : '#063b2d'; previewContext.lineWidth = 3;
    tracePath(previewContext, [{ x: p.x, y: p.y - size }, { x: p.x + size, y: p.y }, { x: p.x, y: p.y + size }, { x: p.x - size, y: p.y }]);
    previewContext.closePath(); previewContext.fill(); previewContext.stroke();
    previewContext.fillStyle = '#d5f6ff'; previewContext.font = '800 12px system-ui'; previewContext.textAlign = 'left'; previewContext.fillText(marker.id, p.x + 14, p.y + 4);
  });
  drawLayoutProfile(generated);
}

function markerProgress(nodes, marker) { return Math.max(0, Math.min(1, pointAlong(nodes, marker.id) / (routeLength(nodes) || 1))); }
// パス上の距離 along の位置を、手前の経路ポイントからの距離にして目印に記録する。
function placeMarker(nodes, marker, along) {
  let base = nodes[0], covered = 0;
  for (let index = 1; index < nodes.length - 1; index += 1) {
    const next = pointAlong(nodes, nodes[index].id);
    if (next > along) break;
    base = nodes[index]; covered = next;
  }
  marker.pointId = base.id; marker.distance = Math.round((along - covered) * 10) / 10;
}
// 画面上の point に一番近いパス上の位置を、ティーからの距離で返す。
function pathDistanceAt(nodes, point, project) {
  let best = { distance: Infinity, along: 0 }, covered = 0;
  for (let index = 1; index < nodes.length; index += 1) {
    const from = nodes[index - 1], to = nodes[index], start = project(from), end = project(to), dx = end.x - start.x, dy = end.y - start.y;
    const ratio = Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / (dx * dx + dy * dy || 1)));
    const distance = Math.hypot(point.x - (start.x + dx * ratio), point.y - (start.y + dy * ratio)), length = Math.hypot(to.x - from.x, to.y - from.y);
    if (distance < best.distance) best = { distance, along: covered + length * ratio };
    covered += length;
  }
  return best.along;
}
function markerDescription(nodes, marker) {
  const index = nodes.findIndex(node => node.id === marker.pointId);
  const base = index === 0 ? 'ティー' : index === nodes.length - 1 ? 'グリーン' : `P${index}`;
  return `${marker.id}（${base}から${yards(marker.distance)}yd）`;
}

// ルート上の区間（yd）を points 個の点にし、中心から offset m 横へずらした線にする。
function featureLine(nodes, item, side, offset, project) {
  const total = routeLength(nodes) || 1;
  const from = Math.min(total, (item.fromYd ?? 0) * .9144), to = Math.max(from, Math.min(total, (item.toYd ?? Infinity) * .9144));
  return Array.from({ length: 41 }, (_, index) => project(routeFrameAt(nodes, (from + (to - from) * index / 40) / total, offset * side)));
}
function featureSides(item) { return item.side === 'both' ? [-1, 1] : [item.side === 'left' ? -1 : 1]; }
function tracePath(context, points) {
  context.beginPath(); points.forEach((point, index) => index ? context.lineTo(point.x, point.y) : context.moveTo(point.x, point.y));
}
function drawFeatureBands(context, project, nodes, features) {
  const edge = nodes.reduce((sum, node) => sum + node.width / 2 + (node.firstCut ?? 0), 0) / nodes.length;
  (features?.rough ?? []).forEach(item => (item.side === 'back' ? [] : featureSides(item)).forEach(side => {
    tracePath(context, [...featureLine(nodes, item, side, edge, project), ...featureLine(nodes, item, side, edge + item.width, project).reverse()]);
    context.closePath(); context.fillStyle = '#2f7440'; context.fill();
  }));
}
function drawFeatureLines(context, project, nodes, layout, green) {
  const features = resolveFeatures(nodes, layout.features);
  (features.ob ?? []).forEach(item => (['back', 'all'].includes(item.side) ? [] : featureSides(item)).forEach(side => {
    tracePath(context, featureLine(nodes, item, side, item.distance, project));
    context.strokeStyle = '#ff8a80'; context.lineWidth = 2; context.setLineDash([6, 4]); context.stroke(); context.setLineDash([]);
  }));
  (features.treeRows ?? []).forEach(item => featureSides(item).forEach(side => {
    const total = routeLength(nodes) || 1, from = (item.fromYd ?? 0) * .9144, to = Math.min(total, (item.toYd ?? Infinity) * .9144);
    for (let along = from + item.spacing / 2; along < to; along += item.spacing) {
      const p = project(routeFrameAt(nodes, along / total, item.distance * side));
      context.fillStyle = '#123a25'; context.beginPath(); context.arc(p.x, p.y, 3, 0, Math.PI * 2); context.fill();
    }
  }));
  if (features.approach) {
    const previous = nodes[nodes.length - 2], dx = green.x - previous.x, dy = green.y - previous.y, length = Math.hypot(dx, dy) || 1;
    const fringe = Math.max(green.radiusX, green.radiusY) * 1.32, half = features.approach.width / 2;
    const at = (before, lateral) => project({ x: green.x - dx / length * before + dy / length * lateral, y: green.y - dy / length * before - dx / length * lateral });
    tracePath(context, [at(fringe, -half), at(fringe + features.approach.length, -half), at(fringe + features.approach.length, half), at(fringe, half)]);
    context.closePath(); context.fillStyle = '#b8ee8a99'; context.fill();
  }
}

function generatedFairwayHeight(hole, point) {
  // レイアウト編集でノードを上下へ動かした z を断面図にも反映する。
  // routePointAt() のサンプルとノード自身のどちらにも z が入るため、
  // グリーンを上げ下げすると右端の点と高低差の表示が即座に変わる。
  let height = (point.z ?? 0) + hole.fairway.slopeX * point.x + hole.fairway.slopeY * point.y;
  for (const feature of hole.fairway.features) {
    const dx = point.x - feature.x, dy = point.y - feature.y;
    height += feature.height * Math.exp(-(dx * dx + dy * dy) / (2 * feature.radius * feature.radius));
  }
  return height;
}

function layoutProfileDistanceAxis(nodes, farthestDistance = 0) {
  const total = routeLength(nodes);
  if (layoutProfileMaximumDistance === null) {
    const maximumYd = Math.max(50, Math.ceil(Math.max(total, farthestDistance) / .9144 / 50) * 50);
    layoutProfileMaximumDistance = maximumYd * .9144;
  }
  const maximumDistance = layoutProfileMaximumDistance;
  const maximumYd = maximumDistance / .9144;
  const graphWidth = ui.layoutProfile.width - 80;
  return {
    total, maximumYd, maximumDistance,
    xForDistance: distance => 46 + Math.max(0, Math.min(maximumDistance, distance)) / maximumDistance * graphWidth,
  };
}

function drawLayoutProfile(hole) {
  const profile = ui.layoutProfile;
  const profileContext = profile.getContext('2d');
  const width = profile.width, height = profile.height;
  const padding = { left: 46, right: 34, top: 25, bottom: 49 };
  const route = hole.routeNodes ?? [];
  const hazardMarkers = [
    ...hole.hazards.waters.map(water => ({ kind: '池', color: '#69c8e9', hazard: water })),
    ...hole.hazards.bunkers.map(bunker => ({ kind: 'B', color: '#f0d384', hazard: bunker })),
  ].map(marker => {
    const anchor = routeAnchorForPoint(route, marker.hazard);
    return { ...marker, distance: routeLength(route) * anchor.progress + anchor.forward };
  });
  const farthestHazard = Math.max(0, ...hazardMarkers.map(marker => marker.distance));
  const { total, maximumYd, xForDistance } = layoutProfileDistanceAxis(route, farthestHazard);
  const samples = Array.from({ length: 81 }, (_, index) => {
    const progress = index / 80;
    const point = routePointAt(hole.routeNodes ?? [{ x: 0, y: 0, z: 0, width: 30 }, { x: hole.green.x, y: hole.green.y, z: 0, width: 30 }], progress);
    return { progress, height: generatedFairwayHeight(hole, point) };
  });
  const low = Math.min(...samples.map(sample => sample.height));
  const high = Math.max(...samples.map(sample => sample.height));
  const spread = Math.max(2, high - low);
  // 高さをドラッグするたびに縦縮尺を変えると、動かしていないポイントまで
  // 上下にずれて見える。編集開始時の範囲を保持し、選択ポイントだけが動く。
  if (!layoutProfileHeightRange) {
    const margin = Math.max(20, spread * .18);
    layoutProfileHeightRange = {
      min: low - margin,
      max: high + margin,
    };
  }
  const { min: minHeight, max: maxHeight } = layoutProfileHeightRange;
  const graphHeight = height - padding.top - padding.bottom;
  const xFor = progress => xForDistance(total * progress);
  const yFor = value => padding.top + (maxHeight - value) / (maxHeight - minHeight) * graphHeight;
  profileContext.clearRect(0, 0, width, height);
  profileContext.fillStyle = '#0b402f'; profileContext.fillRect(0, 0, width, height);
  profileContext.strokeStyle = '#c9edaf2d'; profileContext.lineWidth = 1;
  for (let line = 0; line <= 4; line += 1) {
    const y = padding.top + graphHeight * line / 4;
    profileContext.beginPath(); profileContext.moveTo(padding.left, y); profileContext.lineTo(width - padding.right, y); profileContext.stroke();
  }
  profileContext.beginPath(); samples.forEach((sample, index) => {
    const x = xFor(sample.progress), y = yFor(sample.height);
    index ? profileContext.lineTo(x, y) : profileContext.moveTo(x, y);
  });
  profileContext.lineTo(xFor(1), height - padding.bottom); profileContext.lineTo(xFor(0), height - padding.bottom); profileContext.closePath();
  const fill = profileContext.createLinearGradient(0, padding.top, 0, height - padding.bottom); fill.addColorStop(0, '#c3f36f99'); fill.addColorStop(1, '#306f4ccc'); profileContext.fillStyle = fill; profileContext.fill();
  profileContext.beginPath(); samples.forEach((sample, index) => {
    const x = xFor(sample.progress), y = yFor(sample.height);
    index ? profileContext.lineTo(x, y) : profileContext.moveTo(x, y);
  });
  profileContext.strokeStyle = '#e9ffd7'; profileContext.lineWidth = 4; profileContext.stroke();
  const start = samples[0].height, finish = samples[samples.length - 1].height, difference = finish - start;
  const tickCount = maximumYd / 50;
  profileContext.strokeStyle = '#c9edaf55'; profileContext.lineWidth = 1; profileContext.fillStyle = '#b8d8c1'; profileContext.font = '600 12px system-ui'; profileContext.textAlign = 'center';
  for (let tick = 0; tick <= tickCount; tick += 1) {
    const distanceYd = tick * 50, x = xForDistance(distanceYd * .9144);
    profileContext.beginPath(); profileContext.moveTo(x, height - padding.bottom); profileContext.lineTo(x, height - padding.bottom + 7); profileContext.stroke();
    profileContext.fillText(`${distanceYd} yd`, x, height - 9);
  }
  hazardMarkers.forEach((marker, index) => {
    const x = xForDistance(marker.distance), y = height - padding.bottom - 5 - index % 2 * 15;
    profileContext.fillStyle = marker.color; profileContext.beginPath(); profileContext.moveTo(x, y - 7); profileContext.lineTo(x - 5, y + 2); profileContext.lineTo(x + 5, y + 2); profileContext.closePath(); profileContext.fill();
    profileContext.font = '700 10px system-ui'; profileContext.textAlign = 'center'; profileContext.fillText(`${marker.kind} ${yards(marker.distance)}yd`, x, y - 10);
  });
  profileContext.fillStyle = '#eaffd7'; profileContext.font = '700 16px system-ui'; profileContext.textAlign = 'center';
  profileContext.fillText('TEE', xFor(0), height - padding.bottom + 20); profileContext.fillText('GREEN', xFor(1), height - padding.bottom + 20);
  profileContext.fillStyle = '#b8d8c1'; profileContext.textAlign = 'right'; profileContext.font = '600 13px system-ui';
  profileContext.fillText(`${maxHeight.toFixed(1)} m`, padding.left - 8, yFor(maxHeight) + 5); profileContext.fillText(`${minHeight.toFixed(1)} m`, padding.left - 8, yFor(minHeight) + 5);
  let covered = 0;
  route.forEach((node, index) => {
    if (index) covered += Math.hypot(node.x - route[index - 1].x, node.y - route[index - 1].y);
    const x = xFor(covered / total), y = yFor(generatedFairwayHeight(hole, node));
    profileContext.fillStyle = index === selectedLayoutNodeIndex ? '#ffdf72' : '#eaffd7'; profileContext.strokeStyle = '#063b2d'; profileContext.lineWidth = 2;
    profileContext.beginPath(); profileContext.arc(x, y, index === selectedLayoutNodeIndex ? 8 : 6, 0, Math.PI * 2); profileContext.fill(); profileContext.stroke();
  });
  (route.markers ?? []).forEach(marker => {
    const x = xFor(markerProgress(route, marker));
    profileContext.strokeStyle = marker.id === selectedLayoutMarker ? '#ffdf72' : '#7fe4ff'; profileContext.lineWidth = 1.5; profileContext.setLineDash([4, 3]);
    profileContext.beginPath(); profileContext.moveTo(x, padding.top); profileContext.lineTo(x, height - padding.bottom); profileContext.stroke(); profileContext.setLineDash([]);
    profileContext.fillStyle = '#d5f6ff'; profileContext.font = '700 11px system-ui'; profileContext.textAlign = 'center'; profileContext.fillText(marker.id, x, padding.top - 6);
  });
  ui.layoutProfileSummary.textContent = `高低差 ${difference >= 0 ? '+' : ''}${difference.toFixed(1)} m　最高差 ${(high - low).toFixed(1)} m`;
}

function renderLayoutEditor() {
  const hole = currentLayoutHole();
  if (!hole) return;
  const nodes = editableRoute(hole);
  selectedLayoutNodeIndex = Math.max(0, Math.min(nodes.length - 1, selectedLayoutNodeIndex));
  selectedLayoutSegmentIndex = Math.max(0, Math.min(nodes.length - 2, selectedLayoutSegmentIndex));
  const selectedNode = nodes[selectedLayoutNodeIndex];
  const selectedRole = selectedLayoutNodeIndex === 0 ? 'ティー（固定）' : selectedLayoutNodeIndex === nodes.length - 1 ? 'グリーン' : `中間ポイント ${selectedLayoutNodeIndex}`;
  ui.layoutNodeInfo.textContent = `${nodes.length} ポイント ／ 選択: ${selectedRole} ・ ${selectedNode.id}`;
  ui.deleteLayoutNode.disabled = selectedLayoutNodeIndex === 0 || selectedLayoutNodeIndex === nodes.length - 1;
  ui.layoutPreviewSummary.textContent = `HOLE ${String(Number(ui.layoutHole.value) + 1).padStart(2, '0')} ・ Par ${hole.par}　${nodes.length} ポイントを個別に編集できます`;
  const marker = nodes.markers.find(item => item.id === selectedLayoutMarker);
  if (marker) ui.layoutNodeInfo.textContent = `選択: 目印 ${markerDescription(nodes, marker)}`;
  ui.deleteLayoutMarker.disabled = !marker;
  if (marker) ui.deleteLayoutNode.disabled = true;
  drawLayoutPreview();
}

function openLayoutEditor(holeIndex = 0) {
  if (!state.activeCourseSource) return;
  layoutDraft = cloneCourseData(state.activeCourseSource);
  resetLayoutViewport();
  ui.layoutHole.replaceChildren();
  layoutDraft.holes.forEach((hole, index) => {
    const option = document.createElement('option');
    option.value = String(index); option.textContent = `HOLE ${String(index + 1).padStart(2, '0')} ・ Par ${hole.par} ・ ${hole.lengthYd} yd`;
    ui.layoutHole.append(option);
  });
  layoutDraft.holes.forEach(editableRoute);
  ui.layoutHole.value = String(Math.min(holeIndex, layoutDraft.holes.length - 1));
  selectedLayoutNodeIndex = 1; selectedLayoutSegmentIndex = 0;
  renderLayoutEditor();
  ui.layoutEditorDialog.showModal();
}

function downloadCourseBrief(brief) {
  const blob = new Blob([JSON.stringify(brief, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob); const link = document.createElement('a');
  link.href = url; link.download = `${brief.title.replaceAll(/[^a-zA-Z0-9ぁ-んァ-ヶ一-龠_-]/g, '_') || 'course'}.fairway-brief.json`;
  document.body.append(link); link.click(); link.remove(); URL.revokeObjectURL(url);
}

const BUNDLED_COURSE_ID = 'bundled';
let coursePersistTimer;

function cloneCourseData(value) { return JSON.parse(JSON.stringify(value)); }

function courseIdForBrief(brief) {
  let hash = 2166136261;
  for (const character of JSON.stringify(brief)) { hash ^= character.charCodeAt(0); hash = Math.imul(hash, 16777619); }
  return `brief-${(hash >>> 0).toString(36)}`;
}

function yards(meters) { return Math.max(0, Math.round(meters * 1.094)); }

function traceHazard(context, p, rx, ry, rotation, shape) {
  if (shape !== 'rect') return context.ellipse(p.x, p.y, rx, ry, rotation, 0, Math.PI * 2);
  const cos = Math.cos(rotation), sin = Math.sin(rotation);
  [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([u, v], index) => context[index ? 'lineTo' : 'moveTo'](p.x + u * rx * cos - v * ry * sin, p.y + u * rx * sin + v * ry * cos));
  context.closePath();
}

function isNumberIn(value, min, max) { return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max; }

function renderCourse() {
  const brief = state.activeCourseSource;
  ui.deleteSavedCourse.disabled = ui.saveCourseJson.disabled = ui.playCourse.disabled = !brief;
  ui.holeTable.hidden = !brief;
  ui.courseHint.textContent = brief
    ? `${brief.holes.length} ホール。編集するホールを選んでください。`
    : 'コースがありません。「諸元JSONを読み込む」で登録してください。';
  ui.holeList.replaceChildren(...(brief?.holes ?? []).map((hole, index) => {
    const row = document.createElement('tr');
    const number = `HOLE ${String(index + 1).padStart(2, '0')}`;
    [number, hole.par, `${hole.lengthYd} yd`].forEach(text => { row.insertCell().textContent = text; });
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'minor-button'; button.textContent = 'レイアウトを編集';
    button.setAttribute('aria-label', `${number} のレイアウトを編集`);
    button.addEventListener('click', () => openLayoutEditor(index));
    row.insertCell().append(button);
    return row;
  }));
}

async function refreshCourseLibrary() {
  const records = (await databaseReadAll('courses')).sort(newestFirst);
  ui.savedCourses.replaceChildren(...records.map(record => new Option(`${record.title}（${updatedLabel(record)}）`, record.id)));
  ui.savedCourses.disabled = !records.length;
  ui.savedCourses.value = state.activeCourseId;
  return records;
}

async function selectCourse(courseId) {
  const record = courseId ? await databaseRead('courses', courseId) : null;
  if (record) validateCourseBrief(record.sourceBrief);
  state.activeCourseId = record?.id ?? BUNDLED_COURSE_ID;
  state.activeCourseSource = record ? cloneCourseData(record.sourceBrief) : null;
  state.courseTitle = record?.title ?? '';
  await databaseWrite('settings', { key: 'activeCourseId', value: state.activeCourseId });
  await refreshCourseLibrary();
  renderCourse();
}

async function saveActiveCourseSnapshot() {
  if (!state.activeCourseSource) return;
  const previous = await databaseRead('courses', state.activeCourseId);
  const generated = buildCourseFromBrief(state.activeCourseSource);
  state.courseTitle = generated.title;
  await databaseWrite('courses', {
    ...previous,
    id: state.activeCourseId,
    title: state.courseTitle,
    sourceBrief: cloneCourseData(state.activeCourseSource),
    layout: { holes: cloneCourseData(generated.holes) },
    generatorVersion: COURSE_BRIEF_VERSION,
    createdAt: previous?.createdAt ?? new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
  await refreshCourseLibrary();
  renderCourse();
}

async function importCourseBrief(brief) {
  if (brief?.format !== COURSE_BRIEF_FORMAT) throw new Error('コース諸元 JSON ではありません。');
  validateCourseBrief(brief);
  state.activeCourseId = courseIdForBrief(brief);
  state.activeCourseSource = cloneCourseData(brief);
  await saveActiveCourseSnapshot();
  await databaseWrite('settings', { key: 'activeCourseId', value: state.activeCourseId });
  if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
  setMessage(`「${state.courseTitle}」をこの端末に登録しました。データは送信されません。`);
}

ui.layoutHole.addEventListener('change', () => { selectedLayoutMarker = null; selectedLayoutNodeIndex = 1; selectedLayoutSegmentIndex = 0; resetLayoutViewport(); renderLayoutEditor(); });
function canvasPointerPosition(event, canvasElement) {
  const rect = canvasElement.getBoundingClientRect();
  return { x: (event.clientX - rect.left) * canvasElement.width / rect.width, y: (event.clientY - rect.top) * canvasElement.height / rect.height };
}
function nearestLayoutSegment(point, nodes, project) {
  let best = { index: 0, distance: Infinity };
  for (let index = 1; index < nodes.length; index += 1) {
    const start = project(nodes[index - 1]), end = project(nodes[index]), dx = end.x - start.x, dy = end.y - start.y;
    const ratio = Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / (dx * dx + dy * dy || 1)));
    const distance = Math.hypot(point.x - (start.x + dx * ratio), point.y - (start.y + dy * ratio));
    if (distance < best.distance) best = { index: index - 1, distance };
  }
  return best;
}
ui.layoutPreview.addEventListener('pointerdown', event => {
  const hole = currentLayoutHole(); if (!hole) return;
  const nodes = editableRoute(hole), point = canvasPointerPosition(event, ui.layoutPreview), { project } = layoutCanvasProjection(nodes);
  // ポイントを最優先でヒットさせる。グリーンやハザードと重なっていても、
  // ポイントをクリックした場合は必ずその一点だけが選択・移動対象になる。
  const pointHit = nodes.map((node, index) => ({ index, distance: Math.hypot(project(node).x - point.x, project(node).y - point.y) })).sort((a, b) => a.distance - b.distance)[0];
  if (pointHit?.distance <= 18) {
    selectedLayoutMarker = null;
    selectedLayoutNodeIndex = pointHit.index;
    selectedLayoutSegmentIndex = Math.max(0, Math.min(nodes.length - 2, pointHit.index === nodes.length - 1 ? pointHit.index - 1 : pointHit.index));
    if (pointHit.index !== 0) { layoutDrag = { kind: 'xy', index: pointHit.index }; ui.layoutPreview.setPointerCapture(event.pointerId); }
    renderLayoutEditor(); return;
  }
  const markerHit = nodes.markers.find(marker => { const p = project(routePointAt(nodes, markerProgress(nodes, marker))); return Math.hypot(p.x - point.x, p.y - point.y) <= 16; });
  selectedLayoutMarker = markerHit?.id ?? null;
  if (markerHit) { layoutDrag = { kind: 'marker' }; ui.layoutPreview.setPointerCapture(event.pointerId); renderLayoutEditor(); return; }
  const segment = nearestLayoutSegment(point, nodes, project); selectedLayoutSegmentIndex = segment.index;
  renderLayoutEditor();
});
ui.layoutPreview.addEventListener('pointermove', event => {
  if (layoutDrag?.kind === 'marker') {
    const nodes = editableRoute(currentLayoutHole()), marker = nodes.markers.find(item => item.id === selectedLayoutMarker);
    if (!marker) return;
    placeMarker(nodes, marker, pathDistanceAt(nodes, canvasPointerPosition(event, ui.layoutPreview), layoutCanvasProjection(nodes).project));
    renderLayoutEditor(); return;
  }
  if (layoutDrag?.kind !== 'xy') return;
  const hole = currentLayoutHole(), nodes = editableRoute(hole), point = canvasPointerPosition(event, ui.layoutPreview), { unproject } = layoutCanvasProjection(nodes);
  const position = unproject(point), node = nodes[layoutDrag.index]; node.x = Math.round(position.x * 10) / 10; node.y = Math.round(position.y * 10) / 10;
  renderLayoutEditor();
});
function endLayoutDrag() { layoutDrag = null; }
ui.layoutPreview.addEventListener('pointerup', endLayoutDrag); ui.layoutPreview.addEventListener('pointercancel', endLayoutDrag);
function moveLayoutNodeAlongRoute(nodes, index, distance) {
  const previous = nodes[index - 1], selected = nodes[index];
  const dx = selected.x - previous.x, dy = selected.y - previous.y;
  const segmentLength = Math.hypot(dx, dy) || 1;
  const direction = { x: dx / segmentLength, y: dy / segmentLength };
  // 選択したノードだけを、直前の区間の延長線上で動かす。後続ノードは
  // 一切動かさず、レイアウトの形は編集者が個別に整えられるようにする。
  // 前のノードとの区間を最低5m残し、JSONとして保存できる座標範囲にも収める。
  let minDistance = -(segmentLength - 5), maxDistance = Infinity;
  if (direction.x > 0) maxDistance = Math.min(maxDistance, (750 - selected.x) / direction.x);
  if (direction.x < 0) maxDistance = Math.min(maxDistance, (-750 - selected.x) / direction.x);
  if (direction.y > 0) maxDistance = Math.min(maxDistance, (750 - selected.y) / direction.y);
  if (direction.y < 0) maxDistance = Math.min(maxDistance, (-750 - selected.y) / direction.y);
  if (direction.x > 0) minDistance = Math.max(minDistance, (-750 - selected.x) / direction.x);
  if (direction.x < 0) minDistance = Math.max(minDistance, (750 - selected.x) / direction.x);
  if (direction.y > 0) minDistance = Math.max(minDistance, (-750 - selected.y) / direction.y);
  if (direction.y < 0) minDistance = Math.max(minDistance, (750 - selected.y) / direction.y);
  const applied = Math.max(minDistance, Math.min(maxDistance, distance));
  selected.x = Math.round((selected.x + direction.x * applied) * 10) / 10;
  selected.y = Math.round((selected.y + direction.y * applied) * 10) / 10;
}
ui.layoutProfile.addEventListener('pointerdown', event => {
  const hole = currentLayoutHole(); if (!hole) return;
  const nodes = editableRoute(hole), point = canvasPointerPosition(event, ui.layoutProfile), { xForDistance } = layoutProfileDistanceAxis(nodes);
  let covered = 0, hit = { index: 0, distance: Infinity };
  nodes.forEach((node, index) => { if (index) covered += Math.hypot(node.x - nodes[index - 1].x, node.y - nodes[index - 1].y); const x = xForDistance(covered); const distance = Math.abs(point.x - x); if (distance < hit.distance) hit = { index, distance }; });
  if (hit.distance >= 22) return;
  selectedLayoutNodeIndex = hit.index;

  if (hit.index !== 0) {
    event.preventDefault();
    layoutDrag = { kind: 'profile', index: hit.index, x: point.x, startY: point.y, startZ: nodes[hit.index].z };
    ui.layoutProfile.setPointerCapture(event.pointerId);
  }
  renderLayoutEditor();
});
ui.layoutProfile.addEventListener('pointermove', event => {
  if (layoutDrag?.kind !== 'profile') return;
  event.preventDefault();
  const point = canvasPointerPosition(event, ui.layoutProfile), nodes = editableRoute(currentLayoutHole()), node = nodes[layoutDrag.index];
  const { maximumDistance } = layoutProfileDistanceAxis(nodes);
  moveLayoutNodeAlongRoute(nodes, layoutDrag.index, (point.x - layoutDrag.x) / (ui.layoutProfile.width - 80) * maximumDistance);
  const graphHeight = ui.layoutProfile.height - 25 - 49;
  const heightRange = layoutProfileHeightRange.max - layoutProfileHeightRange.min;
  // 断面図の縦軸と同じ縮尺で、押下位置からのマウス移動を高さへ変換する。
  // これにより、選択ポイントは縦方向にもマウスの移動量どおり追従する。
  node.z = Math.max(-80, Math.min(80, Math.round((layoutDrag.startZ + (layoutDrag.startY - point.y) / graphHeight * heightRange) * 10) / 10));
  layoutDrag.x = point.x;
  renderLayoutEditor();
});
ui.layoutProfile.addEventListener('pointerup', endLayoutDrag); ui.layoutProfile.addEventListener('pointercancel', endLayoutDrag); ui.layoutProfile.addEventListener('lostpointercapture', endLayoutDrag);
ui.addLayoutNode.addEventListener('click', () => {
  const hole = currentLayoutHole(), nodes = editableRoute(hole), index = selectedLayoutSegmentIndex, start = nodes[index], end = nodes[index + 1];
  const node = { id: nextRoutePointId(hole, nodes), kind: 'fairway', x: (start.x + end.x) / 2, y: (start.y + end.y) / 2, z: (start.z + end.z) / 2, width: (start.width + end.width) / 2, firstCut: ((start.firstCut ?? 0) + (end.firstCut ?? 0)) / 2 };
  nodes.splice(index + 1, 0, node); selectedLayoutNodeIndex = index + 1; renderLayoutEditor();
});
ui.addLayoutMarker.addEventListener('click', () => {
  const hole = currentLayoutHole(), nodes = editableRoute(hole), index = selectedLayoutSegmentIndex;
  const marker = { id: `M${1 + Math.max(0, ...nodes.markers.map(item => Number(item.id.slice(1))))}` };
  placeMarker(nodes, marker, (pointAlong(nodes, nodes[index].id) + pointAlong(nodes, nodes[index + 1].id)) / 2);
  nodes.markers.push(marker); selectedLayoutMarker = marker.id; renderLayoutEditor();
});
ui.deleteLayoutMarker.addEventListener('click', () => {
  const hole = currentLayoutHole(), position = editableRoute(hole).markers.findIndex(item => item.id === selectedLayoutMarker);
  if (position < 0) return;
  if (referencedPointIds(hole.layout).includes(selectedLayoutMarker)) { ui.layoutPreviewSummary.textContent = 'この目印は配置の基準になっているため削除できません。先にプロンプトで基準を変えてください。'; return; }
  hole.layout.markers.splice(position, 1); selectedLayoutMarker = null; renderLayoutEditor();
});
ui.deleteLayoutNode.addEventListener('click', () => {
  const nodes = editableRoute(currentLayoutHole()); if (selectedLayoutNodeIndex === 0 || selectedLayoutNodeIndex === nodes.length - 1) return;
  if (referencedPointIds(currentLayoutHole().layout).includes(nodes[selectedLayoutNodeIndex].id)) { ui.layoutPreviewSummary.textContent = 'このポイントは配置の基準になっているため削除できません。先にプロンプトで基準を変えてください。'; return; }
  const removedId = nodes[selectedLayoutNodeIndex].id;
  const orphans = nodes.markers.filter(marker => marker.pointId === removedId).map(marker => ({ marker, along: pointAlong(nodes, marker.id) }));
  nodes.splice(selectedLayoutNodeIndex, 1);
  orphans.forEach(({ marker, along }) => placeMarker(nodes, marker, Math.min(along, routeLength(nodes)))); selectedLayoutNodeIndex = Math.max(1, selectedLayoutNodeIndex - 1); selectedLayoutSegmentIndex = Math.max(0, selectedLayoutNodeIndex - 1); renderLayoutEditor();
});
ui.resetLayoutToBrief.addEventListener('click', () => {
  const hole = currentLayoutHole();
  if (!hole || !window.confirm('このホールの経路と高度を、諸元の初期状態に戻しますか？（配置済みのハザードなどは残ります）')) return;
  // 幅はプロンプトで指定した値なので、両端の分を引き継ぐ。
  const previous = hole.layout.nodes;
  // 消える中間ポイントを基準にした配置は、今の位置をティーからの距離に直して残す。
  const removed = new Set(previous.slice(1, -1).map(node => node.id));
  const rebase = end => { if (removed.has(end?.pointId)) { end.distance = pointAlong(previous, end.pointId) + (end.distance ?? 0); end.pointId = previous[0].id; } };
  (hole.layout.markers ?? []).forEach(marker => { if (removed.has(marker.pointId)) { marker.distance += pointAlong(previous, marker.pointId); marker.pointId = previous[0].id; } });
  Object.values(hole.layout.objects ?? {}).flat().forEach(object => rebase(object?.anchor));
  Object.values(hole.layout.features ?? {}).flat().forEach(item => { rebase(item.from); rebase(item.to); });
  hole.layout.nodes = initialRouteNodes(hole).map((node, index) => {
    const { width, firstCut } = previous.at(index ? -1 : 0);
    return { ...node, width, ...(firstCut === undefined ? {} : { firstCut }) };
  });
  editableRoute(hole);
  selectedLayoutNodeIndex = 1; selectedLayoutSegmentIndex = 0;
  resetLayoutViewport();
  renderLayoutEditor();
});
ui.saveLayoutJson.addEventListener('click', () => {
  if (!layoutDraft) return;
  try { validateCourseBrief(layoutDraft); downloadCourseBrief(layoutDraft); }
  catch (error) { ui.layoutPreviewSummary.textContent = `保存できませんでした: ${error.message}`; }
});
// 選んだファイルへ直接書き込む（Chrome・Edge）。保存先はコース名ごとにブラウザへ覚えておく。
async function overwriteCourseFile(chooseAgain) {
  if (!layoutDraft) return;
  const say = message => { ui.layoutPreviewSummary.textContent = message; };
  try {
    validateCourseBrief(layoutDraft);
    const brief = cloneCourseData(layoutDraft), key = `save-file:${brief.title}`;
    let handle = chooseAgain ? null : (await databaseRead('settings', key))?.handle;
    if (!handle) [handle] = await window.showOpenFilePicker({ types: [{ description: 'コース諸元 JSON', accept: { 'application/json': ['.json'] } }] });
    if (await handle.queryPermission({ mode: 'readwrite' }) !== 'granted' && await handle.requestPermission({ mode: 'readwrite' }) !== 'granted') { say('書き込みが許可されなかったので、保存していません。'); return; }
    // 別のコースや別の種類のファイルを、うっかり上書きしない。
    const current = await (await handle.getFile()).text();
    let title = null;
    try { title = JSON.parse(current).title; } catch { /* JSON でないファイルは下で確かめる */ }
    if (current.trim() && title !== brief.title && !window.confirm(`「${handle.name}」は「${brief.title}」のファイルではないようです。上書きしますか？`)) { say('保存していません。'); return; }
    const writable = await handle.createWritable();
    await writable.write(JSON.stringify(brief, null, 2));
    await writable.close();
    await databaseWrite('settings', { key, handle });
    // ファイルとブラウザ内のコースがずれないように、反映も一緒に行う。
    try { await applyLayoutDraft(); }
    catch (error) { say(`「${handle.name}」へは保存しましたが、コースへ反映できませんでした: ${error.message}`); return; }
    say(`「${handle.name}」へ上書き保存し、コースへ反映しました（${new Date().toLocaleTimeString('ja-JP')}）。`);
  } catch (error) {
    if (error.name === 'AbortError') return;
    say(error.name === 'NotFoundError' ? '保存先のファイルが見つかりません。「保存先を選び直す」を押してください。' : `保存できませんでした: ${error.message}`);
  }
}
const overwriteButtons = [$('#overwriteLayoutFile'), $('#chooseLayoutFile')];
if (window.showOpenFilePicker && overwriteButtons.every(Boolean)) {
  overwriteButtons.forEach((button, index) => { button.hidden = false; button.addEventListener('click', () => overwriteCourseFile(index === 1)); });
}
function openVirtualSpace(page, brief = layoutDraft, holeIndex = Number(ui.layoutHole.value)) {
  if (!brief) return;
  const reviewId = `review-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const review = {
    id: reviewId,
    title: brief.title,
    sourceBrief: cloneCourseData(brief),
    activeHole: holeIndex,
    prompts: [],
    generation: 0,
    createdAt: new Date().toISOString(),
  };
  try {
    // 別タブでも、未反映の編集下書きをそのまま確認できるよう端末内だけに保存する。
    window.localStorage.setItem(`fairway-atelier-review:${reviewId}`, JSON.stringify(review));
    const reviewWindow = window.open(`./${page}?review=${encodeURIComponent(reviewId)}`, '_blank');
    if (reviewWindow) reviewWindow.focus();
  } catch (error) {
    (ui.layoutEditorDialog.open ? ui.layoutPreviewSummary : ui.status).textContent = `仮想空間を開けませんでした: ${error.message}`;
  }
}
ui.openVirtualReview.addEventListener('click', () => openVirtualSpace('review.html'));
ui.openVirtualPlay.addEventListener('click', () => openVirtualSpace('../play/round.html'));
window.addEventListener('message', event => {
  if (event.origin !== location.origin) return;
  const message = event.data;
  if (message?.type !== 'fairway-atelier:virtual-generation-directives' || !layoutDraft || message.courseTitle !== layoutDraft.title || !message.directives || typeof message.directives !== 'object') return;
  let changed = false;
  layoutDraft.holes.forEach(hole => {
    const directive = message.directives[hole.number];
    if (!directive || typeof directive.prompt !== 'string' || directive.prompt.length > 12000) return;
    editableRoute(hole);
    hole.layout.virtualSpaceGeneration = cloneCourseData(directive);
    const radiusYd = directive.green?.shape?.type === 'circle' ? Number(directive.green.shape.radiusYd) : NaN;
    if (Number.isFinite(radiusYd) && radiusYd >= 4 && radiusYd <= 60) {
      const radius = radiusYd * .9144;
      hole.layout.green.radiusX = radius;
      hole.layout.green.radiusY = radius;
    }
    changed = true;
  });
  if (changed) {
    renderLayoutEditor();
    ui.layoutPreviewSummary.textContent = '仮想空間生成指示をレイアウトへ保存しました。JSON保存または変更をコースへ反映すると次回以降も利用できます。';
  }
});
// 仮想空間レビューで登録した幅・グリーン・要素を、編集中の下書きへ取り込む。
window.addEventListener('message', event => {
  const message = event.data;
  if (event.origin !== location.origin || message?.type !== 'fairway-atelier:virtual-layout' || !layoutDraft || message.courseTitle !== layoutDraft.title || !message.layout) return;
  const next = cloneCourseData(layoutDraft), hole = next.holes.find(item => item.number === message.holeNumber);
  if (!hole) return;
  editableRoute(hole);
  const { widths, green, features, objects } = message.layout;
  hole.layout.nodes.forEach(node => { node.width = widths?.[node.id] ?? node.width; });
  if (green) hole.layout.green = green;
  if (features) hole.layout.features = features;
  if (objects) hole.layout.objects = objects;
  try { validateCourseBrief(next); }
  catch (error) {
    ui.layoutPreviewSummary.textContent = `仮想空間の登録内容を取り込めませんでした: ${error.message}`;
    event.source?.postMessage({ type: 'fairway-atelier:virtual-layout-rejected', reason: error.message }, location.origin);
    return;
  }
  layoutDraft = next;
  renderLayoutEditor();
  ui.layoutPreviewSummary.textContent = '仮想空間で登録した内容を下書きに取り込みました。「変更をコースへ反映」で保存します。';
  event.source?.postMessage({ type: 'fairway-atelier:virtual-layout-applied' }, location.origin);
});

async function applyLayoutDraft() {
  validateCourseBrief(layoutDraft);
  state.activeCourseSource = cloneCourseData(layoutDraft);
  await saveActiveCourseSnapshot();
  setMessage(`「${state.courseTitle}」のレイアウト変更を反映しました。`);
}

ui.applyLayoutChanges.addEventListener('click', async () => {
  if (!layoutDraft) return;
  try {
    await applyLayoutDraft();
    // 画面は閉じず、続けて編集やレビューができるようにする。
    ui.layoutPreviewSummary.textContent = `コースへ反映しました（${new Date().toLocaleTimeString('ja-JP')}）。このまま編集を続けられます。`;
  } catch (error) { ui.layoutPreviewSummary.textContent = `変更を反映できませんでした: ${error.message}`; }
});

const report = action => async () => {
  try { await action(); }
  catch (error) { setMessage(error.message); }
};
ui.importCourse.addEventListener('click', () => ui.courseFile.click());
ui.courseFile.addEventListener('change', async () => {
  const [file] = ui.courseFile.files;
  if (!file) return;
  try { await importCourseBrief(JSON.parse(await file.text())); }
  catch (error) { setMessage(`読み込めませんでした: ${error.message}`); }
  ui.courseFile.value = '';
});
ui.savedCourses.addEventListener('change', report(async () => { await selectCourse(ui.savedCourses.value); setMessage(''); }));
ui.saveCourseJson.addEventListener('click', () => downloadCourseBrief(state.activeCourseSource));
ui.playCourse.addEventListener('click', () => openVirtualSpace('../play/round.html', state.activeCourseSource, 0));
ui.deleteSavedCourse.addEventListener('click', report(async () => {
  if (!state.activeCourseSource || !window.confirm(`「${state.courseTitle}」をこの端末から削除しますか？ 元のJSONファイルは削除されません。`)) return;
  await databaseDelete('courses', state.activeCourseId);
  const records = await refreshCourseLibrary();
  await selectCourse(records[0]?.id);
  setMessage('コースをこの端末の登録一覧から削除しました。');
}));

report(async () => {
  const active = await databaseRead('settings', 'activeCourseId');
  const records = await refreshCourseLibrary();
  await selectCourse(records.find(record => record.id === active?.value)?.id ?? records[0]?.id);
})();
