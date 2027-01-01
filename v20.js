/* =========================================================
   v20（2026-12-22）見直し20項目
   ① ホーム：最近読んだ・次に読みたい等は外す（本のカードは小さめ）
   ② 本棚：状態の切り替えを常に出す／棚を分けて並べる／表紙と背表紙／並び替え追加／絞り込みを1画面に
   ③ 本の検索：題名・著者が合う本を先に
   ④ 言葉の検索：別名の見出し（パブロフの犬→条件反射）を正解に／たとえの使い方／画像の探し先を追加
   ⑤ 本の追加：探す → 今読む・積読 → きっかけ → 登録
   index.html → v2.js 〜 v19.js の後に読み込む。
========================================================= */

/* ---------- ① ホーム ---------- */
// 読書中の本は小さめのカード（大きくした版は、下までスクロールが要るので戻した）
renderHome = function(){
  const reading = currentReading();
  const today = todayStr();
  const nowCard = b => {
    const measured = speedOf(plusOf(b).sessions || []);
    const days = b.startDate ? Math.max(1, Math.round((dateToTime(today) - dateToTime(b.startDate)) / 86400000) + 1) : 0;
    const mine = activeSession && activeSession.bookId === b.id;
    return '<div class="v2-card home-now-card">' + frogPeekSVG() + '<div class="home-now">' + coverHTML(b, 'data-open="' + esc(b.id) + '"') + '<div class="home-now-info">' +
      '<div class="home-now-title" data-open="' + esc(b.id) + '">' + esc(oneLine(b.title)) + '</div><div class="v2-sub">' + esc(b.author || '') + '</div>' +
      '<div class="v2-sub" style="margin-top:8px">' + [days ? days + '日目' : '', settings.showTime && settings.showPages && measured.pages ? measured.pages + 'ページを' + durationText(measured.ms) : ''].filter(Boolean).join('・') + '</div>' + progressHTML(b) + '</div></div>' +
      '<div class="home-actions"><button type="button" class="v2-btn fill" data-start="' + esc(b.id) + '">' + (mine ? '読書中を開く' : '読書を始める') + '</button><button type="button" class="v2-btn" data-quote="' + esc(b.id) + '">＋ 引用・進み具合</button></div></div>';
  };
  const alsoRow = b => '<div class="also-row">' + coverHTML(b, 'data-top="' + esc(b.id) + '"') + '<div class="t" data-top="' + esc(b.id) + '"><b>' + esc(oneLine(b.title)) + '</b>' + progressHTML(b) + '</div>' +
    '<button type="button" class="v2-btn small fill" data-start="' + esc(b.id) + '">読む</button><button type="button" class="v2-btn small" data-quote="' + esc(b.id) + '">引用</button></div>';
  const month = totalsFor(periodRange('month', 0));
  const todays = allSessions().filter(s => s.date === today);
  const todayPages = todays.reduce((a, s) => a + sessionPages(s), 0), todayTime = todays.reduce((a, s) => a + readMs(s), 0);
  const todayText = todayPages ? todayPages + '<small>ページ</small>' + (todayTime ? ' ' + unitsHTML(todayTime) : '') : unitsHTML(todayTime);
  const week = totalsFor(periodRange('week', 0));
  const cell = (k, v, tab) => '<div class="tappable" data-goto="' + tab + '"><div class="k">' + k + '</div><div class="v num">' + v + '</div></div>';
  $('homeBody').innerHTML = (settings.room ? roomSVG() : '') +
    '<div class="v2-head home-head"><h1>いま読んでいる本</h1><span>' + mdText(today) + '</span></div>' + nudgeHTML() +
    (reading.length ? nowCard(reading[0]) + (reading.length > 1 ? '<div class="v2-card home-also">' + reading.slice(1).map(alsoRow).join('') + '</div>' : '')
      : '<div class="v2-card v2-empty">読書中の本はありません。<br>下の「＋」から本を追加するか、本棚の「積読」から始めましょう。</div>') +
    '<div class="bank home-bank" data-color="' + esc(settings.bank) + '">' +
      '<div class="home-bank-top tappable" data-goto="bank"><div class="k">今月の読書資産</div><div class="bal">' + num(month.money) + '<small>円</small></div>' +
      '<div class="sub">これまで ' + yen(balanceNow()) + '　通帳 ›</div></div>' +
      '<div class="home-bank-row">' +
      (settings.showTime ? cell('今日の記録', todayText, 'calendar') : cell('今週の読了', week.count + '<small>冊</small>', 'summary')) +
      cell('今月の読了', month.count + '<small>冊</small>', 'summary') + '</div></div>' +
    waitingImpressionHTML() + phaseListHTML() + inboxHTML();
};

