// 近くの地面の質感。塗り終えた地面の上に、不規則な凸凹の陰影と草・砂粒などを重ねる。
// 見た目だけで、地形の高さや打球の判定は変えない。コース要素は作らない。
// 模様は地面の座標で決まるので、歩いても流れたりちらついたりしない。

// 近いほど細かい升目を使う。[升目の一辺 m, 手前 m, 奥 m]
const LEVELS = [[.3, .6, 9], [.8, 9, 26], [2.2, 26, 70]];
const FAR = LEVELS.at(-1)[2];
// blades: 1升の草の本数、height: 草丈 m、bump: 凸凹と濃淡の強さ、tones: 草や粒の色
const STYLES = {
  green: { bump: .14, grain: 2, tones: ['#a9da79', '#7ab65a'] },
  fringe: { bump: .3, blades: 4, height: .022, tones: ['#6aa653', '#3b7038'] },
  fairway: { bump: .34, blades: 4, height: .016, tones: ['#74b257', '#468540'] },
  approach: { bump: .32, blades: 4, height: .02, tones: ['#7ab85b', '#4a8942'] },
  tee: { bump: .26, blades: 4, height: .014, tones: ['#80bd5e', '#549445'] },
  firstcut: { bump: .36, blades: 5, height: .05, tones: ['#5b9e4c', '#2f6834'] },
  rough: { bump: .4, blades: 6, height: .13, tones: ['#64a14a', '#24562c', '#8aa650'] },
  deeprough: { bump: .5, blades: 6, height: .34, tones: ['#8c9c48', '#3c5523', '#a89d5c'] },
  ob: { bump: .45, blades: 4, height: .24, tones: ['#4a7a42', '#1b3d27', '#7d8a4a'] },
  bunker: { bump: .3, grain: 9, tones: ['#f3dea6', '#a8894f'] },
  cartpath: { bump: .08, grain: 6, tones: ['#d5d2c6', '#7d7a71'] },
  cliff: { bump: .3, grain: 4, tones: ['#b29c79', '#3f3225'] },
  water: { bump: 0, glint: true, tones: ['#bfe9ff', '#0d5378'] },
};
const LIGHT = '214, 240, 130', SHADE = '12, 48, 18';

