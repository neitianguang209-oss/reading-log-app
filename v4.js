/* =========================================================
   v4（2026-11-28）：時間の種類（読書・メモ・調べもの）、読了後の段階
   （メモ待ち→選別中→記録中→完了）、時間の内訳、読書中の暗い画面、
   本を読むなかま。index.html → v2.js → v3.js の後に読み込む。

   データの決まり（足すのは book.plus の中だけ）
   ・plus.sessions … これまで通り「本を読んでいた回」(1周目)だけを入れる。
   ・plus.work    … メモと、単独の調べものの回。
       { id, kind:'memo'|'lookup', pass:2|3, start, end, elapsed, lookupMs, words, manual }
   ・plus.phase   … 'wait'|'pick'|'write'|'complete'|'none'(対象外)。phaseAt は変えた時刻。
   ・plus.nudgeAfter … 「あとで」を押したとき、次に声をかける日。
========================================================= */
const PHASE_FROM = '2026-11-28';   // この日以降に読み終えた本は、自動で「メモ待ち」
const NUDGE_DAYS = 3;
const PHASES = [['wait', 'メモ待ち'], ['pick', '選別中'], ['write', '記録中'], ['complete', '完了']];
const PASS_LABEL = { 2: '選別（2周目）', 3: '記録（3周目）' };
const kindOf = s => (s && s.kind) || 'read';

/* ---------- 段階 ---------- */
function phaseOf(b){
  if(!b || b.status !== 'done') return '';
  const p = plusOf(b).phase;
  if(p) return p === 'none' ? '' : p;
  return (b.endDate || '') >= PHASE_FROM ? 'wait' : '';
}
const phaseLabel = p => labelIn(PHASES, p);
function setPhase(bookId, phase){
  updateBook(bookId, plus => { plus.phase = phase; plus.phaseAt = Date.now(); delete plus.nudgeAfter; });
}
// メモを始めるときの周回。記録中の本は3周目から
const passFor = b => phaseOf(b) === 'write' ? 3 : 2;
// 周回に合わせて段階を進める（完了した本は、見直しても完了のまま）
function advancePhase(bookId, pass){
  const b = bookById(bookId);
  if(!b || b.status !== 'done' || plusOf(b).phase === 'complete') return;
  // 記録中の本に、2周目の時間をあとから足しても、段階は戻さない
  const next = pass === 3 || phaseOf(b) === 'write' ? 'write' : 'pick';
  if(plusOf(b).phase !== next) setPhase(bookId, next);
}

