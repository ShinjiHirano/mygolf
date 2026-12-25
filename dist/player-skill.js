// 熟練度（Lv.1〜10）。アバターごとに持ち、全員が Lv.1 から始まる。
// レベルを上げる仕組み（実績・試験など）はここには持たず、条件を満たした側が saveSkillLevel を呼ぶ。
const SKILL_KEY = 'fairway.skill';
const SKILL_MAX = 10;

const cleanSkillLevel = (level) => (Number.isInteger(level) && level >= 1 && level <= SKILL_MAX ? level : 1);
// 保存内容は { levels: { アバターの id: レベル } }。
function loadSkillLevels() {
  try { return { ...JSON.parse(localStorage.getItem(SKILL_KEY))?.levels }; } catch { return {}; }
}
const loadSkillLevel = (id) => cleanSkillLevel(loadSkillLevels()[id]);
function saveSkillLevel(id, level) {
  try { localStorage.setItem(SKILL_KEY, JSON.stringify({ levels: { ...loadSkillLevels(), [id]: cleanSkillLevel(level) } })); return true; } catch { return false; }
}
const skillName = (level) => (level <= 3 ? '初級' : level <= 7 ? '中級' : '上級');

// ヘッドスピード（m/s）。range はアバターの [Lv.1, Lv.10] で、間はレベルごとに同じ幅ずつ上がる。
const headSpeed = ([first, last], level) => first + (last - first) * (cleanSkillLevel(level) - 1) / (SKILL_MAX - 1);
// 飛距離の倍率。コース画面（game.js）と同じく 40m/s を 1 とし、1m/s で 3% 変える。
const headSpeedFactor = (speed) => 1 + (speed - 40) * .03;

// レベルごとのばらつき。Lv.1 と Lv.10 の間は、同じ割合ずつ小さくする。角度は度、他は比率。
function skillSpread(level) {
  const between = (first, last) => first * (last / first) ** ((cleanSkillLevel(level) - 1) / (SKILL_MAX - 1));
  return {
    degrees: between(6, 1.5), distance: between(.08, .02), mishit: between(.35, .05), // mishit はドライバーで芯を外す確率
    puttDegrees: between(2, .4), puttDistance: between(.08, .02),
  };
}
