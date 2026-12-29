// 打ち方の計算。ラウンド（play3d.js）と練習場（range.js）で同じものを使う。swing-model.js・player-skill.js の後に読み込む。

// [表示名, 100% の総距離の目安（m、ヘッドスピード 40m/s）, 打ち出し角, 着地後に転がる割合]
const CLUB_SPECS = {
  driver: ['Driver', 215, 13, .11], wood3: ['3 Wood', 190, 15, .1], wood5: ['5 Wood', 175, 17, .09], hybrid: ['Hybrid', 160, 19, .08],
  iron4: ['4 Iron', 150, 20, .08], iron5: ['5 Iron', 140, 22, .07], iron6: ['6 Iron', 130, 24, .07], iron7: ['7 Iron', 120, 27, .06],
  iron8: ['8 Iron', 110, 30, .05], iron9: ['9 Iron', 100, 33, .05], pw: ['PW', 85, 38, .04], gw: ['GW', 70, 41, .03],
  sw: ['SW', 52, 45, .02], lw: ['LW', 38, 50, .02], putter: ['Putter', 20, 0, 0],
};

/* ---- スイング ---- */
const BACKSWING_MS = 1100, DOWNSWING_MS = 760, LATE_MS = 540;
const HALF_TOP = .5, TOP_BONUS = .1, OVERSWING_RISK = .5;
// 振り幅 size（手元の高さ。腰 .25、肩 .5、トップ 1）を、スイングの進行度 t にする。
function backswingT(size) {
  const sizes = [0, .25, .5, 1], marks = [0, .3, .4, .55], x = Math.max(0, Math.min(1, size));
  const i = x < .25 ? 0 : x < .5 ? 1 : 2;
  return marks[i] + (marks[i + 1] - marks[i]) * (x - sizes[i]) / (sizes[i + 1] - sizes[i]);
}
// 以下の runway は、振り幅から助走の距離（ヘッドの道のり。トップを 1）を返す関数。
// 助走の距離から、手元の高さを逆に求める。テイクバックはヘッドが等速で上がる。
function sizeAt(runway, distance) {
  let low = 0, high = 1;
  for (let i = 0; i < 20; i += 1) { const middle = (low + high) / 2; if (runway(middle) < distance) low = middle; else high = middle; }
  return high;
}
// ハーフトップより上に振った割合（肩で 0、トップで 1）。
const overswingOf = (runway, size) => Math.max(0, (runway(size) - runway(HALF_TOP)) / (1 - runway(HALF_TOP)));
// 肩の高さでクラブの飛距離（1）になり、トップで 1.1 になる。
const powerAt = (runway, size) => Math.min(1, runway(size) / runway(HALF_TOP)) + TOP_BONUS * overswingOf(runway, size);
// 切り返しからインパクトまでの時間。ごく小さい振りは、押せるように .3 秒を下限にする。
const downswingTime = (distance) => Math.max(300, DOWNSWING_MS * Math.sqrt(distance));
// クラブがボールに届くまでの残り時間（ミリ秒）を、ずれ（-1〜1、早く押すと正）にする。
const impactOffset = (leftMs, isPutt) => Math.max(-1, Math.min(1, leftMs / 1000 * (isPutt ? .525 : 1.05)));

/* ---- 打球の判定 ---- */
// reach は助走の距離（パットは振り幅）、over はハーフトップより上に振った割合、half はハーフトップの助走の距離。
// widthRate は握りによる、ずれの許容幅の倍率。
function judgeShot({ offset, reach, over = 0, half, isPutt = false, club, widthRate = 1 }) {
  // ハーフトップより上は、芯とみなす幅が急に狭くなる（トップで肩の高さの 1/1.5）。
  const width = over ? (.16 - half * .07) / (1 + OVERSWING_RISK * over) : .16 - reach * .07;
  const safe = isPutt ? .1 : width * widthRate;
  const miss = Math.max(0, Math.abs(offset) - safe) / (1 - safe);
  const perfect = Math.abs(offset) <= Math.min(.025, safe);
  const timing = miss ? (offset > 0 ? '（早い）' : '（遅い）') : '';
  // 真芯の飛距離のボーナスはドライバーだけ。ほかのクラブは性能どおりの距離を打つ。
  const bonus = club === 'driver' ? 1.05 : 1;
  return {
    timing, perfect,
    power: perfect ? bonus : miss ? Math.max(isPutt ? .72 : .5, 1 - miss * (isPutt ? .28 : .32 + reach * .18)) : 1,
    degrees: offset * (isPutt ? 3 : (1 + reach * .9) * 8.5 / widthRate),
    curve: isPutt ? 0 : offset * (1 + reach * .9) * -4 / 65 / widthRate,
    text: perfect ? '真芯！' : miss ? `インパクトがずれました${timing}` : '芯で捉えました',
  };
}

// 熟練度によるばらつきを加える。真芯はばらつかない（ライや風の影響は、打球の側でそのまま加わる）。
// steady は握り、lie はライ（spread と mishit の倍率）、aimed は SHAPES の要素。
const MISHIT_POWER = .7;
const randomSpread = () => Math.random() + Math.random() - 1; // -1〜1。0 の近くほど出やすい
function scatterShot(result, { level, club, over = 0, isPutt = false, steady = 1, lie = { spread: 1, mishit: 1 }, aimed = SHAPES[0] }) {
  if (result.perfect) return result;
  const skill = skillSpread(level);
  // 飛距離のばらつきは、ドライバー以外は短くなる側だけ。クラブの性能以上には飛ばない。
  const reach = () => (club === 'driver' ? randomSpread() : -Math.abs(randomSpread()));
  if (isPutt) return { ...result, power: result.power * (1 + reach() * skill.puttDistance), degrees: result.degrees + randomSpread() * skill.puttDegrees };
  // 芯を外す確率は、短いクラブほど低い（LW はドライバーの 3 割）。
  const clubs = Object.keys(CLUB_SPECS).filter((key) => key !== 'putter'), length = 1 - .7 * clubs.indexOf(club) / (clubs.length - 1);
  const risk = 1 + OVERSWING_RISK * over;
  const mishit = Math.random() < skill.mishit * length * steady * lie.mishit * risk;
  // 選んだ球筋は、熟練度が低いと逆に曲がることがあり、曲がる量もぶれる。
  const technique = shapeSkill(level), reversed = aimed[1] !== 0 && Math.random() < technique.reverse;
  const bend = (reversed ? -1 : 1) * (1 + randomSpread() * technique.variation);
  const text = mishit ? `芯を外しました${result.timing}` : result.text;
  return {
    ...result,
    bend,
    power: result.power * (1 + reach() * skill.distance * steady * lie.spread) * (mishit ? MISHIT_POWER : 1),
    degrees: result.degrees + randomSpread() * skill.degrees * steady * lie.spread * risk,
    text: reversed ? `${text}・逆球（${aimed[0]}が${aimed[1] < 0 ? '右' : '左'}へ）` : text,
  };
}
