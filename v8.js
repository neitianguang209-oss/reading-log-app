/* =========================================================
   v8（2026-12-03）：
   ① 読書の開始前の画面を一画面に（開始ボタンを上に、手で書く欄は開いたときだけ）。手で書く時間は秒まで
   ② ページの欄に「何ページ目（位置）」か「何ページ読んだ（量）」かを書き添える。「最後まで」ボタン
   ③ 積読・ステイの本を、その場で「今読む本」に。本の画面の「メモ」ボタンはやめる（編集で足りる）
   ④ 上下巻：上の巻を読み終えたら下の巻へ続けて。感想と評価は最後の巻にまとめる
   ⑤ メモ・付箋に「何行目あたりか」を残せる
   ⑥ 調べもの：検索の言葉を整える（「とは」＋本の分野）・ウィキペディアを先に・画像も同じ画面で・用語集
   ⑦ 編集画面の「金額・ページ数」「分類」は押したときだけ開く
   ⑧ 通帳に「売却候補」、まとめに「1年の推移」、本棚に「付箋なし」の印
   index.html → v2.js 〜 v7.js の後に読み込む。
========================================================= */

/* ---------- ① 開始前の画面 ---------- */
const renderReadingV7 = renderReading;
renderReading = function(){
  renderReadingV7();
  const el = $('readingOverlay');
  const s = activeSession;
  const ready = !!(s && ui.readingOpen && !s.start && !s.lookingAt);
  el.classList.toggle('ready', ready);
  relabelPages(el);
  if(!ready) return;
  const box = el.querySelector('.direct-box'), btns = el.querySelector('.reading-btns');
  if(!box || !btns) return;
  // 秒の欄
  const minLabel = box.querySelector('#directMin') && box.querySelector('#directMin').closest('label');
  if(minLabel) minLabel.insertAdjacentHTML('afterend', '<label><input class="v2-input" id="directSec" type="number" inputmode="numeric" min="0" max="59" placeholder="秒" value="' + esc(ui.directSec || '') + '" aria-label="読んだ秒数">秒</label>');
  // ページ：前回までのページ（開始）と今のページ（終了）を並べ、差（今回読んだ量）を出す。＋ボタンつき
  const pages = box.querySelector('#directPages');
  if(pages){
    const row = pages.closest('.direct-row'), pl = pages.closest('label');
    if(pl) pl.remove();
    const bk = bookById(s.bookId);
    const day = ui.directDay || todayStr();
    const at = day === todayStr() ? Date.now() : new Date(day + 'T12:00:00').getTime();
    const from = ui.directFrom != null ? ui.directFrom : (bk ? pageAt(bk, at) || '' : '');
    const to = ui.directTo != null ? ui.directTo : '';
    const pg = document.createElement('div');
    pg.className = 'direct-pg';
    pg.innerHTML = '<div class="two-col"><div><label class="v2-label" for="directFrom">前回までのページ<small class="page-note">開始位置</small></label><input class="v2-input" id="directFrom" type="number" inputmode="numeric" min="0" placeholder="—" value="' + esc(from) + '"></div>' +
      '<div><label class="v2-label" for="directTo">今のページ<small class="page-note">終了位置</small></label><input class="v2-input" id="directTo" type="number" inputmode="numeric" min="0" placeholder="—" data-base="' + esc(from || 0) + '" value="' + esc(to) + '"></div></div>' +
      pageStepHTMLV7('directTo') + '<div class="v2-sub speed-preview" id="directDiff"></div>';
    row.after(pg);
    bindPageStep(pg);
    showDirectDiff();
  }
  const save = box.querySelector('#directSave');
  if(save) save.textContent = 'この時間を記録する';
  const title = box.querySelector('.direct-title');
  if(title) title.remove();
  const fold = document.createElement('details');
  fold.className = 'direct-fold';
  fold.open = !!ui.directOpen;
  fold.innerHTML = '<summary>タイマーを使わず、読んだ時間を書く</summary>';
  fold.addEventListener('toggle', () => { ui.directOpen = fold.open; });
  btns.after(fold);
  fold.appendChild(box);
};
function showDirectDiff(){
  const f = $('directFrom'), t = $('directTo'), d = $('directDiff');
  if(!f || !t || !d) return;
  const a = parseInt(f.value, 10), b = parseInt(t.value, 10);
  t.dataset.base = f.value || 0;
  d.textContent = !(b >= 0) || isNaN(b) ? '今のページを入れると、今回読んだページ数が出ます'
    : isNaN(a) ? 'p.' + b + 'まで（開始ページが空です）'
    : b < a ? '今のページが、前回までのページより前になっています'
    : 'p.' + a + ' → p.' + b + '　＝　' + (b - a) + 'ページ読んだ';
}
$('readingOverlay').addEventListener('input', e => {
  if(e.target.id === 'directSec') ui.directSec = e.target.value;
  else if(e.target.id === 'directFrom'){ ui.directFrom = e.target.value; showDirectDiff(); }
  else if(e.target.id === 'directTo'){ ui.directTo = e.target.value; showDirectDiff(); }
});
// 保存は秒も足して（v7 の保存より先に受け取る）
$('readingOverlay').addEventListener('click', e => {
  if(!e.target.closest('#directSave')) return;
  e.stopPropagation(); e.preventDefault();
  const s = activeSession, b = s && bookById(s.bookId);
  if(!b){ showToast('本が見つかりません'); return; }
  const min = Math.max(0, parseInt(ui.directMin, 10) || 0), sec = Math.max(0, parseInt(ui.directSec, 10) || 0);
  const ms = (min * 60 + sec) * 1000;
  if(!(ms > 0)){ showToast('分か秒を入れてください'); $('directMin').focus(); return; }
  const day = ui.directDay || todayStr();
  const start = day === todayStr() ? Math.max(new Date(day + 'T00:00:00').getTime(), Date.now() - ms) : new Date(day + 'T12:00:00').getTime();
  const toP = parseInt(ui.directTo, 10) || 0;
  const fromP = ui.directFrom != null && ui.directFrom !== '' ? parseInt(ui.directFrom, 10) || 0 : (pageAt(b, start) || 0);
  if(toP && toP < fromP){ showToast('今のページが、前回までのページより前です'); $('directTo').focus(); return; }
  const n = toP > fromP ? toP - fromP : 0;
  const from = n ? fromP : null;
  const rec = { id: newId('s'), start, end: start + ms, elapsed: ms, paused: 0, startPage: from, endPage: n ? toP : null, manual: true };
  updateBook(b.id, (plus, book) => {
    if(n) followPage(plus, null, rec);
    plus.sessions = (plus.sessions || []).concat(rec).sort((a, c) => a.start - c.start);
    if(book.status === 'tsundoku' || book.status === 'stay'){ book.status = 'reading'; if(!book.startDate) book.startDate = day; }
  });
  ui.directMin = ui.directSec = ui.directPages = ui.directDay = '';
  ui.directFrom = ui.directTo = null;
  ui.directOpen = false;
  endSession(); refreshActive();
  showToast(mdText(day) + '　『' + oneLine(b.title) + '』' + durationText(ms) + 'を記録しました');
}, true);

