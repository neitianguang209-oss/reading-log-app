/* =========================================================
   v6（2026-11-30）：「記録を直す」画面、ページだけの記録、調べもの区間の自動終了、
   本の画面の「読む・メモ・編集」、ホームの部屋の絵。
   index.html → v2.js 〜 v5.js の後に読み込む。

   決まり
   ・読書時間は回の全部。調べもの時間はその内数（lookIn の付いた回）。二重に足さない。
   ・ページだけの記録は elapsed 0 の回（quick）。時間・速さには入らない。
========================================================= */

/* ---------- 調べもの区間は、離れたら自動で終わる ---------- */
const LOOK_OUT_MAX = 10 * 60000;   // Google を見に行っている間は、この長さまで調べものに数える
document.addEventListener('visibilitychange', () => {
  const s = activeSession;
  if(!s || !s.lookingAt) return;
  const now = Date.now();
  if(document.visibilityState === 'hidden'){
    if(now - (ui.lookOut || 0) < 5000){ s.lookOutAt = now; writeJSON(SESSION_KEY, s); }
    else stopLookup(now);
  } else backFromLookOut();
});
/* Google などから戻ったら、調べものを終えて、そのまま読書の画面へ（2026-12-17）。
   iPhone のホーム画面版は戻ったことの知らせが来ないことがあるので、focus・pageshow・最初のタップでも拾う */
function backFromLookOut(wait){
  const s = activeSession;
  if(!s || !s.lookingAt) return;
  const out = s.lookOutAt || ui.lookOut;
  const now = Date.now();
  if(!out || now - out < (wait || 1200)) return;
  delete s.lookOutAt; ui.lookOut = 0;
  if(kindOf(s) === 'lookup'){   // 調べものだけの回は、戻る先の読書が無いのでそのまま
    s.lookSeen = now; writeJSON(SESSION_KEY, s);
    if(now - out > LOOK_OUT_MAX) stopLookup(out + LOOK_OUT_MAX);
    return;
  }
  ui.readingOpen = true;
  stopLookup(Math.min(now, out + LOOK_OUT_MAX));
  showToast('読書の画面に戻りました');
}
window.addEventListener('focus', () => backFromLookOut());
window.addEventListener('pageshow', () => backFromLookOut());
document.addEventListener('pointerdown', () => backFromLookOut(4000), true);
// 画面を見ている印。アプリが閉じられたときは、最後に見ていた時刻で区間を締める
setInterval(() => {
  const s = activeSession;
  if(!s || !s.lookingAt || s.lookOutAt || document.visibilityState === 'hidden') return;
  if(Date.now() - (s.lookSeen || 0) >= 5000){ s.lookSeen = Date.now(); writeJSON(SESSION_KEY, s); }
}, 1000);
(function closeLeftLookup(){
  const s = activeSession;
  if(!s || !s.lookingAt) return;
  if(s.lookOutAt && kindOf(s) !== 'lookup') window.returnedFromGoogle = true;   // 戻る前にアプリが閉じられていた
  // 以前の版は調べている間、読書の時計を止めていた。止めずに数え直す
  if(kindOf(s) === 'read' && s.pausedAt === s.lookingAt) s.pausedAt = 0;
  stopLookup(s.lookOutAt ? s.lookOutAt + LOOK_OUT_MAX : s.lookSeen || s.lookingAt);
})();

/* ---------- 日付を選ぶ（今日・きのう・ほかの日） ---------- */
function dayPickHTML(date){
  const today = todayStr(), yest = addDays(today, -1);
  const chip = (d, label) => '<button type="button" class="v2-chip' + (date === d ? ' on' : '') + '" data-day-pick="' + d + '">' + label + '</button>';
  return '<div class="day-pick">' + chip(today, '今日') + chip(yest, 'きのう') +
    '<input class="v2-input" type="date" data-day-input value="' + date + '" max="' + today + '" aria-label="日付"></div>';
}
function bindDayPick(el, change){
  el.querySelectorAll('[data-day-pick]').forEach(c => c.addEventListener('click', () => change(c.dataset.dayPick)));
  el.querySelector('[data-day-input]').addEventListener('change', e => { const d = e.target.value; if(d && d <= todayStr()) change(d); });
}

