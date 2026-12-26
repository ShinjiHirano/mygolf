const canvas = document.querySelector('#course');
const ctx = canvas.getContext('2d');
// 打つ場所に立つアバター（course-avatar.js）。
const golfer = createCourseAvatar();
function drawCourseGolfer(projectGround, view) {
  golfer.draw(ctx, projectGround(golfer.anchor ?? state.ball, view), canvas.height * .36);
}
const aimMapCanvas = document.querySelector('#aimMap');
const aimMapContext = aimMapCanvas.getContext('2d');

// Canvas の内部アスペクト比を表示領域へ合わせる。横方向の基準幅は維持し、
// 高さだけを画面比率に合わせるので、コースの縮尺を保ちながら円を歪ませない。
function resizeCourseCanvas() {
  const rect = canvas.getBoundingClientRect();
  if (rect.width < 1 || rect.height < 1) return;
  const width = 1200;
  const height = Math.round(width * rect.height / rect.width);
  if (canvas.width === width && canvas.height === height) return;
  canvas.width = width;
  canvas.height = height;
}

const ui = {
  aim: document.querySelector('#aim'), aimLeft: document.querySelector('#aimLeft'), aimRight: document.querySelector('#aimRight'), aimMap: aimMapCanvas, openAimMap: document.querySelector('#openAimMap'), aimMapDialog: document.querySelector('#aimMapDialog'), aimMapDirection: document.querySelector('#aimMapDirection'), power: document.querySelector('#power'), grip: document.querySelector('#grip'), experience: document.querySelector('#experience'), headSpeed: document.querySelector('#headSpeed'), club: document.querySelector('#club'), shotShape: document.querySelector('#shotShape'),
  aimValue: document.querySelector('#aimValue'), powerValue: document.querySelector('#powerValue'), gripValue: document.querySelector('#gripValue'), experienceValue: document.querySelector('#experienceValue'), headSpeedValue: document.querySelector('#headSpeedValue'), clubDistance: document.querySelector('#clubDistance'), treeClearance: document.querySelector('#treeClearance'), treeClearanceLabel: document.querySelector('#treeClearanceLabel'), trajectory: document.querySelector('#trajectory'), trajectoryPanel: document.querySelector('#trajectoryPanel'), trajectorySummary: document.querySelector('#trajectorySummary'),
  hit: document.querySelector('#hit'), swingPanel: document.querySelector('#swingPanel'), swingMarker: document.querySelector('#swingMarker'), swingFeedback: document.querySelector('#swingFeedback'), nextPoint: document.querySelector('#nextPoint'), nextHole: document.querySelector('#nextHole'), reset: document.querySelector('#reset'), roundMode: document.querySelector('#roundMode'), practiceHole: document.querySelector('#practiceHole'), practiceHoleLabel: document.querySelector('#practiceHoleLabel'), practiceWindControls: document.querySelector('#practiceWindControls'), practiceWindDirection: document.querySelector('#practiceWindDirection'), practiceWindStrength: document.querySelector('#practiceWindStrength'), startRound: document.querySelector('#startRound'), roundInfo: document.querySelector('#roundInfo'),
  playScreen: document.querySelector('#playScreen'), settingsScreen: document.querySelector('#settingsScreen'), openSettings: document.querySelector('#openSettings'), closeSettings: document.querySelector('#closeSettings'),
  distance: document.querySelector('#distance'), lie: document.querySelector('#lie'), wind: document.querySelector('#wind'), strokes: document.querySelector('#strokes'),
  message: document.querySelector('#message'), readGreen: document.querySelector('#readGreen'), viewHeight: document.querySelector('#viewHeight'), viewHeightValue: document.querySelector('#viewHeightValue'), greenKey: document.querySelector('#greenKey'), readingSummary: document.querySelector('#readingSummary'),
  studio: document.querySelector('#studio'), dialog: document.querySelector('#studioDialog'), slopeX: document.querySelector('#slopeX'), slopeY: document.querySelector('#slopeY'), greenSpeed: document.querySelector('#greenSpeed'), undulation: document.querySelector('#undulation'), grainX: document.querySelector('#grainX'), grainY: document.querySelector('#grainY'),
  slopeXValue: document.querySelector('#slopeXValue'), slopeYValue: document.querySelector('#slopeYValue'), greenSpeedValue: document.querySelector('#greenSpeedValue'), undulationValue: document.querySelector('#undulationValue'), grainXValue: document.querySelector('#grainXValue'), grainYValue: document.querySelector('#grainYValue'), restoreTerrain: document.querySelector('#restoreTerrain'),
  courseTitle: document.querySelector('#courseTitle'), courseName: document.querySelector('#courseName'), holeNumber: document.querySelector('#holeNumber'), holePar: document.querySelector('#holePar'), exportCourse: document.querySelector('#exportCourse'),
  scoreCard: document.querySelector('#scoreCard'), scoreDialog: document.querySelector('#scoreDialog'), scoreSummary: document.querySelector('#scoreSummary'), scoreTableBody: document.querySelector('#scoreTableBody'), showCurrentScore: document.querySelector('#showCurrentScore'), showScoreHistory: document.querySelector('#showScoreHistory'), showShotReview: document.querySelector('#showShotReview'), scoreHistoryPanel: document.querySelector('#scoreHistoryPanel'), scoreHistoryInfo: document.querySelector('#scoreHistoryInfo'), scoreHistoryBody: document.querySelector('#scoreHistoryBody'), shotReviewPanel: document.querySelector('#shotReviewPanel'), reviewHole: document.querySelector('#reviewHole'), shotReviewMap: document.querySelector('#shotReviewMap'), shotReviewInfo: document.querySelector('#shotReviewInfo'),
  importCourse: document.querySelector('#importCourse'), courseFile: document.querySelector('#courseFile'), savedCourses: document.querySelector('#savedCourses'), loadSavedCourse: document.querySelector('#loadSavedCourse'), deleteSavedCourse: document.querySelector('#deleteSavedCourse'), courseLibraryInfo: document.querySelector('#courseLibraryInfo'), resumeRound: document.querySelector('#resumeRound'), roundResumeInfo: document.querySelector('#roundResumeInfo'),
  openLayoutEditor: document.querySelector('#openLayoutEditor'), layoutEditorHint: document.querySelector('#layoutEditorHint'), layoutEditorDialog: document.querySelector('#layoutEditorDialog'), layoutHole: document.querySelector('#layoutHole'), layoutPreview: document.querySelector('#layoutPreview'), layoutPreviewSummary: document.querySelector('#layoutPreviewSummary'), layoutProfile: document.querySelector('#layoutProfile'), layoutProfileSummary: document.querySelector('#layoutProfileSummary'), layoutNodeInfo: document.querySelector('#layoutNodeInfo'), addLayoutNode: document.querySelector('#addLayoutNode'), addLayoutMarker: document.querySelector('#addLayoutMarker'), deleteLayoutMarker: document.querySelector('#deleteLayoutMarker'), deleteLayoutNode: document.querySelector('#deleteLayoutNode'), resetLayoutToBrief: document.querySelector('#resetLayoutToBrief'), saveLayoutJson: document.querySelector('#saveLayoutJson'), openVirtualReview: document.querySelector('#openVirtualReview'), applyLayoutChanges: document.querySelector('#applyLayoutChanges'),
  courseStage: document.querySelector('.course-stage'), courseTopControls: document.querySelector('.course-top-controls'), courseSideControls: document.querySelector('.course-side-controls'),
};

const world = { w: 100, h: 195, green: { x: 0, y: 168, r: 17 }, pin: { x: 2, y: 169 } };
// 描画とライ判定で共有するハザード形状。見えている場所だけがハザードになる。
const bundledHazards = {
  waters: [{ x: 25, y: 87, rx: 14, ry: 16, rotation: -.3 }],
  bunkers: [{ x: -22, y: 152, rx: 15, ry: 8, rotation: -.2 }],
};
let hazards = bundledHazards;
// 公開版に同梱する架空の3ホール。ホール切替と地形差を試すためのデータ。
const bundledHoles = [
  { par: 4, tee: { x: 0, y: 9 }, green: { x: 0, y: 168, r: 17 }, pin: { x: 2, y: 169 }, terrain: { slopeX: 2, slopeY: 1, speed: 2, undulation: 2, grainX: -2, grainY: 4 }, fairway: { slopeX: -.035, slopeY: .018, features: [{ x: -7, y: 64, radius: 17, height: 3.0 }, { x: 9, y: 126, radius: 24, height: -2.4 }] } },
  { par: 3, tee: { x: -6, y: 9 }, green: { x: -3, y: 116, r: 15 }, pin: { x: 1, y: 115 }, terrain: { slopeX: -2, slopeY: -1, speed: 3, undulation: 3, grainX: 3, grainY: -2 }, fairway: { slopeX: .025, slopeY: -.018, features: [{ x: -2, y: 43, radius: 17, height: 3.8 }, { x: 10, y: 83, radius: 15, height: -2.7 }, { x: -15, y: 94, radius: 21, height: 1.6 }] }, note: '前方の木と小山がブラインドです。高さか左右で避けましょう。' },
  { par: 5, tee: { x: 5, y: 9 }, green: { x: 5, y: 184, r: 16 }, pin: { x: 0, y: 183 }, terrain: { slopeX: 1, slopeY: -3, speed: 1, undulation: 1, grainX: -3, grainY: -3 }, fairway: { slopeX: .032, slopeY: .011, features: [{ x: 12, y: 72, radius: 24, height: -3.0 }, { x: -8, y: 136, radius: 19, height: 2.8 }] } },
];
// 木は幹と樹冠を別々に持つ。Hole 2 は中央の木でブラインドになる。
const bundledTreesByHole = [
  [{ x: -26, y: 61, trunkRadius: 1.1, trunkHeight: 2.4, canopyRadius: 5.2, canopyBase: 3, canopyTop: 13 }, { x: 26, y: 112, trunkRadius: 1.1, trunkHeight: 2.5, canopyRadius: 5.5, canopyBase: 3, canopyTop: 14 }],
  [{ x: -2, y: 61, trunkRadius: 1.2, trunkHeight: 2.5, canopyRadius: 6.3, canopyBase: 3, canopyTop: 13 }, { x: 7, y: 67, trunkRadius: 1.1, trunkHeight: 2.4, canopyRadius: 5.4, canopyBase: 3, canopyTop: 12 }, { x: -12, y: 70, trunkRadius: 1.1, trunkHeight: 2.3, canopyRadius: 5.1, canopyBase: 3, canopyTop: 12 }],
  [{ x: -18, y: 91, trunkRadius: 1.2, trunkHeight: 2.5, canopyRadius: 5.8, canopyBase: 3, canopyTop: 14 }, { x: 20, y: 132, trunkRadius: 1.1, trunkHeight: 2.4, canopyRadius: 5.2, canopyBase: 3, canopyTop: 13 }],
];
let courseHoles = bundledHoles;
let treesByHole = bundledTreesByHole;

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
let aimMapDragging = false;

function cloneHazards(source) {
  return {
    // 旧形式の water / bunker を読み込んだ場合も、複数配置形式へ読み替える。
    waters: (source.waters ?? (source.water ? [source.water] : [])).map(water => ({ ...water })),
    bunkers: (source.bunkers ?? (source.bunker ? [source.bunker] : [])).map(bunker => ({ ...bunker })),
  };
}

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

function setLayoutEditorAvailability() {
  const editable = Boolean(state.activeCourseSource && state.activeCourseId !== BUNDLED_COURSE_ID);
  ui.openLayoutEditor.disabled = !editable;
  ui.layoutEditorHint.textContent = editable
    ? '登録済みの諸元を、プレビューを見ながら編集できます。'
    : 'コース諸元JSONを読み込むと、ホールごとの設計意図を画面上で調整できます。';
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

function openLayoutEditor() {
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
  ui.layoutHole.value = String(Math.min(state.holeIndex, layoutDraft.holes.length - 1));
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

function setPracticeHoleOptions() {
  ui.practiceHole.replaceChildren();
  courseHoles.forEach((hole, index) => {
    const option = document.createElement('option');
    option.value = String(index); option.textContent = `HOLE ${String(index + 1).padStart(2, '0')} ・ Par ${hole.par}`;
    ui.practiceHole.append(option);
  });
  state.practiceHoleIndex = Math.min(state.practiceHoleIndex, courseHoles.length - 1);
  ui.practiceHole.value = String(state.practiceHoleIndex);
}
// 数値はヘッドスピード40m/s・100%時のゲーム内メートル。番手差を作り、細かな距離はパワーと短く持つ操作で詰める。
const clubs = {
  driver: 215, wood3: 190, wood5: 175, hybrid: 160,
  iron4: 150, iron5: 140, iron6: 130, iron7: 120, iron8: 110, iron9: 100,
  pw: 85, gw: 70, sw: 52, lw: 38, putter: 20,
};
const clubLofts = {
  driver: 10.5, wood3: 15, wood5: 19, hybrid: 22,
  iron4: 24, iron5: 27, iron6: 30, iron7: 34, iron8: 38, iron9: 42,
  pw: 46, gw: 51, sw: 56, lw: 60, putter: 3,
};
const state = {
  ball: { x: 0, y: 9 }, wind: { x: 1.7, y: -2.7 }, strokes: 0, holeIndex: 0, animating: false,
  slopeX: 2, slopeY: 1, greenSpeed: 2, undulation: 2, readGreen: true, viewHeight: 1, experience: 50, headSpeed: 35, seed: 4,
  // 芝目は傾斜とは別のベクトルとして保持し、コース工房で編集できる。
  grain: { x: -2, y: 4 },
  courseTitle: '福岡・丘陵モデルコース',
  coarseAim: 0,
  // 飛球中だけ、打つ前の位置をカメラの基準に保つ。
  cameraAnchor: null,
  // 着弾結果を確認する間は、打った時点の視点を保つ。
  awaitingNextPoint: false,
  // ショット開始時の視線。飛球中にピン方向へカメラが戻らないために保持する。
  flightView: null,
  flightHeight: 0,
  // 検証用: 予測線とは別に、実際に計算した球の地上投影を次打まで残す。
  actualShotTrail: [],
  lastShot: null,
  puttRolling: false,
  puttTrail: [],
  approachRolling: false,
  approachTrail: [],
  groundRolling: false,
  groundTrail: [],
  puttResult: null,
  cupIn: false,
  cupSuspense: false,
  cupCelebrationStart: 0,
  puttMiss: false,
  puttMissStart: 0,
  roundMode: 'official',
  practiceHoleIndex: 1,
  holeScores: Array(bundledHoles.length).fill(null),
  shotHistory: Array.from({ length: bundledHoles.length }, () => []),
  currentShotRecord: null,
  activeCourseId: 'bundled',
  activeCourseSource: null,
  activeRoundId: null,
  roundStartedAt: null,
  // マーカー入力の結果。インパクト処理が一度だけ読み取り、次の一打へ持ち越さない。
  swingResult: null,
};

const swing = { phase: 'ready', position: 0, top: null, puttStrength: null, started: 0, progress: 0, timer: null };
const SWING_SPEED = 1.05;
const PUTT_MARKER_SPEED = SWING_SPEED / 2;
// Space の長押しでトップ（パットはタッチ）を決め、離して切り返し、中央でもう一度押す。
const BACKSWING_MS = 780; // 長押しでトップが 100% になるまで
const PUTT_BACKSWING_MS = 1900; // 同じくパットのタッチが 100% になるまで
const DOWNSWING_MS = 760; // 切り返しからインパクトまで
const NO_IMPACT_MS = 980; // ここまで押されなければ、打たずに構え直す
const TRUE_SCALE_MS = 250; // インパクト直前は、メーターの位置がそのまま判定のずれになる
const PERFECT_IMPACT_SPOT = .025;

function resetScorecard() {
  state.holeScores = Array(courseHoles.length).fill(null);
  state.shotHistory = Array.from({ length: courseHoles.length }, () => []);
  state.currentShotRecord = null;
  renderScorecard();
}

function recordHoleScore() {
  if (state.holeScores[state.holeIndex] !== null) return;
  state.holeScores[state.holeIndex] = state.strokes;
  renderScorecard();
  queueActiveRoundSave();
  archiveCompletedRound().catch(error => { ui.roundResumeInfo.textContent = `スコアを確定できませんでした: ${error.message}`; });
}

function beginShotRecord(plan) {
  state.currentShotRecord = {
    holeIndex: state.holeIndex,
    number: state.strokes + 1,
    club: plan.club,
    lieBefore: lieFor(),
    start: { ...state.ball },
    landing: { ...plan.landing },
    stop: null,
  };
}

function finishShotRecord(stop) {
  const record = state.currentShotRecord;
  if (!record || record.holeIndex !== state.holeIndex) return;
  record.stop = { ...stop };
  record.lieAfter = lieFor(stop);
  if (!Array.isArray(state.shotHistory[state.holeIndex])) state.shotHistory[state.holeIndex] = [];
  state.shotHistory[state.holeIndex].push(record);
  state.currentShotRecord = null;
  queueActiveRoundSave();
}

function parText(value) {
  return value === 0 ? 'E' : `${value > 0 ? '+' : ''}${value}`;
}

function renderScorecard() {
  if (!ui.scoreTableBody) return;
  ui.scoreTableBody.replaceChildren();
  let completedStrokes = 0, completedPar = 0, completedCount = 0;
  courseHoles.forEach((hole, index) => {
    const score = state.holeScores[index];
    const row = document.createElement('tr');
    if (index === state.holeIndex) row.classList.add('current-hole');
    const values = [String(index + 1), String(hole.par)];
    const scoreText = score ?? (index === state.holeIndex ? `プレー中 ${state.strokes}` : '—');
    values.push(String(scoreText));
    const difference = score === null ? '—' : parText(score - hole.par);
    values.push(difference);
    values.forEach((value, valueIndex) => {
      const cell = document.createElement('td');
      cell.textContent = value;
      if (valueIndex === 3 && score !== null) cell.classList.add(score > hole.par ? 'score-over' : score < hole.par ? 'score-under' : 'score-even');
      row.append(cell);
    });
    if (score !== null) { completedStrokes += score; completedPar += hole.par; completedCount += 1; }
    ui.scoreTableBody.append(row);
  });
  const total = completedCount ? `${completedStrokes}打（${parText(completedStrokes - completedPar)}）` : '—';
  ui.scoreSummary.textContent = `完了 ${completedCount} / ${courseHoles.length} ホール　合計 ${total}`;
}

const COURSE_DATABASE_NAME = 'fairway-atelier';
const COURSE_DATABASE_VERSION = 2;
const BUNDLED_COURSE_ID = 'bundled';
let courseDatabasePromise;
let coursePersistTimer;

function cloneCourseData(value) { return JSON.parse(JSON.stringify(value)); }

function courseIdForBrief(brief) {
  let hash = 2166136261;
  for (const character of JSON.stringify(brief)) { hash ^= character.charCodeAt(0); hash = Math.imul(hash, 16777619); }
  return `brief-${(hash >>> 0).toString(36)}`;
}

function openCourseDatabase() {
  if (courseDatabasePromise) return courseDatabasePromise;
  courseDatabasePromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) { reject(new Error('このブラウザでは端末内コース登録を利用できません。')); return; }
    const request = window.indexedDB.open(COURSE_DATABASE_NAME, COURSE_DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains('courses')) database.createObjectStore('courses', { keyPath: 'id' });
      if (!database.objectStoreNames.contains('settings')) database.createObjectStore('settings', { keyPath: 'key' });
      if (!database.objectStoreNames.contains('rounds')) database.createObjectStore('rounds', { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('端末内コース登録を開けませんでした。'));
  });
  return courseDatabasePromise;
}

