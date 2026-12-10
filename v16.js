/* =========================================================
   v16（2026-12-10）：ふりかえりに「今月の目標」と「評価と気分の推移」
   ① 今月の目標：読了の冊数（外の輪）と読んだ日数（内の輪）。あと何冊・何日、このペースなら月末に何冊
      目標は押して変えられる。決めていなければ直近3か月の平均を目安にする
   ② 評価と気分の推移：直近12か月の ★の平均 と 「心で読んだ／頭で読んだ」の線
      （付箋の感情タグ：感動・共感＝心、学び・気づき・疑問・違和感＝頭。いつもの自分より上か下か）
      月を押すと、その月に読み終えた本
   index.html → v2.js 〜 v15.js の後に読み込む。
========================================================= */

/* ---------- 目標の日数（古い loadGoals は知らない項目を落とすので、別に持つ） ---------- */
try{ const raw = JSON.parse(localStorage.getItem('reading-log-goals') || '{}'); if(raw.monthDays) goals.monthDays = raw.monthDays; }catch(e){}

const monthKey = d => d.slice(0, 7);
function readDaysIn(prefix){
  return Array.from(dayActivity().keys()).filter(d => d.startsWith(prefix)).length;
}
function goalAuto(){
  // 終わった直近3か月の平均（少なくとも1冊）
  let n = 0, c = 0;
  for(let i = -3; i <= -1; i++){ const r = periodRange('month', i); n += doneList().filter(b => b.endDate && b.endDate >= r.from && b.endDate <= r.to).length; c++; }
  return Math.max(1, Math.round(n / c));
}
function ringSVG(parts){
  // parts: [{ r, value(0..1), color }]
  const ring = p => {
    const len = 2 * Math.PI * p.r, v = Math.max(0, Math.min(1, p.value));
    return '<circle cx="60" cy="60" r="' + p.r + '" fill="none" stroke="' + p.color + '" stroke-opacity=".18" stroke-width="12"/>' +
      '<circle cx="60" cy="60" r="' + p.r + '" fill="none" stroke="' + p.color + '" stroke-width="12" stroke-linecap="round" stroke-dasharray="' + (len * v).toFixed(1) + ' ' + len.toFixed(1) + '" transform="rotate(-90 60 60)"/>';
  };
  return '<svg viewBox="0 0 120 120" class="goal-ring" aria-hidden="true">' + parts.map(ring).join('') + '</svg>';
}
function goalHTML(){
  const today = todayStr(), prefix = monthKey(today);
  const r = periodRange('month', 0);
  const done = doneList().filter(b => b.endDate && b.endDate >= r.from && b.endDate <= r.to).length;
  const days = readDaysIn(prefix);
  const auto = !goals.month;
  const gBooks = goals.month || goalAuto();
  const gDays = goals.monthDays || 15;
  const dayNo = Number(today.slice(8, 10)), last = Number(r.to.slice(8, 10));
  const forecast = dayNo >= 5 ? Math.round(done / dayNo * last) : null;
  const leftB = Math.max(0, gBooks - done), leftD = Math.max(0, gDays - days);
  const center = leftB === 0 && leftD === 0 ? '<b>達成</b><small>おめでとう</small>' : leftB ? '<small>あと</small><b>' + leftB + '<em>冊</em></b>' : '<small>あと</small><b>' + leftD + '<em>日</em></b>';
  const line = (color, k, v, g, unit, left) => '<div class="goal-line"><i style="background:' + color + '"></i><span>' + k + '</span><b class="num">' + v + '<small>/' + g + unit + '</small></b><em>' + (left ? 'あと' + left + unit : '達成！') + '</em></div>';
  return '<div class="v2-sec"><h2>今月の目標</h2><button type="button" class="v2-link" data-goal-edit>目標を変える</button></div>' +
    '<div class="v2-card goal-card" data-goal-edit><div class="goal-ring-box">' + ringSVG([{ r: 50, value: done / gBooks, color: '#E5A052' }, { r: 35, value: days / gDays, color: '#66BA84' }]) +
    '<div class="goal-center">' + center + '</div></div><div class="goal-side">' +
    line('#E5A052', '読了', done, gBooks, '冊', leftB) + line('#66BA84', '読んだ日', days, gDays, '日', leftD) +
    '<div class="v2-sub goal-note">月末まであと' + (last - dayNo) + '日' + (forecast != null ? '・このペースなら' + forecast + '冊' : '') + (auto ? '<br>目標は直近3か月の平均です' : '') + '</div></div></div>';
}
function openGoalSheet(){
  const el = openSheet('今月の目標', '<div class="v2-sub" style="margin-bottom:6px">毎月この目標で数えます（変えるまで続きます）。</div>' +
    '<label class="v2-label" for="gBooks">読み終える冊数</label><input class="v2-input" id="gBooks" type="number" inputmode="numeric" min="1" value="' + (goals.month || goalAuto()) + '">' +
    '<label class="v2-label" for="gDays">本を開く日数</label><input class="v2-input" id="gDays" type="number" inputmode="numeric" min="1" max="31" value="' + (goals.monthDays || 15) + '">' +
    '<div class="v2-sub" style="margin-top:6px">読書・感想や付箋を書いた日を「本を開いた日」として数えます。</div>' +
    '<button type="button" class="v2-btn fill" id="gSave" style="width:100%;margin-top:16px;padding:14px">保存</button>');
  el.querySelector('#gSave').addEventListener('click', () => {
    const b = Math.max(1, parseInt(el.querySelector('#gBooks').value, 10) || 0);
    const d = Math.min(31, Math.max(1, parseInt(el.querySelector('#gDays').value, 10) || 0));
    goals.month = b; goals.monthDays = d;
    saveGoals();
    closeSheet(); renderRecord();
    showToast('目標を ' + b + '冊・' + d + '日 にしました');
  });
}

