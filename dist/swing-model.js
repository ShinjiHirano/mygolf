// 胸を基準にしたスイングモデル（docs/07_スイング動作モデル.md）。
// 世界座標: x=目標方向、y=上、z=ボール側。長さは身長=1。右打ち。
// 胸の座標: [左, 背骨に沿って上, 胸の正面]。原点は首の付け根。
// swing.html と range.html の共通モデル。
function createSwingModel({ club: CLUB = .62, ballX = .12, wood: WOOD = true, loft: LOFT = 34, putter: PUTTER = false, cc: CC = 460, bend = 33, reach = 12 } = {}) {
// bend はアドレスの前傾角、reach は手元が肩の真下から前へ出る角度（度）。既定値はドライバー。
// 短いクラブほど前傾を深く、手元を体に近づける。
const add = (...v) => v.reduce((a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]);
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const sub = (a, b) => add(a, mul(b, -1));
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a) => Math.hypot(...a);
const unit = (a) => mul(a, 1 / (len(a) || 1));

const BEND = bend * Math.PI / 180; // 前傾角
const spine = (bend) => [0, Math.cos(bend), Math.sin(bend)];
const LEFT = [1, 0, 0];
const PELVIS = [0, .52, -.06];
const NECK = add(PELVIS, mul(spine(BEND), .29));
const UPPER_ARM = .18, FOREARM = .17;
// 伸ばした腕の肩から手元まで。全長よりわずかに短くして、突っ張らない伸び方にする。
const STRAIGHT = .348;
const SHOULDER_REACH = .045; // 腕を伸ばすために肩が前へ出られる量
const CHEST_CENTER = [0, -.025, 0]; // 両肩の中点（胸の座標）
// 両腕を伸ばした手元。向きは変えず、胸からの距離だけをそろえる。
const extend = (grip) => add(CHEST_CENTER, mul(unit(sub(grip, CHEST_CENTER)), .33));

// 胸を turn 度ひねった時の向き。＋が左（目標側）。
function chest(turn, bend = BEND) {
  const a = turn * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  const forward = [0, -Math.sin(bend), Math.cos(bend)];
  return { left: add(mul(LEFT, c), mul(forward, -s)), up: spine(bend), forward: add(mul(forward, c), mul(LEFT, s)) };
}
const toWorld = (f, v) => add(mul(f.left, v[0]), mul(f.up, v[1]), mul(f.forward, v[2]));
const toChest = (f, v) => [dot(v, f.left), dot(v, f.up), dot(v, f.forward)];

const BALL_Y = .012;
const armAngle = (reach + bend) * Math.PI / 180;
const shoulders = add(NECK, toWorld(chest(0), CHEST_CENTER));
let ADDRESS_GRIP = extend(add(CHEST_CENTER, [.02, -.33 * Math.cos(armAngle), .33 * Math.sin(armAngle)]));
// パターは顔を下に向け、目の真下にボールを置く。EYE_FORWARD は頭の中心から目が前に出る長さ。
const HEAD_BEND = PUTTER ? 70 * Math.PI / 180 : null, EYE_FORWARD = .018;
let BALL;
if (PUTTER) {
  // 手元は肩の真下。シャフトの長さが合う高さまで、肘を曲げて手元を上げる。
  BALL = [ballX, BALL_Y, NECK[2] + .1 * Math.sin(HEAD_BEND) + EYE_FORWARD];
  const x = .02, z = shoulders[2], y = BALL_Y + Math.sqrt(CLUB ** 2 - (BALL[2] - z) ** 2 - (ballX - x) ** 2);
  ADDRESS_GRIP = toChest(chest(0), sub([x, y, z], NECK));
} else {
  // ボールの位置は、アドレスでヘッドが地面に届く距離から決める。短いクラブほど体に近い。
  const hands = add(NECK, toWorld(chest(0), ADDRESS_GRIP));
  BALL = [ballX, BALL_Y, hands[2] + Math.sqrt(CLUB ** 2 - (hands[1] - BALL_Y) ** 2 - (ballX - hands[0]) ** 2)];
}
const ADDRESS_CLUB = toChest(chest(0), unit(sub(BALL, add(NECK, toWorld(chest(0), ADDRESS_GRIP)))));
const IMPACT_GRIP = ADDRESS_GRIP; // 手は胸の前に置いたまま。体の回転だけで戻ってくる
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

