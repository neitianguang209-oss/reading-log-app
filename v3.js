/* =========================================================
   v3（2026-11-27）：期間バーのカレンダー・本棚の束ね・通帳の見出し・
   引用と感想の分け方・感情タグ・読むペース・タップで選ぶ入力。
   index.html → v2.js の後に読み込む。
   足した項目は本の plus にだけ入れる（plus.series = { name, vol } か { none:true }）。
========================================================= */
const authorsOf = b => String((b && b.author) || '').split(/[、,，]/).map(s => s.trim()).filter(Boolean);
const pickChip = (attr, value, label, on) => '<button type="button" class="v2-chip' + (on ? ' on' : '') + '" ' + attr + '="' + esc(value) + '">' + esc(label) + '</button>';
// 使った回数の多い順
function frequent(values){
  const m = new Map();
  values.filter(Boolean).forEach(v => m.set(v, (m.get(v) || 0) + 1));
  return Array.from(m).sort((a, b) => b[1] - a[1]).map(x => x[0]);
}

/* ---------- 著者でたどる ---------- */
function authorLinksHTML(author){
  return authorsOf({ author }).map(a => '<button type="button" class="author-link" data-author-go="' + esc(a) + '">' + esc(a) + '</button>').join('、');
}
function showAuthor(name){
  shelfAuthor = name;
  statusFilter = null; setPick(NO_PICK); panelOpen = false;
  searchQuery = '';
  $('searchInput').value = '';
  goToList();
  $('screenList').scrollTop = 0;
}
$('detailAuthor').addEventListener('click', e => {
  const t = e.target.closest('[data-author-go]');
  if(t) showAuthor(t.dataset.authorGo);
});
function authorHTML(done){
  const m = new Map();
  books.forEach(b => authorsOf(b).forEach(a => m.set(a, (m.get(a) || []).concat(b))));
  const inPeriod = new Set(done.map(b => b.id));
  const rows = Array.from(m).filter(r => r[1].length >= 2 || r[1].some(b => inPeriod.has(b.id)))
    .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0], 'ja'));
  if(!rows.length) return '';
  const row = r => '<button type="button" class="author-row" data-author="' + esc(r[0]) + '"><span>' + esc(r[0]) + '</span><b class="num">' + r[1].length + '冊</b><i class="v25-go" aria-hidden="true">›</i></button>';
  return '<div class="v2-sec"><h2>著者別の冊数</h2></div><div class="v2-card">' + rows.slice(0, 6).map(row).join('') +
    (rows.length > 6 ? '<details><summary class="v2-link">ほかの著者（' + (rows.length - 6) + '人）</summary>' + rows.slice(6).map(row).join('') + '</details>' : '') + '</div>';
}

