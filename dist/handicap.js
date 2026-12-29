// ハンディキャップとレベル。記録したラウンド（IndexedDB の rounds）から毎回計算し、ハンディキャップ自体は保存しない。
export const START_HANDICAP = 36; // 開始の値。成績の上限でもある
const RECENT = 10, BEST = 5, ROUND_HOLES = 18;

// 数えるのは、打ち直しなしで回り終えた 18 ホールのラウンド。official はその時の打数で、後で打ち直しても残る。
export const countsForHandicap = round => Boolean(round.avatarId) && Number.isFinite(round.official) && round.holes.length === ROUND_HOLES;

// 直近 10 回のうち良い 5 回の平均。始めは 36 が 10 回あるとみなす。下がる時だけ更新する。
export function handicapOf(rounds, avatarId) {
  const recent = Array(RECENT).fill(START_HANDICAP);
  let handicap = START_HANDICAP;
  const counted = rounds.filter(round => round.avatarId === avatarId && countsForHandicap(round))
    .sort((a, b) => String(a.playedAt).localeCompare(String(b.playedAt)));
  for (const round of counted) {
    recent.shift();
    recent.push(Math.min(START_HANDICAP, round.official - round.par));
    const best = [...recent].sort((a, b) => a - b).slice(0, BEST);
    handicap = Math.min(handicap, best.reduce((sum, value) => sum + value, 0) / BEST);
  }
  return handicap;
}

// ハンディキャップ 0 が Lv.8 で、5 ごとに 1 レベル。
export const levelOfHandicap = handicap => Math.max(1, Math.min(10, 8 - Math.ceil(handicap / 5)));
// 表示用。アンダーパー（負の値）は、ゴルフの表記に合わせて + を付ける。
export const handicapLabel = handicap => (handicap < 0 ? `+${(-handicap).toFixed(1)}` : handicap.toFixed(1));
