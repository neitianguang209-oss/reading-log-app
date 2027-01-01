/* =========================================================
   v17（2026-12-13）：棒グラフを押すと実数が見える／総ページ数を直せる
   ① 1年の推移：冊数の棒に数字と目標の点線。どの月でも押すと、下に
      冊数・ページ・時間・目標との差・読み終えた本が出る
   ② 直近6か月の棒も押すと同じ中身。読書のくせの棒は押すと時間が出る
   ③ 本の画面に「総ページ数」の行。文庫と単行本などで違うときに直す
   index.html → v2.js 〜 v16.js の後に読み込む。
========================================================= */

/* ---------- ひと月ぶんの数字 ---------- */
const hoursText = ms => !ms ? '0分' : ms >= 3600000 ? Math.round(ms / 360000) / 10 + '時間' : Math.round(ms / 60000) + '分';
const thisMonthKey = () => todayStr().slice(0, 7);
function monthStat(key){
  const now = new Date();
  const [y, m] = key.split('-').map(Number);
  const r = periodRange('month', (y - now.getFullYear()) * 12 + (m - 1 - now.getMonth()));
  const t = totalsFor(r);
  const ms = books.reduce((n, b) => n + (plusOf(b).sessions || []).filter(s => { const d = dateOfMs(s.start); return d >= r.from && d <= r.to; }).reduce((k, s) => k + readMs(s), 0), 0);
  return { key, year: y, month: m, done: t.done, count: t.count, pages: t.pages, noPages: t.noPages, money: t.money, ms };
}
const monthGoal = () => goals.month || goalAuto();
function goalText(s){
  const g = monthGoal(), word = goals.month ? '目標' : '目安';
  const diff = g - s.count;
  if(s.key === thisMonthKey()) return '今月の' + word + ' ' + g + '冊 → ' + (diff > 0 ? 'あと' + diff + '冊' : '達成');
  return (diff > 0 ? '今の' + word + '（月' + g + '冊）まで ' + diff + '冊' : '今の' + word + '（月' + g + '冊）に届いた月');
}
function monthDetailHTML(s, withTitle){
  const cell = (k, v) => '<div><div class="k">' + k + '</div><div class="v num">' + v + '</div></div>';
  const row = b => '<button type="button" class="m17-book" data-open="' + esc(b.id) + '">' + coverHTML(b) +
    '<span><b>' + esc(oneLine(b.title)) + '</b><small>' + mdText(b.endDate) + ' 読了' + (b.rating ? '・★' + b.rating.toFixed(1) : '') + (settings.showPages && plusOf(b).totalPages ? '・' + plusOf(b).totalPages + 'ページ' : '') + '</small></span></button>';
  return (withTitle ? '<div class="m17-title">' + s.year + '年' + s.month + '月</div>' : '') +
    '<div class="m17-nums">' + cell('読了', s.count + '<small>冊</small>') +
    (settings.showPages ? cell('ページ', num(s.pages)) : '') +
    (settings.showTime ? cell('読書時間', hoursText(s.ms)) : '') + cell('読書資産', num(s.money) + '<small>円</small>') + '</div>' +
    '<div class="m17-goal">' + goalText(s) + '</div>' +
    (settings.showPages && s.noPages ? '<div class="v2-sub">' + s.noPages + '冊はページ数が未登録なので、ページに入っていません。</div>' : '') +
    (s.done.length ? '<div class="m17-books">' + s.done.slice().sort((a, b) => (b.endDate || '').localeCompare(a.endDate || '')).map(row).join('') + '</div>' : '<div class="v2-sub">この月に読み終えた本はありません。</div>');
}

