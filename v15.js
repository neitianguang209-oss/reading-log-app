/* =========================================================
   v15（2026-12-10）：書く時間・書きかけ・ふりかえり
   ① 感想を書く時間は「読書メモ」に自動で入れる
      話の感想（読書画面）・感想を足す／直す・付箋を直す の画面を開いている間を測り、上に秒まで出す。
      読書の時計が動いていたら、その間は止める（書いている時間を読書に数えない）。保存すると自動で記録。
   ② 書きかけを消さない：シートの外を押した・×・Esc・別の画面に移った ときは書きかけを端末に残し、
      同じ画面を開き直すと戻す（「元に戻す」で消せる）。保存して閉じたときだけ消す。
   ③ ふりかえり：ひとことの見出し・ハイライト（横にめくるカード）・読書の足あと（草のような表と連続日数）・
      読書のくせ（時間帯・曜日）を上に。見出しへ飛べる目次。
   index.html → v2.js 〜 v14.js の後に読み込む。
========================================================= */

/* ---------- ① 書いている時間 ---------- */
let writeNext = null;   // 次に開くシートの本（感想を書くシートを開く直前に入れる）
let wt = null;          // { bookId, t0, carry, inMemo, pausedSession, base, timer }
const fieldsOf = el => Array.from(el.querySelectorAll('textarea, input[type=text], input:not([type])'));
const valuesOf = el => fieldsOf(el).map(f => f.value);
function wtElapsed(){ return wt ? (wt.carry || 0) + Math.max(0, Date.now() - wt.t0) : 0; }
function wtBegin(bookId){
  const el = $('v2SheetBody');
  const s = activeSession;
  wt = { bookId, t0: Date.now(), carry: 0, inMemo: !!(s && s.start && kindOf(s) === 'memo' && !s.pausedAt), pausedSession: null };
  // 読書の時計が動いていたら止める（書いている時間は読書に入れない）
  if(s && s.start && !s.pausedAt && kindOf(s) === 'read' && !s.lookingAt){
    s.pausedAt = wt.t0;
    wt.pausedSession = s.id;
    writeJSON(SESSION_KEY, s);
    renderMini();
  }
  el.insertAdjacentHTML('afterbegin', '<div class="v15-wt"><span>' + (wt.inMemo ? '読書ノートの時間に入っています' : '書いている時間') + '</span><b class="num" id="v15WtTime"></b>' +
    (wt.pausedSession ? '<small>読書の時計は止めています</small>' : '<small>保存すると読書メモの時間に入ります</small>') + '</div>');
  wt.base = JSON.stringify(valuesOf(el));
  wt.timer = setInterval(wtDraw, 1000);
  wtDraw();
}
function wtDraw(){
  const t = $('v15WtTime');
  if(t) t.textContent = durationText(wtElapsed());
}
// 終わり。saved=保存して閉じた。戻り値は記録した時間
function wtEnd(saved, changed){
  if(!wt) return 0;
  const w = wt;
  wt = null;
  clearInterval(w.timer);
  const ms = (w.carry || 0) + Math.max(0, Date.now() - w.t0);
  let recorded = 0;
  if(saved && changed && !w.inMemo && ms >= 3000 && ms < 3 * 3600000 && bookById(w.bookId)){
    const end = Date.now();
    recordWork(w.bookId, { id: newId('w'), kind: 'memo', start: end - ms, end, elapsed: ms, from: 'write' });
    recorded = ms;
  }
  // 止めた読書の時計を、止めたところから再開
  const s = activeSession;
  if(w.pausedSession && s && s.id === w.pausedSession && s.pausedAt){
    s.pausedMs += Date.now() - s.pausedAt;
    s.pausedAt = 0;
    writeJSON(SESSION_KEY, s);
    renderMini();
    if(ui.readingOpen) renderReading();
  }
  if(recorded) setTimeout(() => showToast('書いた時間 ' + durationText(recorded) + ' を読書メモに記録しました'), 900);
  return recorded;
}
// 感想を書く画面の入口に、本を教える
const openStorySheetV14 = openStorySheet;
openStorySheet = function(bookId, storyId){ writeNext = bookId; openStorySheetV14(bookId, storyId); writeNext = null; };
const openTextRecordV14 = openTextRecord;
openTextRecord = function(bookId, listKey, index, title, fields, back){ writeNext = bookId; openTextRecordV14(bookId, listKey, index, title, fields, back); writeNext = null; };

