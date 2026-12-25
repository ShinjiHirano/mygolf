// アバター。自由には作れず、用意した中から選ぶ。変えられるのはウェアと帽子の色だけ。
// hs はヘッドスピード（m/s）[熟練度 Lv.1, Lv.10]。性別や年齢から計算せず、アバターごとに持つ。
// 性能に使うのは hs だけで、身長などは見た目にだけ使う。swing-model.js の動きは共通。
const AVATAR_KEY = 'fairway.avatar';
const preset = (id, name, gender, age, height, hs, style) => ({
  id, name, gender, age, height, hs, build: 'regular', hair: 'short', bottom: 'pants', cap: 'cap', skin: '#e8b48c', ...style,
});
const AVATARS = [
  preset('haruto', 'ハルト', 'male', 'young', 175, [40, 45], { shirt: '#f4f4f0', pants: '#2e3440', capColor: '#1f4e8c' }),
  preset('gou', 'ゴウ', 'male', 'middle', 182, [42, 45], { build: 'solid', skin: '#c98e66', shirt: '#b8322a', pants: '#23262b', capColor: '#23262b' }),
  preset('gen', 'ゲン', 'male', 'senior', 168, [35, 40], { build: 'slim', skin: '#d9a27c', shirt: '#4f7d4a', pants: '#8a7b5c', capColor: '#e8e2cf' }),
  preset('aoi', 'アオイ', 'female', 'young', 163, [30, 40], { build: 'slim', hair: 'ponytail', bottom: 'skirt', shirt: '#6fc3df', pants: '#f4f4f0', capColor: '#f4f4f0' }),
  preset('misaki', 'ミサキ', 'female', 'middle', 158, [30, 37], { hair: 'bob', bottom: 'shorts', shirt: '#f0a6b8', pants: '#2e3440', capColor: '#c94f6d' }),
  preset('fumi', 'フミ', 'female', 'senior', 155, [27, 33], { hair: 'bob', shirt: '#b7a4d6', pants: '#4a4a55', capColor: '#6d5a99' }),
];
const AVATAR_COLOR_KEYS = ['shirt', 'pants', 'capColor'];
const DEFAULT_AVATAR = AVATARS[0];

