// プレイのトップ（play/）。プレイヤー・コース・アバターを選んで、ラウンドか練習場へ進む。
import { databaseRead, databaseReadAll, newestFirst, updatedLabel } from './course-db.js';
import { loadSavedRound } from './round-save.js';
import { handicapLabel, handicapOf, levelOfHandicap } from './handicap.js';
import { dateLabel, showScorecard, versusPar } from './scorecard.js';

const $ = selector => document.querySelector(selector);
const COURSE_KEY = 'fairway.playCourse';
const SAMPLE = { id: 'sample', title: '見本コース', detail: '3ホール・Par 12・1,020 yd' };
let records = [];
let allRounds = null; // このブラウザの全員のラウンド。読み込むまでは null
const myRounds = () => allRounds && roundsOf(allRounds, currentPlayer().id);

function choice(name, value, checked, ...content) {
  const label = document.createElement('label'), radio = document.createElement('input');
  Object.assign(radio, { type: 'radio', name, value, checked });
  label.append(radio, ...content);
  return label;
}

function caption(title, detail) {
  const text = document.createElement('span'), small = document.createElement('small');
  text.textContent = title; small.textContent = detail; text.append(small);
  return text;
}

function summary(record) {
  const holes = record.sourceBrief.holes;
  const total = key => holes.reduce((sum, hole) => sum + hole[key], 0);
  return `${holes.length}ホール・Par ${total('par')}・${total('lengthYd').toLocaleString('ja-JP')} yd`;
}

async function showCourses() {
  let active;
  try {
    records = (await databaseReadAll('courses')).sort(newestFirst);
    active = (await databaseRead('settings', 'activeCourseId'))?.value;
  } catch (error) { $('#status').textContent = `登録コースを読み込めませんでした: ${error.message}`; }
  const courses = [...records.map(record => ({ id: record.id, title: record.title, detail: `${summary(record)}・${updatedLabel(record)}${record.id === active ? '・コース管理で選択中' : ''}` })), SAMPLE];
  let last = null;
  try { last = localStorage.getItem(COURSE_KEY); } catch { /* 保存できない環境では先頭を選ぶ */ }
  // 前に見本コースを選んだ時を除き、コース管理で選んでいるコースを最初に選ぶ。
  const selected = [last === SAMPLE.id ? last : active, courses[0].id].find(id => courses.some(course => course.id === id));
  $('#courseList').replaceChildren(...courses.map(course => choice('course', course.id, course.id === selected, caption(course.title, course.detail))));
  $('#start').disabled = false;
}

// アドレスの姿勢を小さく描いて、見た目で選べるようにする。
function portrait(look) {
  const canvas = document.createElement('canvas');
  Object.assign(canvas, { width: 160, height: 200 });
  canvas.setAttribute('aria-hidden', 'true');
  const model = createSwingModel({ club: driverClub(look) }), size = canvas.height * .88 * avatarScale(look);
  const project = p => ({ x: canvas.width * .5 + p[0] * size, y: canvas.height * .95 - p[1] * size, depth: p[2] });
  drawGolfer(canvas.getContext('2d'), model.pose(0), project, { unitSize: size, look });
  return canvas;
}

function showAvatars() {
  const settings = loadAvatarSettings(), played = myRounds();
  $('#avatarList').replaceChildren(...AVATARS.map(avatar => {
    // 記録を読めた時は、そこから計算したレベルに合わせる。
    const handicap = played && handicapOf(played, avatar.id);
    if (played) saveSkillLevel(avatar.id, levelOfHandicap(handicap));
    const level = loadSkillLevel(avatar.id), look = avatarLook(avatar.id, settings.colors[avatar.id]);
    const skill = `${played ? `HC ${handicapLabel(handicap)}・` : ''}Lv.${level}・HS ${headSpeed(avatar.hs, level).toFixed(1)}m/s`;
    return choice('avatar', avatar.id, avatar.id === settings.id, portrait(look), caption(avatar.name, skill));
  }));
}

// アバターは選んだ時点で保存する（練習場にもそのまま反映する）。
$('#avatarList').addEventListener('change', event => {
  if (!saveAvatarSettings({ ...loadAvatarSettings(), id: event.target.value })) $('#status').textContent = 'このブラウザーではアバターを保存できませんでした。';
});

