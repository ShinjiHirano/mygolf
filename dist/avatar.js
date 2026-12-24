// アバターの見た目。動き（swing-model.js）と性能には影響しない。
const AVATAR_KEY = 'fairway.avatar';
const AVATAR_CHOICES = {
  gender: [['male', '男性'], ['female', '女性']],
  build: [['slim', '細め'], ['regular', '標準'], ['solid', 'がっしり']],
  age: [['young', '若年'], ['middle', '中年'], ['senior', 'シニア']],
  hair: [['short', 'ショート'], ['bob', 'ボブ'], ['ponytail', 'ポニーテール']],
  bottom: [['pants', 'ロングパンツ'], ['shorts', 'ハーフパンツ'], ['skirt', 'スカート']],
  cap: [['cap', 'キャップ'], ['none', 'なし']],
};
const AVATAR_COLORS = { shirt: '#f4f4f0', pants: '#2e3440', capColor: '#1f4e8c', skin: '#e8b48c' };
const DEFAULT_AVATAR = { gender: 'male', build: 'regular', age: 'young', hair: 'short', bottom: 'pants', cap: 'cap', height: 170, ...AVATAR_COLORS };

// 保存内容が壊れていても、使える値だけを採用する。
function cleanAvatar(data) {
  const look = { ...DEFAULT_AVATAR };
  for (const [key, list] of Object.entries(AVATAR_CHOICES)) if (list.some(([v]) => v === data?.[key])) look[key] = data[key];
  for (const key of Object.keys(AVATAR_COLORS)) if (/^#[0-9a-f]{6}$/i.test(data?.[key])) look[key] = data[key];
  const height = Number(data?.height);
  if (height >= 145 && height <= 195) look.height = height;
  return look;
}
function loadAvatar() {
  try { return cleanAvatar(JSON.parse(localStorage.getItem(AVATAR_KEY))); } catch { return { ...DEFAULT_AVATAR }; }
}
function saveAvatar(look) {
  try { localStorage.setItem(AVATAR_KEY, JSON.stringify(cleanAvatar(look))); return true; } catch { return false; }
}
// 身長は全体の大きさで表す。170cm が基準。
const avatarScale = (look) => look.height / 170;

function shade(hex, amount) {
  return `#${[1, 3, 5].map((i) => Math.max(0, Math.min(255, parseInt(hex.slice(i, i + 2), 16) + amount)).toString(16).padStart(2, '0')).join('')}`;
}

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
function drawGolfer(ctx, p, project, { unitSize, ball, look = DEFAULT_AVATAR }) {
  const parts = [];
  const add = (...v) => v.reduce((a, b) => a.map((n, i) => n + b[i]));
  const mul = (a, s) => a.map((n) => n * s);
  const mix = (a, b, m) => a.map((n, i) => n + (b[i] - n) * m);
  const norm = (a) => mul(a, 1 / (Math.hypot(...a) || 1));
  const female = look.gender === 'female';
  const girth = { slim: .86, regular: 1, solid: 1.22 }[look.build] * (female ? .9 : 1);
  const belly = { young: 1, middle: 1.14, senior: 1.08 }[look.age];
  const hairColor = { young: '#2b211c', middle: '#4a3f38', senior: '#c9c9c6' }[look.age];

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
  limb(p.grip, p.clubHead, .005, .004, '#6b747c');
  disc(p.grip, .022, '#f6f6f2');
  disc(p.clubHead, .026, '#20252a');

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
