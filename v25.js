/* =========================================================
   v25（2027-01-01）：見た目と言葉をすっきりさせる10の決まり
   ① 左の色の線・カードの上の色帯をやめ、一覧は細い横線　② 見れば分かる説明を消す
   ③ 小窓の上に小窓を重ねない　④ 見出しは中身の名前・ボタンは起きること
   ⑤ 飾りと重なった数字を消す　⑥ 印は対応が必要な所だけ　⑦ 枠の大きさを先に決める
   ⑧ 行全体を押せる・キーボードでも開ける　⑨ 並び順　⑩ 読み込み中は表示後と同じ形の枠
   本のデータの形は変えない。表紙の縦横の比だけ、この端末に覚える（reading-log-cover-ar）
   index.html → v2.js 〜 v24.js の後に読み込む。
========================================================= */
const GO = '<i class="v25-go" aria-hidden="true">›</i>';

/* ---------- ⑦ 表紙の縦横の比を覚えて、最初からその形の枠を出す ---------- */
const COVER_AR_KEY = 'reading-log-cover-ar', SLOT_AR = 3 / 4.3;
const coverAr = readJSON(COVER_AR_KEY, {}) || {};
let coverArTimer = 0;
function keepCoverAr(id, ar){
  if(!id || !(ar > .2 && ar < 3)) return;
  const v = Math.round(ar * 1000) / 1000;
  if(coverAr[id] === v) return;
  coverAr[id] = v;
  clearTimeout(coverArTimer);
  coverArTimer = setTimeout(() => {
    Object.keys(coverAr).forEach(k => { if(!bookById(k)) delete coverAr[k]; });
    writeJSON(COVER_AR_KEY, coverAr);
  }, 800);
}
const nearAr = (a, b) => Math.abs(a - b) / b < .04;
// 棚の枠：細長い本は幅を、横に広い本は高さを詰めて棚板に立てる
function shelfFrame(ar){
  return !ar || nearAr(ar, SLOT_AR) ? '' : 'width:' + (ar < SLOT_AR ? ar / SLOT_AR * 100 : 100) + '%;aspect-ratio:' + ar + ';';
}
const setFrame = (el, ar) => { const f = shelfFrame(ar); el.style.width = f ? (ar < SLOT_AR ? ar / SLOT_AR * 100 : 100) + '%' : ''; el.style.aspectRatio = f ? String(ar) : ''; };
function frameCard(card, b, first){
  const cover = card.querySelector('.cover-slot .book-cover'), img = cover && cover.querySelector('img');
  if(!img || !b.cover) return;
  img.dataset.cov = b.id;
  const ar = coverAr[b.id];
  if(!ar) return;
  img.dataset.ar = ar;
  setFrame(cover, ar);
  if(first) cover.parentElement.querySelectorAll('.series-back').forEach(x => setFrame(x, ar));
}
const fitCoverV24 = fitCoverToImage;
fitCoverToImage = function(img){
  const box = img.parentElement, id = img.dataset.cov;
  if(!box || !id || !img.naturalWidth || img.naturalWidth < 20) return box && box.id === 'detailCover' ? undefined : fitCoverV24(img);
  const ar = img.naturalWidth / img.naturalHeight, known = Number(img.dataset.ar) || 0;
  keepCoverAr(id, ar);
  // 初めて届いた表紙・差し替わった表紙は、枠を動かさずに中へ収める（次に開いたときは、その形の枠になる）
  const frame = known || (box.id === 'detailCover' ? 128 / 176 : SLOT_AR);
  box.classList.toggle('v25-fit', !nearAr(ar, frame));
};
function frameDetailCover(b){
  const el = $('detailCover'), img = el.querySelector('img');
  el.classList.remove('v25-fit');
  if(!img) return;
  img.dataset.cov = b.id;
  const ar = coverAr[b.id];
  if(ar){
    img.dataset.ar = ar;
    if(!nearAr(ar, 128 / 176)){
      const w = Math.min(150, Math.round(176 * ar));
      el.style.width = w + 'px';
      el.style.height = Math.round(w / ar) + 'px';
    }
  }
}
const renderDetailV24 = renderDetail;
renderDetail = function(b){ const r = renderDetailV24.apply(this, arguments); frameDetailCover(b); return r; };

