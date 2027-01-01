// 打ち方の計算。ラウンド（play3d.js）と練習場（range.js）で同じものを使う。swing-model.js・player-skill.js の後に読み込む。

// [表示名, 100% の総距離の目安（m、ヘッドスピード 40m/s）, 打ち出し角, 着地後に転がる割合, 落下角]
// 落下角は、打ち上げ・打ち下ろしでキャリーが変わる量を決める（小さいほど大きく変わる）。
const CLUB_SPECS = {
  driver: ['Driver', 215, 13, .11, 38], wood3: ['3 Wood', 190, 15, .1, 43], wood5: ['5 Wood', 175, 17, .09, 47], hybrid: ['Hybrid', 160, 19, .08, 47],
  iron4: ['4 Iron', 150, 20, .08, 48], iron5: ['5 Iron', 140, 22, .07, 49], iron6: ['6 Iron', 130, 24, .07, 50], iron7: ['7 Iron', 120, 27, .06, 50],
  iron8: ['8 Iron', 110, 30, .05, 50], iron9: ['9 Iron', 100, 33, .05, 51], pw: ['PW', 85, 38, .04, 52], gw: ['GW', 70, 41, .03, 52],
  sw: ['SW', 52, 45, .02, 53], lw: ['LW', 38, 50, .02, 55], putter: ['Putter', 20, 0, 0, 0],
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
  // 真芯の飛距離のボーナスはドライバーだけ。ほかのクラブは性能どおりの距離を打つ。
  const bonus = club === 'driver' ? 1.05 : 1;
  return {
    perfect,
    swing: half ? Math.min(1, reach / half) : 1, // 肩の高さを 1 とした振り幅（パットは 1）
    power: perfect ? bonus : miss ? Math.max(isPutt ? .72 : .5, 1 - miss * (isPutt ? .28 : .32 + reach * .18)) : 1,
    degrees: offset * (isPutt ? 3 : (1 + reach * .9) * 8.5 / widthRate),
    curve: isPutt ? 0 : offset * (1 + reach * .9) * -4 / 65 / widthRate,
    text: perfect ? '真芯！' : miss ? `タイミングが${offset > 0 ? '早い' : '遅い'}` : 'タイミング良し',
  };
}

// 熟練度によるばらつきを加える。真芯はばらつかない（ライや風の影響は、打球の側でそのまま加わる）。
// steady は握り、lie はライ（spread と mishit の倍率）、aimed は SHAPES の要素。
const MISHIT_POWER = .7;
// 小さい振りほど体の再現性が上がり、ばらつきと芯を外す確率が小さくなる。振り幅 0 に近いと 4 割。
const SWING_SPREAD_FLOOR = .4;
// 打った後に伝える原因。ばらつきで加わった向き（度、正は右）と、失った飛距離の割合から言葉にする。
// [少し, 大きく] の角度と、打点のずれとして伝える飛距離の割合。小さいものは伝えない。
function causeText(timing, { degrees, loss, mishit = false, isPutt = false }) {
  const [slight, big] = isPutt ? [.5, 1.5] : [1.5, 3.5], amount = Math.abs(degrees);
  const face = amount < slight ? '' : `フェースが${amount < big ? '少し' : '大きく'}${degrees > 0 ? '開いた' : 'かぶった'}`;
  const contact = mishit ? '打点を外した' : loss >= .03 ? '打点が少しずれた' : '';
  const causes = [face, contact].filter(Boolean);
  return [timing, ...(causes.length ? causes : ['ぶれはわずか'])].join('・');
}
const randomSpread = () => Math.random() + Math.random() - 1; // -1〜1。0 の近くほど出やすい
function scatterShot(result, { level, club, over = 0, isPutt = false, steady = 1, lie = { spread: 1, mishit: 1 }, aimed = SHAPES[0] }) {
  if (result.perfect) return result;
  const skill = skillSpread(level);
  // 飛距離のばらつきは、ドライバー以外は短くなる側だけ。クラブの性能以上には飛ばない。
  const reach = () => (club === 'driver' ? randomSpread() : -Math.abs(randomSpread()));
  if (isPutt) {
    const power = reach() * skill.puttDistance, degrees = randomSpread() * skill.puttDegrees;
    return { ...result, power: result.power * (1 + power), degrees: result.degrees + degrees, text: causeText(result.text, { degrees, loss: -power, isPutt }) };
  }
  // 芯を外す確率は、短いクラブほど低い（LW はドライバーの 3 割）。
  const clubs = Object.keys(CLUB_SPECS).filter((key) => key !== 'putter'), length = 1 - .7 * clubs.indexOf(club) / (clubs.length - 1);
  const risk = 1 + OVERSWING_RISK * over;
  const compact = SWING_SPREAD_FLOOR + (1 - SWING_SPREAD_FLOOR) * (result.swing ?? 1);
  const mishit = Math.random() < skill.mishit * length * steady * lie.mishit * risk * compact;
  // 選んだ球筋は、熟練度が低いと逆に曲がることがあり、曲がる量もぶれる。
  const technique = shapeSkill(level), reversed = aimed[1] !== 0 && Math.random() < technique.reverse;
  const bend = (reversed ? -1 : 1) * (1 + randomSpread() * technique.variation);
  const power = reach() * skill.distance * steady * lie.spread * compact;
  const degrees = randomSpread() * skill.degrees * steady * lie.spread * risk * compact;
  const text = causeText(result.text, { degrees, loss: -power, mishit });
  return {
    ...result,
    bend,
    power: result.power * (1 + power) * (mishit ? MISHIT_POWER : 1),
    degrees: result.degrees + degrees,
    text: reversed ? `${text}・逆球（${aimed[0]}が${aimed[1] < 0 ? '右' : '左'}へ）` : text,
  };
}

