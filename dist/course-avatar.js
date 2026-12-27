// コースのプレイ画面に立つアバター。スイングメーターの状態を姿勢に変えるだけで、打球の計算には関わらない。
// swing-model.js と avatar.js の後に読み込む。
function createCourseAvatar({ headScale: HEAD_SCALE = 2.2 } = {}) {
  const look = loadAvatar();
  // HEAD_SCALE: 画面のボールは実寸より大きいので、ヘッドも合わせる。
  // [手元からヘッドまで（身長比）, アドレスの左右位置, 前傾角, 手元が前へ出る角度, ロフト]。ロフトがないものはウッドのヘッド。
  const SPECS = {
    driver: [driverClub(look), .12, 33, 12], wood3: [.6, .11, 35, 10], wood5: [.59, .1, 36, 9], hybrid: [.575, .09, 37, 8],
    iron4: [.57, .08, 38, 7, 22], iron5: [.563, .07, 38.5, 6.5, 26], iron6: [.557, .06, 39, 6, 30], iron7: [.55, .05, 40, 5, 34],
    iron8: [.543, .04, 40.5, 4.5, 38], iron9: [.537, .03, 41, 4, 42], pw: [.52, .02, 42, 3, 46], gw: [.52, .02, 42.5, 2.5, 50],
    sw: [.515, .02, 43, 2, 56], lw: [.515, .02, 43, 2, 60], putter: [.45, 0, 45, 0, 4],
  };
  // ヘッドの容積（cc）。見た目の大きさだけに使う。
  const HEAD_CC = { driver: 460, wood3: 200, wood5: 180, hybrid: 120 };
  // パターは肩の回転だけの振り子。t=.2 がアドレス、大きいほどテイクバック側。
  const PUTT_ADDRESS = .2, PUTT_RANGE = .2;
  const DOWN_MS = 760, FOLLOW_MS = 800;
  const models = new Map();
  let choke = 0; // 短く握る長さ（cm）。手からヘッドまでが短くなり、その分ボールに近く立つ。

  function modelFor(club) {
    const short = club === 'putter' ? 0 : choke, key = `${club}:${short}`;
    if (!models.has(key)) {
      const [length, ballX, bend, reach, loft] = SPECS[club] ?? SPECS.iron7;
      const model = createSwingModel({ club: length - short / look.height, ballX, bend, reach, wood: loft === undefined, loft, putter: club === 'putter', cc: HEAD_CC[club] });
      const { grip, club: shaft } = model.KEYS[0];
      model.puttKeys = [30, 0, -30].map((turn, i) => ({ t: i * PUTT_ADDRESS, name: 'パット', turn, grip, club: shaft }));
      models.set(key, model);
    }
    return models.get(key);
  }

  const backswingT = (top) => {
    // 振り幅と手元の高さの対応。.25 で腰、.5 で肩の高さ、1 でトップ。
    const sizes = [0, .25, .5, 1], marks = [0, .3, .4, .55], x = Math.max(0, Math.min(1, top));
    const i = x < .25 ? 0 : x < .5 ? 1 : 2;
    return marks[i] + (marks[i + 1] - marks[i]) * (x - sizes[i]) / (sizes[i + 1] - sizes[i]);
  };
  // 助走の距離（トップを 1）。インパクトまでの時間と飛距離の元になる。
  const runway = (club, size) => modelFor(club).runway(backswingT(size));
  const putt = (t) => ({ club: 'putter', keys: modelFor('putter').puttKeys, t });
  const address = (club) => (club === 'putter' ? putt(PUTT_ADDRESS) : { club, t: 0 });
  let shown = null, down = null, strike = null, anchor = null, strength = .5;

  function downswing(club, top, downMs = DOWN_MS) {
    const model = modelFor(club), keys = model.downswing(backswingT(top));
    return { club, keys, downMs, timing: model.timing(keys, downMs, FOLLOW_MS), elapsed: 0 };
  }

  function poseFor(now, swing, club, busy) {
    if (strike) {
      const since = now - strike.started;
      // 打球の結果が出るまで、フィニッシュの姿勢で見送る。
      if (!busy && since > 1700) { strike = null; anchor = null; return address(club); }
      if (strike.putt) {
        const m = Math.max(0, Math.min(1, since / 420));
        return putt(strike.from + (strike.to - strike.from) * m * (2 - m));
      }
      // 早く押した時は、残りのダウンスイングを 80ms で終えてから振り抜く。
      const rest = Math.max(0, strike.downMs - strike.from), catchUp = rest > 0 ? 80 : 0;
      const elapsed = since < catchUp ? strike.from + rest * since / catchUp : strike.from + rest + Math.max(0, since - catchUp);
      return { club: strike.club, keys: strike.keys, t: strike.timing(elapsed) };
    }
    if (swing.phase === 'top') {
      down = null;
      return { club, t: backswingT(swing.top ?? 0) };
    }
    if (swing.phase === 'impact') {
      // 切り返してから swing.downMs（振り幅で変わる）でボールに届く。
      if (!down || down.club !== club) down = downswing(club, swing.top ?? .8, swing.downMs);
      down.elapsed = swing.progress * down.downMs;
      return { club, keys: down.keys, t: down.timing(down.elapsed) };
    }
    down = null;
    if (swing.phase === 'putt-strength') {
      strength = swing.puttStrength ?? 0;
      return putt(PUTT_ADDRESS + PUTT_RANGE * strength);
    }
    if (swing.phase === 'putt-impact') {
      strength = swing.puttStrength ?? strength;
      return putt(Math.max(PUTT_ADDRESS - PUTT_RANGE * strength, PUTT_ADDRESS + PUTT_RANGE * strength * (1 - swing.progress)));
    }
    return address(club);
  }

  // 毎フレーム呼ぶ。姿勢が変わった時に true を返す。
  function update(now, swing, club, busy) {
    const next = poseFor(now, swing, club, busy);
    next.choke = next.club === 'putter' ? 0 : choke;
    const changed = !shown || next.choke !== shown.choke || next.club !== shown.club || Math.abs(next.t - shown.t) > 1e-4;
    shown = next;
    return changed;
  }

  // インパクトのボタンを押した時に呼ぶ。ball は打った場所（ワールド座標）。
  function hit(ball, club, isPutt) {
    anchor = { ...ball };
    if (isPutt) strike = { putt: true, started: performance.now(), from: shown?.t ?? PUTT_ADDRESS, to: PUTT_ADDRESS - PUTT_RANGE * strength };
    else {
      const path = down && down.club === club ? down : downswing(club, .8);
      strike = { club, started: performance.now(), from: path.elapsed, keys: path.keys, downMs: path.downMs, timing: path.timing };
    }
    down = null;
  }

  function reset() { strike = null; anchor = null; down = null; }

  // foot はボールの画面上の位置。scale は身長 170cm の画面上の高さ。
  function draw(ctx, foot, scale) {
    if (!shown) return;
    const model = modelFor(shown.club), p = model.pose(shown.t, .3, shown.keys), size = scale * avatarScale(look);
    const sink = size * .022 * HEAD_SCALE; // ボールがヘッドに隠れないよう、少し手前に立つ
    const project = (q) => ({ x: foot.x + (q[2] - model.BALL[2]) * size, y: foot.y - (q[1] - model.BALL[1]) * size + sink, depth: -q[0] });
    ctx.save();
    drawGolfer(ctx, p, project, { unitSize: size, look, headScale: HEAD_SCALE, choke: shown.choke });
    ctx.restore();
  }

  // 3D の画面用。place はボールからの位置 [目標方向, 上, ボール側]（身長比）を画面に写す。
  // unitSize は身長 1 あたりの画面上の長さ。
  function draw3d(ctx, unitSize, place) {
    if (!shown) return;
    const model = modelFor(shown.club), p = model.pose(shown.t, .3, shown.keys);
    const project = (q) => place([q[0] - model.BALL[0], q[1] - model.BALL[1], q[2] - model.BALL[2]]);
    ctx.save();
    drawGolfer(ctx, p, project, { unitSize, look, headScale: HEAD_SCALE, choke: shown.choke });
    ctx.restore();
  }

  return { update, runway, hit, reset, draw, draw3d, height: look.height / 100, set choke(cm) { choke = cm; }, get anchor() { return anchor; } };
}
