// 仮想空間レビューに登録するコースデータ（JSON）の検査。画面とローカルサーバー（server/validate.js）で共有する。
(() => {
  const SLOPE_LIMIT = { rough: 90, fairway: 20 };

  function parseSlopes(list, ids) {
    if (!Array.isArray(list) || list.length > 30) throw new Error('slopes は 30 件までの配列で指定してください。');
    return list.map((item, index) => {
      const fail = (reason) => { throw new Error(`${index + 1} 件目: ${reason}`); };
      const { area, side, percent, fromYd, toYd, from, to, aroundGreen, greenGap, gap, reach } = item ?? {};
      if (reach !== undefined && !(area === 'rough' && Number.isFinite(reach) && reach >= 1 && reach <= 60)) fail('reach は rough で 1〜60 です。');
      if (gap !== undefined && !(area === 'rough' && Number.isFinite(gap) && gap >= 0 && gap <= 60)) fail('gap は rough で 0〜60 です。');
      if (!['rough', 'fairway'].includes(area)) fail('area は rough か fairway です。');
      if (!(area === 'rough' ? ['left', 'right', 'both'] : ['left', 'right']).includes(side)) fail('side を確認してください。');
      if (!Number.isFinite(percent) || !percent || Math.abs(percent) > SLOPE_LIMIT[area] || (area === 'fairway' && percent < 0)) fail('percent を確認してください。');
      if ([fromYd, toYd].some((v) => v !== undefined && !Number.isFinite(v)) || (toYd ?? Infinity) <= (fromYd ?? 0)) fail('fromYd と toYd を確認してください。');
      for (const end of [from, to]) {
        if (end !== undefined && (!ids.includes(end?.pointId) || !Number.isFinite(end.distance ?? 0))) fail(`from / to の pointId は、このホールのポイント（${ids.join(', ')}）から指定してください。`);
      }
      return { area, side, percent, ...(gap === undefined ? {} : { gap }), ...(reach === undefined ? {} : { reach }), ...(fromYd === undefined ? {} : { fromYd }), ...(toYd === undefined ? {} : { toYd }), ...(from === undefined ? {} : { from }), ...(to === undefined ? {} : { to }), ...(aroundGreen === true && area === 'rough' ? { aroundGreen, ...(Number.isFinite(greenGap) && greenGap >= 0 && greenGap <= 30 ? { greenGap } : {}) } : {}) };
    });
  }
  // 貼り付けた内容をすべて確かめてから、書かれた項目だけを置き換える。
  function parse(text, { route, markers = [] }) {
    let data;
    try { data = JSON.parse(text.replace(/^\s*```(?:json)?|```\s*$/g, '')); } catch { throw new Error('JSON として読めません。'); }
    if (Array.isArray(data)) data = { slopes: data };
    const keys = ['prompt', 'widths', 'green', 'features', 'bunkers', 'waters', 'trees', 'slopes'];
    if (!data || typeof data !== 'object' || !Object.keys(data).length || Object.keys(data).some((key) => !keys.includes(key))) throw new Error(`指定できる項目は ${keys.join(', ')} です。`);
    const ids = [...route, ...markers].map((point) => point.id);
    const check = (ok, message) => { if (!ok) throw new Error(message); };
    const within = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;
    const end = (value) => value === undefined || (ids.includes(value?.pointId) && within(value.distance ?? 0, -800, 800));
    if (data.prompt !== undefined) check(typeof data.prompt === 'string' && data.prompt.length <= 12000, 'prompt は 12000 文字までの文章です。');
    if (data.widths !== undefined) {
      for (const [id, width] of Object.entries(data.widths)) check(route.some((node) => node.id === id) && within(width, 12, 80), `widths の ${id} を確認してください（経路ポイントに 12〜80m）。`);
    }
    if (data.green !== undefined) {
      const twin = data.green?.twin;
      if (twin) check(within(twin.radius, 4, 30) && within(twin.spread, 4, twin.radius * 2 - 2) && within(twin.rise, -twin.spread * .07, twin.spread * .07), 'green.twin は radius 4〜30、spread 4〜直径-2、rise は spread の 7% までです。');
      else if (data.green?.oval) check(within(data.green.oval.width, 4, 50) && within(data.green.oval.length, 6, 60), 'green.oval は width 4〜50、length 6〜60 です。');
      else check(within(data.green?.radiusYd, 4, 60), 'green.radiusYd は 4〜60 です。');
      check(data.green?.angle === undefined || within(data.green.angle, -90, 90), 'green.angle は -90〜90 です。');
      check(data.green?.raise === undefined || within(data.green.raise, 0, 4), 'green.raise は 0〜4 です。');
      check(data.green?.skirt === undefined || within(data.green.skirt, 2, 20), 'green.skirt は 2〜20 です。');
      const tier = data.green?.tier;
      if (tier) check(!twin && within(tier.rise, -.8, .8) && within(tier.length, 2, 10) && within(tier.offset ?? 0, -20, 20), 'green.tier は rise -0.8〜0.8、length 2〜10、offset -20〜20 で、twin には使えません。');
    }
    if (data.features !== undefined) {
      const fields = { rough: { width: [1, 60] }, ob: { distance: [5, 150] }, treeRows: { distance: [5, 150], spacing: [3, 60], height: [2, 30], radius: [.5, 15] }, approach: { length: [1, 80], width: [2, 40] } };
      for (const [type, value] of Object.entries(data.features ?? {})) {
        if (type === 'noFairway') {
          check(Array.isArray(value) && value.length <= 10 && value.every(item => item && end(item.from) && end(item.to) && [item.fromYd, item.toYd].every((v) => v === undefined || within(v, 0, 800))), `features.noFairway の区間を確認してください（pointId は ${ids.join(', ')}）。`);
          continue;
        }
        if (type === 'greenSurround') {
          check(value && within(value.fromClock, 0, 12) && within(value.toClock, 0, 12) && within(value.gap, 0, 20) && within(value.pathWidth, .5, 6) && within(value.percent, 0, 60), 'features.greenSurround の値を確認してください。');
          check(!value.trees || within(value.trees.spacing, 3, 30) && within(value.trees.height, 2, 30) && within(value.trees.radius, .5, 15), 'features.greenSurround.trees の値を確認してください。');
          continue;
        }
        check(fields[type] && (type === 'approach' || (Array.isArray(value) && value.length <= 40)), `features.${type} を確認してください。`);
        for (const item of type === 'approach' ? [value] : value) {
          const cliff = type === 'ob' && item?.side === 'all';
          if (cliff) check((item.from || item.fromYd !== undefined) && (item.to || item.toYd !== undefined), 'side "all" の OB は、区間の始まりと終わりを指定してください。');
          check(item && Object.entries(cliff ? {} : fields[type]).every(([key, [min, max]]) => within(item[key], min, max)), `features.${type} の値を確認してください。`);
          check(type === 'approach' || ['left', 'right', 'both'].includes(item.side) || (type === 'ob' && ['back', 'all'].includes(item.side)) || (['rough', 'treeRows'].includes(type) && item.side === 'back'), `features.${type} の side を確認してください。`);
          check(item.width === undefined || type !== 'treeRows' || within(item.width, 5, 150), 'features.treeRows の width は 5〜150 です。');
          check(item.deep === undefined || (type === 'rough' && typeof item.deep === 'boolean' && item.side !== 'back'), 'deep は左右の features.rough に true か false で指定します。');
          check(end(item.edge), `features.${type} の edge を確認してください。`);
          check(end(item.from) && end(item.to) && [item.fromYd, item.toYd].every((v) => v === undefined || within(v, 0, 800)), `features.${type} の区間を確認してください（pointId は ${ids.join(', ')}）。`);
        }
      }
    }
    for (const key of ['bunkers', 'waters']) {
      if (data[key] === undefined) continue;
      check(Array.isArray(data[key]) && data[key].length <= 40, `${key} は 40 件までの配列です。`);
      data[key].forEach((item, index) => {
        // 水路は、始点 from と終点 to（バンカーの anchor と同じ形）と幅 width でも指定できる。
        if (key === 'waters' && (item?.from || item?.to)) {
          check([item.from, item.to].every(end => end && ids.includes(end.pointId) && within(end.distance ?? 0, -800, 800) && within(end.lateral ?? 0, -150, 150)) && within(item.width, 1, 20), `waters の ${index + 1} 件目の from / to / width を確認してください（pointId は ${ids.join(', ')}）。`);
          return;
        }
        const anchor = item?.anchor;
        const placed = anchor ? (anchor.pointId === undefined ? within(anchor.progress, 0, 1) : ids.includes(anchor.pointId) && within(anchor.distance ?? 0, -800, 800)) && within(anchor.lateral ?? 0, -150, 150)
          : within(item?.position?.x, -750, 750) && within(item.position.y, -750, 750);
        check(placed && [undefined, 'rect', 'ellipse'].includes(item.shape) && within(item.rx, .5, 100) && within(item.ry, .5, 100) && within(item.angle ?? 0, -360, 360), `${key} の ${index + 1} 件目を確認してください（pointId は ${ids.join(', ')}）。`);
      });
    }
    if (data.trees !== undefined) {
      check(Array.isArray(data.trees) && data.trees.length <= 200, 'trees は 200 本までの配列です。');
      data.trees.forEach((item, index) => {
        const anchor = item?.anchor;
        check(anchor && ids.includes(anchor.pointId) && within(anchor.distance ?? 0, -800, 800) && within(anchor.lateral ?? 0, -150, 150) && within(item.height, 2, 40) && within(item.radius, .5, 15) && (item.crownFrom === undefined || within(item.crownFrom, 0, item.height - 1)), `trees の ${index + 1} 本目を確認してください（pointId は ${ids.join(', ')}）。`);
      });
    }
    if (data.slopes !== undefined) data.slopes = parseSlopes(data.slopes, ids);
    return data;
  }

  globalThis.courseData = { SLOPE_LIMIT, parse };
})();
