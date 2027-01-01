/* =========================================================
   v9（2026-12-04）：
   ① 「ページだけ記録」と「記録を直す」を1つの「記録する」に。読んだ時間（分・秒）も入れられる
   ② 読書ノート（2周目以降）：開始ページなしで「メモの時間」を測り、その場で引用。「感想へ」で感想・下の欄へ
   ③ 本の画面（できあがった全体）で、直したいところをタップすると編集画面のその場所が開く
   index.html → v2.js 〜 v8.js の後に読み込む。
========================================================= */

/* ---------- ① 記録する ---------- */
function openRecord(bookId, date, done){
  const picks = currentReading().slice(0, 6);
  const first = bookById(bookId) || bookById(settings.quickBook) || picks[0] || null;
  let picked = date || todayStr();
  const el = openSheet('記録する',
    (picks.length > 1 ? '<div class="v2-chips" style="margin-bottom:8px">' + picks.map(b => pickChip('data-b', b.id, oneLine(b.title), first && b.id === first.id)).join('') + '</div>' : '') +
    '<select class="v2-input" id="qpBook" aria-label="本">' + bookOptions(first ? first.id : '', '本を選ぶ') + '</select>' +
    '<label class="v2-label">読んだ日</label>' + dayPickHTML(picked) +
    '<label class="v2-label">読んだページ数</label><input class="v2-input quote-page" id="qpCount" type="number" inputmode="numeric" min="0" placeholder="例：12">' + pageStepHTML('qpCount') +
    '<div class="two-col"><div><label class="v2-label">どこから</label><input class="v2-input" id="qpStart" type="number" inputmode="numeric" min="0"></div>' +
    '<div><label class="v2-label">どこまで</label><input class="v2-input" id="qpEnd" type="number" inputmode="numeric" min="0"></div></div>' +
    timeFieldsHTML('qpTime', '読んだ時間（分・秒。測っていなければ空のまま）', null) +
    '<button type="button" class="v2-btn fill" id="qpSave" style="width:100%;margin-top:14px;padding:14px">記録する</button>' +
    '<div id="recDay" class="rec-day"></div>');
  const q = sel => el.querySelector(sel);
  const val = id => pageNum(q(id).value);
  const msTyped = () => {
    const n = s => Math.max(0, parseInt(q('#qpTime' + s).value, 10) || 0);
    return (n('Min') * 60 + n('Sec')) * 1000;
  };
  const fromCount = () => { const n = val('#qpCount'); q('#qpEnd').value = n ? (val('#qpStart') || 0) + n : ''; };
  // 下に、選んだ本のその日の記録（押すと直せる）
  const drawDay = () => {
    const b = bookById(q('#qpBook').value);
    const box = q('#recDay');
    if(!b){ box.innerHTML = ''; return; }
    const r = dayRecords(b, picked);
    const back = () => openRecord(b.id, picked, done);
    const cut = s => { const t = oneLine(s); return t.length > 40 ? t.slice(0, 40) + '…' : t; };
    const row = (key, label, sub) => '<button type="button" class="fix-row" data-fix-row="' + esc(key) + '"><span><b>' + label + '</b><small>' + esc(sub) + '</small></span><span class="v25-go" aria-hidden="true">›</span></button>';
    const rows = r.sessions.map(s => {
      const n = sessionPages(s), ms = readMs(s);
      return row('s|' + s.id, '読書', [n ? 'p.' + s.startPage + '→' + s.endPage + '（' + n + 'ページ）' : 'ページ未記録', ms ? durationText(ms) : '時間なし', s.lookupMs ? 'うち調べもの ' + durationText(s.lookupMs) : ''].filter(Boolean).join('・'));
    }).concat(
      r.work.map(w => row('w|' + w.id, (w.kind === 'memo' ? 'メモの時間' : '調べもの') + ' ' + hmOf(w.start), durationText(w.elapsed))),
      r.memos.map(x => row('m|' + x.i, '付箋' + (x.m.page ? ' p.' + x.m.page : ''), cut(x.m.quote || x.m.insight || ''))),
      r.imps.map(x => row('i|' + x.i, '感想', cut(x.m.text || ''))),
      r.notes.map(n => row('n|' + n.id, noteTypeLabel(n.type), cut(n.body || '')))
    );
    const others = books.filter(x => x.id !== b.id).map(x => ({ x, text: daySummary(dayRecords(x, picked)) })).filter(o => o.text);
    box.innerHTML = '<div class="v2-label">' + dayTitle(picked) + ' に記録したもの</div>' +
      (rows.length ? rows.join('') : '<div class="v2-sub">まだありません。上で入れると、この日の1件にまとまります。</div>') +
      ((plusOf(b).sessions || []).length ? '<button type="button" class="v2-btn" id="fixBulk" style="width:100%;margin-top:10px">この本の読書をまとめて直す</button>' : '') +
      (others.length ? '<div class="v2-label">この日のほかの本</div>' + others.map(o => '<button type="button" class="fix-row" data-other="' + esc(o.x.id) + '"><span><b>' + esc(oneLine(o.x.title)) + '</b><small>' + esc(o.text) + '</small></span><span class="v25-go" aria-hidden="true">›</span></button>').join('') : '');
    box.querySelectorAll('[data-fix-row]').forEach(x => x.addEventListener('click', () => {
      const [kind, key] = x.dataset.fixRow.split('|');
      if(kind === 's') openSessionSheet(b.id, key, { done: back });
      else if(kind === 'w') openWorkSheet(b.id, key, null, { done: back });
      else if(kind === 'm') openStickyEdit(b.id, Number(key), back);
      else if(kind === 'i') openImpressionEdit(b.id, Number(key), back);
      else openMemoSheet({ noteId: key });
    }));
    box.querySelectorAll('[data-other]').forEach(x => x.addEventListener('click', () => openRecord(x.dataset.other, picked, done)));
    if(q('#fixBulk')) q('#fixBulk').addEventListener('click', () => openBulkSheet(b.id, back));
  };
  const base = () => {
    const b = bookById(q('#qpBook').value);
    q('#qpStart').value = b ? pageAt(b, timeOnDay(b, picked)) || 0 : '';
    fromCount();
    el.querySelectorAll('[data-b]').forEach(c => c.classList.toggle('on', c.dataset.b === q('#qpBook').value));
    drawDay();
  };
  bindPageStep(el);
  q('#qpCount').addEventListener('input', fromCount);
  q('#qpStart').addEventListener('input', fromCount);
  q('#qpEnd').addEventListener('input', () => { const n = (val('#qpEnd') || 0) - (val('#qpStart') || 0); q('#qpCount').value = n > 0 ? n : ''; });
  q('#qpBook').addEventListener('change', base);
  el.querySelectorAll('[data-b]').forEach(c => c.addEventListener('click', () => { q('#qpBook').value = c.dataset.b; base(); }));
  bindDayPick(el, d => {
    picked = d;
    q('[data-day-input]').value = d;
    el.querySelectorAll('[data-day-pick]').forEach(c => c.classList.toggle('on', c.dataset.dayPick === d));
    base();
  });
  base();
  q('#qpSave').addEventListener('click', () => {
    const b = bookById(q('#qpBook').value);
    if(!b){ showToast('本を選んでください'); return; }
    const startPage = val('#qpStart') || 0, endPage = val('#qpEnd');
    const hasPages = endPage != null && endPage > startPage;
    const ms = msTyped();
    if(!hasPages && !ms){ showToast('ページ数か時間を入れてください'); return; }
    if(endPage != null && endPage < startPage){ showToast('「どこまで」が「どこから」より前になっています'); return; }
    const today = picked === todayStr();
    const at = today ? Math.max(new Date(picked + 'T00:00:00').getTime(), Date.now() - ms) : timeOnDay(b, picked);
    const rec = { id: newId('s'), start: at, end: at + ms, elapsed: ms, paused: 0, startPage: hasPages ? startPage : null, endPage: hasPages ? endPage : null, manual: true };
    if(!ms) rec.quick = true;
    updateBook(b.id, (plus, book) => {
      followPage(plus, null, rec);
      plus.sessions = (plus.sessions || []).concat(rec).sort((a, c) => a.start - c.start);
      if(book.status === 'tsundoku' || book.status === 'stay'){ book.status = 'reading'; if(!book.startDate) book.startDate = picked; }
    });
    settings.quickBook = b.id; saveSettings();
    refreshActive();
    showToast(mdText(picked) + '　' + [hasPages ? (endPage - startPage) + 'ページ' : '', ms ? durationText(ms) : ''].filter(Boolean).join('・') + 'を記録しました');
    if(done){ closeSheet(); done(); }
    else openRecord(b.id, picked);   // 記録した分が下に出る
  });
}
// 前の入口は全部ここへ
openQuickPages = (bookId, date, done) => openRecord(bookId, date, done);
openFix = date => openRecord(null, date);
openFixBook = (bookId, date) => openRecord(bookId, date || (bookById(bookId) ? lastRecordDay(bookById(bookId)) : ''));