/* ---------- ②③ 本棚 ---------- */
SORT_OPTIONS.push(['author', '著者順'], ['title', '題名順'], ['genre', 'ジャンル順'], ['added', '登録した順']);
let shelfNoMemo = false;
NO_PICK.nomemo = false;
const v2ShelfFilterV19 = v2ShelfFilter;
v2ShelfFilter = function(b){ return v2ShelfFilterV19(b) && (!shelfNoMemo || memoMissing(b)); };
const setPickV19 = setPick;
setPick = function(f){ setPickV19(f); if('nomemo' in f) shelfNoMemo = f.nomemo; };
const pickedListV19 = pickedList;
pickedList = function(){
  const out = pickedListV19();
  if(shelfNoMemo) out.push(['付箋がない本', { nomemo: false }]);
  return out;
};
const resetShelfFiltersV19 = resetShelfFilters;
resetShelfFilters = function(){ shelfNoMemo = false; resetShelfFiltersV19(); };

const authorKey = b => (authorsOf(b)[0] || '') || '￿';
const searchRank = b => {
  const q = foldText(searchQuery).str, title = foldText(b.title).str;
  if(!q) return 0;
  const terms = preparePhraseQuery(searchQuery).terms.map(f => f.str);
  if(title === q) return 0;
  if(terms.every(t => title.includes(t))) return 1;
  const both = title + ' ' + foldText(b.author).str;
  return terms.every(t => both.includes(t)) ? 2 : 3;
};
const sortBooksV19 = sortBooks;
sortBooks = function(list){
  if(searchQuery.trim()) return sortBooksV19(list).sort((a, c) => searchRank(a) - searchRank(c));
  if(sortOrder === 'author') return list.slice().sort((a, c) => authorKey(a).localeCompare(authorKey(c), 'ja') || oneLine(a.title).localeCompare(oneLine(c.title), 'ja'));
  if(sortOrder === 'title') return list.slice().sort((a, c) => oneLine(a.title).localeCompare(oneLine(c.title), 'ja'));
  if(sortOrder === 'added') return list.slice().sort((a, c) => (c.createdAt || 0) - (a.createdAt || 0));
  return sortBooksV19(list);
};

// 本棚の表紙の上は ★ としおり紐だけ
buildCoverBadgesHTML = function(b){
  const rating = b.status === 'done' && b.rating > 0 ? '<div class="book-rating-mini"><span class="s">★</span> ' + b.rating.toFixed(1) + '</div>' : '';
  const mark = (b.status === 'reading' || b.status === 'stay')
    ? '<svg class="book-ribbon" viewBox="0 0 11 26" aria-hidden="true"><path d="M1 -1V24.5L5.5 20.5L10 24.5V-1" fill="' + statusColorMap[b.status] + '" stroke="rgba(251,248,241,.9)" stroke-width="1"/></svg>' : '';
  return mark + rating;
};

