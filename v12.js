/* v12：使いやすさの見直し（2026-12-07）
   ・下のタブの真ん中に＋（index.html の tabBar）。右下の＋は使わない。
   ・登録済みの本を開いたときは「自動入力・表紙」を畳んで、よく直す欄（状態・日付・付箋・感想）を近くに。
   ・付箋の画面：読書中の本はチップで選ぶ。選択欄は「ほかの本」を押したときだけ出す。 */

/* ---------- 編集画面：自動入力と表紙を1つの畳める箱に ---------- */
(function(){
  const scan = document.getElementById('scanBtn');
  const pick = document.getElementById('pickBtn');
  if(!scan || !pick) return;
  const autoSec = scan.closest('.section');
  const coverSec = pick.closest('.section');
  if(!autoSec || !coverSec || autoSec.parentNode !== coverSec.parentNode) return;
  const fold = document.createElement('details');
  fold.className = 'fold form-fold';
  fold.id = 'v12AutoFold';
  fold.innerHTML = '<summary><span>自動入力・表紙</span><small class="fold-now">バーコード・題名で検索</small></summary>';
  autoSec.parentNode.insertBefore(fold, autoSec);
  // 自動入力 → 区切り線 → 表紙 の3つを箱の中へ（区切り線は箱の中では要らないので外す）
  let n = autoSec;
  const move = [];
  while(n){ move.push(n); if(n === coverSec) break; n = n.nextElementSibling; }
  move.forEach(x => { if(x.tagName === 'HR') x.remove(); else fold.appendChild(x); });
  const after = fold.nextElementSibling;
  if(after && after.tagName === 'HR') after.remove();
})();

function v12SetFold(isNew){
  const f = document.getElementById('v12AutoFold');
  if(!f) return;
  // 新しい本：自動入力がいちばん手間を減らすので開いておく。登録済みの本：畳む（表紙が無いときだけ開く）
  const cf = document.getElementById('coverFrame');
  const noCover = !(cf && cf.classList.contains('has-image'));
  f.open = isNew || noCover;
}
if(typeof openFormNew === 'function'){
  const _v12New = openFormNew;
  openFormNew = function(){ const r = _v12New.apply(this, arguments); v12SetFold(true); return r; };
}
if(typeof openFormEdit === 'function'){
  const _v12Edit = openFormEdit;
  openFormEdit = function(){ const r = _v12Edit.apply(this, arguments); v12SetFold(false); return r; };
}

/* ---------- 付箋・記録する：本の選び方を1つに ----------
   読書中の本はチップで選ぶ。同じ本の選択欄は「ほかの本…」を押したときだけ出す。 */
function v12OneBookPicker(root){
  ['quoteBook', 'qpBook'].forEach(id => {
    const sel = root.querySelector('#' + id);
    if(!sel || sel.dataset.v12) return;
    let chips = sel.previousElementSibling;
    if(!chips || !chips.querySelector || !chips.querySelector('[data-b]')) return;
    sel.dataset.v12 = '1';
    if(!chips.querySelector('[data-b="' + CSS.escape(sel.value) + '"]')) return;   // チップに無い本を開いたときは選択欄を見せる
    sel.classList.add('v12-hide');
    const sample = chips.querySelector('[data-b]');
    const more = document.createElement('button');
    more.type = 'button';
    more.className = sample.className.replace(/on/, '').trim() + ' v12-more';
    more.textContent = 'ほかの本…';
    more.addEventListener('click', e => {
      e.stopPropagation();
      sel.classList.remove('v12-hide');
      more.remove();
      try{ sel.showPicker ? sel.showPicker() : sel.focus(); }catch(_){ sel.focus(); }
    });
    chips.appendChild(more);
  });
}

/* ---------- ページの入れ方を全部同じ並びに ----------
   読書終了・記録する・回を直す で、「前回までのページ(開始) │ 今のページ(終了)」→ ＋ボタン(終了に足す)
   → 読んだページ数(打ってもよい) → 差の説明 の順にそろえる（タイマーなしで書く欄と同じ形）。 */