/* ---------- ② ページの欄の書き添え・「最後まで」 ---------- */
const PAGE_NOTES = [
  [/^読み始めたページ$/, '何ページ目から（位置）'],
  [/^今のページ/, '何ページ目まで（位置）'],
  [/^読んだページ数/, '今回読んだ量'],
  [/^どこから$/, '何ページ目から'],
  [/^どこまで$/, '何ページ目まで'],
  [/^ページ$/, '何ページ目か（位置）']
];
function relabelPages(root){
  root.querySelectorAll('label.v2-label, .read-page > label').forEach(l => {
    if(l.dataset.noted) return;
    const t = l.textContent.trim();
    const hit = PAGE_NOTES.find(x => x[0].test(t));
    if(!hit) return;
    l.dataset.noted = '1';
    if(/^読んだページ数（打つと/.test(t)) l.textContent = '読んだページ数';
    l.insertAdjacentHTML('beforeend', '<small class="page-note">' + hit[1] + '</small>');
  });
}
let sheetCtx = null;   // いま開いているシートが何か（保存の前処理に使う）
const openSheetV7 = openSheet;
openSheet = function(title, html){
  sheetCtx = null;
  const el = openSheetV7(title, html);
  relabelPages(el);
  return el;
};
const pageStepHTMLV7 = pageStepHTML;
pageStepHTML = function(inputId){
  return pageStepHTMLV7(inputId) + '<div class="page-steps end"><button type="button" class="v2-chip" data-end-for="' + inputId + '">最後まで読んだ</button></div>';
};
document.addEventListener('click', e => {
  const btn = e.target.closest('[data-end-for]');
  if(!btn) return;
  const root = btn.closest('.v2-sheet-body, #v2SheetBody, .reading-overlay') || document;
  const pick = root.querySelector('#qpBook, #quoteBook, #endBook');
  const b = bookById(pick && pick.value) || (activeSession && bookById(activeSession.bookId)) || bookById(currentDetailId);
  const typed = root.querySelector('#endTotal') ? pageNum(root.querySelector('#endTotal').value) : null;
  const total = typed || (b && plusOf(b).totalPages) || null;
  if(!total){
    showToast('全ページ数がまだ入っていません');
    const t = root.querySelector('#endTotal');
    if(t) t.focus();
    return;
  }
  const id = btn.dataset.endFor;
  // 「読んだ量」の欄なら、終わりの位置の欄を最後のページにする
  const target = id === 'qpCount' ? root.querySelector('#qpEnd') : root.querySelector('#' + id);
  if(!target) return;
  target.value = total;
  target.dispatchEvent(new Event('input', { bubbles: true }));
  showToast('最後のページ（' + total + '）にしました');
});

/* ---------- ③ 今読む本にする ---------- */
function makeReading(id, quiet){
  const b = bookById(id);
  if(!b) return;
  if(b.status !== 'reading'){
    b.status = 'reading';
    if(!b.startDate) b.startDate = todayStr();
    saveBooks(); cloudSetBook(b);
  }
  settings.homeFirst = id; saveSettings();
  if(!quiet) showToast('『' + oneLine(b.title) + '』を今読む本にしました');
  refreshActive();
}
const v2DetailTopV7 = v2DetailTop;
v2DetailTop = function(b){
  let html = v2DetailTopV7(b);
  if(b.status === 'tsundoku' || b.status === 'stay')
    html = html.replace('<div class="v2-row d-quick">', '<button type="button" class="v2-btn fill now-read" data-now-read="' + esc(b.id) + '">今読む本にする</button><div class="v2-row d-quick">');
  return html;
};
$('detailBody').addEventListener('click', e => {
  const t = e.target.closest('[data-now-read]');
  if(t) makeReading(t.dataset.nowRead);
});