// 1冊、または束ねたシリーズを1つの単位にする（評価はシリーズの平均で並べる）
function shelfUnits(list){
  const groups = new Map(), out = [];
  list.forEach(b => {
    const k = selectMode || settings.shelfView === 'spine' ? '' : seriesKey(b);
    if(!k){ out.push({ books: [b] }); return; }
    if(!groups.has(k)){ const u = { key: k, books: [] }; groups.set(k, u); out.push(u); }
    groups.get(k).books.push(b);
  });
  out.forEach(u => {
    if(u.books.length < 2) u.key = '';
    else u.books.sort((a, c) => volOrder(seriesOf(a).vol) - volOrder(seriesOf(c).vol));
    const rated = u.books.filter(b => ratingOf(b) > 0);
    u.rating = rated.length ? rated.reduce((n, b) => n + ratingOf(b), 0) / rated.length : 0;
    u.head = u.books.slice().sort((a, c) => statusRank(a) - statusRank(c) || sortTimeOf(c) - sortTimeOf(a))[0];
  });
  return out;
}
// どの棚に置くか：[並び順, 棚の名前]
function shelfOf(u){
  const b = u.head;
  if(['author', 'title', 'added'].includes(sortOrder)) return [0, ''];
  if(sortOrder === 'genre'){
    const i = categories.findIndex(c => c.id === b.majorCategory);
    return i >= 0 ? [i, categories[i].label] : [999, '分類なし'];
  }
  const tail = { reading: '読書中', stay: 'ひと休み', tsundoku: '積読', stop: '途中でやめた' };
  if(sortOrder === 'rating-desc' || sortOrder === 'rating-asc'){
    if(b.status !== 'done') return [{ reading: 101, stay: 102, tsundoku: 103, stop: 104 }[shelfStatusOf(b)], tail[shelfStatusOf(b)]];
    if(!u.rating) return [100, '評価なし'];
    const step = Math.floor(u.rating * 2) / 2;
    return [sortOrder === 'rating-desc' ? 10 - step : step, '★' + step];
  }
  if(b.status === 'reading') return [-1e9, '読書中'];
  if(b.status !== 'done') return [{ stay: 1e9, tsundoku: 2e9, stop: 3e9 }[shelfStatusOf(b)], tail[shelfStatusOf(b)]];
  const ym = (b.endDate || '').slice(0, 7);
  if(!ym) return [5e8, '読了日なし'];
  const n = Number(ym.replace('-', ''));
  return [sortOrder === 'oldest' ? n : -n, ym.slice(0, 4) + '年' + Number(ym.slice(5)) + '月に読了'];
}
function spineHTML(b){
  const pages = plusOf(b).totalPages || 250;
  const w = Math.max(26, Math.min(46, Math.round(18 + pages / 18)));
  const seed = Array.from(String(b.id)).reduce((n, c) => n + c.charCodeAt(0), 0);
  const h = 150 + seed % 26;
  return '<button type="button" class="v20-spine" data-spine="' + esc(b.id) + '" style="width:' + w + 'px;height:' + h + 'px;margin-top:' + (180 - h) + 'px;background-color:' + genreColor(b.majorCategory) + '">' +
    '<span>' + esc(oneLine(b.title)) + '</span>' + (ratingOf(b) ? '<i>★' + ratingOf(b) + '</i>' : b.status === 'reading' ? '<i>読中</i>' : '') + '</button>';
}
// 棚の区切りで段を改めない（途中に空きができないように、全部の本を続けて並べる）。
// 区切りは、そのまとまりの最初の本の棚板に小さな札で示す
function drawShelves(list){
  const wrap = $('shelfWrap');
  const units = shelfUnits(list);
  const shelves = new Map();
  units.forEach(u => {
    const [order, name] = shelfOf(u);
    if(!shelves.has(name)) shelves.set(name, { order, name, units: [] });
    shelves.get(name).units.push(u);
  });
  const ordered = [];
  Array.from(shelves.values()).sort((a, c) => a.order - c.order).forEach(s => {
    if(sortOrder === 'rating-desc') s.units.sort((a, c) => c.rating - a.rating);
    if(sortOrder === 'rating-asc') s.units.sort((a, c) => a.rating - c.rating);
    const name = s.name.replace(/^20(\d\d)年(\d+)月に読了$/, '$1年$2月');
    s.units.forEach((u, i) => ordered.push({ u, tag: i ? '' : name }));
  });
  const tagHTML = tag => '<span class="v20-tag">' + esc(tag) + '</span>';
  wrap.innerHTML = '';
  if(settings.shelfView === 'spine' && !selectMode){
    const row = document.createElement('div');
    row.className = 'v20-spines';
    row.innerHTML = ordered.map(({ u, tag }) => u.books.map((b, i) => {
      const html = spineHTML(b);
      return tag && !i ? html.replace('class="v20-spine"', 'class="v20-spine tagged"').replace('</button>', tagHTML(tag) + '</button>') : html;
    }).join('')).join('');
    wrap.appendChild(row);
    return;
  }
  const grid = document.createElement('div');
  grid.className = 'shelf-grid';
  ordered.forEach(({ u, tag }) => {
    const card = u.key ? buildSeriesCard(u.key, u.books) : buildBookCard(u.books[0]);
    const board = card.querySelector('.shelf-board');
    if(tag && board) board.insertAdjacentHTML('beforeend', tagHTML(tag));
    grid.appendChild(card);
  });
  fillShelfRow(grid);
  wrap.appendChild(grid);
}
$('shelfWrap').addEventListener('click', e => {
  const s = e.target.closest('[data-spine]');
  if(s){ e.stopPropagation(); openDetail(s.dataset.spine); }
});