/* ---------- 時間の集計 ---------- */
const workOf = b => plusOf(b).work || [];
const allWork = () => books.reduce((out, b) => out.concat(workOf(b).map(w => Object.assign({ book: b, date: dateOfMs(w.start) }, w))), []);
// 調べものの時間と言葉（読書中・メモ中に調べた分と、単独の分をそろえる）
const asLook = w => Object.assign({}, w, { lookupMs: (w.lookupMs || 0) + (w.kind === 'lookup' ? w.elapsed : 0) });
const lookLogs = (sessions, work) => sessions.concat(work.map(asLook)).filter(s => s.lookupMs || (s.words || []).length);
const TIME_KINDS = [['read', '読書（1周目）', '#00A046'], ['look', '調べもの', '#1586CC'], ['pick', 'メモ・選別（2周目）', '#F07F00'], ['write', 'メモ・記録（3周目）', '#6C55E0']];
function timeParts(sessions, work){
  const sum = (list, f) => list.reduce((n, x) => n + (f(x) || 0), 0);
  const memo = pass => sum(work.filter(w => w.kind === 'memo' && w.pass === pass), w => w.elapsed);
  return { read: sum(sessions, s => s.elapsed), look: sum(lookLogs(sessions, work), s => s.lookupMs), pick: memo(2), write: memo(3) };
}
const partsTotal = t => TIME_KINDS.reduce((n, k) => n + t[k[0]], 0);
const partsBar = t => '<span class="time-bar">' + TIME_KINDS.map(k => t[k[0]] ? '<i style="width:' + (t[k[0]] / partsTotal(t) * 100) + '%;background:' + k[2] + '"></i>' : '').join('') + '</span>';
const partsRows = t => TIME_KINDS.map(k => '<div class="time-line"><i style="background:' + k[2] + '"></i><span>' + k[1] + '</span><b class="num">' + (t[k[0]] ? durationText(t[k[0]]) : '—') + '</b><small class="num">' + (t[k[0]] ? Math.round(t[k[0]] / partsTotal(t) * 100) + '%' : '') + '</small></div>').join('');
// まとめ：時間の内訳
function breakdownHTML(range){
  if(!settings.showTime) return '';
  const inRange = x => range.from === '' || (x.date >= range.from && x.date <= range.to);
  const sessions = allSessions().filter(inRange), work = allWork().filter(inRange);
  const t = timeParts(sessions, work), total = partsTotal(t);
  const head = '<div class="v2-sec"><h2>時間の内訳</h2>' + (total ? '<span class="v2-sub">合わせて ' + durationText(total) + '</span>' : '') + '</div>';
  if(!total) return head + '<div class="v2-card v2-empty">タイマーで測ると、読書・調べもの・メモの時間がここに分かれて出ます。</div>';
  const ids = Array.from(new Set(sessions.concat(work).map(x => x.book.id)));
  const rows = ids.map(id => ({ b: bookById(id), t: timeParts(sessions.filter(x => x.book.id === id), work.filter(x => x.book.id === id)) }))
    .filter(r => partsTotal(r.t)).sort((a, c) => partsTotal(c.t) - partsTotal(a.t));
  const row = r => '<button type="button" class="time-book" data-open="' + esc(r.b.id) + '"><b>' + esc(oneLine(r.b.title)) + '</b><span class="num">' + durationText(partsTotal(r.t)) + '</span>' + partsBar(r.t) + '</button>';
  return head + '<div class="v2-card">' + partsBar(t) + partsRows(t) +
    (t.pick + t.write ? '<div class="time-line total"><i></i><span>読書メモ（2・3周目）</span><b class="num">' + durationText(t.pick + t.write) + '</b><small></small></div>' : '') +
    '<div class="v2-sub" style="margin:8px 0 2px">※タイマーで測った分と、手で足した分の数字です。</div>' +
    '<div class="v2-label">本ごと</div>' + rows.slice(0, 5).map(row).join('') +
    (rows.length > 5 ? '<details><summary class="v2-link">ほかの本（' + (rows.length - 5) + '冊）</summary>' + rows.slice(5).map(row).join('') + '</details>' : '') + '</div>';
}

/* ---------- ホーム：そろそろ2周目やる？ ---------- */
const daysSince = date => Math.floor((dateToTime(todayStr()) - dateToTime(date)) / 86400000);
// 最後に動きがあった日（読了日・段階を変えた日・メモを測った日の新しいもの）
function phaseTouched(b){
  const p = plusOf(b);
  const dates = [b.endDate || '', p.phaseAt ? dateOfMs(p.phaseAt) : ''].concat(workOf(b).filter(w => w.kind === 'memo').map(w => dateOfMs(w.end)));
  return dates.sort().pop() || todayStr();
}
function nudgeDue(b){
  const p = phaseOf(b), after = plusOf(b).nudgeAfter;
  if(!p || p === 'complete') return false;
  if(activeSession && activeSession.bookId === b.id) return false;
  return after ? todayStr() >= after : daysSince(phaseTouched(b)) >= NUDGE_DAYS;
}
const NUDGE_TEXT = { wait: 'そろそろ2周目やる？', pick: '選別の続き、やる？', write: '記録の続き、やる？' };
const phaseQueue = () => books.filter(b => { const p = phaseOf(b); return p && p !== 'complete'; }).sort((a, b) => phaseTouched(a).localeCompare(phaseTouched(b)));
function nudgeHTML(){
  const b = phaseQueue().find(nudgeDue);
  if(!b) return '';
  const days = daysSince(phaseTouched(b));
  return '<div class="v2-card nudge">' + mascotSVG('frog') + '<div class="nudge-body"><b>' + NUDGE_TEXT[phaseOf(b)] + '</b><span data-open="' + esc(b.id) + '">『' + esc(oneLine(b.title)) + '』' + (days > 0 ? '・' + days + '日たちました' : '') + '</span>' +
    '<div><button type="button" class="v2-btn small fill" data-memostart="' + esc(b.id) + '">今からメモを書く</button><button type="button" class="v2-btn small quiet" data-later="' + esc(b.id) + '">あとで</button></div></div></div>';
}
function phaseListHTML(){
  const list = phaseQueue();
  if(!list.length) return '';
  const row = b => '<div class="also-row">' + coverHTML(b, 'data-open="' + esc(b.id) + '"') + '<div class="t" data-open="' + esc(b.id) + '"><b>' + esc(oneLine(b.title)) + '</b><div class="v2-sub"><span class="phase-tag ' + phaseOf(b) + '">' + phaseLabel(phaseOf(b)) + '</span> ' + mdText(b.endDate) + ' 読了</div></div>' +
    '<button type="button" class="v2-btn small fill" data-memostart="' + esc(b.id) + '">' + (phaseOf(b) === 'wait' ? '2周目へ' : '続き') + '</button></div>';
  return '<div class="v2-sec"><h2>読書メモ待ち</h2><span class="v2-sub">' + list.length + '冊</span></div><div class="v2-card">' + list.slice(0, 6).map(row).join('') +
    (list.length > 6 ? '<details><summary class="v2-link">ほかの本（' + (list.length - 6) + '冊）</summary>' + list.slice(6).map(row).join('') + '</details>' : '') + '</div>';
}

