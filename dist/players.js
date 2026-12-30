// このブラウザで遊ぶ人の名前。記録・ハンディキャップ・レベル・中断中のラウンドは、プレイヤーごとに分ける。
// ログインではないので、誰でも名前を選び直せる。player-skill.js と play3d-setup.js より先に読み込む。
const PLAYERS_KEY = 'fairway.players';
const CURRENT_PLAYER_KEY = 'fairway.player';
// 名前を分ける前の記録は、最初のプレイヤーのものとする。
const FIRST_PLAYER = { id: 'p1', name: 'プレイヤー1' };
const NAME_MAX = 20;

// 保存内容は { list: [{ id, name }], current: id }。
function loadPlayers() {
  try {
    const saved = JSON.parse(localStorage.getItem(PLAYERS_KEY));
    if (saved?.list?.length) return saved;
  } catch { /* 保存できない環境や壊れた値は、最初のプレイヤーだけにする */ }
  return { list: [FIRST_PLAYER], current: FIRST_PLAYER.id };
}
function savePlayers(players) {
  try { localStorage.setItem(PLAYERS_KEY, JSON.stringify(players)); return true; } catch { return false; }
}
// 選んだ人はタブごとに覚える。別のタブで人を替えても、プレー中のラウンドの持ち主は変わらない。
function currentPlayer() {
  const { list, current } = loadPlayers();
  let own = null;
  try { own = sessionStorage.getItem(CURRENT_PLAYER_KEY); } catch { /* 全タブ共通の選択を使う */ }
  return list.find(item => item.id === own) ?? list.find(item => item.id === current) ?? list[0];
}
function selectPlayer(id) {
  try { sessionStorage.setItem(CURRENT_PLAYER_KEY, id); } catch { /* 全タブ共通の選択だけを残す */ }
  return savePlayers({ ...loadPlayers(), current: id });
}
function checkedName(name, ownId) {
  const clean = String(name).trim();
  if (!clean) throw new Error('名前を入力してください。');
  if (clean.length > NAME_MAX) throw new Error(`名前は ${NAME_MAX} 文字までです。`);
  if (loadPlayers().list.some(item => item.name === clean && item.id !== ownId)) throw new Error(`「${clean}」はすでに登録されています。`);
  return clean;
}
function addPlayer(name) {
  const players = loadPlayers(), player = { id: `p-${Date.now()}`, name: checkedName(name) };
  if (!savePlayers({ ...players, list: [...players.list, player] })) throw new Error('このブラウザーではプレイヤーを保存できません。');
  selectPlayer(player.id);
}
function renamePlayer(id, name) {
  const players = loadPlayers(), clean = checkedName(name, id);
  if (!savePlayers({ ...players, list: players.list.map(item => (item.id === id ? { ...item, name: clean } : item)) })) throw new Error('このブラウザーではプレイヤーを保存できません。');
}

// プレイヤーごとの保存先。最初のプレイヤーは、名前を分ける前のキーをそのまま使う。
function playerKey(base) {
  const { id } = currentPlayer();
  return id === FIRST_PLAYER.id ? base : `${base}:${id}`;
}
const roundsOf = (rounds, id) => rounds.filter(round => (round.playerId ?? FIRST_PLAYER.id) === id);

// 「戻る」で前の画面がそのまま復元された時に、人が替わっていたら読み込み直す。
const shownPlayerId = currentPlayer().id;
window.addEventListener('pageshow', event => { if (event.persisted && currentPlayer().id !== shownPlayerId) location.reload(); });
