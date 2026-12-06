/* =========================================================
   v11（2026-12-06）：読書の開始まわり・引用の整理
   ① 読書を始める：前回選んだ種類（読書／読書ノート／調べもの。はじめは読書）を大きなボタンにして、ほかは小さく下に
   ② 引用の画面から「進み具合だけ記録」へ行ける（トイレ読書など細切れの読書用）
   ③ 引用の記録単位：1周目読書中の付箋＝ページ＋何行目あたり＋軽いメモ／2周目以降（読書ノート・読了後・読書メモ）＝ページだけ
   index.html → v2.js 〜 v10.js の後に読み込む。
========================================================= */

/* ---------- ① 前回の種類を引き継ぐ ---------- */
const KIND_INFO = {
  read: ['読書', '1周目'],
  memo: ['読書ノート', '読み直し・引用'],
  lookup: ['調べもの', '言葉・漢字']
};
function lastKindFor(b){
  const k = settings.lastKind;
  if(KIND_INFO[k]) return k;
  return 'read';
}
const renderReadingV10 = renderReading;
renderReading = function(){
  renderReadingV10();
  const el = $('readingOverlay'), s = activeSession;
  if(!s || !ui.readingOpen || s.start || s.lookingAt) return;
  const box = el.querySelector('.kind-btns'), hint = el.querySelector('.kind-hint');
  if(!box) return;
  const main = lastKindFor(bookById(s.bookId));
  const btn = (k, fill) => '<button type="button" class="v2-btn' + (fill ? ' fill wide kind-main' : ' small') + '" data-r="kind" data-k="' + k + '">' +
    (fill ? (k === 'read' ? '読書を始める' : KIND_INFO[k][0] + 'を始める') + '<small>' + KIND_INFO[k][1] + '</small>' : KIND_INFO[k][0] + '<small>' + KIND_INFO[k][1] + '</small>') + '</button>';
  box.classList.add('kind-carry');
  box.innerHTML = btn(main, true) + '<div class="kind-others"><span>ほかの種類で始める</span>' + Object.keys(KIND_INFO).filter(k => k !== main).map(k => btn(k, false)).join('') + '</div>';
  if(hint) hint.textContent = '前回と同じ種類で、押すとすぐ測り始めます';
};
const startKindV10 = startKind;
startKind = function(kind){
  if(KIND_INFO[kind] && activeSession && !activeSession.start){ settings.lastKind = kind; saveSettings(); }
  return startKindV10(kind);
};

/* ---------- ② 引用の画面から「進み具合だけ記録」 ---------- */
/* ---------- ③ 引用の記録単位 ---------- */
// 2周目以降の引用か（読書ノート中・読了した本）。1周目の付箋だけ「何行目あたり」を残す
function laterReadingQuote(bookId){
  if(activeSession && kindOf(activeSession) === 'memo') return true;
  const b = bookById(bookId);
  return !!b && b.status === 'done';
}
const openQuoteSheetV8 = openQuoteSheet;
openQuoteSheet = function(bookId){
  openQuoteSheetV8(bookId);
  const el = $('v2SheetBody');
  const book = el && el.querySelector('#quoteBook');
  const body = el && el.querySelector('#quoteBody');
  if(!book || !body) return;
  const label = body.previousElementSibling;
  const apply = () => {
    const later = laterReadingQuote(book.value);
    const line = el.querySelector('#quoteLine');
    const lineLabel = line && line.closest('label');
    if(lineLabel){ lineLabel.hidden = later; if(later) line.value = ''; }
    if(label && label.tagName === 'LABEL') label.textContent = later ? '引用したいセリフ' : 'こういうセリフ（軽いメモ）';
    body.placeholder = later ? '気になったセリフ（最後の読書記録に使います）' : '「こういうセリフ」と一言で。書き写さなくて大丈夫（2周目以降の読書メモで見返せます）';
    const hint = el.querySelector('.quote-where-hint');
    if(hint) hint.textContent = later ? '2周目以降は、ページだけ残せば大丈夫です。' : '1周目は「◯ページの◯行目あたり」と軽いメモだけ。';
  };
  const page = el.querySelector('#quotePage');
  const row = page && page.closest('.where-row');
  if(row) row.insertAdjacentHTML('afterend', '<div class="v2-sub where-hint quote-where-hint"></div>');
  // 進み具合だけ記録（保存ボタンの上）
  const save = el.querySelector('#quoteSave');
  if(save) save.insertAdjacentHTML('beforebegin', '<button type="button" class="v2-btn wide" id="quoteProgress" style="width:100%;margin-top:14px">引用はなしで、進み具合だけ記録する<small style="display:block;font-weight:400;opacity:.8;margin-top:2px">「昨日はここまで読んだ」など</small></button>');
  const prog = el.querySelector('#quoteProgress');
  if(prog) prog.addEventListener('click', () => { const id = book.value; el.oninput = null; closeSheet(); if(!bookById(id)){ showToast('本を選んでください'); return; } openQuickPages(id); });
  book.addEventListener('change', apply);
  apply();
};

// 読書メモ（2周目以降）のメモ：何行目は聞かない（前に書いた行目が残っているときだけ出す）
const openMemoSheetV8 = openMemoSheet;
openMemoSheet = function(opts){
  openMemoSheetV8(opts);
  const el = $('v2SheetBody');
  const line = el && el.querySelector('#memoLine');
  if(!line || line.value) return;
  const row = line.closest('.where-row');
  const lab = line.closest('label');
  if(lab) lab.hidden = true;
  const hint = el.querySelector('.where-hint');
  if(hint) hint.remove();
  if(row){ const sp = row.querySelector(':scope > span'); if(sp) sp.textContent = 'ページ'; }
};