/* ---------- メモ・調べもののタイマー ---------- */
function timerBusy(){
  if(!activeSession || !activeSession.start) return false;
  showToast('先に、いま測っている分を終えてください');
  openReading();
  return true;
}
function startMemo(bookId, pass){
  if(timerBusy()) return;
  const b = bookById(bookId);
  if(!b) return;
  const n = pass || passFor(b);
  activeSession = { id: newId('w'), kind: 'memo', pass: n, bookId, start: Date.now(), pausedAt: 0, pausedMs: 0, mascot: pickMascot() };
  writeJSON(SESSION_KEY, activeSession);
  advancePhase(bookId, n);
  openReading(); refreshActive();
}
function startLookOnly(bookId){
  if(timerBusy() || !bookById(bookId)) return;
  activeSession = { id: newId('w'), kind: 'lookup', bookId, start: Date.now(), pausedAt: 0, pausedMs: 0 };
  writeJSON(SESSION_KEY, activeSession);
  ui.readingOpen = true;
  startLookup();
}
// 準備の画面で種類を押した瞬間に、その種類で測り始める
function startKind(kind){
  const s = activeSession;
  if(!s || s.start) return;
  if(kind === 'read') beginTimer();
  else { const id = s.bookId; activeSession = null; kind === 'memo' ? startMemo(id) : startLookOnly(id); }
}
function recordWork(bookId, rec){
  updateBook(bookId, plus => { plus.work = (plus.work || []).filter(w => w.id !== rec.id).concat(rec).sort((a, c) => a.start - c.start); });
}
function workRecord(s, ms){
  const rec = { id: s.id, kind: s.kind, start: s.start, end: Date.now(), elapsed: ms };
  if(s.kind === 'memo'){ rec.pass = s.pass; if(s.lookupMs) rec.lookupMs = s.lookupMs; }
  if((s.words || []).length) rec.words = s.words;
  return rec;
}
// 2周目の時間をいったん記録して、そのまま3周目を測り始める
function nextPass(){
  const s = activeSession;
  if(!s || kindOf(s) !== 'memo' || s.pass !== 2 || !bookById(s.bookId)) return;
  const ms = elapsedOf(s);
  recordWork(s.bookId, workRecord(s, Math.max(1000, ms)));
  activeSession = null;
  startMemo(s.bookId, 3);
  showToast('選別 ' + durationText(ms) + ' を記録。ここから記録（3周目）です');
}
// メモ・調べものの回を終える／手で足す／あとから直す
function openWorkSheet(bookId, workId, live){
  const b = bookById(bookId);
  if(!b) return;
  const old = live ? null : workOf(b).find(w => w.id === workId) || null;
  const src = live || old;
  let kind = src ? src.kind : 'memo', pass = (src && src.pass) || passFor(b), complete = false;
  const ms = live ? (live.kind === 'lookup' ? live.lookupMs || 0 : elapsedOf(live)) : old ? old.elapsed : null;
  const date = src ? dateOfMs(src.start) : todayStr();
  const chip = (attr, v, label, on) => '<button type="button" class="v2-chip' + (on ? ' on' : '') + '" ' + attr + '="' + v + '">' + label + '</button>';
  const el = openSheet(live ? (kind === 'memo' ? 'メモの時間を記録' : '調べもの時間を記録') : old ? '記録を直す' : 'メモ・調べものの時間を足す',
    '<div style="font-weight:700;line-height:1.5">' + esc(oneLine(b.title)) + '</div>' +
    (live ? '' : '<label class="v2-label">種類</label><div class="v2-chips">' + chip('data-k', 'memo', 'メモ', kind === 'memo') + chip('data-k', 'lookup', '調べもの', kind === 'lookup') + '</div>') +
    '<div id="workPass"><label class="v2-label">どの周回</label><div class="v2-chips">' + [2, 3].map(n => chip('data-p', n, PASS_LABEL[n], n === pass)).join('') + '</div></div>' +
    timeFieldsHTML('end', 'かかった時間', ms) +
    (live && live.kind === 'memo' && live.lookupMs ? timeFieldsHTML('look', '調べもの時間（メモとは別）', live.lookupMs) : '') +
    (kind === 'lookup' || (src && (src.words || []).length) || !live ? '<label class="v2-label">調べた言葉（任意・「、」で区切る）</label><input class="v2-input" type="text" id="endWords" value="' + esc(wordsText(src && src.words)) + '">' : '') +
    (live ? '' : '<label class="v2-label">日付</label><input class="v2-input" id="workDate" type="date" value="' + date + '" max="' + todayStr() + '">') +
    (b.status === 'done' && phaseOf(b) !== 'complete' ? '<div class="set-line" id="workDoneLine" style="margin-top:12px"><span>この本の読書メモは終わり</span><button type="button" class="v2-chip" id="workDone">完了にする</button></div>' : '') +
    '<button type="button" class="v2-btn fill" id="workSave" style="width:100%;margin-top:16px;padding:14px">' + (old ? '保存' : '記録する') + '</button>' +
    (live ? '<button type="button" class="v2-btn quiet" id="workDiscard" style="width:100%;margin-top:10px">記録せずにやめる</button>' : '') +
    (old ? '<button type="button" class="v2-btn quiet" id="workDelete" style="width:100%;margin-top:10px;color:var(--danger)">この記録を削除する</button>' : ''));
  const q = sel => el.querySelector(sel);
  const draw = () => {
    q('#workPass').hidden = kind !== 'memo';
    if(q('#workDoneLine')) q('#workDoneLine').hidden = kind !== 'memo';
    el.querySelectorAll('[data-k]').forEach(c => c.classList.toggle('on', c.dataset.k === kind));
    el.querySelectorAll('[data-p]').forEach(c => c.classList.toggle('on', Number(c.dataset.p) === pass));
  };
  draw();
  el.querySelectorAll('[data-k]').forEach(c => c.addEventListener('click', () => { kind = c.dataset.k; draw(); }));
  el.querySelectorAll('[data-p]').forEach(c => c.addEventListener('click', () => { pass = Number(c.dataset.p); draw(); }));
  if(q('#workDone')) q('#workDone').addEventListener('click', () => { complete = !complete; q('#workDone').classList.toggle('on', complete); });
  q('#workSave').addEventListener('click', () => {
    const time = timeValue(el, 'end', ms) || (live ? 1000 : 0);
    if(!time){ showToast('かかった時間を入れてください'); return; }
    const day = q('#workDate') ? q('#workDate').value || date : date;
    let rec;
    if(live) rec = workRecord(Object.assign({}, live, { pass }), Math.max(1000, time));
    else {
      const start = old && day === date ? old.start : new Date(day + 'T' + (old ? new Date(old.start).toTimeString().slice(0, 8) : '12:00:00')).getTime();
      rec = Object.assign({ id: newId('w'), manual: true }, old, { kind, start, end: start + time, elapsed: time });
      if(kind === 'memo') rec.pass = pass; else { delete rec.pass; delete rec.lookupMs; }
    }
    if(q('#lookMin')) rec.lookupMs = timeValue(el, 'look', live.lookupMs);
    if(q('#endWords')) rec.words = wordsFrom(q('#endWords').value, src && src.words, rec.start);
    if(!rec.lookupMs) delete rec.lookupMs;
    if(rec.words && !rec.words.length) delete rec.words;
    recordWork(bookId, rec);
    if(live) endSession(); else closeSheet();
    if(rec.kind === 'memo'){
      if(complete){ setPhase(bookId, 'complete'); showToast('読書メモ、完了です'); }
      else { advancePhase(bookId, rec.pass); if(live) showToast(PASS_LABEL[rec.pass] + ' ' + durationText(rec.elapsed) + ' を記録しました'); }
    } else if(live) showToast('調べもの ' + durationText(rec.elapsed) + ' を記録しました');
    refreshActive();
  });
  if(q('#workDiscard')) q('#workDiscard').addEventListener('click', () => {
    if(!confirm('今回の時間は残りません。よいですか？')) return;
    endSession(); refreshActive();
  });
  if(q('#workDelete')) q('#workDelete').addEventListener('click', () => {
    if(!confirm('この記録を削除しますか？')) return;
    updateBook(bookId, plus => { plus.work = (plus.work || []).filter(w => w.id !== old.id); });
    closeSheet(); refreshActive();
  });
}

