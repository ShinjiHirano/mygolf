const canvas = document.querySelector('#preview'), ctx = canvas.getContext('2d');
const form = document.querySelector('#form');
const camera = document.querySelector('#camera'), move = document.querySelector('#move'), status = document.querySelector('#status');
// クラブの長さは固定なので、身長が変わったらモデルを作り直す。
let model, strike, builtHeight, still = null;
function build() {
  if (builtHeight === look.height) return;
  builtHeight = look.height;
  model = createSwingModel({ club: driverClub(look) });
  strike = model.timing(model.KEYS, 350, 700);
}
const settings = loadAvatarSettings();
let look = loadAvatar();

const AGES = { young: '若年', middle: '中年', senior: 'シニア' };
for (const avatar of AVATARS) {
  const level = loadSkillLevel(avatar.id);
  const label = document.createElement('label'), radio = document.createElement('input'), text = document.createElement('span'), detail = document.createElement('small');
  Object.assign(radio, { type: 'radio', name: 'id', value: avatar.id });
  text.textContent = `${avatar.name}（${avatar.gender === 'female' ? '女性' : '男性'}・${AGES[avatar.age]}・${avatar.height}cm）`;
  detail.textContent = `Lv.${level}（${skillName(level)}）・ヘッドスピード ${headSpeed(avatar.hs, level).toFixed(1)}m/s（Lv.1 ${avatar.hs[0]} → Lv.10 ${avatar.hs[1]}）`;
  text.append(detail); label.append(radio, text); document.querySelector('#list').append(label);
}
function fill() {
  form.elements.id.value = look.id;
  for (const key of AVATAR_COLOR_KEYS) form.elements[key].value = look[key];
}

// 色はアバターごとに覚える。「このアバターでプレイする」を押すまで保存しない。
form.addEventListener('input', (event) => {
  if (event.target.name === 'id') {
    look = avatarLook(event.target.value, settings.colors[event.target.value]);
    fill();
  } else if (AVATAR_COLOR_KEYS.includes(event.target.name)) {
    settings.colors[look.id] = Object.fromEntries(AVATAR_COLOR_KEYS.map((key) => [key, form.elements[key].value]));
    look = avatarLook(look.id, settings.colors[look.id]);
  } else return;
  status.textContent = '未保存の変更があります。';
});
form.addEventListener('submit', (event) => {
  event.preventDefault();
  settings.id = look.id;
  status.textContent = saveAvatarSettings(settings) ? `保存しました。${look.name}でプレイします。` : 'このブラウザーでは保存できませんでした。';
});
document.querySelector('#defaults').addEventListener('click', () => {
  delete settings.colors[look.id];
  look = avatarLook(look.id); fill(); status.textContent = '色を元に戻しました。保存すると反映されます。';
});

// アドレスで静止 → テイクバック → ダウンスイング → フィニッシュで静止、を繰り返す。
function progress(seconds) {
  const s = seconds % 4;
  if (s < .8) return 0;
  if (s < 2) return .55 * (s - .8) / 1.2;
  return strike((s - 2) * 1000);
}

function tick(now) {
  build();
  const t = still ?? (move.checked ? progress(now / 1000) : 0);
  const size = canvas.height * .78 * avatarScale(look), front = camera.value === 'front';
  const project = (p) => ({ x: canvas.width * .5 + (front ? p[0] : p[2] - .2) * size, y: canvas.height * .93 - p[1] * size, depth: front ? p[2] : -p[0] });
  ctx.fillStyle = '#dfeee0'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#7fae69'; ctx.fillRect(0, canvas.height * .9, canvas.width, canvas.height * .1);
  drawGolfer(ctx, model.pose(t), project, { unitSize: size, look, ball: t < .8 ? model.BALL : null });
  requestAnimationFrame(tick);
}

// ?view=rear&id=aoi&t=0 のように指定すると、その内容で静止表示する（保存はしない）。
const query = Object.fromEntries(new URLSearchParams(location.search));
if (query.id) look = avatarLook(query.id, settings.colors[query.id]);
if (query.view) camera.value = query.view;
fill();
if (query.t !== undefined) {
  move.checked = false;
  still = Number(query.t);
}
requestAnimationFrame(tick);