/* ---------- ホーム：読書中の本 → メモ待ち → 今月の数字 ---------- */
const HOME_N_KEY = 'reading-log-home-n';   // 起動中の枠の行数（読書中の冊数）
nudgeHTML = function(){ return ''; };      // 声かけは「メモ待ち」の一覧にまとめた
const homeRow = (b, sub, act) => '<div class="also-row v25-row"><button type="button" class="v25-main" data-open="' + esc(b.id) + '">' + coverHTML(b) +
  '<span class="t"><b>' + esc(oneLine(b.title)) + '</b><span class="v2-sub">' + sub + '</span></span></button>' + act + '</div>';
phaseListHTML = function(){
  const list = phaseQueue();
  if(!list.length) return '';
  const due = list.find(nudgeDue);
  const ordered = due ? [due].concat(list.filter(b => b !== due)) : list;
  const row = b => homeRow(b, b === due ? '<em class="v25-due">' + Math.max(1, daysSince(phaseTouched(b))) + '日経過</em>' : mdText(b.endDate) + ' 読了',
    (b === due ? '<button type="button" class="v2-btn small quiet" data-later="' + esc(b.id) + '">あとで</button>' : '') +
    '<button type="button" class="v2-btn small fill" data-memostart="' + esc(b.id) + '">書く</button>');
  return '<div class="v2-sec"><h2>メモ待ち</h2><span class="v2-sub">' + list.length + '冊</span></div><div class="v2-card">' + ordered.slice(0, 6).map(row).join('') +
    (ordered.length > 6 ? '<details><summary class="v2-link">ほかの本（' + (ordered.length - 6) + '冊）</summary>' + ordered.slice(6).map(row).join('') + '</details>' : '') + '</div>';
};
const waitingImpressionHTMLV24 = waitingImpressionHTML;
waitingImpressionHTML = function(){
  const html = waitingImpressionHTMLV24();
  if(!html) return '';
  const box = document.createElement('div');
  box.innerHTML = html;
  const ids = Array.from(box.querySelectorAll('[data-impress]')).map(x => x.dataset.impress);
  return '<div class="v2-sec"><h2>感想がまだの本</h2></div><div class="v2-card">' + ids.map(bookById).filter(Boolean).map(b => homeRow(b, mdText(b.endDate) + ' 読了',
    '<button type="button" class="v2-btn small fill" data-impress="' + esc(b.id) + '">感想を書く</button>')).join('') + '</div>';
};
renderHome = function(){
  const reading = currentReading(), today = todayStr();
  const nowCard = b => {
    const measured = speedOf(plusOf(b).sessions || []);
    const days = b.startDate ? Math.max(1, Math.round((dateToTime(today) - dateToTime(b.startDate)) / 86400000) + 1) : 0;
    const mine = activeSession && activeSession.bookId === b.id;
    return '<div class="v2-card home-now-card">' + frogPeekSVG() + '<button type="button" class="home-now" data-open="' + esc(b.id) + '">' + coverHTML(b) + '<span class="home-now-info">' +
      '<span class="home-now-title">' + esc(oneLine(b.title)) + '</span><span class="v2-sub">' + esc(b.author || '') + '</span>' +
      '<span class="v2-sub v25-days">' + [days ? days + '日目' : '', settings.showTime && settings.showPages && measured.pages ? measured.pages + 'ページを' + durationText(measured.ms) : ''].filter(Boolean).join('・') + '</span>' + progressHTML(b) + '</span>' + GO + '</button>' +
      '<div class="home-actions"><button type="button" class="v2-btn fill" data-start="' + esc(b.id) + '">' + (mine ? '読書中を開く' : '読書を始める') + '</button><button type="button" class="v2-btn" data-quote="' + esc(b.id) + '">引用・ページを記録</button></div></div>';
  };
  // ほかの読書中の本：行を押すと、上のカードに出す（前からの動き）
  const alsoRow = b => '<div class="also-row v25-row"><button type="button" class="v25-main" data-top="' + esc(b.id) + '" aria-label="' + esc(oneLine(b.title)) + 'を上に出す">' + coverHTML(b) +
    '<span class="t"><b>' + esc(oneLine(b.title)) + '</b>' + progressHTML(b) + '</span></button>' +
    '<button type="button" class="v2-btn small fill" data-start="' + esc(b.id) + '">読む</button><button type="button" class="v2-btn small" data-quote="' + esc(b.id) + '">引用</button></div>';
  const month = totalsFor(periodRange('month', 0));
  const todays = allSessions().filter(s => s.date === today);
  const todayPages = todays.reduce((a, s) => a + sessionPages(s), 0), todayTime = todays.reduce((a, s) => a + readMs(s), 0);
  const todayText = todayPages ? todayPages + '<small>ページ</small>' + (todayTime ? ' ' + unitsHTML(todayTime) : '') : unitsHTML(todayTime);
  const line = (k, v, tab, sub) => '<button type="button" class="v25-line" data-goto="' + tab + '"><span class="k">' + k + '</span><span class="v num">' + v + (sub ? '<em>' + sub + '</em>' : '') + '</span>' + GO + '</button>';
  const fresh = unseenNew();
  $('homeBody').innerHTML = (settings.room ? roomSVG() : '') +
    '<div class="v2-head home-head"><h1>読書中の本</h1></div>' +
    (reading.length ? nowCard(reading[0]) + (reading.length > 1 ? '<div class="v2-card home-also">' + reading.slice(1).map(alsoRow).join('') + '</div>' : '')
      : '<div class="v2-card v2-empty">読書中の本はありません。<br>下の「＋」から本を追加するか、本棚の「積読」から始められます。</div>') +
    phaseListHTML() + waitingImpressionHTML() +
    '<div class="v2-sec"><h2>今月</h2></div><div class="v2-card v25-lines">' +
      (settings.showTime ? line('今日の記録', todayText, 'calendar') : line('今週の読了', totalsFor(periodRange('week', 0)).count + '<small>冊</small>', 'summary')) +
      line('読了', month.count + '<small>冊</small>', 'summary') +
      line('読書資産', num(month.money) + '<small>円</small>', 'bank', 'これまで ' + yen(balanceNow())) + '</div>' +
    '<div class="v22-home"><button type="button" class="v2-btn" data-v22h="pick">気分で選ぶ</button><button type="button" class="v2-btn" data-v22h="new">新刊を見る' + (fresh ? '<small>' + fresh + '冊</small>' : '') + '</button></div>' +
    inboxHTML();
  // 冊数と、行の高さ（題名が2行かどうかで変わる）を残す
  const hs = Array.from($('homeBody').querySelectorAll('.home-now-card, .home-also .also-row')).map(x => Math.round(x.getBoundingClientRect().height));
  if(!hs.length || hs[0]) try{ localStorage.setItem(HOME_N_KEY, reading.length + '|' + hs.join(',')); }catch(e){}
};