/* ---------- 本の詳細 ---------- */
// 読了した本の段階（押すと手で変えられる）
function phaseDetailHTML(b){
  if(b.status !== 'done') return '';
  const now = phaseOf(b);
  if(!now) return '<button type="button" class="v2-link" data-phase="wait" style="margin-bottom:10px">＋ この本を「メモ待ち」に入れる（2・3周目をやる）</button>';
  const at = PHASES.findIndex(p => p[0] === now);
  return '<div class="phase-box"><div class="phase-steps">' + PHASES.map((p, i) => '<button type="button" data-phase="' + p[0] + '" class="' + (i === at ? 'on' : i < at ? 'past' : '') + '"' + (i === at ? ' aria-current="step"' : '') + '>' + p[1] + '</button>').join('') + '</div>' +
    '<button type="button" class="v2-link" data-phase="none">読書メモの対象から外す</button></div>';
}
function workDetailHTML(b){
  const work = workOf(b).slice().reverse();
  const t = timeParts(plusOf(b).sessions || [], work);
  let html = '';
  if(settings.showTime && (t.look + t.pick + t.write)) html += '<div class="v2-label">時間の内訳</div>' + partsBar(t) + partsRows(t);
  const memos = work.filter(w => w.kind === 'memo');
  if(memos.length){
    const first = new Date(Math.min(...memos.map(w => w.start)));
    html += '<div class="d-line"><span>メモの書き始め</span><b class="num">' + whenText(first.getTime()) + '</b></div>';
  }
  if(work.length) html += '<details class="sessions"><summary>メモ・調べものの履歴（' + work.length + '回）</summary>' + work.map(w =>
    '<div><span>' + whenText(w.start) + (settings.showTime ? '・' + durationText(w.elapsed) : '') + '<small>' + (w.kind === 'memo' ? PASS_LABEL[w.pass] : '調べもの') + (lookupSummary([w.kind === 'memo' ? w : { words: w.words }]) ? '・調べもの ' + lookupSummary([w.kind === 'memo' ? w : { words: w.words }]) : '') + '</small></span><button type="button" class="v2-link" data-edit-work="' + esc(w.id) + '">直す</button></div>').join('') + '</details>';
  return html + '<button type="button" class="v2-link" data-addwork>＋ メモ・調べものの時間を手で足す</button>';
}
function whenText(ms){
  const d = new Date(ms);
  return dateOfMs(ms).replace(/-/g, '.') + ' ' + d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0');
}
$('detailBody').addEventListener('click', e => {
  const b = bookById(currentDetailId);
  const t = b && e.target.closest('[data-phase],[data-edit-work],[data-addwork],[data-memostart]');
  if(!t) return;
  if(t.dataset.phase){ setPhase(b.id, t.dataset.phase); refreshActive(); }
  else if(t.dataset.editWork) openWorkSheet(b.id, t.dataset.editWork);
  else if(t.hasAttribute('data-addwork')) openWorkSheet(b.id);
  else activeSession && activeSession.bookId === b.id && activeSession.start ? openReading() : startMemo(b.id);
});
$('homeBody').addEventListener('click', e => {
  const t = e.target.closest('[data-memostart],[data-later]');
  if(!t) return;
  e.stopImmediatePropagation();
  if(t.dataset.memostart) startMemo(t.dataset.memostart);
  else {
    updateBook(t.dataset.later, plus => { plus.nudgeAfter = addDays(todayStr(), NUDGE_DAYS); });
    renderHome();
    showToast(NUDGE_DAYS + '日後にまた声をかけます');
  }
}, true);