// トップは右手首を甲側に折ってヘッドを背中側へ回しながら、胸を90°より深くねじ込んで、手元を肩から頭の高さまで上げる。
// シャフトの向きはフィニッシュの左右反転。フィニッシュは左肩に担ぎ、左の肘をたたむ。
const FINISH_GRIP = [.13, .11, .205];
const FINISH_WORLD = [-.88, .2, -.43];
const mirror = (v) => [-v[0], v[1], v[2]];
const TOP_CLUB = mirror(toChest(chest(90, FINISH_BEND), unit(FINISH_WORLD)));

const WAIST_GRIP = extend([0, -.17, .25]);
const SHOULDER_GRIP = extend([0, -.03, .31]);
const TOP_GRIP = extend([-.04, .11, .28]);
// インパクト直前の手元は、アドレスで前に出した分に合わせてずらす。
const shift = sub(ADDRESS_GRIP, extend([.02, -.27, .17]));
const NEAR_GRIP = extend(add([.02, -.26, .18], shift));
// t: 進行度、turn: 胸のひねり、grip: 胸から見た手元、club: 胸から見たシャフトの向き
const KEYS = [
  { t: 0, name: 'アドレス', turn: 0, grip: ADDRESS_GRIP, club: ADDRESS_CLUB },
  { t: .2, name: 'テイクバック（手は動かさず胸を回す）', turn: -45, grip: ADDRESS_GRIP, world: onPlane(-45, ADDRESS_GRIP, .2) },
  { t: .3, name: 'テイクバック（手元を上げ始める）', turn: -70, grip: WAIST_GRIP, world: onPlane(-70, WAIST_GRIP, .62) },
  { t: .4, name: 'ハーフトップ（手元は肩の高さ）', turn: -90, grip: SHOULDER_GRIP, world: onPlane(-90, SHOULDER_GRIP, 1.15) },
  { t: .55, name: 'トップ（ねじ込んで深くする）', turn: -105, grip: TOP_GRIP, club: TOP_CLUB },
  // 切り返しで手首を戻し、手元も下ろしてハーフトップの形にし、そこからひねり戻しで大きな円弧を描いて下ろす。
  { t: .64, name: '切り返し（手首を戻す）', turn: -75, grip: SHOULDER_GRIP, world: onPlane(-75, SHOULDER_GRIP, 1.12) },
  { t: .72, name: 'ダウンスイング（袈裟懸け）', turn: -40, grip: WAIST_GRIP, world: onPlane(-40, WAIST_GRIP, .68) },
  { t: .76, name: 'ダウンスイング（袈裟懸け）', turn: -20, grip: NEAR_GRIP, world: onPlane(-20, NEAR_GRIP, .32) },
  { t: .8, name: 'インパクト', turn: 0, grip: IMPACT_GRIP, club: IMPACT_CLUB },
  // インパクト後はテイクバックの逆。ヘッドは線より上に出さず、目標方向へ低く振り抜く。
  { t: .83, name: 'フォロー（低く振り抜く）', turn: 22, grip: ADDRESS_GRIP, world: onPlane(22, ADDRESS_GRIP, .065, 1) },
  { t: .86, name: 'フォロー（低く振り抜く）', turn: 45, grip: ADDRESS_GRIP, world: onPlane(45, ADDRESS_GRIP, .19, 1) },
  { t: .895, name: 'ハイフォロー', turn: 70, grip: WAIST_GRIP, world: onPlane(70, WAIST_GRIP, .6, 1) },
  { t: .925, name: 'ハイフォロー', turn: 90, grip: SHOULDER_GRIP, world: onPlane(90, SHOULDER_GRIP, 1.13, 1) },
  { t: 1, name: 'フィニッシュ（左肩に担ぐ）', turn: 90, grip: FINISH_GRIP, world: FINISH_WORLD },
];

