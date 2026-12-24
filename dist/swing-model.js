// 胸を基準にしたスイングモデル（docs/07_スイング動作モデル.md）。
// 世界座標: x=目標方向、y=上、z=ボール側。長さは身長=1。右打ち。
// 胸の座標: [左, 背骨に沿って上, 胸の正面]。原点は首の付け根。
// swing.html と range.html の共通モデル。
function createSwingModel({ club: CLUB = .62, ballX = .12 } = {}) {
const add = (...v) => v.reduce((a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]);
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const sub = (a, b) => add(a, mul(b, -1));
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a) => Math.hypot(...a);
const unit = (a) => mul(a, 1 / (len(a) || 1));

const BEND = 35 * Math.PI / 180; // 前傾角
const spine = (bend) => [0, Math.cos(bend), Math.sin(bend)];
const LEFT = [1, 0, 0];
const PELVIS = [0, .52, -.06];
const NECK = add(PELVIS, mul(spine(BEND), .29));
const UPPER_ARM = .18, FOREARM = .17;

// 胸を turn 度ひねった時の向き。＋が左（目標側）。
function chest(turn, bend = BEND) {
  const a = turn * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  const forward = [0, -Math.sin(bend), Math.cos(bend)];
  return { left: add(mul(LEFT, c), mul(forward, -s)), up: spine(bend), forward: add(mul(forward, c), mul(LEFT, s)) };
}
const toWorld = (f, v) => add(mul(f.left, v[0]), mul(f.up, v[1]), mul(f.forward, v[2]));
const toChest = (f, v) => [dot(v, f.left), dot(v, f.up), dot(v, f.forward)];

const ADDRESS_GRIP = [.02, -.27, .17];
// ボールの位置は、アドレスでヘッドが地面に届く距離から決める。短いクラブほど体に近い。
const addressHands = add(NECK, toWorld(chest(0), ADDRESS_GRIP));
const BALL = [ballX, .012, addressHands[2] + Math.sqrt(CLUB ** 2 - (addressHands[1] - .012) ** 2 - (ballX - addressHands[0]) ** 2)];
const ADDRESS_CLUB = toChest(chest(0), unit(sub(BALL, add(NECK, toWorld(chest(0), ADDRESS_GRIP)))));
const IMPACT_GRIP = [.05, -.27, .17];
const IMPACT_CLUB = toChest(chest(0), unit(sub(BALL, add(NECK, toWorld(chest(0), IMPACT_GRIP)))));
const FINISH_BEND = 8 * Math.PI / 180; // フィニッシュは体を起こす

// 後方から見た「ボール→胸」の直線。テイクバックのヘッドはこの線と延長線に沿わせる。
const planeZ = (y) => BALL[2] + (y - BALL[1]) * (NECK[2] - BALL[2]) / (NECK[1] - BALL[1]);
// 指定した胸の向きと手元から、ヘッドが高さ height で線上に来るシャフトの向き（世界座標）。
// side はヘッドが手元より目標側(+1)か反対側(-1)か。
function onPlane(turn, grip, height, side = -1) {
  const g = add(NECK, toWorld(chest(turn), grip));
  const dy = height - g[1], dz = planeZ(height) - g[2];
  return unit([side * Math.sqrt(Math.max(0, CLUB * CLUB - dy * dy - dz * dz)), dy, dz]);
}

// トップ（右肩）とフィニッシュ（左肩）は鏡合わせ。片方を決めれば、もう片方は左右を反転する。
const FINISH_GRIP = [.07, .04, .16];
const FINISH_WORLD = [-.88, .2, -.43];
const mirror = (v) => [-v[0], v[1], v[2]];
const TOP_GRIP = mirror(FINISH_GRIP);
const TOP_CLUB = mirror(toChest(chest(90, FINISH_BEND), unit(FINISH_WORLD)));

