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
let look = loadAvatar();

for (const [key, list] of Object.entries(AVATAR_CHOICES)) form.elements[key].append(...list.map(([value, label]) => new Option(label, value)));
function fill() {
  for (const [key, value] of Object.entries(look)) form.elements[key].value = value;
  document.querySelector('#heightValue').textContent = look.height;
}

form.addEventListener('input', () => {
  look = cleanAvatar(Object.fromEntries(new FormData(form)));
  document.querySelector('#heightValue').textContent = look.height;
  status.textContent = '未保存の変更があります。';
});
form.addEventListener('submit', (event) => {
  event.preventDefault();
  status.textContent = saveAvatar(look) ? '保存しました。練習場でこのアバターを使います。' : 'このブラウザーでは保存できませんでした。';
});
document.querySelector('#defaults').addEventListener('click', () => {
  look = { ...DEFAULT_AVATAR }; fill(); status.textContent = '初期設定に戻しました。保存すると反映されます。';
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

// ?view=rear&gender=female&t=0 のように指定すると、その内容で静止表示する（保存はしない）。
const query = Object.fromEntries(new URLSearchParams(location.search));
if (Object.keys(query).length) look = cleanAvatar({ ...look, ...query });
if (query.view) camera.value = query.view;
fill();
if (query.t !== undefined) {
  move.checked = false;
  still = Number(query.t);
}
requestAnimationFrame(tick);