/* ---------- ② 読書ノート ---------- */
// 準備の画面で「読書ノート」を押したら、その場でメモの時間を測り始める（開始ページは聞かない）
startMemo = function(bookId){
  const b = bookById(bookId);
  if(!b) return;
  if(activeSession && activeSession.start){ openReading(); return; }
  closeSheet();
  activeSession = { id: newId('w'), kind: 'memo', bookId, start: Date.now(), pausedAt: 0, pausedMs: 0, mascot: pickMascot() };
  writeJSON(SESSION_KEY, activeSession);
  ui.readingOpen = true;
  renderReading(); renderMini();
};
// 感想へ：編集画面の感想の欄を開く（メモの時間は測り続ける）
function goImpression(bookId){
  const b = bookById(bookId);
  if(!b) return;
  ui.readingOpen = false; renderReading(); renderMini();
  openFormEdit(b);
  setTimeout(() => focusFormPart('impression:0'), 120);
}
$('readingOverlay').addEventListener('click', e => {
  const t = e.target.closest('[data-r="impress"]');
  if(t && activeSession) goImpression(activeSession.bookId);
});

/* ---------- ③ 本の画面から、タップでその場所を直す ---------- */
function focusFormPart(key){
  const [kind, n] = String(key).split(':');
  const i = Number(n) || 0;
  const pick = (sel, idx) => { const list = document.querySelectorAll(sel); return list[Math.min(idx, list.length - 1)] || null; };
  let target = null;
  if(kind === 'memo') target = pick('#memoList .memo-card', i);
  else if(kind === 'impression') target = pick('#impressionList > *', i) || $('impressionLabel');
  else if(kind === 'story') target = pick('#storyList > *', i);
  else if(kind === 'character') target = pick('#characterList > *', i);
  else if(kind === 'next') target = $('nextActionInput');
  else if(kind === 'kikkake') target = $('kikkakeInput');
  else if(kind === 'recommend') target = $('recommendInput');
  if(!target) return;
  for(let p = target.parentElement; p; p = p.parentElement) if(p.tagName === 'DETAILS') p.open = true;
  target.scrollIntoView({ block: 'center' });
  target.classList.add('find-focus');
  setTimeout(() => target.classList.remove('find-focus'), 1800);
  const field = target.matches('textarea, input') ? target : target.querySelector('textarea');
  if(field){ try { field.focus({ preventScroll: true }); } catch(_){ field.focus(); } }
}
$('detailBody').addEventListener('click', e => {
  if(e.defaultPrevented) return;
  if(e.target.closest('button, a, input, select, textarea, summary, label, .star, [data-memo], [data-d], [data-edit-session], [data-sibling]')) return;
  if(window.getSelection && String(window.getSelection()).length) return;   // 文字を選んでいるときは開かない
  const part = e.target.closest('[data-find-key]');
  if(!part) return;
  const b = bookById(currentDetailId);
  if(!b) return;
  openFormEdit(b);
  setTimeout(() => focusFormPart(part.dataset.findKey), 120);
});
