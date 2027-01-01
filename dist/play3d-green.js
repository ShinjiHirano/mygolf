// 仮想空間プレイのグリーン情報。打球の転がりと同じ地形（scene.terrainHeight）と
// グリーンの範囲（scene.surfaceAt）から作るので、表示と実際の転がりが食い違わない。
// play3d.js より先に読み込む。長さはメートル。
function createGreenInfo(scene) {
  const height = (p) => scene.terrainHeight(p.x, p.y);
  const onGreen = (p) => scene.surfaceAt(p.x, p.y) === 'green';
  const CELL = .8, CONTOUR = .04; // 濃淡のます目と、等高線の高さの間隔
  const cache = new Map();

  // 地形はホールごとに変わらないので、ます目と高さは一度だけ求める。
  function mesh() {
    const key = scene.hole().number;
    if (cache.has(key)) return cache.get(key);
    const center = scene.greenCenter(), shape = scene.hole().layout?.green ?? {};
    // 縦長や2円のグリーンは、経路の向きによらず全体が入る正方形を調べる。
    const rx = Math.max(shape.radiusX ?? 16, shape.radiusY ?? 11), ry = rx;
    const cells = [], arrows = [], contours = [];
    let min = Infinity, max = -Infinity;
    for (let x = center.x - rx; x < center.x + rx; x += CELL) for (let y = center.y - ry; y < center.y + ry; y += CELL) {
      const middle = { x: x + CELL / 2, y: y + CELL / 2 };
      if (!onGreen(middle)) continue;
      const corners = [[x, y], [x + CELL, y], [x + CELL, y + CELL], [x, y + CELL]].map(([a, b]) => ({ x: a, y: b, z: height({ x: a, y: b }) }));
      const z = height(middle);
      min = Math.min(min, z); max = Math.max(max, z);
      cells.push({ corners, middle, z });
      for (let level = Math.ceil(Math.min(...corners.map((c) => c.z)) / CONTOUR) * CONTOUR; level < Math.max(...corners.map((c) => c.z)); level += CONTOUR) {
        const hits = [];
        corners.forEach((a, i) => {
          const b = corners[(i + 1) % 4];
          if ((a.z - level) * (b.z - level) >= 0) return;
          const m = (level - a.z) / (b.z - a.z);
          hits.push({ x: a.x + (b.x - a.x) * m, y: a.y + (b.y - a.y) * m, z: level });
        });
        if (hits.length >= 2) contours.push([hits[0], hits[1]]);
      }
    }
    // 下りの向き。傾きが 0.5% 未満の場所には矢印を出さない。
    for (let x = center.x - rx + 1.2; x < center.x + rx; x += 2.4) for (let y = center.y - ry + 1.2; y < center.y + ry; y += 2.4) {
      if (!onGreen({ x, y })) continue;
      const gx = (height({ x: x + .3, y }) - height({ x: x - .3, y })) / .6, gy = (height({ x, y: y + .3 }) - height({ x, y: y - .3 })) / .6;
      const grade = Math.hypot(gx, gy);
      if (grade >= .005) arrows.push({ x, y, dx: -gx / grade, dy: -gy / grade, grade });
    }
    const result = { center, rx, ry, cells, arrows, contours, min, max };
    cache.set(key, result);
    return result;
  }

  // 高い面ほど明るく塗る。差が小さいグリーンは、色の差も小さくする。
  function color(z, { min, max }) {
    const range = Math.max(.25, max - min), ratio = .5 + (z - (min + max) / 2) / range;
    const low = [78, 150, 66], high = [186, 228, 108];
    return `rgb(${low.map((v, i) => Math.round(v + (high[i] - v) * Math.max(0, Math.min(1, ratio)))).join(',')})`;
  }

  // ボールからカップまでの上り下りと曲がり。samples は断面図にも使う。
  function read(ball, cup) {
    const dx = cup.x - ball.x, dy = cup.y - ball.y, distance = Math.hypot(dx, dy) || 1;
    const left = { x: -dy / distance, y: dx / distance };
    const samples = Array.from({ length: 41 }, (_, i) => {
      const ratio = i / 40, p = { x: ball.x + dx * ratio, y: ball.y + dy * ratio };
      // cross は左右 0.8m の高さの差。左が高ければ正で、ボールは右へ曲がる。
      return { ratio, z: height(p), cross: height({ x: p.x + left.x * .8, y: p.y + left.y * .8 }) - height({ x: p.x - left.x * .8, y: p.y - left.y * .8 }) };
    });
    samples.forEach((s, i) => {
      const a = samples[Math.max(0, i - 1)], b = samples[Math.min(40, i + 1)];
      s.grade = (b.z - a.z) / Math.max(.01, (b.ratio - a.ratio) * distance);
    });
    const elevation = height(cup) - height(ball);
    const cross = samples.slice(5, 36).reduce((sum, s) => sum + s.cross, 0) / 31;
    return {
      distance, elevation, samples,
      rise: Math.abs(elevation) < .018 ? 'ほぼ水平' : `${elevation > 0 ? '上り' : '下り'} ${Math.round(Math.abs(elevation) * 100)}cm`,
      bend: Math.abs(cross) < .008 ? 'ほぼストレート' : cross > 0 ? '右へ曲がる（スライス）' : '左へ曲がる（フック）',
    };
  }

  // 地面に描く分。旗やボールより先に描く。
  function drawSurface(ctx) {
    const data = mesh(), lift = .17; // グリーンの楕円（review.js）と同じ高さ
    const screen = (p, up = lift) => scene.project({ x: p.x, y: p.y, z: (p.z ?? height(p)) + up });
    ctx.save();
    for (const cell of data.cells) {
      const points = cell.corners.map((p) => screen(p));
      if (points.some((p) => !p)) continue;
      ctx.fillStyle = ctx.strokeStyle = color(cell.z, data); ctx.lineWidth = 1;
      ctx.beginPath(); points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    ctx.strokeStyle = '#efffd0aa'; ctx.lineWidth = Math.max(1, scene.canvas.width / 1100); ctx.beginPath();
    for (const [a, b] of data.contours) {
      const p = screen(a), q = screen(b);
      if (p && q) { ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); }
    }
    ctx.stroke();
    ctx.strokeStyle = ctx.fillStyle = '#83d9ff';
    for (const arrow of data.arrows) {
      const length = .3 + Math.min(.4, arrow.grade * 8);
      const at = (along, side) => screen({ x: arrow.x + arrow.dx * along - arrow.dy * side, y: arrow.y + arrow.dy * along + arrow.dx * side });
      const tail = at(-length / 2, 0), neck = at(length / 2 - .12, 0), tip = at(length / 2, 0), a = at(length / 2 - .14, .07), b = at(length / 2 - .14, -.07);
      if (!tail || !neck || !tip || !a || !b) continue;
      ctx.lineWidth = Math.max(1, Math.min(3, tip.scale * .02));
      ctx.beginPath(); ctx.moveTo(tail.x, tail.y); ctx.lineTo(neck.x, neck.y); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(tip.x, tip.y); ctx.lineTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }

  // ボールからカップまでの直線。曲がりを読む基準にする。
  function drawLine(ctx, ball, cup) {
    ctx.save(); ctx.strokeStyle = '#ffffffcc'; ctx.lineWidth = Math.max(1, scene.canvas.width / 800); ctx.setLineDash([3, 6]); ctx.beginPath();
    let drawing = false;
    for (let i = 0; i <= 24; i += 1) {
      const p = { x: ball.x + (cup.x - ball.x) * i / 24, y: ball.y + (cup.y - ball.y) * i / 24 };
      const q = scene.project({ ...p, z: height(p) + .03 });
      if (!q) { drawing = false; continue; }
      if (drawing) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y);
      drawing = true;
    }
    ctx.stroke(); ctx.restore();
  }

  const panel = (ctx, x, y, w, h, title) => {
    ctx.fillStyle = '#062b20e0'; ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.fill();
    ctx.fillStyle = '#eaffd6'; ctx.font = '800 14px system-ui'; ctx.textAlign = 'left'; ctx.fillText(title, x + 12, y + 21);
  };
  const dot = (ctx, x, y, fill) => { ctx.fillStyle = fill; ctx.strokeStyle = '#153729'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); };

  // 真上から見た図。up の向きを上にするので、左右はボール後方から見た画面と同じになる。
  function drawPlan(ctx, x, y, ball, cup, up) {
    const data = mesh(), size = 200, half = size / 2 - 18, scale = half / Math.max(data.rx, data.ry);
    const at = (p) => {
      const dx = p.x - data.center.x, dy = p.y - data.center.y;
      return { x: x + size / 2 + (dx * up.y - dy * up.x) * scale, y: y + size / 2 + 8 - (dx * up.x + dy * up.y) * scale };
    };
    panel(ctx, x, y, size, size + 24, 'グリーン平面図');
    ctx.save(); ctx.beginPath(); ctx.rect(x, y + 28, size, size - 28); ctx.clip();
    for (const cell of data.cells) {
      ctx.fillStyle = ctx.strokeStyle = color(cell.z, data); ctx.lineWidth = .8;
      ctx.beginPath(); cell.corners.map(at).forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    ctx.strokeStyle = '#0d5f86'; ctx.lineWidth = 1.5;
    for (const arrow of data.arrows) {
      const a = at({ x: arrow.x - arrow.dx * .7, y: arrow.y - arrow.dy * .7 }), b = at({ x: arrow.x + arrow.dx * .7, y: arrow.y + arrow.dy * .7 });
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      ctx.fillStyle = '#0d5f86'; ctx.beginPath(); ctx.arc(b.x, b.y, 2.2, 0, Math.PI * 2); ctx.fill();
    }
    if (ball) { const b = at(ball), c = at(cup); ctx.strokeStyle = '#ffffff'; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.stroke(); ctx.setLineDash([]); dot(ctx, b.x, b.y, '#ffffff'); }
    const c = at(cup); dot(ctx, c.x, c.y, '#ff7fcb');
    ctx.restore();
    ctx.fillStyle = '#eaffd6'; ctx.font = '600 11px system-ui'; ctx.textAlign = 'left';
    ctx.fillText('明＝高い　青＝下り　桃＝カップ', x + 10, y + size + 15);
  }

  // パット読みの数値と、進行方向の傾き・左右の切れの断面図。
  function drawRead(ctx, width, bottom, result) {
    const grade = Math.abs(result.elevation / result.distance * 100).toFixed(1);
    panel(ctx, 14, 14, 330, 74, 'パット読み（ボール → カップ）');
    ctx.fillStyle = '#ffffff'; ctx.font = '800 16px system-ui'; ctx.fillText(`${result.rise}・${grade}%・${result.distance.toFixed(1)}m`, 26, 56);
    ctx.fillStyle = result.bend.startsWith('左') ? '#9feaff' : result.bend.startsWith('右') ? '#ffd985' : '#dfffc4';
    ctx.fillText(`曲がり：${result.bend}`, 26, 78);
    const x = width - 344, y = bottom - 184;
    panel(ctx, x, y, 330, 170, 'パットラインの断面');
    // 下限を置いて、ほぼ平らな線が大きく波打って見えないようにする。
    // up と down は線が上下にある時の呼び名、percent は傾き（%）にする倍率、flat は傾きがない時の言葉。
    const chart = (top, label, key, sign, floor, stroke, { up, down, percent, flat }) => {
      const left = x + 12, w = 306, h = 44, base = top + h / 2;
      const max = Math.max(floor, ...result.samples.map((s) => Math.abs(s[key])));
      ctx.fillStyle = '#cfe8c4'; ctx.font = '600 11px system-ui'; ctx.fillText(label, left, top - 4);
      // 線を見なくても分かるように、上下それぞれの一番強い傾きを言葉で示す。.5% 未満は傾きなしとする。
      const heights = result.samples.map((s) => -sign * s[key] * percent);
      const text = [[up, Math.max(...heights)], [down, -Math.min(...heights)]]
        .filter(([, value]) => value >= .5).map(([name, value]) => `${name} ${value.toFixed(1)}%`).join('・') || flat;
      ctx.fillStyle = '#ffffff'; ctx.font = '800 12px system-ui'; ctx.textAlign = 'right'; ctx.fillText(text, left + w, top - 4); ctx.textAlign = 'left';
      ctx.strokeStyle = '#83b87a88'; ctx.lineWidth = 1; ctx.strokeRect(left, top, w, h);
      ctx.strokeStyle = stroke; ctx.lineWidth = 3; ctx.beginPath();
      result.samples.forEach((s, i) => { const px = left + s.ratio * w, py = base + sign * s[key] / max * h * .42; if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py); });
      ctx.stroke();
      // 傾きゼロの基準線。平らな時も隠れないように、傾きの線の上に描く。
      ctx.strokeStyle = '#ffffffcc'; ctx.lineWidth = 1; ctx.setLineDash([3, 4]); ctx.beginPath(); ctx.moveTo(left, base); ctx.lineTo(left + w, base); ctx.stroke(); ctx.setLineDash([]);
    };
    chart(y + 42, '進行方向（上＝上り）', 'grade', -1, .03, '#f5a65b', { up: '上り', down: '下り', percent: 100, flat: '平ら' });
    // cross は左右 0.8m ずつ（幅 1.6m）の高さの差。
    chart(y + 108, '左右の切れ（上＝フック）', 'cross', 1, .03, '#9feaff', { up: 'フック', down: 'スライス', percent: 100 / 1.6, flat: 'まっすぐ' });
    ctx.fillStyle = '#cfe8c4'; ctx.fillText('ボール', x + 12, y + 164); ctx.textAlign = 'right'; ctx.fillText('カップ', x + 318, y + 164); ctx.textAlign = 'left';
  }

  // 画面に重ねる表。ball がある時はパット読みも出す。up は平面図で上にする向き。
  function drawPanels(ctx, { ball, cup, up }) {
    const unit = scene.canvas.width / 1200, width = 1200, bottom = scene.canvas.height / unit;
    ctx.save(); ctx.scale(unit, unit);
    drawPlan(ctx, width - 214, 196, ball, cup, up);
    if (ball) drawRead(ctx, width, bottom, read(ball, cup));
    ctx.restore();
  }

  return { read, drawSurface, drawLine, drawPanels };
}