/* ---- 転がし（ランニングアプローチ） ---- */
// ロフトを立てて低く打ち出し、転がして寄せる。葉の下（地上 2m 未満）を通せる。
// 最大の振りでの総距離の、クラブの飛距離に対する割合。ヘッドスピード 40m/s で 5番 50m、9番 30m。
const RUNNING_RATE = { iron5: 50 / 140, iron6: 45 / 130, iron7: 40 / 120, iron8: 35 / 110, iron9: 30 / 100 };
const RUNNING_TOP = .23; // 最大の振り。ヘッドが腰の高さ
const RUNNING_LOFT = .5, RUNNING_ROLL = 2; // 打ち出し角の倍率、キャリーに対する転がりの比

/* ---- バンカーのエクスプロージョン ---- */
// 球の手前の砂を打って出す。距離は振り幅ではなく、フェースの開き具合で決める。
// SW のスクエアが 30yd（ヘッドスピード 40m/s）になる割合。ほかのクラブも同じ割合で、長さに応じて伸びる。
const EXPLOSION_RATE = 30 * .9144 / CLUB_SPECS.sw[1];
const EXPLOSION_CLUBS = ['iron9', 'pw', 'gw', 'sw', 'lw'];
// [表示名, 距離の割合, 右へ打ち出す角度, 打ち出し角に足す角度, 着地後に転がる割合]。開くほど右に出るので、左を向いて打つ。
const FACES = [['スクエア', 1, 0, 0, .12], ['開く', 2 / 3, 10, 7, .08], ['大きく開く', 1 / 3, 20, 14, .03]];
// 目玉も同じ打ち方で、SW のスクエアだけ。距離が大きく落ちて（出すだけ）、着地後はよく転がる。
const BURIED_DISTANCE = 1 / 3, BURIED_RUN = .5;
const EXPLOSION_MIN_SIZE = .25; // 腰より手前で止めると、砂に負けて出ない
const EXPLOSION_SAFE = .15, DUFF_LOSS = .3;

// 早め（offset が正）は砂を厚く取る（ダフリ）。少し短くなるだけで出る。
// 遅めは球に直接当たり、ホームランになる（homer）。
function judgeExplosion({ offset, widthRate = 1 }) {
  const safe = EXPLOSION_SAFE * widthRate;
  const miss = Math.max(0, Math.abs(offset) - safe) / (1 - safe);
  const perfect = Math.abs(offset) <= .025, duff = miss > 0 && offset > 0, homer = miss > 0 && offset < 0;
  return {
    perfect, homer, curve: 0, degrees: offset * 6 / widthRate,
    power: duff ? 1 - DUFF_LOSS * miss : 1,
    text: perfect ? '真芯！' : duff ? '砂を厚く取りました（早い）' : homer ? 'ホームラン！球に直接当たりました（遅い）' : 'うまく砂を取れました',
  };
}
// 熟練度によるばらつき。芯を外した時は短くなる側だけで、ホームランにはしない。
function scatterExplosion(result, { level, steady = 1 }) {
  if (result.perfect || result.homer) return result;
  const skill = skillSpread(level), mishit = Math.random() < skill.mishit * .3 * steady;
  return {
    ...result,
    power: result.power * (1 - Math.abs(randomSpread()) * skill.distance * steady) * (mishit ? MISHIT_POWER : 1),
    degrees: result.degrees + randomSpread() * skill.degrees * steady * .6,
    text: mishit ? '芯を外して、ダフりました' : result.text,
  };
}