const renderListV19 = renderList;
renderList = function(){
  renderListV19.apply(this, arguments);
  const wrap = $('shelfWrap');
  if(searchQuery.trim()){
    // 題名・著者が合う本があれば、付箋・メモの中より上に出す
    const phrase = wrap.firstElementChild;
    const head = wrap.querySelector('.shelf-subhead'), grid = wrap.querySelector('.shelf-grid');
    if(phrase && head && grid && phrase !== head && books.some(b => searchRank(b) < 3 && bookPassesFilters(b))){
      wrap.insertBefore(head, phrase);
      wrap.insertBefore(grid, phrase);
    }
    return;
  }
  const list = sortBooks(books.filter(bookPassesFilters));
  if(list.length) drawShelves(list);
  else if(!books.length) wrap.innerHTML = '<div class="empty-state">本がまだありません。<br>下の「＋」→「本を追加」から登録できます。</div>';
};

// 状態の切り替えは常に出す
v2RenderShelfTabs = function(){
  renderShelfBank();
  const picked = pickedList();
  const tab = (key, label) => '<button type="button" data-st="' + key + '" class="' + ((statusFilter || '') === key ? 'on' : '') + '">' + label +
    (key ? '<small>' + books.filter(b => shelfStatusOf(b) === key).length + '</small>' : '') + '</button>';
  $('shelfTabs').innerHTML = tab('', 'すべて') + tab('reading', '読書中') + tab('tsundoku', '積読') + tab('done', '読了') + tab('stay', 'ひと休み') + (statusFilter === 'stop' || books.some(b => shelfStatusOf(b) === 'stop') ? tab('stop', '途中でやめた') : '') +
    (shelfAuthor ? '<button type="button" data-author-off class="on">著者：' + esc(shelfAuthor) + ' ×</button>' : '');
  let bar = $('v20Bar');
  if(!bar){
    bar = document.createElement('div');
    bar.id = 'v20Bar';
    $('listHeader').appendChild(bar);
    bar.addEventListener('click', e => {
      const v = e.target.closest('[data-view]');
      if(v){ settings.shelfView = v.dataset.view; saveSettings(); renderList(); return; }
      if(e.target.closest('[data-panel]')){
        panelOpen = !panelOpen;
        if(panelOpen) $('screenList').scrollTop = 0;
        renderList();
      }
    });
  }
  const spine = settings.shelfView === 'spine';
  bar.innerHTML = '<button type="button" data-panel class="' + (picked.length || panelOpen ? 'on' : '') + '">絞り込み・並び替え' + (picked.length ? ' ' + picked.length : '') + (panelOpen ? ' ▴' : ' ▾') + '</button>' +
    '<div class="v20-view"><button type="button" data-view="cover" class="' + (spine ? '' : 'on') + '">表紙</button><button type="button" data-view="spine" class="' + (spine ? 'on' : '') + '">背表紙</button></div>';
  $('shelfPanel').hidden = !panelOpen;
  if(panelOpen) renderDrill();
  const box = $('shelfPicked');
  const active = activePicks().filter(p => p[1]);
  box.hidden = panelOpen || !active.length;
  box.innerHTML = box.hidden ? '' : active.map(p => '<button type="button" class="drill-chip on" data-drop="' + activePicks().findIndex(x => x[0] === p[0]) + '">' + esc(p[0]) + ' ×</button>').join('') +
    '<button type="button" class="drill-chip" data-clear>すべて解除</button>';
};
$('shelfTabs').addEventListener('click', e => {
  const t = e.target.closest('[data-st]');
  if(!t) return;
  e.stopPropagation();
  statusFilter = t.dataset.st || null;
  renderList();
}, true);
// 冊数は「付箋がない本」も効かせて数える
const shelfBaseV19 = shelfBase;
shelfBase = function(){ const list = shelfBaseV19(); return shelfNoMemo ? list.filter(memoMissing) : list; };
const renderDrillV19 = renderDrill;
renderDrill = function(){
  moreOpen = true;
  renderDrillV19();
  const box = $('shelfMoreBox');
  const more = box.querySelector('[data-more2]');
  if(more) more.remove();
  box.insertAdjacentHTML('afterbegin', '<div class="panel-label">並び順</div><div class="drill-row">' +
    SORT_OPTIONS.map(o => '<button type="button" class="drill-chip' + (sortOrder === o[0] ? ' on' : '') + '" data-sort="' + o[0] + '">' + o[1] + '</button>').join('') + '</div>');
  const done = box.querySelector('[data-close]');
  if(done) done.insertAdjacentHTML('beforebegin', '<div class="drill-row"><small>メモ</small><button type="button" class="drill-chip' + (shelfNoMemo ? ' on' : '') + '" data-nomemo>読了で付箋がない本<span class="n">' + shelfBaseV19().filter(b => memoMissing(b) && matchesPick(b, currentPick())).length + '</span></button></div>');
};
$('shelfMoreBox').addEventListener('click', e => {
  const s = e.target.closest('[data-sort]'), m = e.target.closest('[data-nomemo]');
  if(!s && !m) return;
  e.stopPropagation();
  if(s){ sortOrder = s.dataset.sort; saveSortOrder(); } else shelfNoMemo = !shelfNoMemo;
  renderList();
}, true);