/* ---------- ④ 上下巻 ---------- */
function seriesListOf(b){
  const key = seriesKey(b);
  if(!key) return [];
  const list = seriesMembers(key);
  return list.length > 1 ? list : [];
}
const laterVols = b => { const list = seriesListOf(b); const i = list.findIndex(x => x.id === b.id); return i >= 0 ? list.slice(i + 1) : []; };
const isEarlyVol = b => laterVols(b).length > 0;
const lastVolOf = b => { const list = seriesListOf(b); return list[list.length - 1] || b; };
// 上の巻は「メモ待ち」にしない（付箋・感想は最後の巻にまとめる）
const phaseOfV7 = phaseOf;
phaseOf = function(b){
  if(b && isEarlyVol(b) && !plusOf(b).phase) return '';
  return phaseOfV7(b);
};
const markDoneV7 = markDone;
markDone = function(id){
  const b = bookById(id);
  if(!b || b.status === 'done') return;
  const next = laterVols(b).find(x => x.status !== 'done');
  if(!next){ markDoneV7(id); return; }
  b.status = 'done';
  if(!b.endDate) b.endDate = todayStr();
  saveBooks(); cloudSetBook(b);
  autoFillBookInfo();
  const vol = x => volText((seriesOf(x) || {}).vol) || oneLine(x.title);
  const el = openSheet(vol(b) + 'を読み終えました',
    '<div style="font-weight:700;line-height:1.5;margin-bottom:12px">' + esc(oneLine(b.title)) + '</div>' +
    '<button type="button" class="v2-btn fill" id="nvRead" style="width:100%;padding:14px">続けて' + esc(vol(next)) + 'を読む</button>' +
    '<button type="button" class="v2-btn" id="nvSet" style="width:100%;margin-top:10px">' + esc(vol(next)) + 'を「読書中」にするだけ</button>' +
    '<div class="v2-sub" style="margin-top:14px">感想と評価は、最後の巻を読み終えたときに上下まとめて書けます。</div>' +
    '<button type="button" class="v2-link" id="nvImp" style="margin-top:6px">この巻の感想を今書く</button>');
  el.querySelector('#nvRead').addEventListener('click', () => { closeSheet(); makeReading(next.id, true); startSession(next.id); });
  el.querySelector('#nvSet').addEventListener('click', () => { closeSheet(); makeReading(next.id); });
  el.querySelector('#nvImp').addEventListener('click', () => openDoneSheetV7(b.id));
  refreshActive();
};
const openDoneSheetV7 = openDoneSheet;
openDoneSheet = function(bookId){
  const b = bookById(bookId);
  if(!b) return;
  const list = seriesListOf(b);
  if(list.length && isEarlyVol(b)){
    const last = lastVolOf(b);
    const el = openSheet('感想と評価',
      '<div class="v2-sub" style="margin-bottom:12px">上下巻の感想と評価は、最後の巻『' + esc(oneLine(last.title)) + '』に上下まとめて書けます。</div>' +
      '<button type="button" class="v2-btn fill" id="impLast" style="width:100%;padding:14px">最後の巻にまとめて書く</button>' +
      '<button type="button" class="v2-btn quiet" id="impHere" style="width:100%;margin-top:10px">この巻にだけ書く</button>');
    el.querySelector('#impLast').addEventListener('click', () => openDoneSheet(last.id));
    el.querySelector('#impHere').addEventListener('click', () => openDoneSheetV7(bookId));
    return;
  }
  openDoneSheetV7(bookId);
  if(!list.length) return;
  // 最後の巻：上下まとめての感想。評価は全部の巻にそろえる
  const el = $('v2SheetBody');
  const head = document.querySelector('#v2Sheet .v2-sheet-title, #v2SheetTitle');
  if(head) head.textContent = '読み終えた感想（' + list.length + '冊まとめて）';
  sheetCtx = { kind: 'done', bookId, list };
};
const seriesDetailHTMLV7 = seriesDetailHTML;
seriesDetailHTML = function(b){
  const html = seriesDetailHTMLV7(b);
  if(!html || !isEarlyVol(b)) return html;
  const last = lastVolOf(b);
  return html.replace(/<\/div>$/, '<div class="v2-sub" style="margin-top:8px">感想と評価は最後の巻『' + esc(oneLine(last.title)) + '』に上下まとめて書きます。</div></div>');
};
// ホームの「感想を待っている本」に上の巻は出さない
const waitingImpressionHTMLV7 = waitingImpressionHTML;
waitingImpressionHTML = function(){
  const keep = books;
  try{ books = books.filter(b => !(b.status === 'done' && isEarlyVol(b))); return waitingImpressionHTMLV7(); }
  finally{ books = keep; }
};

