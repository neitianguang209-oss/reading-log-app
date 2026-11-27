/* =========================================================
   v2（2026-11-27）：ホーム・記録・通帳・クイックメモ・読書タイマー・設定
   index.html の本体の後に読み込む（本体の books などをそのまま使う）。

   データの決まり
   ・これまでの項目は一切変えない。新しく足すものは本ごとの book.plus にまとめる。
       plus = { price, priceBase, priceSource, priceChecked, totalPages, currentPage,
                tags[], folders[], favorite, sessions[], notes[] }
   ・読書貯金（通帳）は保存しない。「読了の本の読了日と定価」から毎回計算するので、
     二重に加算されることも、カレンダー・統計とずれることも無い。
   ・本に紐づけていないメモだけは、この端末の reading-log-inbox に置く。
========================================================= */
const V2_SETTINGS_KEY = 'reading-log-settings';
const SESSION_KEY = 'reading-log-active-session';
const DRAFT_KEY = 'reading-log-memo-draft';
const NOTE_TYPES = [['thought', '感想'], ['quote', '印象に残った文章'], ['learn', '学び'], ['question', '疑問'], ['lookup', '後で調べたい'], ['idea', '考えたこと'], ['try', '実生活で試したい'], ['summary', '読了後の総括'], ['other', 'その他']];
const noteTypeLabel = t => (NOTE_TYPES.find(x => x[0] === t) || ['', 'メモ'])[1];
const BANK_COLORS = [['green', '#3C7F5C'], ['graphite', '#343A41'], ['indigo', '#35467D'], ['terra', '#94483A'], ['ochre', '#8F6D28'], ['plum', '#67406F']];

let settings = readJSON(V2_SETTINGS_KEY, {});
settings = Object.assign({ theme: 'dark', showTime: true, showPages: true, bank: 'green', frog: true }, settings);
let activeSession = readJSON(SESSION_KEY, null);
const ui = {
  tab: 'calendar', calMonth: todayStr().slice(0, 7), calDay: todayStr(),
  period: 'month', periodOffset: 0, trend: 'count',
  memoFilter: 'all', memoQuery: '', memoShow: 40, bankShow: 40, readingOpen: false
};
let shelfFolder = null;      // null=すべて / '★' / フォルダ名
let shelfMore = false;
let shelfRating = 0, shelfYear = '', shelfTag = '';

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
function progressOf(b){
  const p = plusOf(b);
  if(!p.totalPages || !p.currentPage) return null;
  return { cur: p.currentPage, total: p.totalPages, pct: Math.min(100, Math.round(p.currentPage / p.totalPages * 100)) };
}
function progressHTML(b){
  if(!settings.showPages) return '';
  const g = progressOf(b);
  return g ? '<div class="v2-progress"><i style="width:' + g.pct + '%"></i></div><div class="v2-sub">' + g.cur + ' / ' + g.total + 'ページ・' + g.pct + '%</div>' : '';
}
const frogSVG = () => '<svg class="frog" viewBox="0 0 120 104" aria-hidden="true">' +
  '<circle cx="42" cy="24" r="14" fill="#8CC98F"/><circle cx="78" cy="24" r="14" fill="#8CC98F"/>' +
  '<ellipse cx="60" cy="44" rx="34" ry="25" fill="#8CC98F"/>' +
  '<circle cx="42" cy="22" r="5" fill="#fff"/><circle cx="78" cy="22" r="5" fill="#fff"/><circle cx="43" cy="23" r="3" fill="#1D2B20"/><circle cx="77" cy="23" r="3" fill="#1D2B20"/>' +
  '<path d="M50 46q10 8 20 0" fill="none" stroke="#1D2B20" stroke-width="2.4" stroke-linecap="round"/>' +
  '<circle cx="36" cy="46" r="4.5" fill="#EFA59A" opacity=".8"/><circle cx="84" cy="46" r="4.5" fill="#EFA59A" opacity=".8"/>' +
  '<path d="M40 62L60 58l20 4 24 34q-44 12-88 0z" fill="#D99A4E"/><path d="M25 84q35 9 70 0" fill="none" stroke="#FBF1DC" stroke-width="3" stroke-dasharray="5 4"/>' +
  '<path d="M43 63q17 9 34 0" fill="none" stroke="#B4742F" stroke-width="3" stroke-linecap="round"/>' +
  '<path d="M42 78l18 5 18-5v18l-18 5-18-5z" fill="#FBF8F1" stroke="#1D2B20" stroke-width="2" stroke-linejoin="round"/><path d="M60 83v18" stroke="#1D2B20" stroke-width="2"/>' +
  '<ellipse cx="41" cy="88" rx="6" ry="5" fill="#8CC98F"/><ellipse cx="79" cy="88" rx="6" ry="5" fill="#8CC98F"/></svg>';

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
  showToast(price ? '読了。読書貯金に ' + yen(price) + ' 積みました' : '読了にしました。定価を入れると読書貯金に積まれます');
  autoFillBookInfo();
}

