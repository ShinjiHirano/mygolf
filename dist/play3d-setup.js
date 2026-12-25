// 仮想空間プレイで使うコースを決める。review.js より先に読み込む。
// 1. URL の ?review=（レイアウトエディタから開いた時） 2. 最後に開いた仮想空間レビュー 3. 同梱の見本コース
(() => {
  const PREFIX = 'fairway-atelier-review:';
  const read = (key) => { try { return JSON.parse(localStorage.getItem(key) ?? 'null'); } catch { return null; } };
  const id = new URLSearchParams(location.search).get('review');
  let review = id ? read(PREFIX + id) : null;
  if (!review?.sourceBrief?.holes?.length) {
    review = Object.keys(localStorage).filter((key) => key.startsWith(PREFIX)).map(read)
      .filter((item) => item?.sourceBrief?.holes?.length)
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))[0];
  }
  const node = (id_, kind, x, y, z, width) => ({ id: id_, kind, x, y, z, width });
  // 坂の見本。指定の形は review.js の slopeDelta を参照。
  const slopes = (prompt, list) => ({ prompt, slopes: list });
  const green = (radiusX, radiusY) => ({ radiusX, radiusY, offsetX: 0, offsetY: 0, angle: 0 });
  // 見本コースのラフ・OB・樹木の列。w はフェアウェイ幅（m）。
  const features = (w) => ({
    rough: [{ side: 'both', width: w / 2, source: 'layout' }],
    ob: [{ side: 'both', distance: w, source: 'layout' }],
    treeRows: [{ side: 'both', distance: w + 4.5, spacing: 11, height: 6.4, radius: 4, source: 'layout' }],
  });
  review ??= {
    title: '見本コース', activeHole: 0,
    sourceBrief: { holes: [
      { number: 1, par: 4, lengthYd: 362, layout: { features: features(34), virtualSpaceGeneration: slopes('左右のラフは外側へ上る坂にする', [{ area: 'rough', side: 'both', percent: 10 }]), green: green(16, 13), nodes: [node('tee-h01', 'tee', 0, 0, 0, 34), node('p1', 'point', 0, 190, 1, 34), node('green-h01', 'green', 45, 325, 3, 30)] } },
      { number: 2, par: 3, lengthYd: 153, layout: { features: features(26), green: green(14, 11), objects: { waters: [{ position: { x: -4, y: 82 }, rx: 20, ry: 15 }] }, nodes: [node('tee-h02', 'tee', 0, 0, 2, 26), node('green-h02', 'green', 0, 140, 0, 28)] } },
      { number: 3, par: 5, lengthYd: 505, layout: { features: features(36), virtualSpaceGeneration: slopes('200yd から 330yd は右が高いフェアウェイにする', [{ area: 'fairway', side: 'right', percent: 6, fromYd: 200, toYd: 330 }]), green: green(15, 12), objects: { bunkers: [{ position: { x: -30, y: 215 }, rx: 9, ry: 6 }] }, nodes: [node('tee-h03', 'tee', 0, 0, 0, 36), node('p1', 'point', -18, 210, 4, 34), node('p2', 'point', 20, 360, 1, 30), node('green-h03', 'green', 12, 460, 2, 30)] } },
    ] },
  };
  review.prompts ??= [];
  window.playMode = { review };
})();