// ヘッドの向き（胸の座標）。アドレスでフェースは目標を向き、トゥは体と反対側を向く。
// アドレスではソールが地面に平らにつく（シャフトの傾きはホーゼルの角度で吸収する）。
const FACE = toChest(chest(0), [1, 0, 0]);
const TOE = toChest(chest(0), [0, 0, 1]);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
// 手首は自分からは返さない。胸と一緒に回り、シャフトが傾いた分だけヘッドも傾く。
function headAxes(frame, clubDir) {
  const to = unit(toChest(frame, clubDir)), k = cross(ADDRESS_CLUB, to), s = len(k), c = dot(ADDRESS_CLUB, to), axis = unit(k);
  const turnWith = (v) => toWorld(frame, add(mul(v, c), mul(cross(axis, v), s), mul(axis, dot(axis, v) * (1 - c))));
  return { face: turnWith(FACE), toe: turnWith(TOE) };
}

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

// インサイドイン。ヘッドを「ボール→胸」の面の上に保つと、後方からは直線に沿い、
// 上から見るとボールの位置で体から一番離れて、手前も先も内側に入る。
// 要所（KEYS）の間の補間で面から外れる分を、シャフトを最小限だけ回して戻す。手元は動かさない。
const PLANE_SLOPE = (NECK[2] - BALL[2]) / (NECK[1] - BALL[1]);
const PLANE_NORMAL = unit([0, -PLANE_SLOPE, 1]);
const ease = (from, to, v) => { const x = Math.max(0, Math.min(1, (v - from) / (to - from))); return x * x * (3 - 2 * x); };
// 面に乗せる割合。トップとフィニッシュで担ぐ所は面から外れるので、前後で少しずつ効かせる。パターは振り子なので対象外。
const planeWeight = (t) => (PUTTER ? 0 : Math.max(1 - ease(.4, .55, t), ease(.55, .64, t) * (1 - ease(.895, .925, t))));
function onSwingPlane(grip, clubDir, weight) {
  const height = dot(sub([0, grip[1], planeZ(grip[1])], [0, grip[1], grip[2]]), PLANE_NORMAL) / CLUB;
  const across = dot(clubDir, PLANE_NORMAL), along = unit(sub(clubDir, mul(PLANE_NORMAL, across)));
  const target = across + (Math.max(-1, Math.min(1, height)) - across) * weight;
  return add(mul(PLANE_NORMAL, target), mul(along, Math.sqrt(1 - target * target)));
}