/* ---------- 本棚：★と%は題名の下。印は「メモ待ち」「付箋なし」だけ ---------- */
buildCoverBadgesHTML = function(){ return ''; };
const waitsMemo = b => { const p = phaseOf(b); return !!p && p !== 'complete'; };
function shelfNote(list){
  const b = list[0];
  if(list.length === 1 && (b.status === 'reading' || b.status === 'stay')){
    const g = settings.showPages ? progressOf(b) : null;
    return g ? '<span class="num">' + g.pct + '%</span>' : '';
  }
  const rated = list.filter(x => ratingOf(x) > 0);
  const avg = rated.length ? rated.reduce((n, x) => n + ratingOf(x), 0) / rated.length : 0;
  const todo = list.some(waitsMemo) ? 'メモ待ち' : list.some(memoMissing) ? '付箋なし' : '';
  return (avg ? '<span class="num">★' + avg.toFixed(1) + '</span>' : '') + (todo ? '<em class="v25-todo">' + todo + '</em>' : '');
}
function dressCard(card, list){
  card.querySelectorAll('.book-rating-mini, .shelf-progress, .book-status-dot').forEach(x => x.remove());
  const note = shelfNote(list), title = card.querySelector('.book-title');
  if(note && title) title.insertAdjacentHTML('afterend', '<div class="v25-note">' + note + '</div>');
  card.tabIndex = 0;
  card.setAttribute('role', 'button');
  card.setAttribute('aria-label', [title ? title.textContent.trim() : '', note.replace(/<\/span>/g, '、').replace(/<[^>]+>/g, '')].filter(Boolean).join('、'));
  frameCard(card, list[0], list.length > 1);
  return card;
}
const buildBookCardV24 = buildBookCard;
buildBookCard = function(b){ return dressCard(buildBookCardV24.apply(this, arguments), [b]); };
const buildSeriesCardV24 = buildSeriesCard;
buildSeriesCard = function(key, members){ return dressCard(buildSeriesCardV24.apply(this, arguments), members); };