const findAvatar = (id) => AVATARS.find((avatar) => avatar.id === id) ?? DEFAULT_AVATAR;
// 保存内容は { id: 選んだアバター, colors: { アバターの id: 色 } }。壊れていても、使える値だけを採用する。
function loadAvatarSettings() {
  try {
    const data = JSON.parse(localStorage.getItem(AVATAR_KEY));
    return { id: findAvatar(data?.id).id, colors: { ...data?.colors } };
  } catch { return { id: DEFAULT_AVATAR.id, colors: {} }; }
}
// 指定のアバターに、選んだ色を重ねる。
function avatarLook(id, colors) {
  const look = { ...findAvatar(id) };
  for (const key of AVATAR_COLOR_KEYS) if (/^#[0-9a-f]{6}$/i.test(colors?.[key])) look[key] = colors[key];
  return look;
}
function loadAvatar() {
  const { id, colors } = loadAvatarSettings();
  return avatarLook(id, colors[id]);
}
function saveAvatarSettings(settings) {
  try { localStorage.setItem(AVATAR_KEY, JSON.stringify(settings)); return true; } catch { return false; }
}
// 身長は全体の大きさで表す。170cm が基準。
const avatarScale = (look) => look.height / 170;
// ドライバーは身長に関係なく全長 45 インチ。モデルには手元からヘッドまでを身長比で渡す。
const DRIVER_CM = 45 * 2.54, GRIP_END_CM = 10; // GRIP_END_CM は手元より上に出る長さ
const driverClub = (look) => (DRIVER_CM - GRIP_END_CM) / look.height;

function shade(hex, amount) {
  return `#${[1, 3, 5].map((i) => Math.max(0, Math.min(255, parseInt(hex.slice(i, i + 2), 16) + amount)).toString(16).padStart(2, '0')).join('')}`;
}

// ドライバーのヘッド。フェースの輪郭は正面写真から [トゥ側, 上] で写し取った（幅を 1 とする）。
const DRIVER_FACE = [[.49, .06], [.43, .17], [.3, .23], [.03, .27], [-.2, .25], [-.33, .19], [-.45, .1], [-.5, .0], [-.43, -.13], [-.3, -.2], [-.05, -.25], [.2, -.23], [.36, -.15], [.46, -.04]];
const DRIVER_WIDTH_CM = 12, DRIVER_DEPTH_CM = 11, DRIVER_CC = 460;
// ウッドとハイブリッドはドライバーと同じ形で、容積の比の立方根だけ小さくする。
const woodSize = (cc = DRIVER_CC) => Math.cbrt(cc / DRIVER_CC);
// アイアンの輪郭と裏の模様 [トゥ側, 上]。背面写真から写し取った（ソールを水平に、幅を 1 とする）。
const IRON_FACE = [[0.50, -0.03], [0.50, -0.14], [0.45, -0.21], [0.11, -0.24], [-0.32, -0.21], [-0.44, -0.16], [-0.50, -0.05], [-0.49, 0.07], [-0.34, 0.16], [0.01, 0.21], [0.29, 0.24], [0.41, 0.18]];
const IRON_CAVITY = [[0.46, -0.03], [0.40, -0.12], [0.07, -0.16], [-0.30, -0.11], [-0.39, 0.01], [-0.31, 0.08], [0.03, 0.14], [0.31, 0.18], [0.40, 0.12]];
const IRON_GEM = [[0.27, -0.11], [0.09, -0.13], [-0.07, -0.08], [0.13, -0.05]]; // 上側の光る面
const IRON_VEE = [[0.37, 0.09], [0.08, 0.12], [-0.00, 0.02], [-0.29, 0.04]]; // 下側の V 字の稜線
const IRON_WIDTH_CM = 8;
// パター（ピン型のブレード）。写真を元に、フェース板と、後ろに張り出すフランジと両端のおもりに分ける。
// 寸法は幅を 1 とする。断面は [フェースから後ろへ, 上] を反時計回りに並べる。
const PUTTER_WIDTH_CM = 13.5;
const PUTTER_PLATE = { from: -.5, to: .5, section: [[0, -.095], [.075, -.095], [.075, .095], [0, .095]] };
const PUTTER_FLANGE = { from: -.34, to: .34, section: [[.075, -.095], [.25, -.095], [.25, -.05], [.075, -.04]] };
const PUTTER_WEIGHTS = [[-.49, -.34], [.34, .49]].map(([from, to]) => ({ from, to, section: [[.075, -.095], [.27, -.095], [.27, -.045], [.19, .005], [.075, .035]] }));

// 点の集まりを囲む輪郭（凸包）。胴体を、どの方向から見ても厚みのある面にする。
function hull(points) {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const half = (list) => list.reduce((out, p) => {
    while (out.length > 1 && cross(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop();
    out.push(p); return out;
  }, []).slice(0, -1);
  return [...half(sorted), ...half([...sorted].reverse())];
}

// 奥にあるものから描くと、背中に隠れる腕やクラブが自然に表現できる。
// project は世界座標を { x, y, depth } に変える。depth は大きいほど視点に近い。
// unitSize は身長 1 あたりの画面上の長さ。
// headScale は、小さく描く画面でヘッドの形が分かるように拡大する倍率。
// choke はクラブを短く握る長さ（cm）。手より上に出るシャフトがその分長くなる。
function drawGolfer(ctx, p, project, { unitSize, ball, look = DEFAULT_AVATAR, headScale = 1, choke = 0 }) {
  const parts = [];
  const add = (...v) => v.reduce((a, b) => a.map((n, i) => n + b[i]));
  const mul = (a, s) => a.map((n) => n * s);
  const mix = (a, b, m) => a.map((n, i) => n + (b[i] - n) * m);
  const norm = (a) => mul(a, 1 / (Math.hypot(...a) || 1));
  const female = look.gender === 'female';
  const girth = { slim: .86, regular: 1, solid: 1.22 }[look.build] * (female ? .9 : 1);
  const belly = { young: 1, middle: 1.14, senior: 1.08 }[look.age];
  const hairColor = { young: '#2b211c', middle: '#4a3f38', senior: '#c9c9c6' }[look.age];

  const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const polygon = (points) => { ctx.beginPath(); points.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y))); ctx.closePath(); };
  // ロフトの分だけ寝かせたフェース上の点。back はフェースから裏へ下がる距離（幅に対する比）。
  function ironPoint(u, v, back = 0, width = IRON_WIDTH_CM * headScale / look.height) {
    const { face, toe, loft } = p.iron;
    const up = norm(cross3(toe, face)), c = Math.cos(loft * Math.PI / 180), s = Math.sin(loft * Math.PI / 180);
    const normal = add(mul(face, c), mul(up, s)), slope = add(mul(up, c), mul(face, -s));
    // フェースの下端の少し後ろがボールに接する位置。
    return add(p.clubHead, mul(face, -.012), mul(toe, u * width), mul(slope, v * width), mul(normal, -back * width));
  }
  // 薄い銀色のブレード。裏には窪み、表には溝がある。
  function ironHead() {
    const width = IRON_WIDTH_CM * headScale / look.height;
    const face = IRON_FACE.map(([u, v]) => project(ironPoint(u, v)));
    const rear = IRON_FACE.map(([u, v]) => project(ironPoint(u, v, v < 0 ? .28 : .1))); // 下側を厚くする
    const center = project(ironPoint(0, 0)), facing = project(ironPoint(0, 0, -.2)).depth - center.depth;
    const back = (points) => points.map(([u, v]) => project(ironPoint(u, v, v < 0 ? .29 : .11)));
    const line = (points) => { ctx.beginPath(); points.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y))); ctx.stroke(); };
    parts.push({ depth: center.depth, paint: () => {
      ctx.lineJoin = 'round';
      ctx.fillStyle = '#9aa1a8'; polygon(hull([...face, ...rear])); ctx.fill();
      ctx.strokeStyle = '#4a525a'; ctx.lineWidth = Math.max(1, .022 * width * unitSize); ctx.stroke();
      if (facing > 0) {
        ctx.fillStyle = '#d5d9dd'; polygon(face); ctx.fill(); ctx.stroke();
        ctx.strokeStyle = '#737b83'; ctx.lineWidth = .016 * width * unitSize;
        for (let v = -.2; v < .14; v += .055) line([project(ironPoint(-.22, v)), project(ironPoint(.3, v))]);
      } else {
        ctx.fillStyle = '#e3e7ea'; polygon(rear); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#aab1b8'; polygon(back(IRON_CAVITY)); ctx.fill();
        ctx.fillStyle = '#f7f9fa'; polygon(back(IRON_GEM)); ctx.fill();
        ctx.strokeStyle = '#eef1f3'; ctx.lineWidth = .05 * width * unitSize; line(back(IRON_VEE));
      }
    } });
  }

  // 銀色のブレード型パター。L 字に曲がったネックと、フランジの黒い合わせ線を持つ。
  const putterWidth = () => PUTTER_WIDTH_CM * headScale / look.height;
  const putterPoint = (u, v, back = 0) => ironPoint(u, v, back, putterWidth());
  function putterHead() {
    const width = putterWidth(), origin = putterPoint(0, 0);
    // 面の向き（[トゥ側, 上, 後ろ]）が視点の方を向いているか。
    const towards = ([u, v, back], [du, dv, db]) => project(putterPoint(u + du * .1, v + dv * .1, back + db * .1)).depth - project(putterPoint(u, v, back)).depth;
    // 断面をトゥ方向へ伸ばした立体。こちらを向いた面だけを塗る。
    const solid = ({ from, to, section }) => {
      const mid = [0, 1].map((i) => section.reduce((s, q) => s + q[i], 0) / section.length);
      const faces = [[from, -1], [to, 1]].map(([u, dir]) => ({
        points: section.map(([back, v]) => [u, v, back]), at: [u, mid[1], mid[0]], normal: [dir, 0, 0], color: '#a7aba9',
      }));
      section.forEach(([b1, v1], i) => {
        const [b2, v2] = section[(i + 1) % section.length], length = Math.hypot(b2 - b1, v2 - v1);
        const nb = (v2 - v1) / length, nv = (b1 - b2) / length;
        faces.push({ points: [[from, v1, b1], [to, v1, b1], [to, v2, b2], [from, v2, b2]], at: [(from + to) / 2, (v1 + v2) / 2, (b1 + b2) / 2],
          normal: [0, nv, nb], color: nv > .7 ? '#e6e7e3' : nv < -.7 ? '#8b8f8d' : nb < 0 ? '#d3d5d2' : '#bfc2bf' });
      });
      for (const f of faces.filter((f) => towards(f.at, f.normal) > 0)) {
        ctx.fillStyle = f.color; polygon(f.points.map(([u, v, back]) => project(putterPoint(u, v, back)))); ctx.fill();
        ctx.strokeStyle = '#6f7573'; ctx.lineWidth = Math.max(.5, .007 * width * unitSize); ctx.stroke();
      }
    };
    const line = (a, b, color, thick) => {
      const q = project(putterPoint(...a)), r = project(putterPoint(...b));
      ctx.strokeStyle = color; ctx.lineWidth = Math.max(1, thick * width * unitSize); ctx.lineCap = 'butt';
      ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(r.x, r.y); ctx.stroke();
    };
    const back = () => {
      const nearest = ({ from, to }) => project(putterPoint((from + to) / 2, -.05, .17)).depth;
      for (const part of [PUTTER_FLANGE, ...PUTTER_WEIGHTS].sort((a, b) => nearest(a) - nearest(b))) {
        solid(part);
        if (part === PUTTER_FLANGE && towards([0, -.045, .16], [0, 1, 0]) > 0) line([0, -.04, .08], [0, -.05, .25], '#16181a', .022);
      }
    };
    parts.push({ depth: project(origin).depth, paint: () => {
      ctx.lineJoin = 'round';
      // フェース板を挟んで、視点に近い側を後から描く。
      if (towards([0, 0, 0], [0, 0, -1]) > 0) { back(); solid(PUTTER_PLATE); } else { solid(PUTTER_PLATE); back(); }
    } });
  }

  // 後ろに丸くふくらんだ黒いヘッド。フェースは、こちらを向いている時だけ描く。
  function driverHead() {
    const depth = DRIVER_DEPTH_CM * woodSize(p.wood.cc) * headScale / look.height;
    const face = DRIVER_FACE.map(([u, v]) => project(onHead(u, v)));
    const rear = [[.9, .35], [.65, .75], [.3, 1]].flatMap(([size, back]) => DRIVER_FACE.map(([u, v]) => project(onHead(u * size, v * size, back * depth))));
    const outline = hull([...face, ...rear]);
    const center = project(faceCenter), facing = project(add(faceCenter, mul(p.wood.face, .01))).depth - center.depth;
    const stroke = (u1, v1, u2, v2, color, thick) => {
      const a = project(onHead(u1, v1)), b = project(onHead(u2, v2));
      ctx.strokeStyle = color; ctx.lineWidth = thick * width * unitSize; ctx.lineCap = 'butt';
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    };
    parts.push({ depth: center.depth, paint: () => {
      ctx.fillStyle = '#141619'; polygon(outline); ctx.fill();
      // 黒いヘッドの輪郭が分かるように、縁にうすい光を入れる。
      ctx.strokeStyle = '#5b636b'; ctx.lineWidth = Math.max(1, .012 * width * unitSize); ctx.stroke();
      if (facing <= 0) return;
      ctx.fillStyle = '#2a2d31'; polygon(face); ctx.fill();
      ctx.fillStyle = '#6d6f70'; polygon([[-.23, .24], [.21, .22], [.18, -.22], [-.2, -.21]].map(([u, v]) => project(onHead(u, v)))); ctx.fill();
      for (let v = -.14; v < .17; v += .045) { stroke(-.4, v, -.24, v, '#b9bcbe', .012); stroke(.23, v, .42, v, '#b9bcbe', .012); }
      for (const [v, half] of [[.08, .08], [.01, .17], [-.06, .08]]) stroke(-half, v, half, v, '#f1eee2', .022);
      stroke(-.23, .23, -.2, -.2, '#e4e2d8', .016); stroke(.21, .21, .18, -.21, '#e4e2d8', .016);
    } });
    limb(hosel, onHead(-.4, .1, width * .1), .0045, .006, '#141619');
  }

  // 太さが両端で違う棒。分割して前後関係を細かく判定する。
  const limb = (a, b, from, to, color) => {
    for (let n = 0; n < 6; n += 1) {
      const q = project(mix(a, b, n / 6)), r = project(mix(a, b, (n + 1) / 6));
      parts.push({ depth: (q.depth + r.depth) / 2, paint: () => {
        ctx.strokeStyle = color; ctx.lineWidth = (from + (to - from) * (n + .5) / 6) * 2 * unitSize; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(r.x, r.y); ctx.stroke();
      } });
    }
  };
  const disc = (point, radius, color) => {
    const q = project(point);
    parts.push({ depth: q.depth, paint: () => { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(q.x, q.y, radius * unitSize, 0, Math.PI * 2); ctx.fill(); } });
  };
  const volume = (circles, color, bias = 0) => {
    const centers = circles.map(([point]) => project(point));
    const outline = hull(centers.flatMap((c, i) => Array.from({ length: 16 }, (_, k) => ({
      x: c.x + Math.cos(k * Math.PI / 8) * circles[i][1] * unitSize, y: c.y + Math.sin(k * Math.PI / 8) * circles[i][1] * unitSize,
    }))));
    parts.push({ depth: centers.reduce((s, c) => s + c.depth, 0) / centers.length + bias, paint: () => {
      ctx.fillStyle = color; ctx.beginPath(); outline.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y))); ctx.closePath(); ctx.fill();
    } });
  };

  // 脚
  const pants = look.pants, pantsDark = shade(look.pants, -18);
  for (const [hip, kneePoint, foot, color] of [[p.leftHip, p.leftKnee, p.leftFoot, pants], [p.rightHip, p.rightKnee, p.rightFoot, pantsDark]]) {
    const long = look.bottom === 'pants';
    limb(hip, kneePoint, .05 * girth, .034 * girth, look.bottom === 'skirt' ? look.skin : color);
    limb(kneePoint, foot, .033 * girth, .022 * girth, long ? color : look.skin);
    if (look.bottom === 'shorts') limb(hip, mix(hip, kneePoint, .85), .052 * girth, .039 * girth, color);
    limb(add([foot[0], 0, 0], [0, foot[1], foot[2]]), [foot[0] + .01, .02, .09], .024, .022, '#23262b');
  }

  // 胴体。性別は肩と腰の幅の差で表す。
  const inward = female ? .86 : 1, chestCenter = mix(p.leftShoulder, p.rightShoulder, .5);
  const shoulders = [p.leftShoulder, p.rightShoulder].map((s) => mix(chestCenter, s, inward));
  const waist = mix(p.pelvis, p.neck, .3);
  const waistRadius = (female ? .056 : .066) * girth * belly, hipRadius = (female ? .058 : .048) * girth;
  const hips = [p.leftHip, p.rightHip].map((h) => mix(p.pelvis, h, female ? 1.08 : .95));
  // 腰の向きに沿って左右に広げ、胴の下がとがらないようにする。
  const span = mul(add(p.leftHip, mul(p.rightHip, -1)), female ? .2 : .28);
  const waistSides = [add(waist, span), add(waist, mul(span, -1))];
  const belt = waistSides.map((w) => [w, waistRadius * .82]);
  volume([[hips[0], hipRadius], [hips[1], hipRadius], ...belt], pants);
  if (look.bottom === 'skirt') {
    const hem = [mix(p.leftHip, p.leftKnee, .5), mix(p.rightHip, p.rightKnee, .5)];
    volume([...belt, [hem[0], .046 * girth], [hem[1], .046 * girth]], pants, .01);
  }
  volume([[shoulders[0], .044 * girth], [shoulders[1], .044 * girth], ...belt, [mix(waist, chestCenter, .6), .07 * girth * (female ? 1 : 1.08)]], look.shirt, .005);
  // 前立ての線。胸側からだけ見えるので、体の向きが分かる。
  const front = mul(p.chestForward, .078 * girth);
  limb(add(mix(waist, p.neck, .5), front), add(mix(waist, p.neck, .95), front), .004, .004, shade(look.shirt, -70));

  // 腕と手。左手には手袋。
  const arms = [[shoulders[0], p.leftElbow, look.shirt], [shoulders[1], p.rightElbow, shade(look.shirt, -16)]];
  for (const [shoulder, elbow, sleeve] of arms) {
    const cuff = mix(shoulder, elbow, .62); // 袖と素肌は重ねない
    limb(shoulder, cuff, .035 * girth, .03 * girth, sleeve);
    limb(cuff, elbow, .027 * girth, .024 * girth, look.skin);
    limb(elbow, p.grip, .023 * girth, .015 * girth, look.skin);
  }
  const gripEnd = p.grip.map((v, i) => v - p.clubDir[i] * (GRIP_END_CM + choke) / look.height);
  limb(gripEnd, p.grip, .007, .006, '#2b2f33');
  // ウッドのシャフトは、ヘッドのヒール側の首（ホーゼル）につながる。
  const width = DRIVER_WIDTH_CM * woodSize(p.wood?.cc) * headScale / look.height;
  // フェースはボールの手前の面に接する（clubHead はアドレスでボールの中心）。
  const faceCenter = p.wood && add(p.clubHead, mul(p.wood.face, -.012));
  const onHead = (u, v, back = 0) => add(faceCenter, mul(p.wood.toe, u * width), mul(headUp, v * width), mul(p.wood.face, -back));
  const headUp = p.wood && norm(cross3(p.wood.toe, p.wood.face));
  const hosel = p.wood ? onHead(-.43, .14, width * .12) : p.clubHead;
  if (p.iron?.putter) {
    // ヒール寄りから立ち上がり、目標側へ曲がってからシャフトにつながる。
    const neck = [[-.34, .085, .035], [-.34, .21, .035], [-.34, .25, -.06], [-.34, .34, -.065]].map((q) => putterPoint(...q));
    limb(p.grip, neck[3], .005, .004, '#8d959d');
    for (let i = 0; i < 3; i += 1) limb(neck[i], neck[i + 1], .0045 * headScale, .0042 * headScale, '#c4c8c6');
  } else if (p.iron) {
    const heel = ironPoint(-.42, -.06, .06), shaft = norm(add(p.grip, mul(heel, -1)));
    const along = (cm) => add(heel, mul(shaft, cm * headScale / look.height));
    limb(p.grip, along(8), .005, .004, '#8d959d');
    limb(along(6.5), along(8), .0042 * headScale, .004 * headScale, '#141619');
    limb(heel, along(6.5), .0046 * headScale, .0036 * headScale, '#c4cacf');
  } else limb(p.grip, hosel, .005, .004, '#6b747c');
  disc(p.grip, .022, '#f6f6f2');
  if (p.wood) driverHead();
  else if (p.iron?.putter) putterHead();
  else if (p.iron) ironHead();
  else disc(p.clubHead, .026, '#20252a');

  // 頭。顔の部品は視線の向きに置くので、後ろ向きの時は頭に隠れる。
  const R = female ? .06 : .064;
  // あごを引きすぎると帽子で顔が隠れるので、顔の傾きは視線より浅くする。
  const forward = norm([p.gaze[0], p.gaze[1] * .4, p.gaze[2]]);
  const side = norm([forward[2], 0, -forward[0]]);
  const up = norm([-forward[1] * forward[0], 1 - forward[1] ** 2, -forward[1] * forward[2]]);
  const at = (f, u, s = 0) => add(p.head, mul(forward, f * R), mul(up, u * R), mul(side, s * R));
  limb(p.neck, p.head, .026 * girth, .024 * girth, look.skin);
  disc(p.head, R, look.skin);
  disc(at(1.02, .08, .36), .007, '#2a1d18'); disc(at(1.02, .08, -.36), .007, '#2a1d18');
  disc(at(1.08, -.18), .009, shade(look.skin, -28));
  limb(at(.93, -.5, .22), at(.93, -.5, -.22), .004, .004, '#a2524c');
  if (look.age === 'senior') limb(at(1.08, .1, .62), at(1.08, .1, -.62), .003, .003, '#55606a');
  if (look.age !== 'young') limb(at(.9, -.3, .5), at(.9, -.55, .42), .002, .002, shade(look.skin, -35));
  // 髪
  disc(at(-.3, .14), R * .99, hairColor);
  if (look.hair === 'bob') for (const s of [.8, -.8]) limb(at(-.15, .15, s), at(-.15, -.85, s), R * .42, R * .36, hairColor);
  if (look.hair === 'bob') limb(at(-.6, .1), at(-.55, -.8), R * .72, R * .6, hairColor);
  if (look.hair === 'ponytail') limb(at(-1, .25), at(-1.55, -1.25), R * .36, R * .14, hairColor);
  volume([[at(-.4, .6), R * .62], [at(.28, .68), R * .5]], hairColor); // 頭頂の髪
  if (look.cap === 'cap') {
    volume([[at(-.38, .72), R * .66], [at(.34, .74), R * .62]], look.capColor, .002);
    limb(at(.55, .66), at(1.5, .58), R * .17, R * .11, shade(look.capColor, -20));
  }

  if (ball) disc(ball, .012, '#fff');
  parts.sort((a, b) => a.depth - b.depth).forEach((part) => part.paint());
}
