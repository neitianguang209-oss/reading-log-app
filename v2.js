/* =========================================================
   v2（2026-11-27）：ホーム・記録・通帳・クイックメモ・読書タイマー・設定
   index.html の本体の後に読み込む（本体の books などをそのまま使う）。

   データの決まり
   ・これまでの項目は一切変えない。新しく足すものは本ごとの book.plus にまとめる。
       plus = { price, priceBase, priceSource, priceChecked, totalPages, currentPage,
                paid(購入金額), sold{ price(販売価格), fee(販売手数料), ship(送料) },
                tags[], folders[], favorite, sessions[], notes[] }
   ・読書資産（通帳）は保存しない。「読了の本の読了日と定価」から毎回計算するので、
     二重に加算されることも、カレンダー・統計とずれることも無い。
   ・本に紐づけていないメモだけは、この端末の reading-log-inbox に置く。
========================================================= */
const V2_SETTINGS_KEY = 'reading-log-settings';
const SESSION_KEY = 'reading-log-active-session';
const DRAFT_KEY = 'reading-log-memo-draft';
const NOTE_TYPES = [['thought', '感想'], ['quote', '印象に残った文章'], ['learn', '学び'], ['question', '疑問'], ['lookup', '後で調べたい'], ['idea', '考えたこと'], ['try', '実生活で試したい'], ['summary', '読了後の総括'], ['other', 'その他']];
const noteTypeLabel = t => (NOTE_TYPES.find(x => x[0] === t) || ['', 'メモ'])[1];
const BANK_COLORS = [['orange', '#E87400'], ['yellow', '#D99400'], ['green', '#00A046'], ['teal', '#007F86'], ['sky', '#0D96CC'], ['blue', '#2A62D9'], ['purple', '#6C55E0'], ['pink', '#E8458F'], ['red', '#E5383F'], ['mono', '#2B2B2B']];
// 前の6色の名前は、近い新しい色に読み替える
const OLD_COLORS = { graphite: 'mono', indigo: 'blue', terra: 'red', ochre: 'yellow', plum: 'purple' };
// ジャンルごとの色（本棚の絞り込み・グラフ・積み上がった本で使う）
const GENRE_COLORS = { novel: '#FF4950', nonfiction: '#007F86', liberal: '#1586CC', business: '#00A046', selfhelp: '#F07F00' };
const SUB_COLORS = ['#7A6BE0', '#E8458F', '#A9673C', '#0D96CC', '#D99400'];
function genreColor(id){
  if(GENRE_COLORS[id]) return GENRE_COLORS[id];
  if(!id) return '#8C8984';
  return SUB_COLORS[Array.from(String(id)).reduce((n, ch) => n + ch.charCodeAt(0), 0) % SUB_COLORS.length];
}

let settings = readJSON(V2_SETTINGS_KEY, {});
settings = Object.assign({ theme: 'light', showTime: true, showPages: true, bank: 'green', frog: true, dim: true }, settings);
if(settings.look !== 2){   // 明るい色に作り替えたので、一度だけライトにする（設定でダークに戻せる）
  Object.assign(settings, { look: 2, theme: 'light', bank: OLD_COLORS[settings.bank] || settings.bank });
  try{ localStorage.setItem(V2_SETTINGS_KEY, JSON.stringify(settings)); }catch(e){ console.warn('設定を保存できませんでした', e); }
}
let activeSession = readJSON(SESSION_KEY, null);
const ui = {
  tab: 'calendar', calMonth: todayStr().slice(0, 7),
  period: 'month', periodOffset: 0, trend: 'count',
  memoFilter: 'all', memoQuery: '', memoShow: 40, bankShow: 40, readingOpen: false
};
let shelfAuthor = '';        // 著者名でたどる
let panelOpen = false, moreOpen = false;   // 本棚の絞り込みと、その中の「評価・読んだ年」を開いているか
let shelfRating = 0, shelfYear = '';

function readJSON(key, fallback){
  try{ const v = JSON.parse(localStorage.getItem(key) || 'null'); return v === null ? fallback : v; }
  catch(e){ return fallback; }
}
function writeJSON(key, value){
  try{ if(value === null) localStorage.removeItem(key); else localStorage.setItem(key, JSON.stringify(value)); return true; }
  catch(e){ console.warn('保存に失敗しました', key, e); showToast('この端末に保存できませんでした'); return false; }
}
const esc = s => escapeHTML(String(s == null ? '' : s));
const $ = id => document.getElementById(id);
const newId = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const bookById = id => books.find(b => b.id === id) || null;
const plusOf = b => (b && b.plus) || {};
const oneLine = s => String(s || '').replace(/\s*\n\s*/g, ' ');
const yen = n => '¥' + Math.round(n).toLocaleString('ja-JP');
const num = n => Math.round(n).toLocaleString('ja-JP');
const dateOfMs = ms => toDateStr(new Date(ms));
const mdText = d => d ? parseInt(d.slice(5, 7), 10) + '/' + parseInt(d.slice(8, 10), 10) : '—';
// 記録した時間は秒まで出す
function durationText(ms){
  const t = Math.max(0, Math.round(ms / 1000));
  if(ms > 0 && t < 1) return '1秒未満';
  const h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, sec = t % 60;
  return (h ? h + '時間' : '') + (m ? m + '分' : '') + (sec || !t ? sec + '秒' : '');
}
// 「約○分」のような目安は分まで
function roughText(ms){
  const m = Math.round(ms / 60000);
  if(ms > 0 && m < 1) return '1分未満';
  return m >= 60 ? Math.floor(m / 60) + '時間' + (m % 60 ? (m % 60) + '分' : '') : m + '分';
}
function clockText(ms){
  const s = Math.max(0, Math.floor(ms / 1000));
  const p = n => String(n).padStart(2, '0');
  return p(Math.floor(s / 3600)) + ':' + p(Math.floor(s / 60) % 60) + ':' + p(s % 60);
}
function coverHTML(b, attrs){
  if(!b) return '<span class="v2-cover" ' + (attrs || '') + '><b style="color:var(--ink-faint)">…</b></span>';
  return '<span class="v2-cover" ' + (attrs || '') + ' style="' + coverBgStyle(b) + '">' +
    (b.cover ? '<img src="' + esc(b.cover) + '" alt="" loading="lazy" decoding="async">' : '<b>' + esc(monogram(b.title)) + '</b>') + '</span>';
}
// いまのページは、記録したページと付箋(本編)・メモに書いたページの大きい方
function currentPageOf(b){
  const p = plusOf(b);
  const pages = (b.memos || []).filter(m => !m.section).map(m => parseInt(m.page, 10))
    .concat((p.notes || []).map(n => parseInt(n.page, 10)), [p.currentPage || 0]).filter(n => n > 0);
  const max = pages.length ? Math.max(...pages) : 0;
  return p.totalPages && max > p.totalPages ? p.totalPages : max;
}
function progressOf(b){
  const p = plusOf(b);
  if(!p.totalPages) return null;
  const cur = b.status === 'done' ? p.totalPages : currentPageOf(b);
  if(!cur) return null;
  return { cur, total: p.totalPages, pct: Math.min(100, Math.round(cur / p.totalPages * 100)) };
}
function progressHTML(b){
  if(!settings.showPages) return '';
  const g = progressOf(b);
  return g ? '<div class="v2-progress"><i style="width:' + g.pct + '%"></i></div><div class="v2-sub">' + g.cur + ' / ' + g.total + 'ページ・' + g.pct + '%</div>' : '';
}
const frogSVG = () => '<svg class="frog" viewBox="130 150 352 372" aria-hidden="true">' +
  '<circle cx="238" cy="208" r="44" fill="#8CC48A"/>' +
  '<circle cx="374" cy="208" r="44" fill="#8CC48A"/>' +
  '<ellipse cx="306" cy="285" rx="130" ry="89" fill="#8CC48A"/>' +
  '<circle cx="238" cy="210" r="21" fill="#fff"/>' +
  '<circle cx="374" cy="210" r="21" fill="#fff"/>' +
  '<circle cx="238" cy="212" r="12" fill="#1F3522"/>' +
  '<circle cx="374" cy="212" r="12" fill="#1F3522"/>' +
  '<circle cx="214" cy="300" r="17" fill="#D9A592"/>' +
  '<circle cx="398" cy="300" r="17" fill="#D9A592"/>' +
  '<path d="M267 300q39 33 78 0" fill="none" stroke="#1F3522" stroke-width="9" stroke-linecap="round"/>' +
  '<path fill="#D2944A" d="M236 360l70-14 70 14 94 130q-164 46-328 0z"/>' +
  '<path d="M236 361q70 38 140 0" fill="none" stroke="#B0732F" stroke-width="11" stroke-linecap="round"/>' +
  '<path d="M189 443l17 3M423 443l-17 3" stroke="#F6F1E4" stroke-width="11"/>' +
  '<path d="M237 423l69 17 69-17v68l-69 18-69-18z" fill="#FAF7EC" stroke="#1F3522" stroke-width="9" stroke-linejoin="round"/>' +
  '<path d="M306 440v66" stroke="#1F3522" stroke-width="9"/>' +
  '<ellipse cx="234" cy="460" rx="23" ry="19" fill="#8CC48A"/>' +
  '<ellipse cx="378" cy="460" rx="23" ry="19" fill="#8CC48A"/>' +
  '</svg>';

// のぞきかえる：カードのふちに手をかけて、顔だけ出す
const frogPeekSVG = () => '<svg class="frog frog-peek" viewBox="160 156 292 232" aria-hidden="true">' +
  '<circle cx="238" cy="208" r="44" fill="#8CC48A"/><circle cx="374" cy="208" r="44" fill="#8CC48A"/>' +
  '<ellipse cx="306" cy="292" rx="130" ry="89" fill="#8CC48A"/>' +
  '<circle cx="238" cy="210" r="21" fill="#fff"/><circle cx="374" cy="210" r="21" fill="#fff"/>' +
  '<circle cx="238" cy="214" r="12" fill="#1F3522"/><circle cx="374" cy="214" r="12" fill="#1F3522"/>' +
  '<circle cx="214" cy="300" r="17" fill="#D9A592"/><circle cx="398" cy="300" r="17" fill="#D9A592"/>' +
  '<path d="M267 300q39 33 78 0" fill="none" stroke="#1F3522" stroke-width="9" stroke-linecap="round"/>' +
  '<ellipse cx="226" cy="366" rx="30" ry="21" fill="#7AB578"/><ellipse cx="386" cy="366" rx="30" ry="21" fill="#7AB578"/>' +
  '</svg>';
/* ---------- 本への書き込み（必ずここを通す） ---------- */
function updateBook(id, fn){
  const b = bookById(id);
  if(!b) return null;
  if(!b.plus) b.plus = {};
  fn(b.plus, b);
  saveBooks();
  cloudSetBook(b);
  return b;
}
function refreshActive(){
  const active = document.querySelector('.app-screen.active');
  if(!active) return;
  if(active.id === 'screenHome') renderHome();
  else if(active.id === 'screenList') renderList();
  else if(active.id === 'screenStats') renderStats();
  else if(active.id === 'screenDetail'){
    const b = bookById(currentDetailId);
    if(b){ renderDetailBody(b); v2SyncDetailChrome(b); }
  }
  renderMini();
}
/* 読了にする。読了日が入っていない本だけ今日を入れる（書いてある日付は変えない） */
function markDone(id){
  const b = bookById(id);
  if(!b || b.status === 'done') return;
  b.status = 'done';
  if(!b.endDate) b.endDate = todayStr();
  if(!b.plus) b.plus = {};
  if(!b.plus.phase){ b.plus.phase = 'wait'; b.plus.phaseAt = Date.now(); }
  saveBooks();
  cloudSetBook(b);
  const price = plusOf(b).price;
  showToast((price ? '読了。読書資産に ' + yen(price) + ' 加わりました' : '読了にしました') + '。「メモ待ち」に入れました');
  openDoneSheet(id);
  autoFillBookInfo();
}

/* ---------- テーマ・設定 ---------- */
const darkQuery = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
function applySettings(){
  const theme = settings.theme === 'system' ? (darkQuery && !darkQuery.matches ? 'light' : 'dark') : settings.theme;
  document.documentElement.dataset.theme = theme;
  const meta = document.querySelector('meta[name="theme-color"]');
  if(meta) meta.content = theme === 'light' ? '#F2F2F0' : '#000000';
  document.documentElement.dataset.color = settings.bank;
  document.body.classList.toggle('no-frog', !settings.frog);
}
function saveSettings(){ writeJSON(V2_SETTINGS_KEY, settings); applySettings(); }
if(darkQuery && darkQuery.addEventListener) darkQuery.addEventListener('change', applySettings);

function renderSettings(){
  const seg = [['dark', 'ダーク'], ['light', 'ライト'], ['system', '端末に合わせる']];
  const toggle = (key, label) => '<div class="set-line"><span>' + label + '</span><button type="button" class="v2-chip' + (settings[key] ? ' on' : '') + '" data-toggle="' + key + '">' + (settings[key] ? '表示する' : '表示しない') + '</button></div>';
  $('settingsV2').innerHTML =
    '<div class="v2-sec"><h2>テーマ</h2></div><div class="v2-seg">' + seg.map(s => '<button type="button" data-theme-set="' + s[0] + '" class="' + (settings.theme === s[0] ? 'on' : '') + '">' + s[1] + '</button>').join('') + '</div>' +
    '<div class="v2-sec"><h2>表示</h2></div><div class="v2-card">' + toggle('showTime', '読書時間') + toggle('showPages', 'ページ数・進み具合') + toggle('frog', 'かえる・読書中のなかま') + '<div class="set-line"><span>読書中は画面を暗くする</span><button type="button" class="v2-chip' + (settings.dim !== false ? ' on' : '') + '" data-toggle="dim">' + (settings.dim !== false ? '暗くする' : 'しない') + '</button></div>' +
    '<div class="set-line"><span>テーマの色（ボタン・本棚・通帳）</span></div><div class="swatches">' + BANK_COLORS.map(c => '<button type="button" data-bank="' + c[0] + '" class="' + (settings.bank === c[0] ? 'on' : '') + '" style="background:' + c[1] + '" aria-label="テーマの色 ' + c[0] + '"></button>').join('') + '</div></div>';
  $('preV2Btn').style.display = localStorage.getItem('reading-log-pre-v2') ? '' : 'none';
}
$('settingsV2').addEventListener('click', e => {
  const t = e.target.closest('[data-theme-set],[data-toggle],[data-bank]');
  if(!t) return;
  if(t.dataset.themeSet) settings.theme = t.dataset.themeSet;
  if(t.dataset.toggle) settings[t.dataset.toggle] = !settings[t.dataset.toggle];
  if(t.dataset.bank) settings.bank = t.dataset.bank;
  saveSettings();
  renderSettings();
});
function downloadText(name, text){
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  URL.revokeObjectURL(url);
}
$('preV2Btn').addEventListener('click', () => downloadText('reading-log-before-update.json', localStorage.getItem('reading-log-pre-v2') || '[]'));