/* ---------- ⑧ キーボード：押せる行・カードを Tab で選び、Enter で開く ---------- */
const KEY_ROWS = '#recBody [data-open]:not(button):not(.led-money), #recBody [data-open-book], #recBody .goal-card, #recBody .col, #recBody .hb, #recBody [data-trend-month].has, #recBody .filter-chip[data-genre-major],' +
  '#screenDetail .memo-card.compact, #screenDetail .conn-card[data-conn-id], #screenDetail .note, #screenDetail [data-edit-session-row], #detailCover, #homeBody .note, .phrase-item, .memo-toolbar [data-emo-filter], .v22-new [data-pick-open]:not(span), .modal-list .modal-item, .fix-row';
function makeKeyable(root){
  root.querySelectorAll(KEY_ROWS).forEach(el => {
    if(el.dataset.v25k) return;
    el.dataset.v25k = '1';
    if(el.tagName === 'BUTTON' || el.tagName === 'A') return;
    if(!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '0');
    if(!el.hasAttribute('role') && el.tagName !== 'TR' && !el.querySelector('button, a, input')) el.setAttribute('role', 'button');
  });
}
document.addEventListener('keydown', e => {
  if((e.key !== 'Enter' && e.key !== ' ') || e.isComposing) return;
  const el = e.target;
  if(!el.matches || !el.matches('[data-v25k], .book-card') || /^(BUTTON|A|INPUT|TEXTAREA|SELECT|SUMMARY)$/.test(el.tagName)) return;
  e.preventDefault();
  if(el.click) el.click(); else el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
});
let keyQ = 0;
new MutationObserver(() => { if(!keyQ) keyQ = requestAnimationFrame(() => { keyQ = 0; makeKeyable(document.querySelector('.phone')); }); })
  .observe(document.querySelector('.phone'), { childList: true, subtree: true });
makeKeyable(document.querySelector('.phone'));

/* ---------- 本の画面 ---------- */
const phaseDetailHTMLV24 = phaseDetailHTML;
phaseDetailHTML = function(b){ return phaseDetailHTMLV24(b).replace('＋ この本を「メモ待ち」に入れる', '＋ メモ待ちに入れる'); };
// 読み終えた本は、★・感想・引用を上に。あらすじ・読書の記録・分類と期間・お金は下に
function arrangeDetail(b){
  const el = $('detailBody'), stats = el.querySelector(':scope > .d-stats');
  if(!stats) return;
  // メモ待ちの切り替え：対応が要る本だけ上に出し、ほかは「読書の記録」の中へ
  const fold = stats.querySelector('.d-fold[data-fold="読書の記録"]');
  const phase = stats.querySelector(':scope > .phase-box, :scope > [data-phase]');
  let top = null;
  if(phase && phaseOf(b) === 'wait'){
    top = document.createElement('div');
    top.className = 'info-card v25-phase';
    top.appendChild(phase);
    el.prepend(top);
  } else if(phase && fold) fold.appendChild(phase);
  if(b.status !== 'done') return;
  const kids = Array.from(el.children);
  const has = (x, re) => Array.from(x.querySelectorAll('.ic-label')).some(l => re.test(l.textContent));
  const first = kids.filter(x => x !== stats && x !== top && !x.classList.contains('v24-rel') && has(x, /^(評価|感想|全体の感想|おすすめのひとこと)$/));
  const quotes = kids.filter(x => x.dataset.acc === 'quotes' || x.matches('.memo-toolbar, .memo-grid'));
  const last = [el.querySelector(':scope > [data-acc="synopsis"]'), el.querySelector(':scope > .bt-detail'), stats, el.querySelector(':scope > [data-acc="spec"]')].filter(Boolean);
  let at = top;
  first.concat(quotes).forEach(x => { if(at) at.after(x); else el.prepend(x); at = x; });
  const rel = el.querySelector(':scope > .v24-rel');
  last.forEach(x => rel ? rel.before(x) : el.appendChild(x));
}
// 「直す」の行は、行全体を押せるようにして › を出す
function wholeRows(root){
  root.querySelectorAll('.sessions > div > button.v2-link').forEach(x => {
    if(x.textContent.trim() !== '直す') return;
    x.parentElement.classList.add('v25-whole');
    x.setAttribute('aria-label', x.parentElement.firstElementChild.textContent.trim() + 'を直す');
    x.innerHTML = GO;
  });
}
const renderDetailBodyV24 = renderDetailBody;
renderDetailBody = function(b){
  const r = renderDetailBodyV24.apply(this, arguments);
  try{ arrangeDetail(b); wholeRows($('detailBody')); }catch(e){ console.warn('v25 本の画面', e); }
  return r;
};