/* ---------- テーマ・設定 ---------- */
const darkQuery = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
function applySettings(){
  const theme = settings.theme === 'system' ? (darkQuery && !darkQuery.matches ? 'light' : 'dark') : settings.theme;
  document.documentElement.dataset.theme = theme;
  const meta = document.querySelector('meta[name="theme-color"]');
  if(meta) meta.content = theme === 'light' ? '#F5F5F2' : '#101211';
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
    '<div class="set-line"><span>通帳の色</span></div><div class="swatches">' + BANK_COLORS.map(c => '<button type="button" data-bank="' + c[0] + '" class="' + (settings.bank === c[0] ? 'on' : '') + '" style="background:' + c[1] + '" aria-label="通帳の色 ' + c[0] + '"></button>').join('') + '</div></div>';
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
  const addNote = (n, b) => out.push({ kind: 'note', id: n.id, book: b, type: noteTypeLabel(n.type), typeKey: n.type, text: n.body, date: n.createdAt ? dateOfMs(n.createdAt) : '', ts: n.createdAt || 0, fav: !!n.favorite, imp: !!n.important, act: !!n.actionable || n.type === 'try', tags: n.tags || [], page: n.page || '' });
  readInbox().forEach(n => addNote(n, null));
  books.forEach(b => {
    (plusOf(b).notes || []).forEach(n => addNote(n, b));
    (b.memos || []).forEach((m, i) => {
      const text = [m.quote, m.insight].filter(Boolean).join('\n— ');
      if(!text) return;
      out.push({ kind: 'sticky', index: i, book: b, type: '付箋', typeKey: m.quote ? 'quote' : 'learn', text, date: m.date || '', ts: m.date ? dateToTime(m.date) : 0, fav: !!m.fav, tags: m.emotions || [], page: m.page || '' });
    });
    (b.impressions || []).forEach((imp, i) => {
      if(!imp || !imp.text) return;
      const d = imp.date || '';
      out.push({ kind: 'impression', index: i, book: b, type: '感想', typeKey: 'thought', text: imp.text, date: d, ts: d ? dateToTime(d) : 0, fav: !!imp.fav, tags: [] });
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
    '<div class="note-top"><span class="note-type">' + esc(m.type) + '</span><span>' + (m.date ? esc(m.date.replace(/-/g, '.')) : '') + '</span>' +
    '<button type="button" class="note-star' + (m.fav ? ' on' : '') + '" data-star="' + esc(key) + '" aria-label="お気に入り">' + (m.fav ? '★' : '☆') + '</button></div>' +
    '<div class="note-body">' + esc(m.text) + '</div>' +
    (foot.length ? '<div class="note-foot">' + foot.map(f => '<span>' + esc(f) + '</span>').join('') + '</div>' : '') + '</div>';
}
function toggleStar(key){
  const [kind, a, i] = key.split('|');
  if(kind === 'note'){
    const f = findNote(a);
    if(!f) return;
    if(f.bookId) updateBook(f.bookId, p => { const n = p.notes.find(x => x.id === a); n.favorite = !n.favorite; });
    else writeInbox(readInbox().map(n => n.id === a ? Object.assign({}, n, { favorite: !n.favorite }) : n));
  } else {
    const b = bookById(a);
    const item = b && (kind === 'sticky' ? b.memos : b.impressions)[+i];
    if(!item) return;
    if(item.fav) delete item.fav; else item.fav = true;
    saveBooks(); cloudSetBook(b);
  }
}
// メモ一覧・詳細のメモを押したとき
function handleMemoClick(e){
  const star = e.target.closest('[data-star]');
  if(star){ e.stopPropagation(); toggleStar(star.dataset.star); refreshActive(); return true; }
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
const currentReading = () => books.filter(b => b.status === 'reading').sort((a, b) => lastTouched(b) - lastTouched(a));
function lastTouched(b){
  const s = plusOf(b).sessions || [];
  return Math.max(s.length ? s[s.length - 1].end : 0, sortTimeOf(b));
}

function openQuickMenu(){
  const icon = d => '<svg viewBox="0 0 24 24">' + d + '</svg>';
  const target = activeSession ? bookById(activeSession.bookId) : currentReading()[0];
  const el = openSheet('なにをする？',
    '<button type="button" class="quick-action" data-q="memo">' + icon('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>') + '<span>クイックメモ<small>思いついたことを、そのまま</small></span></button>' +
    '<button type="button" class="quick-action" data-q="read">' + icon('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M9 2h6"/>') + '<span>' + (activeSession ? '読書中の画面を開く' : '読書を始める') + '<small>' + (target ? esc(oneLine(target.title)) : '本を選んで時間を測る') + '</small></span></button>' +
    '<button type="button" class="quick-action" data-q="add">' + icon('<path d="M12 5v14M5 12h14"/>') + '<span>本を追加<small>バーコード・題名検索も使えます</small></span></button>');
  el.querySelectorAll('[data-q]').forEach(btn => btn.addEventListener('click', () => {
    closeSheet();
    if(btn.dataset.q === 'memo') openMemoSheet({});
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
  const flags = { favorite: !!src.favorite, important: !!src.important, actionable: !!src.actionable };
  const el = openSheet(found ? 'メモを直す' : 'クイックメモ',
    '<textarea class="v2-input" id="memoBody" placeholder="感じたこと・気になった一文・学び… キーボードのマイクで声でも入ります">' + esc(src.body || '') + '</textarea>' +
    '<button type="button" class="v2-btn fill" id="memoSave" style="width:100%;margin-top:10px;padding:14px;">保存</button>' +
    '<label class="v2-label">本（あとから紐づけてもよい）</label><select class="v2-input" id="memoBook">' + bookOptions(defaultBook, '本を選ばない') + '</select>' +
    '<label class="v2-label">種類</label><div class="v2-chips" id="memoTypes">' + NOTE_TYPES.map(t => '<button type="button" class="v2-chip' + (t[0] === type ? ' on' : '') + '" data-type="' + t[0] + '">' + t[1] + '</button>').join('') + '</div>' +
    '<label class="v2-label">印</label><div class="v2-chips" id="memoFlags">' + [['favorite', '★ お気に入り'], ['important', '重要'], ['actionable', '実践する']].map(f => '<button type="button" class="v2-chip' + (flags[f[0]] ? ' on' : '') + '" data-flag="' + f[0] + '">' + f[1] + '</button>').join('') + '</div>' +
    '<label class="v2-label">タグ（空白か「、」で区切る）</label><input class="v2-input" id="memoTags" value="' + esc((src.tags || []).join(' ')) + '">' +
    '<label class="v2-label">ページ</label><input class="v2-input" id="memoPage" type="number" inputmode="numeric" value="' + esc(src.page || '') + '">' +
    (found ? '<button type="button" class="v2-btn quiet" id="memoDelete" style="width:100%;margin-top:18px;color:var(--danger)">このメモを削除する</button>' : ''));
  const body = el.querySelector('#memoBody');
  const collect = () => ({
    body: body.value.trim(), type, tags: splitTags(el.querySelector('#memoTags').value), page: el.querySelector('#memoPage').value,
    favorite: flags.favorite, important: flags.important, actionable: flags.actionable
  });
  const keepDraft = () => { if(!found) writeJSON(DRAFT_KEY, body.value.trim() ? Object.assign(collect(), { bookId: el.querySelector('#memoBook').value }) : null); };
  el.addEventListener('input', keepDraft);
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
const elapsedOf = s => Math.max(0, (s.pausedAt || Date.now()) - s.start - (s.pausedMs || 0));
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
function startSession(bookId){
  if(activeSession){ openReading(); return; }
  const b = bookById(bookId);
  if(!b) return;
  // 積読・ステイの本は、読み始めたので「読書中」にする（読了した本の読み返しは何も変えない）
  if(b.status === 'tsundoku' || b.status === 'stay'){
    b.status = 'reading';
    if(!b.startDate) b.startDate = todayStr();
    saveBooks(); cloudSetBook(b);
    showToast('「読書中」にしました');
  }
  activeSession = { id: newId('s'), bookId, start: Date.now(), pausedAt: 0, pausedMs: 0, startPage: plusOf(b).currentPage || null };
  writeJSON(SESSION_KEY, activeSession);
  openReading();
}
function openReading(){ if(!activeSession) return; ui.readingOpen = true; renderReading(); renderMini(); }
function closeReading(){ ui.readingOpen = false; renderReading(); refreshActive(); }
function renderReading(){
  const el = $('readingOverlay');
  el.classList.toggle('show', !!(activeSession && ui.readingOpen));
  if(!activeSession || !ui.readingOpen){ el.innerHTML = ''; return; }
  const b = bookById(activeSession.bookId);
  const paused = !!activeSession.pausedAt;
  el.innerHTML = '<button type="button" class="v2-btn quiet small close" data-r="close">閉じる（計測は続きます）</button>' +
    coverHTML(b) + '<div class="state">' + (paused ? '一時停止中' : '読書中…') + '</div>' +
    '<h2>' + esc(b ? oneLine(b.title) : '本が見つかりません') + '</h2><div class="v2-sub">' + esc(b ? b.author : '') + '</div>' +
    '<div class="reading-time" id="readingTime"' + (settings.showTime ? '' : ' hidden') + '>' + clockText(elapsedOf(activeSession)) + '</div>' +
    (b ? progressHTML(b) : '') +
    '<div class="reading-btns"><button type="button" class="v2-btn" data-r="pause">' + (paused ? '再開' : '一時停止') + '</button>' +
    '<button type="button" class="v2-btn fill" data-r="end">読書終了</button><button type="button" class="v2-btn" data-r="memo">メモ</button></div>';
}
$('readingOverlay').addEventListener('click', e => {
  const t = e.target.closest('[data-r]');
  if(!t || !activeSession) return;
  const act = t.dataset.r;
  if(act === 'close') closeReading();
  else if(act === 'memo') openMemoSheet({ bookId: activeSession.bookId });
  else if(act === 'end') openEndSheet();
  else {
    if(activeSession.pausedAt){ activeSession.pausedMs += Date.now() - activeSession.pausedAt; activeSession.pausedAt = 0; }
    else activeSession.pausedAt = Date.now();
    writeJSON(SESSION_KEY, activeSession);
    renderReading(); renderMini();
  }
});
function endSession(){ activeSession = null; writeJSON(SESSION_KEY, null); ui.readingOpen = false; closeSheet(); renderReading(); renderMini(); }
function openEndSheet(){
  const s = activeSession;
  const b = bookById(s.bookId);
  const elapsed = elapsedOf(s);
  const minutes = Math.max(1, Math.round(elapsed / 60000));
  const p = plusOf(b);
  const el = openSheet('読書終了',
    '<label class="v2-label">読んだ時間（分）' + (elapsed > 4 * 3600000 ? '　※長いので、止め忘れなら直してください' : '') + '</label><input class="v2-input" id="endMinutes" type="number" inputmode="numeric" min="1" value="' + minutes + '">' +
    (b ? '<label class="v2-label">どの本を</label><div>『' + esc(oneLine(b.title)) + '』</div>' : '<label class="v2-label">本を選ぶ</label><select class="v2-input" id="endBook">' + bookOptions('') + '</select>') +
    '<label class="v2-label">今のページ（任意）</label><input class="v2-input" id="endPage" type="number" inputmode="numeric" value="' + esc(p.currentPage || '') + '">' +
    '<label class="v2-label">全部で何ページ（任意）</label><input class="v2-input" id="endTotal" type="number" inputmode="numeric" value="' + esc(p.totalPages || '') + '">' +
    (b && b.status !== 'done' ? '<div class="set-line" style="margin-top:12px"><span>この本を読了にする</span><button type="button" class="v2-chip" id="endDone">読了にする</button></div>' : '') +
    '<button type="button" class="v2-btn fill" id="endSave" style="width:100%;margin-top:16px;padding:14px">記録する</button>' +
    '<button type="button" class="v2-btn quiet" id="endDiscard" style="width:100%;margin-top:10px">記録せずにやめる</button>');
  let done = false;
  const doneBtn = el.querySelector('#endDone');
  if(doneBtn) doneBtn.addEventListener('click', () => { done = !done; doneBtn.classList.toggle('on', done); });
  el.querySelector('#endSave').addEventListener('click', () => {
    const bookId = b ? b.id : el.querySelector('#endBook').value;
    if(!bookById(bookId)){ showToast('本を選んでください'); return; }
    const mins = Math.max(1, parseInt(el.querySelector('#endMinutes').value, 10) || minutes);
    const ms = mins === minutes ? Math.max(1000, elapsed) : mins * 60000;
    const page = parseInt(el.querySelector('#endPage').value, 10) || null;
    const total = parseInt(el.querySelector('#endTotal').value, 10) || null;
    const end = Date.now();
    updateBook(bookId, plus => {
      plus.sessions = (plus.sessions || []).concat({ id: s.id, start: s.start, end, elapsed: ms, paused: Math.max(0, end - s.start - elapsed), startPage: s.startPage || null, endPage: page });
      if(page) plus.currentPage = page;
      if(total) plus.totalPages = total;
    });
    const title = oneLine(bookById(bookId).title);
    endSession();
    if(done) markDone(bookId); else showToast('『' + title + '』を' + durationText(ms) + '読みました');
    refreshActive();
  });
  el.querySelector('#endDiscard').addEventListener('click', () => {
    if(!confirm('今回の読書時間は残りません。よいですか？')) return;
    endSession(); refreshActive();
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
  el.innerHTML = coverHTML(b) + '<span class="t">' + (activeSession.pausedAt ? '一時停止中' : '読書中') + '・' + esc(b ? oneLine(b.title) : '') +
    '<b id="miniTime">' + (settings.showTime ? clockText(elapsedOf(activeSession)) : '') + '</b></span><button type="button" class="v2-btn small">開く</button>';
}
$('miniReading').addEventListener('click', openReading);
setInterval(() => {
  if(!activeSession || activeSession.pausedAt || document.visibilityState === 'hidden') return;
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
async function fetchPriceInfo(isbn, skipNdl){
  let base = 0, pages = 0, source = '', reached = false, ndlOk = false;
  if(!skipNdl) try{
    const items = await fetchNdl({ isbn: isbn, cnt: 20 });
    reached = true; ndlOk = true;
    items.forEach(it => { if(!base && it.price){ base = it.price; source = 'ndl'; } if(!pages && it.pages && it.paper) pages = it.pages; });
  }catch(e){ console.warn('国会図書館から定価を取れませんでした', e); }
  if(!base || !pages){
    try{
      const o = await fetchOpenBd(isbn);
      reached = true;
      if(o){ if(!base && o.price){ base = o.price; source = 'openbd'; } if(!pages && o.pages) pages = o.pages; }
    }catch(e){ console.warn('openBD から定価を取れませんでした', e); }
  }
  return { base, pages, source, reached, ndlOk };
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
const needsPrice = b => !!bookIsbn(b) && !plusOf(b).priceChecked;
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
      const gotPrice = info.base && !plusOf(now).price, gotPages = info.pages && !plusOf(now).totalPages;
      if(priceDone || pagesDone || gotPrice || gotPages){
        updateBook(t.id, p => {
          if(priceDone) p.priceChecked = true;
          if(pagesDone) p.pagesChecked = true;
          if(gotPrice){ p.price = taxIn(info.base); p.priceBase = info.base; p.priceSource = info.source; }
          if(gotPages) p.totalPages = info.pages;
        });
        if(gotPrice || gotPages) changed++;
      }
      await sleep(3000);   // 続けて問い合わせると断られるので、間をあける
    }
    if(changed && !sheet.classList.contains('show')) refreshActive();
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
    let list = [];
    try{
      if(bookIsbn(b)) list = await fetchNdl({ isbn: bookIsbn(b), cnt: 20 });
      if(!list.some(i => i.price)) list = await fetchNdl({ title: oneLine(b.title), cnt: 40 });
    }catch(err){ console.warn('定価の候補を探せませんでした', err); }
    const want = foldText(b.title).str;
    const seen = new Set();
    list = list.filter(i => {
      const t = foldText(i.title).str, k = i.isbn + '|' + i.price;
      if(!i.price || !i.paper || seen.has(k) || !(want.includes(t) || t.includes(want))) return false;
      seen.add(k); return true;
    }).slice(0, 8);
    btn.disabled = false; btn.textContent = 'もう一度探す';
    box.innerHTML = list.length ? list.map((i, n) => '<button type="button" class="quick-action" data-cand="' + n + '" style="margin-top:10px"><span>' + yen(taxIn(i.price)) +
      '<small>' + esc([i.title + (i.volume ? ' ' + i.volume : ''), i.publisher, i.series, i.year, '本体' + num(i.price) + '円'].filter(Boolean).join('・')) + '</small></span></button>').join('')
      : '<div class="v2-empty">定価の分かる候補が見つかりませんでした。裏表紙を見て入れてください。</div>';
    box.querySelectorAll('[data-cand]').forEach(c => c.addEventListener('click', () => {
      const i = list[+c.dataset.cand];
      apply(taxIn(i.price), { priceBase: i.price, priceSource: 'ndl', isbn: i.isbn || '', pages: i.pages || 0 });
    }));
  });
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
    const time = (plusOf(b).sessions || []).reduce((s, x) => s + x.elapsed, 0);
    const days = b.startDate ? Math.max(1, Math.round((dateToTime(today) - dateToTime(b.startDate)) / 86400000) + 1) : 0;
    const mine = activeSession && activeSession.bookId === b.id;
    return '<div class="v2-card"><div class="home-now">' + coverHTML(b, 'data-open="' + esc(b.id) + '"') + '<div class="home-now-info">' +
      '<div class="home-now-title" data-open="' + esc(b.id) + '">' + esc(oneLine(b.title)) + '</div><div class="v2-sub">' + esc(b.author) + '</div>' +
      '<div class="v2-sub" style="margin-top:8px">' + [days ? days + '日目' : '', settings.showTime && time ? '合計 ' + durationText(time) : ''].filter(Boolean).join('・') + '</div>' + progressHTML(b) + '</div></div>' +
      '<div class="home-actions"><button type="button" class="v2-btn fill" data-start="' + esc(b.id) + '">' + (mine ? '読書中を開く' : '読書を始める') + '</button><button type="button" class="v2-btn" data-note="' + esc(b.id) + '">＋ メモ</button></div></div>';
  };
  const alsoRow = b => '<div class="also-row">' + coverHTML(b, 'data-open="' + esc(b.id) + '"') + '<div class="t" data-open="' + esc(b.id) + '"><b>' + esc(oneLine(b.title)) + '</b>' + progressHTML(b) + '</div>' +
    '<button type="button" class="v2-btn small fill" data-start="' + esc(b.id) + '">読む</button><button type="button" class="v2-btn small" data-note="' + esc(b.id) + '">メモ</button></div>';
  const week = totalsFor(periodRange('week', 0));
  const todayTime = allSessions().filter(s => s.date === today).reduce((a, s) => a + s.elapsed, 0);
  const cell = (k, v, tab) => '<div class="tappable" data-goto="' + tab + '"><div class="k">' + k + '</div><div class="v">' + v + '</div></div>';
  el.innerHTML =
    '<div class="v2-head"><h1>いま読んでいる本</h1><span>' + mdText(today) + '</span></div>' +
    (reading.length ? nowCard(reading[0]) + (reading.length > 1 ? '<div class="v2-card home-also">' + reading.slice(1).map(alsoRow).join('') + '</div>' : '') : '<div class="v2-card v2-empty">読書中の本はありません。<br>右下の「＋」から本を追加するか、下の本を開いて始めましょう。</div>') +
    '<div class="v2-card"><div class="stat-row">' +
      (settings.showTime ? cell('今日', todayTime ? Math.round(todayTime / 60000) + '<small>分</small>' : '0<small>分</small>', 'calendar') : cell('今週の読了', week.count + '<small>冊</small>', 'summary')) +
      cell('今月の読了', totalsFor(periodRange('month', 0)).count + '<small>冊</small>', 'summary') +
      cell('読書貯金', '<span style="font-size:18px">' + yen(balanceNow()) + '</span>', 'bank') + '</div></div>' +
    strip('ひと休み中', stays) + strip('最近読んだ本', recent) + strip('次に読みたい本', next);
}
$('homeBody').addEventListener('click', e => {
  const t = e.target.closest('[data-open],[data-start],[data-note],[data-goto]');
  if(!t) return;
  if(t.dataset.start) activeSession ? openReading() : startSession(t.dataset.start);
  else if(t.dataset.note) openMemoSheet({ bookId: t.dataset.note });
  else if(t.dataset.open) openDetail(t.dataset.open);
  else openRecord(t.dataset.goto);
});
function goHome(){ renderHome(); showScreen('Home'); }
function openRecord(tab){ if(tab) ui.tab = tab; renderStats(); showScreen('Stats'); }

/* ---------- 記録 ---------- */
function renderRecord(){
  document.querySelectorAll('#recTabs button').forEach(b => b.classList.toggle('on', b.dataset.rec === ui.tab));
  $('recAnalysis').hidden = ui.tab !== 'analysis';
  const el = $('recBody');
  el.hidden = ui.tab === 'analysis';
  if(ui.tab === 'calendar') el.innerHTML = calendarHTML();
  else if(ui.tab === 'summary') el.innerHTML = summaryHTML();
  else if(ui.tab === 'bank') el.innerHTML = bankHTML();
  else if(ui.tab === 'memos') renderMemoTab(el);
  else el.innerHTML = '';
}
function dayMap(month){
  const map = {};
  const touch = (date, b) => {
    if(!date || date.slice(0, 7) !== month) return null;
    const d = map[date] || (map[date] = new Map());
    const key = b ? b.id : '';
    if(!d.has(key)) d.set(key, { book: b, time: 0, marks: [], memos: [] });
    return d.get(key);
  };
  allSessions().forEach(s => { const x = touch(s.date, s.book); if(x) x.time += s.elapsed; });
  books.forEach(b => {
    const s = touch(b.startDate, b); if(s) s.marks.push('読み始め');
    if(b.status === 'done'){ const e = touch(b.endDate, b); if(e) e.marks.push('読了'); }
  });
  allMemos().forEach(m => { const x = touch(m.date, m.book); if(x) x.memos.push(m); });
  return map;
}
function calendarHTML(){
  const [y, m] = ui.calMonth.split('-').map(Number);
  const first = new Date(y, m - 1, 1), days = new Date(y, m, 0).getDate();
  const map = dayMap(ui.calMonth);
  let cells = ['日', '月', '火', '水', '木', '金', '土'].map(d => '<div class="dow">' + d + '</div>').join('');
  for(let i = 0; i < first.getDay(); i++) cells += '<div class="cal-day" aria-hidden="true"></div>';
  for(let d = 1; d <= days; d++){
    const date = ui.calMonth + '-' + String(d).padStart(2, '0');
    const items = map[date] ? Array.from(map[date].values()) : [];
    const withBook = items.filter(x => x.book);
    cells += '<button type="button" class="cal-day' + (date === todayStr() ? ' today' : '') + (date === ui.calDay ? ' sel' : '') + '" data-day="' + date + '"><span class="n">' + d + '</span>' +
      (withBook.length ? '<span class="cal-stack">' + withBook.slice(0, 3).map(x => coverHTML(x.book)).join('') + (withBook.length > 1 ? '<em>' + withBook.length + '</em>' : '') + '</span>' : (items.length ? '<span>✎</span>' : '')) + '</button>';
  }
  const sel = ui.calDay.slice(0, 7) === ui.calMonth && map[ui.calDay] ? Array.from(map[ui.calDay].values()) : [];
  const dayHTML = sel.map(x => '<div class="day-item" ' + (x.book ? 'data-open="' + esc(x.book.id) + '"' : '') + '>' + coverHTML(x.book) + '<div style="min-width:0"><div class="t">' + esc(x.book ? oneLine(x.book.title) : '本は未設定のメモ') + '</div>' +
    '<div class="v2-sub">' + [settings.showTime && x.time ? durationText(x.time) + '読んだ' : '', x.marks.join('・'), x.memos.length ? 'メモ' + x.memos.length : ''].filter(Boolean).join('・') + '</div>' +
    x.memos.slice(0, 3).map(n => '<div class="m">' + esc(n.text) + '</div>').join('') + '</div></div>').join('');
  return '<div class="v2-nav"><button type="button" data-cal="-1" aria-label="前の月">‹</button><b>' + y + '年' + m + '月</b><button type="button" data-cal="1" aria-label="次の月"' + (ui.calMonth >= todayStr().slice(0, 7) ? ' disabled' : '') + '>›</button></div>' +
    '<div class="cal">' + cells + '</div>' +
    (ui.calDay.slice(0, 7) === ui.calMonth ? '<div class="v2-sec"><h2>' + mdText(ui.calDay) + ' の記録</h2></div>' + (dayHTML ? '<div class="v2-card">' + dayHTML + '</div>' : '<div class="v2-empty">この日の記録はありません</div>') : '');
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
  return rows.map(r => '<div class="hbar"><span>' + esc(r[0]) + '</span><span class="tr"><i style="width:' + Math.round(r[1] / max * 100) + '%;display:block"></i></span><span class="val">' + textOf(r[1]) + '</span></div>').join('');
}
function stackHTML(list){
  if(!list.length) return '<div class="v2-empty">読了した本がここに積み上がります</div>';
  const sorted = list.slice().sort((a, b) => (b.endDate || '').localeCompare(a.endDate || ''));
  return frogSVG() + '<div class="stack">' + sorted.map((b, i) => {
    const pages = plusOf(b).totalPages || 250;
    const h = Math.max(20, Math.min(40, Math.round(pages / 12)));
    const w = 62 + ((b.coverColorIndex * 13 + oneLine(b.title).length * 7) % 30);
    return '<button type="button" class="c' + (i % 3) + '" data-open="' + esc(b.id) + '" style="width:' + w + '%;height:' + h + 'px">' + esc(oneLine(b.title)) + '</button>';
  }).join('') + '<div class="floor"></div></div>';
}
function summaryHTML(){
  const range = periodRange(ui.period, ui.periodOffset);
  const t = totalsFor(range);
  const prev = ui.period === 'all' ? null : totalsFor(periodRange(ui.period, ui.periodOffset - 1));
  const diff = (a, b, fmt) => prev ? (a - b === 0 ? '±0' : (a > b ? '+' : '−') + fmt(Math.abs(a - b))) : '';
  const cell = (k, v, d) => '<div><div class="k">' + k + '</div><div class="v">' + v + '</div><div class="d">' + d + '</div></div>';
  const cells = [cell('読了', t.count + '<small>冊</small>', prev ? diff(t.count, prev.count, String) : '')];
  if(settings.showPages) cells.push(cell('ページ', num(t.pages), t.noPages ? t.noPages + '冊は未登録' : (prev ? diff(t.pages, prev.pages, num) : '')));
  if(settings.showTime) cells.push(cell('読書時間', t.time >= 3600000 ? (t.time / 3600000).toFixed(1) + '<small>時間</small>' : Math.round(t.time / 60000) + '<small>分</small>', prev ? diff(t.time, prev.time, durationText) : ''));
  cells.push(cell('メモ', num(t.memos), prev ? diff(t.memos, prev.memos, String) : ''));
  cells.push(cell('読書資産', '<span style="font-size:19px">' + yen(t.money) + '</span>', prev ? diff(t.money, prev.money, yen) : ''));
  // 直近6か月の推移
  const months = [];
  for(let i = -5; i <= 0; i++){ const r = periodRange('month', i); months.push({ label: parseInt(r.from.slice(5, 7), 10) + '月', t: totalsFor(r) }); }
  const trends = [['count', '冊数', x => x, String]].concat(settings.showPages ? [['pages', 'ページ', x => x, num]] : [], settings.showTime ? [['time', '時間', x => x, v => (v / 3600000).toFixed(1) + 'h']] : [], [['money', '資産', x => x, num]]);
  const tr = trends.find(x => x[0] === ui.trend) || trends[0];
  const max = Math.max(1, ...months.map(x => x.t[tr[0]]));
  const bars = months.map((x, i) => '<div class="col' + (i === 5 ? ' cur' : '') + '"><b>' + (x.t[tr[0]] ? tr[3](x.t[tr[0]]) : '') + '</b><i style="height:' + Math.round(x.t[tr[0]] / max * 90) + 'px"></i><span>' + x.label + '</span></div>').join('');
  const genres = genreRows(t.done, () => 1, v => v + '冊');
  return '<div class="v2-seg">' + [['week', '週'], ['month', '月'], ['year', '年'], ['all', '全体']].map(p => '<button type="button" data-period="' + p[0] + '" class="' + (ui.period === p[0] ? 'on' : '') + '">' + p[1] + '</button>').join('') + '</div>' +
    (ui.period === 'all' ? '' : '<div class="v2-nav"><button type="button" data-step="-1" aria-label="前へ">‹</button><b>' + range.label + '</b><button type="button" data-step="1" aria-label="次へ"' + (ui.periodOffset >= 0 ? ' disabled' : '') + '>›</button></div>') +
    '<div class="v2-card"><div class="stat-row">' + cells.join('') + '</div>' + (prev ? '<div class="v2-sub" style="text-align:center;margin-top:6px">増減は' + range.prev + '</div>' : '') + '</div>' +
    '<div class="v2-sec"><h2>直近6か月</h2></div><div class="v2-card"><div class="v2-seg">' + trends.map(x => '<button type="button" data-trend="' + x[0] + '" class="' + (tr[0] === x[0] ? 'on' : '') + '">' + x[1] + '</button>').join('') + '</div><div class="bars">' + bars + '</div></div>' +
    (genres ? '<div class="v2-sec"><h2>ジャンル</h2></div><div class="v2-card">' + genres + '</div>' : '') +
    '<div class="v2-sec"><h2>積み上がった本</h2><span class="v2-sub">' + t.count + '冊</span></div><div class="v2-card">' + stackHTML(t.done) + '</div>';
}
function bankHTML(){
  const rows = ledger();
  const missing = doneList().filter(b => !plusOf(b).price).sort((a, b) => sortTimeOf(b) - sortTimeOf(a));
  const total = balanceNow();
  const month = totalsFor(periodRange('month', 0)).money, year = totalsFor(periodRange('year', 0)).money;
  const shown = rows.slice().reverse().slice(0, ui.bankShow);
  let lastYear = '';
  const trs = shown.map(r => {
    const y = r.date.slice(0, 4);
    const head = y !== lastYear ? '<tr><td colspan="4" class="v2-sub" style="padding:10px 0 2px">' + (y ? y + '年' : '読了日なし') + '</td></tr>' : '';
    lastYear = y;
    return head + '<tr><td class="dt num">' + mdText(r.date) + '</td><td class="nm" data-open="' + esc(r.book.id) + '">' + esc(oneLine(r.book.title)) + '</td><td class="amt num">+' + num(r.amount) + '</td><td class="bl num">' + num(r.balance) + '</td></tr>';
  }).join('');
  const genres = genreRows(rows.map(r => r.book), b => plusOf(b).price, yen);
  return '<div class="bank" data-color="' + esc(settings.bank) + '"><div class="k"><span>読書貯金口座</span><span>' + rows.length + '冊</span></div><div class="bal">' + num(total) + '<small>円</small></div>' +
    '<div class="k" style="justify-content:flex-start;gap:16px;margin-top:6px"><span>今月 +' + num(month) + '</span><span>今年 +' + num(year) + '</span></div>' + frogSVG() + '</div>' +
    (missing.length ? '<details class="v2-card"' + (rows.length ? '' : ' open') + '><summary style="cursor:pointer;font-size:13.5px;font-weight:700">定価が未登録の本　' + missing.length + '冊</summary><div class="v2-sub" style="margin:8px 0">金額が分からない本は積まれません（推測はしません）。</div>' +
      missing.map(b => '<div class="price-row"><span class="t">' + esc(oneLine(b.title)) + '</span><button type="button" class="v2-btn small" data-price="' + esc(b.id) + '">定価を入れる</button></div>').join('') + '</details>' : '') +
    (rows.length ? '<div class="v2-card"><table class="ledger"><tr><th class="dt">読了日</th><th>書名</th><th class="amt">お預け</th><th class="bl">残高</th></tr>' + trs + '</table>' +
      (rows.length > shown.length ? '<button type="button" class="v2-link" data-bank-more style="width:100%">もっと見る</button>' : '') + '</div>' : '<div class="v2-empty">読了した本に定価が入ると、通帳に1行ずつ増えていきます。</div>') +
    (genres ? '<div class="v2-sec"><h2>ジャンル別の読書資産</h2></div><div class="v2-card">' + genres + '</div>' : '') +
    '<div class="v2-sub" style="text-align:center;margin-top:12px">定価の合計を数えるもので、お金が貯まるわけではありません。</div>';
}
function renderMemoTab(el){
  if(!el.querySelector('#memoSearch')){
    el.innerHTML = '<input class="v2-input" id="memoSearch" placeholder="メモを探す" autocomplete="off" style="margin-bottom:10px"><div class="v2-chips scroll" id="memoFilterRow"></div><div id="memoListV2"></div>';
    el.querySelector('#memoSearch').value = ui.memoQuery;
    el.querySelector('#memoSearch').addEventListener('input', e => { ui.memoQuery = e.target.value; ui.memoShow = 40; renderMemoTab(el); });
  }
  const filters = [['all', 'すべて'], ['fav', '★ お気に入り'], ['imp', '重要'], ['act', '実践'], ['nobook', '本が未設定']].concat(NOTE_TYPES.filter(t => t[0] !== 'try').map(t => ['t:' + t[0], t[1]]));
  el.querySelector('#memoFilterRow').innerHTML = filters.map(f => '<button type="button" class="v2-chip' + (ui.memoFilter === f[0] ? ' on' : '') + '" data-mf="' + f[0] + '">' + f[1] + '</button>').join('');
  const terms = ui.memoQuery.trim() ? preparePhraseQuery(ui.memoQuery).terms.map(f => f.str) : [];
  const f = ui.memoFilter;
  const list = allMemos().filter(m => {
    if(f === 'fav' && !m.fav) return false;
    if(f === 'imp' && !m.imp) return false;
    if(f === 'act' && !m.act) return false;
    if(f === 'nobook' && m.book) return false;
    if(f.startsWith('t:') && m.typeKey !== f.slice(2)) return false;
    if(!terms.length) return true;
    const hay = foldText([m.text, (m.tags || []).join(' '), m.book ? m.book.title + ' ' + m.book.author : ''].join(' ')).str;
    return terms.every(t => hay.includes(t));
  });
  el.querySelector('#memoListV2').innerHTML = '<div class="v2-sub" style="margin:0 2px 8px">' + list.length + '件</div>' +
    (list.length ? list.slice(0, ui.memoShow).map(m => noteCardHTML(m)).join('') : '<div class="v2-empty">当てはまるメモはありません</div>') +
    (list.length > ui.memoShow ? '<button type="button" class="v2-link" data-memo-more style="width:100%">もっと見る</button>' : '');
}
$('recTabs').addEventListener('click', e => {
  const t = e.target.closest('[data-rec]');
  if(!t) return;
  ui.tab = t.dataset.rec;
  $('screenStats').scrollTop = 0;
  renderStats();
});
$('recBody').addEventListener('click', e => {
  if(handleMemoClick(e)) return;
  const t = e.target.closest('[data-cal],[data-day],[data-open],[data-period],[data-step],[data-trend],[data-price],[data-bank-more],[data-mf],[data-memo-more]');
  if(!t) return;
  const d = t.dataset;
  if(d.open){ openDetail(d.open); return; }
  if(d.price){ openPriceSheet(d.price); return; }
  if(d.cal){ const [y, m] = ui.calMonth.split('-').map(Number); ui.calMonth = toDateStr(new Date(y, m - 1 + Number(d.cal), 1)).slice(0, 7); ui.calDay = ui.calMonth === todayStr().slice(0, 7) ? todayStr() : ''; }
  if(d.day) ui.calDay = d.day;
  if(d.period){ ui.period = d.period; ui.periodOffset = 0; }
  if(d.step) ui.periodOffset = Math.min(0, ui.periodOffset + Number(d.step));
  if(d.trend) ui.trend = d.trend;
  if(t.hasAttribute('data-bank-more')) ui.bankShow += 100;
  if(d.mf){ ui.memoFilter = d.mf; ui.memoShow = 40; }
  if(t.hasAttribute('data-memo-more')) ui.memoShow += 60;
  renderRecord();
});

/* ---------- 本の詳細に足す部分 ---------- */
function v2DetailTop(b){
  const p = plusOf(b);
  const sessions = (p.sessions || []).slice().reverse();
  const time = sessions.reduce((s, x) => s + x.elapsed, 0);
  const line = (k, key, value, empty) => '<div class="d-line"><span>' + k + '</span><button type="button" class="val' + (value ? '' : ' unset') + '" data-d="' + key + '">' + (value || empty) + '</button></div>';
  let html = '<div class="info-card d-stats"><div class="v2-row" style="margin-bottom:12px"><button type="button" class="v2-btn fill" data-d="read" style="flex:1">' + (activeSession && activeSession.bookId === b.id ? '読書中を開く' : '読書を始める') + '</button>' +
    '<button type="button" class="v2-btn" data-d="memo" style="flex:1">＋ メモ</button>' + (b.status !== 'done' ? '<button type="button" class="v2-btn quiet" data-d="done">読了にする</button>' : '') + '</div>';
  if(settings.showPages){
    html += progressHTML(b) + line('ページ', 'pages', p.currentPage || p.totalPages ? esc((p.currentPage ? p.currentPage + ' / ' : '全 ') + (p.totalPages || '?') + 'ページ') : '', '記録する');
  }
  if(settings.showTime && time) html += '<div class="d-line"><span>読書時間</span><b>' + durationText(time) + '（' + sessions.length + '回）</b></div>';
  html += line('定価', 'price', p.price ? yen(p.price) + (b.status === 'done' ? '<span class="v2-sub">　貯金済み</span>' : '') : '', '登録する') +
    line('フォルダ', 'folders', esc((p.folders || []).join('・')), '入れる') +
    line('タグ', 'tags', esc((p.tags || []).map(t => '#' + t).join(' ')), '付ける');
  if(settings.showTime && sessions.length) html += '<details class="sessions"><summary>読書の履歴</summary>' + sessions.map(s =>
    '<div><span>' + esc(dateOfMs(s.start).replace(/-/g, '.')) + '・' + durationText(s.elapsed) + (s.endPage ? '・p.' + s.endPage + 'まで' : '') + '</span><button type="button" class="v2-link" data-del-session="' + esc(s.id) + '">削除</button></div>').join('') + '</details>';
  html += '</div>';
  const notes = (p.notes || []).slice().sort((a, c) => c.createdAt - a.createdAt);
  if(notes.length){
    html += '<div class="v2-sec" style="margin-top:4px"><h2>メモ ' + notes.length + '</h2></div><div id="detailNotes">' + notes.map(n =>
      noteCardHTML({ kind: 'note', id: n.id, book: b, type: noteTypeLabel(n.type), text: n.body, date: dateOfMs(n.createdAt), fav: !!n.favorite, imp: !!n.important, act: !!n.actionable || n.type === 'try', tags: n.tags, page: n.page }, true)).join('') + '</div>';
  }
  return html;
}
function v2SyncDetailChrome(b){
  const fav = $('detailFavBtn');
  const on = !!plusOf(b).favorite;
  fav.classList.toggle('on', on);
  fav.textContent = on ? '★' : '☆';
  $('detailStatusChip').textContent = statusLabelMap[b.status];
}
function openTextSheet(title, fields, onSave){
  const el = openSheet(title, fields.map((f, i) => '<label class="v2-label">' + f[0] + '</label><input class="v2-input" data-f="' + i + '" type="' + f[2] + '"' + (f[2] === 'number' ? ' inputmode="numeric"' : '') + ' value="' + esc(f[1]) + '">').join('') +
    '<button type="button" class="v2-btn fill" id="textSave" style="width:100%;margin-top:14px;padding:13px">保存</button>');
  el.querySelector('#textSave').addEventListener('click', () => { onSave(Array.from(el.querySelectorAll('[data-f]')).map(i => i.value)); closeSheet(); refreshActive(); });
}
const allValues = key => Array.from(new Set(books.reduce((a, b) => a.concat(plusOf(b)[key] || []), []))).sort((a, b) => a.localeCompare(b, 'ja'));
function openChoiceSheet(ids, key, title){
  const label = key === 'folders' ? 'フォルダ' : 'タグ';
  const render = () => {
    const list = ids.map(bookById).filter(Boolean);
    const has = v => list.every(b => (plusOf(b)[key] || []).includes(v));
    const all = allValues(key);
    const el = openSheet(title, '<div class="v2-chips">' + (all.length ? all.map(v => '<button type="button" class="v2-chip' + (has(v) ? ' on' : '') + '" data-v="' + esc(v) + '">' + esc(v) + '</button>').join('') : '<span class="v2-sub">まだ' + label + 'はありません</span>') + '</div>' +
      '<label class="v2-label">新しい' + label + '</label><div class="v2-row" style="flex-wrap:nowrap"><input class="v2-input" id="choiceNew" placeholder="' + (key === 'folders' ? '例：就活で読む' : '例：心理学') + '"><button type="button" class="v2-btn" id="choiceAdd">追加</button></div>' +
      '<button type="button" class="v2-btn fill" id="choiceDone" style="width:100%;margin-top:16px;padding:13px">完了</button>');
    const set = (v, on) => ids.forEach(id => updateBook(id, p => { const cur = (p[key] || []).filter(x => x !== v); p[key] = on ? cur.concat(v) : cur; }));
    el.querySelectorAll('[data-v]').forEach(c => c.addEventListener('click', () => { set(c.dataset.v, !has(c.dataset.v)); render(); refreshActive(); }));
    el.querySelector('#choiceAdd').addEventListener('click', () => {
      const v = el.querySelector('#choiceNew').value.trim();
      if(!v) return;
      set(v, true); render(); refreshActive();
    });
    el.querySelector('#choiceDone').addEventListener('click', () => { closeSheet(); refreshActive(); });
  };
  render();
}
$('detailBody').addEventListener('click', e => {
  const b = bookById(currentDetailId);
  if(!b) return;
  if(e.target.closest('.note') && handleMemoClick(e)) return;
  const del = e.target.closest('[data-del-session]');
  if(del){
    if(!confirm('この読書時間の記録を削除しますか？')) return;
    updateBook(b.id, p => { p.sessions = p.sessions.filter(s => s.id !== del.dataset.delSession); });
    refreshActive(); return;
  }
  const t = e.target.closest('[data-d]');
  if(!t) return;
  const act = t.dataset.d;
  if(act === 'read') activeSession ? openReading() : startSession(b.id);
  else if(act === 'memo') openMemoSheet({ bookId: b.id });
  else if(act === 'done'){ markDone(b.id); refreshActive(); }
  else if(act === 'price') openPriceSheet(b.id);
  else if(act === 'folders') openChoiceSheet([b.id], 'folders', 'フォルダに入れる');
  else if(act === 'tags') openChoiceSheet([b.id], 'tags', 'タグを付ける');
  else if(act === 'pages') openTextSheet('ページ', [['今のページ', plusOf(b).currentPage || '', 'number'], ['全部で何ページ', plusOf(b).totalPages || '', 'number']], v => updateBook(b.id, p => {
    p.currentPage = parseInt(v[0], 10) || null; p.totalPages = parseInt(v[1], 10) || null;
  }));
});
$('detailFavBtn').addEventListener('click', () => {
  const b = updateBook(currentDetailId, p => { p.favorite = !p.favorite; });
  if(b) v2SyncDetailChrome(b);
});

/* ---------- 本棚：フォルダ・お気に入り・絞り込み ---------- */
function v2ShelfFilter(b){
  const p = plusOf(b);
  if(shelfFolder === '★' && !p.favorite) return false;
  if(shelfFolder && shelfFolder !== '★' && !(p.folders || []).includes(shelfFolder)) return false;
  if(shelfRating && (b.rating || 0) < shelfRating) return false;
  if(shelfYear && !(b.status === 'done' && (b.endDate || '').startsWith(shelfYear))) return false;
  if(shelfTag && !(p.tags || []).includes(shelfTag)) return false;
  return true;
}
const v2ShelfNarrowed = () => !!(shelfFolder || shelfRating || shelfYear || shelfTag);
function v2RenderShelfTabs(){
  const folders = allValues('folders');
  if(shelfFolder && shelfFolder !== '★' && !folders.includes(shelfFolder)) shelfFolder = null;
  const extra = !!(shelfRating || shelfYear || shelfTag);
  $('shelfTabs').innerHTML = [[null, 'すべて'], ['★', '★ お気に入り']].concat(folders.map(f => [f, f])).map(f =>
    '<button type="button" data-folder="' + esc(f[0] || '') + '" class="' + (shelfFolder === f[0] ? 'on' : '') + '">' + esc(f[1]) + '</button>').join('') +
    '<button type="button" data-more class="' + (extra ? 'on' : '') + '">絞り込み' + (shelfMore ? ' ▴' : ' ▾') + '</button>';
  const more = $('shelfMoreBox');
  more.hidden = !shelfMore;
  if(!shelfMore) return;
  const years = Array.from(new Set(doneList().map(b => (b.endDate || '').slice(0, 4)).filter(Boolean))).sort().reverse();
  const tags = allValues('tags');
  const chips = (kind, cur, list) => '<div class="v2-chips">' + list.map(o => '<button type="button" class="v2-chip' + (String(cur) === String(o[0]) ? ' on' : '') + '" data-' + kind + '="' + esc(o[0]) + '">' + esc(o[1]) + '</button>').join('') + '</div>';
  more.innerHTML = '<label class="v2-label">評価</label>' + chips('rating', shelfRating, [[3, '★3以上'], [4, '★4以上'], [5, '★5']]) +
    (years.length ? '<label class="v2-label">読了した年</label>' + chips('year', shelfYear, years.map(y => [y, y + '年'])) : '') +
    (tags.length ? '<label class="v2-label">タグ</label>' + chips('tag', shelfTag, tags.map(t => [t, '#' + t])) : '');
}
$('shelfTabs').addEventListener('click', e => {
  const t = e.target.closest('button');
  if(!t) return;
  if(t.hasAttribute('data-more')) shelfMore = !shelfMore;
  else shelfFolder = t.dataset.folder || null;
  renderList();
});
$('shelfMoreBox').addEventListener('click', e => {
  const t = e.target.closest('button');
  if(!t) return;
  const d = t.dataset;
  if(d.rating) shelfRating = shelfRating === +d.rating ? 0 : +d.rating;
  if(d.year) shelfYear = shelfYear === d.year ? '' : d.year;
  if(d.tag) shelfTag = shelfTag === d.tag ? '' : d.tag;
  renderList();
});
$('selectFolderBtn').addEventListener('click', () => {
  const ids = Array.from(selectedBookIds);
  if(!ids.length) return;
  exitSelectMode();
  openChoiceSheet(ids, 'folders', ids.length + '冊をフォルダに入れる');
});

/* ---------- 本体からの呼び出し ---------- */
function v2OnScreen(name){
  closeSheet();
  const tab = /^(Home|List|Stats|Settings)$/.test(name);
  $('v2Fab').classList.toggle('show', tab && name !== 'Settings');
  if(name === 'Auth') ui.readingOpen = false, renderReading();
  renderMini();
}
function v2OnSelectMode(on){
  document.querySelector('.phone').classList.toggle('selecting', on);
  $('selectFolderBtn').disabled = !selectedBookIds.size;
  renderMini();
}
function v2OnReady(){ setTimeout(autoFillBookInfo, 3000); }

applySettings();