$('#startForm').addEventListener('submit', async event => {
  event.preventDefault();
  if (loadSavedRound() && !window.confirm('新しいラウンドを始めて1打目を打つと、中断したラウンドは消えます。始めますか？')) return;
  const id = new FormData(event.target).get('course');
  try {
    // この画面を開いた後にコースを更新していることがあるので、始める時に読み直す。
    const record = records.some(item => item.id === id) ? await databaseRead('courses', id) : undefined;
    if (!record && id !== 'sample') throw new Error('このコースは登録から削除されています。画面を読み込み直してください。');
    localStorage.setItem(COURSE_KEY, id);
    if (record) localStorage.setItem('fairway-atelier-review:round', JSON.stringify({ id: 'round', title: record.title, courseId: record.id, sourceBrief: record.sourceBrief, activeHole: 0, prompts: [], generation: 0, createdAt: new Date().toISOString() }));
  } catch (error) {
    $('#status').textContent = `ラウンドを始められませんでした: ${error.message}`;
    return;
  }
  location.href = id === 'sample' ? './round.html?course=sample' : './round.html?review=round';
});

// 中断したラウンドがあれば、続きから始められる。
function showResume() {
  const saved = loadSavedRound();
  $('#resume').hidden = !saved;
  if (saved) $('#resumeDetail').textContent = `${saved.review.title}・HOLE ${saved.holeNumber}・${saved.strokes + 1}打目（${dateLabel(saved.savedAt)}）`;
}
$('#resume').addEventListener('click', () => {
  const saved = loadSavedRound();
  if (!saved) return showResume();
  // 中断した時のアバターに戻す。
  saveAvatarSettings({ ...loadAvatarSettings(), id: saved.avatarId });
  location.href = './round.html?resume=1';
});

// これまでのラウンドのスコア。新しい順に並べ、選ぶとスコアカードを開く。
async function showRounds() {
  try { allRounds = await databaseReadAll('rounds'); showAvatars(); } catch (error) { $('#status').textContent = `スコアを読み込めませんでした: ${error.message}`; }
  listRounds();
}

function listRounds() {
  const rounds = [...(myRounds() ?? [])].sort((a, b) => String(b.playedAt).localeCompare(String(a.playedAt)));
  $('#rounds').hidden = !rounds.length;
  $('#roundList').replaceChildren(...rounds.map(round => {
    const item = document.createElement('li'), button = document.createElement('button');
    button.type = 'button';
    button.textContent = `${dateLabel(round.playedAt)}　${round.courseTitle}　${round.strokes}（${versusPar(round.strokes - round.par)}）${round.redone ? '　打ち直しあり' : ''}`;
    button.addEventListener('click', () => showScorecard(round));
    item.append(button);
    return item;
  }));
}

function showPlayers() {
  const { id } = currentPlayer();
  $('#playerList').replaceChildren(...loadPlayers().list.map(player => {
    const name = document.createElement('span');
    name.textContent = player.name;
    return choice('player', player.id, player.id === id, name);
  }));
}
// 人が替わったら、その人の HC・レベル・スコア・中断中のラウンドに入れ替える。
function showPlayerData() { showAvatars(); listRounds(); showResume(); }

$('#playerList').addEventListener('change', event => { selectPlayer(event.target.value); showPlayerData(); });
function askName(message, initial, apply) {
  const name = window.prompt(message, initial);
  if (name === null) return;
  try { apply(name); $('#status').textContent = ''; } catch (error) { $('#status').textContent = error.message; return; }
  showPlayers(); showPlayerData();
}
$('#addPlayer').addEventListener('click', () => askName('追加するプレイヤーの名前', '', addPlayer));
$('#renamePlayer').addEventListener('click', () => askName('新しい名前', currentPlayer().name, name => renamePlayer(currentPlayer().id, name)));

showPlayers();
showAvatars();
showRounds();
showResume();
// 色を変えて「戻る」で帰ってきた時も、最新の内容を表示する。
window.addEventListener('pageshow', event => { if (event.persisted) { showPlayers(); showRounds(); showAvatars(); showResume(); } });
showCourses();