const V12_PAGE_SETS = [
  { start: 'endStart', end: 'endPage', count: 'endRead' },
  { start: 'qpStart', end: 'qpEnd', count: 'qpCount' }
];
function v12UnifyPages(root){
  if(!root) return;
  V12_PAGE_SETS.forEach(set => {
    const st = root.querySelector('#' + set.start), en = root.querySelector('#' + set.end);
    if(!st || !en || en.dataset.v12) return;
    en.dataset.v12 = '1';
    const two = st.closest('.two-col');
    if(!two) return;
    const lab = (input, main, note) => {
      const l = input.parentNode.querySelector('label.v2-label');
      if(l) l.innerHTML = main + '<small class="page-note">' + note + '</small>';
    };
    lab(st, '前回までのページ', '開始位置');
    lab(en, '今のページ', '終了位置');
    // ＋ボタンは「今のページ」に足す（読んだ量の欄に付いていたものも付け替える）
    const steps = Array.from(root.querySelectorAll('.page-steps')).filter(r => r.querySelector('[data-step-for="' + set.end + '"], [data-step-for="' + set.count + '"], [data-end-for="' + set.end + '"], [data-end-for="' + set.count + '"]'));
    steps.forEach(r => r.querySelectorAll('[data-step-for="' + set.count + '"]').forEach(b => { b.dataset.stepFor = set.end; }));
    let at = two;
    steps.forEach(r => { at.after(r); at = r; });
    // 読んだページ数は＋ボタンの下に（自動で出る。打てば今のページが動く）
    const cnt = root.querySelector('#' + set.count);
    if(cnt){
      const cl = cnt.previousElementSibling && cnt.previousElementSibling.tagName === 'LABEL' ? cnt.previousElementSibling : null;
      if(cl){ cl.innerHTML = '読んだページ数<small class="page-note">今回読んだ量（自動で出ます。打ってもOK）</small>'; at.after(cl); at = cl; }
      at.after(cnt); at = cnt;
    }
    // 空の「今のページ」に＋を押したときは開始位置から数える
    const syncBase = () => { en.dataset.base = parseInt(st.value, 10) || 0; };
    syncBase();
    st.addEventListener('input', syncBase);
    steps.forEach(r => r.addEventListener('click', syncBase, true));
  });
}
if(typeof openSheet === 'function'){
  const _v12Sheet = openSheet;
  openSheet = function(){
    const el = _v12Sheet.apply(this, arguments);
    // 中身は呼び出し側がこの後で組み立てることもあるので、次の描画の前にも整える
    const fix = () => { try{ v12UnifyPages(el); v12OneBookPicker(el); }catch(_){} };
    fix();
    requestAnimationFrame(fix);
    return el;
  };
}

/* ---------- 設定：同期（合言葉）をいちばん上に ---------- */
(function(){
  const page = document.getElementById('recSettings');
  const who = document.getElementById('loggedInAs'), btn = document.getElementById('logoutBtn');
  if(!page || !who || !btn) return;
  const hr = who.previousElementSibling;
  if(hr && hr.tagName === 'HR') hr.remove();
  const box = document.createElement('div');
  box.className = 'v12-sync';
  box.innerHTML = '<div class="v2-sec"><h2>同期</h2></div>';
  box.appendChild(who);
  ['lastSyncInfo', 'syncNowBtn'].forEach(id => { const el = document.getElementById(id); if(el) box.appendChild(el); });
  box.appendChild(btn);
  page.insertBefore(box, page.firstChild);
})();

/* ---------- 読書を始める：ホームからは1回押しですぐ測り始める（2026-12-07 本人の選択） ----------
   種類は前回選んだもの（はじめは読書）。読み始めたページは読書中の画面・終わるときに直せる。 */
$('homeBody').addEventListener('click', e => {
  const t = e.target.closest('[data-start]');
  if(!t || activeSession) return;          // 読書中の本があるときは、いままでどおりその画面を開く
  const b = bookById(t.dataset.start);
  if(!b) return;
  e.stopPropagation();
  startSession(b.id);
  if(activeSession && !activeSession.start) startKind(typeof lastKindFor === 'function' ? lastKindFor(b) : 'read');
}, true);

/* ---------- 開始前のまま残った読書は取り消す（閉じた・アプリを開き直した） ---------- */
if(activeSession && !activeSession.start && !activeSession.lookingAt && !activeSession.parent){
  activeSession = null;
  writeJSON(SESSION_KEY, null);
  try{ renderMini(); }catch(_){}
}
