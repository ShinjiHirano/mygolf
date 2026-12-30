// 熟練度（Lv.1〜10）。アバターごとに持ち、全員が Lv.1 から始まる。
// 値はプレイヤーごとに分ける（players.js）。
// レベルはハンディキャップで決まる（handicap.js）。計算した側が saveSkillLevel を呼ぶ。
const SKILL_KEY = 'fairway.skill';
const SKILL_MAX = 10;

const cleanSkillLevel = (level) => (Number.isInteger(level) && level >= 1 && level <= SKILL_MAX ? level : 1);
// 保存内容は { levels: { アバターの id: レベル } }。
function loadSkillLevels() {
  try { return { ...JSON.parse(localStorage.getItem(playerKey(SKILL_KEY)))?.levels }; } catch { return {}; }
}
const loadSkillLevel = (id) => cleanSkillLevel(loadSkillLevels()[id]);
function saveSkillLevel(id, level) {
  try { localStorage.setItem(playerKey(SKILL_KEY), JSON.stringify({ levels: { ...loadSkillLevels(), [id]: cleanSkillLevel(level) } })); return true; } catch { return false; }
}
const skillName = (level) => (level <= 3 ? '初級' : level <= 7 ? '中級' : '上級');

// ヘッドスピード（m/s）。range はアバターの [Lv.1, Lv.10] で、間はレベルごとに同じ幅ずつ上がる。
const headSpeed = ([first, last], level) => first + (last - first) * (cleanSkillLevel(level) - 1) / (SKILL_MAX - 1);
// 飛距離の倍率。コース画面（game.js）と同じく 40m/s を 1 とし、1m/s で 3% 変える。
const headSpeedFactor = (speed) => 1 + (speed - 40) * .03;

// 右打ちで選ぶ球筋。[表示名, 曲がる量（キャリーに対する比、正は右）]。
const SHAPES = [['ストレート', 0], ['ドロー', -.05], ['フック', -.12], ['フェード', .05], ['スライス', .12]];
// 球筋を打ち分ける技術。[逆球（反対に曲がる）の確率, 曲がる量のばらつき（最大の割合）]。Lv.1 から順に並べる。
// Lv.5 で逆球が出なくなり、Lv.8 で思い通りに曲げられる。
const SHAPE_SKILL = [[.3, .6], [.22, .55], [.15, .5], [.07, .45], [0, .4], [0, .27], [0, .13], [0, 0], [0, 0], [0, 0]];
function shapeSkill(level) {
  const [reverse, variation] = SHAPE_SKILL[cleanSkillLevel(level) - 1];
  return { reverse, variation };
}

// レベルごとのばらつき。Lv.1 と Lv.10 の間は、同じ割合ずつ小さくする。角度は度、他は比率。
function skillSpread(level) {
  const between = (first, last) => first * (last / first) ** ((cleanSkillLevel(level) - 1) / (SKILL_MAX - 1));
  return {
    degrees: between(6, 1.5), distance: between(.08, .02), mishit: between(.35, .05), // mishit はドライバーで芯を外す確率
    puttDegrees: between(2, .4), puttDistance: between(.08, .02),
  };
}