/* ---------- ⑤ メモ・付箋の「何行目」 ---------- */
const openMemoSheetV7 = openMemoSheet;
openMemoSheet = function(opts){
  openMemoSheetV7(opts);
  const el = $('v2SheetBody');
  const page = el && el.querySelector('#memoPage');
  const body = el && el.querySelector('#memoBody');
  if(!page || !body) return;
  const found = opts.noteId ? findNote(opts.noteId) : null;
  const draft = found ? null : readJSON(DRAFT_KEY, null);
  const line = found ? found.note.line || '' : (draft && draft.line) || '';
  const label = page.previousElementSibling;
  if(label && label.tagName === 'LABEL') label.remove();
  // 読んでいる最中なら、今のページを先に入れておく
  if(!found && !page.value && activeSession){ const b = bookById(activeSession.bookId); if(b && currentPageOf(b)) page.value = currentPageOf(b); }
  const row = document.createElement('div');
  row.className = 'where-row';
  row.innerHTML = '<span>場所</span><label>p.</label><label><input class="v2-input" id="memoLine" type="number" inputmode="numeric" min="1" placeholder="—" value="' + esc(line) + '" aria-label="何行目">行目あたり</label>';
  row.children[1].appendChild(page);
  page.placeholder = '—';
  body.after(row);
  row.insertAdjacentHTML('afterend', '<div class="v2-sub where-hint">本文を書き写さなくても、「◯ページの◯行目について、こう思った」で十分です。</div>');
  el.querySelector('#memoLine').addEventListener('input', () => {
    const d = readJSON(DRAFT_KEY, null);
    if(d && !found){ d.line = el.querySelector('#memoLine').value; writeJSON(DRAFT_KEY, d); }
  });
};
const saveNoteV7 = saveNote;
saveNote = function(found, bookId, data){
  const l = $('memoLine');
  if(l){ const n = parseInt(l.value, 10); if(n > 0) data.line = n; else delete data.line; }
  return saveNoteV7(found, bookId, data);
};
const noteCardHTMLV7 = noteCardHTML;
noteCardHTML = function(m, hideBook){
  const html = noteCardHTMLV7(m, hideBook);
  if(m.kind !== 'note') return html;
  const f = findNote(m.id);
  const line = f && f.note.line;
  if(!line) return html;
  return m.page ? html.replace('<span>p.' + esc(m.page) + '</span>', '<span>p.' + esc(m.page) + '・' + line + '行目</span>')
    : html.replace('<div class="note-body">', '<div class="note-where">' + line + '行目あたり</div><div class="note-body">');
};
// 付箋：ページの横に「行目」。保存のときに、ひとことメモの頭へ「（◯行目）」として入れる（付箋の形は変えない）
const openQuoteSheetV7 = openQuoteSheet;
openQuoteSheet = function(bookId){
  openQuoteSheetV7(bookId);
  const el = $('v2SheetBody');
  const page = el && el.querySelector('#quotePage');
  if(!page) return;
  const wrap = document.createElement('div');
  wrap.className = 'where-row';
  page.before(wrap);
  wrap.innerHTML = '<label>p.</label><label><input class="v2-input" id="quoteLine" type="number" inputmode="numeric" min="1" placeholder="—" aria-label="何行目">行目あたり</label>';
  wrap.children[0].appendChild(page);
  const body = el.querySelector('#quoteBody');
  if(body) body.placeholder = '残したいセリフ・場面（書き写さなくても大丈夫）';
  sheetCtx = { kind: 'quote' };
};
// シートの中身は開くたびに入れ替わるので、保存ボタンの前処理はここ1か所で（いま開いているシートの分だけ）
$('v2SheetBody').addEventListener('click', e => {
  const c = sheetCtx, el = $('v2SheetBody');
  if(!c) return;
  if(c.kind === 'quote' && e.target.closest('#quoteSave')){
    const n = parseInt((el.querySelector('#quoteLine') || {}).value, 10);
    const note = el.querySelector('#quoteNote');
    if(n > 0 && note && !/^（\d+行目）/.test(note.value)) note.value = '（' + n + '行目）' + note.value;
  }
  if(c.kind === 'done' && e.target.closest('#doneSave')){
    const on = el.querySelector('#doneRate .on');
    const rate = on ? +on.dataset.r : 0;
    setTimeout(() => {
      let changed = false;
      c.list.forEach(x => { const now = bookById(x.id); if(now && now.id !== c.bookId && now.status === 'done' && rate && now.rating !== rate){ now.rating = rate; cloudSetBook(now); changed = true; } });
      if(changed){ saveBooks(); refreshActive(); }
    }, 0);
  }
}, true);

/* ---------- ⑥ 調べもの ---------- */
// 本の分野（小説以外は小分類の名前）を検索の手がかりにする
function lookContext(){
  const b = activeSession && bookById(activeSession.bookId);
  if(!b || b.majorCategory === 'novel') return '';
  const label = minorLabelsOf(b)[0] || (findMajor(b.majorCategory) || {}).label || '';
  return label.split(/[・／/]/)[0].trim();
}
function shapeQuery(word){
  if(/とは|意味|画像|読み方/.test(word)) return word;
  const ctx = lookContext();
  return word + ' とは' + (ctx && !word.includes(ctx) ? ' ' + ctx : '');
}
const openGoogleV7 = openGoogle;
openGoogle = function(word, img){ openGoogleV7(img ? word : shapeQuery(word), img); };

