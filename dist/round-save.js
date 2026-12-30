// 中断したラウンド。プレイヤーごとに1つだけ保存する。play3d-setup.js もこのキーを直接読む。
const ROUND_KEY = 'fairway.savedRound';

export function loadSavedRound() {
  try {
    const saved = JSON.parse(localStorage.getItem(playerKey(ROUND_KEY)) ?? 'null');
    return saved?.review?.sourceBrief?.holes?.length ? saved : null;
  } catch { return null; }
}
export function saveRound(saved) {
  try { localStorage.setItem(playerKey(ROUND_KEY), JSON.stringify(saved)); return true; } catch { return false; }
}
// id のラウンドが保存されている時だけ消す（別のラウンドの中断は残す）。
export function removeSavedRound(id) {
  try { if (loadSavedRound()?.id === id) localStorage.removeItem(playerKey(ROUND_KEY)); } catch { /* 消せなくてもプレイは続ける */ }
}