/* ---------- 通帳：白地の表 ---------- */
const bankRow = (k, v, note, cls) => '<div class="v25-kv' + (cls ? ' ' + cls : '') + '"><span>' + k + (note ? '<small>' + note + '</small>' : '') + '</span><b class="num">' + v + '</b></div>';
moneySummaryHTML = function(t){
  return bankRow('購入額の合計', t.paidCount ? num(t.paid) + '円' : '—', '分かる本のみ・' + t.paidCount + '冊') +
    bankRow('手取りの合計', t.soldCount ? signedYen(t.net) : '—') +
    bankRow('売却額の合計', t.soldCount ? num(t.gross) + '円' : '—', '販売価格・' + t.soldCount + '冊', 'part') +
    bankRow('引かれた合計', t.soldCount ? num(t.cut) + '円' : '—', '手数料＋送料', 'part');
};
const bankHTMLV24 = bankHTML;
bankHTML = function(){
  const t = document.createElement('template');
  t.innerHTML = bankHTMLV24();
  const root = t.content, old = root.querySelector('.bank');
  const gain = kind => '+' + num(totalsFor(periodRange(kind, 0)).money) + '円';
  const box = document.createElement('div');
  box.className = 'v2-card v25-bank';
  box.innerHTML = '<div class="v25-kv big"><span>読書資産<small>' + ledger().length + '冊</small></span><b class="num">' + num(balanceNow()) + '<small>円</small></b></div>' +
    bankRow('今月', gain('month')) + bankRow('今年', gain('year')) + moneySummaryHTML(moneyTotals(doneList()));
  if(old) old.replaceWith(box);
  // 明細：行のどこを押しても本が開く
  root.querySelectorAll('.ledger tr').forEach(tr => {
    const cell = tr.querySelector('[data-open]');
    if(cell){ tr.dataset.open = cell.dataset.open; cell.removeAttribute('data-open'); }
    const wide = tr.querySelector('td[colspan="4"]');
    if(wide) wide.colSpan = 5;
    else if(tr.classList.contains('led-money')) tr.lastElementChild.colSpan = 4;
    else tr.insertAdjacentHTML('beforeend', tr.querySelector('th') ? '<th class="go"></th>' : '<td class="go">' + GO + '</td>');
  });
  root.querySelectorAll('.sell-row').forEach(row => {
    const cover = row.querySelector('.v2-cover'), text = row.querySelector('.t');
    const main = document.createElement('button');
    main.type = 'button'; main.className = 'v25-main'; main.dataset.open = text.dataset.open;
    cover.removeAttribute('data-open');
    const span = document.createElement('span');
    span.className = 't'; span.innerHTML = text.innerHTML;
    row.classList.add('v25-row');
    cover.before(main); main.append(cover, span); text.remove();
    const btn = row.querySelector('.r .v2-btn');
    if(btn) btn.parentElement.classList.add('v25-over');
    row.insertAdjacentHTML('beforeend', GO);
  });
  return t.innerHTML;
};