function pose(t, hipRatio = .3, keys = KEYS) {
  let i = 0;
  while (i < keys.length - 2 && t > keys[i + 1].t) i += 1;
  const a = keys[i], b = keys[i + 1];
  let m = Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t)));
  const mix = (p, q) => p + (q - p) * m;
  const turn = mix(a.turn, b.turn);
  // インパクト後は骨盤が目標側へ出て、上体が起きる。
  const release = Math.max(0, Math.min(1, (t - .72) / .28));
  const rise = Math.max(0, Math.min(1, (t - .925) / .075));
  const lean = BEND + (FINISH_BEND - BEND) * rise;
  const pelvis = add(PELVIS, [.09 * release, .02 * rise, .04 * rise]);
  const neck = add(pelvis, mul(spine(lean), .29), [-.06 * release, 0, 0]);
  const frame = chest(turn, lean);
  let gripLocal = a.grip.map((v, k) => mix(v, b.grip[k]));
  // インパクトまでは胸を基準に、フォロー後半は世界の向きで補間する。
  const worldClub = (k) => k.world ?? toWorld(chest(k.turn, BEND + (FINISH_BEND - BEND) * Math.max(0, Math.min(1, (k.t - .925) / .075))), k.club);
  let clubDir = a.world || b.world ? slerp(worldClub(a), worldClub(b), m) : toWorld(frame, slerp(a.club, b.club, m));
  const shoulder = (s) => add(neck, toWorld(frame, [s * .115, -.025, 0]));
  const leftShoulder = shoulder(1), rightShoulder = shoulder(-1);
  // 腕を伸ばす度合い。左はフィニッシュで担ぐまで、右はトップで担ぐ間だけ肘をたたむ。
  const ramp = (from, to) => { const x = Math.max(0, Math.min(1, (t - from) / (to - from))); return x * x * (3 - 2 * x); };
  // パターは両肘を軽く曲げたまま打つ。
  const leftStraight = PUTTER ? 0 : 1 - ramp(.925, 1);
  const from = keys.partial?.straight ?? 0; // 途中で切り返した時の、右腕の伸び
  const rightStraight = PUTTER ? 0 : t < .55 ? 1 - ramp(.4, .55) : from + (1 - from) * ramp(.55, .72);
  // 腕の長さは固定。片腕だけ伸ばす間は、その肩から手元までの長さを保つ。
  let grip = add(neck, toWorld(frame, gripLocal));
  const hold = (s, weight) => {
    const d = sub(grip, s);
    grip = add(s, mul(unit(d), len(d) + (STRAIGHT - len(d)) * weight));
  };
  hold(leftShoulder, leftStraight * (1 - rightStraight));
  hold(rightShoulder, rightStraight * (1 - leftStraight));
  // 届かない位置の手元は肩側へ引き寄せる。
  for (let k = 0; k < 3; k += 1) {
    for (const s of [leftShoulder, rightShoulder]) {
      const d = sub(grip, s);
      if (len(d) > STRAIGHT + SHOULDER_REACH) grip = add(s, mul(unit(d), STRAIGHT + SHOULDER_REACH));
    }
  }
  gripLocal = toChest(frame, sub(grip, neck));
  clubDir = onSwingPlane(grip, unit(clubDir), planeWeight(t));
  // 伸ばす腕は、肩を手元の方へ出し入れして長さを合わせる。
  const reach = (s, weight) => {
    const d = sub(grip, s), move = Math.max(-SHOULDER_REACH, Math.min(SHOULDER_REACH, len(d) - STRAIGHT));
    return add(s, mul(unit(d), move * (len(d) > STRAIGHT ? 1 : weight)));
  };
  const leftArm = reach(leftShoulder, leftStraight), rightArm = reach(rightShoulder, rightStraight);
  const head = add(neck, mul(spine(HEAD_BEND ?? lean), .1));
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
    wood: WOOD ? { ...headAxes(frame, unit(clubDir)), cc: CC } : null,
    iron: WOOD ? null : { ...headAxes(frame, unit(clubDir)), loft: LOFT, putter: PUTTER },
    gaze, name: (m < .5 ? a : b).name, turn, hipTurn: hipTurn * 180 / Math.PI, gripLocal,
    chestForward: frame.forward, clubDir: unit(clubDir), head, neck, pelvis, leftShoulder: leftArm, rightShoulder: rightArm,
    leftElbow: elbow(leftArm, 1), rightElbow: elbow(rightArm, -1), grip, clubHead,
    leftHip, rightHip, leftKnee: knee(leftHip, leftFoot, 0), rightKnee: knee(rightHip, rightFoot, Math.sin(hipTurn) * release), leftFoot, rightFoot,
  };
}

const TOP_T = .55, HALF_T = .4; // トップと、手元が肩の高さのハーフトップ
const smooth = (from, to, v) => { const x = clamp01((v - from) / (to - from)); return x * x * (3 - 2 * x); };
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const worldDir = (p) => ({ turn: p.turn, grip: p.gripLocal, world: p.clubDir });

// 途中の深さで切り返した時の下ろす道。小さい振りは、振り上げた道をそのまま戻る。
// 肩より高くなるほど、トップからの道（手首を戻してから袈裟懸けに下ろす）へ少しずつ移る。
function downswing(topT) {
  if (topT >= TOP_T - 1e-3) return [{ ...KEYS[4] }, ...KEYS.slice(5)];
  const n = 8, blend = clamp01((topT - HALF_T) / (TOP_T - HALF_T));
  const keys = [];
  for (let j = 0; j < n; j += 1) {
    const u = j / n, t = TOP_T + (.8 - TOP_T) * u;
    const back = worldDir(pose(topT * (1 - u))), full = worldDir(pose(t));
    const w = blend * smooth(0, Math.max(.001, .4 * (1 - blend)), u), mix = (a, b) => a + (b - a) * w; // 出だしは振り上げた姿勢のまま
    keys.push({
      t, name: 'ダウンスイング', turn: mix(back.turn, full.turn),
      grip: back.grip.map((v, k) => mix(v, full.grip[k])), world: slerp(back.world, full.world, w),
    });
  }
  keys.push(...KEYS.filter((k) => k.t >= .8));
  // 右腕の伸び方は、振り上げた姿勢からつなぐ。
  keys.partial = { straight: 1 - smooth(.4, TOP_T, topT), blend };
  return keys;
}

