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
settings = Object.assign({ theme: 'light', showTime: true, showPages: true, bank: 'green', frog: true }, settings);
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
function durationText(ms){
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
  saveBooks();
  cloudSetBook(b);
  const price = plusOf(b).price;
  showToast(price ? '読了。読書資産に ' + yen(price) + ' 加わりました' : '読了にしました。定価を入れると読書資産に加わります');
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
    '<div class="v2-sec"><h2>表示</h2></div><div class="v2-card">' + toggle('showTime', '読書時間') + toggle('showPages', 'ページ数・進み具合') + toggle('frog', 'かえる') +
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
    '<button type="button" class="quick-action" data-q="read">' + icon('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M9 2h6"/>') + '<span>' + (activeSession ? '読書中の画面を開く' : '読書を始める') + '<small>' + (target ? esc(oneLine(target.title)) : '本を選んで時間を測る') + '</small></span></button>' +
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
const elapsedOf = s => s.start ? Math.max(0, (s.pausedAt || Date.now()) - s.start - (s.pausedMs || 0)) : 0;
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
  const list = books.filter(b => b.status !== 'done').sort((a, b) => (b === def) - (a === def) || lastTouched(b) - lastTouched(a));
  const row = b => '<button type="button" class="quick-action" data-start="' + esc(b.id) + '">' + coverHTML(b) + '<span>' + esc(oneLine(b.title)) + '<small>' + statusLabelMap[b.status] + (b.author ? '・' + esc(b.author) : '') + '</small></span></button>';
  const el = openSheet('どの本を読む？', (list.length ? list.map(row).join('') : '<div class="v2-empty">読みかけの本がありません</div>') +
    '<label class="v2-label">読了した本を読み返す</label><select class="v2-input" id="startOther"><option value="">本を選ぶ</option>' + bookOptions('') + '</select>');
  el.querySelectorAll('[data-start]').forEach(btn => btn.addEventListener('click', () => { closeSheet(); startSession(btn.dataset.start); }));
  el.querySelector('#startOther').addEventListener('change', e => { if(e.target.value){ const id = e.target.value; closeSheet(); startSession(id); } });
}
// 「読書を始める」は準備の画面を開くだけ。時間は「開始」を押してから測る
function startSession(bookId){
  if(activeSession && activeSession.start){ openReading(); return; }
  const b = bookById(bookId);
  if(!b) return;
  activeSession = { id: newId('s'), bookId, start: 0, pausedAt: 0, pausedMs: 0, startPage: b.status === 'done' ? null : currentPageOf(b) || null };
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
  if(!activeSession || !ui.readingOpen){ el.innerHTML = ''; return; }
  const b = bookById(activeSession.bookId);
  const ready = !activeSession.start, paused = !!activeSession.pausedAt;
  const btn = (act, label, off, fill) => '<button type="button" class="v2-btn' + (fill ? ' fill' : '') + '" data-r="' + act + '"' + (off ? ' disabled' : '') + '>' + label + '</button>';
  el.innerHTML = '<button type="button" class="v2-btn quiet small close" data-r="close">' + (ready ? 'やめる' : '閉じる（計測は続きます）') + '</button>' +
    coverHTML(b) + '<div class="state">' + (ready ? '開始前' : paused ? '一時停止中' : '読書中…') + '</div>' +
    '<h2>' + esc(b ? oneLine(b.title) : '本が見つかりません') + '</h2><div class="v2-sub">' + esc(b ? b.author : '') + '</div>' +
    '<div class="reading-time" id="readingTime"' + (settings.showTime ? '' : ' hidden') + '>' + clockText(elapsedOf(activeSession)) + '</div>' +
    (settings.showPages ? '<div class="read-page"><label for="readStart">読み始めたページ</label><div><button type="button" data-r="minus" aria-label="1ページ戻す">−</button>' +
      '<input id="readStart" type="number" inputmode="numeric" min="0" placeholder="—" value="' + (activeSession.startPage == null ? '' : activeSession.startPage) + '">' +
      '<button type="button" data-r="plus" aria-label="1ページ進める">＋</button></div></div>' : '') +
    '<div class="reading-btns">' + btn('start', paused ? '再開' : '開始', !ready && !paused, ready || paused) + btn('pause', '一時停止', ready || paused) +
    btn('end', '読書終了', ready, !ready && !paused) + btn('quote', '引用') + '</div>';
}
$('readingOverlay').addEventListener('input', e => {
  if(e.target.id !== 'readStart' || !activeSession) return;
  activeSession.startPage = pageNum(e.target.value);
  writeJSON(SESSION_KEY, activeSession);
});
$('readingOverlay').addEventListener('click', e => {
  const t = e.target.closest('[data-r]');
  if(!t || !activeSession) return;
  const act = t.dataset.r;
  if(act === 'close') closeReading();
  else if(act === 'quote') openQuoteSheet(activeSession.bookId);
  else if(act === 'end') openEndSheet();
  else if(act === 'start') beginTimer();
  else if(act === 'minus' || act === 'plus'){
    const input = $('readStart');
    input.value = Math.max(0, (pageNum(input.value) || 0) + (act === 'plus' ? 1 : -1));
    input.dispatchEvent(new Event('input', { bubbles: true }));
  } else {
    activeSession.pausedAt = Date.now();
    writeJSON(SESSION_KEY, activeSession);
    renderReading(); renderMini();
  }
});
function endSession(){ activeSession = null; writeJSON(SESSION_KEY, null); ui.readingOpen = false; closeSheet(); renderReading(); renderMini(); }
function speedPreview(start, end, ms){
  if(start != null && end != null && end < start) return '今のページが、読み始めたページより前になっています';
  const n = sessionPages({ startPage: start, endPage: end });
  return n ? n + 'ページ・1ページ ' + perPageText(ms / n) : 'ページが分からないときは空のままで大丈夫（あとから入れられます）';
}
function pageFieldsHTML(start, end){
  return '<div class="two-col"><div><label class="v2-label">読み始めたページ</label><input class="v2-input" id="endStart" type="number" inputmode="numeric" min="0" value="' + (start == null ? '' : start) + '"></div>' +
    '<div><label class="v2-label">今のページ</label><input class="v2-input" id="endPage" type="number" inputmode="numeric" min="0" data-base="' + (start || 0) + '" value="' + (end == null ? '' : end) + '"></div></div>' +
    pageStepHTML('endPage') + '<div class="v2-sub speed-preview" id="speedPreview"></div>';
}
function openEndSheet(){
  const s = activeSession;
  const b = bookById(s.bookId);
  const elapsed = elapsedOf(s);
  const minutes = Math.max(1, Math.round(elapsed / 60000));
  const p = plusOf(b);
  const el = openSheet('読書終了',
    (b ? '<div style="font-weight:700;line-height:1.5">' + esc(oneLine(b.title)) + '</div>' : '<label class="v2-label">本を選ぶ</label><select class="v2-input" id="endBook">' + bookOptions('') + '</select>') +
    (settings.showPages ? pageFieldsHTML(s.startPage, s.endPage) : '') +
    '<label class="v2-label">読んだ時間（分）' + (elapsed > 4 * 3600000 ? '　※長いので、止め忘れなら直してください' : '') + '</label><input class="v2-input" id="endMinutes" type="number" inputmode="numeric" min="1" value="' + minutes + '">' +
    '<label class="v2-label">全部で何ページ（任意）</label><input class="v2-input" id="endTotal" type="number" inputmode="numeric" value="' + esc(p.totalPages || '') + '">' +
    (b && b.status !== 'done' ? '<div class="set-line" style="margin-top:12px"><span>この本を読了にする</span><button type="button" class="v2-chip" id="endDone">読了にする</button></div>' : '') +
    '<button type="button" class="v2-btn fill" id="endSave" style="width:100%;margin-top:16px;padding:14px">記録する</button>' +
    '<button type="button" class="v2-btn quiet" id="endDiscard" style="width:100%;margin-top:10px">記録せずにやめる</button>');
  const q = sel => el.querySelector(sel);
  const msOf = () => { const m = Math.max(1, parseInt(q('#endMinutes').value, 10) || minutes); return m === minutes ? Math.max(1000, elapsed) : m * 60000; };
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
    const end = Date.now();
    updateBook(bookId, plus => {
      plus.sessions = (plus.sessions || []).concat({ id: s.id, start: s.start, end, elapsed: ms, paused: Math.max(0, end - s.start - elapsed), startPage, endPage });
      if(endPage) plus.currentPage = endPage;
      if(total) plus.totalPages = total;
    });
    const title = oneLine(bookById(bookId).title);
    const n = sessionPages({ startPage, endPage });
    el.oninput = null;
    endSession();
    if(done) markDone(bookId);
    else showToast(n ? durationText(ms) + 'で' + n + 'ページ。1ページ ' + perPageText(ms / n) : '『' + title + '』を' + durationText(ms) + '読みました');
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
  const minutes = old ? Math.max(1, Math.round(old.elapsed / 60000)) : '';
  const el = openSheet(old ? '読書の記録を直す' : '読書の記録を足す',
    '<div style="font-weight:700;line-height:1.5">' + esc(oneLine(b.title)) + '</div>' +
    pageFieldsHTML(old ? old.startPage : currentPageOf(b) || null, old ? old.endPage : null) +
    '<label class="v2-label">読んだ時間（分）</label><input class="v2-input" id="endMinutes" type="number" inputmode="numeric" min="1" value="' + minutes + '">' +
    '<label class="v2-label">読んだ日</label><input class="v2-input" id="sesDate" type="date" value="' + date + '" max="' + todayStr() + '">' +
    '<button type="button" class="v2-btn fill" id="sesSave" style="width:100%;margin-top:16px;padding:14px">保存</button>' +
    (old ? '<button type="button" class="v2-btn quiet" id="sesDelete" style="width:100%;margin-top:10px;color:var(--danger)">この記録を削除する</button>' : ''));
  const q = sel => el.querySelector(sel);
  const msOf = () => { const m = parseInt(q('#endMinutes').value, 10) || 0; return m <= 0 ? 0 : old && m === minutes ? old.elapsed : m * 60000; };
  el.oninput = () => {
    const start = pageNum(q('#endStart').value);
    q('#endPage').dataset.base = start || 0;
    q('#speedPreview').textContent = msOf() ? speedPreview(start, pageNum(q('#endPage').value), msOf()) : '';
  };
  el.oninput();
  bindPageStep(el);
  q('#sesSave').addEventListener('click', () => {
    const ms = msOf(), day = q('#sesDate').value || date;
    const startPage = pageNum(q('#endStart').value), endPage = pageNum(q('#endPage').value);
    if(!ms){ showToast('読んだ時間を入れてください'); return; }
    if(startPage != null && endPage != null && endPage < startPage){ showToast('ページの数字を確かめてください'); return; }
    const start = old && day === date ? old.start : new Date(day + 'T' + (old ? new Date(old.start).toTimeString().slice(0, 8) : '12:00:00')).getTime();
    const rec = Object.assign({ id: newId('s'), paused: 0, manual: true }, old, { start, end: start + ms, elapsed: ms, startPage, endPage });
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
  el.innerHTML = coverHTML(b) + '<span class="t">' + (!activeSession.start ? '開始前' : activeSession.pausedAt ? '一時停止中' : '読書中') + '・' + esc(b ? oneLine(b.title) : '') +
    '<b id="miniTime">' + (settings.showTime ? clockText(elapsedOf(activeSession)) : '') + '</b></span><button type="button" class="v2-btn small">開く</button>';
}
$('miniReading').addEventListener('click', openReading);
setInterval(() => {
  if(!activeSession || !activeSession.start || activeSession.pausedAt || document.visibilityState === 'hidden') return;
  const t = clockText(elapsedOf(activeSession));
  const a = $('readingTime'), m = $('miniTime');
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
  const todayText = todayRead.pages ? todayRead.pages + '<small>ページ</small> ' + Math.round(todayRead.ms / 60000) + '<small>分</small>' : Math.round(todayTime / 60000) + '<small>分</small>';
  const month = totalsFor(periodRange('month', 0));
  const cell = (k, v, tab) => '<div class="tappable" data-goto="' + tab + '"><div class="k">' + k + '</div><div class="v num">' + v + '</div></div>';
  el.innerHTML =
    '<div class="v2-head home-head"><h1>いま読んでいる本</h1><span>' + mdText(today) + '</span></div>' +
    (reading.length ? nowCard(reading[0]) + (reading.length > 1 ? '<div class="v2-card home-also">' + reading.slice(1).map(alsoRow).join('') + '</div>' : '') : '<div class="v2-card v2-empty">読書中の本はありません。<br>右下の「＋」から本を追加するか、下の本を開いて始めましょう。</div>') +
    '<div class="bank home-bank" data-color="' + esc(settings.bank) + '">' +
      '<div class="home-bank-top tappable" data-goto="bank"><div class="k">今月の読書資産</div><div class="bal">' + num(month.money) + '<small>円</small></div>' +
      '<div class="sub">これまで ' + yen(balanceNow()) + '　通帳 ›</div></div>' +
      '<div class="home-bank-row">' +
      (settings.showTime ? cell('今日の記録', todayText, 'calendar') : cell('今週の読了', week.count + '<small>冊</small>', 'summary')) +
      cell('今月の読了', month.count + '<small>冊</small>', 'summary') + '</div></div>' +
    waitingImpressionHTML() + inboxHTML() +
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
    speedHTML(range) + paceHTML() + emotionHTML(range) +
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
    '<span class="all">' + r.v.pages + 'ページを' + durationText(r.v.ms) + '</span><span>1ページ <em>' + perPageText(r.v.perPage) + '</em></span><span>1冊 <em>' + (r.whole ? '約' + durationText(r.whole) : '—') + '</em></span></button>';
  return head + '<div class="v2-card"><div class="speed-main"><em>' + num(total.pages) + '</em>ページを<em>' + durationText(total.ms) + '</em></div>' +
    '<div class="stat-row two">' + cell('1ページあたり', perPageText(total.perPage), '') + cell('1冊あたり', avg ? durationText(avg) : '—', avg ? wholes.length + '冊の平均' : '') + '</div>' +
    '<div class="v2-sub" style="margin:8px 0 4px">※タイマーで測ってページを入れた' + total.counted + '回だけの数字です（測っていない読書は入りません）。1冊は「1ページの速さ×全ページ」の目安です。</div>' +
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
  let html = '<div class="info-card d-stats"><div class="v2-row" style="margin-bottom:12px"><button type="button" class="v2-btn fill" data-d="read" style="flex:1">' + (activeSession && activeSession.bookId === b.id ? '読書中を開く' : '読書を始める') + '</button>' +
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
    '<div class="d-line"><span>1冊あたり</span><b>' + (p.totalPages ? '約' + durationText(speed.perPage * p.totalPages) + '<span class="v2-sub">　全' + p.totalPages + 'ページ分</span>' : '<span class="v2-sub">全ページ数を入れると出ます</span>') + '</b></div>';
  html += line('定価', 'price', p.price ? '<span class="num">' + yen(p.price) + '</span><span class="v2-sub">　' + esc([PRICE_SOURCE_LABEL[p.priceSource], b.status === 'done' ? '資産に反映' : ''].filter(Boolean).join('・')) + '</span>' : '', '登録する');
  html += line('購入金額', 'paid', hasPaid(b) ? '<span class="num">' + yen(p.paid) + '</span>' : '', '分かれば入れる');
  const sold = soldOf(b);
  html += line('売却', 'sold', sold ? '手取り <span class="num">' + signedYen(sold.net) + '</span><span class="v2-sub sold-detail">販売' + num(sold.price) + '円−手数料' + num(sold.fee) + '円−送料' + num(sold.ship) + '円</span>' : '', '売れたら記録する');
  if(settings.showTime){
    if(sessions.length) html += '<details class="sessions"><summary>読書の履歴（' + sessions.length + '回）</summary>' + sessions.map(s => {
      const n = sessionPages(s);
      const pages = n ? 'p.' + s.startPage + '→' + s.endPage + '・1ページ ' + perPageText(s.elapsed / n) : 'ページ未記録';
      return '<div><span>' + esc(dateOfMs(s.start).replace(/-/g, '.')) + '・' + durationText(s.elapsed) + (settings.showPages ? '<small' + (n ? '' : ' class="unset"') + '>' + pages + '</small>' : '') +
        '</span><button type="button" class="v2-link" data-edit-session="' + esc(s.id) + '">直す</button></div>';
    }).join('') + '</details>';
    html += '<button type="button" class="v2-link" data-d="addSession">＋ 読書の記録を手で足す</button>';
  }
  html += '</div>' + seriesDetailHTML(b);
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
  else if(act === 'pages') openTextSheet('ページ', [['今のページ', plusOf(b).currentPage || '', 'number'], ['全部で何ページ', plusOf(b).totalPages || '', 'number']], v => updateBook(b.id, p => {
    p.currentPage = parseInt(v[0], 10) || null; p.totalPages = parseInt(v[1], 10) || null;
  }));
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