// 用語集：調べた意味は本ごとに残す（本の記録と一緒に、ほかの端末にもそろう）
function glossaryAll(){
  const out = [];
  books.forEach(b => (plusOf(b).glossary || []).forEach(g => out.push(Object.assign({ book: b }, g))));
  return out.sort((a, c) => c.at - a.at);
}
const glossaryOf = word => glossaryAll().find(g => g.w === word) || null;
function saveGlossary(word, text, src){
  const s = activeSession;
  if(!s || !word || !text) return;
  const t = text.length > 400 ? text.slice(0, 400) + '…' : text;
  updateBook(s.bookId, plus => {
    const list = (plus.glossary || []).filter(g => g.w !== word);
    list.push({ w: word, text: t, src, at: Date.now() });
    plus.glossary = list.slice(-300);
  });
}
async function wikiJSON(host, params){
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 8000);
  try{
    const res = await fetch('https://' + host + '/w/api.php?format=json&origin=*&' + params, { signal: ctl.signal });
    return res.ok ? await res.json() : {};
  } catch(_) { return {}; } finally { clearTimeout(timer); }
}
// ウィキペディア：見出しがぴったりならその冒頭。
// 「曖昧さ回避」のページ（いくつもの意味の一覧）なら、本の分野を足して探し、その言葉が入った項目の冒頭を出す
async function wikiMeaning(word){
  const intro = async title => {
    const j = await wikiJSON('ja.wikipedia.org', 'action=query&prop=extracts|pageprops&ppprop=disambiguation&explaintext=1&exintro=1&redirects=1&titles=' + encodeURIComponent(title));
    const p = Object.values((j.query || {}).pages || {})[0] || {};
    const text = (p.extract || '').trim();
    return { title: p.title || title, text, ambiguous: !!(p.pageprops && 'disambiguation' in p.pageprops) || /曖昧さ回避/.test(text) };
  };
  const exact = await intro(word);
  if(exact.text && !exact.ambiguous) return exact;
  // 候補：曖昧さ回避のページに並んだ項目と、検索の結果。題名にその言葉が入ったものだけ
  const [links, found] = await Promise.all([
    exact.ambiguous ? wikiJSON('ja.wikipedia.org', 'action=query&prop=links&plnamespace=0&pllimit=60&redirects=1&titles=' + encodeURIComponent(exact.title)) : Promise.resolve({}),
    wikiJSON('ja.wikipedia.org', 'action=query&list=search&srlimit=10&srsearch=' + encodeURIComponent(word))
  ]);
  const fromLinks = (Object.values((links.query || {}).pages || {})[0] || {}).links || [];
  const near = Array.from(new Set(fromLinks.map(x => x.title).concat(((found.query || {}).search || []).map(x => x.title))))
    .filter(t => t !== exact.title && t.includes(word) && !/曖昧さ回避|一覧/.test(t)).slice(0, 20);
  if(!near.length) return { title: '', text: '', hits: (((found.query || {}).search || []).map(x => x.title)).slice(0, 4) };
  // 候補の冒頭をまとめて読み、本の題名・分野の言葉が多く出てくるものを選ぶ
  const j = await wikiJSON('ja.wikipedia.org', 'action=query&prop=extracts|pageprops&ppprop=disambiguation&explaintext=1&exintro=1&exlimit=20&redirects=1&titles=' + encodeURIComponent(near.join('|')));
  const pages = Object.values((j.query || {}).pages || {}).filter(p => p.extract && !(p.pageprops && 'disambiguation' in p.pageprops));
  if(!pages.length) return { title: '', text: '', hits: near.slice(0, 4) };
  const words = lookWords();
  const score = p => words.reduce((n, w) => n + (p.title.includes(w) ? 3 : 0) + (p.extract.split(w).length - 1), 0);
  pages.sort((x, y) => score(y) - score(x) || near.indexOf(x.title) - near.indexOf(y.title));
  const best = pages[0];
  return { title: best.title, text: best.extract.trim(), others: pages.slice(1, 6).map(p => p.title), fromAmbiguous: exact.ambiguous };
}
// 本の手がかりの言葉（題名の漢字・カタカナのまとまり、分類、分野ごとのよく出る言葉）
const FIELD_WORDS = {
  business: ['ビジネス', '経営', '企業', '市場', 'マーケティング', '顧客', '経済', '戦略', '商品'],
  liberal: ['学', '理論', '社会', '歴史', '哲学', '科学', '研究'],
  selfhelp: ['心理', '自己', '習慣', '行動', '人生'],
  nonfiction: ['事件', '人物', '記録'],
  novel: ['小説', '作品', '登場人物']
};
function lookWords(){
  const b = activeSession && bookById(activeSession.bookId);
  if(!b) return [];
  const labels = minorLabelsOf(b).concat((findMajor(b.majorCategory) || {}).label || '').join('・').split(/[・／/\s]/);
  const fromTitle = oneLine(b.title).match(/[゠-ヿ]{2,}|[一-鿿]{2,}/g) || [];
  return Array.from(new Set(labels.concat(fromTitle, FIELD_WORDS[b.majorCategory] || []).map(w => w.trim()).filter(w => w.length >= 2 || w === '学')));
}
async function lookImages(word){
  const [wp, cm] = await Promise.all([
    wikiJSON('ja.wikipedia.org', 'action=query&generator=search&gsrlimit=8&prop=pageimages&piprop=thumbnail&pithumbsize=320&gsrsearch=' + encodeURIComponent(word)),
    wikiJSON('commons.wikimedia.org', 'action=query&generator=search&gsrnamespace=6&gsrlimit=12&prop=imageinfo&iiprop=url&iiurlwidth=320&gsrsearch=' + encodeURIComponent(word))
  ]);
  const out = [];
  Object.values((wp.query || {}).pages || {}).sort((a, c) => (a.index || 0) - (c.index || 0)).forEach(p => { if(p.thumbnail) out.push({ src: p.thumbnail.source, title: p.title, url: 'https://ja.wikipedia.org/wiki/' + encodeURIComponent(p.title) }); });
  Object.values((cm.query || {}).pages || {}).sort((a, c) => (a.index || 0) - (c.index || 0)).forEach(p => {
    const i = (p.imageinfo || [])[0];
    if(i && i.thumburl && /\.(jpe?g|png|gif|webp|svg)$/i.test(p.title)) out.push({ src: i.thumburl, title: p.title.replace(/^File:|\.[a-z]+$/gi, ''), url: i.descriptionurl || i.url });
  });
  return out.slice(0, 16);
}
const lookCard = (src, label, text, max) => text ? '<div class="look-card" data-src="' + esc(src) + '"><small>' + esc(label) + '</small>' + esc(text.length > max ? text.slice(0, max) + '…' : text) + saveRowHTML + '</div>' : '';
function lookHeadHTML(word){
  const tab = ui.lookTab === 'img' ? 'img' : 'text';
  return '<div class="v2-seg look-tabs"><button type="button" data-look-tab="text" class="' + (tab === 'text' ? 'on' : '') + '">意味</button><button type="button" data-look-tab="img" class="' + (tab === 'img' ? 'on' : '') + '">画像</button></div>' +
    '<div class="look-links top">' + lookLink('Googleで「' + esc(shapeQuery(word)) + '」', googleURL(shapeQuery(word))) + lookLink('Google画像', googleURL(word, true)) + '</div>';
}
showMeaning = async function(word){
  ui.lookShown = word;
  const head = lookHeadHTML(word);
  const draw = html => drawLook(word, head + html);
  if(ui.lookTab === 'img'){
    draw('<div class="v2-sub">画像を探しています…</div>');
    const imgs = await lookImages(word);
    draw(imgs.length ? '<div class="look-imgs">' + imgs.map(x => '<a href="' + esc(x.url) + '" target="_blank" rel="noopener"><img src="' + esc(x.src) + '" alt="" loading="lazy"><span>' + esc(x.title) + '</span></a>').join('') + '</div>'
      : '<div class="v2-sub">ウィキペディアに画像が見つかりませんでした。上の「Google画像」で探せます。</div>');
    return;
  }
  const saved = glossaryOf(word);
  const savedCard = saved ? '<div class="look-card saved" data-src="' + esc(saved.src || '用語集') + '"><small>用語集（' + mdText(dateOfMs(saved.at)) + '・『' + esc(oneLine(saved.book.title)) + '』で調べた）</small>' + esc(saved.text) + saveRowHTML + '</div>' : '';
  const q = encodeURIComponent(word);
  const more = '<div class="look-links">' + lookLink('コトバンク', 'https://kotobank.jp/search?q=' + q) + lookLink('Weblio', 'https://www.weblio.jp/content/' + q) + '</div>';
  // 用語集にある言葉は、調べ直さずにすぐ出す
  if(saved && ui.lookAgain !== word){
    draw(savedCard + '<button type="button" class="v2-link" data-relook="' + esc(word) + '">ウィキペディアと辞書で調べ直す</button>' + more);
    return;
  }
  ui.lookAgain = '';
  draw('<div class="v2-sub">ウィキペディアと辞書で調べています…</div>');
  const [wiki, dictRaw] = await Promise.all([wikiMeaning(word), wikiExtract('ja.wiktionary.org', word).catch(() => '')]);
  if(ui.lookShown !== word || ui.lookTab === 'img') return;
  const dict = japanesePart(dictRaw);
  let html = '';
  if(wiki.text) html += lookCard('ウィキペディア', 'ウィキペディア' + (wiki.title && wiki.title !== word ? '（' + wiki.title + '）' : ''), wiki.text, 360);
  if((wiki.others || []).length) html += '<div class="look-others"><span>' + (wiki.fromAmbiguous ? 'ほかの意味' : '近い項目') + '</span>' + wiki.others.map(t => '<button type="button" class="v2-chip" data-hit="' + esc(t) + '">' + esc(t) + '</button>').join('') + '</div>';
  html += lookCard('ウィクショナリー', 'ウィクショナリー（辞書）', dict, 500);
  if(!wiki.text && !dict && (wiki.hits || []).length)
    html += '<div class="v2-sub">ぴったりの項目はありませんでした。近い項目です（押すとその言葉を調べます）。</div>' + wiki.hits.slice(0, 4).map(t => '<div class="look-card"><button type="button" class="look-hit" data-hit="' + esc(t) + '">' + esc(t) + '</button></div>').join('');
  if(!wiki.text && !dict && !(wiki.hits || []).length) html += '<div class="v2-sub">短い説明は見つかりませんでした。上のGoogleのボタンで詳しく見られます。言葉は記録しました。</div>';
  draw(html + more);
  if(wiki.text) saveGlossary(word, wiki.text, 'ウィキペディア');
  else if(dict) saveGlossary(word, dict, 'ウィクショナリー');
};
$('readingOverlay').addEventListener('click', e => {
  const t = e.target.closest('[data-look-tab]');
  if(t){ ui.lookTab = t.dataset.lookTab; if(ui.lookShown) showMeaning(ui.lookShown); return; }
  const again = e.target.closest('[data-relook]');
  if(again){ ui.lookAgain = again.dataset.relook; showMeaning(ui.lookAgain); return; }
  const g = e.target.closest('[data-gloss]');
  if(g){ const w = g.dataset.gloss; addWord(w); showMeaning(w); }
});
// 調べる前の画面に、これまでの用語集
const renderLookupV7 = renderLookup;
renderLookup = function(){
  renderLookupV7();
  const box = $('lookResult');
  if(!box || ui.lookShown) return;
  const list = glossaryAll();
  const ctx = lookContext();
  const note = box.querySelector('.v2-sub');
  if(note) note.textContent = '言葉を入れて「調べる」を押すと、ウィキペディアと辞書の説明をこの画面に出します。Google は「とは」' + (ctx ? 'と本の分野（' + ctx + '）' : '') + 'を足して検索します。アプリを離れると調べものは自動で終わり、読書時間は全部残ります。';
  if(list.length) box.insertAdjacentHTML('beforeend', '<details class="gloss"><summary>用語集（' + list.length + '語）</summary><div class="gloss-list">' +
    list.slice(0, 60).map(g => '<button type="button" data-gloss="' + esc(g.w) + '"><b>' + esc(g.w) + '</b><span>' + esc(oneLine(g.text).slice(0, 50)) + '</span></button>').join('') + '</div></details>');
};