/* ---------- シリーズ（上下巻・続巻） ---------- */
const VOL_ORDER = { '上': 1, '中': 2, '下': 3, '前編': 1, '後編': 2 };
function parseSeriesTitle(title){
  const t = oneLine(title).trim();
  const m = /^(.+?)[\s　]*[（(〔【][\s　]*(上|中|下|前編|後編|[0-9０-９]{1,2})[\s　]*巻?[\s　]*[）)〕】]$/.exec(t) ||
    /^(.+?)[\s　]+(上|中|下)巻?$/.exec(t) ||
    /^(.+?)[\s　]*第?([0-9０-９]{1,2})巻$/.exec(t);
  if(!m) return null;
  return { name: m[1].trim(), vol: m[2].normalize('NFKC') };
}
const volOrder = vol => VOL_ORDER[vol] || parseInt(vol, 10) || 99;
const volText = vol => !vol ? '' : /^\d+$/.test(vol) ? vol + '巻' : vol + (vol.length === 1 ? '巻' : '');
function seriesOf(b){
  const s = plusOf(b).series;
  if(s){
    if(s.none || !s.name) return null;
    return { name: s.name, vol: String(s.vol || '') };
  }
  return parseSeriesTitle(b.title);
}
// 同じシリーズ名でも、著者が違えば別のまとまり
function seriesKey(b){
  const s = seriesOf(b);
  return s ? foldText(s.name).str + '|' + foldText(authorsOf(b)[0] || '').str : '';
}
function seriesMembers(key){
  return books.filter(b => seriesKey(b) === key).sort((a, b) => volOrder(seriesOf(a).vol) - volOrder(seriesOf(b).vol));
}
// 本棚：同じシリーズが2冊以上あれば、束ねた1枚にする（検索中・選択中はばらす）
function appendShelfCards(grid, list, hitWhere, flat){
  const count = new Map();
  list.forEach(b => { const k = seriesKey(b); if(k) count.set(k, (count.get(k) || 0) + 1); });
  const done = new Set();
  list.forEach(b => {
    const k = flat ? '' : seriesKey(b);
    if(!k || count.get(k) < 2){ grid.appendChild(buildBookCard(b, hitWhere.get(b.id))); return; }
    if(done.has(k)) return;
    done.add(k);
    grid.appendChild(buildSeriesCard(k, list.filter(x => seriesKey(x) === k).sort((a, c) => volOrder(seriesOf(a).vol) - volOrder(seriesOf(c).vol))));
  });
}
function buildSeriesCard(key, members){
  const first = members[0];
  const finished = members.filter(b => b.status === 'done').length;
  const rated = members.filter(b => ratingOf(b) > 0);
  const avg = rated.length ? rated.reduce((s, b) => s + b.rating, 0) / rated.length : 0;
  const card = document.createElement('div');
  card.className = 'book-card series-card';
  card.innerHTML = '<div class="cover-slot"><div class="series-stack">' +
    members.slice(1, 3).reverse().map((b, i, a) => '<div class="series-back b' + (a.length - i) + '" style="' + coverBgStyle(b) + '">' + (b.cover ? '<img src="' + esc(b.cover) + '" alt="" loading="lazy">' : '') + '</div>').join('') +
    '<div class="book-cover" style="' + coverBgStyle(first) + '">' + buildCoverInnerHTML(first) +
    (avg ? '<div class="book-rating-mini"><span class="s">★</span> ' + avg.toFixed(1) + '</div>' : '') +
    '<div class="book-state-mini">全' + members.length + '冊</div></div></div></div>' +
    '<div class="shelf-board"></div><div class="book-title">' + esc(seriesOf(first).name) + '</div>' +
    '<div class="book-meta">読了 ' + finished + ' / ' + members.length + '</div>';
  let timer = null, long = false, x = 0, y = 0;
  const cancel = () => clearTimeout(timer);
  card.addEventListener('pointerdown', e => { long = false; x = e.clientX; y = e.clientY; cancel(); timer = setTimeout(() => { long = true; enterSelectMode(first.id); }, LONG_PRESS_MS); });
  card.addEventListener('pointermove', e => { if(Math.abs(e.clientX - x) > 10 || Math.abs(e.clientY - y) > 10) cancel(); });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(t => card.addEventListener(t, cancel));
  card.addEventListener('contextmenu', e => e.preventDefault());
  card.addEventListener('click', () => { if(long){ long = false; return; } openSeriesSheet(key); });
  return card;
}
function openSeriesSheet(key){
  const members = seriesMembers(key);
  if(!members.length) return;
  const el = openSheet(seriesOf(members[0]).name, members.map(b => '<button type="button" class="quick-action" data-vol="' + esc(b.id) + '">' + coverHTML(b) + '<span>' + esc(oneLine(b.title)) +
    '<small>' + [volText(seriesOf(b).vol), statusLabelMap[b.status], b.status === 'done' ? (b.rating ? '★' + b.rating.toFixed(1) : '未評価') : ''].filter(Boolean).join('・') + '</small></span></button>').join(''));
  el.querySelectorAll('[data-vol]').forEach(btn => btn.addEventListener('click', () => { closeSheet(); openDetail(btn.dataset.vol); }));
}
function seriesDetailHTML(b){
  const key = seriesKey(b);
  if(!key) return '';
  const members = seriesMembers(key);
  if(members.length < 2) return '';
  return '<div class="info-card"><div class="ic-label">同じシリーズ（' + members.length + '冊）</div><div class="home-strip">' +
    members.map(x => '<button type="button" class="home-book' + (x.id === b.id ? ' here' : '') + '" data-sibling="' + esc(x.id) + '">' + coverHTML(x) + '<span>' + esc(volText(seriesOf(x).vol) || oneLine(x.title)) + '</span></button>').join('') + '</div></div>';
}
// 本棚で選んだ本を束ねる
$('selectSeriesBtn').addEventListener('click', () => {
  const list = Array.from(selectedBookIds).map(bookById).filter(Boolean);
  if(!list.length) return;
  exitSelectMode();
  const first = list[0];
  const guess = (seriesOf(first) || {}).name || oneLine(first.title);
  const el = openSheet(list.length + '冊を束ねる',
    '<label class="v2-label">シリーズ名</label><input class="v2-input" id="bundleName" value="' + esc(guess) + '">' +
    '<div class="v2-sub" style="margin-top:8px">同じ著者の本が、本棚で1つにまとまります。巻の順は題名の（上）（下）や数字から決めます。</div>' +
    '<button type="button" class="v2-btn fill" id="bundleSave" style="width:100%;margin-top:14px;padding:13px">束ねる</button>' +
    '<button type="button" class="v2-btn quiet" id="bundleOff" style="width:100%;margin-top:10px">束ねるのをやめる</button>');
  el.querySelector('#bundleSave').addEventListener('click', () => {
    const name = el.querySelector('#bundleName').value.trim();
    if(!name) return;
    list.forEach((b, i) => {
      const parsed = parseSeriesTitle(b.title);
      const vol = (seriesOf(b) || {}).vol || (parsed && parsed.vol) || String(i + 1);
      updateBook(b.id, p => { p.series = { name, vol }; });
    });
    closeSheet(); renderList();
    if(new Set(list.map(b => authorsOf(b)[0] || '')).size > 1) showToast('著者が違う本は、別のまとまりになります');
  });
  el.querySelector('#bundleOff').addEventListener('click', () => {
    list.forEach(b => updateBook(b.id, p => { p.series = { none: true }; }));
    closeSheet(); renderList();
  });
});

/* ---------- 本棚の上の通帳 ---------- */
function renderShelfBank(){
  const el = $('shelfBank');
  const range = periodRange('month', 0);
  const month = totalsFor(range);
  const hide = !books.length || selectMode || searchQuery.trim() || shelfAuthor;
  el.innerHTML = hide ? '' : '<button type="button" class="shelf-pass bank" data-color="' + esc(settings.bank) + '">' +
    '<span><small>今月の読了 ' + month.count + '冊で</small><b class="num">+' + num(month.money) + '<i>円</i></b></span>' +
    '<span><small>読書資産</small><b class="num">' + num(balanceNow()) + '<i>円</i></b></span><em>通帳 ›</em></button>';
}
$('shelfBank').addEventListener('click', e => { if(e.target.closest('button')) openStats('bank'); });