/* ---------- 読んだページ数を打つと、今のページに足される ---------- */
// startId の欄（または base()）に、打った数を足して endId の欄へ入れる
function bindReadCount(root, countId, endId, base){
  const count = root.querySelector('#' + countId), end = root.querySelector('#' + endId);
  if(!count || !end) return;
  const show = () => {
    const e = pageNum(end.value);
    count.value = e != null && e > base() ? e - base() : '';
  };
  count.addEventListener('input', () => {
    const n = pageNum(count.value);
    end.value = n ? base() + n : '';
    end.dispatchEvent(new Event('input', { bubbles: true }));
  });
  root.querySelectorAll('input').forEach(i => { if(i !== count) i.addEventListener('input', show); });
  show();
}
const readCountHTML = id => '<label class="v2-label">読んだページ数（打つと今のページに足されます）</label><input class="v2-input read-count" id="' + id + '" type="number" inputmode="numeric" min="0" placeholder="例：12">';
function openPagesSheet(bookId){
  const b = bookById(bookId);
  if(!b) return;
  const p = plusOf(b), now = currentPageOf(b);
  const field = (id, label, v) => '<label class="v2-label">' + label + '</label><input class="v2-input" id="' + id + '" type="number" inputmode="numeric" min="0" value="' + (v || '') + '">';
  const el = openSheet('ページ',
    '<label class="v2-label">読んだページ数（今の ' + now + 'ページに足します）</label><input class="v2-input read-count" id="pgCount" type="number" inputmode="numeric" min="0" placeholder="例：12">' +
    '<div class="v2-sub speed-preview" id="pgPreview"></div>' +
    field('pgNow', '今のページ', p.currentPage || now) + field('pgTotal', '全部で何ページ', p.totalPages) +
    '<button type="button" class="v2-btn fill" id="pgSave" style="width:100%;margin-top:14px;padding:13px">保存</button>');
  const q = sel => el.querySelector(sel);
  q('#pgCount').addEventListener('input', () => {
    const n = pageNum(q('#pgCount').value);
    q('#pgNow').value = n ? now + n : (p.currentPage || now || '');
    q('#pgPreview').textContent = n ? 'p.' + now + ' → p.' + (now + n) : '';
  });
  q('#pgSave').addEventListener('click', () => {
    updateBook(bookId, plus => {
      plus.currentPage = pageNum(q('#pgNow').value) || null;
      plus.totalPages = pageNum(q('#pgTotal').value) || null;
    });
    closeSheet(); refreshActive();
  });
  q('#pgCount').focus();
}

