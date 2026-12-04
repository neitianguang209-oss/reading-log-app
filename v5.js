/* =========================================================
   v5（2026-11-28）：読書メモの時間を、本の編集画面の中で計る。
   index.html → v2.js → v3.js → v4.js の後に読み込む。

   決まり
   ・読了した本を「編集する」で開くと計り始める（編集中に読了にした場合も）。
   ・何も変えずに戻ったら、何も記録せず、何も聞かない。
   ・何か変えて戻ったら「記録する／記録しない」を聞く。選ぶまで記録しない。
   ・別のアプリに3分より長く行っていた時間は数えない。
========================================================= */
const FT_KEY = 'reading-log-form-timer';
const FT_MIN = 5000, FT_AWAY = 180000;
let ft = null;   // { bookId, base, start, off, pausedAt, hiddenAt }

const ftBar = document.createElement('div');
ftBar.className = 'form-timer';
ftBar.hidden = true;
ftBar.innerHTML = '<span class="ft-label">編集時間</span><b class="ft-time num"></b><button type="button" class="ft-pause"></button>';
document.querySelector('#screenForm > .topbar').appendChild(ftBar);

const ftElapsed = () => !ft || !ft.start ? 0 : Math.max(0, (ft.pausedAt || Date.now()) - ft.start - ft.off);
const ftChanged = () => !!ft && JSON.stringify(collectFormData()) !== ft.base;
function ftDraw(){
  ftBar.hidden = !(ft && ft.start);
  if(ftBar.hidden) return;
  ftBar.classList.toggle('paused', !!ft.pausedAt);
  ftBar.querySelector('.ft-time').textContent = settings.showTime ? clockText(ftElapsed()) : '';
  ftBar.querySelector('.ft-label').textContent = ft.pausedAt ? '編集時間（停止中）' : '編集時間';
  ftBar.querySelector('.ft-pause').textContent = ft.pausedAt ? '再開' : '一時停止';
}
function ftTick(){
  if(ft && !ft.start && formIsOpen() && currentStatus === 'done' &&
     !(activeSession && activeSession.start && (!activeSession.pausedAt || kindOf(activeSession) === 'memo'))) ft.start = Date.now();
  ftDraw();
}
ftBar.addEventListener('click', e => {
  e.stopPropagation();   // 時計の操作は、本の内容の変更ではない
  if(!e.target.closest('.ft-pause') || !ft) return;
  if(ft.pausedAt){ ft.off += Date.now() - ft.pausedAt; ft.pausedAt = 0; }
  else ft.pausedAt = Date.now();
  ftDraw();
});
setInterval(ftTick, 500);

// 編集画面を開いたとき（前からある本だけ）
const ftOrigStart = startAutosaveSession;
startAutosaveSession = function(){
  ftOrigStart();
  ft = editingBookId ? { bookId: editingBookId, base: lastAutosavedJSON, start: 0, off: 0, pausedAt: 0, hiddenAt: 0 } : null;
  ftTick();
};

// 編集画面から出るとき。変えていたら、記録するかを聞く
const ftOrigShow = showScreen;
showScreen = function(name){
  let ask = null;
  if(name !== 'Form' && ft){
    if(formIsOpen() && ft.start && ftElapsed() >= FT_MIN && ftChanged()) ask = ftRecordOf();
    ft = null;
    writeJSON(FT_KEY, ask);
    ftDraw();
  }
  ftOrigShow(name);
  if(ask) setTimeout(() => askMemoTime(ask), 0);
};
function ftRecordOf(){
  return { bookId: ft.bookId, rec: { id: newId('w'), kind: 'memo', start: ft.start, end: Date.now(), elapsed: ftElapsed() } };
}
function askMemoTime(x){
  const b = bookById(x.bookId);
  if(!b){ writeJSON(FT_KEY, null); return; }
  let complete = false;
  const el = openSheet('編集の時間を記録する？',
    '<div style="font-weight:700;line-height:1.5">' + esc(oneLine(b.title)) + '</div>' +
    '<div class="ft-big num">' + durationText(x.rec.elapsed) + '</div>' +
    (phaseOf(b) === 'wait' ? '<div class="set-line"><span>この本の読書メモは終わり</span><button type="button" class="v2-chip" id="ftDone" aria-pressed="false">完了にする</button></div>' : '') +
    '<button type="button" class="v2-btn fill" id="ftSave" style="width:100%;margin-top:14px;padding:14px">記録する</button>' +
    '<button type="button" class="v2-btn quiet" id="ftSkip" style="width:100%;margin-top:10px">記録しない</button>');
  const done = el.querySelector('#ftDone');
  if(done) done.addEventListener('click', () => { complete = !complete; done.classList.toggle('on', complete); done.setAttribute('aria-pressed', complete); });
  el.querySelector('#ftSave').addEventListener('click', () => {
    recordWork(b.id, x.rec);
    if(complete) setPhase(b.id, 'complete');
    writeJSON(FT_KEY, null);
    closeSheet(); refreshActive();
    showToast('編集 ' + durationText(x.rec.elapsed) + ' を記録しました');
  });
  el.querySelector('#ftSkip').addEventListener('click', () => { writeJSON(FT_KEY, null); closeSheet(); });
}

// 別のアプリへ行った間：長ければ数えない。アプリが閉じられても聞き直せるように控える
document.addEventListener('visibilitychange', () => {
  if(!ft || !ft.start) return;
  if(document.visibilityState === 'hidden'){
    ft.hiddenAt = Date.now();
    if(ftElapsed() >= FT_MIN && ftChanged()) writeJSON(FT_KEY, ftRecordOf());
  } else {
    const away = ft.hiddenAt ? Date.now() - ft.hiddenAt : 0;
    if(away > FT_AWAY && !ft.pausedAt) ft.off += away;
    ft.hiddenAt = 0;
    writeJSON(FT_KEY, null);
  }
});
// 前回、聞く前にアプリが閉じられていたら、開き直したときに聞く
setTimeout(() => {
  const x = readJSON(FT_KEY, null);
  if(x && x.rec && !ft && !sheet.classList.contains('show') && bookById(x.bookId)) askMemoTime(x);
}, 3500);

// 大分類を変えたら、付箋の区分の呼び名（プロローグ／はじめに）も合わせる
$('screenForm').addEventListener('click', () => {
  document.querySelectorAll('#memoList .memo-card').forEach(card => {
    const select = card.querySelector('.memo-section');
    Array.from(select.options).forEach(o => { o.textContent = memoSectionLabel(o.value, selectedMajorId); });
    card.querySelector('.sec-text').textContent = memoSectionLabel(select.value, selectedMajorId);
  });
});