/* ---------- ⑦ 編集画面：押したときだけ開く欄 ---------- */
function foldRange(first, last, title, id){
  if(!first || !last) return null;
  const d = document.createElement('details');
  d.className = 'fold form-fold';
  d.id = id;
  d.innerHTML = '<summary><span>' + title + '</span><small class="fold-now"></small></summary>';
  first.before(d);
  let n = first;
  while(n){
    const next = n.nextSibling;
    d.appendChild(n);
    if(n === last) break;
    n = next;
  }
  return d;
}
const afterNote = el => { let n = el && el.nextElementSibling; while(n && !n.matches('p.field-note')) n = n.nextElementSibling; return n; };
const moneyFold = foldRange($('priceFormInput') && $('priceFormInput').closest('.two-col'), afterNote($('paidFormInput')), '金額・ページ数', 'moneyFold');
const genreFold = foldRange($('majorChipRow') && $('majorChipRow').previousElementSibling, afterNote($('styleChipRow')), '分類（ジャンル・判型・書き方）', 'genreFold');
function foldNow(){
  const v = id => $(id) && $(id).value.trim();
  const put = (fold, text) => { const el = fold && fold.querySelector('.fold-now'); if(el && el.textContent !== text) el.textContent = text; };
  if(moneyFold) put(moneyFold, [v('priceFormInput') ? '定価' + v('priceFormInput') + '円' : '', v('pagesFormInput') ? v('pagesFormInput') + 'ページ' : '', v('paidFormInput') ? '購入' + v('paidFormInput') + '円' : ''].filter(Boolean).join('・') || '未入力');
  if(genreFold){
    const on = id => Array.from(($(id) || document.createElement('i')).querySelectorAll('.selected, .active, .on, [aria-pressed="true"]')).map(x => x.textContent.trim()).filter(Boolean);
    put(genreFold, on('majorChipRow').concat(on('minorChipRow'), on('formatChipRow'), on('styleChipRow')).join('・') || '未設定');
  }
}
if(moneyFold || genreFold){
  const form = $('screenForm');
  ['input', 'change', 'click'].forEach(t => form.addEventListener(t, () => setTimeout(foldNow, 0)));
  // 自動入力で分類や定価が入ったときも書き直す（見張るのは選ぶ欄だけ）
  const watch = new MutationObserver(() => foldNow());
  ['majorChipRow', 'minorChipRow', 'formatChipRow', 'styleChipRow'].forEach(id => { if($(id)) watch.observe($(id), { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'aria-pressed'] }); });
  setInterval(() => { if(form.classList.contains('active')) foldNow(); }, 1500);
  foldNow();
}