/* ---------- 評価と気分の推移 ---------- */
const HEART = ['感動', '共感'];
function trendData(){
  const months = [];
  for(let i = -11; i <= 0; i++){
    const r = periodRange('month', i);
    const done = doneList().filter(b => b.endDate && b.endDate >= r.from && b.endDate <= r.to);
    const rated = done.filter(b => b.rating > 0);
    const emo = emotionEntries().filter(x => x.date >= r.from && x.date <= r.to);
    const heart = emo.filter(x => HEART.includes(x.e)).length;
    months.push({ key: r.from.slice(0, 7), label: Number(r.from.slice(5, 7)) + '月', done, star: rated.length ? rated.reduce((s, b) => s + b.rating, 0) / rated.length : null, emo: emo.length, heart: emo.length ? heart / emo.length : null });
  }
  const all = emotionEntries();
  const base = all.length ? all.filter(x => HEART.includes(x.e)).length / all.length : 0;
  return { months, base };
}
function trendHTML(){
  const { months, base } = trendData();
  if(months.filter(m => m.star != null || m.heart != null).length < 2) return '';
  const W = 320, L = 8, R = 8, step = (W - L - R) / 11;
  const X = i => L + step * i;
  const path = pts => {
    let d = '', pen = false;
    pts.forEach(p => { if(p.y == null){ pen = false; return; } d += (pen ? 'L' : 'M') + p.x.toFixed(1) + ' ' + p.y.toFixed(1); pen = true; });
    return d;
  };
  // ★：上の段（高さ 20〜90）
  const sy = v => 90 - (v - 1) / 4 * 64;
  const sPts = months.map((m, i) => ({ x: X(i), y: m.star == null ? null : sy(m.star), v: m.star }));
  // 心／頭：下の段（真ん中 150。いつもの自分より上＝心、下＝頭）
  const span = Math.max(0.15, ...months.filter(m => m.heart != null).map(m => Math.abs(m.heart - base)));
  const hy = v => 145 - (v - base) / span * 32;
  const hPts = months.map((m, i) => ({ x: X(i), y: m.heart == null || m.emo < 2 ? null : hy(m.heart) }));
  const dots = (pts, color, label) => pts.map(p => p.y == null ? '' : '<circle cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="3.6" fill="#fff" stroke="' + color + '" stroke-width="2"/>' + (label && p.v != null ? '<text x="' + p.x.toFixed(1) + '" y="' + (p.y - 7).toFixed(1) + '" class="tl-v">' + p.v.toFixed(1) + '</text>' : '')).join('');
  const area = (() => {   // 下の段は真ん中の線との間を塗る（上は桃、下は青）
    let up = '', down = '';
    hPts.forEach((p, i) => {
      const n = hPts[i + 1];
      if(p.y == null || !n || n.y == null) return;
      const poly = 'M' + p.x + ' 145L' + p.x + ' ' + p.y + 'L' + n.x + ' ' + n.y + 'L' + n.x + ' 145Z';
      if((p.y + n.y) / 2 <= 145) up += poly; else down += poly;
    });
    return '<path d="' + up + '" fill="#DB6A91" fill-opacity=".16"/><path d="' + down + '" fill="#6296BF" fill-opacity=".16"/>';
  })();
  const cols = months.map((m, i) => '<rect x="' + (X(i) - step / 2).toFixed(1) + '" y="0" width="' + step.toFixed(1) + '" height="210" fill="transparent" data-trend-month="' + m.key + '"' + (m.done.length ? ' class="has"' : '') + '><title>' + m.label + '</title></rect>').join('');
  const labels = months.map((m, i) => '<text x="' + X(i).toFixed(1) + '" y="207" class="tl-m' + (i === 11 ? ' cur' : '') + '">' + (i % 2 === 1 || i === 11 ? m.label : '') + '</text>').join('');
  const svg = '<svg viewBox="0 0 ' + W + ' 212" class="trend-svg" role="img" aria-label="直近12か月の評価と気分">' +
    '<text x="0" y="12" class="tl-h">★の平均</text>' +
    [5, 3, 1].map(v => '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + sy(v) + '" y2="' + sy(v) + '" class="tl-grid"/>').join('') +
    '<path d="' + path(sPts) + '" fill="none" stroke="#E5A052" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>' + dots(sPts, '#E5A052', true) +
    '<text x="0" y="112" class="tl-h heart">↑ 心で読んだ</text><text x="0" y="191" class="tl-h head">↓ 頭で読んだ</text>' +
    '<line x1="' + L + '" x2="' + (W - R) + '" y1="145" y2="145" class="tl-mid"/>' + area +
    '<path d="' + path(hPts) + '" fill="none" stroke="#AC8BCF" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>' + dots(hPts, '#AC8BCF', false) +
    labels + cols + '</svg>';
  // ひとこと：いちばん評価が高かった月と、いちばん心で読んだ月
  const best = months.filter(m => m.star != null).sort((a, b) => b.star - a.star)[0];
  const heart = months.filter(m => m.heart != null && m.emo >= 3).sort((a, b) => b.heart - a.heart)[0];
  const note = [best ? best.label + 'がいちばん★が高い月（' + best.star.toFixed(1) + '）' : '', heart && heart.heart > base ? heart.label + 'は心がよく動いた月' : ''].filter(Boolean).join('。');
  return '<div class="v2-sec"><h2>評価と気分の推移</h2><span class="v2-sub">直近12か月</span></div><div class="v2-card trend-card">' +
    (note ? '<div class="trend-note">' + esc(note) + '。</div>' : '') + svg +
    '<div class="v2-sub" style="margin-top:4px">下の線は付箋の感情タグから。感動・共感が多いと上、学び・気づき・疑問・違和感が多いと下（いつもの自分が真ん中）。月を押すと、その月に読み終えた本が出ます。</div></div>';
}
function openTrendMonth(key){
  const m = trendData().months.find(x => x.key === key);
  if(!m) return;
  const emo = tally(emotionEntries().filter(x => x.date.startsWith(key)));
  const row = b => '<button type="button" class="quick-action" data-tm-open="' + esc(b.id) + '">' + coverHTML(b) + '<span>' + esc(oneLine(b.title)) + '<small>' + (b.rating ? '★' + b.rating.toFixed(1) : '評価なし') + '・' + mdText(b.endDate) + ' 読了</small></span></button>';
  const el = openSheet(Number(key.slice(5, 7)) + '月に読み終えた本',
    (m.star != null ? '<div class="v2-sub" style="margin-bottom:8px">★の平均 ' + m.star.toFixed(1) + (emo.length ? '・感情タグは「' + esc(emo[0][0]) + '」がいちばん多い' : '') + '</div>' : '') +
    (m.done.length ? m.done.slice().sort((a, b) => (b.rating || 0) - (a.rating || 0)).map(row).join('') : '<div class="v2-empty">この月に読み終えた本はありません</div>'));
  el.querySelectorAll('[data-tm-open]').forEach(x => x.addEventListener('click', () => { const id = x.dataset.tmOpen; closeSheet(); openDetail(id); }));
}

/* ---------- まとめに差し込む ---------- */
const summaryHTMLV15 = summaryHTML;
summaryHTML = function(){
  let html = summaryHTMLV15();
  const goal = goalHTML();
  html = /<div class="v15-head">[\s\S]*?<\/div>/.test(html) ? html.replace(/(<div class="v15-head">[\s\S]*?<\/div>)/, '$1' + goal) : html.replace('<div class="sum">', '<div class="sum">' + goal);
  const trend = trendHTML();
  const at = html.indexOf('<div class="v2-sec"><h2>読書の足あと</h2>');
  if(trend) html = at >= 0 ? html.slice(0, at) + trend + html.slice(at) : html + trend;
  return html;
};
$('recBody').addEventListener('click', e => {
  if(e.target.closest('[data-goal-edit]')){ openGoalSheet(); return; }
  const m = e.target.closest('[data-trend-month]');
  if(m) openTrendMonth(m.dataset.trendMonth);
});
