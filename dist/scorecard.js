// スコアカードの表示。プレイ中、ラウンドの直後、プレイのトップの記録から開く。
export const dateLabel = iso => new Date(iso).toLocaleDateString('ja-JP', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'short' });
export const versusPar = diff => (diff === 0 ? '±0' : diff > 0 ? `+${diff}` : `${diff}`);

const sum = (holes, key) => holes.reduce((total, hole) => total + hole[key], 0);
const element = (tag, text, className) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
};
const mark = diff => (diff <= -2 ? 'eagle' : diff === -1 ? 'birdie' : diff === 1 ? 'bogey' : diff >= 2 ? 'double' : '');

// 打数のあるホール。プレイ中は、終えていないホールに strokes がない。
const finished = holes => holes.filter(hole => hole.strokes !== undefined);

// 9 ホールずつの表。names は前半・後半の見出し。current はプレー中のホールの番号。
function table(holes, name, current) {
  const node = element('table'), rows = [
    ['ホール', holes.map(hole => hole.number), name],
    ['Par', holes.map(hole => hole.par), sum(holes, 'par')],
    ['スコア', holes.map(hole => hole.strokes ?? ''), finished(holes).length ? sum(finished(holes), 'strokes') : '—'],
  ];
  for (const [label, values, total] of rows) {
    const row = element('tr');
    row.append(element('th', label), ...values.map((value, i) => {
      const cell = element('td'), diff = holes[i].strokes - holes[i].par;
      cell.append(element('span', value, label === 'スコア' ? mark(diff) : ''));
      if (holes[i].number === current) cell.className = 'now';
      return cell;
    }), element('td', total, 'sum'));
    node.append(row);
  }
  return node;
}

// actions は { label, run } の並び。「閉じる」は常に付く。
export function showScorecard(round, { actions = [], note = '', current } = {}) {
  const dialog = element('dialog', undefined, 'scorecard'), buttons = element('div', undefined, 'scorecard-actions');
  const played = finished(round.holes), par = sum(played, 'par'), strokes = sum(played, 'strokes');
  dialog.append(element('h2', round.courseTitle), element('p', `${round.playedAt ? dateLabel(round.playedAt) : 'プレー中'}・${round.player}${round.redone ? '・打ち直しあり' : ''}`));
  const halves = round.holes.length > 9 ? [round.holes.slice(0, 9), round.holes.slice(9)] : [round.holes];
  dialog.append(...halves.map((holes, i) => table(holes, halves.length > 1 ? (i ? 'IN' : 'OUT') : '計', current)));
  // 途中のホールがある時は、終えたホールだけを合計する。
  const through = played.length < round.holes.length ? `${played.length}H・` : '';
  dialog.append(element('p', played.length ? `合計 ${strokes}（${through}Par ${par}・${versusPar(strokes - par)}）` : 'まだ終えたホールはありません。', 'scorecard-total'));
  if (note) dialog.append(element('p', note, 'scorecard-note'));
  for (const { label, run } of [...actions, { label: '閉じる', run: () => {} }]) {
    const button = element('button', label);
    button.type = 'button';
    button.addEventListener('click', () => { dialog.close(); run(); });
    buttons.append(button);
  }
  dialog.append(buttons);
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}