/* ---------- メモ（クイックメモ・付箋・感想をまとめて扱う） ---------- */
const readInbox = () => readJSON('reading-log-inbox', []);
function writeInbox(list){ const ok = writeJSON('reading-log-inbox', list); scheduleCloudBackup(); return ok; }
function findNote(id){
  const inbox = readInbox().find(n => n.id === id);
  if(inbox) return { note: inbox, bookId: '' };
  for(const b of books){
    const n = (plusOf(b).notes || []).find(x => x.id === id);
    if(n) return { note: n, bookId: b.id };
  }
  return null;
}
// 本をまたいだメモの一覧。付箋と感想は元の記録をそのまま見せるだけ
function allMemos(){
  const out = [];
  const addNote = (n, b) => out.push({ kind: 'note', id: n.id, book: b, type: noteTypeLabel(n.type), typeKey: n.type, text: n.body, date: n.createdAt ? dateOfMs(n.createdAt) : '', ts: n.createdAt || 0, imp: !!n.important, act: !!n.actionable || n.type === 'try', tags: n.tags || [], page: n.page || '' });
  readInbox().forEach(n => addNote(n, null));
  books.forEach(b => {
    (plusOf(b).notes || []).forEach(n => addNote(n, b));
    (b.memos || []).forEach((m, i) => {
      const text = [m.quote, m.insight].filter(Boolean).join('\n— ');
      if(!text) return;
      out.push({ kind: 'sticky', index: i, book: b, type: '付箋', typeKey: m.quote ? 'quote' : 'learn', text, date: m.date || '', ts: m.date ? dateToTime(m.date) : 0, tags: m.emotions || [], page: m.page || '' });
    });
    (b.impressions || []).forEach((imp, i) => {
      if(!imp || !imp.text) return;
      const d = imp.date || '';
      out.push({ kind: 'impression', index: i, book: b, type: '感想', typeKey: 'thought', text: imp.text, date: d, ts: d ? dateToTime(d) : 0, tags: [] });
    });
  });
  return out.sort((a, b) => b.ts - a.ts);
}
function noteCardHTML(m, hideBook){
  const key = m.kind === 'note' ? 'note|' + m.id : m.kind + '|' + m.book.id + '|' + m.index;
  const foot = [];
  if(!hideBook) foot.push(m.book ? '『' + oneLine(m.book.title) + '』' : '本は未設定');
  if(m.page) foot.push('p.' + m.page);
  if(m.imp) foot.push('重要');
  if(m.act) foot.push('実践');
  (m.tags || []).forEach(t => foot.push('#' + t));
  return '<div class="note" data-memo="' + esc(key) + '"' + (m.kind === 'note' ? ' data-find-key="note:' + esc(m.id) + '"' : '') + '>' +
    '<div class="note-top"><span class="note-type">' + esc(m.type) + '</span><span class="num">' + (m.date ? esc(m.date.replace(/-/g, '.')) : '') + '</span></div>' +
    '<div class="note-body">' + esc(m.text) + '</div>' +
    (foot.length ? '<div class="note-foot">' + foot.map(f => '<span>' + esc(f) + '</span>').join('') + '</div>' : '') + '</div>';
}
// メモ一覧・詳細のメモを押したとき
function handleMemoClick(e){
  const card = e.target.closest('[data-memo]');
  if(!card) return false;
  const [kind, a, i] = card.dataset.memo.split('|');
  if(kind === 'note'){ openMemoSheet({ noteId: a }); return true; }
  const b = bookById(a);
  if(!b) return true;
  openDetail(a);
  const target = document.querySelector('#detailBody [data-find-key="' + (kind === 'sticky' ? 'memo' : 'impression') + ':' + i + '"]');
  if(target){ target.scrollIntoView({ block: 'center' }); target.classList.add('find-focus', 'expanded'); }
  return true;
}

/* ---------- シート ---------- */
const sheet = $('v2Sheet');
function openSheet(title, html){
  $('v2SheetTitle').textContent = title;
  $('v2SheetBody').onclick = $('v2SheetBody').oninput = null;
  $('v2SheetBody').innerHTML = html;
  sheet.classList.add('show');
  return $('v2SheetBody');
}
function closeSheet(){ sheet.classList.remove('show'); $('v2SheetBody').innerHTML = ''; }
$('v2SheetClose').addEventListener('click', closeSheet);
sheet.addEventListener('click', e => { if(e.target === sheet) closeSheet(); });

function bookOptions(selected, emptyLabel){
  const rank = b => b.status === 'reading' ? 0 : b.status === 'stay' ? 1 : b.status === 'tsundoku' ? 2 : 3;
  const list = books.slice().sort((a, b) => rank(a) - rank(b) || sortTimeOf(b) - sortTimeOf(a));
  return (emptyLabel ? '<option value="">' + emptyLabel + '</option>' : '') +
    list.map(b => '<option value="' + esc(b.id) + '"' + (b.id === selected ? ' selected' : '') + '>' + esc(oneLine(b.title)) + (b.status === 'done' ? '' : '（' + statusLabelMap[b.status] + '）') + '</option>').join('');
}
// ホームで選んだ本をいちばん上に。ほかは最近さわった順
const currentReading = () => books.filter(b => b.status === 'reading').sort((a, b) => (b.id === settings.homeFirst) - (a.id === settings.homeFirst) || lastTouched(b) - lastTouched(a));
function lastTouched(b){
  const s = plusOf(b).sessions || [];
  return Math.max(s.length ? s[s.length - 1].end : 0, sortTimeOf(b));
}

function openQuickMenu(){
  const icon = d => '<svg viewBox="0 0 24 24">' + d + '</svg>';
  const target = activeSession ? bookById(activeSession.bookId) : currentReading()[0];
  const el = openSheet('なにをする？',
    '<button type="button" class="quick-action" data-q="quote">' + icon('<path d="M7 7h4v5a4 4 0 0 1-4 4M15 7h4v5a4 4 0 0 1-4 4"/>') + '<span>引用・セリフを残す<small>読んでいる途中の付箋。声でも入ります</small></span></button>' +
    '<button type="button" class="quick-action" data-q="memo">' + icon('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>') + '<span>クイックメモ<small>思いついたことを、そのまま</small></span></button>' +
    '<button type="button" class="quick-action" data-q="read">' + icon('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M9 2h6"/>') + '<span>' + (activeSession ? 'タイマーの画面を開く' : 'タイマーを始める') + '<small>' + (activeSession && target ? esc(oneLine(target.title)) : '読書・メモ・調べもの') + '</small></span></button>' +
    '<button type="button" class="quick-action" data-q="add">' + icon('<path d="M12 5v14M5 12h14"/>') + '<span>本を追加<small>バーコード・題名検索も使えます</small></span></button>');
  el.querySelectorAll('[data-q]').forEach(btn => btn.addEventListener('click', () => {
    closeSheet();
    if(btn.dataset.q === 'quote') openQuoteSheet(target ? target.id : '');
    else if(btn.dataset.q === 'memo') openMemoSheet({});
    else if(btn.dataset.q === 'add') openFormNew();
    else if(activeSession) openReading();
    else openStartSheet();
  }));
}
$('v2Fab').addEventListener('click', openQuickMenu);