/* ---------- まとめ：白地の数字を1段。記録の無い区切りは出さない ---------- */
tintSummary = function(){};
const PREV_WORD = { week: '先週', month: '先月', year: '昨年' };
function sumNumsHTML(t, prev){
  const word = ui.periodOffset === 0 ? PREV_WORD[ui.period] : { week: '前の週', month: '前の月', year: '前の年' }[ui.period];
  const cell = (k, v, unit, before, note) => '<div><span class="k">' + k + '</span><b class="num">' + v + (unit ? '<small>' + unit + '</small>' : '') + '</b><span class="d">' + (prev ? word + ' ' + before : '') + '</span>' + (note ? '<span class="d">' + note + '</span>' : '') + '</div>';
  return '<div class="v2-card v25-nums">' + cell('読了', t.count, '冊', prev && prev.count + '冊') +
    (settings.showPages ? cell('ページ', num(t.pages), '', prev && num(prev.pages), t.noPages ? t.noPages + '冊は未登録' : '') : '') +
    cell('メモ', num(t.memos), '', prev && num(prev.memos)) + cell('読書資産', num(t.money), '円', prev && num(prev.money) + '円') + '</div>';
}
function daysReadHTML(){
  const act = dayActivity(), st = streaks(act), month = todayStr().slice(0, 7);
  const n = (v, k, sub) => '<div><b class="num">' + v + '<small>日</small></b><span>' + k + (sub ? '<em>' + sub + '</em>' : '') + '</span></div>';
  return '<div class="v2-sec"><h2>読んだ日</h2><span class="v2-sub">直近' + HM_WEEKS + '週</span></div><div class="v2-card foot"><div class="streak">' +
    n(st.cur, '連続', st.cur && !st.today ? '今日はまだ' : '') + n(st.best, '最長の連続') + n(Array.from(act.keys()).filter(d => d.startsWith(month)).length, '今月') + '</div>' + heatmapHTML(act) + '</div>';
}
const filled = html => html && !/v2-empty|stat-empty/.test(html) ? html : '';   // 中身の無い区切りは、記録ができたら出る
summaryHTML = function(){
  const range = periodRange(ui.period, ui.periodOffset), t = totalsFor(range);
  const prev = ui.period === 'all' ? null : totalsFor(periodRange(ui.period, ui.periodOffset - 1));
  statsRange = ui.period === 'all' ? 'total' : 'year';
  statsYear = Number((range.from || todayStr()).slice(0, 4));
  const genres = genreRows(t.done, () => 1, v => v + '冊'), cards = highlightCards(range), any = t.done.length > 0;
  return '<div class="sum"><div class="v2-seg">' + [['week', '週'], ['month', '月'], ['year', '年'], ['all', '全体']].map(p => '<button type="button" data-period="' + p[0] + '" class="' + (ui.period === p[0] ? 'on' : '') + '">' + p[1] + '</button>').join('') + '</div>' +
    (ui.period === 'all' ? '' : '<div class="v2-nav"><button type="button" data-step="-1" aria-label="前へ">‹</button><b>' + range.label + '</b><button type="button" data-step="1" aria-label="次へ"' + (ui.periodOffset >= 0 ? ' disabled' : '') + '>›</button></div>') +
    sumNumsHTML(t, prev) +
    (ui.periodOffset === 0 || ui.period === 'all' ? goalHTML() : '') +
    yearChartHTML() +
    (cards.length ? '<div class="v2-sec"><h2>ハイライト</h2></div><div class="hl-row">' + cards.join('') + '</div>' : '') +
    daysReadHTML() + habitHTML(habitOf(range)) +
    filled(bookTimeHTML()) + filled(speedHTML(range)) + filled(breakdownHTML(range)) + lookupHTML(range) +
    trendHTML() + filled(emotionHTML(range)) +
    (genres ? '<div class="v2-sec"><h2>ジャンル</h2></div><div class="v2-card">' + genres + '</div>' : '') +
    filled(buildGenreCard(t.done)) + filled(buildGenreRatingCard(t.done)) + authorHTML(t.done) + filled(buildPaceCard(t.done)) +
    (any ? '<div class="v2-sec"><h2>メモの数</h2></div>' + buildWordsCard(t.done) : '') + filled(buildRecallCard()) + buildShelfStatusRow() +
    (any ? '<div class="v2-sec"><h2>読了した本</h2><span class="v2-sub">' + t.count + '冊</span></div><div class="v2-card">' + stackHTML(t.done) + '</div>' : '') + '</div>';
};
// 押すと開くだけの行に › を付ける
const OPEN_ROWS = '.time-book, .speed-row, .bt-row, .m17-book, .emo-line.book, .stat-line[data-open-book], .note[data-memo]';
function addGo(root){
  root.querySelectorAll(OPEN_ROWS).forEach(x => { if(!x.querySelector(':scope > .v25-go')) x.insertAdjacentHTML('beforeend', GO); });
}
const renderRecordV24 = renderRecord;
renderRecord = function(){ const r = renderRecordV24.apply(this, arguments); addGo($('recBody')); return r; };
$('recBody').addEventListener('click', e => { if(e.target.closest('[data-ym]')) addGo($('recBody')); });
const openSheetV24 = openSheet;
openSheet = function(){ const el = openSheetV24.apply(this, arguments); addGo(el); wholeRows(el); return el; };