/* ---------- カレンダー：その月に読み終わった本が積み上がる ---------- */
function addDays(str, n){
  const [y, m, d] = str.split('-').map(Number);
  return toDateStr(new Date(y, m - 1, d + n));
}
// その日の本の山：その月に読み終わった本を、読了の順に重ねる（最後の1冊がいちばん上）
function pileOn(date){
  if(date > todayStr()) return [];
  const monthStart = date.slice(0, 7) + '-01';
  return books.filter(b => b.status === 'done' && b.endDate >= monthStart && b.endDate <= date)
    .sort((a, b) => a.endDate.localeCompare(b.endDate) || sortTimeOf(a) - sortTimeOf(b));
}
const PILE_SHOW = 4;       // 山に描く表紙の数（いちばん上＋下に見える3枚）
// 表紙の絵は本ごとに1回だけ書き、重ねる1枚1枚はそれを使い回す
function coverRules(list){
  return '<style>' + list.map((b, i) => b.cover ? '.cv' + i + '{background-image:url("' + String(b.cover).replace(/["\\\n<>]/g, '') + '")}' : '').join('') + '</style>';
}
function calendarHTML(){
  const [y, m] = ui.calMonth.split('-').map(Number);
  const first = new Date(y, m - 1, 1), days = new Date(y, m, 0).getDate();
  const used = [];   // この月の山に出てくる本
  let cells = '<div class="cal-cell"></div>'.repeat(first.getDay());
  for(let d = 1; d <= days; d++){
    const date = ui.calMonth + '-' + String(d).padStart(2, '0');
    const pile = pileOn(date);
    const head = '<span class="n num">' + d + '</span>';
    const cls = 'cal-cell' + (date === todayStr() ? ' today' : '');
    if(!pile.length){ cells += date > todayStr() ? '<div class="' + cls + '">' + head + '</div>' : '<button type="button" class="' + cls + '" data-day="' + date + '" aria-label="' + m + '月' + d + '日の記録を直す">' + head + '</button>'; continue; }
    const shown = pile.slice(-PILE_SHOW);
    const covers = shown.map((b, i) => {
      let no = used.indexOf(b);
      if(no < 0) no = used.push(b) - 1;
      return '<i class="cv' + no + ' d' + (shown.length - 1 - i) + '"' + (b.cover ? '' : ' style="background-color:' + palette[b.coverColorIndex % palette.length] + '"') + '>' + (b.cover ? '' : esc(monogram(b.title))) + '</i>';
    }).join('');
    const label = m + '月' + d + '日までに' + pile.length + '冊 ' + oneLine(pile[pile.length - 1].title);
    cells += '<button type="button" class="' + cls + '" data-day="' + date + '" aria-label="' + esc(label) + '">' + head + '<span class="cal-pile">' + covers + '</span></button>';
  }
  cells += '<div class="cal-cell"></div>'.repeat((7 - (first.getDay() + days) % 7) % 7);
  return '<div class="v2-nav"><button type="button" data-cal="-1" aria-label="前の月">‹</button><b>' + y + '年' + m + '月</b><button type="button" data-cal="1" aria-label="次の月"' + (ui.calMonth >= todayStr().slice(0, 7) ? ' disabled' : '') + '>›</button></div>' +
    '<div class="cal2">' + coverRules(used) + '<div class="cal-dow">' + ['日', '月', '火', '水', '木', '金', '土'].map(d => '<div>' + d + '</div>').join('') + '</div><div class="cal-grid">' + cells + '</div></div>' +
    '<button type="button" class="v2-btn cal-fix" data-fix>記録する（過去の分も）</button>';
}
// 日を押すと、そこまでに読み終わった本の表紙を新しい順に並べる。表紙を押すと本の画面へ
function openCalDay(date){
  const list = pileOn(date).reverse();
  if(!list.length){ openFix(date); return; }
  const el = openSheet(mdText(date) + ' までに読んだ ' + list.length + '冊', '<div class="day-covers">' + list.map((b, i) =>
    '<button type="button" data-detail="' + esc(b.id) + '" style="animation-delay:' + Math.min(i, 11) * 60 + 'ms">' + coverHTML(b) +
    '<span class="t">' + esc(oneLine(b.title)) + '</span><small>' + mdText(b.endDate) + ' 読了</small></button>').join('') + '</div><button type="button" class="v2-btn cal-fix" id="dayFix">この日の記録</button>');
  el.querySelectorAll('[data-detail]').forEach(x => x.addEventListener('click', () => { closeSheet(); openDetail(x.dataset.detail); }));
  el.querySelector('#dayFix').addEventListener('click', () => openFix(date));
}

/* ---------- まとめ：読むペース（目標は決めず、実績を出す） ---------- */
function paceHTML(){
  const done = doneList().filter(b => b.endDate);
  if(!done.length) return '';
  const countIn = offset => { const r = periodRange('month', offset); return done.filter(b => b.endDate >= r.from && b.endDate <= r.to).length; };
  const now = countIn(0), last = countIn(-1);
  const firstMonth = done.map(b => b.endDate.slice(0, 7)).sort()[0];
  // 平均は終わった月だけ（今月は途中なので入れない）。直近6か月まで
  const past = [];
  for(let i = -6; i <= -1; i++){ if(periodRange('month', i).from.slice(0, 7) >= firstMonth) past.push(countIn(i)); }
  const avg = past.length ? past.reduce((a, b) => a + b, 0) / past.length : 0;
  const diff = now - last;
  return '<div class="v2-sec"><h2>読むペース</h2></div><div class="v2-card"><div class="stat-row">' +
    '<div><div class="k">今月</div><div class="v num">' + now + '<small>冊</small></div><div class="d">先月より' + (diff === 0 ? ' ±0' : diff > 0 ? ' +' + diff : ' −' + -diff) + '</div></div>' +
    '<div><div class="k">先月</div><div class="v num">' + last + '<small>冊</small></div><div class="d"></div></div>' +
    '<div><div class="k">月の平均</div><div class="v num">' + (past.length ? avg.toFixed(1) : '—') + '<small>冊</small></div><div class="d">' + (past.length ? '直近' + past.length + 'か月' : '') + '</div></div></div></div>';
}

/* ---------- まとめ：感じ方の傾向（感情タグ） ---------- */
// 日付の無い付箋は、その本の読了日で数える
const emotionEntries = () => books.reduce((out, b) => out.concat((b.memos || []).reduce((a, m) =>
  a.concat((m.emotions || []).map(e => ({ e, date: m.date || b.endDate || '', book: b }))), [])), []);
function tally(list){
  const m = new Map();
  list.forEach(x => m.set(x.e, (m.get(x.e) || 0) + 1));
  return Array.from(m).sort((a, b) => b[1] - a[1]);
}
const EMO_ORDER = ['学び', '気づき', '共感', '疑問', '感動', '違和感'];
const emoColor = e => 'var(--e' + (Math.max(0, EMO_ORDER.indexOf(e)) + 1) + ')';
const emoBar = rows => { const total = rows.reduce((a, r) => a + r[1], 0); return '<span class="emo-bar">' + rows.map(r => '<i style="width:' + (r[1] / total * 100) + '%;background:' + emoColor(r[0]) + '" title="' + esc(r[0]) + ' ' + r[1] + '"></i>').join('') + '</span>'; };
function emotionHTML(range){
  const all = emotionEntries();
  if(!all.length) return '';
  const inRange = all.filter(x => range.from === '' || (x.date >= range.from && x.date <= range.to));
  const rows = tally(inRange);
  const word = ui.period === 'week' ? 'この週' : ui.period === 'month' ? 'この月' : ui.period === 'year' ? 'この年' : 'これまで';
  const max = rows.length ? rows[0][1] : 1;
  const months = [];
  for(let i = -5; i <= 0; i++){
    const r = periodRange('month', i);
    const t = tally(all.filter(x => x.date >= r.from && x.date <= r.to));
    if(t.length) months.push('<div class="emo-line"><span class="l">' + Number(r.from.slice(5, 7)) + '月</span>' + emoBar(t) + '<span class="v">' + esc(t[0][0]) + '多め</span></div>');
  }
  const byBook = new Map();
  inRange.forEach(x => byBook.set(x.book.id, (byBook.get(x.book.id) || []).concat(x)));
  const bookRows = Array.from(byBook.values()).sort((a, b) => b.length - a.length).map(list => {
    const t = tally(list);
    return '<div class="emo-line book" data-open="' + esc(list[0].book.id) + '"><span class="l">' + esc(oneLine(list[0].book.title)) + '</span>' + emoBar(t) + '<span class="v">' + esc(t[0][0]) + ' <span class="num">' + t[0][1] + '</span></span></div>';
  });
  return '<div class="v2-sec"><h2>感情タグの内訳</h2><span class="v2-sub">' + inRange.length + '件</span></div><div class="v2-card">' +
    (rows.length ? '<div class="emo-head">' + 'いちばん多いのは「' + esc(rows[0][0]) + '」</div>' +
      rows.map(r => '<div class="hbar"><span><i class="emo-dot" style="background:' + emoColor(r[0]) + '"></i>' + esc(r[0]) + '</span><span class="tr"><i style="width:' + Math.round(r[1] / max * 100) + '%;display:block;background:' + emoColor(r[0]) + '"></i></span><span class="val num">' + r[1] + '</span></div>').join('')
      : '<div class="v2-empty">' + word + 'の感情タグはまだありません</div>') +
    (months.length ? '<div class="v2-label">月ごと</div>' + months.join('') : '') +
    (bookRows.length ? '<div class="v2-label">本ごと</div>' + bookRows.slice(0, 5).join('') + (bookRows.length > 5 ? '<details><summary class="v2-link">ほかの本（' + (bookRows.length - 5) + '冊）</summary>' + bookRows.slice(5).join('') + '</details>' : '') : '') + '</div>';
}

/* ---------- 引用・セリフ（読みながら）と、感想（読み終わってから） ---------- */
const QUOTE_DRAFT_KEY = 'reading-log-quote-draft';
function pageStepHTML(inputId){
  const row = (list, cls) => '<div class="page-steps ' + cls + '">' + list.map(n => '<button type="button" class="v2-chip" data-step-for="' + inputId + '" data-by="' + n + '">' + (n > 0 ? '+' + n : '−' + -n) + '</button>').join('') + '</div>';
  return row([1, 3, 5, 10, 30, 50], 'up') + row([-1, -3, -5], 'down');
}
function bindPageStep(el){
  el.querySelectorAll('[data-step-for]').forEach(btn => btn.addEventListener('click', () => {
    const input = el.querySelector('#' + btn.dataset.stepFor);
    // 空の欄は、読み始めたページ(data-base)から数える
    input.value = Math.max(0, (parseInt(input.value, 10) || parseInt(input.dataset.base, 10) || 0) + Number(btn.dataset.by)) || '';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }));
}
// その区分で次に書きそうなページ（本編は今のページ、ほかはその区分で最後に書いたページ）
function pageForSection(b, section){
  if(!b) return '';
  if(!section) return currentPageOf(b) || '';
  const pages = (b.memos || []).filter(m => m.section === section).map(m => parseInt(m.page, 10)).filter(n => n > 0);
  return pages.length ? Math.max(...pages) : '';
}
// 直前の付箋と同じ区分から始める
const lastSectionOf = b => b && (b.memos || []).length ? b.memos[b.memos.length - 1].section || '' : '';
function openQuoteSheet(bookId){
  if(!books.length){ showToast('先に本を追加してください'); openFormNew(); return; }
  const draft = readJSON(QUOTE_DRAFT_KEY, null);
  const target = bookById(bookId) || (draft && bookById(draft.bookId)) || currentReading()[0] || null;
  const mine = draft && target && draft.bookId === target.id ? draft : null;
  const reading = currentReading();
  const emos = new Set((mine && mine.emotions) || []);
  let section = mine ? mine.section || '' : lastSectionOf(target);
  const el = openSheet('付箋を貼る',
    (reading.length > 1 ? '<div class="v2-chips" id="quoteBookPicks" style="margin-bottom:8px">' + reading.map(b => pickChip('data-b', b.id, oneLine(b.title), target && b.id === target.id)).join('') + '</div>' : '') +
    '<select class="v2-input" id="quoteBook" aria-label="本">' + bookOptions(target ? target.id : '', '本を選ぶ') + '</select>' +
    '<label class="v2-label">ページ</label><div class="sec-seg" id="quoteSecs" role="group" aria-label="本のどの部分か"></div>' +
    '<input class="v2-input quote-page" id="quotePage" type="number" inputmode="numeric" min="0" placeholder="p." aria-label="ページ" value="' + esc(mine ? mine.page : pageForSection(target, section)) + '">' + pageStepHTML('quotePage') +
    '<label class="v2-label">引用したいセリフ</label><textarea class="v2-input quote-input" id="quoteBody" placeholder="残したいセリフ・場面">' + esc(mine ? mine.quote : '') + '</textarea>' +
    '<label class="v2-label">感じたこと</label><div class="v2-chips" id="quoteEmos">' + emoOptions.map(e => pickChip('data-e', e, e, emos.has(e))).join('') + '</div>' +
    '<textarea class="v2-input" id="quoteNote" rows="2" placeholder="ひとことメモ（任意）">' + esc(mine ? mine.insight : '') + '</textarea>' +
    '<button type="button" class="v2-btn fill" id="quoteSave" style="width:100%;margin-top:14px;padding:14px">保存</button>');
  const q = sel => el.querySelector(sel);
  const collect = () => ({ bookId: q('#quoteBook').value, section, quote: q('#quoteBody').value.trim(), page: q('#quotePage').value, insight: q('#quoteNote').value.trim(), emotions: Array.from(emos) });
  const keep = () => { const d = collect(); writeJSON(QUOTE_DRAFT_KEY, d.quote || d.insight ? d : null); };
  const syncPicks = () => el.querySelectorAll('[data-b]').forEach(c => c.classList.toggle('on', c.dataset.b === q('#quoteBook').value));
  const drawSecs = () => {
    const b = bookById(q('#quoteBook').value);
    q('#quoteSecs').innerHTML = MEMO_SECTIONS.map(s => '<button type="button" data-sec="' + s[0] + '" class="' + (s[0] === section ? 'on' : '') + '" aria-pressed="' + (s[0] === section) + '">' + memoSectionLabel(s[0], b && b.majorCategory) + '</button>').join('');
  };
  drawSecs();
  el.oninput = keep;
  bindPageStep(el);
  q('#quoteSecs').addEventListener('click', e => {
    const t = e.target.closest('[data-sec]');
    if(!t) return;
    section = t.dataset.sec;
    q('#quotePage').value = pageForSection(bookById(q('#quoteBook').value), section);
    drawSecs(); keep();
  });
  q('#quoteBook').addEventListener('change', () => { const b = bookById(q('#quoteBook').value); section = lastSectionOf(b); q('#quotePage').value = pageForSection(b, section); drawSecs(); syncPicks(); keep(); });
  el.querySelectorAll('[data-b]').forEach(c => c.addEventListener('click', () => { q('#quoteBook').value = c.dataset.b; q('#quoteBook').dispatchEvent(new Event('change')); }));
  el.querySelectorAll('[data-e]').forEach(c => c.addEventListener('click', () => { const e = c.dataset.e; emos.has(e) ? emos.delete(e) : emos.add(e); c.classList.toggle('on', emos.has(e)); keep(); }));
  q('#quoteSave').addEventListener('click', () => {
    const d = collect();
    const b = bookById(d.bookId);
    if(!b){ showToast('本を選んでください'); return; }
    if(!d.quote && !d.insight){ showToast('まだ何も入っていません'); q('#quoteBody').focus(); return; }
    b.memos = (b.memos || []).concat({ page: d.page, date: todayStr(), quote: d.quote, emotions: d.emotions, insight: d.insight, storyId: '', section: d.section });
    saveBooks(); cloudSetBook(b);
    el.oninput = null;
    writeJSON(QUOTE_DRAFT_KEY, null);
    closeSheet(); refreshActive();
    showToast('付箋を貼りました');
  });
}
// 読了したらすぐ感想。評価もここで付けられる
function openDoneSheet(bookId){
  const b = bookById(bookId);
  if(!b) return;
  const key = 'reading-log-impression-draft';
  const draft = readJSON(key, null);
  let rate = b.rating || 0;
  const opened = Date.now();   // 感想を書いている時間も、読書メモの時間
  const el = openSheet('読み終えた感想',
    '<div style="font-weight:700;line-height:1.5" class="serif">' + esc(oneLine(b.title)) + '</div>' +
    '<textarea class="v2-input quote-input" id="doneBody" placeholder="読み終えて感じたことを、いまのうちに。声でも入ります">' + esc(draft && draft.bookId === b.id ? draft.text : '') + '</textarea>' +
    '<label class="v2-label">評価</label><div class="v2-chips" id="doneRate">' + [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5].map(n => pickChip('data-r', n, '★' + n.toFixed(1), n === rate)).join('') + '</div>' +
    '<button type="button" class="v2-btn fill" id="doneSave" style="width:100%;margin-top:16px;padding:14px">保存</button>' +
    '<button type="button" class="v2-btn quiet" id="doneLater" style="width:100%;margin-top:10px">あとで書く</button>');
  el.oninput = () => writeJSON(key, { bookId: b.id, text: el.querySelector('#doneBody').value });
  el.querySelectorAll('[data-r]').forEach(c => c.addEventListener('click', () => {
    rate = rate === +c.dataset.r ? 0 : +c.dataset.r;
    el.querySelectorAll('[data-r]').forEach(x => x.classList.toggle('on', +x.dataset.r === rate));
  }));
  el.querySelector('#doneLater').addEventListener('click', () => { el.oninput = null; closeSheet(); });
  el.querySelector('#doneSave').addEventListener('click', () => {
    const text = el.querySelector('#doneBody').value.trim();
    const now = bookById(b.id);
    if(!now) return;
    if(text) now.impressions = (now.impressions || []).concat({ date: todayStr(), text });
    now.rating = rate;
    saveBooks(); cloudSetBook(now);
    const spent = Date.now() - opened;
    if(text && spent >= 5000 && spent < 3600000) recordWork(now.id, { id: newId('w'), kind: 'memo', start: opened, end: Date.now(), elapsed: spent });
    el.oninput = null;
    writeJSON(key, null);
    closeSheet(); refreshActive();
    if(text) showToast('感想を残しました');
  });
}
// ホーム：読み終えて2週間以内で、感想がまだの本
function waitingImpressionHTML(){
  const limit = addDays(todayStr(), -14);
  const list = doneList().filter(b => phaseOf(b) !== 'wait' && b.endDate && b.endDate >= limit && !(b.impressions || []).some(x => x && x.text)).sort((a, b) => b.endDate.localeCompare(a.endDate)).slice(0, 3);
  if(!list.length) return '';
  return '<div class="v2-sec"><h2>感想を待っている本</h2></div><div class="v2-card">' + list.map(b => '<div class="also-row">' + coverHTML(b, 'data-open="' + esc(b.id) + '"') + '<div class="t" data-open="' + esc(b.id) + '"><b>' + esc(oneLine(b.title)) + '</b><div class="v2-sub">' + mdText(b.endDate) + ' に読了</div></div><button type="button" class="v2-btn small fill" data-impress="' + esc(b.id) + '">感想を書く</button></div>').join('') + '</div>';
}
// ホーム：本を選ばずに書いたメモ（あるときだけ）
function inboxHTML(){
  const list = allMemos().filter(m => m.kind === 'note' && !m.book);
  return list.length ? '<div class="v2-sec"><h2>本を選んでいないメモ</h2></div>' + list.slice(0, 5).map(m => noteCardHTML(m)).join('') : '';
}
// クイックメモ：本とタグをタップで選ぶ
function bindMemoPicks(el, keep){
  const select = el.querySelector('#memoBook'), input = el.querySelector('#memoTags');
  const reading = currentReading().slice(0, 4);
  const books_ = el.querySelector('#memoBookPicks'), tags_ = el.querySelector('#memoTagPicks');
  const tagList = Array.from(new Set(emoOptions.concat(frequent(allMemos().filter(m => m.kind === 'note').reduce((a, m) => a.concat(m.tags || []), []))))).slice(0, 12);
  const draw = () => {
    books_.innerHTML = reading.map(b => pickChip('data-b', b.id, oneLine(b.title), select.value === b.id)).join('');
    const cur = splitTags(input.value);
    tags_.innerHTML = tagList.map(t => pickChip('data-t', t, t, cur.includes(t))).join('');
  };
  books_.addEventListener('click', e => { const c = e.target.closest('[data-b]'); if(!c) return; select.value = select.value === c.dataset.b ? '' : c.dataset.b; draw(); keep(); });
  tags_.addEventListener('click', e => {
    const c = e.target.closest('[data-t]'); if(!c) return;
    const cur = splitTags(input.value), t = c.dataset.t;
    input.value = (cur.includes(t) ? cur.filter(x => x !== t) : cur.concat(t)).join(' ');
    draw(); keep();
  });
  select.addEventListener('change', draw);
  draw();
}

/* ---------- あらすじ：手で書かず、本の情報から自動で入れる ---------- */
const synopsisTried = new Set();
async function autoSynopsis(id){
  const b = bookById(id);
  if(!b || b.synopsis || synopsisTried.has(id) || plusOf(b).synChecked || navigator.onLine === false) return false;
  synopsisTried.add(id);
  let r;
  try{ r = await findSynopsis({ title: b.title, author: b.author, isbn: b.isbn }); }
  catch(e){ console.warn('あらすじの取得に失敗しました', e); return false; }
  const now = bookById(id);
  if(!now || now.synopsis) return false;
  if(r.text){ now.synopsis = r.text; now.synopsisSource = r.source; saveBooks(); cloudSetBook(now); }
  else updateBook(id, p => { p.synChecked = true; });
  if(r.text && currentDetailId === id && $('screenDetail').classList.contains('active')) renderDetailBody(now);
  return !!r.text;
}
async function fillSynopses(){
  for(const b of books.filter(x => !x.synopsis && !plusOf(x).synChecked && !synopsisTried.has(x.id))){
    if(navigator.onLine === false) return;
    await autoSynopsis(b.id);
    await sleep(3000);
  }
}

/* ---------- 登録画面：定価・ページ・シリーズと、タップで選ぶ候補 ---------- */
let formLoadedExtra = { price: '', paid: '', pages: '', seriesName: '', seriesVol: '' };
let formPriceMeta = null;     // 自動で入れた定価の出どころ
let formSeriesVol = '';
function v3SetExtra(x){
  $('priceFormInput').value = x.price;
  $('paidFormInput').value = x.paid;
  $('pagesFormInput').value = x.pages;
  $('seriesNameInput').value = x.seriesName;
  formSeriesVol = x.seriesVol;
  formLoadedExtra = Object.assign({}, x);
  formPriceMeta = null;
  renderSeriesRows();
}
function v3ResetForm(){
  v3SetExtra({ price: '', paid: '', pages: '', seriesName: '', seriesVol: '' });
  ['seriesFold', 'kikkakeFold', 'connFold', 'characterFold', 'recommendFold', 'nextFold'].forEach(id => { $(id).open = false; });
  $('priceFormNote').textContent = 'バーコードか検索で本を選ぶと、出版社の今の定価とページ数が入ります。';
  renderFormPicks();
}
function v3LoadForm(b){
  v3ResetForm();
  const p = plusOf(b), s = seriesOf(b);
  v3SetExtra({ price: String(p.price || ''), paid: typeof p.paid === 'number' ? String(p.paid) : '', pages: String(p.totalPages || ''), seriesName: s ? s.name : '', seriesVol: s ? s.vol : '' });
  if(p.price) $('priceFormNote').textContent = '定価の出どころ：' + (PRICE_SOURCE_LABEL[p.priceSource] || '記録済み');
  $('seriesFold').open = !!s;
  $('kikkakeFold').open = !!b.kikkake;
  $('connFold').open = !!b.connection;
  $('characterFold').open = !!(b.characters || []).length;
  $('recommendFold').open = !!b.recommend;
  $('nextFold').open = !!b.nextAction;
}
function v3CollectExtra(){
  return { price: $('priceFormInput').value.trim(), paid: $('paidFormInput').value.trim(), pages: $('pagesFormInput').value.trim(), seriesName: $('seriesNameInput').value.trim(), seriesVol: formSeriesVol };
}
// この画面で変えた項目だけを書く（開いている間に自動で入った定価を、空の欄で消さない）
function v3ApplyExtra(b, x){
  if(!x) return;
  const was = formLoadedExtra;
  const p = Object.assign({}, b.plus || {});
  if(x.price !== was.price){
    const price = parseInt(x.price, 10) || 0;
    if(price > 0){
      const m = formPriceMeta && formPriceMeta.price === price ? formPriceMeta : null;
      Object.assign(p, { price, priceBase: m ? m.base : 0, priceSource: m ? m.source : 'manual', priceChecked: true, priceVer: 2, priceAt: Date.now() });
    } else if(was.price){
      delete p.price; delete p.priceBase; delete p.priceSource; p.priceAt = Date.now(); p.priceChecked = true; p.priceVer = 2;
    }
  }
  if(x.paid !== was.paid){
    const paid = parseInt(x.paid, 10);
    if(paid >= 0) p.paid = paid; else delete p.paid;
  }
  if(x.pages !== was.pages && (parseInt(x.pages, 10) || was.pages)) p.totalPages = parseInt(x.pages, 10) || null;
  if(x.seriesName !== was.seriesName || x.seriesVol !== was.seriesVol){
    if(x.seriesName) p.series = { name: x.seriesName, vol: x.seriesVol };
    else if(was.seriesName) p.series = { none: true };
  }
  if(Object.keys(p).length || b.plus) b.plus = p;
  formLoadedExtra = Object.assign({}, x);
}
async function v3FillFormPrice(isbn, token){
  if(!isbn) return;
  $('priceFormNote').textContent = '定価とページ数を調べています…';
  const info = await fetchPriceInfo(isbn).catch(() => null);
  if(token !== lookupToken || !formIsOpen()) return;
  const priceEl = $('priceFormInput'), pagesEl = $('pagesFormInput');
  // 自分で入れた金額は上書きしない（前の検索で自動で入れた分は入れ替える）
  const replaceable = !priceEl.value || (formPriceMeta && String(formPriceMeta.price) === priceEl.value);
  if(info && info.base && replaceable){
    formPriceMeta = { price: taxIn(info.base), base: info.base, source: info.source };
    priceEl.value = formPriceMeta.price;
  }
  if(info && info.pages && !pagesEl.value) pagesEl.value = info.pages;
  $('priceFormNote').textContent = info && info.base ? '定価は本体' + num(info.base) + '円＋税10%（' + PRICE_SOURCE_LABEL[info.source] + '）' : '定価が見つかりませんでした。裏表紙の金額を入れてください。';
  scheduleAutosave();
}
function renderSeriesRows(){
  const vols = ['上', '中', '下', '1', '2', '3', '4', '5'];
  if(formSeriesVol && !vols.includes(formSeriesVol)) vols.push(formSeriesVol);
  $('seriesVolRow').innerHTML = vols.map(v => pickChip('data-vol-pick', v, volText(v), v === formSeriesVol)).join('') + '<button type="button" class="v2-chip" data-vol-other>ほかの巻</button>';
  $('seriesSetRow').innerHTML = '<button type="button" class="v2-btn small" data-set="上,下">上下の2冊をまとめて登録</button><button type="button" class="v2-btn small" data-set="上,中,下">上中下の3冊</button><button type="button" class="v2-btn small" data-set="n">続き物を冊数で</button>';
}
$('seriesVolRow').addEventListener('click', async e => {
  const t = e.target.closest('button'); if(!t) return;
  if(t.hasAttribute('data-vol-other')){
    const v = parseInt(await askHere(t, { text: '何巻か、数字で入れてください', input: { type: 'number', min: 1 }, buttons: [{ label: 'やめる', value: null }, { label: 'この巻にする', value: 'ok', kind: 'fill' }] }) || '', 10);
    if(!(v > 0)) return;
    formSeriesVol = String(v);
  } else formSeriesVol = formSeriesVol === t.dataset.volPick ? '' : t.dataset.volPick;
  if(formSeriesVol && !$('seriesNameInput').value.trim()){
    const parsed = parseSeriesTitle($('titleInput').value);
    $('seriesNameInput').value = parsed ? parsed.name : oneLine($('titleInput').value).trim();
  }
  renderSeriesRows();
  scheduleAutosave();
});
// まとめて登録：1冊目はいま書いている記録、残りは同じ著者・分類の「積読」として作る
$('seriesSetRow').addEventListener('click', async e => {
  const t = e.target.closest('[data-set]'); if(!t) return;
  const title = oneLine($('titleInput').value).trim();
  if(!title){ showToast('先にタイトルを入れてください'); $('titleInput').focus(); return; }
  let vols = t.dataset.set.split(',');
  if(t.dataset.set === 'n'){
    const typed = await askHere(t, { text: '全部で何冊か、数字で入れてください（2〜30）', input: { type: 'number', min: 2, max: 30 }, buttons: [{ label: 'やめる', value: null }, { label: '次へ', value: 'ok', kind: 'fill' }] });
    if(typed === null) return;
    const n = parseInt(typed || '', 10);
    if(!(n >= 2 && n <= 30)){ showToast('2〜30の数字を入れてください'); return; }
    vols = Array.from({ length: n }, (_, i) => String(i + 1));
  }
  const parsed = parseSeriesTitle(title);
  const name = $('seriesNameInput').value.trim() || (parsed ? parsed.name : title);
  const mine = parsed && vols.includes(parsed.vol) ? parsed.vol : vols.includes(formSeriesVol) ? formSeriesVol : vols[0];
  const titleOf = v => name + '（' + v + '）';
  if(!await askHere(t, { text: vols.map(titleOf).join('\n') + '\n\nこの' + vols.length + '冊を登録しますか？\n（いま書いているのは' + titleOf(mine) + '）', buttons: [{ label: 'やめる', value: false }, { label: vols.length + '冊を登録', value: true, kind: 'fill' }] })) return;
  $('titleInput').value = titleOf(mine);
  $('seriesNameInput').value = name;
  formSeriesVol = mine;
  autoResizeTitle();
  autosaveNow();
  const base = bookById(editingBookId);
  if(!base){ showToast('日付などを直してから、もう一度押してください'); return; }
  const have = new Set(seriesMembers(seriesKey(base)).map(b => seriesOf(b).vol));
  const added = [];
  vols.filter(v => !have.has(v)).forEach(v => {
    const nb = normalizeAndMigrateBook({ id: uid(), title: titleOf(v), author: base.author, publisher: base.publisher, status: 'reading', tsundoku: true,
      majorCategory: base.majorCategory, minorCategories: (base.minorCategories || []).slice(), format: base.format, style: base.style,
      createdAt: Date.now() + added.length + 1, coverColorIndex: base.coverColorIndex, reviewV: BOOK_REVIEW_VERSION, plus: { series: { name, vol: v } } }, books.length, books.length + 1).book;
    books.push(nb);
    added.push(nb);
    cloudSetBook(nb);
  });
  saveBooks();
  renderSeriesRows();
  showToast(added.length ? added.length + '冊を追加して束ねました' : 'ほかの巻はもう登録されています');
  added.forEach((nb, i) => setTimeout(() => findVolumeIsbn(nb.id, name), i * 3500));
});
// 続きの巻の ISBN を、題名・巻・出版社が合うものが1つに決まるときだけ入れる（定価と表紙の手がかり）
async function findVolumeIsbn(id, name){
  const b = bookById(id);
  if(!b || b.isbn || !b.publisher) return;
  try{
    const items = await fetchNdl({ title: name, cnt: 60 });
    const vol = seriesOf(b).vol, pub = foldText(cleanPublisher(b.publisher)).str;
    const found = new Set(items.filter(i => i.paper && i.isbn && foldText(i.title).str === foldText(name).str &&
      String(i.volume || '').normalize('NFKC').replace(/[()巻第\s]/g, '') === vol && foldText(cleanPublisher(i.publisher || '')).str.includes(pub) &&
      (b.format !== 'bunko' || /文庫/.test(i.series || '')) && (b.format !== 'tankobon' || !/文庫|新書/.test(i.series || ''))).map(i => i.isbn));
    const now = bookById(id);
    if(found.size !== 1 || !now || now.isbn) return;
    now.isbn = Array.from(found)[0];
    saveBooks(); cloudSetBook(now);
    autoFillBookInfo();
  }catch(e){ console.warn('続きの巻を調べられませんでした', e); }
}
function renderFormPicks(){
  [['authorInput', 'authorPicks', frequent(books.reduce((a, b) => a.concat(authorsOf(b)), []))],
   ['publisherInput', 'publisherPicks', frequent(books.map(b => b.publisher))]].forEach(([inputId, rowId, all]) => {
    const v = $(inputId).value.trim();
    const list = all.filter(x => x !== v && (!v || x.includes(v))).slice(0, 5);
    $(rowId).innerHTML = list.map(x => pickChip('data-fill', x, x)).join('');
    $(rowId).dataset.target = inputId;
  });
  document.querySelectorAll('[data-date-picks]').forEach(row => {
    row.innerHTML = [['今日', 0], ['昨日', -1], ['おととい', -2]].map(d => pickChip('data-date', d[1], d[0])).join('');
  });
}
document.querySelector('#screenForm .form').addEventListener('click', e => {
  const t = e.target.closest('[data-fill],[data-date]'); if(!t) return;
  if(t.dataset.fill !== undefined && t.hasAttribute('data-fill')){
    $(t.parentElement.dataset.target).value = t.dataset.fill;
    renderFormPicks();
  } else {
    const input = $(t.parentElement.dataset.datePicks);
    if(input.disabled) return;
    input.value = addDays(todayStr(), Number(t.dataset.date));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }
  scheduleAutosave();
});
['authorInput', 'publisherInput'].forEach(id => $(id).addEventListener('input', renderFormPicks));
['priceFormInput', 'paidFormInput', 'pagesFormInput', 'seriesNameInput'].forEach(id => $(id).addEventListener('input', scheduleAutosave));