/* ---------- ① 1年の推移（v8 の描き方を置きかえる） ---------- */
yearChartHTML = function(){
  const now = new Date();
  // 年が明けてまだ記録が無いうちは、前の年から見せる
  const thisYear = String(now.getFullYear());
  if(!ui.chartYear) ui.chartYear = now.getFullYear() - (doneList().some(b => (b.endDate || '').startsWith(thisYear)) || allSessions().some(s => s.date.startsWith(thisYear)) ? 0 : 1);
  const y = ui.chartYear;
  const rows = [];
  for(let m = 0; m < 12; m++){
    const future = y > now.getFullYear() || (y === now.getFullYear() && m > now.getMonth());
    rows.push(future ? null : monthStat(y + '-' + String(m + 1).padStart(2, '0')));
  }
  const past = rows.filter(Boolean);
  // 選んでいる月（その年に無ければ、今月か、数字のあるいちばん新しい月）
  let sel = past.find(r => r.key === ui.chartMonth) || past.find(r => r.key === thisMonthKey()) ||
    past.slice().reverse().find(r => r.count || r.ms) || past[past.length - 1];
  const goal = monthGoal();
  // 終わった月の平均（記録のある最初の月から数える）
  const first = doneList().map(b => (b.endDate || '').slice(0, 7)).filter(Boolean).sort()[0] || '';
  const ended = past.filter(r => r.key < thisMonthKey() && r.key >= first);
  const avgN = ended.length ? ended.reduce((a, r) => a + r.count, 0) / ended.length : 0;
  const chart = (key, label, fmt, color) => {
    const isCount = key === 'count';
    const max = Math.max(isCount ? goal : 1, ...past.map(r => r[key]));
    const sum = past.reduce((a, r) => a + r[key], 0);
    return '<div class="yc"><div class="yc-head"><span>' + label + '</span><b class="num">' + fmt(sum) + '</b></div><div class="yc17' + (isCount ? ' big' : '') + '" style="--c:' + color + '">' +
      (isCount ? '<u style="bottom:' + Math.round(goal / max * 56) + 'px"></u>' : '') +
      rows.map((r, i) => r
        ? '<button type="button" data-ym="' + r.key + '" class="' + (sel && r.key === sel.key ? 'on' : '') + '" aria-label="' + (i + 1) + '月 ' + fmt(r[key]) + '">' +
          (isCount && r.count ? '<b>' + r.count + '</b>' : '') + '<i style="height:' + (r[key] ? Math.max(3, Math.round(r[key] / max * (isCount ? 56 : 44))) : 0) + 'px"></i></button>'
        : '<span></span>').join('') + '</div></div>';
  };
  return '<div class="v2-sec"><h2>1年の推移</h2></div><div class="v2-card ychart"><div class="v2-nav"><button type="button" data-ychart="-1" aria-label="前の年">‹</button><b>' + y + '年</b><button type="button" data-ychart="1" aria-label="次の年"' + (y >= now.getFullYear() ? ' disabled' : '') + '>›</button></div>' +
    chart('count', '読了', n => n + '冊', '#E5A052') +
    '<div class="yc-months">' + [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(m => '<span>' + m + '</span>').join('') + '</div>' +
    '<div class="v2-sub yc17-note">点線は' + (goals.month ? '月の目標' : '目安（直近3か月の平均）') + ' ' + goal + '冊' + (avgN ? '・月の平均 ' + avgN.toFixed(1) + '冊' : '') + '</div>' +
    (settings.showPages ? chart('pages', 'ページ', n => num(n), '#6296BF') : '') +
    (settings.showTime ? chart('ms', '読書時間', hoursText, '#66BA84') : '') +
    chart('money', '読書資産', yen, '#AC8BCF') +
    (sel ? '<div class="m17-panel" id="m17Panel">' + monthDetailHTML(sel, true) + '</div>' : '') + '</div>';
};

/* ---------- ② 押したとき ---------- */
$('recBody').addEventListener('click', e => {
  const col = e.target.closest('[data-ym]');
  if(col){
    // 画面は描き直さず、下の中身と選んでいる棒だけ入れかえる（見ている位置が動かない）
    ui.chartMonth = col.dataset.ym;
    const card = col.closest('.ychart');
    card.querySelectorAll('[data-ym]').forEach(x => x.classList.toggle('on', x.dataset.ym === ui.chartMonth));
    card.querySelector('#m17Panel').innerHTML = monthDetailHTML(monthStat(ui.chartMonth), true);
    return;
  }
  const six = e.target.closest('.bars .col');
  if(six){
    const i = Array.from(six.parentNode.children).indexOf(six);
    const s = monthStat(periodRange('month', i - 5).from.slice(0, 7));
    const el = openSheet(s.year + '年' + s.month + '月', monthDetailHTML(s, false));
    el.onclick = ev => { const b = ev.target.closest('[data-open]'); if(b){ const id = b.dataset.open; closeSheet(); openDetail(id); } };
    return;
  }
  const hb = e.target.closest('.hb');
  if(hb){
    const h = habitOf(periodRange(ui.period, ui.periodOffset));
    const week = !!hb.closest('.hbars.week');
    const i = Array.from(hb.parentNode.children).indexOf(hb);
    const v = (week ? h.week : h.slot)[i];
    showToast((week ? '月火水木金土日'[i] + '曜日' : SLOTS[i][0]) + '：' + (v ? durationText(v) : '記録なし'));
  }
});

/* ---------- ③ 総ページ数を直す ---------- */
function openTotalSheet(id){
  const b = bookById(id);
  if(!b) return;
  const p = plusOf(b);
  const el = openSheet('総ページ数',
    '<div class="v2-sub" style="margin-bottom:6px">文庫と単行本などでページ数が違うときは、手元の本の数に直してください。進み具合・まとめのページ数・読む速さの目安もこの数になります。</div>' +
    '<label class="v2-label" for="total17">手元の本は全部で何ページ</label><input class="v2-input" id="total17" type="number" inputmode="numeric" min="1" value="' + esc(p.totalPages || '') + '" placeholder="例：304">' +
    '<button type="button" class="v2-btn fill" id="total17Save" style="width:100%;margin-top:14px;padding:13px">保存</button>');
  el.querySelector('#total17Save').addEventListener('click', () => {
    const n = parseInt(el.querySelector('#total17').value, 10);
    if(!(n > 0)){ showToast('ページ数を数字で入れてください'); return; }
    updateBook(id, plus => { plus.totalPages = n; plus.pagesChecked = true; });   // 自動取得で上書きしない
    closeSheet(); refreshActive();
    showToast('総ページ数を ' + n + 'ページにしました');
  });
}
const v2DetailTopV16 = v2DetailTop;
v2DetailTop = function(b){
  const p = plusOf(b);
  const row = '<div class="d-line"><span>総ページ数</span><button type="button" class="val' + (p.totalPages ? '' : ' unset') + '" data-total17="' + esc(b.id) + '">' +
    (p.totalPages ? p.totalPages + 'ページ' : '入れる') + '</button></div>';
  const html = v2DetailTopV16(b);
  if(!settings.showPages) return html;
  // 「ページ」の行のところに置く。読み終えた本は「ページ」が総ページ数と同じになるので入れかえる
  return html.replace(/<div class="d-line"><span>ページ<\/span>[\s\S]*?<\/div>/, line => b.status === 'done' ? row : line + row);
};
$('screenDetail').addEventListener('click', e => {
  const t = e.target.closest('[data-total17]');
  if(t) openTotalSheet(t.dataset.total17);
});