/* ---------- ③ 小窓を重ねず、押した場所のすぐ下で聞く・選ぶ ---------- */
// askHere(押したボタン, { text, buttons:[{label,value,kind}], input:{type,value,min,max}, top }) → 選んだ value（入力つきは 'ok' で打った文字、やめたら null）
function askHere(el, o){
  document.querySelectorAll('.v25-ask').forEach(x => x.cancel && x.cancel());
  return new Promise(resolve => {
    const box = document.createElement('div');
    box.className = 'v25-ask' + (o.top ? ' top' : '');
    box.setAttribute('role', 'group');
    box.innerHTML = '<p>' + esc(o.text).replace(/\n/g, '<br>') + '</p>' + (o.input ? '<input class="v2-input" type="' + o.input.type + '"' + (o.input.type === 'number' ? ' inputmode="numeric" min="' + o.input.min + '"' + (o.input.max ? ' max="' + o.input.max + '"' : '') : '') + ' value="' + esc(o.input.value || '') + '" aria-label="' + esc(o.text) + '">' : '') +
      '<div class="v25-ask-btns">' + o.buttons.map((b, i) => '<button type="button" class="v2-btn' + (b.kind ? ' ' + b.kind : '') + '" data-ask="' + i + '">' + esc(b.label) + '</button>').join('') + '</div>';
    const input = box.querySelector('input');
    const finish = v => { if(!box.cancel) return; box.cancel = null; box.remove(); resolve(v); };
    box.cancel = () => finish(o.buttons.find(b => !b.kind) ? o.buttons.find(b => !b.kind).value : null);
    const pickBtn = i => { const b = o.buttons[i]; finish(input && b.value === 'ok' ? input.value.trim() : b.value); };
    box.addEventListener('click', e => { e.stopPropagation(); const t = e.target.closest('[data-ask]'); if(t) pickBtn(Number(t.dataset.ask)); });
    ['input', 'change'].forEach(n => box.addEventListener(n, e => e.stopPropagation()));   // 下の画面の保存や計算に混ざらないように
    if(input) input.addEventListener('keydown', e => { if(e.key === 'Enter' && !e.isComposing){ e.preventDefault(); pickBtn(o.buttons.findIndex(b => b.value === 'ok')); } });
    // 横並びの中のボタンなら、その並びの下に出す
    let at = el.closest('button') || el;
    while(at.parentElement && /flex|grid/.test(getComputedStyle(at.parentElement).display) && !at.parentElement.matches('.modal-sheet, .app-screen')) at = at.parentElement;
    at.after(box);
    // 追加画面の上に出すとき：貼りつく見出しに隠れない高さにする
    if(o.top){ const bar = box.parentElement.querySelector(':scope > .topbar'); if(bar){ bar.after(box); box.style.top = (bar.offsetHeight + (parseFloat(getComputedStyle(bar).top) || 0) + 4) + 'px'; } }
    const first = input || box.querySelector('.v2-btn');
    setTimeout(() => { if(box.isConnected){ first.focus({ preventScroll: true }); box.scrollIntoView({ block: 'nearest' }); } }, 30);
  });
}
// 本を選ぶ：ボタンのすぐ下に、探す欄と一覧を開く（もう一度押すと閉じる）
function pickHere(btn, o){
  const open = btn.nextElementSibling;
  if(open && open.classList.contains('v25-pick')){ open.remove(); btn.setAttribute('aria-expanded', 'false'); return; }
  const box = document.createElement('div');
  box.className = 'v25-pick';
  box.innerHTML = '<input class="v2-input" type="search" placeholder="題名・著者で探す" aria-label="本を探す" autocomplete="off"><div class="v25-pick-list" role="radiogroup" aria-label="' + esc(o.title) + '"></div>';
  const list = box.querySelector('.v25-pick-list'), q = box.querySelector('input');
  const draw = () => {
    const w = q.value.trim().toLowerCase();
    const items = o.items.filter(it => it.head ? !w : !w || (it.label + ' ' + (it.sub || '')).toLowerCase().includes(w));
    list.innerHTML = items.length ? items.map(it => it.head ? '<div class="v24-pick-group">' + esc(it.label) + '</div>'
      : '<button type="button" class="v24-radio' + (it.cover ? ' has-cover' : '') + '" role="radio" aria-checked="' + (String(it.v) === String(o.value)) + '" data-hv="' + esc(it.v) + '">' + (it.cover || '') + '<span class="t">' + esc(it.label) + (it.sub ? '<small>' + esc(it.sub) + '</small>' : '') + '</span></button>').join('')
      : '<div class="v24-empty">当てはまる本がありません</div>';
  };
  draw();
  ['input', 'change'].forEach(n => box.addEventListener(n, e => { e.stopPropagation(); if(n === 'input') draw(); }));
  box.addEventListener('click', e => {
    e.stopPropagation();
    const t = e.target.closest('[data-hv]');
    if(!t) return;
    box.remove();
    btn.setAttribute('aria-expanded', 'false');
    o.onPick(t.dataset.hv);
  });
  btn.after(box);
  btn.setAttribute('aria-expanded', 'true');
  const on = list.querySelector('[aria-checked="true"]');
  if(on) list.scrollTop = on.offsetTop - list.offsetTop - 60;
  box.scrollIntoView({ block: 'nearest' });
}
// 「ほかの本…」で、上のボタンに無い本を選んだときだけ、選んだ本の欄を見せる
document.addEventListener('change', e => {
  const sel = e.target;
  if(!sel.matches || !sel.matches('#quoteBook, #qpBook')) return;
  const chips = sel.parentElement.querySelectorAll('.v2-chip[data-b]');
  if(!chips.length) return;
  const hit = Array.from(chips).some(c => c.dataset.b === sel.value);
  sel.classList.toggle('v12-hide', hit);
  chips.forEach(c => c.classList.toggle('on', c.dataset.b === sel.value));
}, true);