// 読書画面から「感想を足す」（どの本でも。短編集でなくても）
function openAddImpression(bookId){
  const b = bookById(bookId);
  if(!b) return;
  writeNext = bookId;
  const el = openSheet('感想を足す', '<div style="font-weight:700;line-height:1.5;margin-bottom:4px">' + esc(oneLine(b.title)) + '</div>' +
    '<textarea class="v2-input" id="v15Imp" rows="7" placeholder="いま思ったことを。読み終えてからの感想とは別に、日付つきで残ります"></textarea>' +
    '<button type="button" class="v2-btn fill" id="v15ImpSave" style="width:100%;margin-top:14px;padding:14px">保存</button>');
  writeNext = null;
  el.querySelector('#v15ImpSave').addEventListener('click', () => {
    const text = el.querySelector('#v15Imp').value.trim();
    if(!text){ showToast('感想を入れてください'); return; }
    const now = bookById(bookId);
    if(!now) return;
    now.impressions = (now.impressions || []).concat({ date: todayStr(), text });
    saveBooks(); cloudSetBook(now);
    closeSheet(); refreshActive();
    showToast('感想を足しました');
  });
}
const renderReadingV14 = renderReading;
renderReading = function(){
  renderReadingV14();
  const el = $('readingOverlay'), s = activeSession;
  if(!s || !ui.readingOpen || !s.start || s.lookingAt || kindOf(s) !== 'read') return;
  const quote = el.querySelector('.reading-btns [data-r="quote"]');
  if(quote && !el.querySelector('[data-v15="imp"]')) quote.insertAdjacentHTML('afterend', '<button type="button" class="v2-btn" data-v15="imp">感想</button>');
};
$('readingOverlay').addEventListener('click', e => {
  if(e.target.closest('[data-v15="imp"]') && activeSession) openAddImpression(activeSession.bookId);
});