/* ---------- ⑧-1 通帳：売却候補 ---------- */
const MERCARI_MIN = 300;
// 売った記録の送料（梱包材20円込み）の真ん中。まだ無ければ ゆうパケットポストmini 160円＋20円
function shipGuess(){
  const list = doneList().map(soldOf).filter(Boolean).map(s => s.ship).filter(n => n > 0).sort((a, c) => a - c);
  return list.length ? list[Math.floor(list.length / 2)] : 180;
}
// 手数料10%（切り捨て）と送料を引いて、ちょうど購入額が戻る出品価格
function breakEven(paid, ship){
  let p = Math.max(MERCARI_MIN, Math.ceil((paid + ship) / 0.9));
  while(p > MERCARI_MIN && (p - 1) - Math.floor((p - 1) * 0.1) - ship >= paid) p--;
  while(p - Math.floor(p * 0.1) - ship < paid) p++;
  return p;
}
function sellListHTML(){
  const ship = shipGuess();
  const list = doneList().filter(b => !soldOf(b)).sort((a, c) => (c.endDate || '').localeCompare(a.endDate || ''));
  if(!list.length) return '';
  const row = b => {
    const p = plusOf(b);
    const right = hasPaid(b)
      ? '<b class="num">' + yen(breakEven(p.paid, ship)) + '</b><small>購入 ' + yen(p.paid) + '</small>'
      : '<button type="button" class="v2-btn small" data-paid8="' + esc(b.id) + '">購入額を入れる</button>';
    return '<div class="sell-row">' + coverHTML(b, 'data-open="' + esc(b.id) + '"') + '<div class="t" data-open="' + esc(b.id) + '"><b>' + esc(oneLine(b.title)) + '</b><span class="v2-sub">' + (b.endDate ? mdText(b.endDate) + ' 読了' : '読了') + (p.price ? '・定価 ' + yen(p.price) : '') + '</span></div><div class="r">' + right + '</div></div>';
  };
  return '<div class="v2-sec"><h2>売却候補</h2><span class="v2-sub">読了・まだ売っていない ' + list.length + '冊</span></div><div class="v2-card sell-list">' +
    '<div class="v2-sub" style="margin-bottom:6px">右の金額で売ると、ちょうど購入額が戻ります（メルカリ手数料10%・送料と梱包材 ' + ship + '円を引いた手取りで計算）。</div>' +
    list.slice(0, 15).map(row).join('') + (list.length > 15 ? '<details><summary class="v2-link">ほかの' + (list.length - 15) + '冊</summary>' + list.slice(15).map(row).join('') + '</details>' : '') + '</div>';
}
const bankHTMLV7 = bankHTML;
bankHTML = function(){ return bankHTMLV7() + sellListHTML(); };