// 助走の距離。振り上げでヘッドが通る道のりを、トップまでを 1 として返す。
let topLength = null;
function runway(topT) {
  topLength ??= headPath(0, TOP_T).length;
  return headPath(0, Math.max(.001, Math.min(TOP_T, topT))).length / topLength;
}

// ヘッドが通る道のり（0〜1）から t を返す。再生の速さをヘッドの動きで決めるために使う。
function headPath(from, to, keys = KEYS) {
  const n = 80, ts = [], lengths = [0];
  let prev;
  for (let i = 0; i <= n; i += 1) {
    ts.push(from + (to - from) * i / n);
    const head = pose(ts[i], .3, keys).clubHead;
    if (prev) lengths.push(lengths[i - 1] + len(sub(head, prev)));
    prev = head;
  }
  const length = lengths[n];
  const at = (ratio) => {
    const d = Math.max(0, Math.min(1, ratio)) * length;
    let i = 1;
    while (i < n && lengths[i] < d) i += 1;
    return ts[i - 1] + (ts[i] - ts[i - 1]) * (d - lengths[i - 1]) / (lengths[i] - lengths[i - 1] || 1);
  };
  return { length, at };
}

// トップでねじり切った所で止まる時間（ミリ秒）。ハーフトップまでは 0 で、深いほど長くなる。
const TOP_PAUSE_MS = 200;
const topPause = (topT) => TOP_PAUSE_MS * clamp01((topT - HALF_T) / (TOP_T - HALF_T)) ** 2;

// 離してからフィニッシュまでの時間（ミリ秒）を t に変える。downMs はインパクトまでの時間で、トップで止まる時間を含む。でんでん太鼓のように、
// ヘッドはインパクトまで加速し続け、そこから速さがつながったまま減速して止まる。
function timing(keys = KEYS, downMs = 760 + TOP_PAUSE_MS, followMs = 800) {
  const pause = topPause(keys.partial ? HALF_T + (TOP_T - HALF_T) * keys.partial.blend : TOP_T);
  const swingDown = swingTiming(keys, downMs - pause, followMs);
  return (elapsed) => swingDown(Math.max(0, elapsed - pause));
}

function swingTiming(keys, downMs, followMs) {
  const down = headPath(.55, .8, keys);
  if (keys.partial) {
    // 途中からの振りは、同じ力で加速する（距離は時間の 2 乗）。
    // フォローは下ろした道のりと同じくらいで止め、トップに近いほどフィニッシュまで振り抜く。
    let end = .8;
    while (end < 1 && headPath(.8, end, keys).length < down.length) end += .005;
    end += (1 - end) * keys.partial.blend;
    const follow = headPath(.8, Math.min(1, end), keys);
    // インパクトの速さ（2 × 道のり ÷ 時間）のまま減速して止まる時間。
    const stopMs = Math.max(1, follow.length * downMs / down.length);
    return (elapsed) => elapsed < downMs
      ? down.at((Math.max(0, elapsed) / downMs) ** 2)
      : follow.at(1 - (1 - Math.min(1, (elapsed - downMs) / stopMs)) ** 2);
  }
  const follow = headPath(.8, 1, keys);
  // 浅い振りでは加速を後ろに寄せ、インパクトの速さを振り抜きに足りるようにする。
  const speedUp = Math.max(2, 1.6 * follow.length * downMs / (followMs * down.length));
  const slowDown = speedUp * down.length * followMs / (follow.length * downMs);
  return (elapsed) => elapsed < downMs
    ? down.at((Math.max(0, elapsed) / downMs) ** speedUp)
    : follow.at(1 - (1 - Math.min(1, (elapsed - downMs) / followMs)) ** slowDown);
}

return { KEYS, BALL, NECK, chest, planeZ, pose, downswing, timing, topPause, runway };
}