/* ---------- ④ 言葉の検索 ---------- */
const isNetDict = e => e.src === 'nico' || e.src === 'pixiv';
// 「（パブロフの犬 から転送）」のような別名の見出し
function isAlias(e, word){
  const text = String(e.text || '');
  const m = /[（(]([^（()）\n]{1,40}?)\s*から転送[）)]/.exec(text);
  if(m && lkFold(m[1]) === lkFold(word)) return true;
  return e.src === 'wikipedia' && word.length >= 4 && text.includes(word);
}
const headSame = (e, word) => headWords(e.head).some(h => lkFold(h) === lkFold(word));
const scoreEntryV19b = scoreEntry2;
scoreEntry2 = function(e, word, ctx, entries){
  let s = scoreEntryV19b(e, word, ctx, entries);
  if(!headSame(e, word) && isAlias(e, word)) s += 55;
  // ネットの辞典は、ちゃんとした辞書・事典に説明があるときは最後
  if(isNetDict(e) && (entries || []).some(x => !isNetDict(x) && (headSame(x, word) || isAlias(x, word)))) s -= 40;
  if(e.src === 'nico') s -= 2;
  return s;
};
const wikiStrictV19 = wikiMeaningStrict;
wikiMeaningStrict = async function(word){
  const r = await wikiStrictV19(word);
  if(r.text || word.length < 4) return r;
  const j = await wikiJSON('ja.wikipedia.org', 'action=query&prop=extracts|pageprops&ppprop=disambiguation&explaintext=1&exintro=1&redirects=1&titles=' + encodeURIComponent(word));
  const p = Object.values((j.query || {}).pages || {})[0] || {};
  const text = (p.extract || '').trim();
  if((j.query || {}).redirects && text.includes(word) && !(p.pageprops && 'disambiguation' in p.pageprops)) return { title: p.title, text, others: [] };
  return r;
};
// 前の点数で控えた結果は一度だけ捨てる
try{
  if(!localStorage.getItem('reading-log-look-v20')){
    localStorage.removeItem('reading-log-look-cache');
    localStorage.setItem('reading-log-look-v20', '1');
  }
}catch(_){}

// 辞書の説明の中から「たとえ」として書いてある文を抜き出す
const composeLookV19 = composeLook;
composeLook = function(word){
  const c = composeLookV19.apply(this, arguments);
  if(!c.best) return c;
  const seen = [];
  const dict = arguments[1] || [], wiki = arguments[2];
  const all = dict.concat(wiki && wiki.text ? [{ src: 'wikipedia', head: wiki.title, text: wiki.text }] : []);
  all.filter(e => headSame(e, word) || isAlias(e, word)).forEach(e => {
    noRuby(tidyText(e.text)).split(/[。\n]/).map(x => x.trim()).forEach(x => {
      if(seen.length < 3 && x.length >= 10 && x.length <= 160 && /たとえ(?!ば)|喩え|譬え|比喩(として|的)|転じて/.test(x) && !/もしかして|⇒|→/.test(x) && !seen.includes(x)) seen.push(x);
    });
  });
  if(seen.length){
    const box = '<div class="look-card v20-tatoe"><small>たとえとしての使い方（辞書から）</small>' + seen.map(x => '<p>' + esc(x) + '。</p>').join('') + '</div>';
    const at = c.html.indexOf('<details class="look-more">');
    c.html = at >= 0 ? c.html.slice(0, at) + box + c.html.slice(at) : c.html + box;
  }
  return c;
};