/* ---------- ③⑩ 本の検索結果は、探す欄のすぐ下に ---------- */
(function(){
  const over = $('lookupOverlay'), list = $('lookupList'), note = $('lookupNote'), close = $('lookupClose');
  const box = document.createElement('div');
  box.id = 'v25Found';
  box.hidden = true;
  box.innerHTML = '<div class="v25-found-h"><b>検索結果</b></div>';
  close.textContent = '閉じる';
  close.className = 'v2-link';
  box.querySelector('.v25-found-h').appendChild(close);
  box.appendChild(list);
  note.after(box);
  new MutationObserver(() => {
    const on = over.classList.contains('show');
    if(box.hidden === !on) return;
    box.hidden = !on;
    if(on) box.scrollIntoView({ block: 'nearest' });
  }).observe(over, { attributes: true, attributeFilter: ['class'] });
  list.addEventListener('keydown', e => { if((e.key === 'Enter' || e.key === ' ') && e.target.matches('.modal-item')){ e.preventDefault(); e.target.click(); } });
  new MutationObserver(() => list.querySelectorAll('.modal-item[data-idx]').forEach(x => { x.tabIndex = 0; x.setAttribute('role', 'button'); if(!x.querySelector('.v25-go')) x.insertAdjacentHTML('beforeend', GO); })).observe(list, { childList: true });
})();

/* ---------- ⑩ 読み込み中：表示後と同じ形・高さの枠 ---------- */
function skelHTML(kind, text){
  const bar = (w, h) => '<i style="width:' + w + '%;height:' + h + 'px"></i>';
  const say = text ? '<div class="v2-sub v25-skel-t" role="status">' + esc(text) + '</div>' : '';
  if(kind === 'search') return '<div class="v25-skel" role="status" aria-label="' + esc(text) + '">' + [72, 54, 64, 48, 60].map(w => '<div class="modal-item"><div class="mi-info">' + bar(w, 15) + bar(w - 14, 12) + bar(22, 11) + '</div></div>').join('') + '</div>';
  if(kind === 'new') return '<div class="v25-skel">' + [70, 56, 64].map(w => '<div class="v22-new"><div class="v2-cover"></div><div class="t">' + bar(46, 11) + bar(w, 15) + bar(40, 12) + '<div class="v22-acts">' + bar(34, 44) + bar(24, 44) + '</div></div></div>').join('') + '</div>';
  if(kind === 'imgs') return say + '<div class="v25-skel look-imgs">' + Array(9).fill('<div>' + '<i class="sq"></i>' + bar(80, 10) + '</div>').join('') + '</div>';
  return '<div class="v25-skel lk-ans look-card">' + bar(44, 22) + bar(28, 12) + bar(96, 14) + bar(92, 14) + bar(70, 14) + say + '</div>';
}