/* ---------- ⑧-2 まとめ：1年の推移（冊数・ページ・時間を一画面に） ---------- */
function yearChartHTML(){
  const now = new Date();
  const y = ui.chartYear || now.getFullYear();
  const rows = [];
  for(let m = 0; m < 12; m++){
    const off = (y - now.getFullYear()) * 12 + (m - now.getMonth());
    if(off > 0){ rows.push(null); continue; }
    const r = periodRange('month', off), t = totalsFor(r);
    const ms = books.reduce((n, b) => n + (plusOf(b).sessions || []).filter(s => { const d = dateOfMs(s.start); return d >= r.from && d <= r.to; }).reduce((k, s) => k + readMs(s), 0), 0);
    rows.push({ count: t.count, pages: t.pages, ms });
  }
  const chart = (key, label, fmt, color) => {
    const vals = rows.map(r => r ? r[key] : 0), max = Math.max(1, ...vals), sum = vals.reduce((a, c) => a + c, 0);
    return '<div class="yc"><div class="yc-head"><span>' + label + '</span><b class="num">' + fmt(sum) + '</b></div><div class="yc-bars" style="--c:' + color + '">' +
      rows.map((r, i) => '<i title="' + (i + 1) + '月 ' + (r ? fmt(r[key]) : '') + '"' + (r ? '' : ' class="future"') + ' style="height:' + (r && r[key] ? Math.max(4, Math.round(r[key] / max * 100)) : 0) + '%"></i>').join('') + '</div></div>';
  };
  const hours = ms => ms >= 3600000 ? Math.round(ms / 360000) / 10 + '時間' : Math.round(ms / 60000) + '分';
  return '<div class="v2-sec"><h2>1年の推移</h2></div><div class="v2-card ychart"><div class="v2-nav"><button type="button" data-ychart="-1" aria-label="前の年">‹</button><b>' + y + '年</b><button type="button" data-ychart="1" aria-label="次の年"' + (y >= now.getFullYear() ? ' disabled' : '') + '>›</button></div>' +
    chart('count', '読了', n => n + '冊', '#E5A052') + (settings.showPages ? chart('pages', 'ページ', n => num(n), '#6296BF') : '') + (settings.showTime ? chart('ms', '読書時間', hours, '#66BA84') : '') +
    '<div class="yc-months">' + [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(m => '<span>' + (m % 3 === 1 ? m + '月' : '') + '</span>').join('') + '</div></div>';
}
const summaryHTMLV7 = summaryHTML;
summaryHTML = function(){
  const html = summaryHTMLV7();
  const at = html.indexOf('sum-asset');
  const end = at < 0 ? -1 : html.indexOf('<small>円</small></div></div>', at);
  if(end < 0) return html + yearChartHTML();
  const cut = end + '<small>円</small></div></div>'.length;
  return html.slice(0, cut) + yearChartHTML() + html.slice(cut);
};
$('recBody').addEventListener('click', e => {
  const y = e.target.closest('[data-ychart]');
  if(y){ ui.chartYear = (ui.chartYear || new Date().getFullYear()) + Number(y.dataset.ychart); renderRecord(); return; }
  const p = e.target.closest('[data-paid8]');
  if(p) openPaidSheet(p.dataset.paid8);
});

/* ---------- ⑧-3 本棚：読了したのに付箋がない本に印 ---------- */
function memoMissing(b){
  if(b.status !== 'done' || isEarlyVol(b)) return false;
  const list = seriesListOf(b);
  return !(list.length ? list : [b]).some(x => (x.memos || []).length);
}
const buildCoverBadgesHTMLV7 = buildCoverBadgesHTML;
buildCoverBadgesHTML = function(b){
  const html = buildCoverBadgesHTMLV7(b);
  return memoMissing(b) && !html.includes('book-state-mini') ? html + '<div class="book-state-mini memo-none">付箋なし</div>' : html;
};
if($('screenList').classList.contains('active')) renderList();
