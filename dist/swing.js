// 胸基準モデル（swing-model.js）の確認ページ。
const look = loadAvatar(), model = createSwingModel({ club: driverClub(look) });
const { KEYS, BALL, chest, planeZ, pose } = model;
const canvas = document.querySelector('#view'), ctx = canvas.getContext('2d');
const ui = Object.fromEntries(['play', 'time', 'camera', 'hip', 'phase', 'turn'].map((id) => [id, document.querySelector(`#${id}`)]));
// rear: 飛球線の後方から目標を見る（ボールは右側）。front: 正面（目標は右側）。
// 3 番目の値は視点への近さ。
const cameras = { rear: (p) => [p[2] - .2, p[1], -p[0]], front: (p) => [p[0], p[1], p[2]] };

function project(p) {
  const [x, y, depth] = cameras[ui.camera.value](p);
  const scale = canvas.height * .66 * avatarScale(look);
  return { x: canvas.width * .5 + x * scale, y: canvas.height * .9 - y * scale, depth };
}

function draw(t) {
  const p = pose(t, Number(ui.hip.value) / 100);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#dfeee0'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#7fae69'; ctx.fillRect(0, canvas.height * .86, canvas.width, canvas.height * .14);

  drawGolfer(ctx, p, project, { unitSize: canvas.height * .66 * avatarScale(look), look, ball: t < .8 ? BALL : null });

  if (ui.camera.value === 'rear') { // ボール→胸の延長線
    const from = project(BALL), to = project([0, 1.25, planeZ(1.25)]);
    ctx.strokeStyle = '#c0392b88'; ctx.lineWidth = 2; ctx.setLineDash([8, 8]);
    ctx.beginPath(); ctx.moveTo(from.x, from.y); ctx.lineTo(to.x, to.y); ctx.stroke(); ctx.setLineDash([]);
  }
  drawChestView(p);
  ui.phase.textContent = p.name;
  ui.turn.textContent = `胸 ${p.turn.toFixed(0)}° / 腰 ${p.hipTurn.toFixed(0)}°（＋が目標側）`;
}

// 「胸に目があったら」の小窓。手元の軌跡がほぼ上下になることを確認する。
function drawChestView(p) {
  const size = 210, x = 16, y = 16, scale = 330;
  const at = (v) => [x + size / 2 - v[0] * scale, y + 70 - v[1] * scale];
  ctx.fillStyle = '#ffffffe8'; ctx.fillRect(x, y, size, size);
  ctx.fillStyle = '#173427'; ctx.font = '700 14px system-ui'; ctx.textAlign = 'center';
  ctx.fillText('胸から見た手元', x + size / 2, y + 20);
  ctx.strokeStyle = '#9ab'; ctx.lineWidth = 2; ctx.setLineDash([4, 4]);
  ctx.beginPath(); ctx.moveTo(x + size / 2, y + 30); ctx.lineTo(x + size / 2, y + size - 8); ctx.stroke(); ctx.setLineDash([]);
  ctx.strokeStyle = '#e08a2e'; ctx.lineWidth = 3; ctx.beginPath();
  KEYS.forEach((k, i) => { const q = at(k.grip); if (i) ctx.lineTo(...q); else ctx.moveTo(...q); });
  ctx.stroke();
  ctx.fillStyle = '#c0392b'; ctx.beginPath(); ctx.arc(...at(p.gripLocal), 8, 0, Math.PI * 2); ctx.fill();
}

// 区間ごとの再生時間（秒）。切り返し以降は速くする。
// トップまでの区間ごとの秒数。切り返し以降はヘッドの動きで速さを決める。
const SECONDS = [.45, .2, .2, .35];
const DOWN_MS = 420 + model.topPause(.55), STRIKE_MS = DOWN_MS + 750;
const strike = model.timing(KEYS, DOWN_MS, 750);
let playing = true, last = performance.now(), hold = 0, elapsed = null; // elapsed: 切り返しからのミリ秒

function tick(now) {
  const dt = Math.min(.05, (now - last) / 1000); last = now;
  let t = Number(ui.time.value) / 1000;
  if (playing) {
    if (t >= 1) { hold += dt; if (hold > 1.2) { t = 0; hold = 0; elapsed = null; } }
    else if (t >= .55) {
      // スライダーの値は刻みが粗いので、時間は別に持つ。途中から再生する時は今の t から求める。
      if (elapsed === null) for (elapsed = 0; elapsed < STRIKE_MS && strike(elapsed) < t; elapsed += 4);
      elapsed += dt * 1000;
      t = elapsed >= STRIKE_MS ? 1 : strike(elapsed);
    } else {
      elapsed = null;
      let i = 0;
      while (i < KEYS.length - 2 && t >= KEYS[i + 1].t) i += 1;
      t = Math.min(1, t + dt * (KEYS[i + 1].t - KEYS[i].t) / SECONDS[i]);
    }
    ui.time.value = String(t * 1000);
  }
  draw(t);
  requestAnimationFrame(tick);
}

ui.play.addEventListener('click', () => { playing = !playing; ui.play.textContent = playing ? '一時停止' : '再生'; });
ui.time.addEventListener('input', () => { playing = false; elapsed = null; ui.play.textContent = '再生'; });

// ?t=0.55&view=front で特定の姿勢を止めて表示できる。
const query = new URLSearchParams(location.search);
if (query.has('view')) ui.camera.value = query.get('view');
if (query.has('t')) { playing = false; ui.play.textContent = '再生'; ui.time.value = String(Number(query.get('t')) * 1000); }
requestAnimationFrame(tick);