/* ---------- ページだけ記録 ---------- */
// その時点で読み終えていたページ。後の回しか無ければ、その回の読み始め
function pageAt(b, ts){
  if(dateOfMs(ts) === todayStr()) return currentPageOf(b) || null;
  const list = (plusOf(b).sessions || []).slice().sort((a, c) => a.start - c.start);
  const before = list.filter(s => s.start <= ts && s.endPage != null).pop();
  if(before) return before.endPage;
  const after = list.find(s => s.start > ts && s.startPage != null);
  return after ? after.startPage : currentPageOf(b) || null;
}
// 過去の日は、昼（その日の記録があればその後ろ）に置く
function timeOnDay(b, date){
  if(date === todayStr()) return Date.now();
  const noon = new Date(date + 'T12:00:00').getTime();
  return Math.max(noon, ...(plusOf(b).sessions || []).filter(s => dateOfMs(s.start) === date).map(s => s.start + 1000));
}
function openQuickPages(bookId, date, done){
  const picks = currentReading().slice(0, 6);
  const first = bookById(bookId) || bookById(settings.quickBook) || picks[0] || null;
  const day = date || todayStr();
  const el = openSheet('ページだけ記録',
    (picks.length > 1 ? '<div class="v2-chips" style="margin-bottom:8px">' + picks.map(b => pickChip('data-b', b.id, oneLine(b.title), first && b.id === first.id)).join('') + '</div>' : '') +
    '<select class="v2-input" id="qpBook" aria-label="本">' + bookOptions(first ? first.id : '', '本を選ぶ') + '</select>' +
    '<label class="v2-label">読んだ日</label>' + dayPickHTML(day) +
    '<label class="v2-label">読んだページ数</label><input class="v2-input quote-page" id="qpCount" type="number" inputmode="numeric" min="0" placeholder="例：12">' + pageStepHTML('qpCount') +
    '<div class="two-col"><div><label class="v2-label">どこから</label><input class="v2-input" id="qpStart" type="number" inputmode="numeric" min="0"></div>' +
    '<div><label class="v2-label">どこまで</label><input class="v2-input" id="qpEnd" type="number" inputmode="numeric" min="0"></div></div>' +
    '<button type="button" class="v2-btn fill" id="qpSave" style="width:100%;margin-top:14px;padding:14px">記録する</button>');
  const q = sel => el.querySelector(sel);
  let picked = day;
  const val = id => pageNum(q(id).value);
  const fromCount = () => { const n = val('#qpCount'); q('#qpEnd').value = n ? (val('#qpStart') || 0) + n : ''; };
  const base = () => {
    const b = bookById(q('#qpBook').value);
    q('#qpStart').value = b ? pageAt(b, timeOnDay(b, picked)) || 0 : '';
    fromCount();
    el.querySelectorAll('[data-b]').forEach(c => c.classList.toggle('on', c.dataset.b === q('#qpBook').value));
  };
  bindPageStep(el);
  q('#qpCount').addEventListener('input', fromCount);
  q('#qpStart').addEventListener('input', fromCount);
  q('#qpEnd').addEventListener('input', () => { const n = (val('#qpEnd') || 0) - (val('#qpStart') || 0); q('#qpCount').value = n > 0 ? n : ''; });
  q('#qpBook').addEventListener('change', base);
  el.querySelectorAll('[data-b]').forEach(c => c.addEventListener('click', () => { q('#qpBook').value = c.dataset.b; base(); }));
  const pickDay = d => {
    picked = d;
    q('[data-day-input]').value = d;
    el.querySelectorAll('[data-day-pick]').forEach(c => c.classList.toggle('on', c.dataset.dayPick === d));
    base();
  };
  bindDayPick(el, pickDay);
  base();
  q('#qpSave').addEventListener('click', () => {
    const b = bookById(q('#qpBook').value);
    if(!b){ showToast('本を選んでください'); return; }
    const startPage = val('#qpStart') || 0, endPage = val('#qpEnd');
    if(endPage == null || endPage <= startPage){ showToast('読んだページ数を入れてください'); return; }
    const at = timeOnDay(b, picked);
    const rec = { id: newId('s'), start: at, end: at, elapsed: 0, paused: 0, startPage, endPage, manual: true, quick: true };
    updateBook(b.id, (plus, book) => {
      followPage(plus, null, rec);
      plus.sessions = (plus.sessions || []).concat(rec).sort((a, c) => a.start - c.start);
      if(book.status === 'tsundoku' || book.status === 'stay'){ book.status = 'reading'; if(!book.startDate) book.startDate = picked; }
    });
    settings.quickBook = b.id; saveSettings();
    closeSheet(); refreshActive();
    showToast(mdText(picked) + '　' + (endPage - startPage) + 'ページを記録しました');
    if(done) done();
  });
}