/* ---------- 本を読むなかま ----------
   足すときは MASCOTS に1行足すだけ（色と、頭の形） */
const eye = (x, y) => '<g class="m-eye"><circle cx="' + x + '" cy="' + y + '" r="5" fill="#2B2B28"/><circle cx="' + (x + 1.6) + '" cy="' + (y - 1.8) + '" r="1.5" fill="#fff"/></g>';
const cheeks = (y, dx) => '<circle cx="' + (100 - dx) + '" cy="' + y + '" r="6" fill="#E8A08C" opacity=".75"/><circle cx="' + (100 + dx) + '" cy="' + y + '" r="6" fill="#E8A08C" opacity=".75"/>';
const smile = y => '<path d="M92 ' + y + 'q8 7 16 0" fill="none" stroke="#2B2B28" stroke-width="2.6" stroke-linecap="round"/>';
const MASCOTS = {
  frog: { name: 'かえる', hand: '#8CC48A', body: '#D2944A', head:
    '<circle cx="74" cy="36" r="16" fill="#8CC48A"/><circle cx="126" cy="36" r="16" fill="#8CC48A"/><ellipse cx="100" cy="62" rx="48" ry="34" fill="#8CC48A"/><circle cx="74" cy="37" r="9" fill="#fff"/><circle cx="126" cy="37" r="9" fill="#fff"/>' + eye(74, 38) + eye(126, 38) + cheeks(68, 32) + smile(66) },
  cat: { name: 'ねこ', hand: '#F2C58A', body: '#7FA8C9', head:
    '<path d="M60 52L62 14l28 22zM140 52l-2-38-28 22z" fill="#F2C58A"/><ellipse cx="100" cy="60" rx="45" ry="37" fill="#F2C58A"/><path d="M90 26v13M100 24v15M110 26v13" stroke="#D99A55" stroke-width="3.5" stroke-linecap="round"/>' + eye(82, 58) + eye(118, 58) + cheeks(72, 30) +
    '<path d="M96 68h8l-4 5z" fill="#C77C6A"/><path d="M92 76q4 4 8 0q4 4 8 0" fill="none" stroke="#2B2B28" stroke-width="2.2" stroke-linecap="round"/><path d="M52 66l18 3M52 77l18-3M148 66l-18 3M148 77l-18-3" stroke="#B98A5A" stroke-width="1.8" stroke-linecap="round"/>' },
  bear: { name: 'くま', hand: '#B98B66', body: '#9DBF8E', head:
    '<circle cx="66" cy="34" r="15" fill="#B98B66"/><circle cx="134" cy="34" r="15" fill="#B98B66"/><circle cx="66" cy="34" r="7" fill="#E5C4A3"/><circle cx="134" cy="34" r="7" fill="#E5C4A3"/><ellipse cx="100" cy="60" rx="45" ry="38" fill="#B98B66"/><ellipse cx="100" cy="73" rx="19" ry="14" fill="#F1DDC4"/>' + eye(80, 56) + eye(120, 56) + cheeks(70, 32) +
    '<ellipse cx="100" cy="67" rx="6" ry="4.5" fill="#2B2B28"/>' + smile(76) },
  rabbit: { name: 'うさぎ', hand: '#F4EFE6', body: '#E3A3A8', head:
    '<ellipse cx="80" cy="22" rx="11" ry="27" fill="#F4EFE6" transform="rotate(-8 80 22)"/><ellipse cx="120" cy="22" rx="11" ry="27" fill="#F4EFE6" transform="rotate(14 120 22)"/><ellipse cx="80" cy="22" rx="5" ry="18" fill="#EFC3BD" transform="rotate(-8 80 22)"/><ellipse cx="120" cy="22" rx="5" ry="18" fill="#EFC3BD" transform="rotate(14 120 22)"/><ellipse cx="100" cy="63" rx="43" ry="34" fill="#F4EFE6"/>' + eye(83, 60) + eye(117, 60) + cheeks(72, 28) +
    '<path d="M96 68h8l-4 4z" fill="#C77C6A"/>' + smile(74) },
  penguin: { name: 'ぺんぎん', hand: '#3E5566', body: '#3E5566', head:
    '<ellipse cx="100" cy="60" rx="43" ry="39" fill="#3E5566"/><path d="M100 36c18-18 38 6 30 24-6 16-18 24-30 24s-24-8-30-24c-8-18 12-42 30-24z" fill="#FAF7EC"/>' + eye(85, 56) + eye(115, 56) + cheeks(70, 27) + '<path d="M89 66h22l-11 11z" fill="#E9A23B"/>' }
};
function mascotSVG(key){
  const m = MASCOTS[key] || MASCOTS.frog;
  return '<svg class="mascot" viewBox="22 -8 156 170" role="img" aria-label="本を読む' + m.name + '">' +
    '<ellipse cx="100" cy="155" rx="58" ry="6" fill="#000" opacity=".1"/>' +
    '<path d="M72 84q28-10 56 0l22 66q-50 14-100 0z" fill="' + m.body + '"/>' +
    '<g class="m-head">' + m.head + '</g>' +
    // 開いた本と、めくれるページ
    '<path d="M44 100q30-8 56 6q26-14 56-6v42q-30-6-56 8q-26-14-56-8z" fill="#2F5A4F"/>' +
    '<path d="M50 99q27-6 50 7v38q-23-12-50-8zM150 99q-27-6-50 7v38q23-12 50-8z" fill="#FAF7EC"/>' +
    '<path d="M60 110q16-2 30 4M60 119q16-2 30 4M60 128q16-2 30 4M140 110q-16-2-30 4M140 119q-16-2-30 4M140 128q-16-2-30 4" fill="none" stroke="#B9B2A2" stroke-width="1.8" stroke-linecap="round"/>' +
    '<path class="m-page" d="M100 106q23-13 50-7v37q-27-4-50 8z" fill="#FFFDF6" stroke="#D8D0BC" stroke-width="1"/>' +
    '<ellipse cx="47" cy="124" rx="11" ry="9" fill="' + m.hand + '"/><ellipse cx="153" cy="124" rx="11" ry="9" fill="' + m.hand + '"/>' +
    '</svg>';
}
// 回ごとに順番に交代する
function pickMascot(){
  const keys = Object.keys(MASCOTS);
  settings.mascotNext = ((settings.mascotNext || 0) + 1) % keys.length;
  writeJSON(V2_SETTINGS_KEY, settings);
  return keys[settings.mascotNext];
}
function mascotButtonHTML(s){
  return '<button type="button" class="mascot-btn' + (s.pausedAt ? ' rest' : '') + '" data-r="mascot" aria-label="なかまを交代する">' + mascotSVG(s.mascot) + '</button>';
}
function swapMascot(){
  const keys = Object.keys(MASCOTS);
  activeSession.mascot = keys[(keys.indexOf(activeSession.mascot || 'frog') + 1) % keys.length];
  writeJSON(SESSION_KEY, activeSession);
  renderReading();
}