// t: 進行度、turn: 胸のひねり、grip: 胸から見た手元、club: 胸から見たシャフトの向き
const KEYS = [
  { t: 0, name: 'アドレス', turn: 0, grip: ADDRESS_GRIP, club: ADDRESS_CLUB },
  { t: .2, name: 'テイクバック（手は動かさず胸を回す）', turn: -45, grip: ADDRESS_GRIP, world: onPlane(-45, ADDRESS_GRIP, .2) },
  { t: .3, name: 'テイクバック（手元を上げ始める）', turn: -70, grip: [0, -.17, .25], world: onPlane(-70, [0, -.17, .25], .62) },
  { t: .4, name: 'ハーフトップ（手元は肩の高さ）', turn: -90, grip: [0, -.03, .31], world: onPlane(-90, [0, -.03, .31], 1.15) },
  { t: .55, name: 'トップ（右肩に担ぐ）', turn: -90, grip: TOP_GRIP, club: TOP_CLUB },
  { t: .64, name: '切り返し（手を落とす）', turn: -70, grip: [0, -.12, .25], world: onPlane(-70, [0, -.12, .25], 1.05, 1) },
  { t: .72, name: 'ダウンスイング（ひねりを戻す）', turn: -35, grip: [0, -.23, .2], world: onPlane(-35, [0, -.23, .2], .9) },
  { t: .76, name: 'ダウンスイング（ひねりを戻す）', turn: -17, grip: [.02, -.26, .18], world: onPlane(-17, [.02, -.26, .18], .35) },
  { t: .8, name: 'インパクト', turn: 0, grip: IMPACT_GRIP, club: IMPACT_CLUB },
  // インパクト後はテイクバックの逆。ヘッドは線より上に出さず、目標方向へ低く振り抜く。
  { t: .83, name: 'フォロー（低く振り抜く）', turn: 22, grip: ADDRESS_GRIP, world: onPlane(22, ADDRESS_GRIP, .065, 1) },
  { t: .86, name: 'フォロー（低く振り抜く）', turn: 45, grip: ADDRESS_GRIP, world: onPlane(45, ADDRESS_GRIP, .19, 1) },
  { t: .895, name: 'ハイフォロー', turn: 70, grip: [0, -.17, .25], world: onPlane(70, [0, -.17, .25], .6, 1) },
  { t: .925, name: 'ハイフォロー', turn: 90, grip: [0, -.03, .31], world: onPlane(90, [0, -.03, .31], 1.13, 1) },
  { t: 1, name: 'フィニッシュ（左肩に担ぐ）', turn: 90, grip: FINISH_GRIP, world: FINISH_WORLD },
];

// シャフトの向きは球面補間（長さを保ったまま回す）。
function slerp(a, b, m) {
  a = unit(a); b = unit(b);
  const o = Math.acos(Math.max(-1, Math.min(1, dot(a, b))));
  if (o < .001) return a;
  return add(mul(a, Math.sin((1 - m) * o) / Math.sin(o)), mul(b, Math.sin(m * o) / Math.sin(o)));
}

// 2 本の骨（上腕と前腕、腿とすね）の中間関節を求める。pole は曲げる向き。
function joint(root, end, a, b, pole) {
  const d = sub(end, root), l = Math.min(len(d), a + b - .0005), n = unit(d);
  const along = (a * a - b * b + l * l) / (2 * l);
  const side = unit(sub(pole, mul(n, dot(pole, n))));
  return add(root, mul(n, along), mul(side, Math.sqrt(Math.max(0, a * a - along * along))));
}