/* ---------- メモを残す（入口を1つに） ---------- */
function openMemoMenu(bookId){
  const b = bookById(bookId);
  const item = (m, label, sub) => '<button type="button" class="quick-action" data-m="' + m + '"><span>' + label + '<small>' + sub + '</small></span></button>';
  const el = openSheet('メモを残す',
    (b ? '<div class="v2-sub" style="margin-bottom:10px">' + esc(oneLine(b.title)) + '</div>' : '') +
    item('quote', '付箋・引用', 'ページ・セリフ・感じたこと') +
    item('memo', '思いついたこと', '本を決めなくても残せます') +
    (b && b.status === 'done' ? item('impress', '感想と評価', '読み終えた本') : ''));
  el.querySelectorAll('[data-m]').forEach(x => x.addEventListener('click', () => {
    closeSheet();
    if(x.dataset.m === 'quote') openQuoteSheet(bookId);
    else if(x.dataset.m === 'impress') openDoneSheet(bookId);
    else openMemoSheet({ bookId });
  }));
}

/* ---------- 記録を直す：日付 → 本 → その日の記録 ---------- */
function dayRecords(b, date){
  const p = plusOf(b);
  return {
    sessions: (p.sessions || []).filter(s => dateOfMs(s.start) === date),
    work: workOf(b).filter(w => dateOfMs(w.start) === date),
    memos: (b.memos || []).map((m, i) => ({ m, i })).filter(x => x.m.date === date),
    imps: (b.impressions || []).map((m, i) => ({ m, i })).filter(x => x.m && x.m.date === date),
    notes: (p.notes || []).filter(n => n.createdAt && dateOfMs(n.createdAt) === date)
  };
}
function daySummary(r){
  const pages = r.sessions.reduce((n, s) => n + sessionPages(s), 0), ms = r.sessions.reduce((n, s) => n + readMs(s), 0);
  const memos = r.memos.length + r.imps.length + r.notes.length;
  return [pages ? pages + 'ページ' : '', ms ? durationText(ms) : '', r.sessions.length && !pages && !ms ? '読書' : '',
    r.work.length ? '編集・調べもの ' + r.work.length + '件' : '', memos ? 'メモ ' + memos + '件' : ''].filter(Boolean).join('・');
}
const dayTitle = d => mdText(d) + '（' + '日月火水木金土'[new Date(d + 'T12:00:00').getDay()] + '）';
function openFix(date){
  const day = date || todayStr();
  const list = books.map(b => ({ b, text: daySummary(dayRecords(b, day)) })).filter(x => x.text);
  const row = x => '<button type="button" class="quick-action" data-fb="' + esc(x.b.id) + '">' + coverHTML(x.b) + '<span>' + esc(oneLine(x.b.title)) + '<small>' + x.text + '</small></span></button>';
  const el = openSheet('記録を直す',
    dayPickHTML(day) + '<div class="v2-label">' + dayTitle(day) + ' の記録</div>' +
    (list.length ? list.map(row).join('') : '<div class="v2-sub" style="margin-bottom:10px">この日の記録はまだありません。下で本を選ぶと足せます。</div>') +
    '<label class="v2-label">ほかの本に足す</label><select class="v2-input" id="fixOther"><option value="">本を選ぶ</option>' + bookOptions('') + '</select>');
  bindDayPick(el, openFix);
  el.querySelectorAll('[data-fb]').forEach(x => x.addEventListener('click', () => openFixBook(x.dataset.fb, day)));
  el.querySelector('#fixOther').addEventListener('change', e => { if(e.target.value) openFixBook(e.target.value, day); });
}
// 記録のある日のうち、いちばん新しい日
function lastRecordDay(b){
  const p = plusOf(b);
  return (p.sessions || []).concat(workOf(b)).map(s => dateOfMs(s.start))
    .concat((b.memos || []).map(m => m.date), (b.impressions || []).map(m => m && m.date)).filter(Boolean).sort().pop() || todayStr();
}
function openFixBook(bookId, date){
  const b = bookById(bookId);
  if(!b) return;
  const day = date || lastRecordDay(b);
  const r = dayRecords(b, day);
  const row = (key, label, sub) => '<button type="button" class="fix-row" data-fix-row="' + esc(key) + '"><span><b>' + label + '</b><small>' + esc(sub) + '</small></span><span class="v25-go" aria-hidden="true">›</span></button>';
  const cut = s => { const t = oneLine(s); return t.length > 40 ? t.slice(0, 40) + '…' : t; };
  const rows = r.sessions.map(s => {
    const n = sessionPages(s), ms = readMs(s);
    return row('s|' + s.id, '読書 ' + hmOf(s.start), [n ? 'p.' + s.startPage + '→' + s.endPage + '（' + n + 'ページ）' : 'ページ未記録', ms ? durationText(ms) : '時間なし', s.lookupMs ? 'うち調べもの ' + durationText(s.lookupMs) : ''].filter(Boolean).join('・'));
  }).concat(
    r.work.map(w => row('w|' + w.id, (w.kind === 'memo' ? MEMO_TIME : '調べもの') + ' ' + hmOf(w.start), durationText(w.elapsed))),
    r.memos.map(x => row('m|' + x.i, '付箋' + (x.m.page ? ' p.' + x.m.page : ''), cut(x.m.quote || x.m.insight || ''))),
    r.imps.map(x => row('i|' + x.i, '感想', cut(x.m.text || ''))),
    r.notes.map(n => row('n|' + n.id, noteTypeLabel(n.type), cut(n.body || '')))
  );
  const el = openSheet('記録を直す',
    '<div style="font-weight:700;line-height:1.5;margin-bottom:8px">' + esc(oneLine(b.title)) + '</div>' + dayPickHTML(day) +
    '<div class="v2-label">' + dayTitle(day) + ' の記録</div>' +
    (rows.length ? rows.join('') : '<div class="v2-sub">この日の記録はありません。</div>') +
    '<div class="fix-add"><button type="button" class="v2-btn fill" id="fixPages">ページを足す</button><button type="button" class="v2-btn" id="fixTime">時間を足す</button></div>' +
    ((plusOf(b).sessions || []).length ? '<button type="button" class="v2-btn" id="fixBulk" style="width:100%;margin-top:10px">この本の読書をまとめて直す</button>' : '') +
    '<button type="button" class="v2-link" id="fixBack" style="width:100%;margin-top:8px">ほかの本を選ぶ</button>');
  const back = () => openFixBook(bookId, day);
  bindDayPick(el, d => openFixBook(bookId, d));
  el.querySelectorAll('[data-fix-row]').forEach(x => x.addEventListener('click', () => {
    const [kind, key] = x.dataset.fixRow.split('|');
    if(kind === 's') openSessionSheet(bookId, key, { done: back });
    else if(kind === 'w') openWorkSheet(bookId, key, null, { done: back });
    else if(kind === 'm') openStickyEdit(bookId, Number(key), back);
    else if(kind === 'i') openImpressionEdit(bookId, Number(key), back);
    else openMemoSheet({ noteId: key });
  }));
  el.querySelector('#fixPages').addEventListener('click', () => openQuickPages(bookId, day, back));
  el.querySelector('#fixTime').addEventListener('click', () => openSessionSheet(bookId, '', { date: day, done: back }));
  el.querySelector('#fixBack').addEventListener('click', () => openFix(day));
  if(el.querySelector('#fixBulk')) el.querySelector('#fixBulk').addEventListener('click', () => openBulkSheet(bookId, back));
}
// 付箋と感想は、本の記録の中身をその場で直す
function openTextRecord(bookId, listKey, index, title, fields, back){
  const b = bookById(bookId);
  const item = b && (b[listKey] || [])[index];
  if(!item) return;
  const input = f => '<label class="v2-label">' + f[1] + '</label>' + (f[2] === 'textarea'
    ? '<textarea class="v2-input" data-f="' + f[0] + '" rows="4">' + esc(item[f[0]] || '') + '</textarea>'
    : '<input class="v2-input" data-f="' + f[0] + '" type="' + f[2] + '" value="' + esc(item[f[0]] || '') + '"' + (f[2] === 'date' ? ' max="' + todayStr() + '"' : ' inputmode="numeric"') + '>');
  const el = openSheet(title, fields.map(input).join('') +
    '<button type="button" class="v2-btn fill" id="txSave" style="width:100%;margin-top:16px;padding:14px">保存</button>' +
    '<button type="button" class="v2-btn quiet" id="txDelete" style="width:100%;margin-top:10px;color:var(--danger)">この記録を削除する</button>');
  const commit = fn => {
    const now = bookById(bookId);
    if(!now || !(now[listKey] || [])[index]) return;
    const list = now[listKey].slice();
    fn(list);
    now[listKey] = list;
    saveBooks(); cloudSetBook(now);
    closeSheet(); refreshActive(); back();
  };
  el.querySelector('#txSave').addEventListener('click', () => commit(list => {
    const next = Object.assign({}, list[index]);
    el.querySelectorAll('[data-f]').forEach(i => { next[i.dataset.f] = i.value.trim(); });
    list[index] = next;
    showToast('保存しました');
  }));
  el.querySelector('#txDelete').addEventListener('click', () => {
    const text = oneLine(el.querySelector('textarea') ? el.querySelector('textarea').defaultValue : '').slice(0, 30);
    if(confirm(text ? '「' + text + '」を削除しますか？' : 'この記録を削除しますか？')) commit(list => list.splice(index, 1));
  });
}
const openStickyEdit = (bookId, i, back) => openTextRecord(bookId, 'memos', i, '付箋を直す', [['date', '日付', 'date'], ['page', 'ページ', 'number'], ['quote', '引用', 'textarea'], ['insight', 'ひとことメモ', 'textarea']], back);
const openImpressionEdit = (bookId, i, back) => openTextRecord(bookId, 'impressions', i, '感想を直す', [['date', '日付', 'date'], ['text', '感想', 'textarea']], back);