/* クイックメモ：本は後からでもよい。書きかけは端末に控えておく */
function openMemoSheet(opts){
  const found = opts.noteId ? findNote(opts.noteId) : null;
  if(opts.noteId && !found) return;
  const draft = found ? null : readJSON(DRAFT_KEY, null);
  const reading = activeSession ? bookById(activeSession.bookId) : currentReading()[0];
  const src = found ? found.note : (draft || {});
  const defaultBook = found ? found.bookId : (opts.bookId || (draft && draft.bookId) || (reading ? reading.id : ''));
  let type = src.type || 'thought';
  const flags = { important: !!src.important, actionable: !!src.actionable };
  const el = openSheet(found ? 'メモを直す' : 'クイックメモ',
    '<textarea class="v2-input" id="memoBody" placeholder="感じたこと・気になった一文・学び… キーボードのマイクで声でも入ります">' + esc(src.body || '') + '</textarea>' +
    '<button type="button" class="v2-btn fill" id="memoSave" style="width:100%;margin-top:10px;padding:14px;">保存</button>' +
    '<label class="v2-label">本（あとから紐づけてもよい）</label><div class="v2-chips" id="memoBookPicks" style="margin-bottom:8px"></div><select class="v2-input" id="memoBook">' + bookOptions(defaultBook, '本を選ばない') + '</select>' +
    '<label class="v2-label">種類</label><div class="v2-chips" id="memoTypes">' + NOTE_TYPES.map(t => '<button type="button" class="v2-chip' + (t[0] === type ? ' on' : '') + '" data-type="' + t[0] + '">' + t[1] + '</button>').join('') + '</div>' +
    '<label class="v2-label">印</label><div class="v2-chips" id="memoFlags">' + [['important', '重要'], ['actionable', '実践する']].map(f => '<button type="button" class="v2-chip' + (flags[f[0]] ? ' on' : '') + '" data-flag="' + f[0] + '">' + f[1] + '</button>').join('') + '</div>' +
    '<label class="v2-label">タグ（空白か「、」で区切る）</label><div class="v2-chips" id="memoTagPicks" style="margin-bottom:8px"></div><input class="v2-input" id="memoTags" value="' + esc((src.tags || []).join(' ')) + '">' +
    '<label class="v2-label">ページ</label><input class="v2-input" id="memoPage" type="number" inputmode="numeric" value="' + esc(src.page || '') + '">' +
    (found ? '<button type="button" class="v2-btn quiet" id="memoDelete" style="width:100%;margin-top:18px;color:var(--danger)">このメモを削除する</button>' : ''));
  const body = el.querySelector('#memoBody');
  const collect = () => ({
    body: body.value.trim(), type, tags: splitTags(el.querySelector('#memoTags').value), page: el.querySelector('#memoPage').value,
    important: flags.important, actionable: flags.actionable
  });
  const keepDraft = () => { if(!found) writeJSON(DRAFT_KEY, body.value.trim() ? Object.assign(collect(), { bookId: el.querySelector('#memoBook').value }) : null); };
  el.addEventListener('input', keepDraft);
  bindMemoPicks(el, keepDraft);
  el.querySelector('#memoTypes').addEventListener('click', e => {
    const c = e.target.closest('[data-type]'); if(!c) return;
    type = c.dataset.type;
    el.querySelectorAll('[data-type]').forEach(x => x.classList.toggle('on', x === c));
    keepDraft();
  });
  el.querySelector('#memoFlags').addEventListener('click', e => {
    const c = e.target.closest('[data-flag]'); if(!c) return;
    flags[c.dataset.flag] = !flags[c.dataset.flag];
    c.classList.toggle('on', flags[c.dataset.flag]);
    keepDraft();
  });
  el.querySelector('#memoSave').addEventListener('click', () => {
    const data = collect();
    if(!data.body){ showToast('メモが空です'); body.focus(); return; }
    saveNote(found, el.querySelector('#memoBook').value, data);
    writeJSON(DRAFT_KEY, null);
    closeSheet();
    refreshActive();
    showToast('メモを保存しました');
  });
  const del = el.querySelector('#memoDelete');
  if(del) del.addEventListener('click', () => {
    if(!confirm('このメモを削除しますか？')) return;
    removeNote(found);
    closeSheet();
    refreshActive();
  });
  if(!found) body.focus();
}
function removeNote(found){
  if(found.bookId) updateBook(found.bookId, p => { p.notes = (p.notes || []).filter(n => n.id !== found.note.id); });
  else writeInbox(readInbox().filter(n => n.id !== found.note.id));
}
function saveNote(found, bookId, data){
  const now = Date.now();
  const note = Object.assign({}, found ? found.note : { id: newId('n'), createdAt: now }, data, { updatedAt: now });
  if(found && found.bookId === bookId && bookId){
    updateBook(bookId, p => { p.notes = p.notes.map(n => n.id === note.id ? note : n); });
    return;
  }
  // 先に新しい場所へ入れてから、前の場所から外す（途中で失敗しても消えないように）
  if(bookId && bookById(bookId)) updateBook(bookId, p => { p.notes = (p.notes || []).concat(note); });
  else {
    const list = readInbox();
    const i = list.findIndex(n => n.id === note.id);
    if(i >= 0) list[i] = note; else list.push(note);
    if(!writeInbox(list)) return;
  }
  if(found && found.bookId !== (bookById(bookId) ? bookId : '')) removeNote(found);
}
function splitTags(s){ return Array.from(new Set(String(s || '').split(/[\s、,，#＃]+/).filter(Boolean))); }

/* ---------- 読書セッション（タイマー） ---------- */
// start が 0 の間は「開始前」（画面を開いただけで、まだ測っていない）
const baseElapsedOf = s => s.start ? Math.max(0, (s.pausedAt || Date.now()) - s.start - (s.pausedMs || 0)) : 0;
const elapsedOf = s => s.start ? Math.max(0, baseElapsedOf(s) + (s.adjustMs || 0)) : 0;
const pageNum = v => { const n = parseInt(v, 10); return n >= 0 ? n : null; };
// その回に読んだページ数。読み始めと終わりの両方がある回だけ数える
const sessionPages = s => s.startPage != null && s.endPage != null && s.endPage > s.startPage ? s.endPage - s.startPage : 0;
function speedOf(list){
  let pages = 0, ms = 0, counted = 0;
  list.forEach(s => { const n = sessionPages(s); if(n){ pages += n; ms += s.elapsed; counted++; } });
  return { pages, ms, counted, total: list.length, perPage: pages ? ms / pages : 0 };
}
function perPageText(ms){
  const s = Math.round(ms / 1000);
  return s < 60 ? s + '秒' : Math.floor(s / 60) + '分' + (s % 60 ? (s % 60) + '秒' : '');
}
function openStartSheet(){
  if(!books.length){ showToast('先に本を追加してください'); openFormNew(); return; }
  const def = currentReading()[0];
  const memoWaiting = b => { const p = phaseOf(b); return !!p && p !== 'complete'; };
  const list = books.filter(b => b.status !== 'done' || memoWaiting(b)).sort((a, b) => (b === def) - (a === def) || memoWaiting(a) - memoWaiting(b) || lastTouched(b) - lastTouched(a));
  const row = b => '<button type="button" class="quick-action" data-start="' + esc(b.id) + '">' + coverHTML(b) + '<span>' + esc(oneLine(b.title)) + '<small>' + (memoWaiting(b) ? phaseLabel(phaseOf(b)) : statusLabelMap[b.status]) + (b.author ? '・' + esc(b.author) : '') + '</small></span></button>';
  const el = openSheet('どの本にする？', (list.length ? list.map(row).join('') : '<div class="v2-empty">読みかけの本がありません</div>') +
    '<label class="v2-label">ほかの読了した本</label><select class="v2-input" id="startOther"><option value="">本を選ぶ</option>' + bookOptions('') + '</select>');
  el.querySelectorAll('[data-start]').forEach(btn => btn.addEventListener('click', () => { closeSheet(); startSession(btn.dataset.start); }));
  el.querySelector('#startOther').addEventListener('change', e => { if(e.target.value){ const id = e.target.value; closeSheet(); startSession(id); } });
}
// 「読書を始める」は準備の画面を開くだけ。時間は「開始」を押してから測る
function startSession(bookId){
  if(activeSession && activeSession.start){ openReading(); return; }
  const b = bookById(bookId);
  if(!b) return;
  activeSession = { id: newId('s'), bookId, start: 0, pausedAt: 0, pausedMs: 0, startPage: b.status === 'done' ? null : currentPageOf(b) || null, mascot: pickMascot() };
  writeJSON(SESSION_KEY, activeSession);
  openReading();
}
function beginTimer(){
  const s = activeSession;
  if(!s) return;
  if(s.start){
    if(s.pausedAt){ s.pausedMs += Date.now() - s.pausedAt; s.pausedAt = 0; }
  } else {
    s.start = Date.now();
    const b = bookById(s.bookId);
    // 積読・ステイの本は、読み始めたので「読書中」にする（読了した本の読み返しは何も変えない）
    if(b && (b.status === 'tsundoku' || b.status === 'stay')){
      b.status = 'reading';
      if(!b.startDate) b.startDate = todayStr();
      saveBooks(); cloudSetBook(b);
      showToast('「読書中」にしました');
    }
  }
  writeJSON(SESSION_KEY, s);
  renderReading(); renderMini();
}
function openReading(){ if(!activeSession) return; ui.readingOpen = true; renderReading(); renderMini(); }
function closeReading(){
  if(activeSession && !activeSession.start){ endSession(); refreshActive(); return; }   // 開始前に閉じたら何も残さない
  ui.readingOpen = false; renderReading(); refreshActive();
}
function renderReading(){
  const el = $('readingOverlay');
  el.classList.toggle('show', !!(activeSession && ui.readingOpen));
  el.classList.toggle('looking', !!(activeSession && activeSession.lookingAt));
  el.classList.toggle('aside', !!(activeSession && activeSession.parent && !activeSession.lookingAt));
  if(!activeSession || !ui.readingOpen){ el.innerHTML = ''; return; }
  if(activeSession.lookingAt){ renderLookup(); return; }
  const b = bookById(activeSession.bookId);
  const kind = kindOf(activeSession), memo = kind === 'memo', lookOnly = kind === 'lookup';
  const ready = !activeSession.start, paused = !!activeSession.pausedAt;
  const main = activeSession.parent ? bookById(activeSession.parent.bookId) : null;
  const aside = !!activeSession.parent;
  const looked = lookupSummary([activeSession]);
  const btn = (act, label, off, fill) => '<button type="button" class="v2-btn' + (fill ? ' fill' : '') + '" data-r="' + act + '"' + (off ? ' disabled' : '') + '>' + label + '</button>';
  const memoDone = !!b && b.status === 'done';   // 読了した本は、メモを一番目立たせる
  const state = lookOnly ? '調べもの・一時停止中' : memo ? 'メモ・' + PASS_LABEL[activeSession.pass] + (paused ? '・一時停止中' : '') :
    aside ? 'ちょい読み' + (paused ? '・一時停止中' : '中…') : ready ? '開始前' : paused ? '一時停止中' : '読書中…';
  const kindBtn = (k, label, sub, fill) => '<button type="button" class="v2-btn' + (fill ? ' fill' : '') + '" data-r="kind" data-k="' + k + '">' + label + '<small>' + sub + '</small></button>';
  const buttons = ready
    ? '<div class="v2-sub kind-hint">何の時間？ 押すとすぐ測り始めます</div><div class="kind-btns">' + kindBtn('read', '読書', '1周目', !memoDone) + kindBtn('memo', 'メモ', '2・3周目', memoDone) + kindBtn('lookup', '調べもの', '言葉・漢字') + '</div>' + btn('quote', '引用を残す').replace('v2-btn', 'v2-btn wide')
    : lookOnly ? btn('lookup', '再開', false, true) + btn('end', '終える')
    : btn('start', '再開', !paused, paused) + btn('pause', '一時停止', paused) + btn('lookup', '調べる') + btn('quote', memo ? '付箋を記録' : '引用') +
      (memo ? (activeSession.pass === 2 ? '<button type="button" class="v2-btn wide" data-r="pass">記録（3周目）へ進む</button>' : '') + '<button type="button" class="v2-btn' + (paused ? '' : ' fill') + ' wide" data-r="end">メモを終える</button>'
        : aside ? '<button type="button" class="v2-btn fill wide" data-r="back">記録して『' + esc(main ? oneLine(main.title) : '元の本') + '』に戻る</button>'
        : btn('aside', '別の本をちょい読み') + btn('end', '読書終了', false, !paused));
  el.innerHTML = '<button type="button" class="v2-btn quiet small close" data-r="close">' + (ready ? 'やめる' : '閉じる（計測は続きます）') + '</button>' +
    (ready || lookOnly || !settings.frog ? coverHTML(b) : mascotButtonHTML(activeSession)) + '<div class="state">' + state + '</div>' +
    '<h2>' + esc(b ? oneLine(b.title) : '本が見つかりません') + '</h2><div class="v2-sub">' + esc(b ? b.author : '') + '</div>' +
    '<div class="reading-time" id="readingTime"' + (settings.showTime ? '' : ' hidden') + '>' + clockText(lookOnly ? lookupMsOf(activeSession) : elapsedOf(activeSession)) + '</div>' +
    (aside && settings.showTime ? '<div class="nudge-secs"><button type="button" data-r="sec" data-by="-5">−5秒</button><button type="button" data-r="sec" data-by="5">＋5秒</button></div>' : '') +
    (looked && !lookOnly ? '<div class="v2-sub">調べもの ' + looked + '（' + (memo ? 'メモ' : '読書') + '時間には入りません）</div>' : '') +
    (settings.showPages && kind === 'read' ? '<div class="read-page"><label for="readStart">読み始めたページ</label><div><button type="button" data-r="minus" aria-label="1ページ戻す">−</button>' +
      '<input id="readStart" type="number" inputmode="numeric" min="0" placeholder="—" value="' + (activeSession.startPage == null ? '' : activeSession.startPage) + '">' +
      '<button type="button" data-r="plus" aria-label="1ページ進める">＋</button></div></div>' : '') +
    (settings.showPages && aside ? '<div class="read-page"><label for="readCount">読んだページ数</label><div><input id="readCount" type="number" inputmode="numeric" min="0" placeholder="—"></div></div>' +
      '<div class="read-page"><label for="readEnd">今のページ（任意）</label><div><input id="readEnd" type="number" inputmode="numeric" min="0" placeholder="—" value="' + (activeSession.endPage == null ? '' : activeSession.endPage) + '"></div></div>' : '') +
    '<div class="reading-btns">' + buttons + '</div>';
  showReadCount();
}
// ちょい読み：「読んだページ数」と「今のページ」をそろえる
function showReadCount(){
  const c = $('readCount'), s = activeSession;
  if(c && s) c.value = s.endPage != null && s.endPage > (s.startPage || 0) ? s.endPage - (s.startPage || 0) : '';
}
/* ---------- 調べもの（読書の時計を止めて、別に測る） ---------- */
const lookupMsOf = s => (s.lookupMs || 0) + (s.lookingAt ? Math.max(0, Date.now() - s.lookingAt) : 0);
// 「3語・1分20秒」。何も調べていなければ空
function lookupSummary(list){
  const words = list.reduce((n, s) => n + (s.words || []).length, 0);
  const ms = list.reduce((n, s) => n + (s.lookupMs || 0), 0);
  return [words ? words + '語' : '', ms && settings.showTime ? durationText(ms) : ''].filter(Boolean).join('・');
}
function startLookup(){
  const s = activeSession;
  if(!s || !s.start || s.lookingAt) return;
  const now = Date.now();
  // 離席の一時停止中に調べ始めたら、離席はそこで終わり。ここからは調べもの
  if(s.pausedAt) s.pausedMs += now - s.pausedAt;
  s.pausedAt = s.lookingAt = now;
  ui.lookShown = '';
  writeJSON(SESSION_KEY, s);
  renderReading(); renderMini();
  const input = $('lookWord');
  if(input) input.focus();
}
// resume=true なら読書を再開、false なら止めたまま（離席）
function stopLookup(resume){
  const s = activeSession;
  if(!s || !s.lookingAt) return;
  const typed = $('lookWord') ? $('lookWord').value.trim() : '';
  if(typed) addWord(typed);
  const now = Date.now();
  s.lookupMs = (s.lookupMs || 0) + Math.max(0, now - s.lookingAt);
  s.pausedMs += now - s.pausedAt;
  s.lookingAt = 0;
  s.pausedAt = resume ? 0 : now;
  writeJSON(SESSION_KEY, s);
  renderReading(); renderMini();
}
function addWord(word){
  const s = activeSession;
  const w = oneLine(word).trim().slice(0, 60);
  if(!s || !w) return;
  if(!(s.words || []).some(x => x.w === w)) s.words = (s.words || []).concat({ w, at: Date.now() });
  writeJSON(SESSION_KEY, s);
  const list = $('lookWords');
  if(list) list.innerHTML = lookWordsHTML(s);
}
const lookWordsHTML = s => (s.words || []).map((x, i) => '<span class="look-chip"><button type="button" data-r="again" data-i="' + i + '">' + esc(x.w) + '</button><button type="button" data-r="unword" data-i="' + i + '" aria-label="' + esc(x.w) + 'を消す">×</button></span>').join('');
function renderLookup(){
  const s = activeSession;
  const b = bookById(s.bookId);
  const kind = kindOf(s);
  $('readingOverlay').innerHTML = '<button type="button" class="v2-btn quiet small close" data-r="close">閉じる（調べもの時間は続きます）</button>' +
    '<div class="state">調べもの中' + (kind === 'lookup' ? '' : '（' + (kind === 'memo' ? 'メモ' : '読書') + 'の時計は止まっています）') + '</div><div class="v2-sub">' + esc(b ? oneLine(b.title) : '') + '</div>' +
    '<div class="look-time num" id="lookTime"' + (settings.showTime ? '' : ' hidden') + '>' + clockText(lookupMsOf(s)) + '</div>' +
    '<form class="look-form" id="lookForm"><input class="v2-input" id="lookWord" type="search" enterkeyhint="search" autocomplete="off" autocapitalize="off" placeholder="分からない言葉・漢字"><button type="submit" class="v2-btn fill">調べる</button></form>' +
    '<div class="look-words" id="lookWords">' + lookWordsHTML(s) + '</div><div class="look-result" id="lookResult">' +
    '<div class="v2-sub">読めない漢字は、キーボードの手書き入力で入れられます。紙の辞書で引くときも、この画面のままにすれば時間が分かれます。</div></div>' +
    '<div class="reading-btns">' + (kind === 'lookup'
      ? '<button type="button" class="v2-btn fill wide" data-r="end">調べものを終える</button><button type="button" class="v2-btn wide" data-r="away">一時停止</button>'
      : '<button type="button" class="v2-btn fill wide" data-r="resume">' + (kind === 'memo' ? 'メモ' : '読書') + 'に戻る（再開）</button><button type="button" class="v2-btn wide" data-r="away">止めたまま離れる</button>') + '</div>';
  if(ui.lookShown) showMeaning(ui.lookShown);
}
// ウィクショナリーの本文から、日本語の意味の部分だけを取り出す
function japanesePart(text){
  const parts = String(text || '').split(/^==(?!=)\s*(.+?)\s*==\s*$/m);
  let body = '';
  for(let i = 1; i < parts.length; i += 2) if(/日本語|漢字/.test(parts[i])) body += parts[i + 1];
  const skip = /発音|語源|派生|関連|翻訳|脚注|参照|異表記|アナグラム|コード|字源|筆順|点字|熟語|成句|対義|類義|同音|諸言語|活用|複合/;
  const out = [];
  let hide = false;
  body.split('\n').forEach(line => {
    const t = line.trim();
    const head = t.match(/^={3,}\s*(.+?)\s*={3,}$/);
    if(head){ hide = skip.test(head[1]); if(!hide) out.push('【' + head[1] + '】'); }
    else if(t && !hide && !/^[―—]|〔[^〕]*年|会議録/.test(t)) out.push(t);   // 長い用例（本や議事録からの引用）は省く
  });
  // 中身の無い見出しは出さない
  return out.filter((t, i) => !(t.startsWith('【') && (!out[i + 1] || out[i + 1].startsWith('【')))).join('\n').slice(0, 600);
}
async function wikiExtract(host, word, intro){
  const url = 'https://' + host + '/w/api.php?action=query&prop=extracts&explaintext=1&redirects=1&format=json&origin=*' +
    (intro ? '&exintro=1' : '&exsectionformat=wiki') + '&titles=' + encodeURIComponent(word);
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 8000);
  try{
    const res = await fetch(url, { signal: ctl.signal });
    if(!res.ok) throw new Error('HTTP ' + res.status);
    const pages = ((await res.json()).query || {}).pages || {};
    return (Object.values(pages)[0] || {}).extract || '';
  } finally { clearTimeout(timer); }
}
const lookLink = (label, url) => '<a class="v2-btn small" href="' + url + '" target="_blank" rel="noopener">' + label + '</a>';
// 調べた結果の欄（言葉の下に「意味」「画像」の切り替え）。待つ間に別の言葉やタブに移っていたら描かない
function drawLook(word, tab, html){
  const el = $('lookResult');
  if(!el || ui.lookShown !== word || (ui.lookTab || 'mean') !== tab) return;
  const btn = (key, label) => '<button type="button" data-r="tab" data-t="' + key + '"' + (key === tab ? ' class="on" aria-pressed="true"' : ' aria-pressed="false"') + '>' + label + '</button>';
  el.innerHTML = '<b>' + esc(word) + '</b><div class="look-seg">' + btn('mean', '意味') + btn('img', '画像') + '</div>' + html;
}
// 画像：ウィキペディアの見出しの絵を先頭に、続けてウィキメディア（画像置き場）の検索結果
async function wikiImages(word){
  const get = async (host, params) => {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 8000);
    try{
      const res = await fetch('https://' + host + '/w/api.php?action=query&format=json&origin=*&' + params, { signal: ctl.signal });
      if(!res.ok) throw new Error('HTTP ' + res.status);
      return Object.values(((await res.json()).query || {}).pages || {});
    } finally { clearTimeout(timer); }
  };
  const got = await Promise.allSettled([
    get('ja.wikipedia.org', 'redirects=1&prop=pageimages&piprop=thumbnail%7Cname&pithumbsize=500&titles=' + encodeURIComponent(word)),
    get('commons.wikimedia.org', 'generator=search&gsrnamespace=6&gsrlimit=12&gsrsearch=' + encodeURIComponent(word + ' filetype:bitmap|drawing') + '&prop=imageinfo&iiprop=url&iiurlwidth=500')
  ]);
  if(got.every(g => g.status === 'rejected')) throw new Error('offline');
  const list = [];
  (got[0].value || []).forEach(p => { if(p.thumbnail) list.push({ name: p.pageimage || '', src: p.thumbnail.source, page: 'https://ja.wikipedia.org/wiki/' + encodeURIComponent(p.title) }); });
  (got[1].value || []).sort((a, b) => a.index - b.index).forEach(p => {
    const info = (p.imageinfo || [])[0];
    const name = String(p.title || '').replace(/^[^:]+:/, '').replace(/ /g, '_');
    if(info && info.thumburl && !list.some(x => x.name === name)) list.push({ name, src: info.thumburl, page: info.descriptionurl });
  });
  return list.slice(0, 12);
}
async function showImages(word){
  // Googleの画像は他のアプリの中に表示できないので、開くボタンを一番上に置く
  const google = '<div class="look-links top">' + lookLink('Google 画像で見る', 'https://www.google.com/search?udm=2&q=' + encodeURIComponent(word)) + '</div>';
  drawLook(word, 'img', google + '<div class="v2-sub">画像を探しています…</div>');
  let list;
  try{ list = await wikiImages(word); }
  catch(e){ drawLook(word, 'img', google + '<div class="v2-sub">画像を取り込めませんでした（通信を確かめてください）。</div>'); return; }
  const pic = x => '<figure class="look-pic"><button type="button" data-r="zoom" aria-label="大きくする・戻す"><img src="' + esc(x.src) + '" alt="' + esc(word) + 'の画像" loading="lazy" referrerpolicy="no-referrer"></button><a href="' + esc(x.page) + '" target="_blank" rel="noopener">この画像の説明を見る</a></figure>';
  drawLook(word, 'img', google + (list.length
    ? '<div class="look-pics">' + list.map(pic).join('') + '</div><div class="v2-sub">ウィキメディアの画像です。押すと大きくなります。違う絵が混ざるときは Google 画像へ。</div>'
    : '<div class="v2-sub">ここでは画像が見つかりませんでした。上のボタンで調べられます。</div>'));
}
async function showMeaning(word){
  ui.lookShown = word;
  if(ui.lookTab === 'img') return showImages(word);
  const q = encodeURIComponent(word);
  const links = '<div class="look-links">' + lookLink('Google', 'https://www.google.com/search?q=' + q + '+%E6%84%8F%E5%91%B3') +
    lookLink('コトバンク', 'https://kotobank.jp/search?q=' + q) + lookLink('Weblio', 'https://www.weblio.jp/content/' + q) + '</div>';
  const draw = html => drawLook(word, 'mean', html + links);
  draw('<div class="v2-sub">意味を調べています…</div>');
  const got = await Promise.allSettled([wikiExtract('ja.wiktionary.org', word), wikiExtract('ja.wikipedia.org', word, true)]);
  const dict = got[0].status === 'fulfilled' ? japanesePart(got[0].value) : '';
  const wiki = got[1].status === 'fulfilled' ? got[1].value.trim() : '';
  const card = (name, text) => text ? '<div class="look-card"><small>' + name + '</small>' + esc(text.length > 600 ? text.slice(0, 600) + '…' : text) + '</div>' : '';
  draw(card('ウィクショナリー（辞書）', dict) + card('ウィキペディア', wiki.length > 300 ? wiki.slice(0, 300) + '…' : wiki) ||
    '<div class="v2-sub">' + (got.every(g => g.status === 'rejected') ? '意味を取り込めませんでした（通信を確かめてください）。言葉は記録しました。' : 'ここでは見つかりませんでした。下のボタンで調べられます。') + '</div>');
}
$('readingOverlay').addEventListener('submit', e => {
  e.preventDefault();
  const input = $('lookWord');
  const w = input ? oneLine(input.value).trim().slice(0, 60) : '';
  if(!w) return;
  addWord(w);
  input.value = ''; input.blur();
  ui.lookTab = 'mean';   // 新しい言葉はまず意味から
  showMeaning(w);
});
// 読み込めなかった画像は枠ごと消す
$('readingOverlay').addEventListener('error', e => {
  const fig = e.target.closest && e.target.closest('.look-pic');
  if(fig) fig.remove();
}, true);
/* ---------- ちょい読み（元の本は止めて、別の本を短い1回として記録する） ---------- */
function openAsideSheet(){
  const s = activeSession;
  if(!s || !s.start || s.parent) return;
  // いつもちょい読みする本を上に
  const lastAside = b => (plusOf(b).sessions || []).reduce((t, x) => x.aside ? Math.max(t, x.end) : t, 0);
  const list = books.filter(b => b.id !== s.bookId && (lastAside(b) || b.status === 'reading' || b.status === 'stay'))
    .sort((a, b) => lastAside(b) - lastAside(a) || lastTouched(b) - lastTouched(a)).slice(0, 12);
  const row = b => '<button type="button" class="quick-action" data-aside="' + esc(b.id) + '">' + coverHTML(b) + '<span>' + esc(oneLine(b.title)) + '<small>' + (lastAside(b) ? '前にもちょい読み・' : '') + statusLabelMap[b.status] + '</small></span></button>';
  const el = openSheet('どの本をちょい読みする？', '<div class="v2-sub" style="margin-bottom:10px">いまの本の時計は止まります。戻るボタンを押すと、読んだ時間がその本に記録されます。</div>' + list.map(row).join('') +
    '<label class="v2-label">ほかの本</label><select class="v2-input" id="asideOther"><option value="">本を選ぶ</option>' + bookOptions('') + '</select>');
  el.querySelectorAll('[data-aside]').forEach(btn => btn.addEventListener('click', () => { closeSheet(); startAside(btn.dataset.aside); }));
  el.querySelector('#asideOther').addEventListener('change', e => { if(e.target.value){ const id = e.target.value; closeSheet(); startAside(id); } });
}
function startAside(bookId){
  const main = activeSession;
  const b = bookById(bookId);
  if(!main || !main.start || main.parent || !b) return;
  if(bookId === main.bookId){ showToast('いま読んでいる本です'); return; }
  if(!main.pausedAt) main.pausedAt = Date.now();
  activeSession = { id: newId('s'), bookId, start: 0, pausedAt: 0, pausedMs: 0, startPage: b.status === 'done' ? null : currentPageOf(b) || null, parent: main, mascot: pickMascot() };
  beginTimer();
}
// 1回分を本の記録に入れる
function recordSession(bookId, s, ms, startPage, endPage, total){
  const end = Date.now();
  const rec = { id: s.id, start: s.start, end, elapsed: ms, paused: Math.max(0, end - s.start - elapsedOf(s) - (s.lookupMs || 0)), startPage, endPage };
  if(s.lookupMs) rec.lookupMs = s.lookupMs;
  if((s.words || []).length) rec.words = s.words;
  if(s.parent) rec.aside = true;
  updateBook(bookId, plus => {
    plus.sessions = (plus.sessions || []).concat(rec);
    if(endPage) plus.currentPage = endPage;
    if(total) plus.totalPages = total;
  });
}
function finishAside(){
  const s = activeSession;
  if(!s || !s.parent) return;
  const ms = elapsedOf(s), b = bookById(s.bookId);
  // 開いてすぐ戻ったときは、記録を残さない
  const keep = !!b && (ms >= 5000 || !!s.lookupMs || (s.words || []).length > 0);
  const startPage = s.startPage, endPage = pageNum(s.endPage);
  if(keep) recordSession(b.id, s, ms, startPage, endPage != null && (startPage == null || endPage >= startPage) ? endPage : null);
  endSession(); openReading(); refreshActive();
  showToast((keep ? '『' + oneLine(b.title) + '』' + durationText(ms) + 'を記録。' : '') + '元の本は止まっています。「再開」を押してください');
}
$('readingOverlay').addEventListener('input', e => {
  if(e.target.id === 'readCount' && activeSession){
    const n = pageNum(e.target.value);
    activeSession.endPage = n ? (activeSession.startPage || 0) + n : null;
    $('readEnd').value = n ? activeSession.endPage : '';
    writeJSON(SESSION_KEY, activeSession);
    return;
  }
  const key = e.target.id === 'readStart' ? 'startPage' : e.target.id === 'readEnd' ? 'endPage' : '';
  if(!key || !activeSession) return;
  activeSession[key] = pageNum(e.target.value);
  writeJSON(SESSION_KEY, activeSession);
  showReadCount();
});
$('readingOverlay').addEventListener('click', e => {
  const t = e.target.closest('[data-r]');
  if(!t || !activeSession) return;
  const act = t.dataset.r;
  if(act === 'close') closeReading();
  else if(act === 'quote') openQuoteSheet(activeSession.bookId);
  else if(act === 'end') openEndSheet();
  else if(act === 'start') beginTimer();
  else if(act === 'kind') startKind(t.dataset.k);
  else if(act === 'pass') nextPass();
  else if(act === 'mascot') swapMascot();
  else if(act === 'sec'){
    // 5秒ずつ足し引き。0秒より前には戻さない
    const s = activeSession;
    s.adjustMs = Math.max(-baseElapsedOf(s), (s.adjustMs || 0) + Number(t.dataset.by) * 1000);
    writeJSON(SESSION_KEY, s);
    $('readingTime').textContent = clockText(elapsedOf(s));
  }
  else if(act === 'lookup') startLookup();
  else if(act === 'resume') stopLookup(true);
  else if(act === 'away') stopLookup(false);
  else if(act === 'aside') openAsideSheet();
  else if(act === 'back') finishAside();
  else if(act === 'again'){ const x = (activeSession.words || [])[t.dataset.i]; if(x) showMeaning(x.w); }
  else if(act === 'tab'){ ui.lookTab = t.dataset.t; showMeaning(ui.lookShown); }
  else if(act === 'zoom') t.parentNode.classList.toggle('big');
  else if(act === 'unword'){
    activeSession.words = (activeSession.words || []).filter((x, i) => i !== Number(t.dataset.i));
    writeJSON(SESSION_KEY, activeSession);
    $('lookWords').innerHTML = lookWordsHTML(activeSession);
  }
  else if(act === 'minus' || act === 'plus'){
    const input = $('readStart');
    input.value = Math.max(0, (pageNum(input.value) || 0) + (act === 'plus' ? 1 : -1));
    input.dispatchEvent(new Event('input', { bubbles: true }));
  } else if(act === 'pause'){
    activeSession.pausedAt = Date.now();
    writeJSON(SESSION_KEY, activeSession);
    renderReading(); renderMini();
  }
});
// ちょい読みを終えたときは、止めておいた元の本に戻る
function endSession(){ activeSession = (activeSession && activeSession.parent) || null; writeJSON(SESSION_KEY, activeSession); ui.readingOpen = false; closeSheet(); renderReading(); renderMini(); }
// 時間の入力欄（分と秒）
function timeFieldsHTML(id, label, ms){
  const t = ms == null ? null : Math.round(ms / 1000);
  const one = (suffix, value, unit) => '<span><input class="v2-input" id="' + id + suffix + '" type="number" inputmode="numeric" min="0" placeholder="0" value="' + value + '" aria-label="' + label + '（' + unit + '）">' + unit + '</span>';
  return '<label class="v2-label">' + label + '</label><div class="time-fields">' + one('Min', t == null ? '' : Math.floor(t / 60), '分') + one('Sec', t == null ? '' : t % 60, '秒') + '</div>';
}
// 欄を触っていなければ、測ったままの細かい時間を使う
function timeValue(el, id, ms){
  const val = suffix => Math.max(0, parseInt(el.querySelector('#' + id + suffix).value, 10) || 0);
  const typed = val('Min') * 60 + val('Sec');
  return ms != null && typed === Math.round(ms / 1000) ? ms : typed * 1000;
}
const wordsText = list => (list || []).map(x => x.w).join('、');
// 書き直した言葉の一覧。前からある言葉は調べた時刻を残す
function wordsFrom(text, old, at){
  return Array.from(new Set(String(text || '').split(/[、,，\n]+/).map(w => w.trim()).filter(Boolean)))
    .map(w => (old || []).find(x => x.w === w) || { w, at });
}
function speedPreview(start, end, ms){
  if(start != null && end != null && end < start) return '今のページが、読み始めたページより前になっています';
  const n = sessionPages({ startPage: start, endPage: end });
  return n ? n + 'ページ・1ページ ' + perPageText(ms / n) : 'ページが分からないときは空のままで大丈夫（あとから入れられます）';
}
function pageFieldsHTML(start, end){
  return '<div class="two-col"><div><label class="v2-label">読み始めたページ</label><input class="v2-input" id="endStart" type="number" inputmode="numeric" min="0" value="' + (start == null ? '' : start) + '"></div>' +
    '<div><label class="v2-label">今のページ</label><input class="v2-input" id="endPage" type="number" inputmode="numeric" min="0" data-base="' + (start || 0) + '" value="' + (end == null ? '' : end) + '"></div></div>' +
    readCountHTML('endRead') + pageStepHTML('endPage') + '<div class="v2-sub speed-preview" id="speedPreview"></div>';
}
function openEndSheet(){
  const s = activeSession;
  const b = bookById(s.bookId);
  if(kindOf(s) !== 'read'){
    if(s.lookingAt) stopLookup(false);   // 打ちかけの言葉も入れて、時間を締める
    openWorkSheet(s.bookId, s.id, s);
    return;
  }
  const elapsed = elapsedOf(s);
  const p = plusOf(b);
  const el = openSheet('読書終了',
    (b ? '<div style="font-weight:700;line-height:1.5">' + esc(oneLine(b.title)) + '</div>' : '<label class="v2-label">本を選ぶ</label><select class="v2-input" id="endBook">' + bookOptions('') + '</select>') +
    (settings.showPages ? pageFieldsHTML(s.startPage, s.endPage) : '') +
    timeFieldsHTML('end', '読んだ時間' + (elapsed > 4 * 3600000 ? '　※長いので、止め忘れなら直してください' : ''), elapsed) +
    (s.lookupMs || (s.words || []).length ? timeFieldsHTML('look', '調べもの時間（読んだ時間とは別）', s.lookupMs || 0) +
      '<label class="v2-label">調べた言葉（「、」で区切る）</label><input class="v2-input" type="text" id="endWords" value="' + esc(wordsText(s.words)) + '">' : '') +
    '<label class="v2-label">全部で何ページ（任意）</label><input class="v2-input" id="endTotal" type="number" inputmode="numeric" value="' + esc(p.totalPages || '') + '">' +
    (b && b.status !== 'done' ? '<div class="set-line" style="margin-top:12px"><span>この本を読了にする</span><button type="button" class="v2-chip" id="endDone">読了にする</button></div>' : '') +
    '<button type="button" class="v2-btn fill" id="endSave" style="width:100%;margin-top:16px;padding:14px">記録する</button>' +
    '<button type="button" class="v2-btn quiet" id="endDiscard" style="width:100%;margin-top:10px">記録せずにやめる</button>');
  const q = sel => el.querySelector(sel);
  const msOf = () => Math.max(1000, timeValue(el, 'end', elapsed) || elapsed);
  const startOf = () => q('#endStart') ? pageNum(q('#endStart').value) : s.startPage;
  const endOf = () => q('#endPage') ? pageNum(q('#endPage').value) : null;
  // 入れた途中のページは控えておく（閉じても消えない）
  el.oninput = () => {
    if(!q('#endPage')) return;
    s.startPage = startOf();
    s.endPage = endOf();
    q('#endPage').dataset.base = s.startPage || 0;
    writeJSON(SESSION_KEY, s);
    q('#speedPreview').textContent = speedPreview(s.startPage, s.endPage, msOf());
  };
  el.oninput();
  bindPageStep(el);
  bindReadCount(el, 'endRead', 'endPage', () => startOf() || 0);
  let done = false;
  const doneBtn = q('#endDone');
  if(doneBtn) doneBtn.addEventListener('click', () => {
    done = !done; doneBtn.classList.toggle('on', done);
    // 読み終えたなら、今のページは最後のページ
    const total = pageNum(q('#endTotal').value);
    if(done && total && q('#endPage') && !q('#endPage').value){ q('#endPage').value = total; el.oninput(); }
  });
  q('#endSave').addEventListener('click', () => {
    const bookId = b ? b.id : q('#endBook').value;
    if(!bookById(bookId)){ showToast('本を選んでください'); return; }
    const ms = msOf();
    const startPage = startOf(), endPage = endOf();
    if(startPage != null && endPage != null && endPage < startPage){ showToast('ページの数字を確かめてください'); return; }
    const total = pageNum(q('#endTotal').value);
    if(q('#endWords')){
      s.lookupMs = timeValue(el, 'look', s.lookupMs || 0);
      s.words = wordsFrom(q('#endWords').value, s.words, Date.now());
    }
    recordSession(bookId, s, ms, startPage, endPage, total);
    const looked = lookupSummary([s]);
    const title = oneLine(bookById(bookId).title);
    const n = sessionPages({ startPage, endPage });
    el.oninput = null;
    endSession();
    if(done) markDone(bookId);
    else showToast((n ? durationText(ms) + 'で' + n + 'ページ。1ページ ' + perPageText(ms / n) : '『' + title + '』を' + durationText(ms) + '読みました') + (looked ? '（調べもの ' + looked + '）' : ''));
    refreshActive();
  });
  q('#endDiscard').addEventListener('click', () => {
    if(!confirm('今回の読書時間は残りません。よいですか？')) return;
    el.oninput = null;
    endSession(); refreshActive();
  });
}
// 記録した回をあとから直す・タイマーを使わなかった回を足す
function openSessionSheet(bookId, sessionId){
  const b = bookById(bookId);
  if(!b) return;
  const old = (plusOf(b).sessions || []).find(x => x.id === sessionId) || null;
  const date = old ? dateOfMs(old.start) : todayStr();
  const el = openSheet(old ? '読書の記録を直す' : '読書の記録を足す',
    '<div style="font-weight:700;line-height:1.5">' + esc(oneLine(b.title)) + '</div>' +
    pageFieldsHTML(old ? old.startPage : currentPageOf(b) || null, old ? old.endPage : null) +
    timeFieldsHTML('end', '読んだ時間', old ? old.elapsed : null) +
    timeFieldsHTML('look', '調べもの時間（任意）', old && old.lookupMs ? old.lookupMs : null) +
    '<label class="v2-label">調べた言葉（任意・「、」で区切る）</label><input class="v2-input" type="text" id="endWords" value="' + esc(wordsText(old && old.words)) + '">' +
    '<label class="v2-label">読んだ日</label><input class="v2-input" id="sesDate" type="date" value="' + date + '" max="' + todayStr() + '">' +
    '<button type="button" class="v2-btn fill" id="sesSave" style="width:100%;margin-top:16px;padding:14px">保存</button>' +
    (old ? '<button type="button" class="v2-btn quiet" id="sesDelete" style="width:100%;margin-top:10px;color:var(--danger)">この記録を削除する</button>' : ''));
  const q = sel => el.querySelector(sel);
  const msOf = () => timeValue(el, 'end', old ? old.elapsed : null);
  el.oninput = () => {
    const start = pageNum(q('#endStart').value);
    q('#endPage').dataset.base = start || 0;
    q('#speedPreview').textContent = msOf() ? speedPreview(start, pageNum(q('#endPage').value), msOf()) : '';
  };
  el.oninput();
  bindPageStep(el);
  bindReadCount(el, 'endRead', 'endPage', () => pageNum(q('#endStart').value) || 0);
  q('#sesSave').addEventListener('click', () => {
    const ms = msOf(), day = q('#sesDate').value || date;
    const startPage = pageNum(q('#endStart').value), endPage = pageNum(q('#endPage').value);
    if(!ms){ showToast('読んだ時間を入れてください'); return; }
    if(startPage != null && endPage != null && endPage < startPage){ showToast('ページの数字を確かめてください'); return; }
    const start = old && day === date ? old.start : new Date(day + 'T' + (old ? new Date(old.start).toTimeString().slice(0, 8) : '12:00:00')).getTime();
    const rec = Object.assign({ id: newId('s'), paused: 0, manual: true }, old, { start, end: start + ms, elapsed: ms, startPage, endPage });
    rec.lookupMs = timeValue(el, 'look', old && old.lookupMs ? old.lookupMs : null);
    rec.words = wordsFrom(q('#endWords').value, old && old.words, start);
    if(!rec.lookupMs) delete rec.lookupMs;
    if(!rec.words.length) delete rec.words;
    updateBook(bookId, plus => {
      plus.sessions = (plus.sessions || []).filter(x => x.id !== rec.id).concat(rec).sort((a, c) => a.start - c.start);
      if(endPage && endPage > (plus.currentPage || 0)) plus.currentPage = endPage;
    });
    el.oninput = null;
    closeSheet(); refreshActive();
  });
  if(old) q('#sesDelete').addEventListener('click', () => {
    if(!confirm('この読書時間の記録を削除しますか？')) return;
    updateBook(bookId, plus => { plus.sessions = plus.sessions.filter(x => x.id !== old.id); });
    el.oninput = null;
    closeSheet(); refreshActive();
  });
}
function renderMini(){
  const el = $('miniReading');
  const active = document.querySelector('.app-screen.active');
  const onTab = !!active && /^screen(Home|List|Stats|Settings)$/.test(active.id);
  const show = !!activeSession && onTab && !ui.readingOpen && !selectMode;
  el.classList.toggle('show', show);
  document.querySelector('.phone').classList.toggle('has-mini', show);
  if(!show) return;
  const b = bookById(activeSession.bookId);
  const looking = !!activeSession.lookingAt;
  const kind = kindOf(activeSession);
  const state = !activeSession.start ? '開始前' : looking ? '調べもの中' : kind === 'lookup' ? '調べもの・一時停止中' : kind === 'memo' ? 'メモ' + (activeSession.pausedAt ? '・一時停止中' : '中') : (activeSession.parent ? 'ちょい読み' : '') + (activeSession.pausedAt ? '一時停止中' : activeSession.parent ? '中' : '読書中');
  el.innerHTML = coverHTML(b) + '<span class="t">' + state + '・' + esc(b ? oneLine(b.title) : '') +
    '<b id="miniTime">' + (settings.showTime ? clockText(looking || kind === 'lookup' ? lookupMsOf(activeSession) : elapsedOf(activeSession)) : '') + '</b></span><button type="button" class="v2-btn small">開く</button>';
}
$('miniReading').addEventListener('click', openReading);
setInterval(() => {
  const looking = !!(activeSession && activeSession.lookingAt);
  if(!activeSession || !activeSession.start || (activeSession.pausedAt && !looking) || document.visibilityState === 'hidden') return;
  const t = clockText(looking ? lookupMsOf(activeSession) : elapsedOf(activeSession));
  const a = $(looking ? 'lookTime' : 'readingTime'), m = $('miniTime');
  if(a) a.textContent = t;
  if(m && settings.showTime) m.textContent = t;
}, 1000);

/* ---------- 集計（すべてここで数える。基準は読了日） ---------- */
const allSessions = () => books.reduce((out, b) => out.concat((plusOf(b).sessions || []).map(s => Object.assign({ book: b, date: dateOfMs(s.start) }, s))), []);
const doneList = () => books.filter(b => b.status === 'done');
function periodRange(kind, offset){
  const now = new Date();
  const y = now.getFullYear(), m = now.getMonth(), d = now.getDate();
  if(kind === 'week'){
    const mon = new Date(y, m, d - ((now.getDay() + 6) % 7) + offset * 7);
    const sun = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 6);
    return { from: toDateStr(mon), to: toDateStr(sun), label: mdText(toDateStr(mon)) + '〜' + mdText(toDateStr(sun)), prev: '前の週より' };
  }
  if(kind === 'month'){
    const a = new Date(y, m + offset, 1), z = new Date(y, m + offset + 1, 0);
    return { from: toDateStr(a), to: toDateStr(z), label: a.getFullYear() + '年' + (a.getMonth() + 1) + '月', prev: '前の月より' };
  }
  if(kind === 'year') return { from: (y + offset) + '-01-01', to: (y + offset) + '-12-31', label: (y + offset) + '年', prev: '前の年より' };
  return { from: '', to: '9999-99-99', label: 'これまで全部', prev: '' };
}
function totalsFor(range){
  const inRange = d => range.from === '' || (!!d && d >= range.from && d <= range.to);
  const done = doneList().filter(b => inRange(b.endDate));
  return {
    done,
    count: done.length,
    pages: done.reduce((s, b) => s + (plusOf(b).totalPages || 0), 0),
    noPages: done.filter(b => !plusOf(b).totalPages).length,
    time: allSessions().filter(s => inRange(s.date)).reduce((s, x) => s + x.elapsed, 0),
    memos: allMemos().filter(m => inRange(m.date)).length,
    money: done.reduce((s, b) => s + (plusOf(b).price || 0), 0)
  };
}
/* 通帳：読了の本を読了日順に並べて残高を足していく（1冊は1行だけ） */
function ledger(){
  let balance = 0;
  return doneList().filter(b => plusOf(b).price > 0)
    .sort((a, b) => (a.endDate || '').localeCompare(b.endDate || '') || (a.createdAt || 0) - (b.createdAt || 0))
    .map(b => ({ book: b, date: b.endDate || '', amount: plusOf(b).price, balance: (balance += plusOf(b).price) }));
}
const balanceNow = () => doneList().reduce((s, b) => s + (plusOf(b).price || 0), 0);

/* ---------- 定価・ページ数 ----------
   書誌（国会図書館・openBD）の本体価格に消費税10%を足したものを定価にする。
   ISBN が分かっている本だけ自動で入れる。題名だけの本は候補を見て自分で選ぶ。
   分からないときは空のまま（推測した金額は入れない）。 */
const taxIn = base => Math.floor(base * 110 / 100);
const bookIsbn = b => b.isbn || plusOf(b).isbn || '';
const BOOK_INFO_URL = 'https://gzayrjlhruhvklsidraw.supabase.co/functions/v1/book-info';
const PRICE_SOURCE_LABEL = { hanmoto: '版元ドットコム', openbd: 'openBD', ndl: '国会図書館', manual: '自分で入力', muse: 'クラウドで登録', official: '出版社公式' };
async function fetchHanmoto(isbn){
  if(!/^97[89]\d{10}$/.test(isbn)) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 14000);
  try{
    const res = await fetch(BOOK_INFO_URL + '?isbn=' + isbn, { headers: { apikey: SB_KEY }, signal: ctrl.signal });
    if(!res.ok) throw new Error('book-info ' + res.status);
    return await res.json();
  } finally { clearTimeout(timer); }
}
/* 出どころの順番：版元ドットコム(出版社が登録する今の定価) → openBD → 国会図書館(発売当時の定価のことがある) */
async function fetchPriceInfo(isbn, skipNdl){
  let base = 0, pages = 0, source = '', reached = false, ndlOk = false, official = false;
  try{
    const h = await fetchHanmoto(isbn);
    if(h){ reached = true; official = true; if(h.price){ base = h.price; source = 'hanmoto'; } if(h.pages) pages = h.pages; }
  }catch(e){ console.warn('版元ドットコムから定価を取れませんでした', e); }
  if(!base || !pages){
    try{
      const o = await fetchOpenBd(isbn);
      reached = true;
      if(o){ if(!base && o.price){ base = o.price; source = 'openbd'; } if(!pages && o.pages) pages = o.pages; }
    }catch(e){ console.warn('openBD から定価を取れませんでした', e); }
  }
  if((!base || !pages) && !skipNdl) try{
    const items = await fetchNdl({ isbn: isbn, cnt: 20 });
    reached = true; ndlOk = true;
    items.forEach(it => { if(!base && it.price){ base = it.price; source = 'ndl'; } if(!pages && it.pages && it.paper) pages = it.pages; });
  }catch(e){ console.warn('国会図書館から定価を取れませんでした', e); }
  if(base && pages) ndlOk = true;   // もう国会図書館に聞くことは無い
  return { base, pages, source, reached, ndlOk, official };
}
let fillingInfo = false;
const infoTried = new Set();   // この起動で調べた本（同じ本を何度も問い合わせない）
let infoRetry = 0;             // 国会図書館が混んでいたとき、少し待って調べ直した回数
/* ISBN で分からない本のページ数は、題名・出版社（・著者・判型）が合う紙の本から取る。
   版が違ってページ数がばらつくときは、どれか分からないので入れない。 */
async function findPagesByTitle(b){
  const publisher = foldText(cleanPublisher(b.publisher || '')).str;
  if(!publisher) return { pages: 0, ok: true };
  let items;
  try{ items = await fetchNdl({ title: oneLine(b.title), cnt: 60 }); }
  catch(e){ console.warn('国会図書館からページ数を取れませんでした', e); return { pages: 0, ok: false }; }
  const title = foldText(b.title).str, author = foldText(b.author || '').str;
  const found = items.filter(i => {
    if(!i.paper || !i.pages || foldText(i.title).str !== title) return false;
    const pub = foldText(cleanPublisher(i.publisher || '')).str;
    if(!pub || !(pub.includes(publisher) || publisher.includes(pub))) return false;
    if(author && i.authors.length && !i.authors.some(a => { const x = foldText(a).str; return x && (author.includes(x) || x.includes(author)); })) return false;
    const series = i.series || '';
    if(b.format === 'bunko') return /文庫/.test(series);
    if(b.format === 'shinsho') return /新書/.test(series);
    if(b.format === 'tankobon') return !/文庫|新書/.test(series);
    return true;
  }).map(i => i.pages);
  const same = found.length && Math.max(...found) - Math.min(...found) <= 8;
  return { pages: same ? found[0] : 0, ok: true };
}
// 前に国会図書館・openBD から入れた定価は、一度だけ出版社の今の定価で確かめ直す（自分で入れた金額は触らない）
const needsRecheck = b => ['ndl', 'openbd'].includes(plusOf(b).priceSource) && plusOf(b).priceVer !== 2;
const needsPrice = b => !!bookIsbn(b) && (!plusOf(b).priceChecked || needsRecheck(b));
const needsPages = b => !plusOf(b).totalPages && !plusOf(b).pagesChecked;
async function autoFillBookInfo(){
  if(fillingInfo || navigator.onLine === false) return;
  fillingInfo = true;
  let busy = 0, changed = 0;
  try{
    // ISBN の分かる本から調べる（定価は openBD でも取れるので、国会図書館が混んでいても進む）
    const targets = books.filter(b => (needsPrice(b) || needsPages(b)) && !infoTried.has(b.id)).sort((a, b) => !!bookIsbn(b) - !!bookIsbn(a));
    for(const t of targets){
      const isbn = bookIsbn(t);
      const skipNdl = busy >= 3;   // 国会図書館に続けて断られたら、いったん問い合わせをやめる
      if(skipNdl && !(isbn && needsPrice(t))) continue;
      let info = { base: 0, pages: 0, source: '', reached: true, ndlOk: true };
      if(isbn){
        info = await fetchPriceInfo(isbn, skipNdl);
        if(!info.reached) break;   // つながらないときは、次の機会にもう一度
      }
      let pagesOk = info.ndlOk;
      if(!info.pages && info.ndlOk && bookById(t.id) && needsPages(bookById(t.id))){
        if(isbn) await sleep(3000);
        const byTitle = await findPagesByTitle(t);
        info.pages = byTitle.pages;
        pagesOk = byTitle.ok;
      }
      if(pagesOk) busy = 0; else busy++;
      if(skipNdl && !info.base) continue;
      const now = bookById(t.id);
      if(!now) continue;
      const priceDone = !!isbn && (info.ndlOk || !!info.base);
      const pagesDone = pagesOk || !!info.pages;
      if(pagesDone && (priceDone || !isbn)) infoTried.add(t.id);
      const fix = needsRecheck(now) && info.source === 'hanmoto';
      const gotPrice = info.base && (!plusOf(now).price || fix), gotPages = info.pages && !plusOf(now).totalPages;
      const checked = needsRecheck(now) && info.official;
      if(priceDone || pagesDone || gotPrice || gotPages || checked){
        updateBook(t.id, p => {
          if(priceDone) p.priceChecked = true;
          if(pagesDone) p.pagesChecked = true;
          if(info.official) p.priceVer = 2;
          if(gotPrice){
            if(p.price !== taxIn(info.base)) p.priceAt = Date.now();
            p.price = taxIn(info.base); p.priceBase = info.base; p.priceSource = info.source;
          }
          if(gotPages) p.totalPages = info.pages;
        });
        if(gotPrice || gotPages) changed++;
      }
      await sleep(3000);   // 続けて問い合わせると断られるので、間をあける
    }
    if(changed && !sheet.classList.contains('show')) refreshActive();
    await fillSynopses();
  } finally {
    fillingInfo = false;
    if(busy >= 3 && infoRetry < 3){ infoRetry++; setTimeout(autoFillBookInfo, 5 * 60000); }
  }
}
function openPriceSheet(bookId){
  const b = bookById(bookId);
  if(!b) return;
  const p = plusOf(b);
  const el = openSheet('定価',
    '<div style="font-weight:700;line-height:1.5">' + esc(oneLine(b.title)) + '</div>' +
    '<label class="v2-label">定価（税込・円）</label><input class="v2-input" id="priceInput" type="number" inputmode="numeric" min="0" value="' + esc(p.price || '') + '" placeholder="本の裏表紙の金額">' +
    '<button type="button" class="v2-btn fill" id="priceSave" style="width:100%;margin-top:12px;padding:13px">この金額にする</button>' +
    '<label class="v2-label">書誌から探す（出版社と版を見て、持っている本と同じものを選ぶ）</label>' +
    '<button type="button" class="v2-btn" id="priceFind" style="width:100%">候補を探す</button><div id="priceCands"></div>');
  const apply = (price, extra) => {
    updateBook(bookId, plus => {
      plus.priceChecked = true;
      plus.priceVer = 2;
      plus.priceAt = Date.now();
      if(price){ plus.price = price; Object.assign(plus, extra); }
      else { delete plus.price; delete plus.priceBase; delete plus.priceSource; }
      if(extra.pages && !plus.totalPages) plus.totalPages = extra.pages;
      delete plus.pages;
    });
    closeSheet(); refreshActive();
  };
  el.querySelector('#priceSave').addEventListener('click', () => apply(parseInt(el.querySelector('#priceInput').value, 10) || 0, { priceSource: 'manual', priceBase: 0 }));
  el.querySelector('#priceFind').addEventListener('click', async e => {
    const btn = e.currentTarget, box = el.querySelector('#priceCands');
    btn.disabled = true; btn.textContent = '探しています…';
    let list = [], official = null;
    try{
      if(bookIsbn(b)){
        const h = await fetchHanmoto(bookIsbn(b)).catch(() => null);
        if(h && h.price) official = { title: oneLine(b.title), publisher: b.publisher, series: '', year: '', isbn: bookIsbn(b), price: h.price, pages: h.pages, paper: true, source: 'hanmoto' };
        list = await fetchNdl({ isbn: bookIsbn(b), cnt: 20 });
      }
      if(!list.some(i => i.price)) list = await fetchNdl({ title: oneLine(b.title), cnt: 40 });
    }catch(err){ console.warn('定価の候補を探せませんでした', err); }
    const want = foldText(b.title).str;
    const seen = new Set();
    list = list.filter(i => {
      const t = foldText(i.title).str, k = i.isbn + '|' + i.price;
      if(!i.price || !i.paper || seen.has(k) || !(want.includes(t) || t.includes(want))) return false;
      seen.add(k); return true;
    }).slice(0, 8);
    if(official) list = [official].concat(list);
    btn.disabled = false; btn.textContent = 'もう一度探す';
    box.innerHTML = list.length ? list.map((i, n) => '<button type="button" class="quick-action" data-cand="' + n + '" style="margin-top:10px"><span>' + yen(taxIn(i.price)) +
      '<small>' + esc([i.title + (i.volume ? ' ' + i.volume : ''), i.publisher, i.series, i.year, '本体' + num(i.price) + '円', i.source === 'hanmoto' ? '出版社の今の定価' : ''].filter(Boolean).join('・')) + '</small></span></button>').join('')
      : '<div class="v2-empty">定価の分かる候補が見つかりませんでした。裏表紙を見て入れてください。</div>';
    box.querySelectorAll('[data-cand]').forEach(c => c.addEventListener('click', () => {
      const i = list[+c.dataset.cand];
      apply(taxIn(i.price), { priceBase: i.price, priceSource: i.source || 'ndl', isbn: i.isbn || '', pages: i.pages || 0 });
    }));
  });
}

/* ---------- お金の記録：購入金額と、売ったときの内訳 ----------
   定価(price)は読書資産のもと。購入金額と売却は本人の記録用で、読書資産には入れない。
   手取りは保存せず「販売価格 − 手数料 − 送料」で毎回出す。 */
const SELL_FEE_RATE = 10;   // メルカリの販売手数料（％）。小数は切り捨て
const sellFee = price => Math.floor(price * SELL_FEE_RATE / 100);
const hasPaid = b => typeof plusOf(b).paid === 'number';
const soldOf = b => { const s = plusOf(b).sold; return s && s.price > 0 ? { price: s.price, fee: s.fee || 0, ship: s.ship || 0, net: s.price - (s.fee || 0) - (s.ship || 0) } : null; };
const signedYen = n => (n < 0 ? '−' : '') + num(Math.abs(n)) + '円';
function moneyTotals(list){
  const paid = list.filter(hasPaid), sold = list.map(soldOf).filter(Boolean);
  const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
  return { paidCount: paid.length, paid: sum(paid, b => plusOf(b).paid), soldCount: sold.length,
    net: sum(sold, s => s.net), gross: sum(sold, s => s.price), cut: sum(sold, s => s.fee + s.ship) };
}
function openPaidSheet(bookId){
  const b = bookById(bookId);
  if(!b) return;
  const el = openSheet('購入金額',
    '<div style="font-weight:700;line-height:1.5">' + esc(oneLine(b.title)) + '</div>' +
    '<label class="v2-label">実際に払った金額（円）</label><input class="v2-input" id="paidInput" type="number" inputmode="numeric" min="0" value="' + esc(hasPaid(b) ? plusOf(b).paid : '') + '" placeholder="分からなければ空欄">' +
    '<div class="v2-sub" style="margin-top:8px">もらった本は 0。空欄で保存すると「不明」に戻ります。</div>' +
    '<button type="button" class="v2-btn fill" id="paidSave" style="width:100%;margin-top:12px;padding:13px">保存</button>');
  el.querySelector('#paidSave').addEventListener('click', () => {
    const v = parseInt(el.querySelector('#paidInput').value, 10);
    updateBook(bookId, p => { if(v >= 0) p.paid = v; else delete p.paid; });
    closeSheet(); refreshActive();
  });
}
function openSoldSheet(bookId){
  const b = bookById(bookId);
  if(!b) return;
  const s = soldOf(b);
  const field = (id, label, value, hint) => '<label class="v2-label">' + label + '</label><input class="v2-input" id="' + id + '" type="number" inputmode="numeric" min="0" value="' + esc(value) + '" placeholder="' + hint + '">';
  // 送料0円も「0」と見えるようにする（esc は 0 をそのまま出す）
  const el = openSheet('売却の記録',
    '<div style="font-weight:700;line-height:1.5">' + esc(oneLine(b.title)) + '</div>' +
    field('soldPrice', '販売価格（円）', s ? s.price : '', '売れた金額') +
    field('soldFee', '販売手数料（円）', s ? s.fee : '', 'メルカリの' + SELL_FEE_RATE + '％が自動で入ります') +
    '<button type="button" class="v2-link" id="soldFeeAuto">手数料を' + SELL_FEE_RATE + '％で計算し直す</button>' +
    field('soldShip', '送料（円）', s ? s.ship : '', '自分が払った送料') +
    '<div class="sold-calc" id="soldCalc" aria-live="polite"></div>' +
    '<button type="button" class="v2-btn fill" id="soldSave" style="width:100%;margin-top:12px;padding:13px">保存</button>' +
    (s ? '<button type="button" class="v2-btn quiet" id="soldDelete" style="width:100%;margin-top:10px">売却の記録を消す</button>' : ''));
  const q = id => el.querySelector('#' + id);
  const val = id => Math.max(0, parseInt(q(id).value, 10) || 0);
  let autoFee = !s || s.fee === sellFee(s.price);   // 手数料を自分で直したら、自動で上書きしない
  const draw = () => {
    const price = val('soldPrice');
    q('soldCalc').innerHTML = price ? '<div class="v2-sub">販売' + num(price) + '円 − 手数料' + num(val('soldFee')) + '円 − 送料' + num(val('soldShip')) + '円</div><div>手取り <b class="num">' + signedYen(price - val('soldFee') - val('soldShip')) + '</b></div>'
      : '<div class="v2-sub">販売価格を入れると、手取りが出ます。</div>';
  };
  const calcFee = () => { q('soldFee').value = val('soldPrice') ? sellFee(val('soldPrice')) : ''; };
  q('soldPrice').addEventListener('input', () => { if(autoFee) calcFee(); draw(); });
  q('soldFee').addEventListener('input', () => { autoFee = false; draw(); });
  q('soldShip').addEventListener('input', draw);
  q('soldFeeAuto').addEventListener('click', () => { autoFee = true; calcFee(); draw(); });
  q('soldSave').addEventListener('click', () => {
    const price = val('soldPrice'), fee = val('soldFee'), ship = val('soldShip');
    if(!price){ showToast('販売価格を入れてください'); q('soldPrice').focus(); return; }
    updateBook(bookId, p => { p.sold = { price: price, fee: fee, ship: ship }; });
    closeSheet(); refreshActive();
    showToast('売却を記録しました。手取り ' + signedYen(price - fee - ship));
  });
  if(s) q('soldDelete').addEventListener('click', () => {
    if(!confirm('この本の売却の記録を消しますか？')) return;
    updateBook(bookId, p => { delete p.sold; });
    closeSheet(); refreshActive();
  });
  draw();
}

/* ---------- ホーム ---------- */
const unitsHTML = ms => durationText(ms).replace(/(時間|分|秒未満|秒)/g, '<small>$1</small>');
function renderHome(){
  const el = $('homeBody');
  const reading = currentReading();
  const today = todayStr();
  const stays = books.filter(b => b.status === 'stay');
  const recent = doneList().sort((a, b) => sortTimeOf(b) - sortTimeOf(a)).slice(0, 12);
  const next = books.filter(b => b.status === 'tsundoku').sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).slice(0, 12);
  const strip = (title, list) => list.length ? '<div class="v2-sec"><h2>' + title + '</h2></div><div class="home-strip">' + list.map(b =>
    '<button type="button" class="home-book" data-open="' + esc(b.id) + '">' + coverHTML(b) + '<span>' + esc(oneLine(b.title)) + '</span></button>').join('') + '</div>' : '';
  const nowCard = b => {
    const measured = speedOf(plusOf(b).sessions || []);
    const days = b.startDate ? Math.max(1, Math.round((dateToTime(today) - dateToTime(b.startDate)) / 86400000) + 1) : 0;
    const mine = activeSession && activeSession.bookId === b.id;
    return '<div class="v2-card home-now-card">' + frogPeekSVG() + '<div class="home-now">' + coverHTML(b, 'data-open="' + esc(b.id) + '"') + '<div class="home-now-info">' +
      '<div class="home-now-title" data-open="' + esc(b.id) + '">' + esc(oneLine(b.title)) + '</div><div class="v2-sub">' + esc(b.author) + '</div>' +
      '<div class="v2-sub" style="margin-top:8px">' + [days ? days + '日目' : '', settings.showTime && settings.showPages && measured.pages ? measured.pages + 'ページを' + durationText(measured.ms) : ''].filter(Boolean).join('・') + '</div>' + progressHTML(b) + '</div></div>' +
      '<div class="home-actions"><button type="button" class="v2-btn fill" data-start="' + esc(b.id) + '">' + (mine ? '読書中を開く' : '読書を始める') + '</button><button type="button" class="v2-btn" data-quote="' + esc(b.id) + '">＋ 引用・セリフ</button></div></div>';
  };
  const alsoRow = b => '<div class="also-row">' + coverHTML(b, 'data-top="' + esc(b.id) + '"') + '<div class="t" data-top="' + esc(b.id) + '"><b>' + esc(oneLine(b.title)) + '</b>' + progressHTML(b) + '</div>' +
    '<button type="button" class="v2-btn small fill" data-start="' + esc(b.id) + '">読む</button><button type="button" class="v2-btn small" data-quote="' + esc(b.id) + '">引用</button></div>';
  const week = totalsFor(periodRange('week', 0));
  const todays = allSessions().filter(s => s.date === today);
  const todayRead = speedOf(todays), todayTime = todays.reduce((a, s) => a + s.elapsed, 0);
  const todayText = todayRead.pages ? todayRead.pages + '<small>ページ</small> ' + unitsHTML(todayRead.ms) : unitsHTML(todayTime);
  const month = totalsFor(periodRange('month', 0));
  const cell = (k, v, tab) => '<div class="tappable" data-goto="' + tab + '"><div class="k">' + k + '</div><div class="v num">' + v + '</div></div>';
  el.innerHTML =
    '<div class="v2-head home-head"><h1>いま読んでいる本</h1><span>' + mdText(today) + '</span></div>' + nudgeHTML() +
    (reading.length ? nowCard(reading[0]) + (reading.length > 1 ? '<div class="v2-card home-also">' + reading.slice(1).map(alsoRow).join('') + '</div>' : '') : '<div class="v2-card v2-empty">読書中の本はありません。<br>右下の「＋」から本を追加するか、下の本を開いて始めましょう。</div>') +
    '<div class="bank home-bank" data-color="' + esc(settings.bank) + '">' +
      '<div class="home-bank-top tappable" data-goto="bank"><div class="k">今月の読書資産</div><div class="bal">' + num(month.money) + '<small>円</small></div>' +
      '<div class="sub">これまで ' + yen(balanceNow()) + '　通帳 ›</div></div>' +
      '<div class="home-bank-row">' +
      (settings.showTime ? cell('今日の記録', todayText, 'calendar') : cell('今週の読了', week.count + '<small>冊</small>', 'summary')) +
      cell('今月の読了', month.count + '<small>冊</small>', 'summary') + '</div></div>' +
    waitingImpressionHTML() + phaseListHTML() + inboxHTML() +
    strip('ひと休み中', stays) + strip('最近読んだ本', recent) + strip('次に読みたい本', next);
}
$('homeBody').addEventListener('click', e => {
  if(e.target.closest('.note') && handleMemoClick(e)) return;
  const t = e.target.closest('[data-open],[data-top],[data-start],[data-quote],[data-impress],[data-goto]');
  if(!t) return;
  if(t.dataset.top){
    settings.homeFirst = t.dataset.top;
    saveSettings(); renderHome();
    $('screenHome').scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  if(t.dataset.start) activeSession ? openReading() : startSession(t.dataset.start);
  else if(t.dataset.quote) openQuoteSheet(t.dataset.quote);
  else if(t.dataset.impress) openDoneSheet(t.dataset.impress);
  else if(t.dataset.open) openDetail(t.dataset.open);
  else openRecord(t.dataset.goto);
});
function goHome(){ renderHome(); showScreen('Home'); }
function openRecord(tab){ if(tab) ui.tab = tab; renderStats(); showScreen('Stats'); }

/* ---------- 記録 ---------- */
function renderRecord(){
  if(!['calendar', 'summary', 'bank', 'settings'].includes(ui.tab)) ui.tab = 'summary';
  document.querySelectorAll('#recTabs button').forEach(b => b.classList.toggle('on', b.dataset.rec === ui.tab));
  $('recAnalysis').hidden = true;
  const el = $('recBody');
  const isSettings = ui.tab === 'settings';
  $('recSettings').hidden = !isSettings;
  el.hidden = isSettings;
  $('v2Fab').classList.toggle('show', !isSettings);
  if(isSettings){ refreshDataMenuAuthUI(); refreshStorageInfo(); renderSettings(); return; }
  if(ui.tab === 'calendar') el.innerHTML = calendarHTML();
  else if(ui.tab === 'summary'){ el.innerHTML = summaryHTML(); tintSummary(); }
  else el.innerHTML = bankHTML();
}
function genreRows(list, valueOf, textOf){
  const map = new Map();
  list.forEach(b => {
    const major = b.majorCategory ? findMajor(b.majorCategory) : null;
    const label = major ? major.label : '未分類';
    map.set(label, (map.get(label) || 0) + valueOf(b));
  });
  const rows = Array.from(map).filter(r => r[1] > 0).sort((a, b) => b[1] - a[1]);
  const max = rows.length ? rows[0][1] : 1;
  return rows.map(r => '<div class="hbar"><span>' + esc(r[0]) + '</span><span class="tr"><i style="width:' + Math.round(r[1] / max * 100) + '%;display:block;background:' + genreColor((categories.find(c => c.label === r[0]) || {}).id) + '"></i></span><span class="val">' + textOf(r[1]) + '</span></div>').join('');
}
function stackHTML(list){
  if(!list.length) return '<div class="v2-empty">読了した本がここに積み上がります</div>';
  const sorted = list.slice().sort((a, b) => (b.endDate || '').localeCompare(a.endDate || ''));
  return frogSVG() + '<div class="stack">' + sorted.map((b, i) => {
    const pages = plusOf(b).totalPages || 250;
    const h = Math.max(20, Math.min(40, Math.round(pages / 12)));
    const w = 62 + ((b.coverColorIndex * 13 + oneLine(b.title).length * 7) % 30);
    return '<button type="button" data-open="' + esc(b.id) + '" style="width:' + w + '%;height:' + h + 'px;background:' + genreColor(b.majorCategory) + '">' + esc(oneLine(b.title)) + '</button>';
  }).join('') + '<div class="floor"></div></div>';
}
function summaryHTML(){
  const range = periodRange(ui.period, ui.periodOffset);
  const t = totalsFor(range);
  const prev = ui.period === 'all' ? null : totalsFor(periodRange(ui.period, ui.periodOffset - 1));
  const diff = (a, b, fmt) => prev ? (a - b === 0 ? '±0' : (a > b ? '+' : '−') + fmt(Math.abs(a - b))) : '';
  // いちばん上は色つきの札
  const tile = (color, k, v, d) => '<div class="tile" style="--c:' + color + '"><div class="k">' + k + '</div><div class="v num">' + v + '</div><div class="d">' + d + '</div></div>';
  const tiles = [tile('#F07F00', '読了', t.count + '<small>冊</small>', prev ? diff(t.count, prev.count, String) : '')];
  if(settings.showPages) tiles.push(tile('#1586CC', 'ページ', num(t.pages), t.noPages ? t.noPages + '冊は未登録' : (prev ? diff(t.pages, prev.pages, num) : '')));
  tiles.push(tile('#6C55E0', 'メモ', num(t.memos), prev ? diff(t.memos, prev.memos, String) : ''));
  const asset = '<div class="bank sum-asset" data-color="' + esc(settings.bank) + '"><div class="k"><span>読書資産</span><span>' + (prev ? range.prev + ' ' + diff(t.money, prev.money, yen) : '') + '</span></div><div class="bal">' + num(t.money) + '<small>円</small></div></div>';
  // 直近6か月の推移
  const months = [];
  for(let i = -5; i <= 0; i++){ const r = periodRange('month', i); months.push({ label: parseInt(r.from.slice(5, 7), 10) + '月', t: totalsFor(r) }); }
  const trends = [['count', '冊数', x => x, String]].concat(settings.showPages ? [['pages', 'ページ', x => x, num]] : [], [['money', '資産', x => x, num]]);
  const tr = trends.find(x => x[0] === ui.trend) || trends[0];
  const max = Math.max(1, ...months.map(x => x.t[tr[0]]));
  const bars = months.map((x, i) => '<div class="col' + (i === 5 ? ' cur' : '') + '"><b>' + (x.t[tr[0]] ? tr[3](x.t[tr[0]]) : '') + '</b><i style="height:' + Math.round(x.t[tr[0]] / max * 90) + 'px"></i><span>' + x.label + '</span></div>').join('');
  const genres = genreRows(t.done, () => 1, v => v + '冊');
  // 分析の中身も、同じ期間でここに続けて出す
  statsRange = ui.period === 'all' ? 'total' : 'year';
  statsYear = Number((range.from || todayStr()).slice(0, 4));
  return '<div class="sum"><div class="v2-seg">' + [['week', '週'], ['month', '月'], ['year', '年'], ['all', '全体']].map(p => '<button type="button" data-period="' + p[0] + '" class="' + (ui.period === p[0] ? 'on' : '') + '">' + p[1] + '</button>').join('') + '</div>' +
    (ui.period === 'all' ? '' : '<div class="v2-nav"><button type="button" data-step="-1" aria-label="前へ">‹</button><b>' + range.label + '</b><button type="button" data-step="1" aria-label="次へ"' + (ui.periodOffset >= 0 ? ' disabled' : '') + '>›</button></div>') +
    '<div class="tiles">' + tiles.join('') + '</div>' + asset +
    breakdownHTML(range) + speedHTML(range) + lookupHTML(range) + paceHTML() + emotionHTML(range) +
    '<div class="v2-sec"><h2>直近6か月</h2></div><div class="v2-card"><div class="v2-seg">' + trends.map(x => '<button type="button" data-trend="' + x[0] + '" class="' + (tr[0] === x[0] ? 'on' : '') + '">' + x[1] + '</button>').join('') + '</div><div class="bars">' + bars + '</div></div>' +
    (genres ? '<div class="v2-sec"><h2>ジャンル</h2></div><div class="v2-card">' + genres + '</div>' : '') +
    buildGenreCard(t.done) + buildGenreRatingCard(t.done) + authorHTML(t.done) + buildPaceCard(t.done) +
    '<div class="v2-sec"><h2>残した言葉</h2></div>' + buildWordsCard(t.done) + buildRecallCard() + buildShelfStatusRow() +
    '<div class="v2-sec"><h2>積み上がった本</h2><span class="v2-sub">' + t.count + '冊</span></div><div class="v2-card">' + stackHTML(t.done) + '</div></div>';
}
// まとめの区切りごとに色を変える（見出しと、その下のカードを同じ色に）
const TINTS = ['#00A046', '#E8458F', '#1586CC', '#F07F00', '#6C55E0', '#007F86', '#E5383F', '#D99400'];
function tintSummary(){
  const box = document.querySelector('#recBody .sum');
  if(!box) return;
  let i = -1, fresh = false;
  Array.from(box.children).forEach(el => {
    const head = el.matches('.v2-sec, .section-heading');
    if(!head && !el.matches('.v2-card, .stat-card, .status-cols')) return;
    if(head || (!fresh && !el.matches('.status-cols'))) i++;
    fresh = head;
    el.style.setProperty('--c', TINTS[Math.max(0, i) % TINTS.length]);
    if(!head) el.classList.add('tint');
  });
}
// まとめ：読む速さ。ページを記録した回だけで計算する
function speedHTML(range){
  if(!settings.showTime || !settings.showPages) return '';
  const list = allSessions().filter(s => range.from === '' || (s.date >= range.from && s.date <= range.to));
  const total = speedOf(list);
  const word = ui.period === 'week' ? 'この週' : ui.period === 'month' ? 'この月' : ui.period === 'year' ? 'この年' : '全体';
  const head = '<div class="v2-sec"><h2>読む速さ（' + word + '）</h2></div>';
  if(!total.perPage) return head + '<div class="v2-card v2-empty">読書タイマーで「読み始めたページ」と「今のページ」を入れると、ここに速さが出ます。</div>';
  const byBook = new Map();
  list.forEach(s => { if(sessionPages(s)) byBook.set(s.book.id, (byBook.get(s.book.id) || []).concat(s)); });
  const rows = Array.from(byBook.values()).map(l => {
    const b = l[0].book, v = speedOf(l), pages = plusOf(b).totalPages || 0;
    return { b, v, whole: pages ? v.perPage * pages : 0 };
  }).sort((a, c) => a.v.perPage - c.v.perPage);
  const wholes = rows.filter(r => r.whole);
  const avg = wholes.length ? wholes.reduce((s, r) => s + r.whole, 0) / wholes.length : 0;
  const cell = (k, v, d) => '<div><div class="k">' + k + '</div><div class="v">' + v + '</div><div class="d">' + d + '</div></div>';
  const row = r => '<button type="button" class="speed-row" data-open="' + esc(r.b.id) + '"><b>' + esc(oneLine(r.b.title)) + '</b>' +
    '<span class="all">' + r.v.pages + 'ページを' + durationText(r.v.ms) + '</span><span>1ページ <em>' + perPageText(r.v.perPage) + '</em></span><span>1冊 <em>' + (r.whole ? '約' + roughText(r.whole) : '—') + '</em></span></button>';
  return head + '<div class="v2-card"><div class="speed-main"><em>' + num(total.pages) + '</em>ページを<em>' + durationText(total.ms) + '</em></div>' +
    '<div class="stat-row two">' + cell('1ページあたり', perPageText(total.perPage), '') + cell('1冊あたり', avg ? roughText(avg) : '—', avg ? wholes.length + '冊の平均' : '') + '</div>' +
    '<div class="v2-sub" style="margin:8px 0 4px">※タイマーで測ってページを入れた' + total.counted + '回だけの数字です（測っていない読書は入りません）。1冊は「1ページの速さ×全ページ」の目安です。</div>' +
    rows.slice(0, 5).map(row).join('') + (rows.length > 5 ? '<details><summary class="v2-link">ほかの本（' + (rows.length - 5) + '冊）</summary>' + rows.slice(5).map(row).join('') + '</details>' : '') + '</div>';
}
// まとめ：調べもの。どの本でどれだけ言葉を調べたか
function lookupHTML(range){
  const list = lookLogs(allSessions(), allWork()).filter(s => range.from === '' || (s.date >= range.from && s.date <= range.to));
  if(!list.length) return '';
  const byBook = new Map();
  list.forEach(s => byBook.set(s.book.id, (byBook.get(s.book.id) || []).concat(s)));
  const count = l => l.reduce((n, s) => n + (s.words || []).length, 0);
  const rows = Array.from(byBook.values()).sort((a, c) => count(c) - count(a));
  const recent = list.reduce((out, s) => out.concat(s.words || []), []).sort((a, c) => c.at - a.at);
  const row = l => '<button type="button" class="speed-row" data-open="' + esc(l[0].book.id) + '"><b>' + esc(oneLine(l[0].book.title)) + '</b><span class="all">' + (lookupSummary(l) || '記録あり') + '</span></button>';
  return '<div class="v2-sec"><h2>調べもの</h2><span class="v2-sub">' + lookupSummary(list) + '</span></div><div class="v2-card">' +
    (recent.length ? '<div class="look-tags">' + recent.slice(0, 20).map(x => '<span>' + esc(x.w) + '</span>').join('') + '</div>' : '') +
    rows.slice(0, 5).map(row).join('') + (rows.length > 5 ? '<details><summary class="v2-link">ほかの本（' + (rows.length - 5) + '冊）</summary>' + rows.slice(5).map(row).join('') + '</details>' : '') + '</div>';
}
// 通帳の札の下：使ったお金と戻ってきたお金（読了した本の記録だけ）
function moneySummaryHTML(t){
  const row = (label, note, value, cls) => '<div class="' + cls + '"><span>' + label + (note ? '<small>' + note + '</small>' : '') + '</span><b class="num">' + value + '</b></div>';
  return '<div class="bank-money">' +
    row('購入額の合計', '分かる本のみ・' + t.paidCount + '冊', t.paidCount ? num(t.paid) + '円' : '—', 'main') +
    row('手取りの合計', '', t.soldCount ? signedYen(t.net) : '—', 'main') +
    row('売却額の合計', '販売価格・' + t.soldCount + '冊', t.soldCount ? num(t.gross) + '円' : '—', 'part') +
    row('引かれた合計', '手数料＋送料', t.soldCount ? num(t.cut) + '円' : '—', 'part') + '</div>';
}
function ledgerMoneyHTML(b){
  const lines = [], s = soldOf(b);
  if(hasPaid(b)) lines.push('<div>購入 ' + num(plusOf(b).paid) + '円</div>');
  if(s) lines.push('<div class="sold"><span>売却済み 手取り' + signedYen(s.net) + '</span><span>（販売' + num(s.price) + '円</span><span>−手数料' + num(s.fee) + '円</span><span>−送料' + num(s.ship) + '円）</span></div>');
  return lines.join('');
}
// 通帳からまとめて入れる：読み終わった本のうち、購入金額がまだの本をその場で入れる
function moneyEntryHTML(){
  const list = doneList().slice().sort((a, b) => sortTimeOf(b) - sortTimeOf(a));
  if(!list.length) return '';
  const todo = list.filter(b => !hasPaid(b));
  const shown = (ui.moneyAll ? list : todo).slice(0, ui.moneyShow || 8);
  const rest = (ui.moneyAll ? list : todo).length - shown.length;
  const row = b => {
    const p = plusOf(b), s = soldOf(b);
    return '<div class="money-row"><button type="button" class="t" data-open="' + esc(b.id) + '">' + esc(oneLine(b.title)) + '</button>' +
      '<div class="money-ops"><label><span>払った額</span><input class="v2-input" type="number" inputmode="numeric" min="0" data-paid="' + esc(b.id) + '" value="' + esc(hasPaid(b) ? p.paid : '') + '" placeholder="円"></label>' +
      (p.price ? '<button type="button" class="v2-btn small" data-paid-price="' + esc(b.id) + '">定価 ' + num(p.price) + '</button>' : '') +
      '<button type="button" class="v2-btn small quiet" data-paid-zero="' + esc(b.id) + '">もらった</button>' +
      '<button type="button" class="v2-btn small quiet" data-sold-open="' + esc(b.id) + '">' + (s ? '売却 ' + signedYen(s.net) : '売った') + '</button></div></div>';
  };
  return '<details class="v2-card money-entry" data-money-box' + (ui.moneyOpen ? ' open' : '') + '><summary>購入金額・売却を入れる<small>' + (todo.length ? '購入金額がまだ ' + todo.length + '冊' : 'ぜんぶ入っています') + '</small></summary>' +
    '<div class="v2-sub" style="margin:8px 0">金額を入れて欄の外を押すと保存されます。分からない本は空のままで大丈夫です。</div>' +
    (shown.length ? shown.map(row).join('') : '<div class="v2-sub">入れる本はありません。</div>') +
    (rest > 0 ? '<button type="button" class="v2-link" data-money-more style="width:100%">もっと見る（あと' + rest + '冊）</button>' : '') +
    '<button type="button" class="v2-link" data-money-all style="width:100%">' + (ui.moneyAll ? '未入力の本だけ見る' : '入力済みの本も見る') + '</button></details>';
}
// 保存して、見ている場所を変えずに描き直す
function saveMoney(id, change){
  const keep = $('screenStats').scrollTop;
  ui.moneyOpen = true;
  updateBook(id, change);
  renderRecord();
  $('screenStats').scrollTop = keep;
}
$('recBody').addEventListener('change', e => {
  const id = e.target.dataset && e.target.dataset.paid;
  if(!id) return;
  const raw = e.target.value.trim(), v = parseInt(raw, 10);
  // 打っている途中の次の欄を消さないよう、少し待ってから保存して描き直す
  setTimeout(() => {
    const next = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.paid : '';
    const typed = next ? document.activeElement.value : '';
    saveMoney(id, p => { if(raw !== '' && v >= 0) p.paid = v; else delete p.paid; });
    if(next){
      const el = $('recBody').querySelector('[data-paid="' + next + '"]');
      if(el){ if(typed) el.value = typed; el.focus({ preventScroll: true }); }
    }
    showToast('保存しました');
  }, 50);
});
function bankHTML(){
  const rows = ledger();
  const missing = doneList().filter(b => !plusOf(b).price).sort((a, b) => sortTimeOf(b) - sortTimeOf(a));
  const total = balanceNow();
  const month = totalsFor(periodRange('month', 0)).money, year = totalsFor(periodRange('year', 0)).money;
  // 明細は、定価のある本に加えて、定価が無くても購入・売却を書いた本も出す（残高は増えない）
  let running = 0;
  const lines = doneList().filter(b => plusOf(b).price > 0 || hasPaid(b) || soldOf(b))
    .sort((a, b) => (a.endDate || '').localeCompare(b.endDate || '') || (a.createdAt || 0) - (b.createdAt || 0))
    .map(b => { const amount = plusOf(b).price || 0; running += amount; return { book: b, date: b.endDate || '', amount, balance: running }; });
  const shown = lines.slice().reverse().slice(0, ui.bankShow);
  const notDone = books.filter(b => b.status !== 'done' && (hasPaid(b) || soldOf(b))).length;
  let lastYear = '';
  const trs = shown.map(r => {
    const y = r.date.slice(0, 4);
    const head = y !== lastYear ? '<tr><td colspan="4" class="v2-sub" style="padding:10px 0 2px">' + (y ? y + '年' : '読了日なし') + '</td></tr>' : '';
    lastYear = y;
    const money = ledgerMoneyHTML(r.book);
    return head + '<tr' + (money ? ' class="has-money"' : '') + '><td class="dt num">' + mdText(r.date) + '</td><td class="nm" data-open="' + esc(r.book.id) + '">' + esc(oneLine(r.book.title)) + '</td><td class="amt num">' + (r.amount ? '+' + num(r.amount) : '—') + '</td><td class="bl num">' + num(r.balance) + '</td></tr>' +
      (money ? '<tr class="led-money"><td></td><td colspan="3" data-open="' + esc(r.book.id) + '">' + money + '</td></tr>' : '');
  }).join('');
  const genres = genreRows(rows.map(r => r.book), b => plusOf(b).price, yen);
  return '<div class="bank" data-color="' + esc(settings.bank) + '"><div class="k"><span>読書資産</span><span>' + rows.length + '冊</span></div><div class="bal">' + num(total) + '<small>円</small></div>' +
    '<div class="k" style="justify-content:flex-start;gap:16px;margin-top:6px"><span>今月 +' + num(month) + '</span><span>今年 +' + num(year) + '</span></div>' + frogSVG() + moneySummaryHTML(moneyTotals(doneList())) + '</div>' +
    moneyEntryHTML() +
    (missing.length ? '<details class="v2-card"' + (rows.length ? '' : ' open') + '><summary style="cursor:pointer;font-size:13.5px;font-weight:700">定価が未登録の本　' + missing.length + '冊</summary><div class="v2-sub" style="margin:8px 0">金額が分からない本は合計に入りません（推測はしません）。</div>' +
      missing.map(b => '<div class="price-row"><span class="t">' + esc(oneLine(b.title)) + '</span><button type="button" class="v2-btn small" data-price="' + esc(b.id) + '">定価を入れる</button></div>').join('') + '</details>' : '') +
    (lines.length ? '<div class="v2-card passbook"><table class="ledger"><tr><th class="dt">読了日</th><th>書名</th><th class="amt">定価</th><th class="bl">合計</th></tr>' + trs + '</table>' +
      (lines.length > shown.length ? '<button type="button" class="v2-link" data-bank-more style="width:100%">もっと見る</button>' : '') + '</div>' : '<div class="v2-empty">読了した本に定価が入ると、ここに1行ずつ増えていきます。</div>') +
    (genres ? '<div class="v2-sec"><h2>ジャンル別の読書資産</h2></div><div class="v2-card">' + genres + '</div>' : '') +
    '<div class="v2-sub" style="text-align:center;margin-top:12px">読書資産は、読み終わった本の定価だけの合計です。<br>購入額と売却も、読み終わった本の分を合計しています。' + (notDone ? '<br>まだ読了していない' + notDone + '冊の記録は、読了にすると入ります。' : '') + '</div>';
}
$('recTabs').addEventListener('click', e => {
  const t = e.target.closest('[data-rec]');
  if(!t) return;
  ui.tab = t.dataset.rec;
  $('screenStats').scrollTop = 0;
  renderStats();
});
$('recBody').addEventListener('click', e => {
  if(e.target.closest('#genreBulkBtn')){ runGenreBulk(); return; }
  if(e.target.closest('#recallAgainBtn')){ const keep = $('screenStats').scrollTop; renderRecord(); $('screenStats').scrollTop = keep; return; }
  const summary = e.target.closest('[data-money-box] > summary');
  if(summary){ ui.moneyOpen = !summary.parentElement.open; return; }
  const t = e.target.closest('[data-cal],[data-day],[data-open],[data-open-book],[data-period],[data-step],[data-trend],[data-price],[data-bank-more],[data-author],[data-genre-major],[data-paid-price],[data-paid-zero],[data-sold-open],[data-money-more],[data-money-all]');
  if(!t) return;
  const d = t.dataset;
  if(d.paidPrice){ const b = bookById(d.paidPrice); if(b) saveMoney(d.paidPrice, p => { p.paid = plusOf(b).price; }); return; }
  if(d.paidZero){ saveMoney(d.paidZero, p => { p.paid = 0; }); return; }
  if(d.soldOpen){ ui.moneyOpen = true; openSoldSheet(d.soldOpen); return; }
  if(t.hasAttribute('data-money-more')) ui.moneyShow = (ui.moneyShow || 8) + 20;
  if(t.hasAttribute('data-money-all')){ ui.moneyAll = !ui.moneyAll; ui.moneyShow = 8; }
  if(d.open || d.openBook){ openDetail(d.open || d.openBook); return; }
  if(d.price){ openPriceSheet(d.price); return; }
  if(d.author){ showAuthor(d.author); return; }
  if(d.genreMajor) statsGenreMajor = d.genreMajor;
  if(d.cal){ const [y, m] = ui.calMonth.split('-').map(Number); ui.calMonth = toDateStr(new Date(y, m - 1 + Number(d.cal), 1)).slice(0, 7); }
  if(d.day){ openCalDay(d.day); return; }
  if(d.period){ ui.period = d.period; ui.periodOffset = 0; }
  if(d.step) ui.periodOffset = Math.min(0, ui.periodOffset + Number(d.step));
  if(d.trend) ui.trend = d.trend;
  if(t.hasAttribute('data-bank-more')) ui.bankShow += 100;
  renderRecord();
});

/* ---------- 本の詳細に足す部分 ---------- */
function v2DetailTop(b){
  const p = plusOf(b);
  const sessions = (p.sessions || []).slice().reverse();
  const time = sessions.reduce((s, x) => s + x.elapsed, 0);
  const line = (k, key, value, empty) => '<div class="d-line"><span>' + k + '</span><button type="button" class="val' + (value ? '' : ' unset') + '" data-d="' + key + '">' + (value || empty) + '</button></div>';
  let html = '<div class="info-card d-stats">' + phaseDetailHTML(b) +
    (b.status === 'done' && phaseOf(b) && phaseOf(b) !== 'complete' ? '<button type="button" class="v2-btn fill" data-memostart style="width:100%;margin-bottom:10px">今からこの本のメモを書く（' + passFor(b) + '周目）</button>' : '') +
    '<div class="v2-row" style="margin-bottom:12px"><button type="button" class="v2-btn fill" data-d="read" style="flex:1">' + (activeSession && activeSession.bookId === b.id ? 'タイマーを開く' : 'タイマー') + '</button>' +
    '<button type="button" class="v2-btn" data-d="quote" style="flex:1">＋ 引用</button><button type="button" class="v2-btn quiet" data-d="memo">メモ</button>' + (b.status !== 'done' ? '<button type="button" class="v2-btn quiet" data-d="done">読了にする</button>' : '') + '</div>' +
    (b.status === 'done' && !(b.impressions || []).some(x => x && x.text) ? '<button type="button" class="v2-btn fill" data-d="impress" style="width:100%;margin-bottom:12px">感想を書く</button>' : '');
  if(settings.showPages){
    const cur = b.status === 'done' ? 0 : currentPageOf(b);
    html += progressHTML(b) + line('ページ', 'pages', cur || p.totalPages ? esc((cur ? cur + ' / ' : '全 ') + (p.totalPages || '?') + 'ページ') : '', '記録する');
  }
  const speed = speedOf(sessions);
  if(settings.showTime && time && !(settings.showPages && speed.perPage)) html += '<div class="d-line"><span>測った時間</span><b>' + durationText(time) + '<span class="v2-sub">　ページ未記録</span></b></div>';
  if(settings.showTime && settings.showPages && speed.perPage) html += '<div class="d-line"><span>測った記録</span><b>' + speed.pages + 'ページを' + durationText(speed.ms) + '</b></div>' +
    '<div class="d-line"><span>1ページあたり</span><b>' + perPageText(speed.perPage) + '</b></div>' +
    '<div class="d-line"><span>1冊あたり</span><b>' + (p.totalPages ? '約' + roughText(speed.perPage * p.totalPages) + '<span class="v2-sub">　全' + p.totalPages + 'ページ分</span>' : '<span class="v2-sub">全ページ数を入れると出ます</span>') + '</b></div>';
  const looks = lookLogs(sessions, workOf(b));
  const looked = lookupSummary(looks);
  if(looked){
    const words = looks.reduce((out, s) => out.concat(s.words || []), []).sort((a, c) => c.at - a.at);
    html += '<div class="d-line"><span>調べもの</span><b>' + looked + '</b></div>' +
      (words.length ? '<details class="sessions"><summary>調べた言葉（' + words.length + '語）</summary><div class="look-tags">' + words.map(x => '<span>' + esc(x.w) + '</span>').join('') + '</div></details>' : '');
  }
  html += line('定価', 'price', p.price ? '<span class="num">' + yen(p.price) + '</span><span class="v2-sub">　' + esc([PRICE_SOURCE_LABEL[p.priceSource], b.status === 'done' ? '資産に反映' : ''].filter(Boolean).join('・')) + '</span>' : '', '登録する');
  html += line('購入金額', 'paid', hasPaid(b) ? '<span class="num">' + yen(p.paid) + '</span>' : '', '分かれば入れる');
  const sold = soldOf(b);
  html += line('売却', 'sold', sold ? '手取り <span class="num">' + signedYen(sold.net) + '</span><span class="v2-sub sold-detail">販売' + num(sold.price) + '円−手数料' + num(sold.fee) + '円−送料' + num(sold.ship) + '円</span>' : '', '売れたら記録する');
  if(settings.showTime){
    if(sessions.length) html += '<details class="sessions"><summary>読書の履歴（' + sessions.length + '回）</summary>' + sessions.map(s => {
      const n = sessionPages(s);
      const pages = n ? 'p.' + s.startPage + '→' + s.endPage + '・1ページ ' + perPageText(s.elapsed / n) : 'ページ未記録';
      const l = lookupSummary([s]);
      return '<div><span>' + esc(dateOfMs(s.start).replace(/-/g, '.')) + '・' + durationText(s.elapsed) + (s.aside ? '・ちょい読み' : '') + (settings.showPages ? '<small' + (n ? '' : ' class="unset"') + '>' + pages + '</small>' : '') + (l ? '<small>調べもの ' + l + '</small>' : '') +
        '</span><button type="button" class="v2-link" data-edit-session="' + esc(s.id) + '">直す</button></div>';
    }).join('') + '</details>';
    html += '<button type="button" class="v2-link" data-d="addSession">＋ 読書の記録を手で足す</button>';
  }
  html += workDetailHTML(b) + '</div>' + seriesDetailHTML(b);
  const notes = (p.notes || []).slice().sort((a, c) => c.createdAt - a.createdAt);
  if(notes.length){
    html += '<div class="v2-sec" style="margin-top:4px"><h2>メモ ' + notes.length + '</h2></div><div id="detailNotes">' + notes.map(n =>
      noteCardHTML({ kind: 'note', id: n.id, book: b, type: noteTypeLabel(n.type), text: n.body, date: dateOfMs(n.createdAt), imp: !!n.important, act: !!n.actionable || n.type === 'try', tags: n.tags, page: n.page }, true)).join('') + '</div>';
  }
  return html;
}
function v2SyncDetailChrome(b){
  $('detailStatusChip').textContent = statusLabelMap[b.status];
}
function openTextSheet(title, fields, onSave){
  const el = openSheet(title, fields.map((f, i) => '<label class="v2-label">' + f[0] + '</label><input class="v2-input" data-f="' + i + '" type="' + f[2] + '"' + (f[2] === 'number' ? ' inputmode="numeric"' : '') + ' value="' + esc(f[1]) + '">').join('') +
    '<button type="button" class="v2-btn fill" id="textSave" style="width:100%;margin-top:14px;padding:13px">保存</button>');
  el.querySelector('#textSave').addEventListener('click', () => { onSave(Array.from(el.querySelectorAll('[data-f]')).map(i => i.value)); closeSheet(); refreshActive(); });
}
$('detailBody').addEventListener('click', e => {
  const b = bookById(currentDetailId);
  if(!b) return;
  if(e.target.closest('.note') && handleMemoClick(e)) return;
  const ses = e.target.closest('[data-edit-session]');
  if(ses){ openSessionSheet(b.id, ses.dataset.editSession); return; }
  const sib = e.target.closest('[data-sibling]');
  if(sib){ openDetail(sib.dataset.sibling); return; }
  const t = e.target.closest('[data-d]');
  if(!t) return;
  const act = t.dataset.d;
  if(act === 'read') activeSession ? openReading() : startSession(b.id);
  else if(act === 'memo') openMemoSheet({ bookId: b.id });
  else if(act === 'addSession') openSessionSheet(b.id);
  else if(act === 'quote') openQuoteSheet(b.id);
  else if(act === 'impress') openDoneSheet(b.id);
  else if(act === 'done'){ markDone(b.id); refreshActive(); }
  else if(act === 'price') openPriceSheet(b.id);
  else if(act === 'paid') openPaidSheet(b.id);
  else if(act === 'sold') openSoldSheet(b.id);
  else if(act === 'pages') openPagesSheet(b.id);
});
/* ---------- 本棚：フォルダ・お気に入り・絞り込み ---------- */
function v2ShelfFilter(b){
  if(shelfAuthor && !authorsOf(b).includes(shelfAuthor)) return false;
  if(shelfRating && ratingOf(b) < shelfRating) return false;
  if(shelfYear && !(b.status === 'done' && (b.endDate || '').startsWith(shelfYear))) return false;
  return true;
}
const v2ShelfNarrowed = () => !!(shelfAuthor || shelfRating || shelfYear);
const RATING_STEPS = [[5, '★5'], [4.5, '★4.5以上'], [4, '★4以上'], [3.5, '★3.5以上'], [3, '★3以上']];
const labelIn = (list, value) => (list.find(o => o[0] === value) || ['', ''])[1];
// 絞り込みの画面で選ぶ条件
const currentPick = () => ({ major: majorFilter, minor: minorFilter, format: formatFilter, style: styleFilter, rating: shelfRating, year: shelfYear });
function setPick(f){
  majorFilter = f.major; minorFilter = f.minor; formatFilter = f.format; styleFilter = f.style;
  shelfRating = f.rating; shelfYear = f.year;
}
const NO_PICK = { major: null, minor: null, format: null, style: null, rating: 0, year: '' };
const NO_MINOR = '__none';   // 小分類が付いていない本
const matchesPick = (b, f) => (!f.major || b.majorCategory === f.major) &&
  (!f.minor || (f.minor === NO_MINOR ? !(b.minorCategories || []).length : (b.minorCategories || []).includes(f.minor))) &&
  (!f.format || b.format === f.format) && (!f.style || b.style === f.style) &&
  (!f.rating || ratingOf(b) >= f.rating) &&
  (!f.year || (b.status === 'done' && (b.endDate || '').startsWith(f.year)));
// いま選んでいる条件の名前（外すときに変える中身と組にする）
function pickedList(){
  const major = majorFilter ? findMajor(majorFilter) : null;
  const out = [];
  if(major) out.push([major.label, { major: null, minor: null, format: null, style: null }]);
  if(minorFilter) out.push([minorFilter === NO_MINOR ? '小分類なし' : ((findMinor(majorFilter, minorFilter) || {}).label) || '小分類', { minor: null }]);
  if(formatFilter) out.push([labelIn(FORMATS, formatFilter), { format: null }]);
  if(styleFilter) out.push([labelIn(STYLES, styleFilter), { style: null }]);
  if(shelfRating) out.push([labelIn(RATING_STEPS, shelfRating), { rating: 0 }]);
  if(shelfYear) out.push([shelfYear + '年に読了', { year: '' }]);
  return out;
}
// いま効いている条件（状態も含める）。外すときに使う
function activePicks(){
  return (statusFilter ? [[statusLabelMap[statusFilter], null]] : []).concat(pickedList());
}
function v2RenderShelfTabs(){
  renderShelfBank();
  const picked = activePicks();
  const all = !shelfAuthor && !picked.length;
  $('shelfTabs').innerHTML = '<button type="button" data-all class="' + (all ? 'on' : '') + '">すべて</button>' +
    '<button type="button" data-more aria-expanded="' + panelOpen + '" class="' + (picked.length || panelOpen ? 'on' : '') + '">絞り込み' + (picked.length ? ' ' + picked.length : '') + (panelOpen ? ' ▴' : ' ▾') + '</button>' +
    (shelfAuthor ? '<button type="button" data-author-off class="on">著者：' + esc(shelfAuthor) + ' ×</button>' : '');
  $('shelfPanel').hidden = !panelOpen;
  if(panelOpen) renderDrill();
  const box = $('shelfPicked');
  box.hidden = panelOpen || !picked.length;
  box.innerHTML = box.hidden ? '' : picked.map((p, i) => '<button type="button" class="drill-chip on" data-drop="' + i + '">' + esc(p[0]) + ' ×</button>').join('') +
    '<button type="button" class="drill-chip" data-clear>すべて解除</button>';
}
// いまの著者・状態・検索に当たる本（ジャンルなどを選ぶ前の母数）
function shelfBase(){
  const terms = searchQuery.trim() ? preparePhraseQuery(searchQuery).terms.map(f => f.str) : null;
  return books.filter(b => (!statusFilter || b.status === statusFilter) &&
    (!shelfAuthor || authorsOf(b).includes(shelfAuthor)) && (!terms || searchHit(b, terms).hit));
}
// 絞り込みの中身：ジャンル → 小分類 → 書き方・判型 と、タップするたびに次の段が開く
function renderDrill(){
  const base = shelfBase(), now = currentPick();
  const count = change => { const f = Object.assign({}, now, change); return base.filter(b => matchesPick(b, f)).length; };
  const chip = (attrs, label, n, on, color) => '<button type="button" class="drill-chip' + (on ? ' on' : '') + (color ? ' genre" style="--g:' + color : '') + '" ' + attrs + '>' +
    (color ? '<i></i>' : '') + esc(label) + (n === null ? '' : '<span class="n">' + n + '</span>') + '</button>';
  const options = (key, list, color) => list.map(o => {
    const on = now[key] === o[0], n = count({ [key]: o[0] });
    return n || on ? chip('data-key="' + key + '" data-v="' + esc(o[0]) + '"', o[1], n, on, color) : '';
  }).join('');
  const row = (cls, html, color) => html ? '<div class="drill-row ' + cls + '"' + (color ? ' style="--g:' + color + '"' : '') + '>' + html + '</div>' : '';
  let html = '<div class="panel-label">ジャンル</div>';
  const major = now.major ? findMajor(now.major) : null;
  if(!major){
    html += row('', categories.map(c => {
      const n = count({ major: c.id, minor: null, format: null, style: null });
      return n ? chip('data-key="major" data-v="' + esc(c.id) + '"', c.label, n, false, genreColor(c.id)) : '';
    }).join('')) || '<div class="v2-sub">当てはまる本がありません</div>';
  } else {
    const color = genreColor(major.id);
    const minorName = now.minor === NO_MINOR ? '小分類なし' : now.minor ? (findMinor(major.id, now.minor) || {}).label || '小分類' : '';
    html += row('', chip('data-crumb="all"', '‹ ジャンル', null, false) +
      chip('data-crumb="major"', major.label, count({ minor: null, format: null, style: null }), !now.minor, color) +
      (now.minor ? '<b>›</b>' + chip('data-crumb="minor"', minorName, count({ format: null, style: null }), true, color) : ''));
    const minors = now.minor ? '' : options('minor', major.minors.map(m => [m.id, m.label]).concat([[NO_MINOR, '小分類なし']]), color);
    if(minors) html += row('next', minors, color);
    else {
      const style = options('style', STYLES), format = options('format', FORMATS);
      html += row('next', style && '<small>書き方</small>' + style, color) + row('next', format && '<small>判型</small>' + format, color);
    }
  }
  const years = Array.from(new Set(doneList().map(b => (b.endDate || '').slice(0, 4)).filter(Boolean))).sort().reverse();
  const rating = options('rating', RATING_STEPS), year = options('year', years.map(y => [y, y + '年']));
  if(rating || year){
    html += '<button type="button" class="panel-more" data-more2 aria-expanded="' + moreOpen + '">評価・読んだ年でも絞る ' + (moreOpen ? '▴' : '▾') + '</button>';
    if(moreOpen) html += row('', rating && '<small>評価</small>' + rating) + row('', year && '<small>読んだ年</small>' + year);
  }
  html += '<button type="button" class="v2-btn fill panel-done" data-close>' + base.filter(b => matchesPick(b, now)).length + '冊を見る</button>';
  $('shelfMoreBox').innerHTML = html;
}
// 絞り込みを全部やめる（ホームを押したとき・本棚で本棚タブを押し直したとき・「すべて」）
function resetShelfFilters(){
  setPick(NO_PICK);
  shelfAuthor = ''; statusFilter = null; panelOpen = false; moreOpen = false;
  searchQuery = ''; listReturnScroll = null;
  $('searchInput').value = '';
  $('searchClearBtn').classList.remove('show');
}
$('shelfTabs').addEventListener('click', e => {
  const t = e.target.closest('button');
  if(!t) return;
  if(t.hasAttribute('data-more')){
    panelOpen = !panelOpen;
    if(panelOpen) $('screenList').scrollTop = 0;
  } else if(t.hasAttribute('data-author-off')) shelfAuthor = '';
  else resetShelfFilters();
  renderList();
});
$('shelfMoreBox').addEventListener('click', e => {
  const t = e.target.closest('button');
  if(!t) return;
  const d = t.dataset, next = currentPick();
  if(t.hasAttribute('data-close')) panelOpen = false;
  else if(t.hasAttribute('data-more2')) moreOpen = !moreOpen;
  else if(d.crumb){
    // 道しるべ：押した段まで戻る
    if(d.crumb === 'all') next.major = null;
    next.minor = next.format = next.style = null;
    setPick(next);
  } else if(d.key){
    const value = d.key === 'rating' ? Number(d.v) : d.v;
    next[d.key] = next[d.key] === value ? NO_PICK[d.key] : value;
    if(d.key === 'major') next.minor = next.format = next.style = null;
    setPick(next);
  }
  renderList();
});
$('shelfPicked').addEventListener('click', e => {
  const t = e.target.closest('button');
  if(!t) return;
  if(t.hasAttribute('data-clear')){ setPick(NO_PICK); statusFilter = null; }
  else {
    const p = activePicks()[Number(t.dataset.drop)];
    if(!p) return;
    if(p[1]) setPick(Object.assign(currentPick(), p[1])); else statusFilter = null;
  }
  renderList();
});

/* ---------- 本体からの呼び出し ---------- */
function v2OnScreen(name){
  closeSheet();
  const tab = /^(Home|List|Stats|Settings)$/.test(name);
  $('v2Fab').classList.toggle('show', tab && !(name === 'Stats' && ui.tab === 'settings'));
  if(name === 'Auth') ui.readingOpen = false, renderReading();
  renderMini();
}
let wasSelecting = false;   // 選択中は束ねた本もばらして出す
function v2OnSelectMode(on){
  document.querySelector('.phone').classList.toggle('selecting', on);
  $('selectSeriesBtn').disabled = !selectedBookIds.size;
  if(wasSelecting !== on){ wasSelecting = on; if(document.getElementById('screenList').classList.contains('active')) renderList(); }
  renderMini();
}
function v2OnReady(){ setTimeout(autoFillBookInfo, 3000); }

applySettings();