async function databaseRead(storeName, key) {
  const database = await openCourseDatabase();
  return new Promise((resolve, reject) => {
    const request = database.transaction(storeName, 'readonly').objectStore(storeName).get(key);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function databaseReadAll(storeName) {
  const database = await openCourseDatabase();
  return new Promise((resolve, reject) => {
    const request = database.transaction(storeName, 'readonly').objectStore(storeName).getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function databaseWrite(storeName, value) {
  const database = await openCourseDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(storeName, 'readwrite');
    transaction.objectStore(storeName).put(value);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

async function databaseDelete(storeName, key) {
  const database = await openCourseDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(storeName, 'readwrite');
    transaction.objectStore(storeName).delete(key);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

function roundSnapshot() {
  return {
    id: state.activeRoundId,
    status: 'active',
    courseId: state.activeCourseId,
    courseTitle: state.courseTitle,
    startedAt: state.roundStartedAt,
    updatedAt: new Date().toISOString(),
    roundMode: state.roundMode,
    practiceHoleIndex: state.practiceHoleIndex,
    holeIndex: state.holeIndex,
    holeScores: cloneCourseData(state.holeScores),
    shotHistory: cloneCourseData(state.shotHistory),
    currentShotRecord: cloneCourseData(state.currentShotRecord),
    pars: courseHoles.map(hole => hole.par),
    strokes: state.strokes,
    ball: cloneCourseData(state.ball),
    wind: cloneCourseData(state.wind),
    cupIn: state.cupIn,
    controls: { club: ui.club.value, power: ui.power.value, grip: ui.grip.value, aim: ui.aim.value, coarseAim: state.coarseAim, shotShape: ui.shotShape.value },
  };
}

function roundTotal(round) {
  const strokes = round.holeScores.reduce((total, score) => total + (Number.isFinite(score) ? score : 0), 0);
  const par = round.pars.reduce((total, value, index) => total + (Number.isFinite(round.holeScores[index]) ? value : 0), 0);
  return { strokes, par };
}

async function refreshRoundResume() {
  const active = await databaseRead('rounds', 'active-round');
  ui.resumeRound.disabled = !active;
  ui.roundResumeInfo.textContent = active
    ? `「${active.courseTitle}」 HOLE ${String(active.holeIndex + 1).padStart(2, '0')}・${active.strokes}打から再開できます`
    : '再開できるラウンドはありません';
}

async function saveActiveRound() {
  if (!state.activeRoundId) return;
  await databaseWrite('rounds', roundSnapshot());
  await refreshRoundResume();
}

function queueActiveRoundSave() {
  if (!state.activeRoundId) return;
  window.clearTimeout(state.roundSaveTimer);
  state.roundSaveTimer = window.setTimeout(() => {
    saveActiveRound().catch(error => { ui.roundResumeInfo.textContent = `ラウンドを保存できませんでした: ${error.message}`; });
  }, 250);
}

function beginNewRoundRecord() {
  window.clearTimeout(state.roundSaveTimer);
  state.activeRoundId = 'active-round';
  state.roundStartedAt = new Date().toISOString();
  queueActiveRoundSave();
}

function ensureActiveRoundRecord() {
  if (!state.activeRoundId) beginNewRoundRecord();
}

async function archiveCompletedRound() {
  if (!state.activeRoundId || state.roundMode !== 'official' || state.holeScores.some(score => score === null)) return;
  window.clearTimeout(state.roundSaveTimer);
  const completed = { ...roundSnapshot(), id: `history-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, status: 'completed', completedAt: new Date().toISOString() };
  await databaseWrite('rounds', completed);
  const storedActive = await databaseRead('rounds', 'active-round');
  if (storedActive?.startedAt === completed.startedAt) await databaseDelete('rounds', 'active-round');
  if (state.roundStartedAt === completed.startedAt) { state.activeRoundId = null; state.roundStartedAt = null; }
  await refreshRoundResume();
  if (!ui.scoreHistoryPanel.hidden) await renderScoreHistory();
}

async function resumeSavedRound() {
  const round = await databaseRead('rounds', 'active-round');
  if (!round) throw new Error('再開できるラウンドがありません。');
  await loadRegisteredCourse(round.courseId);
  state.roundMode = round.roundMode;
  state.practiceHoleIndex = round.practiceHoleIndex;
  ui.roundMode.value = state.roundMode;
  updateRoundModeControls();
  ui.practiceHole.value = String(state.practiceHoleIndex);
  state.holeScores = Array.isArray(round.holeScores) ? cloneCourseData(round.holeScores) : Array(courseHoles.length).fill(null);
  state.shotHistory = Array.isArray(round.shotHistory) ? cloneCourseData(round.shotHistory) : Array.from({ length: courseHoles.length }, () => []);
  state.currentShotRecord = round.currentShotRecord ? cloneCourseData(round.currentShotRecord) : null;
  loadHole(round.holeIndex, false);
  state.strokes = round.strokes;
  state.ball = cloneCourseData(round.ball);
  state.wind = cloneCourseData(round.wind);
  state.cupIn = round.cupIn;
  if (round.controls) {
    ui.club.value = round.controls.club; ui.power.value = round.controls.power; ui.grip.value = round.controls.grip; ui.aim.value = round.controls.aim; state.coarseAim = round.controls.coarseAim ?? 0; ui.shotShape.value = round.controls.shotShape;
  }
  state.activeRoundId = 'active-round';
  state.roundStartedAt = round.startedAt;
  setMessage(`HOLE ${String(state.holeIndex + 1).padStart(2, '0')}・${state.strokes}打目からラウンドを再開しました。`);
  renderScorecard(); updateUI(); drawCourse();
}

async function renderScoreHistory() {
  const rounds = (await databaseReadAll('rounds')).filter(round => round.status === 'completed').sort((a, b) => b.completedAt.localeCompare(a.completedAt));
  ui.scoreHistoryBody.replaceChildren();
  ui.scoreHistoryInfo.textContent = rounds.length ? `完了済み ${rounds.length} ラウンド` : '完了済みラウンドはまだありません。';
  rounds.forEach(round => {
    const row = document.createElement('tr');
    const total = roundTotal(round);
    const date = new Intl.DateTimeFormat('ja-JP', { year: 'numeric', month: 'numeric', day: 'numeric' }).format(new Date(round.completedAt));
    [date, round.courseTitle, String(total.strokes), parText(total.strokes - total.par)].forEach((value, index) => {
      const cell = document.createElement('td'); cell.textContent = value;
      if (index === 3) cell.classList.add(total.strokes > total.par ? 'score-over' : total.strokes < total.par ? 'score-under' : 'score-even');
      row.append(cell);
    });
    ui.scoreHistoryBody.append(row);
  });
}

function populateReviewHoleOptions() {
  const selected = Number(ui.reviewHole.value);
  ui.reviewHole.replaceChildren();
  courseHoles.forEach((hole, index) => {
    const option = document.createElement('option');
    option.value = String(index); option.textContent = `HOLE ${String(index + 1).padStart(2, '0')} ・ Par ${hole.par}`;
    ui.reviewHole.append(option);
  });
  ui.reviewHole.value = String(Number.isInteger(selected) && selected < courseHoles.length ? selected : state.holeIndex);
}

function drawShotReview() {
  const holeIndex = Number(ui.reviewHole.value);
  const hole = courseHoles[holeIndex];
  const shots = state.shotHistory[holeIndex] ?? [];
  const review = ui.shotReviewMap, reviewCtx = review.getContext('2d');
  const nodes = hole.routeNodes ?? [hole.tee, hole.green];
  const points = [...nodes, hole.tee, hole.green, ...shots.flatMap(shot => [shot.start, shot.landing, shot.stop].filter(Boolean))];
  const pad = 34;
  const minX = Math.min(...points.map(point => point.x)) - 32, maxX = Math.max(...points.map(point => point.x)) + 32;
  const minY = Math.min(...points.map(point => point.y)) - 20, maxY = Math.max(...points.map(point => point.y)) + 20;
  const scale = Math.min((review.width - pad * 2) / Math.max(1, maxX - minX), (review.height - pad * 2) / Math.max(1, maxY - minY));
  const point = value => ({ x: pad + (value.x - minX) * scale, y: review.height - pad - (value.y - minY) * scale });
  reviewCtx.clearRect(0, 0, review.width, review.height);
  reviewCtx.fillStyle = '#073d30'; reviewCtx.fillRect(0, 0, review.width, review.height);
  reviewCtx.strokeStyle = '#9ad58b24'; reviewCtx.lineWidth = 1;
  for (let x = pad; x < review.width - pad; x += 40) { reviewCtx.beginPath(); reviewCtx.moveTo(x, pad); reviewCtx.lineTo(x, review.height - pad); reviewCtx.stroke(); }
  for (let y = pad; y < review.height - pad; y += 40) { reviewCtx.beginPath(); reviewCtx.moveTo(pad, y); reviewCtx.lineTo(review.width - pad, y); reviewCtx.stroke(); }
  const drawRibbon = (includeFirstCut, color) => {
    reviewCtx.fillStyle = color;
    for (let index = 1; index < nodes.length; index += 1) {
      const start = nodes[index - 1], end = nodes[index], dx = end.x - start.x, dy = end.y - start.y, length = Math.hypot(dx, dy) || 1;
      const normal = { x: dy / length, y: -dx / length }, startRadius = routeBandRadius(start, includeFirstCut), endRadius = routeBandRadius(end, includeFirstCut);
      const corners = [{ x: start.x + normal.x * startRadius, y: start.y + normal.y * startRadius }, { x: end.x + normal.x * endRadius, y: end.y + normal.y * endRadius }, { x: end.x - normal.x * endRadius, y: end.y - normal.y * endRadius }, { x: start.x - normal.x * startRadius, y: start.y - normal.y * startRadius }];
      reviewCtx.beginPath(); corners.forEach((corner, cornerIndex) => { const p = point(corner); cornerIndex ? reviewCtx.lineTo(p.x, p.y) : reviewCtx.moveTo(p.x, p.y); }); reviewCtx.closePath(); reviewCtx.fill();
    }
    nodes.forEach(node => { const p = point(node), radius = routeBandRadius(node, includeFirstCut) * scale; reviewCtx.beginPath(); reviewCtx.arc(p.x, p.y, radius, 0, Math.PI * 2); reviewCtx.fill(); });
  };
  drawRibbon(true, '#4d9d58'); drawRibbon(false, '#70bf68');
  const green = point(hole.green), greenX = (hole.green.radiusX ?? hole.green.r) * scale, greenY = (hole.green.radiusY ?? hole.green.r) * scale;
  reviewCtx.fillStyle = '#d8f7b0'; reviewCtx.beginPath(); reviewCtx.ellipse(green.x, green.y, greenX, greenY, 0, 0, Math.PI * 2); reviewCtx.fill();
  const tee = point(hole.tee); reviewCtx.fillStyle = '#fff1c6'; reviewCtx.beginPath(); reviewCtx.arc(tee.x, tee.y, 8, 0, Math.PI * 2); reviewCtx.fill();
  shots.forEach(shot => {
    if (!shot.stop) return;
    const start = point(shot.start), landing = point(shot.landing), stop = point(shot.stop);
    reviewCtx.setLineDash([7, 6]); reviewCtx.strokeStyle = '#fff08a'; reviewCtx.lineWidth = 3; reviewCtx.beginPath(); reviewCtx.moveTo(start.x, start.y); reviewCtx.lineTo(landing.x, landing.y); reviewCtx.stroke();
    reviewCtx.setLineDash([]); reviewCtx.strokeStyle = '#5fe4f3'; reviewCtx.lineWidth = 4; reviewCtx.beginPath(); reviewCtx.moveTo(landing.x, landing.y); reviewCtx.lineTo(stop.x, stop.y); reviewCtx.stroke();
    reviewCtx.fillStyle = '#ffad4d'; reviewCtx.beginPath(); reviewCtx.arc(landing.x, landing.y, 6, 0, Math.PI * 2); reviewCtx.fill();
    reviewCtx.fillStyle = '#fffdf5'; reviewCtx.beginPath(); reviewCtx.arc(stop.x, stop.y, 8, 0, Math.PI * 2); reviewCtx.fill(); reviewCtx.strokeStyle = '#163a29'; reviewCtx.lineWidth = 2; reviewCtx.stroke();
    reviewCtx.fillStyle = '#f5ffcf'; reviewCtx.font = '800 18px ui-rounded, sans-serif'; reviewCtx.fillText(String(shot.number), stop.x + 10, stop.y - 9);
  });
  reviewCtx.fillStyle = '#d9f3cf'; reviewCtx.font = '700 16px ui-rounded, sans-serif'; reviewCtx.fillText('TEE', tee.x - 16, tee.y + 25); reviewCtx.fillText('GREEN', green.x - 24, green.y - greenY - 10);
  ui.shotReviewInfo.textContent = shots.length
    ? `黄色の点線＝キャリー、青線＝ラン、白丸＝最終停止位置。${shots.length}打の実座標を固定平面図に表示しています。`
    : 'このホールはまだショット記録がありません。';
}

function showShotReview() {
  ui.scoreTableBody.parentElement.parentElement.hidden = true;
  ui.scoreHistoryPanel.hidden = true;
  ui.shotReviewPanel.hidden = false;
  ui.showCurrentScore.setAttribute('aria-selected', 'false');
  ui.showScoreHistory.setAttribute('aria-selected', 'false');
  ui.showShotReview.setAttribute('aria-selected', 'true');
  populateReviewHoleOptions(); drawShotReview();
}

function showScoreHistory(showHistory) {
  ui.scoreTableBody.parentElement.parentElement.hidden = showHistory;
  ui.scoreHistoryPanel.hidden = !showHistory;
  ui.shotReviewPanel.hidden = true;
  ui.showCurrentScore.setAttribute('aria-selected', String(!showHistory));
  ui.showScoreHistory.setAttribute('aria-selected', String(showHistory));
  ui.showShotReview.setAttribute('aria-selected', 'false');
  if (showHistory) renderScoreHistory().catch(error => { ui.scoreHistoryInfo.textContent = `履歴を読み込めませんでした: ${error.message}`; });
}

async function setActiveCourseId(courseId) {
  state.activeCourseId = courseId;
  await databaseWrite('settings', { key: 'activeCourseId', value: courseId });
}

async function refreshCourseLibrary() {
  const records = (await databaseReadAll('courses')).sort((a, b) => a.title.localeCompare(b.title, 'ja'));
  ui.savedCourses.replaceChildren();
  const bundled = document.createElement('option');
  bundled.value = BUNDLED_COURSE_ID; bundled.textContent = '福岡・丘陵モデルコース（同梱）';
  ui.savedCourses.append(bundled);
  records.forEach(record => {
    const option = document.createElement('option');
    option.value = record.id; option.textContent = record.title;
    ui.savedCourses.append(option);
  });
  ui.savedCourses.value = state.activeCourseId;
  if (ui.savedCourses.value !== state.activeCourseId) ui.savedCourses.value = BUNDLED_COURSE_ID;
  ui.deleteSavedCourse.disabled = ui.savedCourses.value === BUNDLED_COURSE_ID;
  ui.courseLibraryInfo.textContent = records.length ? `この端末に ${records.length} コースを登録済み` : 'この端末にはまだ登録コースがありません';
}

function activateGeneratedCourse(generated, sourceBrief, courseId) {
  courseHoles = generated.holes;
  treesByHole = generated.trees;
  state.courseTitle = generated.title;
  state.activeCourseId = courseId;
  state.activeCourseSource = cloneCourseData(sourceBrief);
  state.practiceHoleIndex = 0;
  setPracticeHoleOptions();
  resetScorecard();
  loadHole(0, false);
  setLayoutEditorAvailability();
}

function activateBundledCourse() {
  courseHoles = bundledHoles;
  treesByHole = bundledTreesByHole;
  state.courseTitle = '福岡・丘陵モデルコース';
  state.activeCourseId = BUNDLED_COURSE_ID;
  state.activeCourseSource = null;
  state.practiceHoleIndex = 0;
  setPracticeHoleOptions();
  resetScorecard();
  loadHole(0, false);
  setLayoutEditorAvailability();
}

async function saveActiveCourseSnapshot() {
  if (state.activeCourseId === BUNDLED_COURSE_ID || !state.activeCourseSource) return;
  const previous = await databaseRead('courses', state.activeCourseId);
  await databaseWrite('courses', {
    ...previous,
    id: state.activeCourseId,
    title: state.courseTitle,
    sourceBrief: cloneCourseData(state.activeCourseSource),
    layout: { holes: cloneCourseData(courseHoles) },
    generatorVersion: COURSE_BRIEF_VERSION,
    createdAt: previous?.createdAt ?? new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
  await refreshCourseLibrary();
}

function queueActiveCourseSave() {
  if (state.activeCourseId === BUNDLED_COURSE_ID) return;
  window.clearTimeout(coursePersistTimer);
  coursePersistTimer = window.setTimeout(() => {
    saveActiveCourseSnapshot().catch(error => { ui.courseLibraryInfo.textContent = `保存できませんでした: ${error.message}`; });
  }, 350);
}

async function registerImportedCourse(brief) {
  const courseId = courseIdForBrief(brief);
  state.activeCourseId = courseId;
  state.activeCourseSource = cloneCourseData(brief);
  await saveActiveCourseSnapshot();
  await setActiveCourseId(courseId);
  if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
  await refreshCourseLibrary();
}

async function loadRegisteredCourse(courseId) {
  if (courseId === BUNDLED_COURSE_ID) {
    activateBundledCourse();
    await setActiveCourseId(BUNDLED_COURSE_ID);
    await refreshCourseLibrary();
    setMessage('同梱のモデルコースを読み込みました。');
    return;
  }
  const record = await databaseRead('courses', courseId);
  if (!record) throw new Error('選択したコースが見つかりません。');
  // 保存済みの描画結果ではなく諸元を元に再生成する。これにより旧版が
  // 置いていた仮バンカーを読み込まず、編集済み layout は sourceBrief 側から復元する。
  const generated = buildCourseFromBrief(record.sourceBrief);
  activateGeneratedCourse(generated, record.sourceBrief, record.id);
  await setActiveCourseId(record.id);
  await refreshCourseLibrary();
  setMessage(`「${state.courseTitle}」を端末から読み込みました。`);
  updateUI(); drawCourse();
}

async function initializeCourseLibrary() {
  try {
    const active = await databaseRead('settings', 'activeCourseId');
    if (active?.value && active.value !== BUNDLED_COURSE_ID) await loadRegisteredCourse(active.value);
    else { await setActiveCourseId(BUNDLED_COURSE_ID); await refreshCourseLibrary(); }
  } catch (error) {
    ui.courseLibraryInfo.textContent = `端末内コースを読み込めませんでした: ${error.message}`;
  }
  try { await refreshRoundResume(); }
  catch (error) { ui.roundResumeInfo.textContent = `保存済みラウンドを読み込めませんでした: ${error.message}`; }
}

function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
function yards(meters) { return Math.max(0, Math.round(meters * 1.094)); }
function onGreen(p = state.ball) {
  const rx = world.green.radiusX ?? world.green.r, ry = world.green.radiusY ?? world.green.r, rotation = world.green.rotation ?? 0;
  const dx = p.x - world.green.x, dy = p.y - world.green.y, cos = Math.cos(rotation), sin = Math.sin(rotation);
  const localX = dx * cos + dy * sin, localY = -dx * sin + dy * cos;
  return localX ** 2 / (rx * rx) + localY ** 2 / (ry * ry) < 1;
}
function showScreen(name) {
  ui.playScreen.hidden = name !== 'play';
  ui.settingsScreen.hidden = name !== 'settings';
  document.body.dataset.screen = name;
  window.scrollTo(0, 0);
  requestAnimationFrame(() => { layoutCourseControls(); drawCourse(); });
}
function inHazard(point, hazard) {
  if (!hazard) return false;
  const cos = Math.cos(hazard.rotation), sin = Math.sin(hazard.rotation);
  const dx = point.x - hazard.x, dy = point.y - hazard.y;
  const x = dx * cos + dy * sin, y = -dx * sin + dy * cos;
  if (hazard.shape === 'rect') return Math.abs(x) <= hazard.rx && Math.abs(y) <= hazard.ry;
  return x * x / (hazard.rx * hazard.rx) + y * y / (hazard.ry * hazard.ry) <= 1;
}
function traceHazard(context, p, rx, ry, rotation, shape) {
  if (shape !== 'rect') return context.ellipse(p.x, p.y, rx, ry, rotation, 0, Math.PI * 2);
  const cos = Math.cos(rotation), sin = Math.sin(rotation);
  [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([u, v], index) => context[index ? 'lineTo' : 'moveTo'](p.x + u * rx * cos - v * ry * sin, p.y + u * rx * sin + v * ry * cos));
  context.closePath();
}

// 弾道の高さと木の高さ帯を照合する。低い球は葉の下を、高い球は樹冠の上を通れる。
function treeCollisionAt(point, height) {
  for (const tree of activeTrees()) {
    const radialDistance = Math.hypot(point.x - tree.x, point.y - tree.y);
    if (radialDistance <= tree.trunkRadius && height <= tree.trunkHeight) return { tree, part: 'trunk' };
    if (radialDistance <= tree.canopyRadius && height >= tree.canopyBase && height <= tree.canopyTop) return { tree, part: 'canopy' };
  }
  return null;
}

// フレーム間を細かく刻み、速いショットでも細い幹をすり抜けないようにする。
function treeCollisionAlong(start, end, startHeight, endHeight) {
  const steps = Math.max(1, Math.ceil(dist(start, end) / .55));
  for (let index = 1; index <= steps; index += 1) {
    const ratio = index / steps;
    const point = { x: start.x + (end.x - start.x) * ratio, y: start.y + (end.y - start.y) * ratio };
    const height = startHeight + (endHeight - startHeight) * ratio;
    const hit = treeCollisionAt(point, height);
    if (hit) return { ...hit, point, height };
  }
  return null;
}

// ティーショットやフェアウェイでは、ピンへの直線ではなく、次に進む主経路を
// 正面に置く。直角ドッグレッグでもゼロ度が「今打つ方向」になる。
function courseForwardTarget(origin) {
  const nodes = currentHole().routeNodes;
  if (!nodes?.length || onGreen(origin)) return world.pin;
  const total = routeLength(nodes);
  const anchor = routeAnchorForPoint(nodes, origin);
  // 次の一打を優先するため、進行方向を読むには約55m先を見る。
  const ahead = Math.min(1, anchor.progress + 55 / Math.max(1, total));
  const point = routePointAt(nodes, ahead);
  return Math.hypot(point.x - origin.x, point.y - origin.y) < 2 ? world.pin : point;
}

function wrapAim(value) { return ((value + 180) % 360 + 360) % 360 - 180; }
function totalAim() { return wrapAim(state.coarseAim + Number(ui.aim.value)); }

// 次打の初期姿勢は、現在地からピンへ真っすぐ向ける。
// ドッグレッグを刻むなどの戦略的な向き変更は、この後ユーザーが決める。
function aimAtPin() {
  const base = cameraView(false);
  const dx = world.pin.x - state.ball.x, dy = world.pin.y - state.ball.y;
  const length = Math.hypot(dx, dy) || 1;
  const forward = { x: dx / length, y: dy / length };
  const angle = Math.atan2(forward.x * base.right.x + forward.y * base.right.y, forward.x * base.forward.x + forward.y * base.forward.y) * 180 / Math.PI;
  state.coarseAim = wrapAim(angle);
  ui.aim.value = '0';
}

// 狙い（Yaw）を先に水平座標へ適用し、その後に目線高さの投影を行う。
// includeAim=false はショット計算用の、主経路そのままの基準方向。
function cameraView(includeAim = true) {
  // 停止中は必ずボールを視点の原点にする。飛球中だけカメラアンカーで追う。
  const trackingFlight = (state.animating || state.awaitingNextPoint) && state.cameraAnchor;
  const heldFlightView = trackingFlight ? state.flightView : null;
  const origin = trackingFlight ? state.cameraAnchor : state.ball;
  const target = trackingFlight ? world.pin : courseForwardTarget(origin);
  const dx = target.x - origin.x;
  const dy = target.y - origin.y;
  const rawRemaining = Math.hypot(dx, dy);
  const remaining = Math.max(.01, rawRemaining);
  // カップイン直後は方向がゼロになるため、コースの前方を仮の視線にする。
  const baseForward = rawRemaining < .01 ? { x: 0, y: 1 } : { x: dx / remaining, y: dy / remaining };
  const baseRight = { x: baseForward.y, y: -baseForward.x };
  // 大きな方位だけが背景／カメラを回す。微調整はショットのターゲット線にだけ反映する。
  const cameraAngle = trackingFlight || !includeAim ? 0 : state.coarseAim * Math.PI / 180;
  const aimedForward = { x: baseForward.x * Math.cos(cameraAngle) + baseRight.x * Math.sin(cameraAngle), y: baseForward.y * Math.cos(cameraAngle) + baseRight.y * Math.sin(cameraAngle) };
  // 飛球表示ではピンを追って向きを変えず、打つ直前にユーザーが決めた景色を保つ。
  const forward = heldFlightView ? heldFlightView.forward : aimedForward;
  const right = heldFlightView ? heldFlightView.right : { x: forward.y, y: -forward.x };
  // 画面上の支点はボールだが、仮想カメラはその少し後方に置く。狙いを回すと
  // このカメラ位置がボールを中心に移動するため、低い目線でも自然な見回しになる。
  const eyeBack = 4 + Math.max(0, Math.min(2, state.viewHeight)) * 2.5;
  const eye = { x: origin.x - forward.x * eyeBack, y: origin.y - forward.y * eyeBack, back: eyeBack };
  // 視線は次の区間へ向けても、ズーム量はピンまでの距離を基準にする。
  // そうしないと、55m先を向く長いホールで急に寄りすぎてしまう。
  const scaleDistance = trackingFlight ? remaining : Math.max(remaining, Math.min(160, dist(origin, world.pin)));
  const computedScale = scaleDistance > 125 ? 2.8 : scaleDistance > 55 ? 2.8 + (125 - scaleDistance) * .029 : 4.83 + (55 - scaleDistance) * .072;
  const scale = heldFlightView ? heldFlightView.scale : computedScale;
  return { forward, right, scale, origin, eye };
}
function project(point, view = cameraView()) {
  const dx = point.x - view.origin.x;
  const dy = point.y - view.origin.y;
  return {
    x: canvas.width / 2 + (dx * view.right.x + dy * view.right.y) * view.scale,
    y: canvas.height - 42 - (dx * view.forward.x + dy * view.forward.y) * view.scale,
  };
}
function map(x, y) { return project({ x, y }); }

// 描画に使うフェアウェイ多角形と同じ輪郭で、ライも判定する。
// 経路を曲げたホールでは旧来の直線的な world.w / world.h 判定では一致しない。
function pointInPolygon(point, polygon) {
  let inside = false;
  for (let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index++) {
    const current = polygon[index], before = polygon[previous];
    const crosses = (current.y > point.y) !== (before.y > point.y)
      && point.x < (before.x - current.x) * (point.y - current.y) / (before.y - current.y) + current.x;
    if (crosses) inside = !inside;
  }
  return inside;
}

function lieFor(p = state.ball) {
  if (onGreen(p)) return 'グリーン';
  if (hazards.bunkers.some(bunker => inHazard(p, bunker))) return 'バンカー';
  if (hazards.waters.some(water => inHazard(p, water))) return '池';
  if (dist(p, currentHole().tee) < 18) return 'ティー';
  const nodes = currentHole().routeNodes;
  if (nodes?.length >= 2) return routeSurfaceAt(nodes, p);
  if (pointInPolygon(p, fairwayOutline())) return 'フェアウェイ';
  if (pointInPolygon(p, fairwayOutline(1))) return 'ファーストカット';
  return 'ラフ';
}

function lieStatusLabel(point = state.ball) {
  const lie = lieFor(point);
  if (lie !== 'ラフ' && lie !== 'ファーストカット') return lie;
  const nodes = currentHole().routeNodes;
  const side = nodes?.length >= 2 ? routeSideForPoint(nodes, point) : null;
  return side ? `${side}${lie}` : lie;
}

function caddieLieComment(stage, point = state.ball) {
  const lie = lieFor(point);
  const detail = {
    'ティー': 'ティーです。',
    'フェアウェイ': 'フェアウェイです。',
    'ファーストカット': `${lieStatusLabel(point)}です。フェアウェイより少し芝が絡みます。`,
    'ラフ': `${lieStatusLabel(point)}です。芝の抵抗を見ましょう。`,
    'バンカー': 'バンカーです。まず脱出を優先しましょう。',
    '池': '池です。救済地点を確認しましょう。',
    'グリーン': 'グリーンです。ラインを読みましょう。',
  }[lie];
  return `${stage}：${detail}`;
}

function lieMultiplier(lie, club) {
  if (lie === 'ファーストカット') return .9;
  if (lie === 'ラフ') return .78;
  if (lie === 'バンカー') return .48;
  if (lie === 'グリーン' && club !== 'putter') return .5;
  return 1;
}

// 距離表は40m/sを基準にする。実測値に寄せた緩やかな係数で、怪物級の速度も扱える。
function headSpeedFactor() { return Math.max(.55, Math.min(1.65, 1 + (state.headSpeed - 40) * .03)); }
function flightApex(plan) {
  if (plan.club === 'putter') return 0;
  const loft = clubLofts[plan.club] ?? 30;
  const speedEffect = .82 + headSpeedFactor() * .18;
  // 距離の短い高ロフトでも十分に上がるよう、ロフトを到達高へ強く反映する。
  // これにより、短いウェッジは木の下を抜く／上を越す判断に使える。
  return Math.min(38, Math.max(3, plan.range * (.09 + loft / 180) * speedEffect * (plan.apexMultiplier ?? 1)));
}

// キャリー後のランは、低ロフトほど前へ進み、高ロフトほどその場に止まる簡易モデル。
// ラフやバンカーでは芝・砂に食われ、風は着地した球には作用させない。
function landingRollDistance(club, range, lie) {
  if (club === 'putter') return 0;
  const loft = clubLofts[club] ?? 45;
  const lowLoft = Math.max(0, Math.min(1, (60 - loft) / 50));
  const surfaceFactor = { 'ティー': .82, 'フェアウェイ': .95, 'ファーストカット': .72, 'ラフ': .38, 'バンカー': .12, 'グリーン': .5 }[lie] ?? .8;
  const ratio = .01 + .12 * lowLoft * lowLoft;
  return Math.max(.25, Math.min(28, range * ratio * surfaceFactor));
}

// 振り幅を抑えて加速できる帯だけ、フェースに球を強く乗せられる。
// 小さすぎる振り幅は速度不足、大きすぎる振り幅はミート率低下として扱う。
function compactImpactQuality(power) {
  const buildUp = Math.max(0, Math.min(1, (power - .55) / .27));
  const overswingPenalty = power <= .82 ? 1 : Math.max(.22, 1 - (power - .82) / .18 * .78);
  return buildUp * overswingPenalty;
}

// ウェッジのスピンは「ロフト」だけでなく、フェースに球を強く乗せられたかで決める。
// 軽いショットや短く持ったショット、振り上げすぎたショットでは効きにくい。
function wedgeBackspin(club, power, gripFactor, lie) {
  const loft = clubLofts[club] ?? 0;
  if (loft < 46) return 0;
  const wedgeFactor = Math.max(0, Math.min(1, (loft - 43) / 17));
  const impactQuality = compactImpactQuality(power);
  const impactSpeed = state.headSpeed * (.72 + power * .35) * gripFactor * impactQuality;
  const crispStrike = Math.max(0, Math.min(1, (impactSpeed - 28) / 7));
  const contact = lie === 'フェアウェイ' || lie === 'ティー' ? 1 : lie === 'ファーストカット' ? .7 : lie === 'ラフ' ? .28 : lie === 'バンカー' ? .16 : .5;
  return wedgeFactor * Math.pow(crispStrike, 1.2) * impactQuality * contact;
}

// 狙い線、弾道、停止地点で必ず同じ計算を使う。
function shotPlan(impact = { launchError: 0, spinAxis: 0, powerMultiplier: 1, apexMultiplier: 1 }) {
  const lie = lieFor();
  const club = ui.club.value;
  const directDriver = directDriverAdjustment(lie, club);
  const angle = (totalAim() + impact.launchError) * Math.PI / 180;
  // 弾道は主経路に対する狙いを一度だけ回す。表示カメラのパン分は含めない。
  const view = cameraView(0);
  const power = Number(ui.power.value) / 100;
  // 短く持つほど有効な回転半径とヘッドスピードを下げ、微妙な距離を作れる。
  const gripFactor = 1 - Number(ui.grip.value) / 100 * .68;
  const direction = {
    x: view.forward.x * Math.cos(angle) + view.right.x * Math.sin(angle),
    y: view.forward.y * Math.cos(angle) + view.right.y * Math.sin(angle),
  };
  const normalRange = clubs[club] * headSpeedFactor() * power * gripFactor * lieMultiplier(lie, club) * directDriver.carryFactor * (impact.powerMultiplier ?? 1);
  // パットは 50% を平坦時の基準タッチにする。強い側は少なくとも
  // 20m（約22yd）まで伸ばし、長いパットでは残り距離の2倍まで打てる。
  // 前半は細かく、後半だけ伸びを強めるため、基準タッチ付近を調整しやすい。
  const range = lie === 'グリーン' && club === 'putter'
    ? putterRange(dist(state.ball, world.pin), power) * gripFactor * (impact.powerMultiplier ?? 1)
    : normalRange;
  // フェース向きと軌道との差（スピン軸）が大きいほど、飛行中に横へ曲がる。
  const shapeFactor = club === 'putter' ? 0 : Math.max(.42, Math.min(.98, clubs[club] / 205));
  const curve = range * impact.spinAxis / 65 * shapeFactor;
  const side = { x: direction.y, y: -direction.x };
  // パターは地面を転がるため風の影響を受けない。短いアプローチも滞空時間が短く、影響を小さくする。
  const windFactor = club === 'putter' ? 0 : 1.45 * Math.pow(Math.min(range, 220) / 220, 1.35);
  const landing = {
    x: state.ball.x + direction.x * range + side.x * curve + state.wind.x * windFactor,
    y: state.ball.y + direction.y * range + side.y * curve + state.wind.y * windFactor,
  };
  const rollDistance = landingRollDistance(club, range, lie);
  const backspin = wedgeBackspin(club, power, gripFactor, lie);
  const stop = { x: landing.x + direction.x * rollDistance, y: landing.y + direction.y * rollDistance };
  return { lie, club, range, direction, landing, stop, rollDistance, backspin, curve, impact, directDriver, apexMultiplier: impact.apexMultiplier ?? 1 };
}

function normalize(vector) {
  const length = Math.hypot(vector.x, vector.y) || 1;
  return { x: vector.x / length, y: vector.y / length };
}

function putterRange(remaining, power) {
  const ratio = Math.max(0, Math.min(1, power));
  if (ratio <= .5) return remaining * ratio * 2;
  const maxRange = Math.max(clubs.putter, remaining * 2);
  const upper = ratio - .5;
  // 50% で remaining、傾きも連続したまま 100% で maxRange へ届く。
  return remaining + remaining * 2 * upper + 4 * (maxRange - remaining * 2) * upper * upper;
}

function nextRandom() { state.seed = (state.seed * 9301 + 49297) % 233280; return state.seed / 233280; }
const shotShapePresets = {
  straight: { face: 0, path: 0 },
  draw: { face: 2.5, path: 5.5 },
  fade: { face: -2.5, path: -5.5 },
  hook: { face: 5, path: 12 },
  slice: { face: -5, path: -12 },
};
function impactForShot() {
  const isPutt = ui.club.value === 'putter';
  const preset = isPutt ? shotShapePresets.straight : shotShapePresets[ui.shotShape.value];
  const manual = state.swingResult ?? { impactOffset: 0, accuracyPenalty: 1, contact: 'sweet', powerMultiplier: 1, apexMultiplier: 1 };
  state.swingResult = null;
  // ずれはランダムではなく、インパクト位置とトップの大きさから決まる。
  // 大きいトップほど同じずれが大きな打ち出し・曲がりにつながる。
  const impactError = manual.impactOffset * manual.accuracyPenalty;
  const face = preset.face + impactError * 6;
  const path = preset.path + impactError * 10;
  return {
    shape: isPutt ? 'straight' : ui.shotShape.value,
    face, path,
    launchError: face * .75 + path * .25,
    spinAxis: isPutt ? 0 : face - path,
    powerMultiplier: manual.powerMultiplier,
    apexMultiplier: manual.apexMultiplier,
    contact: manual.contact,
    summary: manual.summary,
  };
}

// グリーンの傾きは 1 ステップ = 1.2 %。初期値 (右 2 / 奥 1) でも
// 合成 2.7 % 程度に収め、パット面として読める範囲にする。
const GREEN_SLOPE_PER_STEP = .012;
// 物理的なカップ半径に近い、ゲーム上の中心許容。1.8m の「OK距離」を
// カップイン扱いにしないため、アプローチとパットで共通に使う。
// カップ半径からボール半径を引いた、ボール中心が通れる概ねの範囲。
// 見た目に外れている球を吸い込まないよう、演出上も余裕を持たせすぎない。
const CUP_CAPTURE_RADIUS = .04;
const CUP_CAPTURE_MAX_SPEED = .85;
// 本当にカップ際だけを自動タップインにする。短いパットも基本は自分で打つ。
const TAP_IN_DISTANCE = .10;
// 局所起伏の値は形状の強さで、実際の高低差は最大でも数 cm にする。
const GREEN_FEATURE_HEIGHT_SCALE = .10;

// 中央の傾斜に、マウンド（正）と受け（負）を重ねる簡易的な高さマップ。
// 座標はグリーン中心からのメートル、height は相対的な高さの強さ。
const greenFeatures = [
  { x: -5.5, y: -1.5, radius: 4.8, height: .78 },
  { x: 5.2, y: 4.8, radius: 5.4, height: -.66 },
  { x: .5, y: -8.2, radius: 6.8, height: .34 },
];

function greenHeight(point) {
  const x = point.x - world.green.x, y = point.y - world.green.y;
  let height = -(state.slopeX * x + state.slopeY * y) * GREEN_SLOPE_PER_STEP;
  for (const feature of greenFeatures) {
    const dx = x - feature.x, dy = y - feature.y;
    height += feature.height * GREEN_FEATURE_HEIGHT_SCALE * (state.undulation / 2) * Math.exp(-(dx * dx + dy * dy) / (2 * feature.radius * feature.radius));
  }
  return height;
}

// 高さマップの勾配から、ボールを引く「下り」のベクトルを導く。
function greenDownhillForce(point) {
  const x = point.x - world.green.x, y = point.y - world.green.y;
  const force = { x: state.slopeX * GREEN_SLOPE_PER_STEP, y: state.slopeY * GREEN_SLOPE_PER_STEP };
  for (const feature of greenFeatures) {
    const dx = x - feature.x, dy = y - feature.y;
    const falloff = Math.exp(-(dx * dx + dy * dy) / (2 * feature.radius * feature.radius));
    const factor = feature.height * GREEN_FEATURE_HEIGHT_SCALE * (state.undulation / 2) * falloff / (feature.radius * feature.radius);
    force.x += dx * factor;
    force.y += dy * factor;
  }
  return force;
}
function segmentDistance(start, end, point) {
  const dx = end.x - start.x, dy = end.y - start.y;
  const lengthSq = dx * dx + dy * dy;
  if (lengthSq === 0) return dist(start, point);
  const t = Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSq));
  return Math.hypot(start.x + dx * t - point.x, start.y + dy * t - point.y);
}

function finishTapInIfEligible() {
  if (!onGreen() || state.cupIn || dist(state.ball, world.pin) >= TAP_IN_DISTANCE) return false;
  const start = { ...state.ball };
  state.ball = { ...world.pin };
  state.cupIn = true;
  // タップインは得点処理だけで、実際のカップイン用アニメーションは再生しない。
  state.cupCelebrationStart = 0;
  state.cameraAnchor = null;
  state.animating = false;
  state.puttRolling = false;
  state.approachRolling = false;
  state.groundRolling = false;
  state.puttTrail = [];
  state.approachTrail = [];
  state.groundTrail = [];
  state.strokes += 1;
  if (!Array.isArray(state.shotHistory[state.holeIndex])) state.shotHistory[state.holeIndex] = [];
  state.shotHistory[state.holeIndex].push({ holeIndex: state.holeIndex, number: state.strokes, club: 'putter', lieBefore: 'グリーン', start, landing: { ...world.pin }, stop: { ...world.pin }, lieAfter: 'グリーン', tapIn: true });
  recordHoleScore();
  setMessage('タップインしました（+1打）。');
  updateUI(); drawCourse();
  return true;
}

// 数値が大きいほど速いグリーン。速いほど転がり抵抗は小さくなる。
function puttRollingDeceleration() {
  return 1.27 - (state.greenSpeed - 1) * .22;
}

// 芝が寝る向きなら順目、逆なら逆目。抵抗差が距離感に効く。
function puttRollingResistance(direction) {
  const grain = normalize(state.grain);
  const alignment = direction.x * grain.x + direction.y * grain.y;
  return puttRollingDeceleration() * (1 - alignment * .22);
}

// パットの結果は入力・傾斜・芝目が決まった時点で一意に定まる。
// 表示中に初めてカップインを決めると、外れて見える球をカップへ移してしまうため、
// 本番と同じ転がりモデルを細かい固定刻みで先読みする。
function predictPuttCupIn(start, initialVelocity, fallbackDirection) {
  let position = { ...start }, velocity = { ...initialVelocity };
  const step = .008;
  for (let elapsed = 0; elapsed < 8; elapsed += step) {
    const previous = { ...position };
    const downhill = greenDownhillForce(position);
    velocity.x += downhill.x * step;
    velocity.y += downhill.y * step;
    const speedBeforeFriction = Math.hypot(velocity.x, velocity.y);
    const direction = speedBeforeFriction ? { x: velocity.x / speedBeforeFriction, y: velocity.y / speedBeforeFriction } : fallbackDirection;
    const speed = Math.max(0, speedBeforeFriction - puttRollingResistance(direction) * step);
    if (speedBeforeFriction > 0) {
      velocity.x = velocity.x / speedBeforeFriction * speed;
      velocity.y = velocity.y / speedBeforeFriction * speed;
    }
    position.x += velocity.x * step;
    position.y += velocity.y * step;
    if (segmentDistance(previous, position, world.pin) < CUP_CAPTURE_RADIUS) return speed < CUP_CAPTURE_MAX_SPEED;
    if (speed <= .07) return false;
  }
  return false;
}

// 表示と物理の基準を共通にする。視線（ボール→ピン）に対して、
// 芝目が前なら順目、手前へ向くなら逆目として読ませる。
function greenRead(view = cameraView()) {
  const downhillForce = greenDownhillForce(view.origin);
  const slopeLength = Math.hypot(downhillForce.x, downhillForce.y);
  const downhill = normalize(downhillForce);
  const slopeForward = downhill.x * view.forward.x + downhill.y * view.forward.y;
  const slopeRight = downhill.x * view.right.x + downhill.y * view.right.y;
  let slopeText = 'ほぼ平坦';
  if (slopeLength > .008) {
    const side = Math.abs(slopeRight) > .35 ? (slopeRight > 0 ? '右' : '左') : '';
    const depth = Math.abs(slopeForward) > .35 ? (slopeForward > 0 ? '奥' : '手前') : '';
    slopeText = `${side}${depth || (slopeRight > 0 ? '右' : '左')}へ下り`;
  }
  const grainLength = Math.hypot(state.grain.x, state.grain.y);
  const grain = normalize(state.grain);
  const grainAlignment = grain.x * view.forward.x + grain.y * view.forward.y;
  const grainText = grainLength < .15 ? '芝目なし' : grainAlignment > .35 ? '順目・速い' : grainAlignment < -.35 ? '逆目・重い' : '横目';
  return { downhill, slopeText, grainAlignment, grainText };
}

function puttingViewProfile() {
  const profiles = [
    // 地面すれすれでは、同じ高さのボールとカップは画面上で近づく。
    { name: '低い', ballY: .81, pinY: .66, horizon: .54, perspective: .16, relief: 1.7 },
    { name: '標準', ballY: .81, pinY: .34, horizon: .12, perspective: .45, relief: 1 },
    { name: '高い', ballY: .81, pinY: .22, horizon: .06, perspective: 1.12, relief: .55 },
  ];
  const height = Math.max(0, Math.min(2, state.viewHeight));
  const lower = Math.floor(height), upper = Math.min(2, lower + 1), ratio = height - lower;
  const from = profiles[lower], to = profiles[upper];
  const between = (key) => from[key] + (to[key] - from[key]) * ratio;
  const name = height < .05 ? '低い' : height > 1.95 ? '高い' : Math.abs(height - 1) < .05 ? '標準' : height < 1 ? '低め' : '高め';
  return { name, ballY: between('ballY'), pinY: between('pinY'), horizon: between('horizon'), perspective: between('perspective'), relief: between('relief') };
}

function windText() {
  const strength = Math.hypot(state.wind.x, state.wind.y);
  if (strength < .05) return '風なし';
  // 風はコース上で固定し、表示だけを現在の狙い／視点基準へ変換する。
  const view = cameraView();
  const x = state.wind.x * view.right.x + state.wind.y * view.right.y;
  const y = state.wind.x * view.forward.x + state.wind.y * view.forward.y;
  const dirs = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'];
  const index = (Math.round(Math.atan2(x, y) / (Math.PI / 4)) + 8) % 8;
  return `${dirs[index]} ${strength.toFixed(1)} m/s`;
}
function setMessage(text) { ui.message.textContent = text; }

function renderSwing(feedback) {
  ui.swingMarker.style.left = `${50 + swing.position * 47}%`;
  ui.swingPanel.dataset.phase = swing.phase;
  ui.swingPanel.dataset.mode = onGreen() && ui.club.value === 'putter' ? 'putt' : 'swing';
  if (feedback !== undefined) {
    ui.swingFeedback.textContent = feedback;
    ui.swingFeedback.hidden = !feedback;
  }
}

function stopSwingMarker() {
  if (swing.timer !== null) window.clearInterval(swing.timer);
  swing.timer = null;
}

// 段階が変わるたびに、前の更新を止めて始め直す。
function runSwingClock(update) {
  stopSwingMarker();
  swing.started = performance.now();
  swing.timer = window.setInterval(() => { update(performance.now() - swing.started); renderSwing(); }, 16);
}

function resetSwing(feedback = '') {
  stopSwingMarker();
  swing.phase = 'ready'; swing.position = 0; swing.top = null; swing.puttStrength = null; swing.progress = 0;
  renderSwing(feedback);
}

function finalizeFullSwingInput() {
  const impactOffset = swing.position;
  const top = swing.top ?? .8;
  // 大きく振りかぶるほど速く振れる一方で、芯の許容帯は狭くなる。
  const sweetSpot = .16 - top * .07;
  const perfectSpot = Math.min(PERFECT_IMPACT_SPOT, sweetSpot);
  const outsideSweetSpot = Math.max(0, Math.abs(impactOffset) - sweetSpot);
  const missSeverity = outsideSweetSpot / (1 - sweetSpot);
  const contact = missSeverity > 0 ? 'miss' : Math.abs(impactOffset) <= perfectSpot ? 'perfect' : 'sweet';
  // セーフゾーンは方向・飛距離の減衰を防ぐだけ。最大5%の真芯ボーナスは
  // 中央±2.5%のごく狭い帯に限定する。
  const impactMultiplier = contact === 'perfect'
    ? 1 + .05 * (1 - Math.abs(impactOffset) / perfectSpot)
    : contact === 'sweet'
      ? 1
    : Math.max(.5, 1 - missSeverity * (.32 + top * .18));
  const accuracyPenalty = 1 + top * .9;
  const apexMultiplier = contact === 'miss' ? Math.max(.68, 1 - missSeverity * .3) : 1;
  const contactText = contact === 'perfect' ? '真芯！' : contact === 'sweet' ? '芯で捉えました' : 'インパクトがずれました';
  const topText = `トップ ${Math.round(top * 100)}%`;
  return {
    impactOffset, contact, accuracyPenalty, powerMultiplier: impactMultiplier, apexMultiplier,
    summary: `${contactText} ／ ${topText}`,
  };
}

function finalizePuttInput() {
  const impactOffset = swing.position;
  const touch = swing.puttStrength ?? .5;
  const safeSpot = .1;
  const perfectSpot = PERFECT_IMPACT_SPOT;
  const missSeverity = Math.max(0, Math.abs(impactOffset) - safeSpot) / (1 - safeSpot);
  const contact = missSeverity > 0 ? 'miss' : Math.abs(impactOffset) <= perfectSpot ? 'perfect' : 'sweet';
  // 平坦でピンまで届く 50% を基準に、タッチは振り幅と線形に結ぶ。
  // インパクトは方向・距離のわずかな補正だけに留め、パットの読みを残す。
  const impactMultiplier = contact === 'perfect'
    ? 1.02
    : contact === 'sweet'
      ? 1
      : Math.max(.72, 1 - missSeverity * .28);
  const contactText = contact === 'perfect' ? '真芯！' : contact === 'sweet' ? '芯で捉えました' : 'インパクトがずれました';
  return {
    impactOffset, contact, accuracyPenalty: 1, powerMultiplier: impactMultiplier, apexMultiplier: 1,
    summary: `${contactText} ／ タッチ ${Math.round(touch * 100)}%`,
  };
}

const swingBlocked = () => state.animating || state.cupIn || state.awaitingNextPoint;

function startBackswing() {
  if (swingBlocked() || swing.phase !== 'ready') return;
  const putting = onGreen() && ui.club.value === 'putter';
  swing.phase = putting ? 'putt-strength' : 'top';
  swing.position = 0;
  renderSwing('');
  runSwingClock((held) => {
    const amount = Math.max(.05, Math.min(1, held / (putting ? PUTT_BACKSWING_MS : BACKSWING_MS)));
    if (putting) { swing.puttStrength = amount; swing.position = -amount; }
    else { swing.top = amount; swing.position = amount * .8; }
    ui.power.value = String(Math.max(5, Math.round(amount * 100)));
  });
}

// ボタンを離した時。ここから DOWNSWING_MS でマーカーが中央に届く。
function releaseBackswing() {
  if (swing.phase !== 'top' && swing.phase !== 'putt-strength') return;
  const putting = swing.phase === 'putt-strength';
  const held = performance.now() - swing.started;
  const amount = Math.max(.05, Math.min(1, held / (putting ? PUTT_BACKSWING_MS : BACKSWING_MS)));
  if (putting) swing.puttStrength = amount; else swing.top = amount;
  ui.power.value = String(Math.max(5, Math.round(amount * 100)));
  swing.phase = putting ? 'putt-impact' : 'impact';
  swing.progress = 0;
  const speed = putting ? PUTT_MARKER_SPEED : SWING_SPEED;
  const sign = putting ? -1 : 1;
  const near = TRUE_SCALE_MS / 1000 * speed;
  const start = Math.max(near + .05, amount * (putting ? 1 : .8));
  runSwingClock((elapsed) => {
    const left = DOWNSWING_MS - elapsed;
    swing.progress = elapsed / DOWNSWING_MS;
    swing.position = sign * Math.max(-1, left <= TRUE_SCALE_MS
      ? left / 1000 * speed
      : near + (start - near) * (left - TRUE_SCALE_MS) / (DOWNSWING_MS - TRUE_SCALE_MS));
    if (elapsed > NO_IMPACT_MS) {
      resetSwing('インパクトが入力されませんでした');
      setMessage('打っていません。もう一度、長押しから始めてください。');
      updateUI(); drawCourse();
    }
  });
  updateUI(); drawCourse();
}

function pressImpact() {
  if (swingBlocked() || (swing.phase !== 'impact' && swing.phase !== 'putt-impact')) return;
  const putting = swing.phase === 'putt-impact';
  // ずれは画面の更新ではなく、押した瞬間の時刻で判定する。
  const left = DOWNSWING_MS - (performance.now() - swing.started);
  swing.position = (putting ? -1 : 1) * Math.max(-1, Math.min(1, left / 1000 * (putting ? PUTT_MARKER_SPEED : SWING_SPEED)));
  const result = putting ? finalizePuttInput() : finalizeFullSwingInput();
  state.swingResult = result;
  stopSwingMarker();
  swing.phase = 'ready'; swing.position = 0; swing.top = null; swing.puttStrength = null; swing.progress = 0;
  renderSwing(result.summary);
  hit();
}

// Space とスイングボタンの両方から使う。押す: 振り上げ／インパクト、離す: 切り返し。
function swingPressed() {
  if (swing.phase === 'ready') startBackswing(); else pressImpact();
}

// 公式ラウンドではホールごとに、方角と強さの両方を抽選する。
function randomizeOfficialWind() {
  const angle = nextRandom() * Math.PI * 2;
  // 無風にはせず、読める範囲の 1.2〜6.0 m/s にする。
  const strength = 1.2 + nextRandom() * 4.8;
  state.wind = { x: Math.sin(angle) * strength, y: Math.cos(angle) * strength };
}

// 練習の「右から」はボールを左へ流す風。方向は常に現在のピン方向基準。
function applyPracticeWind() {
  const strength = { calm: 0, light: 2.2, strong: 5.8 }[ui.practiceWindStrength.value] ?? 0;
  const view = cameraView();
  const direction = ui.practiceWindDirection.value;
  const vector = direction === 'against' ? { x: -view.forward.x, y: -view.forward.y }
    : direction === 'following' ? view.forward
      : direction === 'fromRight' ? { x: -view.right.x, y: -view.right.y }
        : view.right;
  state.wind = { x: vector.x * strength, y: vector.y * strength };
}

function currentHole() { return courseHoles[state.holeIndex]; }
function activeTrees() { return treesByHole[state.holeIndex] ?? []; }
// 上部パネルは情報量で高さが変わるため、実測した下端を縦スライダーの
// 上限に使う。残りの縦幅だけをゲージに渡すので、重ならず短くもならない。
function layoutCourseControls() {
  if (ui.courseStage.offsetParent === null) return;
  const stage = ui.courseStage.getBoundingClientRect();
  const topControls = ui.courseTopControls.getBoundingClientRect();
  // グリーン読みに切り替わった時は凡例の下から始め、目線ゲージとも重ねない。
  const greenKeyBottom = ui.greenKey.hidden ? 0 : ui.greenKey.getBoundingClientRect().bottom;
  const topControlsBottom = Math.max(0, topControls.bottom - stage.top, greenKeyBottom - stage.top);
  ui.courseStage.style.setProperty('--top-controls-bottom', `${topControlsBottom}px`);
}
function updateRoundModeControls() {
  const practice = ui.roundMode.value === 'practice';
  ui.practiceHole.hidden = !practice;
  ui.practiceHoleLabel.hidden = !practice;
  ui.practiceWindControls.hidden = !practice;
}
function startSelectedRound() {
  state.roundMode = ui.roundMode.value;
  state.practiceHoleIndex = Number(ui.practiceHole.value);
  resetScorecard();
  const holeIndex = state.roundMode === 'practice' ? state.practiceHoleIndex : 0;
  if (state.roundMode === 'official') randomizeOfficialWind();
  loadHole(holeIndex, false);
  if (state.roundMode === 'practice') applyPracticeWind();
  beginNewRoundRecord();
  setMessage(state.roundMode === 'practice'
    ? `HOLE ${String(holeIndex + 1).padStart(2, '0')} の練習を始めます。${windText()} に固定しました。`
    : `公式ラウンド開始。${windText()} です。ホールごとに風が変わります。`);
  updateUI(); drawCourse();
}
// フェアウェイも高さマップで持つ。傾斜は m/m、features は山（正）・谷（負）の相対高[m]。
function fairwayHeight(point) {
  const terrain = currentHole().fairway;
  let height = terrain.slopeX * point.x + terrain.slopeY * point.y;
  if (terrain.routeNodes?.length >= 2) {
    let nearest = null;
    for (let index = 1; index < terrain.routeNodes.length; index += 1) {
      const start = terrain.routeNodes[index - 1], end = terrain.routeNodes[index];
      const dx = end.x - start.x, dy = end.y - start.y, lengthSquared = dx * dx + dy * dy;
      const ratio = lengthSquared ? Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared)) : 0;
      const x = start.x + dx * ratio, y = start.y + dy * ratio, distanceSquared = (point.x - x) ** 2 + (point.y - y) ** 2;
      if (!nearest || distanceSquared < nearest.distanceSquared) nearest = { distanceSquared, z: start.z + (end.z - start.z) * ratio };
    }
    if (nearest) height += nearest.z;
  }
  for (const feature of terrain.features) {
    const dx = point.x - feature.x, dy = point.y - feature.y;
    height += feature.height * Math.exp(-(dx * dx + dy * dy) / (2 * feature.radius * feature.radius));
  }
  return height;
}

// ティーではなく地面の芝から打つ Driver は、払い打ちの難しさを持たせる。
// 足元の高さを前後・左右 1m で測る。右打ちの「左足下がり」は、狙い方向（左足側）が低い前後傾斜。
function directDriverAdjustment(lie = lieFor(), club = ui.club.value) {
  if (lie !== 'フェアウェイ' || club !== 'driver') {
    return { active: false, carryFactor: 1, accuracyFactor: 1, lieLabel: '' };
  }
  const view = cameraView();
  const point = state.ball;
  const sample = (axis, distance) => fairwayHeight({ x: point.x + axis.x * distance, y: point.y + axis.y * distance });
  const rightRise = (sample(view.right, 1) - sample(view.right, -1)) / 2;
  const forwardRise = (sample(view.forward, 1) - sample(view.forward, -1)) / 2;
  const sideTilt = Math.min(1, Math.abs(rightRise) / .12);
  const frontBackTilt = Math.min(1, Math.abs(forwardRise) / .12);
  const leftFootDown = forwardRise < -.018;
  const leftFootUp = forwardRise > .018;
  const severity = Math.min(1, sideTilt * .72 + frontBackTilt * .28);
  return {
    active: true,
    // 平坦でもティーより芯を食いにくい。傾斜が強いほどキャリーと方向性を失う。
    carryFactor: .92 - severity * .12,
    accuracyFactor: 1.55 + severity * .85,
    lieLabel: leftFootDown ? '左足下がり' : leftFootUp ? '左足上がり' : sideTilt > .2 || frontBackTilt > .2 ? '傾斜地' : '平らなライ',
  };
}

// 狙い線の鉛直断面。左右の風・曲がりを意図的に除き、「高さ」だけを判断できる図にする。
function drawTrajectoryProfile(plan) {
  const panel = ui.trajectoryPanel;
  if (onGreen()) { panel.hidden = true; return; }
  panel.hidden = false;
  const canvas = ui.trajectory, profileCtx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height, start = state.ball, direction = plan.direction;
  const pinDelta = { x: world.pin.x - start.x, y: world.pin.y - start.y };
  // 断面図は狙い線上の図なので、ピンは狙い線への投影位置に描く。
  // 横に外している場合も、到達距離との比較は分かるようにする。
  const pinDistance = pinDelta.x * direction.x + pinDelta.y * direction.y;
  const pinLateral = pinDelta.x * direction.y - pinDelta.y * direction.x;
  const pinInFront = pinDistance >= 0;
  // 狙い線に対してピンがほぼ真横なら、前後への投影距離を「ピンまでの距離」とは呼ばない。
  const pinMostlySideways = pinInFront && Math.abs(pinLateral) > Math.max(30, Math.abs(pinDistance) * 2);
  const treeProfiles = activeTrees().map(tree => {
    const dx = tree.x - start.x, dy = tree.y - start.y;
    return { tree, distance: dx * direction.x + dy * direction.y, lateral: dx * direction.y - dy * direction.x };
  }).filter(({ tree, distance, lateral }) => distance > 0 && distance <= Math.max(35, plan.range * 1.2) && Math.abs(lateral) <= tree.canopyRadius + 1.5);
  // ショットの想定距離よりピンが遠い場合も、ピンが図から消えないよう表示範囲に含める。
  const maxDistance = Math.max(35, plan.range * 1.12, pinInFront ? pinDistance * 1.06 : 0, ...treeProfiles.map(({ distance }) => distance + 7));
  const baseHeight = fairwayHeight(start);
  const groundAt = distance => fairwayHeight({ x: start.x + direction.x * distance, y: start.y + direction.y * distance }) - baseHeight;
  const groundSamples = Array.from({ length: 81 }, (_, index) => ({ distance: maxDistance * index / 80, height: groundAt(maxDistance * index / 80) }));
  const apex = flightApex(plan);
  const pinGroundHeight = pinInFront ? groundAt(pinDistance) : 0;
  const terrainDelta = pinInFront ? pinGroundHeight : groundSamples[groundSamples.length - 1].height;
  const terrainSummary = `${terrainDelta >= 0 ? '+' : ''}${terrainDelta.toFixed(1)}m ${terrainDelta >= .05 ? '上り' : terrainDelta <= -.05 ? '下り' : 'ほぼ平坦'}`;
  const treeTops = treeProfiles.map(({ tree }) => fairwayHeight(tree) - baseHeight + tree.canopyTop);
  const minHeight = Math.min(-2, ...groundSamples.map(sample => sample.height)) - 1;
  const maxHeight = Math.max(4, apex, pinInFront ? pinGroundHeight + 3.5 : 0, ...treeTops) + 1;
  const left = 28, right = 9, top = 8, bottom = 18;
  const xAt = distance => left + distance / maxDistance * (W - left - right);
  const yAt = height => H - bottom - (height - minHeight) / (maxHeight - minHeight) * (H - top - bottom);
  const groundZero = yAt(0);
  profileCtx.clearRect(0, 0, W, H);
  profileCtx.fillStyle = '#0b402f'; profileCtx.fillRect(0, 0, W, H);
  profileCtx.strokeStyle = '#c9edaf2b'; profileCtx.lineWidth = 1;
  [0, maxHeight * .5].forEach(height => { profileCtx.beginPath(); profileCtx.moveTo(left, yAt(height)); profileCtx.lineTo(W - right, yAt(height)); profileCtx.stroke(); });
  profileCtx.fillStyle = '#cde9c7'; profileCtx.font = '10px ui-rounded, sans-serif'; profileCtx.fillText('0m', 3, groundZero + 3);
  profileCtx.beginPath();
  groundSamples.forEach((sample, index) => { const x = xAt(sample.distance), y = yAt(sample.height); index ? profileCtx.lineTo(x, y) : profileCtx.moveTo(x, y); });
  profileCtx.lineTo(xAt(maxDistance), H - bottom); profileCtx.lineTo(left, H - bottom); profileCtx.closePath(); profileCtx.fillStyle = '#236141'; profileCtx.fill();
  profileCtx.strokeStyle = '#98d47e'; profileCtx.lineWidth = 2; profileCtx.beginPath();
  groundSamples.forEach((sample, index) => { const x = xAt(sample.distance), y = yAt(sample.height); index ? profileCtx.lineTo(x, y) : profileCtx.moveTo(x, y); });
  profileCtx.stroke();
  profileCtx.fillStyle = '#aeea98'; profileCtx.font = '10px ui-rounded, sans-serif';
  profileCtx.fillText(`地面 ${terrainSummary}`, left + 3, 26);
  if (pinInFront && !pinMostlySideways) {
    const pinX = xAt(pinDistance), pinGroundY = yAt(pinGroundHeight), pinTopY = yAt(pinGroundHeight + 3.2);
    profileCtx.strokeStyle = '#f4f1d2'; profileCtx.lineWidth = 1.5; profileCtx.beginPath(); profileCtx.moveTo(pinX, pinGroundY); profileCtx.lineTo(pinX, pinTopY); profileCtx.stroke();
    profileCtx.fillStyle = '#ef6461'; profileCtx.beginPath(); profileCtx.moveTo(pinX, pinTopY); profileCtx.lineTo(pinX + 10, pinTopY + 3.5); profileCtx.lineTo(pinX, pinTopY + 7); profileCtx.closePath(); profileCtx.fill();
    profileCtx.fillStyle = '#fff4c3'; profileCtx.font = '9px ui-rounded, sans-serif'; profileCtx.fillText('PIN', Math.min(pinX + 3, W - 20), Math.max(9, pinTopY - 3));
  }
  if (pinMostlySideways) {
    profileCtx.fillStyle = '#ffd98a'; profileCtx.font = '10px ui-rounded, sans-serif';
    profileCtx.fillText(`PIN は横 ${yards(Math.abs(pinLateral))}yd`, left + 4, 16);
  }
  treeProfiles.forEach(({ tree, distance }) => {
    const groundHeight = fairwayHeight(tree) - baseHeight, x = xAt(distance);
    const trunkTop = yAt(groundHeight + tree.trunkHeight), groundY = yAt(groundHeight);
    const foliageBottom = yAt(groundHeight + tree.canopyBase), foliageTop = yAt(groundHeight + tree.canopyTop);
    const flightRatio = plan.range ? distance / plan.range : 0;
    const ballHeight = flightRatio >= 0 && flightRatio <= 1 ? groundAt(distance) + Math.sin(flightRatio * Math.PI) * apex : -Infinity;
    const hitsFoliage = ballHeight >= groundHeight + tree.canopyBase && ballHeight <= groundHeight + tree.canopyTop;
    profileCtx.strokeStyle = '#704528'; profileCtx.lineWidth = 4; profileCtx.beginPath(); profileCtx.moveTo(x, groundY); profileCtx.lineTo(x, trunkTop); profileCtx.stroke();
    profileCtx.fillStyle = hitsFoliage ? '#d8784e' : '#2e7941'; profileCtx.beginPath(); profileCtx.ellipse(x, (foliageBottom + foliageTop) / 2, 8, Math.max(6, Math.abs(foliageBottom - foliageTop) / 2), 0, 0, Math.PI * 2); profileCtx.fill();
  });
  if (apex > 0 && plan.range > .2) {
    profileCtx.strokeStyle = '#ffe17d'; profileCtx.lineWidth = 2.5; profileCtx.setLineDash([5, 4]); profileCtx.beginPath();
    for (let index = 0; index <= 60; index += 1) {
      const ratio = index / 60, distance = plan.range * ratio;
      const height = groundAt(distance) + Math.sin(ratio * Math.PI) * apex;
      index ? profileCtx.lineTo(xAt(distance), yAt(height)) : profileCtx.moveTo(xAt(distance), yAt(height));
    }
    profileCtx.stroke(); profileCtx.setLineDash([]);
  }
  profileCtx.fillStyle = '#d8f7b0'; profileCtx.font = '10px ui-rounded, sans-serif';
  profileCtx.fillText(`最高 ${apex.toFixed(1)}m`, left + 3, 13);
  profileCtx.fillText(`${yards(maxDistance)}yd`, W - 39, H - 4);
  const pinStatus = pinMostlySideways
    ? `ピンは横 ${yards(Math.abs(pinLateral))}yd（前後 ${yards(Math.abs(pinDistance))}yd）`
    : !pinInFront
    ? 'ピンは後方'
    : Math.abs(plan.range - pinDistance) <= 1.5
      ? 'ピン距離'
      : plan.range < pinDistance
        ? `ピンまで ${yards(pinDistance - plan.range)}yd 届かず`
        : `ピンを ${yards(plan.range - pinDistance)}yd 越える`;
  const lateralStatus = !pinMostlySideways && pinInFront && Math.abs(pinLateral) > 2 ? ` ／ 横ずれ ${yards(Math.abs(pinLateral))}yd` : '';
  ui.trajectorySummary.textContent = `${pinStatus}${lateralStatus} ／ 地面 ${terrainSummary} ／ 最高 ${apex.toFixed(1)}m${treeProfiles.length ? ` ／ 木 ${treeProfiles.length}本` : ''}`;
}
function loadHole(index, announce = true) {
  state.holeIndex = Math.max(0, Math.min(courseHoles.length - 1, index));
  const hole = currentHole();
  Object.assign(world.green, hole.green); Object.assign(world.pin, hole.pin);
  const route = hole.routeNodes ?? [hole.tee, hole.green];
  world.h = Math.max(195, ...route.map(node => node.y + 28));
  world.w = Math.max(100, ...route.map(node => Math.abs(node.x) * 2 + node.width + 70));
  hazards = hole.hazards ? cloneHazards(hole.hazards) : cloneHazards(bundledHazards);
  state.ball = { ...hole.tee }; state.strokes = 0; state.cameraAnchor = null; state.awaitingNextPoint = false; state.flightView = null; state.flightHeight = 0;
  state.puttRolling = false; state.puttTrail = []; state.approachRolling = false; state.approachTrail = []; state.groundRolling = false; state.groundTrail = []; state.actualShotTrail = []; state.lastShot = null; state.cupIn = false; state.cupSuspense = false; state.cupCelebrationStart = 0; state.puttMiss = false; state.puttMissStart = 0; state.animating = false;
  state.slopeX = hole.terrain.slopeX; state.slopeY = hole.terrain.slopeY; state.greenSpeed = hole.terrain.speed;
  state.undulation = hole.terrain.undulation; state.grain = { x: hole.terrain.grainX, y: hole.terrain.grainY };
  ui.slopeX.value = state.slopeX; ui.slopeY.value = state.slopeY; ui.greenSpeed.value = state.greenSpeed;
  ui.undulation.value = state.undulation; ui.grainX.value = state.grain.x; ui.grainY.value = state.grain.y;
  ui.club.value = hole.par === 3 ? 'iron6' : 'driver'; ui.power.value = 80; ui.grip.value = 0; ui.aim.value = 0; state.coarseAim = 0; aimAtPin();
  state.swingResult = null;
  golfer.reset();
  resetSwing();
  if (announce) setMessage(`HOLE ${String(state.holeIndex + 1).padStart(2, '0')}・Par ${hole.par}。ティーショットです。${hole.note ? ` ${hole.note}` : ''}`);
  updateUI(); drawCourse();
}
function advanceHole() {
  if (state.roundMode === 'practice') {
    loadHole(state.practiceHoleIndex, false);
    setMessage(`HOLE ${String(state.practiceHoleIndex + 1).padStart(2, '0')} をもう一度。狙いを変えて試しましょう。`);
    queueActiveRoundSave();
    return;
  }
  const wasFinalHole = state.holeIndex >= courseHoles.length - 1;
  const nextHoleIndex = wasFinalHole ? 0 : state.holeIndex + 1;
  if (wasFinalHole) { state.activeRoundId = null; state.roundStartedAt = null; resetScorecard(); }
  randomizeOfficialWind();
  loadHole(nextHoleIndex, false);
  setMessage(wasFinalHole
    ? `${courseHoles.length}ホールを終了しました。HOLE 01からもう一度。${windText()} です。`
    : `HOLE ${String(nextHoleIndex + 1).padStart(2, '0')}。${windText()} に変わりました。`);
  if (!wasFinalHole) queueActiveRoundSave();
}

function updateUI() {
  const remaining = dist(state.ball, world.pin);
  ui.distance.textContent = `${yards(remaining)} yd`;
  ui.lie.textContent = lieStatusLabel();
  ui.wind.textContent = windText();
  ui.strokes.textContent = state.strokes;
  ui.holeNumber.textContent = `HOLE ${String(state.holeIndex + 1).padStart(2, '0')} / ${String(courseHoles.length).padStart(2, '0')}`;
  ui.holePar.textContent = `Par ${currentHole().par}`;
  ui.nextPoint.hidden = !state.awaitingNextPoint;
  ui.nextHole.hidden = !state.cupIn;
  const nextHoleAction = state.roundMode === 'practice' ? '同じホールをもう一度' : state.holeIndex >= courseHoles.length - 1 ? `${courseHoles.length}ホールを最初から` : '次のホールへ';
  ui.nextHole.textContent = '次へ';
  ui.nextHole.setAttribute('aria-label', nextHoleAction);
  ui.nextHole.title = nextHoleAction;
  ui.roundInfo.textContent = state.roundMode === 'practice'
    ? `練習ラウンド：HOLE ${String(state.practiceHoleIndex + 1).padStart(2, '0')} ／ 設定した風で反復`
    : `公式ラウンド：${courseHoles.length}ホールを順番にプレイ ／ 各ホールでランダム風`;
  ui.hit.disabled = state.animating || state.cupIn || state.awaitingNextPoint;
  renderSwing();
  ui.shotShape.disabled = ui.club.value === 'putter';
  ui.aimValue.textContent = `方向 ${totalAim() > 0 ? '+' : ''}${totalAim().toFixed(0)}° ／ 微調整 ${Number(ui.aim.value) > 0 ? '+' : ''}${ui.aim.value}° · リズムで決定`;
  ui.powerValue.textContent = `${ui.power.value}%`;
  ui.gripValue.textContent = Number(ui.grip.value) === 0 ? '標準' : `短め ${ui.grip.value}%`;
  ui.experienceValue.textContent = `${state.experience < 30 ? '見習い' : state.experience < 70 ? '中級' : '熟練'} ${state.experience}`;
  ui.headSpeedValue.textContent = `${state.headSpeed.toFixed(1)} m/s`;
  const selectedPlan = shotPlan();
  const showClubDistance = !(onGreen() && ui.club.value === 'putter');
  ui.clubDistance.hidden = !showClubDistance;
  if (showClubDistance) {
    const base = clubs[ui.club.value] * headSpeedFactor();
    const spinNote = selectedPlan.backspin >= .18 ? ' · バックスピン' : '';
    const directDriverNote = selectedPlan.directDriver.active ? ` · 直ドラ: ${selectedPlan.directDriver.lieLabel}（方向性↓）` : '';
    ui.clubDistance.textContent = `100% ${yards(base)}yd · キャリー ${yards(selectedPlan.range)}yd + ラン ${yards(selectedPlan.rollDistance)}yd · 最高点 ${flightApex(selectedPlan).toFixed(1)}m${spinNote}${directDriverNote}`;
  }
  const forwardTrees = activeTrees().filter(tree => {
    const view = cameraView();
    return (tree.x - state.ball.x) * view.forward.x + (tree.y - state.ball.y) * view.forward.y > 0;
  });
  ui.treeClearance.hidden = forwardTrees.length === 0;
  ui.treeClearanceLabel.hidden = forwardTrees.length === 0;
  if (forwardTrees.length) {
    const trunkTop = Math.max(...forwardTrees.map(tree => tree.trunkHeight));
    const foliageBottom = Math.min(...forwardTrees.map(tree => tree.canopyBase));
    const foliageTop = Math.max(...forwardTrees.map(tree => tree.canopyTop));
    ui.treeClearance.textContent = `幹 0–${trunkTop.toFixed(1)}m ／ 葉 ${foliageBottom.toFixed(1)}–${foliageTop.toFixed(1)}m`;
  }
  ui.greenKey.hidden = !state.readGreen || dist(state.ball, world.green) >= 70;
  const aimLimit = onGreen() ? 80 : 28;
  ui.aim.min = -aimLimit;
  ui.aim.max = aimLimit;
  ui.aim.value = Math.max(-aimLimit, Math.min(aimLimit, Number(ui.aim.value)));
  ui.slopeXValue.textContent = state.slopeX === 0 ? '水平' : `${state.slopeX > 0 ? '右下り' : '左下り'} ${(Math.abs(state.slopeX) * GREEN_SLOPE_PER_STEP * 100).toFixed(1)}%`;
  ui.slopeYValue.textContent = state.slopeY === 0 ? '水平' : `${state.slopeY > 0 ? '奥下り' : '手前下り'} ${(Math.abs(state.slopeY) * GREEN_SLOPE_PER_STEP * 100).toFixed(1)}%`;
  ui.greenSpeedValue.textContent = ['遅い', '標準', '速い'][state.greenSpeed - 1];
  ui.undulationValue.textContent = ['なし', '控えめ', '標準', '強め'][state.undulation];
  ui.viewHeightValue.textContent = puttingViewProfile().name;
  ui.grainXValue.textContent = state.grain.x === 0 ? '左右なし' : `${state.grain.x > 0 ? '右へ' : '左へ'} ${Math.abs(state.grain.x)}`;
  ui.grainYValue.textContent = state.grain.y === 0 ? '奥行きなし' : `${state.grain.y > 0 ? '奥へ' : '手前へ'} ${Math.abs(state.grain.y)}`;
  ui.courseName.textContent = state.courseTitle;
  const read = greenRead();
  ui.readingSummary.textContent = `${read.slopeText} / ${read.grainText}`;
  canvas.setAttribute('aria-label', onGreen() ? 'グリーンのパッティングビュー' : 'フェアウェイのプレイヤービュー');
  document.body.classList.toggle('putting-mode', onGreen() && (!state.animating || state.cupIn || state.puttMiss));
  if (ui.scoreDialog.open) renderScorecard();
  drawTrajectoryProfile(selectedPlan);
  drawAimMap();
  if (document.activeElement !== ui.courseTitle) ui.courseTitle.value = state.courseTitle;
  layoutCourseControls();
}

function drawCourse() {
  resizeCourseCanvas();
  if (state.puttRolling) { drawPuttView(); return; }
  // グリーン上は停止中もボール後方からピンを見る。俯瞰図には戻さない。
  if (onGreen() && (!state.animating || state.cupIn || state.puttMiss)) { drawPuttView(); return; }
  drawFairwayPlayerView();
}

function fairwayOutline(extraWidth = 0) {
  const hole = currentHole();
  if (!hole.generated) return [{x:-12,y:0},{x:-18,y:35},{x:-9,y:73},{x:-14,y:115},{x:-7,y:145},{x:-12,y:170},{x:12,y:170},{x:9,y:145},{x:16,y:115},{x:9,y:73},{x:18,y:35},{x:12,y:0}];
  if (hole.routeNodes?.length >= 2) {
    const left = [], right = [];
    hole.routeNodes.forEach((node, index, nodes) => {
      const previous = nodes[Math.max(0, index - 1)], next = nodes[Math.min(nodes.length - 1, index + 1)];
      const dx = next.x - previous.x, dy = next.y - previous.y, magnitude = Math.hypot(dx, dy) || 1;
      const normal = { x: dy / magnitude, y: -dx / magnitude };
      const width = node.width / 2 + extraWidth + (extraWidth ? (node.firstCut ?? 0) : 0);
      left.push({ x: node.x + normal.x * width, y: node.y + normal.y * width });
      right.push({ x: node.x - normal.x * width, y: node.y - normal.y * width });
    });
    return [...left, ...right.reverse()];
  }
  const left = [], right = [];
  for (let index = 0; index <= 9; index += 1) {
    const progress = index / 9;
    const center = { x: hole.green.x * Math.sin(progress * Math.PI / 2), y: hole.green.y * progress };
    const tangent = { x: hole.green.x * Math.cos(progress * Math.PI / 2) * Math.PI / 2, y: hole.green.y };
    const magnitude = Math.hypot(tangent.x, tangent.y);
    const normal = { x: tangent.y / magnitude, y: -tangent.x / magnitude };
    const width = 18 + Math.sin(progress * Math.PI) * 8;
    left.push({ x: center.x + normal.x * width, y: center.y + normal.y * width });
    right.push({ x: center.x - normal.x * width, y: center.y - normal.y * width });
  }
  return [...left, ...right.reverse()];
}

// 描画も routeSurfaceAt() と同じ「区間カプセルの和集合」にする。
// 一本の多角形へ無理につなぐと、直角の折れ目で見た目の内外が反転し得る。
function drawRouteRibbon(view, includeFirstCut, fill) {
  const nodes = currentHole().routeNodes;
  if (!nodes?.length || nodes.length < 2) return false;
  ctx.fillStyle = fill;
  for (let index = 1; index < nodes.length; index += 1) {
    const start = nodes[index - 1], end = nodes[index];
    const dx = end.x - start.x, dy = end.y - start.y, length = Math.hypot(dx, dy) || 1;
    const normal = { x: dy / length, y: -dx / length };
    const startRadius = routeBandRadius(start, includeFirstCut), endRadius = routeBandRadius(end, includeFirstCut);
    const corners = [
      { x: start.x + normal.x * startRadius, y: start.y + normal.y * startRadius },
      { x: end.x + normal.x * endRadius, y: end.y + normal.y * endRadius },
      { x: end.x - normal.x * endRadius, y: end.y - normal.y * endRadius },
      { x: start.x - normal.x * startRadius, y: start.y - normal.y * startRadius },
    ];
    ctx.beginPath();
    corners.forEach((point, cornerIndex) => { const q = courseLevelProject(point, view); cornerIndex ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); });
    ctx.closePath(); ctx.fill();
  }
  nodes.forEach(node => drawGroundEllipse({ x: node.x, y: node.y, rx: routeBandRadius(node, includeFirstCut), ry: routeBandRadius(node, includeFirstCut), rotation: 0 }, view, fill));
  return true;
}

function drawRouteRibbonOnMap(map, point, scale, includeFirstCut, fill) {
  const nodes = currentHole().routeNodes;
  if (!nodes?.length || nodes.length < 2) return false;
  map.fillStyle = fill;
  for (let index = 1; index < nodes.length; index += 1) {
    const start = nodes[index - 1], end = nodes[index];
    const dx = end.x - start.x, dy = end.y - start.y, length = Math.hypot(dx, dy) || 1;
    const normal = { x: dy / length, y: -dx / length };
    const startRadius = routeBandRadius(start, includeFirstCut), endRadius = routeBandRadius(end, includeFirstCut);
    const corners = [
      { x: start.x + normal.x * startRadius, y: start.y + normal.y * startRadius },
      { x: end.x + normal.x * endRadius, y: end.y + normal.y * endRadius },
      { x: end.x - normal.x * endRadius, y: end.y - normal.y * endRadius },
      { x: start.x - normal.x * startRadius, y: start.y - normal.y * startRadius },
    ];
    map.beginPath(); corners.forEach((value, cornerIndex) => { const p = point(value); cornerIndex ? map.lineTo(p.x, p.y) : map.moveTo(p.x, p.y); }); map.closePath(); map.fill();
  }
  nodes.forEach(node => { const p = point(node), radius = routeBandRadius(node, includeFirstCut) * scale; map.beginPath(); map.arc(p.x, p.y, radius, 0, Math.PI * 2); map.fill(); });
  return true;
}

function drawAimMap() {
  if (onGreen() || !ui.aimMapDialog.open) return;
  const map = aimMapContext, W = aimMapCanvas.width, H = aimMapCanvas.height, ball = state.ball;
  const radius = Math.max(100, Math.min(240, dist(ball, world.pin) * .58));
  const scale = Math.min(W, H) * .42 / radius;
  const center = { x: W / 2, y: H / 2 }, view = cameraView();
  // 方位図もプレイ画面と同じ、ボール中心・現在の視線方向の座標系で描く。
  const point = value => {
    const dx = value.x - ball.x, dy = value.y - ball.y;
    return { x: center.x + (dx * view.right.x + dy * view.right.y) * scale, y: center.y - (dx * view.forward.x + dy * view.forward.y) * scale };
  };
  map.clearRect(0, 0, W, H); map.fillStyle = '#073d30ee'; map.fillRect(0, 0, W, H);
  map.strokeStyle = '#9ad58b33'; map.lineWidth = 1;
  for (let step = -2; step <= 2; step += 1) { const offset = step * radius / 2; map.beginPath(); map.moveTo(center.x + offset * scale, 0); map.lineTo(center.x + offset * scale, H); map.stroke(); map.beginPath(); map.moveTo(0, center.y + offset * scale); map.lineTo(W, center.y + offset * scale); map.stroke(); }
  if (!drawRouteRibbonOnMap(map, point, scale, true, '#4d9d58')) {
    const firstCut = fairwayOutline(1); map.beginPath(); firstCut.forEach((value, index) => { const p = point(value); index ? map.lineTo(p.x, p.y) : map.moveTo(p.x, p.y); }); map.closePath(); map.fillStyle = '#4d9d58'; map.fill();
  }
  if (!drawRouteRibbonOnMap(map, point, scale, false, '#70bf68')) {
    const fairway = fairwayOutline(); map.beginPath(); fairway.forEach((value, index) => { const p = point(value); index ? map.lineTo(p.x, p.y) : map.moveTo(p.x, p.y); }); map.closePath(); map.fillStyle = '#70bf68'; map.fill();
  }
  hazards.waters.forEach(water => { const p = point(water); map.fillStyle = '#2c92bd'; map.beginPath(); map.ellipse(p.x, p.y, water.rx * scale, water.ry * scale, -water.rotation, 0, 0, Math.PI * 2); map.fill(); });
  hazards.bunkers.forEach(bunker => { const p = point(bunker); map.fillStyle = '#e6ca7c'; map.beginPath(); map.ellipse(p.x, p.y, bunker.rx * scale, bunker.ry * scale, -bunker.rotation, 0, 0, Math.PI * 2); map.fill(); });
  activeTrees().forEach(tree => { const p = point(tree); map.fillStyle = '#17472e'; map.beginPath(); map.arc(p.x, p.y, Math.max(3, tree.canopyRadius * scale), 0, Math.PI * 2); map.fill(); });
  const green = point(world.green); map.fillStyle = '#d8f7b0'; map.beginPath(); map.ellipse(green.x, green.y, (world.green.radiusX ?? world.green.r) * scale, (world.green.radiusY ?? world.green.r) * scale, -(world.green.rotation ?? 0), 0, Math.PI * 2); map.fill();
  const direction = view.forward;
  const aimEnd = point({ x: ball.x + direction.x * radius * .82, y: ball.y + direction.y * radius * .82 });
  map.strokeStyle = '#fff6a5'; map.lineWidth = 4; map.beginPath(); map.moveTo(center.x, center.y); map.lineTo(aimEnd.x, aimEnd.y); map.stroke();
  map.fillStyle = '#fffdf5'; map.beginPath(); map.arc(center.x, center.y, 7, 0, Math.PI * 2); map.fill(); map.strokeStyle = '#173d2b'; map.lineWidth = 2; map.stroke();
  map.fillStyle = '#d8f7b0'; map.font = '700 16px system-ui'; map.fillText(`方位 ${totalAim().toFixed(0)}°`, 12, 22);
  ui.aimMapDirection.textContent = `現在の方位：${totalAim() > 0 ? '+' : ''}${totalAim().toFixed(0)}°　微調整：${Number(ui.aim.value) > 0 ? '+' : ''}${ui.aim.value}°`;
}

function drawOverheadCourse() {
  const W = canvas.width, H = canvas.height;
  const view = cameraView();
  ctx.clearRect(0, 0, W, H);
  const bg = ctx.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#39764c'); bg.addColorStop(1, '#1c5138'); ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  // Rough stripes
  for (let y = 0; y < 195; y += 13) { const a = map(-50, y + 6), b = map(50, y - 6); ctx.fillStyle = y % 26 ? '#39764c' : '#326b46'; ctx.fillRect(0, b.y, W, a.y - b.y + 2); }
  // Fairway ribbon
  const fw = fairwayOutline();
  ctx.beginPath(); fw.forEach((p, i) => { const q = map(p.x, p.y); i ? ctx.lineTo(q.x,q.y) : ctx.moveTo(q.x,q.y); }); ctx.closePath(); ctx.fillStyle = '#62b969'; ctx.fill();
  // Mown fairway lines
  ctx.save(); ctx.clip(); for (let y = 15; y < 165; y += 20) { const a = map(-25,y), b = map(25,y); ctx.strokeStyle = '#82cf76'; ctx.lineWidth = 13; ctx.beginPath(); ctx.moveTo(a.x,a.y); ctx.lineTo(b.x,b.y); ctx.stroke(); } ctx.restore();
  // Water
  const water = map(25, 87); ctx.fillStyle = '#226b85'; ctx.beginPath(); ctx.ellipse(water.x, water.y, 75, 48, -.3, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = '#80cbe2'; ctx.lineWidth = 4; ctx.stroke();
  // Bunker
  const bunker = map(-22, 152); ctx.fillStyle = '#d8c482'; ctx.beginPath(); ctx.ellipse(bunker.x, bunker.y, 63, 24, -.2, 0, Math.PI * 2); ctx.fill();
  // Green
  const g = project(world.green, view); const rx = world.green.r * view.scale, ry = world.green.r * view.scale * .52;
  ctx.beginPath(); ctx.ellipse(g.x,g.y,rx,ry,0,0,Math.PI*2); ctx.fillStyle = '#a6da72'; ctx.fill(); ctx.strokeStyle = '#edffd0'; ctx.lineWidth = 3; ctx.stroke();
  if (state.readGreen && dist(state.ball, world.green) < 70) drawGreenGrid(g, rx, ry, view);
  // Pin
  const pin = map(world.pin.x, world.pin.y); ctx.strokeStyle = '#fff8d8'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(pin.x,pin.y); ctx.lineTo(pin.x,pin.y-48); ctx.stroke(); ctx.fillStyle = '#f4d94e'; ctx.beginPath(); ctx.moveTo(pin.x,pin.y-48); ctx.lineTo(pin.x+32,pin.y-39); ctx.lineTo(pin.x,pin.y-29); ctx.closePath(); ctx.fill();
  // Tee marker
  const tee = map(0, 9); ctx.fillStyle = '#fff1c6'; ctx.beginPath(); ctx.arc(tee.x-11,tee.y,6,0,Math.PI*2); ctx.arc(tee.x+11,tee.y,6,0,Math.PI*2); ctx.fill();
  // 狙い線は風・ライ・グリーンの転がりまで含めた予想停止地点を示す。
  if (!state.animating) { const plan = shotPlan(); const s = project(state.ball, view), e = project(plan.stop, view); ctx.setLineDash([9, 10]); ctx.strokeStyle = '#f4ffb1bb'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(s.x,s.y); ctx.lineTo(e.x,e.y); ctx.stroke(); ctx.setLineDash([]); }
  // Ball
  const ball = project(state.ball, view); ctx.fillStyle = '#fffdf5'; ctx.beginPath(); ctx.arc(ball.x, ball.y, 9, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = '#18342a'; ctx.lineWidth = 2; ctx.stroke();
  drawLabels(view);
}

// ティー／フェアウェイ用の低いプレイヤー視点。グリーン用の読み画面とは別に、
// ボールからピンへ向かうフェアウェイを遠近投影する。
function courseLevelProject(point, view, altitude = 0) {
  const dx = point.x - view.eye.x, dy = point.y - view.eye.y;
  const lateral = dx * view.right.x + dy * view.right.y;
  const forward = dx * view.forward.x + dy * view.forward.y;
  const remaining = Math.max(1, dist(view.origin, world.pin));
  const profile = puttingViewProfile();
  const ballY = canvas.height * profile.ballY, pinY = canvas.height * profile.pinY;
  const perspective = Math.max(3, remaining * profile.perspective);
  const verticalScale = (ballY - pinY) * (remaining + perspective) / remaining;
  const horizontalScale = Math.max(4, Math.min(36, 620 / (remaining + 12)));
  const safeForward = Math.max(-perspective * .6, forward);
  const pivotForward = view.eye.back;
  const projectDepth = depth => {
    const safeDepth = Math.max(-perspective * .6, depth);
    return verticalScale * safeDepth / (safeDepth + perspective);
  };
  // ボール位置を基準に地面の標高差を投影する。これで、ボールは常に足元に置きつつ
  // 前上がり／前下がり、左右の斜面、山と谷が同じ座標系で見える。
  const groundOffset = fairwayHeight(point) - fairwayHeight(view.origin);
  // 木やボールの高さは実寸寄りに保ち、コースの高低差だけを強調する。
  // 数百yd先の1〜2mの上り下りも、プレイヤー視点で読み取れるようにするため。
  const distanceScale = 3.2 + 180 / (Math.max(0, safeForward) + 30);
  const terrainScale = 10 + 360 / (Math.max(0, safeForward) + 30);
  const heightPixels = groundOffset * terrainScale + altitude * distanceScale;
  return {
    x: canvas.width / 2 + lateral * horizontalScale,
    // 支点（ボール）の投影を引くことで、カメラが回ってもボールは ballY に固定される。
    y: ballY - (projectDepth(safeForward) - projectDepth(pivotForward)) - heightPixels,
    depth: Math.max(.5, forward),
  };
}

function drawGroundEllipse(hazard, view, fill, stroke) {
  ctx.beginPath();
  for (let step = 0; step <= 32; step += 1) {
    const angle = step / 32 * Math.PI * 2;
    const localX = Math.cos(angle) * hazard.rx, localY = Math.sin(angle) * hazard.ry;
    const cos = Math.cos(hazard.rotation), sin = Math.sin(hazard.rotation);
    const point = { x: hazard.x + localX * cos - localY * sin, y: hazard.y + localX * sin + localY * cos };
    const q = courseLevelProject(point, view);
    step === 0 ? ctx.moveTo(q.x, q.y) : ctx.lineTo(q.x, q.y);
  }
  ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke(); }
}

function drawFairwayContours(view) {
  // 山は明るく、谷は暗くした等高線。格子の歪みと組み合わせて起伏を読めるようにする。
  currentHole().fairway.features.forEach(feature => {
    ctx.strokeStyle = feature.height > 0 ? '#e2f7ab2e' : '#123f2d55';
    ctx.lineWidth = 1.4;
    [.42, .68, 1].forEach(scale => {
      ctx.beginPath();
      for (let step = 0; step <= 32; step += 1) {
        const angle = step / 32 * Math.PI * 2;
        const point = { x: feature.x + Math.cos(angle) * feature.radius * scale, y: feature.y + Math.sin(angle) * feature.radius * scale };
        const q = courseLevelProject(point, view);
        step === 0 ? ctx.moveTo(q.x, q.y) : ctx.lineTo(q.x, q.y);
      }
      ctx.stroke();
    });
  });
}

// 木は地面の模様ではなく、幹と高さのある樹冠として描く。
// 樹冠を最後に描くことで、プレイヤー視点では旗や狙い線が隠れ、ブラインドを作れる。
function drawTree(tree, view) {
  const ground = courseLevelProject(tree, view);
  if (ground.depth < -1) return;
  const trunkTop = courseLevelProject(tree, view, tree.trunkHeight);
  const crownBase = courseLevelProject(tree, view, tree.canopyBase);
  const crownTop = courseLevelProject(tree, view, tree.canopyTop);
  const crownCenter = courseLevelProject(tree, view, (tree.canopyBase + tree.canopyTop) / 2);
  const crownWidth = Math.max(11, Math.min(98, tree.canopyRadius * 720 / (ground.depth + 30)));
  const crownHeight = Math.max(crownWidth * .65, Math.abs(crownBase.y - crownTop.y) + crownWidth * .35);
  const trunkWidth = Math.max(2, Math.min(12, tree.trunkRadius * 145 / (ground.depth + 24)));
  ctx.strokeStyle = '#654229'; ctx.lineWidth = trunkWidth; ctx.beginPath(); ctx.moveTo(ground.x, ground.y); ctx.lineTo(trunkTop.x, trunkTop.y); ctx.stroke();
  ctx.fillStyle = '#123d31'; ctx.beginPath(); ctx.ellipse(crownCenter.x, crownCenter.y, crownWidth * .88, crownHeight * .48, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#1d5b3d';
  [[-.38, .06, .52], [.02, -.19, .59], [.4, .1, .48], [-.08, .22, .6]].forEach(([x, y, size]) => {
    ctx.beginPath(); ctx.ellipse(crownCenter.x + crownWidth * x, crownCenter.y + crownHeight * y, crownWidth * size, crownHeight * size * .72, 0, 0, Math.PI * 2); ctx.fill();
  });
  ctx.strokeStyle = '#5d956499'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.ellipse(crownCenter.x, crownCenter.y, crownWidth * .88, crownHeight * .48, 0, 0, Math.PI * 2); ctx.stroke();
}

function drawTrees(view) {
  // 遠い木から描くので、近くの葉が奥の木やピンを自然に隠す。
  activeTrees().map(tree => ({ tree, depth: courseLevelProject(tree, view).depth }))
    .filter(({ depth }) => depth >= -1).sort((a, b) => b.depth - a.depth)
    .forEach(({ tree }) => drawTree(tree, view));
}

function drawFairwayPlayerView() {
  const W = canvas.width, H = canvas.height, view = cameraView();
  const profile = puttingViewProfile();
  const horizon = H * profile.horizon;
  ctx.clearRect(0, 0, W, H);
  const sky = ctx.createLinearGradient(0, 0, 0, horizon); sky.addColorStop(0, '#277da9'); sky.addColorStop(1, '#a7d9e3'); ctx.fillStyle = sky; ctx.fillRect(0, 0, W, horizon);
  const ground = ctx.createLinearGradient(0, horizon, 0, H); ground.addColorStop(0, '#4d8d59'); ground.addColorStop(1, '#245a3d'); ctx.fillStyle = ground; ctx.fillRect(0, horizon, W, H - horizon);
  // フェアウェイの輪郭も高さマップで投影する。格子はこの面の上に重ねて地形を読ませる。
  if (!drawRouteRibbon(view, true, '#4d9d58')) {
    const firstCut = fairwayOutline(1); ctx.beginPath(); firstCut.forEach((point, index) => { const q = courseLevelProject(point, view); index ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); }); ctx.closePath(); ctx.fillStyle = '#4d9d58'; ctx.fill();
  }
  if (!drawRouteRibbon(view, false, '#63bb6b')) {
    const fairway = fairwayOutline(); ctx.beginPath(); fairway.forEach((point, index) => { const q = courseLevelProject(point, view); index ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); }); ctx.closePath(); ctx.fillStyle = '#63bb6b'; ctx.fill();
  }
  // 距離感を作る地面の格子。低い目線ではより強く収束する。
  ctx.strokeStyle = '#c9edaf38'; ctx.lineWidth = 1.5;
  [12, 25, 45, 70, 105, 145, 190, 250].forEach(distance => {
    ctx.beginPath();
    for (let offset = -80; offset <= 80; offset += 4) {
      const point = { x: view.origin.x + view.forward.x * distance + view.right.x * offset, y: view.origin.y + view.forward.y * distance + view.right.y * offset };
      const q = courseLevelProject(point, view);
      offset === -80 ? ctx.moveTo(q.x, q.y) : ctx.lineTo(q.x, q.y);
    }
    ctx.stroke();
  });
  for (let offset = -48; offset <= 48; offset += 12) {
    ctx.beginPath();
    for (let distance = 1; distance <= 260; distance += 3) {
      const point = { x: view.origin.x + view.right.x * offset + view.forward.x * distance, y: view.origin.y + view.right.y * offset + view.forward.y * distance };
      const q = courseLevelProject(point, view);
      distance === 1 ? ctx.moveTo(q.x, q.y) : ctx.lineTo(q.x, q.y);
    }
    ctx.stroke();
  }
  drawFairwayContours(view);
  // ハザードは判定と同一のワールド形状を、地面に沿って遠近描画する。
  hazards.waters.forEach(water => drawGroundEllipse(water, view, '#2d83b3', '#a6e0ef'));
  hazards.bunkers.forEach(bunker => drawGroundEllipse(bunker, view, '#d9c682', '#f0df9d'));
  // グリーンも onGreen() と同じ半径を地面に投影する。
  drawGroundEllipse({ x: world.green.x, y: world.green.y, rx: world.green.radiusX ?? world.green.r, ry: world.green.radiusY ?? world.green.r, rotation: world.green.rotation ?? 0 }, view, '#a6da72', '#edffd0');
  const pin = courseLevelProject(world.pin, view); const flagHeight = Math.max(18, 1100 / (pin.depth + 18));
  ctx.strokeStyle = '#fff9dc'; ctx.lineWidth = Math.max(2, 5 / (pin.depth / 14 + 1)); ctx.beginPath(); ctx.moveTo(pin.x, pin.y); ctx.lineTo(pin.x, pin.y - flagHeight); ctx.stroke();
  ctx.fillStyle = '#f4d94e'; ctx.beginPath(); ctx.moveTo(pin.x, pin.y - flagHeight); ctx.lineTo(pin.x + flagHeight * .62, pin.y - flagHeight * .82); ctx.lineTo(pin.x, pin.y - flagHeight * .64); ctx.closePath(); ctx.fill();
  // 検証用の水色実線。予測の黄色ドットと重ねて、実際の曲がり・ランを確認できる。
  if (state.actualShotTrail.length > 1) {
    ctx.save(); ctx.lineCap = 'round';
    const tracePath = () => {
      ctx.beginPath();
      state.actualShotTrail.forEach((point, index) => {
        const q = courseLevelProject(point, view);
        index ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y);
      });
    };
    tracePath(); ctx.strokeStyle = '#073d46d9'; ctx.lineWidth = 16; ctx.stroke();
    tracePath(); ctx.strokeStyle = '#5fe4f3'; ctx.lineWidth = 8; ctx.stroke();
    ctx.restore();
  }
  // 停止後にもキャリー着弾とラン後の停止を区別して残す。ドッグレッグ端での検証用。
  if (!state.animating && state.lastShot) {
    const landing = courseLevelProject(state.lastShot.landing, view);
    const stop = courseLevelProject(state.lastShot.stop, view);
    ctx.save(); ctx.lineWidth = 5; ctx.font = '700 30px ui-rounded, sans-serif';
    ctx.strokeStyle = '#063b47'; ctx.fillStyle = '#5fe4f3'; ctx.beginPath(); ctx.arc(landing.x, landing.y, 14, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#d9ffff'; ctx.fillText('実着弾', landing.x + 19, landing.y - 12);
    if (Math.hypot(state.lastShot.stop.x - state.lastShot.landing.x, state.lastShot.stop.y - state.lastShot.landing.y) > .25) {
      ctx.strokeStyle = '#4b2610'; ctx.fillStyle = '#ffad4d'; ctx.beginPath(); ctx.arc(stop.x, stop.y, 12, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#fff1c4'; ctx.fillText('停止', stop.x + 17, stop.y + 30);
    }
    ctx.restore();
  }
  // 結果確認中は直前ショットの実着弾／停止だけを見せる。
  // 次打の黄色い予測線まで重ねると、着弾マーカーが三重になってしまう。
  if (!state.animating && !state.awaitingNextPoint) {
    const plan = shotPlan(), ball = courseLevelProject(state.ball, view), landing = courseLevelProject(plan.landing, view), target = courseLevelProject(plan.stop, view);
    // Canvas は高解像度で描画して縮小表示されるため、画面上で約4pxになる太さを使う。
    // 赤は着弾旗に譲り、狙い線は丸い黄のドットで自然に視線を誘導する。
    const aimLineWidth = Math.max(12, W / 95);
    ctx.save();
    ctx.lineCap = 'round'; ctx.setLineDash([2, aimLineWidth * 2.1]);
    ctx.strokeStyle = '#16372dcc'; ctx.lineWidth = aimLineWidth * 1.62; ctx.beginPath(); ctx.moveTo(ball.x, ball.y); ctx.lineTo(target.x, target.y); ctx.stroke();
    ctx.strokeStyle = '#fff08a'; ctx.lineWidth = aimLineWidth; ctx.beginPath(); ctx.moveTo(ball.x, ball.y); ctx.lineTo(target.x, target.y); ctx.stroke();
    ctx.restore();
    // 赤旗はランを含まない着弾予想地点。停止地点までの破線とは役割を分ける。
    // 高解像度 Canvas の縮小後にも、旗が最低でも約10pxに見える大きさを保証する。
    const flagSize = Math.max(34, Math.min(78, 1600 / (landing.depth + 18)));
    ctx.strokeStyle = '#fff3df'; ctx.lineWidth = Math.max(4, flagSize * .12); ctx.beginPath(); ctx.moveTo(landing.x, landing.y); ctx.lineTo(landing.x, landing.y - flagSize * 1.7); ctx.stroke();
    ctx.fillStyle = '#ef5b54'; ctx.beginPath(); ctx.moveTo(landing.x, landing.y - flagSize * 1.7); ctx.lineTo(landing.x + flagSize * .92, landing.y - flagSize * 1.42); ctx.lineTo(landing.x, landing.y - flagSize * 1.12); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fff5bf'; ctx.font = '700 30px ui-rounded, sans-serif'; ctx.fillText('着弾', landing.x + flagSize + 8, landing.y - flagSize * 1.2);
  }
  const rollTrail = state.groundRolling ? state.groundTrail : state.approachTrail;
  if (rollTrail.length > 1) {
    ctx.strokeStyle = '#fff5a8cc'; ctx.lineWidth = 3; ctx.setLineDash([6, 7]); ctx.beginPath();
    rollTrail.forEach((point, index) => { const q = courseLevelProject(point, view); index ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); });
    ctx.stroke(); ctx.setLineDash([]);
  }
  drawTrees(view);
  drawCourseGolfer(courseLevelProject, view);
  const ball = courseLevelProject(state.ball, view, state.flightHeight);
  const ballRadius = Math.max(4, 12 - ball.depth / 24);
  ctx.fillStyle = '#fffdf5'; ctx.beginPath(); ctx.arc(ball.x, ball.y, ballRadius, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = '#18342a'; ctx.lineWidth = 2; ctx.stroke();
  if (state.flightHeight > 0) { ctx.fillStyle = '#092e2266'; ctx.beginPath(); ctx.ellipse(ball.x, courseLevelProject(state.ball, view).y + 4, ballRadius * 1.2, ballRadius * .34, 0, 0, Math.PI * 2); ctx.fill(); }
  ctx.fillStyle = '#efffe2'; ctx.font = '800 17px ui-rounded, sans-serif'; ctx.fillText(state.approachRolling ? 'GREEN ROLL' : state.groundRolling ? 'RUN OUT' : state.animating ? 'BALL FLIGHT' : 'PLAYER VIEW', 22, 34);
}

function drawPuttingReadView() {
  const W = canvas.width, H = canvas.height;
  const view = cameraView();
  const remaining = Math.max(.01, dist(state.ball, world.pin));
  const scale = Math.max(12, Math.min(45, H * .36 / Math.max(6, remaining)));
  const ballScreen = { x: W / 2, y: H * .76 };
  const puttProject = point => {
    const dx = point.x - state.ball.x, dy = point.y - state.ball.y;
    return {
      x: ballScreen.x + (dx * view.right.x + dy * view.right.y) * scale,
      y: ballScreen.y - (dx * view.forward.x + dy * view.forward.y) * scale,
    };
  };
  ctx.clearRect(0, 0, W, H);
  const fringe = ctx.createLinearGradient(0, 0, 0, H); fringe.addColorStop(0, '#236442'); fringe.addColorStop(1, '#0a432d'); ctx.fillStyle = fringe; ctx.fillRect(0, 0, W, H);
  const center = { x: W / 2, y: H * .5 }, rx = W * .61, ry = H * .57;
  ctx.beginPath(); ctx.ellipse(center.x, center.y, rx, ry, 0, 0, Math.PI * 2); ctx.fillStyle = '#75bb61'; ctx.fill(); ctx.strokeStyle = '#d8f5a2'; ctx.lineWidth = 4; ctx.stroke();
  drawGreenGrid(center, rx, ry, view);
  // 予想停止地点までのラインも、実際のショット計算と同じ値を使う。
  const plan = shotPlan(); const stop = puttProject(plan.stop);
  ctx.setLineDash([9, 10]); ctx.strokeStyle = '#f5ffd2cc'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(ballScreen.x, ballScreen.y); ctx.lineTo(stop.x, stop.y); ctx.stroke(); ctx.setLineDash([]);
  const pin = puttProject(world.pin);
  ctx.strokeStyle = '#fff9d6'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(pin.x, pin.y); ctx.lineTo(pin.x, pin.y - 54); ctx.stroke();
  ctx.fillStyle = '#f4d94e'; ctx.beginPath(); ctx.moveTo(pin.x, pin.y - 54); ctx.lineTo(pin.x + 34, pin.y - 44); ctx.lineTo(pin.x, pin.y - 34); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#fffdf5'; ctx.beginPath(); ctx.arc(ballScreen.x, ballScreen.y, 10, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = '#163a29'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#eaffda'; ctx.font = '800 17px ui-rounded, sans-serif'; ctx.fillText('GREEN READING', 22, 34);
}

// パットの最中だけは、グリーンに近い低い視点でボールの転がりを見せる。
// 静止後は通常の俯瞰ビューに戻し、傾斜を読んで次の狙いを決める。
function greenLevelProject(point, view) {
  const dx = point.x - view.origin.x;
  const dy = point.y - view.origin.y;
  const lateral = dx * view.right.x + dy * view.right.y;
  const forward = dx * view.forward.x + dy * view.forward.y;
  const remaining = Math.max(.3, dist(view.origin, world.pin));
  // パットでは、残り距離が短くてもボール→ピン間を画面いっぱいに使う。
  // これによりピンを上から約1/3、ボールを下部へ置き、奥の無関係な面を減らす。
  const profile = puttingViewProfile();
  const ballY = canvas.height * profile.ballY;
  const pinY = canvas.height * profile.pinY;
  const perspective = Math.max(1.1, Math.min(14, remaining * profile.perspective));
  const verticalScale = (ballY - pinY) * (remaining + perspective) / remaining;
  const horizontalScale = Math.max(19, Math.min(62, 650 / (remaining + 10)));
  const safeForward = Math.max(-perspective * .7, forward);
  // 高さマップの山は少し上へ、受けは少し下へ。ワイヤーフレームの歪みとして読ませる。
  const elevation = greenHeight(point);
  // 低い目線では起伏の上下差を強め、高い目線では地形を見渡しやすくする。
  const elevationPixels = elevation * Math.min(26, 440 / (Math.max(0, safeForward) + 14)) * profile.relief;
  return { x: canvas.width / 2 + lateral * horizontalScale, y: ballY - verticalScale * safeForward / (safeForward + perspective) - elevationPixels, depth: Math.max(.5, forward) };
}

function isGreenSurface(point, margin = 0) {
  return dist(point, world.green) <= world.green.r + margin;
}

// 格子は遠景まで伸ばさず、実際のグリーン面にだけ描く。低い目線でも
// 線が「空」やグリーン外へ抜けないので、傾斜の補助表示として読める。
function drawPuttGreenGrid(view) {
  const W = canvas.width, H = canvas.height;
  const drawSampledLine = (pointAt, from, to, step) => {
    let drawing = false;
    ctx.beginPath();
    for (let value = from; value <= to; value += step) {
      const point = pointAt(value);
      const q = greenLevelProject(point, view);
      const visible = isGreenSurface(point, .1) && q.x >= -12 && q.x <= W + 12 && q.y >= -12 && q.y <= H + 12;
      if (!visible) { drawing = false; continue; }
      if (drawing) ctx.lineTo(q.x, q.y);
      else { ctx.moveTo(q.x, q.y); drawing = true; }
    }
    ctx.stroke();
  };

  ctx.save();
  ctx.strokeStyle = '#e3f6c34d';
  ctx.lineWidth = 1.25;
  // 2 m 間隔を基準にした、控えめな等間隔の読み取り格子。
  for (let forward = -2; forward <= world.green.r * 2 + 2; forward += 3) {
    drawSampledLine(offset => ({
      x: view.origin.x + view.forward.x * forward + view.right.x * offset,
      y: view.origin.y + view.forward.y * forward + view.right.y * offset,
    }), -world.green.r - 2, world.green.r + 2, 1);
  }
  for (let offset = -world.green.r; offset <= world.green.r; offset += 3) {
    drawSampledLine(forward => ({
      x: view.origin.x + view.right.x * offset + view.forward.x * forward,
      y: view.origin.y + view.right.y * offset + view.forward.y * forward,
    }), -2, world.green.r * 2 + 2, 1);
  }
  ctx.restore();
}

// 下り情報は複数地点で出すが、線ではなく「始点の丸 + 太い胴体 + 大きな矢尻」にして、
// 矢尻の向きが下りであることを低い目線でも読み取れるようにする。
function drawDownhillArrow(from, to, strength) {
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  const headLength = 13 + strength * 6;
  const headWidth = 8 + strength * 4;
  ctx.save();
  ctx.lineCap = 'round';
  // 暗い縁取りを先に描き、明るい芝・白い格子の上でも矢印を埋もれさせない。
  ctx.strokeStyle = '#073c4dcc'; ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(from.x, from.y); ctx.lineTo(to.x, to.y); ctx.stroke();
  ctx.strokeStyle = '#8fe9ff'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(from.x, from.y); ctx.lineTo(to.x, to.y); ctx.stroke();
  ctx.fillStyle = '#073c4d'; ctx.beginPath(); ctx.arc(from.x, from.y, 5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#d0f6ff'; ctx.beginPath(); ctx.arc(from.x, from.y, 2.4, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.moveTo(to.x, to.y);
  ctx.lineTo(to.x - Math.cos(angle - .52) * headLength, to.y - Math.sin(angle - .52) * headLength);
  ctx.lineTo(to.x - Math.cos(angle + .52) * headLength, to.y - Math.sin(angle + .52) * headLength);
  ctx.closePath(); ctx.fillStyle = '#073c4d'; ctx.fill();
  ctx.beginPath(); ctx.moveTo(to.x, to.y);
  ctx.lineTo(to.x - Math.cos(angle - .52) * (headLength - 3), to.y - Math.sin(angle - .52) * (headLength - 3));
  ctx.lineTo(to.x - Math.cos(angle + .52) * (headLength - 3), to.y - Math.sin(angle + .52) * (headLength - 3));
  ctx.closePath(); ctx.fillStyle = '#9eeeff'; ctx.fill();
  ctx.restore();
}

function drawPuttView() {
  const W = canvas.width, H = canvas.height;
  const view = cameraView();
  const read = greenRead(view);
  ctx.clearRect(0, 0, W, H);
  // パッティングビューには空・地平線を置かない。画面全体を連続した芝で
  // 描くことで、目線を下げても色の境目を地平線と誤認させない。
  // 芝目は矢印ではなく、プレイヤーから見た明暗と艶で読む。
  // ピン方向へ寝る順目は明るく艶を出し、こちらへ向く逆目は暗くマットにする。
  const grainLight = read.grainAlignment * 22;
  const grass = ctx.createLinearGradient(0, 0, W, H);
  grass.addColorStop(0, `rgb(${Math.round(74 + grainLight * .7)}, ${Math.round(133 + grainLight)}, ${Math.round(73 + grainLight * .45)})`);
  grass.addColorStop(.52, `rgb(${Math.round(62 + grainLight * .6)}, ${Math.round(125 + grainLight * .75)}, ${Math.round(66 + grainLight * .4)})`);
  grass.addColorStop(1, `rgb(${Math.round(39 + grainLight * .45)}, ${Math.round(98 + grainLight * .55)}, ${Math.round(54 + grainLight * .3)})`);
  ctx.fillStyle = grass; ctx.fillRect(0, 0, W, H);
  if (read.grainAlignment > .12) {
    const sheen = ctx.createLinearGradient(0, 0, W, H);
    sheen.addColorStop(0, 'rgba(239,255,202,.02)'); sheen.addColorStop(.48, 'rgba(239,255,202,.13)'); sheen.addColorStop(1, 'rgba(239,255,202,.025)');
    ctx.fillStyle = sheen; ctx.fillRect(0, 0, W, H);
  }
  drawPuttGreenGrid(view);
  // 青矢印だけを「ボールが流れる下り方向」として使う。矢印の長さは局所的な傾斜の強さ。
  if (state.readGreen) {
    const remaining = dist(view.origin, world.pin);
    // 短いパットでは、従来の 8m 先では矢印がすべてピン奥へ消える。
    // ボールとカップの間に読める大きさで配置する。
    const forwardDistances = remaining < 8 ? [remaining * .25, remaining * .52, remaining * .78] : [8, 18, 31];
    const lateralOffsets = remaining < 8 ? [-Math.max(.35, remaining * .6), Math.max(.35, remaining * .6)] : [-6, 6];
    const arrowLength = remaining < 8 ? Math.max(.4, remaining * .42) : 3;
    forwardDistances.forEach(forwardDistance => {
      lateralOffsets.forEach(lateralDistance => {
        const start = { x: view.origin.x + view.forward.x * forwardDistance + view.right.x * lateralDistance, y: view.origin.y + view.forward.y * forwardDistance + view.right.y * lateralDistance };
        const downhill = greenDownhillForce(start);
        if (Math.hypot(downhill.x, downhill.y) < .008) return;
        const direction = normalize(downhill);
        const strength = Math.min(1, Math.hypot(downhill.x, downhill.y) / .06);
        const localLength = arrowLength * (.82 + strength * .58);
        const end = { x: start.x + direction.x * localLength, y: start.y + direction.y * localLength };
        if (!isGreenSurface(start, .1) || !isGreenSurface(end, .1)) return;
        const from = greenLevelProject(start, view), to = greenLevelProject(end, view);
        drawDownhillArrow(from, to, strength);
      });
    });
  }
  // ピン
  const pin = greenLevelProject(world.pin, view);
  if (pin.depth > 0) {
    const flagHeight = Math.max(18, 1550 / (pin.depth + 18));
    ctx.strokeStyle = '#fff8d8'; ctx.lineWidth = Math.max(2, 7 / (pin.depth / 10 + 1)); ctx.beginPath(); ctx.moveTo(pin.x, pin.y); ctx.lineTo(pin.x, pin.y - flagHeight); ctx.stroke();
    ctx.fillStyle = '#f4d94e'; ctx.beginPath(); ctx.moveTo(pin.x, pin.y - flagHeight); ctx.lineTo(pin.x + flagHeight * .65, pin.y - flagHeight * .82); ctx.lineTo(pin.x, pin.y - flagHeight * .63); ctx.closePath(); ctx.fill();
    // カップは常に白い縁と暗い穴で表示する。停止目安の○とは別物。
    ctx.fillStyle = '#0b3527'; ctx.beginPath(); ctx.ellipse(pin.x, pin.y + 2, 7, 3.2, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#f2ffd7'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(pin.x, pin.y + 2, 7, 3.2, 0, 0, Math.PI * 2); ctx.stroke();
  }
  const ball = greenLevelProject(state.ball, view);
  const radius = Math.max(4, 12 - ball.depth / 12);
  // 方向線は常時出す。距離を表さず、現在の狙いだけをカップ距離まで伸ばす。
  if (!state.puttRolling && !state.cupIn) {
    const plan = shotPlan();
    const pinDistance = Math.max(.15, dist(state.ball, world.pin));
    const directionEnd = greenLevelProject({ x: state.ball.x + plan.direction.x * pinDistance, y: state.ball.y + plan.direction.y * pinDistance }, view);
    ctx.save();
    ctx.setLineDash([8, 9]); ctx.strokeStyle = '#f6ffd3cc'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(ball.x, ball.y); ctx.lineTo(directionEnd.x, directionEnd.y); ctx.stroke();
    ctx.restore();
  }
  // タッチ決定後だけ、平坦基準の停止目安を表示する。タッチを決める前は
  // 前回の値で描かれた線が誤解を招くため、距離のガイドを出さない。
  if (!state.puttRolling && !state.cupIn && swing.phase === 'putt-impact') {
    const plan = shotPlan();
    // 停止ガイドは平面基準の2Dオーバーレイ。傾斜・芝目・起伏は一切混ぜない。
    // 現在のパワーでの画面距離を半径にし、狙い角を変えても必ず同一半径を保つ。
    const pinDistance = Math.max(.15, dist(state.ball, world.pin));
    const referenceRadius = Math.hypot(pin.x - ball.x, pin.y - ball.y) * plan.range / pinDistance;
    const aimAngle = Number(ui.aim.value) * Math.PI / 180;
    const aimed = { x: ball.x + Math.sin(aimAngle) * referenceRadius, y: ball.y - Math.cos(aimAngle) * referenceRadius };
    ctx.setLineDash([3, 7]); ctx.strokeStyle = '#ffe27a88'; ctx.lineWidth = 1.5; ctx.beginPath();
    for (let degrees = -84; degrees <= 84; degrees += 4) {
      const angle = degrees * Math.PI / 180;
      const q = { x: ball.x + Math.sin(angle) * referenceRadius, y: ball.y - Math.cos(angle) * referenceRadius };
      degrees === -84 ? ctx.moveTo(q.x, q.y) : ctx.lineTo(q.x, q.y);
    }
    ctx.stroke(); ctx.setLineDash([]);
    ctx.setLineDash([8, 9]); ctx.strokeStyle = '#f6ffd3cc'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(ball.x, ball.y); ctx.lineTo(aimed.x, aimed.y); ctx.stroke(); ctx.setLineDash([]);
    // ○は平坦・無芝目として計算した停止目安。カップは旗元の楕円で別に描く。
    ctx.strokeStyle = '#ffe27a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(aimed.x, aimed.y, 8, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#fff0a5'; ctx.font = '700 12px ui-rounded, sans-serif'; ctx.fillText(`平面停止目安 ${plan.range.toFixed(1)}m`, aimed.x + 11, aimed.y - 10);
  }
  // ここまでの転がり跡。空中軌道は描かない。
  if (state.puttTrail.length > 1) {
    ctx.strokeStyle = '#f6ffd3aa'; ctx.lineWidth = 3; ctx.setLineDash([5, 7]); ctx.beginPath();
    state.puttTrail.forEach((point, index) => { const q = greenLevelProject(point, view); index ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); });
    ctx.stroke(); ctx.setLineDash([]);
  }
  drawCourseGolfer(greenLevelProject, view);
  if (state.cupIn && state.cupCelebrationStart) drawCupCelebration(pin);
  else if (state.cupIn) drawTapInNotice();
  else {
    ctx.fillStyle = '#fffdf5'; ctx.beginPath(); ctx.arc(ball.x, ball.y - radius * .35, radius, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#123d2a66'; ctx.beginPath(); ctx.ellipse(ball.x + radius * .25, ball.y + radius * .35, radius * .9, radius * .28, 0, 0, Math.PI * 2); ctx.fill();
  }
  if (state.cupSuspense && !state.cupIn) {
    const closeCallText = state.puttResult?.cupIn ? '入るか…？' : '惜しい！';
    ctx.save(); ctx.textAlign = 'center'; ctx.font = '900 36px ui-rounded, sans-serif'; ctx.lineWidth = 8;
    ctx.strokeStyle = '#0b3a28bb'; ctx.strokeText(closeCallText, canvas.width / 2, canvas.height * .24);
    ctx.fillStyle = '#f5ffb8'; ctx.fillText(closeCallText, canvas.width / 2, canvas.height * .24); ctx.restore();
  }
  if (state.puttMiss) {
    const progress = Math.min(1, (performance.now() - state.puttMissStart) / 180);
    ctx.save(); ctx.globalAlpha = progress; ctx.textAlign = 'center'; ctx.font = '900 40px ui-rounded, sans-serif'; ctx.lineWidth = 8;
    ctx.strokeStyle = '#0b3a28bb'; ctx.strokeText('惜しい！', canvas.width / 2, canvas.height * .24);
    ctx.fillStyle = '#ffe47b'; ctx.fillText('惜しい！', canvas.width / 2, canvas.height * .24); ctx.restore();
  }
  ctx.fillStyle = '#efffe2'; ctx.font = '800 17px ui-rounded, sans-serif'; ctx.fillText('PUTTING VIEW', 22, 34);
}

function drawCupCelebration(pin) {
  // 最後のひと転がりからカップへ沈むまでを見せ、その後に祝福を広げる。
  const elapsed = Math.max(0, performance.now() - state.cupCelebrationStart);
  const dropProgress = Math.min(1, elapsed / 360);
  const celebrateProgress = Math.max(0, Math.min(1, (elapsed - 280) / 620));
  ctx.fillStyle = '#09291c'; ctx.beginPath(); ctx.ellipse(pin.x, pin.y + 3, 17, 7, 0, 0, Math.PI * 2); ctx.fill();
  if (dropProgress < 1) {
    const ballRadius = 11 * (1 - dropProgress * .58);
    const ballY = pin.y - 26 + dropProgress * 29;
    ctx.fillStyle = '#fffdf5'; ctx.beginPath(); ctx.arc(pin.x, ballY, ballRadius, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#123d2a66'; ctx.beginPath(); ctx.ellipse(pin.x + ballRadius * .25, ballY + ballRadius * .35, ballRadius * .9, ballRadius * .28, 0, 0, Math.PI * 2); ctx.fill();
  }
  const colors = ['#f8dc54', '#f07080', '#9cdbff', '#d8f78e', '#f5b0ed'];
  for (let i = 0; i < 30; i += 1) {
    const angle = i * 2.4;
    const radius = (40 + (i % 6) * 22) * celebrateProgress;
    const x = pin.x + Math.cos(angle) * radius;
    const y = pin.y - 66 + Math.sin(angle) * radius * .6;
    ctx.save(); ctx.globalAlpha = celebrateProgress; ctx.translate(x, y); ctx.rotate(angle + celebrateProgress * 2); ctx.fillStyle = colors[i % colors.length]; ctx.fillRect(-4, -7, 8, 14); ctx.restore();
  }
  if (celebrateProgress > 0) {
    ctx.save(); ctx.globalAlpha = celebrateProgress; ctx.textAlign = 'center'; ctx.font = `900 ${30 + celebrateProgress * 12}px ui-rounded, sans-serif`; ctx.lineWidth = 8; ctx.strokeStyle = '#0b3a28bb'; ctx.strokeText('CUP IN!', canvas.width / 2, canvas.height * .27); ctx.fillStyle = '#f5ffb8'; ctx.fillText('CUP IN!', canvas.width / 2, canvas.height * .27); ctx.restore();
  }
}

function drawTapInNotice() {
  // 実際のカップインとは区別しつつ、ホールアウトが視覚的にも伝わるようにする。
  ctx.save();
  ctx.textAlign = 'center';
  ctx.font = '900 34px ui-rounded, sans-serif';
  ctx.lineWidth = 8;
  ctx.strokeStyle = '#0b3a28bb';
  ctx.strokeText('タップインしました', canvas.width / 2, canvas.height * .27);
  ctx.fillStyle = '#f5ffb8';
  ctx.fillText('タップインしました', canvas.width / 2, canvas.height * .27);
  ctx.restore();
}

function drawGreenGrid(g, rx, ry, view) {
  const slopeX = state.slopeX * view.right.x + state.slopeY * view.right.y;
  const slopeY = state.slopeX * view.forward.x + state.slopeY * view.forward.y;
  ctx.save(); ctx.beginPath(); ctx.ellipse(g.x,g.y,rx,ry,0,0,Math.PI*2); ctx.clip();
  ctx.strokeStyle = '#ecffd1b5'; ctx.lineWidth = 1.5;
  for (let i = -3; i <= 3; i++) {
    ctx.beginPath();
    for (let x = -rx; x <= rx; x += 8) { const wave = Math.sin((x / rx + i) * 2.7) * slopeX * 2 + slopeY * x / 14; const y = i * ry / 3 + wave; x === -rx ? ctx.moveTo(g.x+x,g.y+y) : ctx.lineTo(g.x+x,g.y+y); } ctx.stroke();
    ctx.beginPath();
    for (let y = -ry; y <= ry; y += 7) { const wave = Math.sin((y / ry + i) * 2.3) * slopeY * 2 + slopeX * y / 9; const x = i * rx / 3 + wave; y === -ry ? ctx.moveTo(g.x+x,g.y+y) : ctx.lineTo(g.x+x,g.y+y); } ctx.stroke();
  }
  const arrowX = g.x - rx * .35, arrowY = g.y + ry * .4; ctx.strokeStyle = '#9ee7ff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(arrowX,arrowY); ctx.lineTo(arrowX + slopeX * 4, arrowY - slopeY * 4); ctx.stroke(); ctx.fillStyle = '#9ee7ff'; ctx.beginPath(); ctx.arc(arrowX + slopeX * 4, arrowY - slopeY * 4, 3, 0, Math.PI*2); ctx.fill(); ctx.restore();
}

function drawLabels(view) {
  ctx.fillStyle = '#d9f3cf'; ctx.font = '700 18px ui-rounded, sans-serif';
  const tee = project({x:0,y:2}, view), green = project({x:0,y:188}, view); ctx.fillText('TEE', tee.x - 20, tee.y); ctx.fillText('GREEN', green.x - 35, green.y);
}

function hit() {
  if (state.animating || state.cupIn || state.awaitingNextPoint) return;
  ensureActiveRoundRecord();
  const lie = lieFor();
  if (lie === '池') { state.swingResult = null; state.ball = { x: 10, y: 70 }; state.strokes += 1; ui.aim.value = 0; queueActiveRoundSave(); setMessage('池ポチャ。1打罰で救済地点から。'); updateUI(); drawCourse(); return; }
  const intendedPlan = shotPlan();
  // UI に表示していた景色を、そのまま飛球表示の基準として固定する。
  const selectedView = cameraView();
  const impact = impactForShot();
  const plan = shotPlan(impact);
  beginShotRecord(plan);
  golfer.hit(state.ball, ui.club.value, intendedPlan.club === 'putter' && intendedPlan.lie === 'グリーン');
  // 狙いはこのショットの計算に使い切る。次の一打は常に正面から組み立てる。
  ui.aim.value = 0;
  // グリーンへ届くショットは、まず計算上の着地点へ落とし、その後の転がりを
  // 別アニメーションで見せる。グリーン外では landing と stop は同じ。
  const target = plan.landing;
  const isPutt = intendedPlan.club === 'putter' && intendedPlan.lie === 'グリーン';
  if (isPutt) { state.actualShotTrail = []; state.lastShot = null; startPutt(plan); return; }
  const start = { ...state.ball }; state.cameraAnchor = { ...start }; state.flightView = { forward: { ...selectedView.forward }, right: { ...selectedView.right }, scale: selectedView.scale }; state.flightHeight = 0; state.actualShotTrail = [{ ...start }]; state.lastShot = { landing: { ...plan.landing }, stop: { ...plan.stop } }; state.animating = true; state.strokes += 1; queueActiveRoundSave(); ui.hit.disabled = true; setMessage(`${impact.summary ?? 'インパクト'}。ボールを追っています…（水色＝実際の軌跡）`);
  const side = { x: plan.direction.y, y: -plan.direction.x };
  // 打ち出しはフェースの向きへ、横回転の影響は飛行の後半ほど大きくする。
  const launchPoint = { x: start.x + plan.direction.x * plan.range * .45 + side.x * plan.curve * .06, y: start.y + plan.direction.y * plan.range * .45 + side.y * plan.curve * .06 };
  const started = performance.now();
  function frame(now) {
    const t = Math.min(1, (now - started) / 850); const ease = 1 - Math.pow(1 - t, 3);
    const inv = 1 - ease;
    const previousBall = { ...state.ball }, previousHeight = state.flightHeight;
    state.ball = { x: inv * inv * start.x + 2 * inv * ease * launchPoint.x + ease * ease * target.x, y: inv * inv * start.y + 2 * inv * ease * launchPoint.y + ease * ease * target.y };
    // 水平方向の進行率と同じ ease を使うことで、木との高さ判定も画面上の弾道と一致する。
    state.flightHeight = Math.sin(ease * Math.PI) * flightApex(plan);
    const treeHit = treeCollisionAlong(previousBall, state.ball, previousHeight, state.flightHeight);
    if (treeHit) {
      state.ball = { ...treeHit.point }; state.flightHeight = treeHit.height;
      state.actualShotTrail.push({ ...state.ball });
      drawCourse();
      window.setTimeout(() => finishShot(treeHit.point, impact, treeHit), 180);
      return;
    }
    state.actualShotTrail.push({ ...state.ball });
    drawCourse();
    if (t < 1) requestAnimationFrame(frame);
    else if (onGreen(target)) {
      state.flightHeight = 0;
      drawCourse();
      setMessage(`${caddieLieComment('着弾', target)} グリーン上のランを確認します。`);
      updateUI();
      window.setTimeout(() => startApproachRoll(plan, impact), 650);
    } else if (plan.rollDistance > .15) {
      state.flightHeight = 0;
      drawCourse();
      setMessage(`${caddieLieComment('着弾', target)} このあと ${yards(plan.rollDistance)} yd のランを追います。`);
      updateUI();
      window.setTimeout(() => startGroundRoll(plan, impact), 650);
    } else {
      setMessage(caddieLieComment('着弾', target));
      updateUI();
      window.setTimeout(() => finishShot(target, impact), 600);
    }
  }
  requestAnimationFrame(frame);
}

// アプローチがグリーンに落ちた後の余勢を、パットと同じ傾斜・芝目モデルで転がす。
// 距離が大きい／ロフトが立つほどリリースは伸びるが、グリーン外へ転がり出ることもある。
function startApproachRoll(plan, impact) {
  const start = { ...state.ball };
  // グリーン上のランは、ショット時の景色ではなくカップ周辺を追う。
  state.flightView = null;
  // 強いウェッジショットほど初速を早く殺し、逆回転へ移りやすくする。
  const release = Math.max(.2, Math.min(6.5, plan.rollDistance * (1 + (state.greenSpeed - 1) * .18) * (1 - plan.backspin * .62)));
  const rollingDeceleration = puttRollingDeceleration();
  // 打ち手の位置では遠すぎるため、着地点の少し後ろへ固定カメラを置く。
  // ボールそのものには追従させず、転がる軌跡とカップの位置関係を見せる。
  const zoomBack = Math.min(11, Math.max(5, dist(start, world.pin) * .65 + 3));
  state.cameraAnchor = { x: start.x - plan.direction.x * zoomBack, y: start.y - plan.direction.y * zoomBack };
  let position = { ...start };
  let velocity = { x: plan.direction.x * Math.sqrt(2 * rollingDeceleration * release), y: plan.direction.y * Math.sqrt(2 * rollingDeceleration * release) };
  let lastTime;
  let elapsed = 0;
  state.approachRolling = true;
  state.approachTrail = [{ ...start }];
  state.flightHeight = 0;
  setMessage(plan.backspin >= .18
    ? 'グリーンに着地。ピシッと入った、バックスピンが効きます…'
    : 'グリーンに着地。傾斜と芝目を受けて転がります…');

  function frame(now) {
    if (!lastTime) lastTime = now;
    const dt = Math.min(.035, (now - lastTime) / 1000) * 1.25;
    lastTime = now;
    elapsed += dt;
    const previous = { ...position };
    const downhill = greenDownhillForce(position);
    velocity.x += downhill.x * dt;
    velocity.y += downhill.y * dt;
    // 回転が残る短い間だけ、進行方向とは逆へ強いブレーキをかける。
    // 十分なインパクトのウェッジなら、前進を止めて少し戻る。
    if (plan.backspin > 0 && elapsed < .75) {
      const spinBrake = plan.backspin * 2.9;
      velocity.x -= plan.direction.x * spinBrake * dt;
      velocity.y -= plan.direction.y * spinBrake * dt;
    }
    const speedBeforeFriction = Math.hypot(velocity.x, velocity.y);
    const direction = speedBeforeFriction ? { x: velocity.x / speedBeforeFriction, y: velocity.y / speedBeforeFriction } : plan.direction;
    const speed = Math.max(0, speedBeforeFriction - puttRollingResistance(direction) * dt);
    if (speedBeforeFriction > 0) { velocity.x = velocity.x / speedBeforeFriction * speed; velocity.y = velocity.y / speedBeforeFriction * speed; }
    position.x += velocity.x * dt;
    position.y += velocity.y * dt;
    // アプローチも「近くに止まったから入る」ではなく、カップを小さな許容範囲で
    // 適正速度のまま通過したときだけ入る。チップインは滅多に起きないご褒美にする。
    if (segmentDistance(previous, position, world.pin) < CUP_CAPTURE_RADIUS && speed < CUP_CAPTURE_MAX_SPEED) {
      state.approachRolling = false; state.approachTrail = [];
      finishPutt({ position: { ...world.pin }, cupIn: true, approach: true });
      return;
    }
    state.ball = { ...position };
    state.approachTrail.push({ ...position });
    drawCourse();
    if (onGreen(position) && speed > .08 && elapsed < 5) requestAnimationFrame(frame);
    else finishShot(position, impact);
  }
  requestAnimationFrame(frame);
}

// フェアウェイなどの着地後も、ロフトから決めたランを短いアニメーションで見せる。
function startGroundRoll(plan, impact) {
  const start = { ...state.ball };
  const duration = Math.min(850, 250 + plan.rollDistance * 26);
  const started = performance.now();
  state.groundRolling = true;
  state.groundTrail = [{ ...start }];
  setMessage(`着地。${yards(plan.rollDistance)} yd のランを見せます…`);
  function frame(now) {
    const t = Math.min(1, (now - started) / duration);
    // 着地直後は勢いよく、止まる直前はゆっくり転がる。
    const ease = 1 - Math.pow(1 - t, 2.4);
    state.ball = {
      x: start.x + (plan.stop.x - start.x) * ease,
      y: start.y + (plan.stop.y - start.y) * ease,
    };
    state.groundTrail.push({ ...state.ball });
    state.actualShotTrail.push({ ...state.ball });
    drawCourse();
    if (t < 1) requestAnimationFrame(frame);
    else finishShot(plan.stop, impact);
  }
  requestAnimationFrame(frame);
}

function startPutt(plan) {
  const start = { ...state.ball };
  state.flightView = null;
  // パワーから求めた距離と、実際に減速する値を同じ係数で結ぶ。
  // 平坦・無芝目なら50%はピンまで、以降はロングパットの領域へ伸びる。
  const rollingDeceleration = puttRollingDeceleration();
  const initialSpeed = Math.sqrt(2 * rollingDeceleration * Math.max(.15, plan.range));
  // 距離だけでなく、見た目のテンポも打力に結ぶ。短く持つほど有効な力は落ち、
  // ソフトタッチはゆっくり、強いタッチは勢いよく転がって見える。
  const effectiveForce = Number(ui.power.value) / 100 * (1 - Number(ui.grip.value) / 100 * .68);
  const animationRate = .45 + effectiveForce * 2.2;
  let position = { ...start };
  let velocity = { x: plan.direction.x * initialSpeed, y: plan.direction.y * initialSpeed };
  let lastTime;
  let elapsed = 0;
  let lipped = false;
  let suspense = false;
  let cupCloseup = false;
  let lineToCup = null;
  let closestCupDistance = Infinity;
  const willCupIn = predictPuttCupIn(start, velocity, plan.direction);
  state.cameraAnchor = { ...start };
  state.flightHeight = 0;
  state.puttRolling = true;
  state.puttTrail = [{ ...start }];
  state.puttResult = { cupIn: willCupIn };
  state.cupSuspense = false;
  state.puttMiss = false;
  state.puttMissStart = 0;
  state.animating = true;
  state.strokes += 1;
  queueActiveRoundSave();
  ui.hit.disabled = true;
  setMessage('グリーンを転がります…');

  function frame(now) {
    if (!lastTime) lastTime = now;
    const rawDt = Math.min(.035, (now - lastTime) / 1000);
    lastTime = now;
    const toCup = { x: world.pin.x - position.x, y: world.pin.y - position.y };
    const distanceToCup = Math.hypot(toCup.x, toCup.y);
    const movingTowardCup = velocity.x * toCup.x + velocity.y * toCup.y > 0;
    // カップ付近へ来たら、入る・外れるに関係なくカップを中心に寄る。
    // これで通過やリップアウトの最後までを、遠景にせず確認できる。
    if (!cupCloseup && distanceToCup < 3.2 && movingTowardCup) {
      state.cameraAnchor = { x: world.pin.x - plan.direction.x * 2.6, y: world.pin.y - plan.direction.y * 2.6 };
      cupCloseup = true;
    }
    // 入る球だけ、最後はカップ中心へ向かうことが目で追えるラインにする。
    // これにより、外れて見えるのに後から吸い込まれる違和感をなくす。
    if (!lineToCup && willCupIn && distanceToCup < .82 && movingTowardCup) {
      lineToCup = { start: { ...position }, startedAt: now, duration: 420 };
      state.cupSuspense = true;
      setMessage('入るか…？');
    }
    if (lineToCup) {
      const t = Math.min(1, (now - lineToCup.startedAt) / lineToCup.duration);
      const ease = 1 - Math.pow(1 - t, 2);
      position = {
        x: lineToCup.start.x + (world.pin.x - lineToCup.start.x) * ease,
        y: lineToCup.start.y + (world.pin.y - lineToCup.start.y) * ease,
      };
      state.ball = { ...position };
      state.puttTrail.push({ ...position });
      drawCourse();
      if (t < 1) requestAnimationFrame(frame);
      else finishPutt({ position: { ...world.pin }, cupIn: true, plan, start, cupCloseup: true });
      return;
    }
    const dt = rawDt * animationRate * (suspense ? .22 : 1);
    elapsed += dt;
    const previous = { ...position };
    const downhill = greenDownhillForce(position);
    // 傾斜は球を下へ引き、芝目は転がり抵抗として効く。風はパットには加えない。
    velocity.x += downhill.x * dt;
    velocity.y += downhill.y * dt;
    const speedBeforeFriction = Math.hypot(velocity.x, velocity.y);
    const direction = speedBeforeFriction ? { x: velocity.x / speedBeforeFriction, y: velocity.y / speedBeforeFriction } : plan.direction;
    const speed = Math.max(0, speedBeforeFriction - puttRollingResistance(direction) * dt);
    if (speedBeforeFriction > 0) { velocity.x = velocity.x / speedBeforeFriction * speed; velocity.y = velocity.y / speedBeforeFriction * speed; }
    position.x += velocity.x * dt;
    position.y += velocity.y * dt;

    const cupDistance = segmentDistance(previous, position, world.pin);
    closestCupDistance = Math.min(closestCupDistance, cupDistance);
    if (!lipped && cupDistance < CUP_CAPTURE_RADIUS) {
      if (willCupIn && speed < CUP_CAPTURE_MAX_SPEED) { finishPutt({ position: { ...world.pin }, cupIn: true, plan, start, cupCloseup: true }); return; }
      // 高速でカップ縁に達した球は横へ弾いて、リップアウトを見せる。
      lipped = true;
      const side = { x: -plan.direction.y, y: plan.direction.x };
      position = { x: world.pin.x + side.x * .2, y: world.pin.y + side.y * .2 };
      velocity = { x: side.x * speed * .45, y: side.y * speed * .45 };
    }
    // 通過したことは、現在位置からカップへの向きと速度が逆を向いた時点で分かる。
    // 近くを通った外れ球だけ、その直後からスローの「惜しい！」を出す。
    const passedCup = (world.pin.x - position.x) * velocity.x + (world.pin.y - position.y) * velocity.y <= 0;
    if (!suspense && !willCupIn && !lipped && passedCup && closestCupDistance < .55) {
      suspense = true;
      state.cupSuspense = true;
      setMessage('惜しい！');
    }
    state.ball = { ...position };
    state.puttTrail.push({ ...position });
    drawCourse();
    if (speed > .07 && elapsed < 8) requestAnimationFrame(frame);
    else finishPutt({ position, cupIn: false, lipped, plan, start, cupCloseup, closeCall: lipped || closestCupDistance < .55 || dist(position, world.pin) < .7 });
  }
  requestAnimationFrame(frame);
}

function finishPutt(result) {
  state.ball = { ...result.position };
  finishShotRecord(state.ball);
  state.flightHeight = 0;
  state.puttRolling = false;
  state.puttTrail = [];
  state.cupSuspense = false;
  if (result.cupIn) {
    state.cameraAnchor = null;
    state.ball = { ...world.pin };
    state.cupIn = true;
    recordHoleScore();
    state.cupCelebrationStart = performance.now();
    state.animating = true;
    setMessage(result.approach ? 'チップイン！ カップインです！' : '入ったー！ カップインです！');
    updateUI();
    function celebrate(now) {
      drawCourse();
      if (now - state.cupCelebrationStart < 1200) requestAnimationFrame(celebrate);
      else { state.animating = false; updateUI(); drawCourse(); }
    }
    requestAnimationFrame(celebrate);
    return;
  } else {
    if (finishTapInIfEligible()) return;
    state.cupCelebrationStart = 0;
    // 近い外れは直前からの寄りを保つ。大きくショートしたときも、停止球と
    // カップが同じ画面に入るボール基準の寄りへ切り替える。
    if (!result.cupCloseup) state.cameraAnchor = { ...result.position };
    const closeCall = Boolean(result.closeCall || result.lipped);
    state.puttMiss = closeCall;
    state.puttMissStart = closeCall ? performance.now() : 0;
    state.animating = true;
    const remaining = dist(state.ball, world.pin);
    const passedCup = result.plan && ((state.ball.x - world.pin.x) * result.plan.direction.x + (state.ball.y - world.pin.y) * result.plan.direction.y) > 0;
    const reachedLine = result.start && dist(result.start, state.ball) >= dist(result.start, world.pin) * .9;
    if (result.lipped) setMessage('惜しい！ カップをかすめた、強すぎです。');
    else if (closeCall && passedCup) setMessage(`惜しい！ カップを越えて残り ${yards(remaining)} yd。`);
    else if (closeCall && reachedLine) setMessage(`惜しい！ ラインを外れて残り ${yards(remaining)} yd。`);
    else setMessage(`残念！ あと ${yards(remaining)} yd、届きませんでした。`);
    updateUI();
    function holdMiss(now) {
      drawCourse();
      if (now - state.puttMissStart < 1050) requestAnimationFrame(holdMiss);
      else {
        state.puttMiss = false;
        state.puttMissStart = 0;
        state.cameraAnchor = null;
        state.animating = false;
        updateUI();
        drawCourse();
      }
    }
    requestAnimationFrame(holdMiss);
    return;
  }
}

function finishShot(target, impact = { launchError: 0, spinAxis: 0 }, treeHit = null) {
  state.ball = target;
  finishShotRecord(state.ball);
  if (state.lastShot) state.lastShot.stop = { ...target };
  state.flightHeight = 0;
  // フェアウェイ上では結果確認中に、打った時点の景色を保つ。
  // グリーン上だけはパット画面へ即座に切り替える。
  state.awaitingNextPoint = !onGreen();
  if (!state.awaitingNextPoint) {
    state.cameraAnchor = null;
    state.flightView = null;
    // グリーンオンは「次に行く」を挟まないため、フェアウェイで行っている
    // 次打のピン正面化をここでも実行する。
    aimAtPin();
  }
  state.puttRolling = false;
  state.puttTrail = [];
  state.approachRolling = false;
  state.approachTrail = [];
  state.groundRolling = false;
  state.groundTrail = [];
  if (treeHit) {
    const part = treeHit.part === 'trunk' ? '幹' : '葉';
    setMessage(`停止：木の${part}に当たって ${lieFor()}です。低くくぐるか、樹冠を越える高さを選びましょう。`);
  } else if (onGreen()) {
    if (ui.club.value !== 'putter') { ui.club.value = 'putter'; ui.power.value = 50; ui.grip.value = 0; }
    const toPin = dist(state.ball, world.pin);
    if (finishTapInIfEligible()) return;
    setMessage(`停止：グリーンオン。カップまで ${yards(toPin)} yd、格子を読んでパット。`);
  } else if (lieFor() === '池') setMessage('停止：池のすぐ手前です。次のショットは安全に。');
  else if (lieFor() === 'バンカー') setMessage('停止：バンカーです。ウェッジで脱出しましょう。');
  else {
    const directionNote = Math.abs(impact.launchError) < .15 ? '' : ` 打ち出しは${impact.launchError > 0 ? '右' : '左'}へ ${Math.abs(impact.launchError).toFixed(1)}°。`;
    const curveNote = Math.abs(impact.spinAxis) < .4 ? '' : ` ${impact.spinAxis < 0 ? 'ドロー' : 'フェード'}回転がかかりました。`;
    setMessage(`停止：${lieStatusLabel()}です。風と残り距離を読んで次の一打へ。${directionNote}${curveNote}`);
  }
  state.animating = false;
  if (state.awaitingNextPoint) setMessage(`${ui.message.textContent} 結果を確認したら「次に行く」。`);
  queueActiveRoundSave(); updateUI(); drawCourse();
}

function moveToNextPoint() {
  if (!state.awaitingNextPoint) return;
  state.awaitingNextPoint = false;
  golfer.reset();
  state.cameraAnchor = null;
  state.flightView = null;
  aimAtPin();
  // 検証表示は結果確認のためだけに残していたものなので、次打の準備で片付ける。
  state.actualShotTrail = [];
  state.lastShot = null;
  setMessage(`${caddieLieComment('到着')} 風と残り距離を読んで次の一打へ。`);
  updateUI(); drawCourse();
}

function reset() {
  const holeIndex = state.roundMode === 'practice' ? state.practiceHoleIndex : 0;
  resetScorecard();
  if (state.roundMode === 'official') randomizeOfficialWind();
  loadHole(holeIndex, false);
  if (state.roundMode === 'practice') applyPracticeWind();
  beginNewRoundRecord();
  setMessage(state.roundMode === 'practice'
    ? `HOLE ${String(holeIndex + 1).padStart(2, '0')} の練習をやり直します。${windText()} に固定しています。`
    : `公式ラウンドをHOLE 01から始めます。${windText()} です。`);
  updateUI();
}

function coursePack() {
  return {
    format: 'fairway-atelier-course', version: 1,
    title: state.courseTitle,
    hole: { number: state.holeIndex + 1, par: currentHole().par, green: { slopeX: state.slopeX, slopeY: state.slopeY, speed: state.greenSpeed, undulation: state.undulation, grainX: state.grain.x, grainY: state.grain.y } },
  };
}
function isNumberIn(value, min, max) { return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max; }
async function importPack(pack) {
  if (pack?.format === COURSE_BRIEF_FORMAT) {
    const generated = buildCourseFromBrief(pack);
    const courseId = courseIdForBrief(pack);
    activateGeneratedCourse(generated, pack, courseId);
    await registerImportedCourse(pack);
    setMessage(`「${state.courseTitle}」を ${courseHoles.length} ホールの架空コースとして創造し、この端末に登録しました。データは送信されません。`);
    updateUI(); drawCourse();
    return;
  }
  const green = pack?.hole?.green;
  if (pack?.format !== 'fairway-atelier-course' || pack?.version !== 1 || typeof pack?.title !== 'string' || !green ||
      !isNumberIn(green.slopeX, -5, 5) || !isNumberIn(green.slopeY, -5, 5) || !isNumberIn(green.speed, 1, 3) ||
      (green.undulation !== undefined && !isNumberIn(green.undulation, 0, 3)) ||
      (green.grainX !== undefined && !isNumberIn(green.grainX, -5, 5)) || (green.grainY !== undefined && !isNumberIn(green.grainY, -5, 5))) {
    throw new Error('対応していないコースパックです。');
  }
  state.courseTitle = pack.title.trim().slice(0, 40) || '名前のないコース';
  state.slopeX = green.slopeX; state.slopeY = green.slopeY; state.greenSpeed = green.speed; state.undulation = green.undulation ?? 2;
  state.grain = { x: green.grainX ?? -2, y: green.grainY ?? 4 };
  ui.slopeX.value = state.slopeX; ui.slopeY.value = state.slopeY; ui.greenSpeed.value = state.greenSpeed; ui.undulation.value = state.undulation; ui.grainX.value = state.grain.x; ui.grainY.value = state.grain.y;
  setMessage(`「${state.courseTitle}」を端末から読み込みました。データは送信されません。`);
  updateUI(); drawCourse();
}
function exportPack() {
  state.courseTitle = ui.courseTitle.value.trim().slice(0, 40) || '名前のないコース';
  const blob = new Blob([JSON.stringify(coursePack(), null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob); const link = document.createElement('a');
  link.href = url; link.download = `${state.courseTitle.replaceAll(/[^a-zA-Z0-9ぁ-んァ-ヶ一-龠_-]/g, '_') || 'course'}.fairway.json`;
  document.body.append(link); link.click(); link.remove(); URL.revokeObjectURL(url);
  setMessage('コースパックをこの端末に保存しました。公開サイトへは送信されません。'); updateUI();
}

[ui.aim, ui.power, ui.grip, ui.club, ui.shotShape].forEach(el => el.addEventListener('input', () => { updateUI(); drawCourse(); }));
function nudgeAim(delta) {
  const next = Math.max(Number(ui.aim.min), Math.min(Number(ui.aim.max), Number(ui.aim.value) + delta));
  if (next === Number(ui.aim.value)) return;
  ui.aim.value = String(next);
  updateUI(); drawCourse();
}
ui.aimLeft.addEventListener('click', () => nudgeAim(-.5));
ui.aimRight.addEventListener('click', () => nudgeAim(.5));
function setCoarseAimFromMap(event) {
  const rect = ui.aimMap.getBoundingClientRect();
  const dx = (event.clientX - rect.left - rect.width / 2) / rect.width;
  const dy = -(event.clientY - rect.top - rect.height / 2) / rect.height;
  if (Math.hypot(dx, dy) < .05) return;
  const view = cameraView(), worldDirection = { x: view.right.x * dx + view.forward.x * dy, y: view.right.y * dx + view.forward.y * dy };
  const base = cameraView(false);
  const desired = Math.atan2(worldDirection.x * base.right.x + worldDirection.y * base.right.y, worldDirection.x * base.forward.x + worldDirection.y * base.forward.y) * 180 / Math.PI;
  state.coarseAim = wrapAim(desired - Number(ui.aim.value));
  updateUI(); drawCourse();
}
ui.aimMap.addEventListener('pointerdown', event => { aimMapDragging = true; ui.aimMap.setPointerCapture(event.pointerId); setCoarseAimFromMap(event); });
ui.aimMap.addEventListener('pointermove', event => { if (aimMapDragging) setCoarseAimFromMap(event); });
ui.aimMap.addEventListener('pointerup', () => { aimMapDragging = false; });
ui.aimMap.addEventListener('pointercancel', () => { aimMapDragging = false; });
ui.experience.addEventListener('input', () => { state.experience = Number(ui.experience.value); updateUI(); drawCourse(); });
ui.headSpeed.addEventListener('input', () => { state.headSpeed = Number(ui.headSpeed.value); updateUI(); drawCourse(); });
ui.hit.addEventListener('pointerdown', (event) => {
  if (event.button !== 0) return;
  ui.hit.setPointerCapture(event.pointerId);
  swingPressed();
});
ui.hit.addEventListener('pointerup', releaseBackswing);
ui.hit.addEventListener('pointercancel', () => resetSwing());
ui.hit.addEventListener('contextmenu', (event) => event.preventDefault());
// 狙いのスライダーやボタンにフォーカスがあっても、Space はスイングに使う。
window.addEventListener('keydown', (event) => {
  if (event.code === 'Escape' && swing.phase !== 'ready') resetSwing();
  if (event.code !== 'Space' || document.body.dataset.screen === 'settings' || document.querySelector('dialog[open]')) return;
  event.preventDefault();
  if (!event.repeat) swingPressed();
});
window.addEventListener('keyup', (event) => {
  if (event.code !== 'Space' || document.querySelector('dialog[open]')) return;
  event.preventDefault();
  releaseBackswing();
});
window.addEventListener('blur', () => { if (swing.phase === 'top' || swing.phase === 'putt-strength') resetSwing(); });
ui.nextPoint.addEventListener('click', moveToNextPoint); ui.nextHole.addEventListener('click', advanceHole);
ui.reset.addEventListener('click', () => { reset(); showScreen('play'); });
ui.openSettings.addEventListener('click', () => showScreen('settings'));
ui.closeSettings.addEventListener('click', () => showScreen('play'));
ui.scoreCard.addEventListener('click', () => { renderScorecard(); showScoreHistory(false); ui.scoreDialog.showModal(); });
ui.showCurrentScore.addEventListener('click', () => showScoreHistory(false));
ui.showScoreHistory.addEventListener('click', () => showScoreHistory(true));
ui.showShotReview.addEventListener('click', showShotReview);
ui.reviewHole.addEventListener('change', drawShotReview);
ui.openAimMap.addEventListener('click', () => { ui.aimMapDialog.showModal(); drawAimMap(); });
window.addEventListener('resize', () => { layoutCourseControls(); drawCourse(); });
ui.roundMode.addEventListener('change', updateRoundModeControls);
ui.startRound.addEventListener('click', () => { startSelectedRound(); showScreen('play'); });
ui.readGreen.addEventListener('change', () => { state.readGreen = ui.readGreen.checked; updateUI(); drawCourse(); });
ui.viewHeight.addEventListener('input', () => { state.viewHeight = Number(ui.viewHeight.value); updateUI(); drawCourse(); });
ui.studio.addEventListener('click', () => ui.dialog.showModal());
function terrainChange() {
  state.slopeX = Number(ui.slopeX.value); state.slopeY = Number(ui.slopeY.value); state.greenSpeed = Number(ui.greenSpeed.value); state.undulation = Number(ui.undulation.value); state.grain = { x: Number(ui.grainX.value), y: Number(ui.grainY.value) };
  if (state.activeCourseId !== BUNDLED_COURSE_ID) {
    currentHole().terrain = { slopeX: state.slopeX, slopeY: state.slopeY, speed: state.greenSpeed, undulation: state.undulation, grainX: state.grain.x, grainY: state.grain.y };
    queueActiveCourseSave();
  }
  updateUI(); drawCourse();
}
[ui.slopeX, ui.slopeY, ui.greenSpeed, ui.undulation, ui.grainX, ui.grainY].forEach(el => el.addEventListener('input', terrainChange));
ui.restoreTerrain.addEventListener('click', () => { ui.slopeX.value = 2; ui.slopeY.value = 1; ui.greenSpeed.value = 2; ui.undulation.value = 2; ui.grainX.value = -2; ui.grainY.value = 4; terrainChange(); });
ui.courseTitle.addEventListener('input', () => { state.courseTitle = ui.courseTitle.value.slice(0, 40); queueActiveCourseSave(); updateUI(); });
ui.exportCourse.addEventListener('click', exportPack);
ui.importCourse.addEventListener('click', () => ui.courseFile.click());
ui.openLayoutEditor.addEventListener('click', openLayoutEditor);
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
const overwriteButtons = [document.querySelector('#overwriteLayoutFile'), document.querySelector('#chooseLayoutFile')];
if (window.showOpenFilePicker && overwriteButtons.every(Boolean)) {
  overwriteButtons.forEach((button, index) => { button.hidden = false; button.addEventListener('click', () => overwriteCourseFile(index === 1)); });
}
function openVirtualSpace(page) {
  if (!layoutDraft) return;
  const reviewId = `review-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const review = {
    id: reviewId,
    title: layoutDraft.title,
    sourceBrief: cloneCourseData(layoutDraft),
    activeHole: Number(ui.layoutHole.value),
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
    ui.layoutPreviewSummary.textContent = `仮想空間を開けませんでした: ${error.message}`;
  }
}
ui.openVirtualReview.addEventListener('click', () => openVirtualSpace('review.html'));
document.querySelector('#openVirtualPlay').addEventListener('click', () => openVirtualSpace('../play/'));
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
  const generated = buildCourseFromBrief(layoutDraft);
  activateGeneratedCourse(generated, layoutDraft, state.activeCourseId);
  await saveActiveCourseSnapshot();
  setMessage(`「${state.courseTitle}」のレイアウト変更を反映しました。`);
  updateUI(); drawCourse();
}
ui.applyLayoutChanges.addEventListener('click', async () => {
  if (!layoutDraft) return;
  try {
    await applyLayoutDraft();
    // 画面は閉じず、続けて編集やレビューができるようにする。
    ui.layoutPreviewSummary.textContent = `コースへ反映しました（${new Date().toLocaleTimeString('ja-JP')}）。このまま編集を続けられます。`;
  } catch (error) { ui.layoutPreviewSummary.textContent = `変更を反映できませんでした: ${error.message}`; }
});
ui.courseFile.addEventListener('change', async () => {
  const [file] = ui.courseFile.files;
  if (!file) return;
  try { await importPack(JSON.parse(await file.text())); }
  catch (error) { setMessage(`読み込めませんでした: ${error.message}`); }
  ui.courseFile.value = '';
});
ui.savedCourses.addEventListener('change', () => { ui.deleteSavedCourse.disabled = ui.savedCourses.value === BUNDLED_COURSE_ID; });
ui.loadSavedCourse.addEventListener('click', async () => {
  try { await loadRegisteredCourse(ui.savedCourses.value); startSelectedRound(); showScreen('play'); }
  catch (error) { ui.courseLibraryInfo.textContent = `読み込めませんでした: ${error.message}`; }
});
ui.resumeRound.addEventListener('click', async () => {
  try { await resumeSavedRound(); showScreen('play'); }
  catch (error) { ui.roundResumeInfo.textContent = `再開できませんでした: ${error.message}`; }
});
ui.deleteSavedCourse.addEventListener('click', async () => {
  const courseId = ui.savedCourses.value;
  if (courseId === BUNDLED_COURSE_ID || !window.confirm('選択したコースをこの端末から削除しますか？ 元のJSONファイルは削除されません。')) return;
  try {
    if (courseId === state.activeCourseId) { activateBundledCourse(); await setActiveCourseId(BUNDLED_COURSE_ID); }
    await databaseDelete('courses', courseId);
    await refreshCourseLibrary();
    setMessage('コースをこの端末の登録一覧から削除しました。');
    updateUI(); drawCourse();
  } catch (error) { ui.courseLibraryInfo.textContent = `削除できませんでした: ${error.message}`; }
});
setPracticeHoleOptions();
setLayoutEditorAvailability();
updateRoundModeControls();
randomizeOfficialWind();
loadHole(0);
initializeCourseLibrary();

// スイングメーターに合わせてアバターを動かす。姿勢が変わった時だけ描き直す。
function animateGolfer(now) {
  const busy = state.animating || state.awaitingNextPoint || Boolean(state.puttMiss) || state.puttRolling;
  if (golfer.update(now, swing, ui.club.value, busy)) drawCourse();
  requestAnimationFrame(animateGolfer);
}
requestAnimationFrame(animateGolfer);