// まとめて直す：読書の回を一覧にして、日付・ページ・分をそのまま書き換える
function openBulkSheet(bookId, back){
  const b = bookById(bookId);
  if(!b) return;
  const list = (plusOf(b).sessions || []).slice().sort((a, c) => c.start - a.start);
  const num_ = (f, v, label) => '<label><span>' + label + '</span><input class="v2-input" type="number" inputmode="numeric" min="0" data-f="' + f + '" value="' + (v == null ? '' : v) + '"></label>';
  const mins = s => readMs(s) ? Math.round(readMs(s) / 60000) : '';
  const el = openSheet('まとめて直す',
    '<div class="v2-sub" style="margin-bottom:8px">直したい所だけ書き換えて、下の「保存」を押してください。</div>' +
    list.map(s => '<div class="bulk-row" data-id="' + esc(s.id) + '"><div class="bulk-top"><input class="v2-input" type="date" data-f="date" value="' + dateOfMs(s.start) + '" max="' + todayStr() + '" aria-label="日付"><button type="button" class="v2-link" data-bulk-del>消す</button></div>' +
      '<div class="bulk-nums">' + num_('startPage', s.startPage, 'から') + num_('endPage', s.endPage, 'まで') + num_('min', mins(s), '分') + '</div></div>').join('') +
    '<div class="bulk-save"><button type="button" class="v2-btn fill" id="bulkSave">保存</button></div>');
  el.querySelectorAll('[data-bulk-del]').forEach(x => x.addEventListener('click', () => {
    const off = x.closest('.bulk-row').classList.toggle('off');
    x.textContent = off ? '消すのをやめる' : '消す';
  }));
  el.querySelector('#bulkSave').addEventListener('click', () => {
    const edits = [];
    for(const row of el.querySelectorAll('.bulk-row')){
      const old = list.find(s => s.id === row.dataset.id);
      if(row.classList.contains('off')){ edits.push({ old, rec: null }); continue; }
      const v = f => row.querySelector('[data-f="' + f + '"]').value;
      const startPage = pageNum(v('startPage')), endPage = pageNum(v('endPage'));
      if(startPage != null && endPage != null && endPage < startPage){ showToast(mdText(dateOfMs(old.start)) + ' のページを確かめてください'); row.scrollIntoView({ block: 'center' }); return; }
      const rec = Object.assign({}, old, { startPage, endPage });
      const day = v('date');
      if(day && day !== dateOfMs(old.start)){
        if(day > todayStr()){ showToast('先の日付は選べません'); return; }
        rec.start = new Date(day + 'T' + new Date(old.start).toTimeString().slice(0, 8)).getTime();
      }
      // 分の欄を触っていなければ、測ったままの細かい時間を残す
      if(v('min') !== String(mins(old))){
        rec.elapsed = (parseInt(v('min'), 10) || 0) * 60000;
        if(old.lookupMs){ rec.lookupMs = Math.min(old.lookupMs, rec.elapsed); rec.lookIn = true; }
        if(rec.elapsed) delete rec.quick;
      }
      rec.end = rec.start + (old.end - old.start) + (rec.elapsed - old.elapsed);
      if(JSON.stringify(rec) !== JSON.stringify(old)) edits.push({ old, rec });
    }
    const removed = edits.filter(e => !e.rec).length;
    if(removed && !confirm(removed + '件の読書の記録を削除します。よいですか？')) return;
    if(edits.length) updateBook(bookId, plus => edits.slice().reverse().forEach(e => {
      followPage(plus, e.old, e.rec);
      plus.sessions = plus.sessions.filter(s => s.id !== e.old.id).concat(e.rec || []).sort((a, c) => a.start - c.start);
    }));
    closeSheet(); refreshActive();
    showToast(edits.length ? edits.length + '件を直しました' : '変更はありません');
    back();
  });
}