function hashCell(i, j, salt) {
  let n = Math.imul(i | 0, 374761393) ^ Math.imul(j | 0, 668265263) ^ Math.imul(salt + 1, 1274126177);
  n = Math.imul(n ^ (n >>> 13), 1103515245);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
// なめらかな乱数。芝の育ちのむらに使う。
function patchNoise(x, y) {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j;
  const a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  const top = hashCell(i, j, 91) * (1 - a) + hashCell(i + 1, j, 91) * a;
  const bottom = hashCell(i, j + 1, 91) * (1 - a) + hashCell(i + 1, j + 1, 91) * a;
  return top * (1 - b) + bottom * b;
}

// 中心から外へ消えていく丸。一度だけ作り、拡大・縮小して使う。
function softSpot(rgb) {
  const spot = document.createElement('canvas');
  spot.width = spot.height = 64;
  const pen = spot.getContext('2d'), fade = pen.createRadialGradient(32, 32, 0, 32, 32, 32);
  fade.addColorStop(0, `rgba(${rgb}, 1)`); fade.addColorStop(.5, `rgba(${rgb}, .55)`); fade.addColorStop(1, `rgba(${rgb}, 0)`);
  pen.fillStyle = fade; pen.fillRect(0, 0, 64, 64);
  return spot;
}
// 地面のうねり。大小の波を混ぜる。
const relief = (x, y) => patchNoise(x / 1.8, y / 1.8) + patchNoise(x / .7 + 40, y / .7 + 40) * .35;

export function createGroundDetail({ context, canvas, camera, project, terrainHeight, surfaceAt }) {
  const cache = new Map();
  const lightSpot = softSpot(LIGHT), darkSpot = softSpot(SHADE);
  let cells = [], cursor = 0, shades = [], shadeCursor = 0;

  // 升ごとの位置・高さ・地面の種類と、その中の草の生え方。一度作れば使い回す。
  function cellAt(level, i, j) {
    const key = `${level}:${i}:${j}`;
    let cell = cache.get(key);
    if (cell) return cell;
    const size = LEVELS[level][0], random = salt => hashCell(i, j, salt + level * 40);
    const x = (i + random(1)) * size, y = (j + random(2)) * size;
    const surface = surfaceAt(x, y);
    // 塗り終えた面は地形より少し上にあるので、同じ高さに載せる。
    const patch = patchNoise(x / 4.5, y / 4.5) - .5;
    // うねりの斜面が光の方を向く度合いに、芝の育ちのむらと細かなばらつきを足す。
    const shade = (relief(x, y) - relief(x + .45, y + .6)) * 1.5 + patch * .9 + (random(9) - .5) * .5;
    cell = { x, y, z: terrainHeight(x, y) + .17, surface, size, random, patch, shade };
    cache.set(key, cell);
    return cell;
  }

  // 視野に入る升を集め、奥から順に並べる。
  function begin() {
    if (cache.size > 60000) cache.clear();
    cells = []; cursor = 0;
    const sin = Math.sin(camera.yaw), cos = Math.cos(camera.yaw);
    const spread = Math.tan(camera.fov * Math.PI / 360) * 1.08;
    LEVELS.forEach(([size, near, far], level) => {
      const corners = [[near, -1], [near, 1], [far, -1], [far, 1]].map(([forward, side]) => {
        const lateral = side * (forward * spread + size * 2);
        return { x: camera.x + sin * forward + cos * lateral, y: camera.y + cos * forward - sin * lateral };
      });
      const xs = corners.map(p => p.x / size), ys = corners.map(p => p.y / size);
      for (let j = Math.floor(Math.min(...ys)); j <= Math.max(...ys); j += 1) {
        for (let i = Math.floor(Math.min(...xs)); i <= Math.max(...xs); i += 1) {
          const dx = (i + .5) * size - camera.x, dy = (j + .5) * size - camera.y;
          const forward = dx * sin + dy * cos, lateral = dx * cos - dy * sin;
          if (forward < near || forward >= far || Math.abs(lateral) > forward * spread + size * 2) continue;
          cells.push({ level, i, j, forward });
        }
      }
    });
    cells.sort((a, b) => b.forward - a.forward);
    // ぼかしは手前にも広がる。先に描くと手前の地面に切り取られて筋になるので、広がりの手前の端で順番を決める。
    shades = cells.filter(({ i, j }) => !(i & 1) && !(j & 1)).map(cell => ({ ...cell, edge: cell.forward - LEVELS[cell.level][0] * 2.8 })).sort((a, b) => b.edge - a.edge);
    shadeCursor = 0;
  }

  // 地面の凸凹と芝の濃淡。輪郭のないぼかしを重ね合わせて、光の当たる側を明るく、影の側を暗くする。
  function drawShade(cell, screen, squash, strength) {
    const radius = cell.size * (1.7 + cell.random(3) * 1.1) * screen.scale;
    const value = cell.shade, alpha = Math.min(.5, Math.abs(value) * strength);
    if (radius < 2 || alpha < .02) return;
    const height = Math.max(1, radius * squash);
    context.globalAlpha = alpha;
    context.drawImage(value > 0 ? lightSpot : darkSpot, screen.x - radius, screen.y - height, radius * 2, height * 2);
  }

  function addBlades(paths, cell, style, level) {
    const { random } = cell;
    // 遠くの升は草を間引き、丈だけ残す。
    const count = level === 0 ? style.blades : Math.ceil(style.blades * .8);
    const vigor = 1 + cell.patch * .9;
    for (let k = 0; k < count; k += 1) {
      const x = cell.x + (random(30 + k) - .5) * cell.size * 1.3, y = cell.y + (random(40 + k) - .5) * cell.size * 1.3;
      const length = style.height * vigor * (.5 + random(50 + k));
      const foot = project({ x, y, z: cell.z });
      if (!foot) continue;
      const top = project({ x: x + (random(60 + k) - .5) * length, y: y + (random(70 + k) - .5) * length, z: cell.z + length });
      if (!top || Math.abs(top.y - foot.y) + Math.abs(top.x - foot.x) < 1.2) continue;
      const tone = style.tones[Math.floor(random(80 + k) * style.tones.length)];
      const width = Math.max(1, Math.min(3, Math.round(foot.scale * .012)));
      const path = pathFor(paths.stroke, `${width}|${tone}`);
      path.moveTo(foot.x, foot.y); path.lineTo(top.x, top.y);
    }
  }

  function addGrain(paths, cell, style, level) {
    const { random } = cell, count = level === 0 ? style.grain : Math.ceil(style.grain / 2);
    for (let k = 0; k < count; k += 1) {
      const point = project({ x: cell.x + (random(30 + k) - .5) * cell.size * 1.4, y: cell.y + (random(40 + k) - .5) * cell.size * 1.4, z: cell.z });
      if (!point) continue;
      const size = Math.max(1, Math.min(4, point.scale * (.006 + random(50 + k) * .012)));
      pathFor(paths.fill, style.tones[k % style.tones.length]).rect(point.x - size / 2, point.y - size / 4, size, Math.max(1, size * .6));
    }
  }

  // 水面は、横に長い短い光の筋。
  function addGlint(paths, cell, screen, style) {
    const { random } = cell;
    if (random(3) > .45) return;
    const half = cell.size * (.3 + random(4) * .9) * screen.scale;
    const path = pathFor(paths.stroke, `1|${style.tones[random(5) > .5 ? 0 : 1]}`);
    path.moveTo(screen.x - half, screen.y); path.quadraticCurveTo(screen.x, screen.y - half * .08, screen.x + half, screen.y);
  }

  // 砂の風紋。
  function addRipple(paths, cell, style) {
    const x = cell.x, y = cell.y, half = cell.size * .7;
    const left = project({ x: x - half, y: y + (cell.random(6) - .5) * .2, z: cell.z }), middle = project({ x, y: y + .09, z: cell.z }), right = project({ x: x + half, y: y + (cell.random(7) - .5) * .2, z: cell.z });
    if (!left || !middle || !right) return;
    const path = pathFor(paths.stroke, `1|${style.tones[1]}`);
    path.moveTo(left.x, left.y); path.quadraticCurveTo(middle.x, middle.y, right.x, right.y);
  }

  function pathFor(group, key) {
    let path = group.get(key);
    if (!path) group.set(key, path = new Path2D());
    return path;
  }

  // 遠くほど薄くして、大まかな面へ自然につなぐ。
  const fadeAt = forward => Math.min(1, (FAR - forward) / (FAR * .45));

  // 視線方向の距離が near 以上の、まだ描いていない升を描く。地面の帯を奥から塗るたびに呼ぶと、
  // 手前の地面が奥の草を隠す。
  function paint(near) {
    const paths = { fill: new Map(), stroke: new Map() };
    context.save();
    for (; shadeCursor < shades.length && shades[shadeCursor].edge >= near; shadeCursor += 1) {
      const { level, i, j, forward } = shades[shadeCursor], cell = cellAt(level, i, j), style = STYLES[cell.surface];
      if (!style?.bump) continue;
      const screen = project(cell);
      if (!screen || screen.x < -200 || screen.x > canvas.width + 200 || screen.y < -20 || screen.y > canvas.height + 200) continue;
      drawShade(cell, screen, Math.max(.12, Math.min(.8, (camera.z - cell.z) / screen.depth)), style.bump * fadeAt(forward));
    }
    context.globalAlpha = 1;
    for (; cursor < cells.length && cells[cursor].forward >= near; cursor += 1) {
      const { level, i, j, forward } = cells[cursor], cell = cellAt(level, i, j), style = STYLES[cell.surface];
      if (!style) continue;
      const screen = project(cell);
      if (!screen || screen.x < -60 || screen.x > canvas.width + 60 || screen.y < -20 || screen.y > canvas.height + 60) continue;
      if (style.blades && level < 2) addBlades(paths, cell, style, level);
      // 深いラフは、遠くからも株が見えるようにする。
      else if (style.height > .2 && forward < 50) addBlades(paths, cell, style, level);
      if (style.grain && level < 2) addGrain(paths, cell, style, level);
      if (cell.surface === 'bunker' && level < 2 && cell.random(8) < .35) addRipple(paths, cell, style);
      if (style.glint) addGlint(paths, cell, screen, style);
    }
    context.globalAlpha = 1;
    for (const [color, path] of paths.fill) { context.fillStyle = color; context.fill(path); }
    context.globalAlpha = .65; context.lineCap = 'round';
    for (const [key, path] of paths.stroke) {
      const [width, color] = key.split('|');
      context.lineWidth = Number(width) * Math.max(1, canvas.width / 1280); context.strokeStyle = color; context.stroke(path);
    }
    context.restore();
  }

  return { begin, paint, reset: () => cache.clear() };
}