// 画像：記事の中の図 → 英語の名前で Openverse → ウィキペディア・コモンズの検索
const ICON_FILE = /Disambig|OOjs|Commons-logo|Question book|Folder|Ambox|Edit-clear|Symbol|Wiki|Flag of|Crystal|Nuvola|Portal|Padlock|Stub|^(?:ファイル|File):P [a-z]|Magnify|Sound-icon|Red pog/i;
async function articleImages(host, title){
  const j = await wikiJSON(host, 'action=query&redirects=1&generator=images&gimlimit=30&prop=imageinfo&iiprop=url&iiurlwidth=320&titles=' + encodeURIComponent(title));
  return Object.values((j.query || {}).pages || {}).map(p => {
    const i = (p.imageinfo || [])[0];
    if(!i || !i.thumburl || ICON_FILE.test(p.title) || !/\.(jpe?g|png|gif|webp|svg)$/i.test(p.title)) return null;
    return { src: i.thumburl, title: p.title.replace(/^(?:ファイル|File):|\.[a-z]+$/gi, ''), url: i.descriptionurl || i.url };
  }).filter(Boolean);
}
async function openverseImages(q){
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 8000);
  try{
    const res = await fetch('https://api.openverse.org/v1/images/?page_size=10&q=' + encodeURIComponent(q), { signal: ctl.signal });
    if(!res.ok) return [];
    return ((await res.json()).results || []).map(r => ({ src: r.url, title: r.title || q, url: r.foreign_landing_url || r.url }));
  } catch(_) { return []; } finally { clearTimeout(timer); }
}
// 英語の言い方：AIのキーがあればAIに、なければウィキデータから
async function englishName(word){
  if(readOcrKey()){
    try{
      const body = { contents: [{ role: 'user', parts: [{ text: '次の言葉を画像検索するための英語の言い方を、英語だけで1つ返して：' + word }] }], generationConfig: { maxOutputTokens: 512 } };
      const r = await postGemini(ocrModelsForToday()[0], body, { cancelled: false, abort: null });
      const parts = ((((r.data || {}).candidates || [])[0] || {}).content || {}).parts || [];
      const t = parts.filter(x => x.text && !x.thought).map(x => x.text).join('').trim().split('\n')[0].replace(/["*]/g, '');
      if(r.status === 200 && /^[A-Za-z0-9 '’().-]{2,60}$/.test(t)) return t;
    } catch(_) {}
  }
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 6000);
  try{
    const j = await (await fetch('https://www.wikidata.org/w/api.php?action=wbsearchentities&format=json&origin=*&type=item&limit=1&language=ja&uselang=en&search=' + encodeURIComponent(word), { signal: ctl.signal })).json();
    const label = (((j.search || [])[0]) || {}).label || '';
    return /^[A-Za-z0-9 '’().-]+$/.test(label) ? label : '';
  } catch(_) { return ''; } finally { clearTimeout(timer); }
}
lookImages = async function(word){
  const chunks = (word.match(/[ァ-ヶー]{2,}|[一-龠]+/g) || [word]).flatMap(c => /^[一-龠]{3,}$/.test(c) ? Array.from({ length: c.length - 1 }, (_, i) => c.slice(i, i + 2)) : [c]);
  const info = async titles => {
    const j = await wikiJSON('ja.wikipedia.org', 'action=query&redirects=1&prop=extracts|langlinks|pageimages&exintro=1&explaintext=1&exlimit=20&lllang=en&lllimit=50&piprop=thumbnail&pithumbsize=320&pilimit=50&titles=' + encodeURIComponent(titles.join('|')));
    return Object.values((j.query || {}).pages || {}).filter(p => p.pageid);
  };
  const search = async q => (((await wikiJSON('ja.wikipedia.org', 'action=query&list=search&srlimit=6&srsearch=' + encodeURIComponent(q))).query || {}).search || []).map(x => x.title);
  // 記事を決める：見出し（転送を含む）。無ければ、調べた言葉の部分がいちばん多く出てくる記事
  const [direct, s1, s2] = await Promise.all([info([word]), search(word), chunks[0] !== word ? search(chunks[0]) : []]);
  const titles = Array.from(new Set(s1.concat(s2))).slice(0, 12);
  const near = titles.length ? await info(titles) : [];
  const score = p => chunks.reduce((n, c) => n + (p.title.includes(c) ? 2 : (p.extract || '').includes(c) ? 1 : 0), 0);
  const main = direct[0] || near.slice().sort((a, c) => score(c) - score(a)).find(p => score(p) >= Math.min(3, chunks.length + 1));
  const link = p => (((p && p.langlinks) || [])[0] || {})['*'] || '';
  const enName = await englishName(word) || link(main).split('#')[0];
  const [inArticle, open, cm] = await Promise.all([
    main ? articleImages('ja.wikipedia.org', main.title) : [],
    enName ? openverseImages(enName) : [],
    wikiJSON('commons.wikimedia.org', 'action=query&generator=search&gsrnamespace=6&gsrlimit=8&prop=imageinfo&iiprop=url&iiurlwidth=320&gsrsearch=' + encodeURIComponent(enName || word))
  ]);
  const out = [];
  const thumb = p => { if(p && p.thumbnail) out.push({ src: p.thumbnail.source, title: p.title, url: 'https://ja.wikipedia.org/wiki/' + encodeURIComponent(p.title) }); };
  thumb(main);
  out.push(...inArticle.slice(0, 8));
  near.filter(p => p.title.includes(chunks[0])).forEach(thumb);
  out.push(...open.slice(0, 9));
  Object.values((cm.query || {}).pages || {}).forEach(x => {
    const i = (x.imageinfo || [])[0];
    if(i && i.thumburl && /\.(jpe?g|png|gif|webp|svg)$/i.test(x.title)) out.push({ src: i.thumburl, title: x.title.replace(/^File:|\.[a-z]+$/gi, ''), url: i.descriptionurl || i.url });
  });
  const seen = new Set();
  return out.filter(x => { const k = x.title.toLowerCase(); if(seen.has(k)) return false; seen.add(k); return true; }).slice(0, 18);
};
// 開けなかった画像は一覧から外す
document.addEventListener('error', e => {
  const img = e.target;
  if(img && img.tagName === 'IMG' && img.closest('.look-imgs')) img.closest('a').remove();
}, true);
const lookHeadHTMLV19 = lookHeadHTML;
lookHeadHTML = function(word){
  const html = lookHeadHTMLV19(word);
  if(ui.lookTab !== 'img') return html;
  return html.replace(/<div class="look-links top">[\s\S]*<\/div>$/, '') +
    '<a class="v2-btn fill wide lk-google v20-gimg" href="' + esc(googleURL(word, true)) + '" target="_blank" rel="noopener">Google画像で「' + esc(word) + '」を見る</a>';
};

/* ---------- ⑤ 本の追加：探す → 今読む・積読 → きっかけ → 登録 ---------- */
let v20Adding = false;
(function(){
  const form = document.querySelector('#screenForm .form');
  const basic = $('titleInput').closest('.section');
  const kk = $('kikkakeFold').closest('.section');
  const step = document.createElement('div');
  step.className = 'section v20-add-only v20-keep';
  step.id = 'v20Step';
  step.innerHTML = '<div class="section-label"><span class="txt">② この本をどうする？</span></div>' +
    '<div class="v20-choice"><button type="button" data-add="reading">今読む</button><button type="button" data-add="tsundoku">積読（あとで）</button><button type="button" data-add="done">読み終えた</button></div>';
  basic.after(step);
  const hints = document.createElement('div');
  hints.className = 'v14-kk-hints v20-add-only';
  hints.innerHTML = KIKKAKE_HINTS.map(h => '<button type="button" class="v2-chip" data-kk="' + esc(h) + '">' + esc(h) + '</button>').join('');
  $('kikkakeInput').before(hints);
  const go = document.createElement('div');
  go.className = 'v20-add-only v20-keep v20-go';
  go.innerHTML = '<button type="button" class="v2-btn fill" id="v20Register">今読む本に登録する</button>';
  form.appendChild(go);
  [$('v12AutoFold'), basic, kk].forEach(x => x && x.classList.add('v20-keep'));

  const pick = status => {
    step.querySelectorAll('[data-add]').forEach(b => b.classList.toggle('on', b.dataset.add === status));
    document.querySelector('#statusRow [data-status="' + status + '"]').click();
    if(status === 'tsundoku') $('startDateInput').value = '';
    else if(!$('startDateInput').value) $('startDateInput').value = todayStr();
    $('v20Register').textContent = status === 'reading' ? '今読む本に登録する' : '積読に登録する';
    kk.classList.toggle('v20-off', status !== 'reading');
  };
  step.addEventListener('click', e => {
    const b = e.target.closest('[data-add]');
    if(!b) return;
    // 読み終えた本は、感想や評価も書くので全部の欄を出す
    if(b.dataset.add === 'done'){ pick('done'); leave(); $('screenForm').scrollTop = 0; showToast('全部の欄を出しました。評価や感想も書けます'); startAutosaveSession(); lastAutosavedJSON = ''; scheduleAutosave(); return; }
    pick(b.dataset.add);
  });
  hints.addEventListener('click', e => {
    const c = e.target.closest('[data-kk]');
    if(!c) return;
    const t = $('kikkakeInput');
    t.value = t.value.trim() ? t.value.replace(/\s*$/, '') + '。' + c.dataset.kk : c.dataset.kk;
  });
  function foldTitle(t){ const s = document.querySelector('#v12AutoFold summary span'); if(s) s.textContent = t; }
  function leave(){
    v20Adding = false;
    $('screenForm').classList.remove('v20-add');
    foldTitle('自動入力・表紙');
    kk.classList.remove('v20-off');
  }
  $('v20Register').addEventListener('click', () => {
    if(!$('titleInput').value.trim()){ showToast('先に、本を探すか題名を入れてください'); $('titleInput').focus(); return; }
    if(!validateDates()) return;
    const data = collectFormData();
    clearTimeout(autosaveTimer);
    const saved = commitFormData(data);
    lastAutosavedJSON = JSON.stringify(data);
    leave();
    afterRegister(saved);
    if(saved.status === 'reading'){
      settings.homeFirst = saved.id; saveSettings();
      resetShelfFilters(); goHome();
      showToast('『' + oneLine(saved.title) + '』を今読む本に登録しました');
    } else {
      resetShelfFilters(); statusFilter = 'tsundoku'; goToList();
      showToast('積読に登録しました');
    }
  });

  const openFormNewV19 = openFormNew;
  openFormNew = function(){
    v20Adding = true;
    openFormNewV19.apply(this, arguments);
    $('screenForm').classList.add('v20-add');
    $('formHeading').textContent = '本を追加';
    foldTitle('① 本を探す');
    $('autosaveStatus').textContent = '';
    $('kikkakeFold').open = true;
    pick('reading');
    $('screenForm').scrollTop = 0;
  };
  const openFormEditV19 = openFormEdit;
  openFormEdit = function(){ leave(); return openFormEditV19.apply(this, arguments); };
  const autosaveNowV19 = autosaveNow;
  autosaveNow = function(){ if(!v20Adding) autosaveNowV19(); };
  const formBackV19 = formBack;
  formBack = function(){
    if(!v20Adding) return formBackV19();
    if($('titleInput').value.trim() && !confirm('登録せずに戻りますか？')) return;
    clearTimeout(autosaveTimer);
    leave();
    goToList();
  };
})();

/* ---------- ⑥ 本の画面：状態に合うボタンを1つ主役に ---------- */
const renderDetailBodyV19 = renderDetailBody;
renderDetailBody = function(b){
  const r = renderDetailBodyV19.apply(this, arguments);
  const btn = $('detailReadBtn');
  btn.textContent = b.status === 'done' ? '読み返す' : b.status === 'reading' ? '読む' : '読み始める';
  btn.classList.toggle('secondary', b.status === 'done');
  const now = document.querySelector('#detailBody .now-read');
  if(now){ now.classList.remove('fill'); now.textContent = '今読む本にする（読むのはあとで）'; }
  return r;
};

if($('screenHome').classList.contains('active')) renderHome();
if($('screenList').classList.contains('active')) renderList();