/* ---------- 本の画面：読む・メモ・編集 ---------- */
$('detailReadBtn').addEventListener('click', () => { if(activeSession) openReading(); else startSession(currentDetailId); });
$('detailMemoBtn').addEventListener('click', () => openMemoMenu(currentDetailId));
// 開いた折りたたみは、描き直しても開いたままにする
$('detailBody').addEventListener('toggle', e => {
  const key = e.target.dataset && e.target.dataset.fold;
  if(key){ ui.folds = ui.folds || {}; ui.folds[key] = e.target.open; }
}, true);

/* ---------- ホーム：部屋の絵（窓・本棚・コーヒー・レコード） ---------- */
function roomSVG(){
  const h = new Date().getHours();
  const sky = h >= 5 && h < 10 ? ['#BFE0EA', '#FBE3C4', 'morning'] : h >= 10 && h < 16 ? ['#A9D5EC', '#E4F2F6', 'day'] : h >= 16 && h < 19 ? ['#E9A58E', '#F6D29B', 'evening'] : ['#2C3A5C', '#56648A', 'night'];
  const night = sky[2] === 'night';
  const light = night ? '<circle cx="76" cy="24" r="7" fill="#F4E7B6"/><circle cx="80" cy="21" r="6" fill="' + sky[0] + '"/><g fill="#F4E7B6"><circle cx="30" cy="22" r="1"/><circle cx="48" cy="36" r="1.2"/><circle cx="62" cy="17" r=".9"/></g>'
    : '<circle cx="' + (sky[2] === 'morning' ? 32 : sky[2] === 'day' ? 74 : 68) + '" cy="' + (sky[2] === 'day' ? 24 : 42) + '" r="8" fill="#F7CF6B"/>';
  // 本棚の背表紙は、最近読んだ本のジャンルの色
  const colors = doneList().sort((a, b) => sortTimeOf(b) - sortTimeOf(a)).slice(0, 14).map(b => genreColor(b.majorCategory));
  const fallback = ['#66BA84', '#DB6A91', '#6296BF', '#E5A052', '#AC8BCF', '#5FB0AA', '#B99272'];
  let books_ = '';
  [[132, 45], [132, 83]].forEach(([x0, floor], row) => {
    let x = x0;
    for(let i = 0; i < 7; i++){
      const k = row * 7 + i, w = 6 + (k * 5) % 4, hh = 22 + (k * 7) % 9, c = colors[k] || fallback[k % fallback.length];
      books_ += '<rect x="' + x + '" y="' + (floor - hh) + '" width="' + w + '" height="' + hh + '" rx="1.2" fill="' + c + '"/><rect x="' + x + '" y="' + (floor - hh + 5) + '" width="' + w + '" height="1.6" fill="#FFF" opacity=".55"/>';
      x += w + 1;
    }
  });
  return '<svg class="room" viewBox="0 0 340 100" aria-hidden="true">' +
    // 窓
    '<rect x="14" y="6" width="84" height="76" rx="4" fill="#B99272"/><linearGradient id="roomSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + sky[0] + '"/><stop offset="1" stop-color="' + sky[1] + '"/></linearGradient>' +
    '<rect x="19" y="11" width="74" height="66" fill="url(#roomSky)"/>' + light +
    '<path d="M19 66q18-16 36-5t38-9v25H19z" fill="' + (night ? '#2F4A45' : '#8CC48A') + '"/>' +
    '<path d="M56 11v66M19 44h74" stroke="#B99272" stroke-width="3"/><rect x="10" y="82" width="92" height="5" rx="2" fill="#A37D5C"/>' +
    // 本棚
    books_ + '<path d="M126 45h72M126 83h72" stroke="#A37D5C" stroke-width="4" stroke-linecap="round"/>' +
    // コーヒー
    '<path class="steam s1" d="M222 56q-6-7 0-13t0-12" /><path class="steam s2" d="M232 57q6-7 0-13t0-12"/>' +
    '<path d="M214 62h26v12a9 9 0 0 1-9 9h-8a9 9 0 0 1-9-9z" fill="#DF7B73"/><path d="M240 65h3a6 6 0 0 1 0 12h-4" fill="none" stroke="#DF7B73" stroke-width="3"/><ellipse cx="227" cy="62" rx="13" ry="3" fill="#6B4A36"/>' +
    '<path d="M208 85h40" stroke="#A37D5C" stroke-width="3" stroke-linecap="round"/>' +
    // レコード
    '<rect x="258" y="42" width="70" height="43" rx="5" fill="#B99272"/>' +
    '<g transform="translate(287 63) scale(1 .98)"><circle r="19" fill="#2B2B28"/><circle r="14" fill="none" stroke="#55534F" stroke-width=".8"/><circle r="10" fill="none" stroke="#55534F" stroke-width=".8"/><g class="spin"><circle r="6.5" fill="#E5A052"/><path d="M0 -6.5v4" stroke="#FFF" stroke-width="1.4"/></g><circle r="1.2" fill="#FFF"/></g>' +
    '<circle cx="318" cy="50" r="3.5" fill="#77726C"/><path d="M318 50q2 15-14 21" fill="none" stroke="#E9E7E0" stroke-width="2.4" stroke-linecap="round"/>' +
    '<path d="M4 90h332" stroke="currentColor" stroke-width="1" opacity=".14"/></svg>';
}
const homeWithoutRoom = renderHome;
renderHome = function(){
  homeWithoutRoom();
  if(settings.room) $('homeBody').insertAdjacentHTML('afterbegin', roomSVG());
};
// 起動のときにホームが先に描かれていたら、描き直して絵を出す
if($('screenHome').classList.contains('active')) renderHome();