/* ---------- ② 書きかけを残す ---------- */
const SHEET_DRAFT_KEY = 'reading-log-sheet-drafts';
let draftCtx = null;      // { key, init }
let closeByAccident = false;
const v15Hash = s => { let h = 0; for(let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
const readDrafts = () => readJSON(SHEET_DRAFT_KEY, {});
function saveDraftNow(){
  if(!draftCtx) return;
  const el = $('v2SheetBody');
  const vals = valuesOf(el);
  const all = readDrafts();
  if(vals.every((v, i) => v === draftCtx.init[i])) delete all[draftCtx.key];
  else all[draftCtx.key] = { vals, at: Date.now(), ms: wt ? wtElapsed() : 0 };
  // 古いもの（30日）・多すぎるもの（20件）は捨てる
  Object.keys(all).sort((a, c) => all[c].at - all[a].at).forEach((k, i) => { if(i >= 20 || Date.now() - all[k].at > 30 * 86400000) delete all[k]; });
  writeJSON(SHEET_DRAFT_KEY, all);
}
let draftTimer = 0;
$('v2SheetBody').addEventListener('input', () => { clearTimeout(draftTimer); draftTimer = setTimeout(saveDraftNow, 300); }, true);
function draftBegin(title, bookId){
  const el = $('v2SheetBody');
  const fields = fieldsOf(el);
  if(!fields.length){ draftCtx = null; return; }
  const init = fields.map(f => f.value);
  draftCtx = { key: v15Hash(title + '|' + (bookId || '') + '|' + JSON.stringify(init)), init };
  const d = readDrafts()[draftCtx.key];
  if(!d || !d.vals || d.vals.length !== fields.length) return;
  let restored = false;
  fields.forEach((f, i) => { if(f.value === init[i] && d.vals[i] !== init[i]){ f.value = d.vals[i]; restored = true; } });
  if(!restored) return;
  if(wt && d.ms) wt.carry = d.ms;   // 前に書いていた時間も引き継ぐ
  el.insertAdjacentHTML('afterbegin', '<div class="v15-draft">前に書きかけていた文を戻しました<button type="button" class="v2-link" id="v15DraftUndo">元に戻す</button></div>');
  el.querySelector('#v15DraftUndo').addEventListener('click', () => {
    fields.forEach((f, i) => { f.value = init[i]; });
    const all = readDrafts(); delete all[draftCtx.key]; writeJSON(SHEET_DRAFT_KEY, all);
    if(wt) wt.carry = 0;
    el.querySelector('.v15-draft').remove();
  });
}
// うっかり閉じる操作（シートの外・×・Esc）
sheet.addEventListener('click', e => { if(e.target === sheet) closeByAccident = true; }, true);
$('v2SheetClose').addEventListener('click', () => { closeByAccident = true; }, true);
document.addEventListener('keydown', e => { if(e.key === 'Escape' && sheet.classList.contains('show')) closeByAccident = true; }, true);

// シートを開く・閉じるたびに、書いている時間と書きかけを扱う
const openSheetV14 = openSheet;
openSheet = function(title, html){
  // 別のシートに切り替わった（シートの中のボタンを押した＝うっかりではない）。書きかけは消し、時間は記録しない
  if(sheet.classList.contains('show')) finishSheet(false, true);
  const bookId = writeNext;
  const el = openSheetV14(title, html);
  if(bookId) wtBegin(bookId);
  draftBegin(title, bookId || (activeSession && activeSession.bookId) || currentDetailId || '');
  return el;
};
function finishSheet(saved, dropDraft){
  const el = $('v2SheetBody');
  const changed = wt ? JSON.stringify(valuesOf(el)) !== wt.base : false;
  if(draftCtx){
    clearTimeout(draftTimer);
    if(saved || dropDraft){ const all = readDrafts(); delete all[draftCtx.key]; writeJSON(SHEET_DRAFT_KEY, all); }
    else saveDraftNow();
  }
  draftCtx = null;
  if(wt) wtEnd(saved, changed);
}
const closeSheetV14 = closeSheet;
closeSheet = function(){
  if(sheet.classList.contains('show')) finishSheet(!closeByAccident);
  closeByAccident = false;
  closeSheetV14();
};
// 画面を切り替えた・アプリを閉じた：書きかけは残す（保存はしていない）
const showScreenV14 = showScreen;
showScreen = function(name){
  if(sheet.classList.contains('show') && draftCtx) saveDraftNow();
  return showScreenV14(name);
};
window.addEventListener('pagehide', () => { if(draftCtx) saveDraftNow(); });
document.addEventListener('visibilitychange', () => { if(document.visibilityState === 'hidden' && draftCtx) saveDraftNow(); });

/* ---------- ③ ふりかえり ---------- */
const HM_WEEKS = 18;
const minOf = ms => Math.round(ms / 60000);
// 日ごとの「読んだ・書いた」時間（ページだけの記録も、読んだ日として数える）
function dayActivity(){
  const map = new Map();
  const add = (d, ms, mark) => { const x = map.get(d) || { read: 0, memo: 0, marks: 0 }; if(mark === 'memo') x.memo += ms; else x.read += ms; x.marks++; map.set(d, x); };
  allSessions().forEach(s => add(s.date, readMs(s), 'read'));
  allWork().forEach(w => { if(w.kind === 'memo') add(w.date, w.elapsed || 0, 'memo'); });
  allMemos().forEach(m => { if(m.date) add(m.date, 0, 'note'); });
  return map;
}
const levelOf = x => !x ? 0 : (() => { const m = (x.read + x.memo) / 60000; return m >= 60 ? 4 : m >= 30 ? 3 : m >= 15 ? 2 : 1; })();
function streaks(act){
  const today = todayStr();
  let cur = 0, d = act.has(today) ? today : addDays(today, -1);
  while(act.has(d)){ cur++; d = addDays(d, -1); }
  const days = Array.from(act.keys()).sort();
  let best = 0, run = 0, prev = '';
  days.forEach(x => { run = prev && addDays(prev, 1) === x ? run + 1 : 1; best = Math.max(best, run); prev = x; });
  return { cur, best, today: act.has(today) };
}
function heatmapHTML(act){
  const today = todayStr();
  const t = new Date(today + 'T12:00:00');
  const monday = addDays(today, -((t.getDay() + 6) % 7));
  const start = addDays(monday, -(HM_WEEKS - 1) * 7);
  let cols = '', heads = '', lastMonth = '';
  for(let w = 0; w < HM_WEEKS; w++){
    const first = addDays(start, w * 7);
    const m = first.slice(5, 7);
    heads += '<span>' + (m !== lastMonth ? parseInt(m, 10) + '月' : '') + '</span>';
    lastMonth = m;
    let cells = '';
    for(let i = 0; i < 7; i++){
      const d = addDays(first, i);
      if(d > today){ cells += '<i class="future"></i>'; continue; }
      const x = act.get(d);
      const tip = mdText(d) + (x ? '　' + [x.read ? '読書 ' + durationText(x.read) : '', x.memo ? '記録 ' + durationText(x.memo) : ''].filter(Boolean).join('・') || '　記録あり' : '');
      cells += '<button type="button" class="l' + levelOf(x) + (d === today ? ' today' : '') + '" data-hm-day="' + d + '" title="' + esc(tip) + '" aria-label="' + esc(tip) + '"></button>';
    }
    cols += '<div class="hm-col">' + cells + '</div>';
  }
  return '<div class="hm-wrap"><div class="hm-days"><span></span><span>月</span><span></span><span>水</span><span></span><span>金</span><span></span></div><div><div class="hm-heads">' + heads + '</div><div class="hm-grid">' + cols + '</div></div></div>' +
    '<div class="hm-legend"><span>少ない</span><i class="l0"></i><i class="l1"></i><i class="l2"></i><i class="l3"></i><i class="l4"></i><span>多い</span></div>';
}
const SLOTS = [['朝', 5, 10, '朝の読書家'], ['昼', 10, 15, '昼休みの読書家'], ['夕方', 15, 18, '夕暮れの読書家'], ['夜', 18, 23, '夜の読書家'], ['深夜', 23, 29, '真夜中の読書家']];
const slotOf = ms => { let h = new Date(ms).getHours(); if(h < 5) h += 24; return SLOTS.findIndex(s => h >= s[1] && h < s[2]); };
function habitOf(range){
  const list = allSessions().filter(s => (range.from === '' || (s.date >= range.from && s.date <= range.to)) && readMs(s) > 0 && !s.manual);
  const slot = SLOTS.map(() => 0), week = [0, 0, 0, 0, 0, 0, 0];
  list.forEach(s => { const ms = readMs(s); const i = slotOf(s.start); if(i >= 0) slot[i] += ms; week[(new Date(s.start).getDay() + 6) % 7] += ms; });
  const total = slot.reduce((a, c) => a + c, 0);
  return { slot, week, total, top: total ? slot.indexOf(Math.max(...slot)) : -1, count: list.length };
}
function habitHTML(h){
  if(!h.total) return '';
  const maxS = Math.max(...h.slot), maxW = Math.max(...h.week);
  const bar = (label, v, max, on) => '<div class="hb' + (on ? ' on' : '') + '"><b>' + (on && v ? roughText(v) : '') + '</b><i style="height:' + Math.max(v ? 4 : 0, Math.round(v / max * 64)) + 'px"></i><span>' + label + '</span></div>';
  const wTop = h.week.indexOf(maxW);
  return '<div class="v2-sec"><h2>読書のくせ</h2><span class="v2-sub">タイマーで測った' + h.count + '回から</span></div><div class="v2-card habit">' +
    '<div class="habit-type"><small>あなたは</small><b>' + SLOTS[h.top][3] + '</b><span>いちばん読むのは' + SLOTS[h.top][0] + '・' + '月火水木金土日'[wTop] + '曜日</span></div>' +
    '<div class="habit-cols"><div><div class="v2-sub">時間帯</div><div class="hbars">' + SLOTS.map((s, i) => bar(s[0], h.slot[i], maxS, i === h.top)).join('') + '</div></div>' +
    '<div><div class="v2-sub">曜日</div><div class="hbars week">' + '月火水木金土日'.split('').map((d, i) => bar(d, h.week[i], maxW, i === wTop)).join('') + '</div></div></div></div>';
}
// ハイライト：横にめくるカード
function highlightCards(range){
  const inRange = d => range.from === '' || (!!d && d >= range.from && d <= range.to);
  const sessions = allSessions().filter(s => inRange(s.date));
  const done = doneList().filter(b => inRange(b.endDate));
  const cards = [];
  const card = (color, k, body, open) => cards.push('<div class="hl-card" style="--c:' + color + '"' + (open ? ' data-open="' + esc(open) + '"' : '') + '><div class="hl-k">' + k + '</div>' + body + '</div>');
  const big = (v, unit) => '<div class="hl-v num">' + v + '<small>' + (unit || '') + '</small></div>';
  // いちばんの1冊
  const best = done.filter(b => b.rating).sort((a, c) => c.rating - a.rating || (c.endDate || '').localeCompare(a.endDate || ''))[0];
  if(best) card('#E5A052', 'いちばんの1冊', '<div class="hl-book">' + coverHTML(best) + '<div><b>' + esc(oneLine(best.title)) + '</b><span class="hl-star">' + '★'.repeat(Math.floor(best.rating)) + (best.rating % 1 ? '☆' : '') + ' ' + best.rating.toFixed(1) + '</span></div></div>', best.id);
  // 心に残った話（短編集）
  const stories = [];
  books.forEach(b => (b.stories || []).forEach(s => { if(s.rating && (inRange(b.endDate) || sessions.some(x => x.book.id === b.id))) stories.push({ b, s }); }));
  stories.sort((a, c) => c.s.rating - a.s.rating);
  if(stories[0]) card('#DB6A91', '心に残った話', '<div class="hl-t">『' + esc(oneLine(stories[0].s.title)) + '』</div><div class="hl-sub">' + esc(oneLine(stories[0].b.title)) + '　★' + stories[0].s.rating.toFixed(1) + '</div>' +
    (stories[0].s.impression ? '<div class="hl-quote">' + esc(oneLine(stories[0].s.impression).slice(0, 60)) + (oneLine(stories[0].s.impression).length > 60 ? '…' : '') + '</div>' : ''), stories[0].b.id);
  // いちばん読んだ日
  const byDay = new Map();
  sessions.forEach(s => byDay.set(s.date, (byDay.get(s.date) || 0) + readMs(s)));
  const topDay = Array.from(byDay).sort((a, c) => c[1] - a[1])[0];
  if(topDay && topDay[1] > 0){
    const bk = sessions.filter(s => s.date === topDay[0]).sort((a, c) => readMs(c) - readMs(a))[0].book;
    card('#6296BF', 'いちばん読んだ日', big(mdText(topDay[0])) + '<div class="hl-sub">' + durationText(topDay[1]) + '・『' + esc(oneLine(bk.title)) + '』ほか</div>');
  }
  // いちばん時間をかけた本（読書＋記録）
  const byBook = new Map();
  sessions.forEach(s => byBook.set(s.book.id, (byBook.get(s.book.id) || 0) + readMs(s)));
  allWork().filter(w => w.kind === 'memo' && inRange(w.date)).forEach(w => byBook.set(w.book.id, (byBook.get(w.book.id) || 0) + (w.elapsed || 0)));
  const topBook = Array.from(byBook).sort((a, c) => c[1] - a[1])[0];
  if(topBook && topBook[1] > 0 && bookById(topBook[0])) card('#5FB0AA', 'いちばん時間をかけた本', '<div class="hl-book">' + coverHTML(bookById(topBook[0])) + '<div><b>' + esc(oneLine(bookById(topBook[0]).title)) + '</b><span>' + durationText(topBook[1]) + '</span></div></div>', topBook[0]);
  // 書いた記録
  const memoMs = allWork().filter(w => w.kind === 'memo' && inRange(w.date)).reduce((n, w) => n + (w.elapsed || 0), 0);
  const notes = allMemos().filter(m => inRange(m.date)).length;
  if(memoMs || notes) card('#AC8BCF', '書いた記録', big(notes, '枚') + '<div class="hl-sub">付箋・メモ' + (memoMs ? '　書いた時間 ' + durationText(memoMs) : '') + '</div>');
  // 調べた言葉
  const words = lookLogs(allSessions(), allWork()).filter(s => inRange(s.date)).reduce((out, s) => out.concat(s.words || []), []);
  if(words.length){
    const pick = words[Math.floor(Math.random() * words.length)];
    card('#DF7B73', '調べた言葉', big(words.length, '語') + '<div class="hl-sub">たとえば「' + esc(pick.w) + '」</div>');
  }
  return cards;
}
function headlineOf(range, t, h, st){
  const word = ui.period === 'week' ? 'この週' : ui.period === 'month' ? 'この月' : ui.period === 'year' ? 'この年' : 'これまで';
  const genre = genreTop(t.done);
  const parts = [];
  if(t.count) parts.push(word + 'は' + t.count + '冊読了' + (genre ? '、' + genre + 'が多め' : ''));
  else parts.push(word + 'は読了なし。読みかけを少しずつ');
  if(h.top >= 0) parts.push(SLOTS[h.top][3] + 'タイプ');
  if(st.cur >= 2) parts.push(st.cur + '日続けて読んでいます');
  return parts.join('。') + '。';
}
function genreTop(list){
  const map = new Map();
  list.forEach(b => { const m = b.majorCategory ? findMajor(b.majorCategory) : null; if(m) map.set(m.label, (map.get(m.label) || 0) + 1); });
  const top = Array.from(map).sort((a, c) => c[1] - a[1])[0];
  return top && top[1] >= 2 ? top[0] : '';
}
const summaryHTMLV14 = summaryHTML;
summaryHTML = function(){
  const html = summaryHTMLV14();
  const range = periodRange(ui.period, ui.periodOffset);
  const t = totalsFor(range);
  const act = dayActivity();
  const st = streaks(act);
  const h = habitOf(range);
  const month = todayStr().slice(0, 7);
  const monthDays = Array.from(act.keys()).filter(d => d.startsWith(month)).length;
  const cards = highlightCards(range);
  const add = '<div class="v15-head">' + esc(headlineOf(range, t, h, st)) + '</div>' +
    (cards.length ? '<div class="v2-sec"><h2>ハイライト</h2><span class="v2-sub">横にめくれます</span></div><div class="hl-row">' + cards.join('') + '</div>' : '') +
    '<div class="v2-sec"><h2>読書の足あと</h2><span class="v2-sub">直近' + HM_WEEKS + '週</span></div><div class="v2-card foot">' +
    '<div class="streak"><div><b class="num">' + st.cur + '<small>日</small></b><span>連続中' + (st.cur && !st.today ? '<em>今日読むと' + (st.cur + 1) + '日</em>' : '') + '</span></div>' +
    '<div><b class="num">' + st.best + '<small>日</small></b><span>いちばん長い連続</span></div><div><b class="num">' + monthDays + '<small>日</small></b><span>今月読んだ日</span></div></div>' +
    heatmapHTML(act) + '<div class="v2-sub" style="margin-top:6px">マスを押すと、その日の記録が見られます。読書と記録（感想・付箋）の時間で色が濃くなります。</div></div>' +
    habitHTML(h);
  // 読書資産の札のすぐ後ろに入れる
  const i = html.indexOf('sum-asset');
  const j = i < 0 ? -1 : html.indexOf('<small>円</small></div></div>', i);
  if(j < 0) return html.replace('<div class="sum">', '<div class="sum">' + add);
  const at = j + '<small>円</small></div></div>'.length;
  return html.slice(0, at) + add + html.slice(at);
};
// 見出しへ飛ぶ目次
const renderRecordV14 = renderRecord;
renderRecord = function(){
  renderRecordV14();
  const box = document.querySelector('#recBody .sum');
  if(!box) return;
  const heads = Array.from(box.querySelectorAll(':scope > .v2-sec h2, :scope > .section-heading'));
  if(heads.length < 4) return;
  heads.forEach((hd, i) => { hd.closest('.v2-sec, .section-heading').id = 'sumSec' + i; });
  const nav = document.createElement('nav');
  nav.className = 'v15-jump';
  nav.innerHTML = heads.map((hd, i) => '<button type="button" data-jump="sumSec' + i + '">' + esc(hd.textContent.replace(/（.*?）/g, '').trim().slice(0, 10)) + '</button>').join('');
  const seg = box.querySelector(':scope > .v2-nav') || box.querySelector(':scope > .v2-seg');
  if(seg) seg.after(nav); else box.prepend(nav);
};
$('recBody').addEventListener('click', e => {
  const j = e.target.closest('[data-jump]');
  if(j){ const t = $(j.dataset.jump); if(t) t.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
  const d = e.target.closest('[data-hm-day]');
  if(d) openFix(d.dataset.hmDay);
});