/* ---------- 読書中は画面を暗くする ----------
   読書の時計が動いていて、しばらく触っていないときに黒い幕をかける。
   暗くしている間に画面が消えないよう、対応する端末では点灯を保つ。 */
const DIM_FIRST = 6000, DIM_AGAIN = 20000;
const veil = document.createElement('button');
veil.type = 'button';
veil.className = 'dim-veil';
veil.innerHTML = '<span>タップで明るくする</span>';
document.querySelector('.phone').appendChild(veil);
let dimAt = 0, wakeLock = null, wakeAsking = false;
const dimEligible = () => !!(settings.dim !== false && activeSession && ui.readingOpen && kindOf(activeSession) === 'read' && activeSession.start && !activeSession.pausedAt && !activeSession.lookingAt && !sheet.classList.contains('show'));
function setDim(on){
  veil.classList.toggle('show', on);
  const meta = document.querySelector('meta[name="theme-color"]');
  if(meta){
    if(on) meta.content = '#000000';
    else applySettings();
  }
}
function keepAwake(on){
  if(on && !wakeLock && !wakeAsking && navigator.wakeLock && document.visibilityState === 'visible'){
    wakeAsking = true;
    navigator.wakeLock.request('screen').then(l => { wakeLock = l; l.addEventListener('release', () => { wakeLock = null; }); }).catch(() => {}).then(() => { wakeAsking = false; });
  } else if(!on && wakeLock){ wakeLock.release().catch(() => {}); wakeLock = null; }
}
function dimTick(){
  if(!dimEligible()){ dimAt = 0; if(veil.classList.contains('show')) setDim(false); keepAwake(false); return; }
  keepAwake(true);
  if(!dimAt) dimAt = Date.now() + DIM_FIRST;
  const typing = $('readingOverlay').contains(document.activeElement) && document.activeElement.tagName === 'INPUT';
  if(!veil.classList.contains('show') && Date.now() >= dimAt && !typing) setDim(true);
}
veil.addEventListener('click', () => { setDim(false); dimAt = Date.now() + DIM_AGAIN; });
['pointerdown', 'input'].forEach(type => $('readingOverlay').addEventListener(type, () => { if(dimAt) dimAt = Date.now() + DIM_AGAIN; }));
setInterval(dimTick, 500);
