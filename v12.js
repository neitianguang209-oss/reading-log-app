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

/* ---------- 付箋の画面：本の選び方を1つに ---------- */
if(typeof openQuoteSheet === 'function'){
  const _v12Quote = openQuoteSheet;
  openQuoteSheet = function(){
    const r = _v12Quote.apply(this, arguments);
    try{
      const box = document.getElementById('v2SheetBody') || document;
      const sel = box.querySelector('#quoteBook');
      const picks = box.querySelector('#quoteBookPicks');
      if(sel && picks && picks.querySelector('[data-b="' + CSS.escape(sel.value) + '"]')){
        sel.classList.add('v12-hide');
        const more = document.createElement('button');
        more.type = 'button';
        more.className = 'v2-chip v12-more';
        more.textContent = 'ほかの本…';
        // チップの見た目は既存のものに合わせる
        const sample = picks.querySelector('[data-b]');
        if(sample) more.className = sample.className.replace(/\bon\b/, '').trim() + ' v12-more';
        more.addEventListener('click', e => {
          e.stopPropagation();
          sel.classList.remove('v12-hide');
          more.remove();
          try{ sel.showPicker ? sel.showPicker() : sel.focus(); }catch(_){ sel.focus(); }
        });
        picks.appendChild(more);
      }
    }catch(_){}
    return r;
  };
}