function pose(t, hipRatio = .3, keys = KEYS) {
  let i = 0;
  while (i < keys.length - 2 && t > keys[i + 1].t) i += 1;
  const a = keys[i], b = keys[i + 1];
  let m = Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t)));
  if (i === keys.length - 2) m *= 2 - m; // 最後は減速して止める
  const mix = (p, q) => p + (q - p) * m;
  const turn = mix(a.turn, b.turn);
  // インパクト後は骨盤が目標側へ出て、上体が起きる。
  const release = Math.max(0, Math.min(1, (t - .72) / .28));
  const rise = Math.max(0, Math.min(1, (t - .925) / .075));
  const bend = BEND + (FINISH_BEND - BEND) * rise;
  const pelvis = add(PELVIS, [.09 * release, .02 * rise, .04 * rise]);
  const neck = add(pelvis, mul(spine(bend), .29), [-.06 * release, 0, 0]);
  const frame = chest(turn, bend);
  const gripLocal = a.grip.map((v, k) => mix(v, b.grip[k]));
  // インパクトまでは胸を基準に、フォロー後半は世界の向きで補間する。
  const worldClub = (k) => k.world ?? toWorld(chest(k.turn, BEND + (FINISH_BEND - BEND) * Math.max(0, Math.min(1, (k.t - .925) / .075))), k.club);
  const clubDir = a.world || b.world ? slerp(worldClub(a), worldClub(b), m) : toWorld(frame, slerp(a.club, b.club, m));
  const shoulder = (s) => add(neck, toWorld(frame, [s * .115, -.025, 0]));
  const leftShoulder = shoulder(1), rightShoulder = shoulder(-1);
  // 腕の長さは固定。届かない位置の手元は肩側へ引き寄せる。
  let grip = add(neck, toWorld(frame, gripLocal));
  for (let k = 0; k < 3; k += 1) {
    for (const s of [leftShoulder, rightShoulder]) {
      const d = sub(grip, s);
      if (len(d) > UPPER_ARM + FOREARM) grip = add(s, mul(unit(d), UPPER_ARM + FOREARM));
    }
  }
  const head = add(neck, mul(spine(bend), .1));
  const clubHead = add(grip, mul(unit(clubDir), CLUB));
  const elbow = (s, sign) => joint(s, grip, UPPER_ARM, FOREARM, add(mul(frame.left, sign * .6), [0, -1, 0]));

  // 腰は胸より小さく回す。インパクト後は目標を向くまで回る。
  const hipTurn = (turn * hipRatio * (1 - release) + (release * 85 + turn * hipRatio * (1 - release) * release)) * Math.PI / 180;
  const hipLeft = [Math.cos(hipTurn), 0, -Math.sin(hipTurn)];
  const leftHip = add(pelvis, mul(hipLeft, .08)), rightHip = add(pelvis, mul(hipLeft, -.08));
  const heel = Math.max(0, Math.min(1, (t - .76) / .2));
  const leftFoot = [.19, .015, .02], rightFoot = [-.19 + .07 * heel, .015 + .08 * heel, .02];
  const knee = (hip, foot, inward) => joint(hip, foot, .27, .26, [inward, 0, 1 - inward * .8]);

  // 視線。インパクト直後まではボールを見て、その後は目標方向へ上げる。
  const look = Math.max(0, Math.min(1, (t - .84) / .12));
  const gaze = unit(add(mul(unit(sub(BALL, head)), 1 - look), mul([1, -.1, 0], look)));

  return {
    gaze, name: (m < .5 ? a : b).name, turn, hipTurn: hipTurn * 180 / Math.PI, gripLocal,
    chestForward: frame.forward, clubDir: unit(clubDir), head, neck, pelvis, leftShoulder, rightShoulder,
    leftElbow: elbow(leftShoulder, 1), rightElbow: elbow(rightShoulder, -1), grip, clubHead,
    leftHip, rightHip, leftKnee: knee(leftHip, leftFoot, 0), rightKnee: knee(rightHip, rightFoot, Math.sin(hipTurn) * release), leftFoot, rightFoot,
  };
}

// 途中の深さで切り返しても、その姿勢からそのまま下ろせる経路を作る。
// ハーフトップより浅い時は、手を落とす局面を省いてインパクトへ向かう。
function downswing(topT) {
  const p = pose(topT);
  const start = { t: .55, name: p.name, turn: p.turn, grip: p.gripLocal, world: p.clubDir };
  return [start, ...KEYS.filter((k) => k.t >= (topT >= .36 ? .64 : .76))];
}

return { KEYS, BALL, NECK, chest, planeZ, pose, downswing };
}
