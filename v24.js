/* =========================================================
   v24（2027-01-01）：UIの7つの部品と、意味のある動きだけを足す
   ・戻る操作（開いた順に閉じる）・小窓の動きと下へ引いて閉じる
   ・メニュー・パンくず・プルダウン・ラジオ・確認の小窓・本選び
   ・本棚「めくる」・ジャンル別の横並び・本の画面の折りたたみ
   ・寄る（表紙→本の画面）・横に流す・並走する読書の帯・年の暦
   ・表紙を指で傾ける・読了の瞬間・数字とグラフは一度だけ伸びる
   動きは「動きを減らす」設定のとき、ふわっと出るだけにする
========================================================= */
(function(){
const V24_KEY = 'reading-log-v24-ui';
const st24 = Object.assign({ acc: {}, folds: {}, filters: null, quoteView: 'list', calView: 'month' }, readJSON(V24_KEY, {}) || {});
const save24 = () => writeJSON(V24_KEY, st24);
const RM = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
const calm = () => RM.matches || document.documentElement.classList.contains('v24-popping');
const EASE = 'cubic-bezier(.2,.8,.2,1)';
function anim(el, frames, opt){
  if(!el || !el.animate) return null;
  if(calm()){
    // 動きを減らす：位置や大きさは変えず、うっすら出るだけ
    return opt && opt.fadeOk === false ? null : el.animate([{ opacity: .4 }, { opacity: 1 }], { duration: 160 });
  }
  return el.animate(frames, Object.assign({ duration: 220, easing: EASE }, opt));
}
const phone = document.querySelector('.phone');
const activeScreen = () => document.querySelector('.app-screen.active');
const screenIs = name => { const a = activeScreen(); return !!a && a.id === 'screen' + name; };

/* =========================================================
   1. 土台：戻る操作（開いた順に閉じる）
========================================================= */
let wk = () => window.v24wk || null;
function wkShownNow(){ const w = wk(); return !!w && !w.layer.hidden; }
function closeOverlay(ov){
  // 外側を押したのと同じ扱い（書きかけは残る）
  ov.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  if(ov.classList.contains('show')){ const x = ov.querySelector('.modal-close'); if(x) x.click(); }
  if(ov.classList.contains('show')) ov.classList.remove('show');
}
// いちばん上に開いているものと、その閉じ方
function topLayer(){
  if(drawer.classList.contains('show')) return closeDrawer;
  if(cfBox.classList.contains('show')) return () => cfAnswer(null);
  if(pickBox.classList.contains('show')) return closePicker;
  const ovs = Array.from(document.querySelectorAll('.modal-overlay.show'));
  if(ovs.length) return () => closeOverlay(ovs[ovs.length - 1]);
  const ed = $('fullscreenEditor');
  if(ed && ed.classList.contains('show')) return () => closeFullscreenEditor();
  if(wkShownNow()){
    const w = wk();
    if(!w.viewer.hidden) return () => { w.viewer.hidden = true; };
    if(w.trail.length > 1) return () => w.acts.back();
    return () => w.acts.result();
  }
  if(ui.readingOpen && activeSession) return () => closeReading();
  if(showcaseIsOpen()) return () => { const sc = $('showcase'); if(sc.classList.contains('photo-only')) sc.classList.remove('photo-only'); else closeShowcase(); };
  const act = activeScreen();
  if(!act) return null;
  if(act.id === 'screenDetail') return () => backFromDetail();
  if(act.id === 'screenForm') return () => { if(isAdding()) closeAdd(); else formBack(); };
  if(act.id === 'screenStats' && ui.tab === 'settings') return () => { ui.tab = 'summary'; renderStats(); };
  if(!/^screen(Home|List|Stats)$/.test(act.id)){
    return () => {
      const back = act.querySelector('.topbar-back, .toolbar .icon-action[title="戻る"], [data-back]');
      if(back) back.click(); else goHome();
    };
  }
  return null;
}
let guard = false, skipPop = 0, syncQ = 0;
function syncGuard(){
  syncQ = 0;
  if(skipPop) return;
  const has = !!topLayer();
  if(has && !guard){ history.pushState({ v24: Date.now() }, ''); guard = true; }
  else if(!has && guard){ guard = false; skipPop++; history.back(); }
}
function queueSync(){ if(!syncQ) syncQ = setTimeout(syncGuard, 30); }
window.addEventListener('popstate', () => {
  if(skipPop){ skipPop--; queueSync(); return; }
  guard = false;
  const close = topLayer();
  if(close){
    // iPhone の端からのスワイプで戻るときは、端末の動きと重ならないよう自前の動きを止める
    document.documentElement.classList.add('v24-popping');
    try{ close(); }catch(e){ console.warn('戻る操作で閉じられませんでした', e); }
    setTimeout(() => document.documentElement.classList.remove('v24-popping'), 380);
  }
  queueSync();
});
new MutationObserver(queueSync).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class', 'hidden'] });

/* ---------- 小窓：下へ引いて閉じる ---------- */
document.addEventListener('pointerdown', e => {
  const head = e.target.closest('.modal-overlay.show .modal-header, .v24-grab');
  if(!head || e.target.closest('button,input,select,textarea,a')) return;
  const sheetEl = head.closest('.modal-sheet, .v24-sheet, #screenForm');
  if(!sheetEl) return;
  const y0 = e.clientY;
  let dy = 0;
  const move = ev => { dy = Math.max(0, ev.clientY - y0); sheetEl.style.transform = dy ? 'translateY(' + dy + 'px)' : ''; };
  const end = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', end);
    window.removeEventListener('pointercancel', end);
    sheetEl.style.transition = 'transform .18s ' + EASE;
    sheetEl.style.transform = '';
    setTimeout(() => { sheetEl.style.transition = ''; }, 200);
    if(dy > 90){
      if(sheetEl.id === 'screenForm') closeAdd();
      else if(sheetEl.closest('#v24Pick')) closePicker();
      else if(sheetEl.closest('#v24Confirm')) cfAnswer(null);
      else { const ov = sheetEl.closest('.modal-overlay'); if(ov) closeOverlay(ov); }
    }
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);
});

/* =========================================================
   2. 部品：確認の小窓（confirm の置きかえ）
   押したボタンの処理の中で confirm が呼ばれたら、いったん止めて小窓で聞く。
   「はい」なら同じボタンをもう一度押して、今度は確認を通す
========================================================= */
const cfBox = document.createElement('div');
cfBox.id = 'v24Confirm';
cfBox.className = 'v24-layer';
cfBox.innerHTML = '<div class="v24-sheet" role="alertdialog" aria-modal="true" aria-labelledby="v24CfText"><div class="v24-grab" aria-hidden="true"></div>' +
  '<p id="v24CfText"></p><p class="v24-cf-note" id="v24CfNote"></p><div class="v24-cf-btns" id="v24CfBtns"></div></div>';
phone.appendChild(cfBox);
let cfDone = null;
function askSheet(text, note, buttons){
  return new Promise(resolve => {
    $('v24CfText').textContent = text;
    $('v24CfNote').textContent = note || '';
    $('v24CfNote').hidden = !note;
    $('v24CfBtns').innerHTML = buttons.map((b, i) => '<button type="button" class="v2-btn' + (b.kind ? ' ' + b.kind : '') + '" data-cf="' + i + '">' + esc(b.label) + '</button>').join('');
    cfDone = v => { cfDone = null; cfBox.classList.remove('show'); resolve(v); };
    cfBox.classList.add('show');
    const first = $('v24CfBtns').querySelector('.fill, .danger') || $('v24CfBtns').firstElementChild;
    if(first) setTimeout(() => first.focus({ preventScroll: true }), 30);
    cfBox.onclick = e => {
      if(e.target === cfBox){ cfDone(null); return; }
      const t = e.target.closest('[data-cf]');
      if(t) cfDone(buttons[Number(t.dataset.cf)].value);
    };
  });
}
function cfAnswer(v){ if(cfDone) cfDone(v); }
const nativeConfirm = window.confirm.bind(window);
let lastClickEl = null, inClick = false, allowMsg = null;
document.addEventListener('click', e => { lastClickEl = e.target; inClick = true; setTimeout(() => { inClick = false; }, 0); }, true);
window.confirm = function(msg){
  msg = String(msg == null ? '' : msg);
  if(allowMsg === msg){ allowMsg = null; return true; }
  const el = lastClickEl;
  if(!inClick || !el || !el.isConnected) return nativeConfirm(msg);
  lastClickEl = null;
  // 小窓の中で押したときは、上に重ねず、その場で聞く（v25）
  if(el.closest('#v2SheetBody, .modal-overlay.show')){
    askHere(el, { text: msg, buttons: /残りません/.test(msg)
      ? [{ label: '続ける', value: false }, { label: '時間を残さない', value: true, kind: 'danger' }]
      : [{ label: 'やめる', value: false }, /削除|消/.test(msg) ? { label: '削除する', value: true, kind: 'danger' } : { label: 'はい', value: true, kind: 'fill' }] }).then(ok => {
      if(!ok || !el.isConnected) return;
      allowMsg = msg;
      el.click();
      allowMsg = null;
    });
    return false;
  }
  const del = /削除|消しますか|消す/.test(msg);
  const undoable = /取り消せ|消えません|戻せ/.test(msg);
  const note = del && !undoable ? '削除すると元に戻せません。' : '';
  askSheet(msg, note, [
    { label: del ? '削除する' : /戻りますか/.test(msg) ? '戻る' : 'はい', value: true, kind: del ? 'danger' : 'fill' },
    { label: 'やめる', value: false }
  ]).then(ok => {
    if(!ok || !el.isConnected) return;
    allowMsg = msg;
    el.click();
    allowMsg = null;
  });
  return false;
};

/* =========================================================
   3. 部品：選ぶ小窓（プルダウン・本選びで共用。探す欄つき）
========================================================= */
const pickBox = document.createElement('div');
pickBox.id = 'v24Pick';
pickBox.className = 'v24-layer';
pickBox.innerHTML = '<div class="v24-sheet tall" role="dialog" aria-modal="true" aria-labelledby="v24PickTitle"><div class="v24-grab" aria-hidden="true"></div>' +
  '<div class="v24-pick-head"><b id="v24PickTitle"></b><button type="button" class="modal-close" data-pick-close aria-label="閉じる">✕</button></div>' +
  '<div class="v24-pick-search"><input class="v2-input" id="v24PickQ" type="search" placeholder="探す" autocomplete="off"></div>' +
  '<div class="v24-pick-list" id="v24PickList" role="radiogroup"></div></div>';
phone.appendChild(pickBox);
let pickCtx = null;
function openPicker(o){
  pickCtx = o;
  $('v24PickTitle').textContent = o.title;
  const q = $('v24PickQ');
  q.value = '';
  $('v24PickQ').parentElement.hidden = !o.search;
  drawPicker();
  pickBox.classList.add('show');
  const on = $('v24PickList').querySelector('[aria-checked="true"]');
  if(on) on.scrollIntoView({ block: 'center' });
}
function drawPicker(){
  const o = pickCtx;
  if(!o) return;
  const q = $('v24PickQ').value.trim().toLowerCase();
  const items = o.items.filter(it => it.head ? !q : !q || (it.label + ' ' + (it.sub || '') + ' ' + (it.kana || '')).toLowerCase().includes(q));
  $('v24PickList').innerHTML = items.length ? items.map(it => {
    if(it.head) return '<div class="v24-pick-group">' + esc(it.label) + '</div>';
    const on = String(it.v) === String(o.value);
    return '<button type="button" class="v24-radio' + (it.cover ? ' has-cover' : '') + '" role="radio" aria-checked="' + on + '" data-pv="' + esc(it.v) + '">' +
      (it.cover || '') + '<span class="t">' + esc(it.label) + (it.sub ? '<small>' + esc(it.sub) + '</small>' : '') + '</span>' +
      (it.n != null ? '<span class="n">' + it.n + '</span>' : '') + '</button>';
  }).join('') : '<div class="v24-empty">当てはまるものがありません<br><small>言葉を短くすると見つかるかもしれません</small></div>';
}
function closePicker(){ pickBox.classList.remove('show'); pickCtx = null; }
$('v24PickQ').addEventListener('input', drawPicker);
pickBox.addEventListener('click', e => {
  if(e.target === pickBox || e.target.closest('[data-pick-close]')){ closePicker(); return; }
  const t = e.target.closest('[data-pv]');
  if(!t || !pickCtx) return;
  const o = pickCtx, item = o.items.find(it => !it.head && String(it.v) === t.dataset.pv);
  closePicker();
  if(item) o.onPick(item.v);
});

/* ---------- 本選び：本の select を、表紙つき・探せる小窓に ---------- */
function bookSelect(sel){
  const opts = Array.from(sel.options).filter(o => o.value);
  return opts.length && opts.filter(o => bookById(o.value)).length >= Math.max(1, opts.length * 0.6);
}
function bookBtnHTML(sel){
  const b = bookById(sel.value);
  const empty = Array.from(sel.options).find(o => !o.value);
  return b ? coverHTML(b) + '<span class="t">' + esc(oneLine(b.title)) + '<small>' + esc(statusLabelMap[shelfStatusOf(b)] || '') + (b.author ? '・' + esc(b.author) : '') + '</small></span><i>変える</i>'
    : '<span class="t">' + esc(empty ? empty.textContent : '本を選ぶ') + '</span><i>選ぶ</i>';
}
function enhanceSelects(root){
  (root || document).querySelectorAll('select:not([data-v24])').forEach(sel => {
    if(!bookSelect(sel)) return;
    sel.dataset.v24 = '1';
    sel.classList.add('v24-hide-select');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'v24-bookpick';
    btn.innerHTML = bookBtnHTML(sel);
    sel.after(btn);
    const sync = () => { btn.innerHTML = bookBtnHTML(sel); };
    sel.addEventListener('change', sync);
    // 元の選び欄が隠れているとき（「ほかの本…」を押す前など）は、ボタンも隠す
    const vis = () => { btn.hidden = sel.hidden || sel.style.display === 'none' || sel.classList.contains('v12-hide'); };
    new MutationObserver(vis).observe(sel, { attributes: true, attributeFilter: ['style', 'hidden', 'class'] });
    vis();
    sel.showPicker = () => btn.click();   // 「ほかの本…」を押したら、こちらの小窓を開く
    btn.addEventListener('click', () => {
      const items = [], groups = { reading: '読書中', stay: 'ひと休み', tsundoku: '積読', stop: '途中でやめた', done: '読了' };
      let last = '';
      Array.from(sel.options).forEach(o => {
        const b = bookById(o.value);
        if(!b){ if(!o.value) items.push({ v: '', label: o.textContent }); return; }
        const g = shelfStatusOf(b);
        if(g !== last){ items.push({ head: true, label: groups[g] || '' }); last = g; }
        items.push({ v: b.id, label: oneLine(b.title), sub: b.author || '', cover: coverHTML(b) });
      });
      const o = { title: '本を選ぶ', search: true, items, value: sel.value, onPick: v => {
        sel.value = v;
        sel.dispatchEvent(new Event('input', { bubbles: true }));
        sel.dispatchEvent(new Event('change', { bubbles: true }));
        sync();
      } };
      // 小窓の中では、上に重ねず、その場に一覧を開く（v25）
      if(sel.closest('.modal-overlay')) pickHere(btn, o); else openPicker(o);
    });
  });
}
let enhQ = 0;
new MutationObserver(() => { if(!enhQ) enhQ = requestAnimationFrame(() => { enhQ = 0; enhanceSelects(phone); }); }).observe(phone, { childList: true, subtree: true });

/* =========================================================
   4. 部品：メニュー（ハンバーガー）
   主な操作は出さない。たまに使うもの・設定だけ
========================================================= */
const menuBtn = document.createElement('button');
menuBtn.type = 'button';
menuBtn.id = 'v24Menu';
menuBtn.setAttribute('aria-label', 'メニュー');
menuBtn.setAttribute('aria-expanded', 'false');
menuBtn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>';
phone.appendChild(menuBtn);
const drawer = document.createElement('div');
drawer.id = 'v24Drawer';
drawer.className = 'v24-drawer';
drawer.innerHTML = '<nav class="v24-dr-panel" role="dialog" aria-modal="true" aria-label="メニュー"><div class="v24-dr-head"><b>メニュー</b><button type="button" class="modal-close" data-dr-close aria-label="閉じる">✕</button></div><div id="v24DrBody"></div></nav>';
phone.appendChild(drawer);
function drawerHTML(){
  const noMemo = books.filter(b => typeof memoMissing === 'function' && memoMissing(b)).length;
  const words = glossaryAll().length;
  let nb = 0;
  try{ nb = unseenNew(); }catch(e){}
  const row = (act, icon, label, n, unit) => '<button type="button" class="v24-dr-item" data-dr="' + act + '"><span class="ic" aria-hidden="true">' + icon + '</span><span class="t">' + label + '</span>' + (n ? '<span class="n">' + n + unit + '</span>' : '') + '<i aria-hidden="true">›</i></button>';
  return '<div class="v24-dr-sec">本</div>' +
    row('nomemo', '✎', '読了で付箋がない本', noMemo, '冊') +
    row('words', '辞', '調べた言葉', words, '語') +
    row('newbooks', '新', '新刊を見る', nb, '冊') +
    '<div class="v24-dr-sec">設定</div>' +
    row('settings', '⚙', '設定', 0, '');
}
function openDrawer(){
  $('v24DrBody').innerHTML = drawerHTML();
  drawer.classList.add('show');
  menuBtn.setAttribute('aria-expanded', 'true');
  const first = drawer.querySelector('.v24-dr-item');
  if(first) setTimeout(() => first.focus({ preventScroll: true }), 30);
}
function closeDrawer(){ drawer.classList.remove('show'); menuBtn.setAttribute('aria-expanded', 'false'); }
menuBtn.addEventListener('click', openDrawer);
// 本棚では、上の帯の左（もとは隠してあった場所）に置く
const listMenu = $('menuBtn');
if(listMenu){
  listMenu.style.visibility = '';
  listMenu.removeAttribute('tabindex');
  listMenu.title = 'メニュー';
  listMenu.setAttribute('aria-label', 'メニュー');
  listMenu.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>';
  listMenu.addEventListener('click', e => { e.stopImmediatePropagation(); openDrawer(); }, true);
}
drawer.addEventListener('click', e => {
  if(e.target === drawer || e.target.closest('[data-dr-close]')){ closeDrawer(); return; }
  const t = e.target.closest('[data-dr]');
  if(!t) return;
  closeDrawer();
  const a = t.dataset.dr;
  if(a === 'nomemo'){ resetShelfFilters(); shelfNoMemo = true; goToList(); $('screenList').scrollTop = 0; }
  else if(a === 'words') openWords();
  else if(a === 'newbooks') openNewBooks();
  else if(a === 'settings') openStats('settings');
});
// 左へはらって閉じる
(function(){
  let x0 = null, dx = 0;
  const panel = drawer.querySelector('.v24-dr-panel');
  panel.addEventListener('pointerdown', e => { x0 = e.clientX; dx = 0; });
  panel.addEventListener('pointermove', e => { if(x0 == null) return; dx = Math.min(0, e.clientX - x0); if(dx < -8) panel.style.transform = 'translateX(' + dx + 'px)'; });
  const end = () => { if(x0 == null) return; x0 = null; panel.style.transform = ''; if(dx < -70) closeDrawer(); };
  panel.addEventListener('pointerup', end);
  panel.addEventListener('pointercancel', end);
})();
// 調べた言葉：本ごとの折りたたみ＋探す
function openWords(){
  const all = glossaryAll();
  const el = openSheet('調べた言葉', all.length ? '<input class="v2-input" id="v24WordQ" type="search" placeholder="言葉・本の名前で探す" autocomplete="off"><div id="v24WordList"></div>'
    : '<div class="v24-empty">まだありません<br><small>読書中に「調べる」で調べた言葉がここにたまります</small></div>');
  if(!all.length) return;
  const draw = () => {
    const q = el.querySelector('#v24WordQ').value.trim().toLowerCase();
    const byBook = new Map();
    all.filter(g => !q || (g.w + ' ' + (g.text || '') + ' ' + g.book.title).toLowerCase().includes(q)).forEach(g => {
      if(!byBook.has(g.book.id)) byBook.set(g.book.id, { b: g.book, list: [] });
      byBook.get(g.book.id).list.push(g);
    });
    const open = st24.acc.words || {};
    el.querySelector('#v24WordList').innerHTML = byBook.size ? Array.from(byBook.values()).map(x =>
      '<details class="v24-acc" data-word-book="' + esc(x.b.id) + '"' + (q || open[x.b.id] ? ' open' : '') + '><summary><span>' + esc(oneLine(x.b.title)) + '</span><small>' + x.list.length + '語</small></summary>' +
      x.list.map(g => '<div class="v24-word"><b>' + esc(g.w) + '</b><p>' + esc(g.text || '') + '</p></div>').join('') + '</details>').join('')
      : '<div class="v24-empty">当てはまる言葉がありません</div>';
  };
  el.querySelector('#v24WordQ').addEventListener('input', draw);
  el.addEventListener('toggle', e => {
    const d = e.target.closest && e.target.closest('[data-word-book]');
    if(!d || el.querySelector('#v24WordQ').value.trim()) return;
    st24.acc.words = st24.acc.words || {};
    st24.acc.words[d.dataset.wordBook] = d.open;
    save24();
  }, true);
  draw();
}
// 設定はメニューから。ふりかえりのタブは「カレンダー・まとめ・通帳」の3つに
const setTab = document.querySelector('#recTabs [data-rec="settings"]');
if(setTab) setTab.hidden = true;
const renderRecordV23 = renderRecord;
renderRecord = function(){
  renderRecordV23.apply(this, arguments);
  const isSet = ui.tab === 'settings';
  $('recTabs').style.display = isSet ? 'none' : '';
  let head = $('v24SetHead');
  if(!head){
    head = document.createElement('div');
    head.id = 'v24SetHead';
    head.className = 'v24-sethead';
    head.innerHTML = '<button type="button" class="v24-back" data-set-back aria-label="ふりかえりへ戻る">‹ ふりかえり</button><b>設定</b>';
    $('recSettings').prepend(head);
    head.addEventListener('click', e => { if(e.target.closest('[data-set-back]')){ ui.tab = 'summary'; renderStats(); } });
  }
  if(!isSet) afterRecord();
};

/* =========================================================
   5. 画面を切り替えたとき
========================================================= */
const showScreenV23 = showScreen;
let lastScreen = 'Home';
showScreen = function(name){
  const before = activeScreen();
  const r = showScreenV23.apply(this, arguments);
  phone.classList.toggle('v24-tabs', /^(Home|Stats)$/.test(name));
  if(before && before.id !== 'screen' + name) lastScreen = before.id.replace('screen', '');
  // 本を追加する小窓の下に、前の画面を見せておく
  document.querySelectorAll('.v24-under').forEach(s => s.classList.remove('v24-under'));
  const adding = name === 'Form' && isAdding();
  phone.classList.toggle('v24-addsheet', adding);
  if(adding && before && before.id !== 'screenForm') before.classList.add('v24-under');
  if(name !== 'Detail') setWhere('');
  renderMini();
  return r;
};
phone.classList.toggle('v24-tabs', /^screen(Home|Stats)$/.test((activeScreen() || {}).id || 'screenHome'));

/* =========================================================
   6. 本棚：絞り込みを覚える・プルダウン・「めくる」・ジャンル別の横並び
========================================================= */
let shelfPublisher = '';
const v2ShelfFilterV23 = v2ShelfFilter;
v2ShelfFilter = function(b){ return v2ShelfFilterV23(b) && (!shelfPublisher || b.publisher === shelfPublisher); };
const shelfBaseV23 = shelfBase;
shelfBase = function(){ const list = shelfBaseV23(); return shelfPublisher ? list.filter(b => b.publisher === shelfPublisher) : list; };
const setPickV23 = setPick;
setPick = function(f){ setPickV23(f); if(f && 'publisher' in f) shelfPublisher = f.publisher || ''; };
const pickedListV23 = pickedList;
pickedList = function(){
  const out = pickedListV23();
  if(shelfPublisher) out.push([shelfPublisher, { publisher: '' }]);
  return out;
};
const setPickV23b = setPick;
setPick = function(f){ setPickV23b(f); if(f && f.noMemo === false) shelfNoMemo = false; };
const resetV23 = resetShelfFilters;
resetShelfFilters = function(){ resetV23(); shelfPublisher = ''; shelfNoMemo = false; };
// 「すべて解除」はメモの絞り込みも外す
$('shelfPicked').addEventListener('click', e => { if(e.target.closest('[data-clear]')){ shelfPublisher = ''; shelfNoMemo = false; } }, true);

// 覚えておく（次に開いたときも同じ絞り込み）
function saveFilters(){
  st24.filters = { pick: currentPick(), status: statusFilter, author: shelfAuthor, publisher: shelfPublisher, noMemo: !!shelfNoMemo };
  save24();
}
(function restoreFilters(){
  const f = st24.filters;
  if(!f) return;
  try{
    setPick(Object.assign({}, NO_PICK, f.pick || {}));
    statusFilter = f.status || null;
    shelfAuthor = f.author || '';
    shelfPublisher = f.publisher || '';
    shelfNoMemo = !!f.noMemo;
  }catch(e){ console.warn('絞り込みを戻せませんでした', e); }
})();
// ホームを押しても絞り込みは消さない（消すのは本棚タブの押し直し・「すべて解除」）
document.addEventListener('click', e => {
  const t = e.target.closest && e.target.closest('#tabBar .tab-bar-btn[data-tab="Home"]');
  if(!t) return;
  e.stopPropagation();
  goHome();
}, true);

// 絞り込みの中身：2列のプルダウン
const DD_ALL = '__all';
function ddList(){
  const base = shelfBase(), now = currentPick();
  const count = change => { const f = Object.assign({}, now, change); return base.filter(b => matchesPick(b, f)).length; };
  const major = now.major ? findMajor(now.major) : null;
  const years = Array.from(new Set(doneList().map(b => (b.endDate || '').slice(0, 4)).filter(Boolean))).sort().reverse();
  const tally = key => { const m = new Map(); books.forEach(b => { const v = key(b); if(v) m.set(v, (m.get(v) || 0) + 1); }); return Array.from(m).sort((a, c) => c[1] - a[1] || a[0].localeCompare(c[0], 'ja')); };
  const authorsAll = new Map();
  books.forEach(b => authorsOf(b).forEach(a => authorsAll.set(a, (authorsAll.get(a) || 0) + 1)));
  const out = [
    { key: 'sort', label: '並び順', value: sortOrder, items: SORT_OPTIONS.map(o => ({ v: o[0], label: o[1] })) },
    { key: 'major', label: '大分類', value: now.major || DD_ALL, items: [{ v: DD_ALL, label: 'すべて' }].concat(categories.map(c => ({ v: c.id, label: c.label, n: count({ major: c.id, minor: null, format: null, style: null }) })).filter(i => i.n || i.v === now.major)) },
    { key: 'minor', label: '小分類', value: now.minor || DD_ALL, off: !major, offText: '先に大分類', items: major ? [{ v: DD_ALL, label: 'すべて' }].concat(major.minors.map(m => ({ v: m.id, label: m.label, n: count({ minor: m.id }) })).filter(i => i.n || i.v === now.minor)).concat([{ v: NO_MINOR, label: '小分類なし', n: count({ minor: NO_MINOR }) }]) : [] },
    { key: 'rating', label: '評価', value: now.rating || DD_ALL, items: [{ v: DD_ALL, label: 'すべて' }].concat(RATING_STEPS.map(r => ({ v: r[0], label: r[1], n: count({ rating: r[0] }) }))) },
    { key: 'year', label: '読んだ年', value: now.year || DD_ALL, off: !years.length, offText: '読了なし', items: [{ v: DD_ALL, label: 'すべて' }].concat(years.map(y => ({ v: y, label: y + '年', n: count({ year: y }) }))) },
    { key: 'publisher', label: '出版社', search: true, value: shelfPublisher || DD_ALL, items: [{ v: DD_ALL, label: 'すべて' }].concat(tally(b => b.publisher).map(p => ({ v: p[0], label: p[0], n: p[1] }))) },
    { key: 'author', label: '著者', search: true, value: shelfAuthor || DD_ALL, items: [{ v: DD_ALL, label: 'すべて' }].concat(Array.from(authorsAll).sort((a, c) => c[1] - a[1] || a[0].localeCompare(c[0], 'ja')).map(a => ({ v: a[0], label: a[0], n: a[1] }))) }
  ];
  if(major){
    const fm = FORMATS.filter(f => count({ format: f[0] })), sy = STYLES.filter(s => count({ style: s[0] }));
    if(fm.length) out.push({ key: 'format', label: '判型', value: now.format || DD_ALL, items: [{ v: DD_ALL, label: 'すべて' }].concat(fm.map(f => ({ v: f[0], label: f[1], n: count({ format: f[0] }) }))) });
    if(sy.length) out.push({ key: 'style', label: '書き方', value: now.style || DD_ALL, items: [{ v: DD_ALL, label: 'すべて' }].concat(sy.map(s => ({ v: s[0], label: s[1], n: count({ style: s[0] }) }))) });
  }
  return out;
}
renderDrill = function(){
  const dds = ddList(), base = shelfBase();
  const label = d => { const it = d.items.find(i => String(i.v) === String(d.value)); return it ? it.label : 'すべて'; };
  const picked = pickedList().length + (shelfAuthor ? 1 : 0);
  $('shelfMoreBox').innerHTML = '<div class="v24-dd-grid">' + dds.map(d =>
    '<button type="button" class="v24-dd' + (d.value !== DD_ALL && d.key !== 'sort' ? ' set' : '') + '" data-dd="' + d.key + '"' + (d.off ? ' disabled' : '') + ' aria-haspopup="dialog">' +
    '<small>' + d.label + '</small><span>' + esc(d.off ? d.offText : label(d)) + '</span><i aria-hidden="true">▾</i></button>').join('') +
    '<button type="button" class="v24-dd toggle' + (shelfNoMemo ? ' set' : '') + '" data-nomemo2 role="switch" aria-checked="' + !!shelfNoMemo + '"><small>メモ</small><span>付箋がない本だけ</span><i aria-hidden="true">' + (shelfNoMemo ? '■' : '□') + '</i></button>' +
    '</div><div class="v24-dd-foot"><button type="button" class="v2-btn" data-clear-all' + (picked ? '' : ' disabled') + '>すべて解除</button>' +
    '<button type="button" class="v2-btn fill" data-close>' + base.filter(b => matchesPick(b, currentPick())).length + '冊を見る</button></div>';
};
$('shelfMoreBox').addEventListener('click', e => {
  const t = e.target.closest('[data-dd],[data-nomemo2],[data-clear-all]');
  if(!t) return;
  e.stopPropagation();
  if(t.hasAttribute('data-nomemo2')){ shelfNoMemo = !shelfNoMemo; renderList(); return; }
  if(t.hasAttribute('data-clear-all')){ const keep = panelOpen; resetShelfFilters(); panelOpen = keep; renderList(); return; }
  const d = ddList().find(x => x.key === t.dataset.dd);
  if(!d) return;
  openPicker({ title: d.label, search: !!d.search, items: d.items, value: d.value, onPick: v => {
    const all = String(v) === DD_ALL, next = currentPick();
    if(d.key === 'sort'){ sortOrder = v; saveSortOrder(); }
    else if(d.key === 'publisher') shelfPublisher = all ? '' : v;
    else if(d.key === 'author') shelfAuthor = all ? '' : v;
    else {
      next[d.key] = all ? NO_PICK[d.key] : v;
      if(d.key === 'major') next.minor = next.format = next.style = null;
      setPick(next);
    }
    renderList();
  } });
}, true);

const renderListV23 = renderList;
renderList = function(){
  renderListV23.apply(this, arguments);
  try{ afterList(); }catch(e){ console.warn(e); }
  saveFilters();
};
function afterList(){
  // 表紙・背表紙・めくる の切り替え
  const view = document.querySelector('#v20Bar .v20-view');
  if(view && !view.querySelector('[data-view="flip"]')){
    view.insertAdjacentHTML('beforeend', '<button type="button" data-view="flip">めくる</button>');
  }
  if(view){
    const v = settings.shelfView === 'spine' ? 'spine' : settings.shelfView === 'flip' ? 'flip' : 'cover';
    view.setAttribute('role', 'radiogroup');
    view.querySelectorAll('[data-view]').forEach(b => { const on = b.dataset.view === v; b.classList.toggle('on', on); b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', on); });
  }
  // いまの絞り込みの要約（いつも見える）
  let sumEl = $('v24ShelfSum');
  const parts = [statusFilter ? statusLabelMap[statusFilter] : ''].concat(pickedList().map(p => p[0]), shelfAuthor ? ['著者：' + shelfAuthor] : []).filter(Boolean);
  if(!sumEl){ sumEl = document.createElement('div'); sumEl.id = 'v24ShelfSum'; sumEl.className = 'v24-shelfsum'; $('shelfPicked').before(sumEl); }
  sumEl.hidden = !parts.length || !panelOpen;   // 閉じているときは札（×つき）が要約になる
  sumEl.textContent = parts.length ? '絞り込み中：' + parts.join('・') : '';
}
const drawShelvesV23 = drawShelves;
drawShelves = function(list){
  if(!selectMode && settings.shelfView === 'flip') return drawFlip(list);
  if(!selectMode && sortOrder === 'genre' && settings.shelfView !== 'spine' && !majorFilter) return drawGenreRows(list);
  return drawShelvesV23(list);
};
function cardHTML(b){
  const r = ratingOf(b);
  return '<button type="button" class="v24-card" data-v24-open="' + esc(b.id) + '" aria-label="' + esc(oneLine(b.title)) + '">' +
    '<span class="cv">' + coverHTML(b) + '</span><span class="t">' + esc(oneLine(b.title)) + '</span>' +
    '<span class="s">' + esc(b.author || '') + '</span><span class="m">' + esc(statusLabelMap[shelfStatusOf(b)] || '') + (r ? '・★' + r : '') + (waitsMemo(b) ? ' <em class="v25-todo">メモ待ち</em>' : memoMissing(b) ? ' <em class="v25-todo">付箋なし</em>' : '') + '</span></button>';
}
function carouselHTML(cards, label){
  return '<div class="v24-car" role="region" aria-roledescription="カルーセル" aria-label="' + esc(label) + '"><div class="v24-car-track" tabindex="0">' + cards.join('') + '</div>' +
    '<div class="v24-car-foot"><span class="v24-dots" aria-hidden="true"></span><b class="v24-count" aria-live="polite">1 / ' + cards.length + '</b></div></div>';
}
function setupCarousel(box){
  if(!box || box.dataset.car) return;
  box.dataset.car = '1';
  const track = box.querySelector('.v24-car-track, .hl-row, .memo-grid');
  const dots = box.querySelector('.v24-dots'), countEl = box.querySelector('.v24-count');
  if(!track) return;
  const items = () => Array.from(track.children).filter(x => x.offsetParent !== null || x.getClientRects().length);
  const n = items().length;
  const D = Math.min(n, 7);
  if(dots) dots.innerHTML = n > 1 ? Array.from({ length: D }, () => '<i></i>').join('') : '';
  const upd = () => {
    const list = items();
    if(!list.length) return;
    const left = track.scrollLeft + 2;
    let i = list.findIndex(x => x.offsetLeft - list[0].offsetLeft + x.offsetWidth / 2 > left);
    if(track.scrollLeft + track.clientWidth >= track.scrollWidth - 4) i = list.length - 1;
    if(i < 0) i = 0;
    if(countEl) countEl.textContent = (i + 1) + ' / ' + list.length;
    if(dots){
      const on = list.length > 1 ? Math.round(i / (list.length - 1) * (D - 1)) : 0;
      dots.querySelectorAll('i').forEach((d, k) => d.classList.toggle('on', k === on));
    }
  };
  let q = 0;
  track.addEventListener('scroll', () => { if(!q) q = requestAnimationFrame(() => { q = 0; upd(); }); }, { passive: true });
  upd();
}
function drawFlip(list){
  const wrap = $('shelfWrap');
  wrap.innerHTML = carouselHTML(list.map(cardHTML), '本棚をめくる');
  wrap.firstElementChild.classList.add('big');
  setupCarousel(wrap.firstElementChild);
}
function drawGenreRows(list){
  const wrap = $('shelfWrap');
  const rows = new Map();
  list.forEach(b => {
    const i = categories.findIndex(c => c.id === b.majorCategory);
    const k = i >= 0 ? categories[i].id : '';
    if(!rows.has(k)) rows.set(k, { i: i >= 0 ? i : 999, c: i >= 0 ? categories[i] : null, list: [] });
    rows.get(k).list.push(b);
  });
  wrap.innerHTML = Array.from(rows.values()).sort((a, c) => a.i - c.i).map(r =>
    '<section class="v24-grow" style="--g:' + genreColor(r.c ? r.c.id : '') + '">' +
    (r.c ? '<button type="button" class="v24-grow-h" data-genre-all="' + esc(r.c.id) + '"><i></i><b>' + esc(r.c.label) + '</b><small>' + r.list.length + '冊</small><span>すべて ›</span></button>'
      : '<div class="v24-grow-h"><i></i><b>分類なし</b><small>' + r.list.length + '冊</small></div>') +
    carouselHTML(r.list.map(cardHTML), (r.c ? r.c.label : '分類なし') + 'の本') + '</section>').join('');
  wrap.querySelectorAll('.v24-car').forEach(setupCarousel);
}
$('shelfWrap').addEventListener('click', e => {
  const g = e.target.closest('[data-genre-all]');
  if(g){ e.stopPropagation(); setPick(Object.assign(currentPick(), { major: g.dataset.genreAll, minor: null, format: null, style: null })); renderList(); $('screenList').scrollTop = 0; }
});
// 表紙の札（めくる・横並び・本の画面の下の列）から本を開く
document.addEventListener('click', e => {
  const c = e.target.closest && e.target.closest('[data-v24-open]');
  if(c){ e.stopPropagation(); openDetail(c.dataset.v24Open); }
});

/* =========================================================
   7. 本の画面：パンくず・折りたたみ・状態のラジオ・引用の見せ方・下の列
========================================================= */
const crumb = document.createElement('nav');
crumb.className = 'v24-crumb';
crumb.setAttribute('aria-label', '現在地');
$('detailToolbar').after(crumb);
function drawCrumb(b){
  const major = b.majorCategory ? findMajor(b.majorCategory) : null;
  const minorId = (b.minorCategories || [])[0];
  const minor = major && minorId ? findMinor(major.id, minorId) : null;
  crumb.innerHTML = '<ol><li><button type="button" data-crumb-go="all">本棚</button></li>' +
    (major ? '<li><button type="button" data-crumb-go="major">' + esc(major.label) + '</button></li>' : '') +
    (minor ? '<li><button type="button" data-crumb-go="minor">' + esc(minor.label) + '</button></li>' : '') +
    '<li aria-current="page"><span>' + esc(oneLine(b.title)) + '</span></li></ol>';
}
crumb.addEventListener('click', e => {
  const t = e.target.closest('[data-crumb-go]');
  const b = bookById(currentDetailId);
  if(!t || !b) return;
  resetShelfFilters();
  const lv = t.dataset.crumbGo;
  if(lv !== 'all' && b.majorCategory) setPick(Object.assign({}, NO_PICK, { major: b.majorCategory, minor: lv === 'minor' ? (b.minorCategories || [])[0] || null : null }));
  goToList();
  $('screenList').scrollTop = 0;
});
// 上の帯に「書名 › いまの区切り」
function setWhere(text){
  const t = $('detailToolbarTitle');
  if(!t) return;
  let w = t.querySelector('.v24-where');
  if(!text){ if(w) w.remove(); return; }
  if(!w){ w = document.createElement('small'); w.className = 'v24-where'; t.appendChild(w); }
  if(w.textContent !== '› ' + text) w.textContent = '› ' + text;
}
let whereQ = 0;
$('screenDetail').addEventListener('scroll', () => {
  if(whereQ) return;
  whereQ = requestAnimationFrame(() => {
    whereQ = 0;
    const top = $('detailToolbar').getBoundingClientRect().bottom + 4;
    let name = '';
    $('detailBody').querySelectorAll('.v24-acc > summary, .d-fold[open] > summary').forEach(s => {
      if(s.getBoundingClientRect().top < top) name = (s.querySelector('span') || s).textContent.trim();
    });
    setWhere(name);
  });
}, { passive: true });

// 折りたたみ：どの区切りも開け閉めでき、開いた状態は覚える
const ACC_OPEN_DEFAULT = /引用|感想|評価/;
function accSummary(label, note){ return '<summary><span>' + esc(label) + '</span>' + (note ? '<small>' + esc(note) + '</small>' : '') + '</summary>'; }
function foldDetail(){
  const body = $('detailBody');
  const kids = Array.from(body.children);
  for(let i = 0; i < kids.length; i++){
    const el = kids[i];
    if(el.classList.contains('d-stats') || el.classList.contains('v24-acc') || el.classList.contains('v24-rel')) continue;
    let key = '', label = '', note = '';
    const items = [el];
    if(el.classList.contains('memo-toolbar')){
      key = 'quotes'; label = '引用・セリフ';
      const sub = el.querySelector('.section-label .sub');
      note = sub ? sub.textContent.trim() + '件' : '';
      while(kids[i + 1] && !kids[i + 1].classList.contains('info-card') && !kids[i + 1].classList.contains('v2-sec') && !kids[i + 1].id) items.push(kids[++i]);
    } else if(el.classList.contains('spec-card')){ key = 'spec'; label = '分類・期間'; }
    else if(el.classList.contains('synopsis-card')){ key = 'synopsis'; label = 'あらすじ'; }
    else if(el.classList.contains('info-card')){
      const labs = Array.from(el.querySelectorAll('.ic-label'));
      if(!labs.length) continue;
      label = (labs[0].childNodes[0] && labs[0].childNodes[0].nodeType === 3 ? labs[0].childNodes[0].textContent : labs[0].textContent).trim();
      if(labs.length > 1) label = labs.map(l => l.textContent.trim().replace(/\d.*$/, '')).filter(Boolean).slice(0, 2).join('・');
      key = label;
      const n = el.querySelectorAll('.character-card, .story-card, .impression-entry').length;
      if(n) note = n + '件';
      if(labs.length === 1) el.classList.add('v24-one-label');
    } else if(el.classList.contains('v2-sec') && el.querySelector('h2')){
      // 「メモ 3」など、見出し＋中身
      label = el.querySelector('h2').textContent.replace(/\s*\d+$/, '').trim();
      note = (el.querySelector('h2').textContent.match(/\d+$/) || [''])[0];
      note = note ? note + '件' : '';
      key = 'sec:' + label;
      if(kids[i + 1] && !kids[i + 1].classList.contains('info-card') && !kids[i + 1].classList.contains('v2-sec')) items.push(kids[++i]);
      el.classList.add('v24-hide');
    } else continue;
    if(!key) continue;
    const saved = st24.acc[key];
    const open = saved == null ? ACC_OPEN_DEFAULT.test(label) : saved;
    const d = document.createElement('details');
    d.className = 'v24-acc';
    d.dataset.acc = key;
    if(open) d.open = true;
    d.innerHTML = accSummary(label, note);
    el.before(d);
    items.forEach(x => d.appendChild(x));
  }
}
$('detailBody').addEventListener('toggle', e => {
  const d = e.target;
  if(!d || !d.classList) return;
  if(d.classList.contains('v24-acc') && d.dataset.acc){
    if(d.dataset.temp){ delete d.dataset.temp; return; }   // 検索で開いたときは覚えない
    st24.acc[d.dataset.acc] = d.open;
    save24();
  }
  if(d.dataset && d.dataset.fold) save24();   // ui.folds は st24.folds と同じもの
  if(d.open) tilt(d);
}, true);
ui.folds = st24.folds;
// 開いた中身を、少し上から降ろす（Tilt）
function tilt(d){
  Array.from(d.children).forEach(c => { if(c.tagName !== 'SUMMARY') anim(c, [{ opacity: 0, transform: 'translateY(-6px)' }, { opacity: 1, transform: 'none' }], { duration: 220 }); });
}
// 検索で飛んだ先が閉じた区切りの中なら、その場だけ開く
new MutationObserver(list => {
  list.forEach(m => {
    const el = m.target;
    if(!el.classList || !el.classList.contains('find-focus')) return;
    const d = el.closest('details:not([open])');
    if(!d) return;
    d.dataset.temp = '1';
    d.open = true;
    setTimeout(() => el.scrollIntoView({ block: 'center' }), 0);
  });
}).observe($('detailBody'), { subtree: true, attributes: true, attributeFilter: ['class'] });

// 引用の「一覧／カード」
function quoteToggle(){
  const head = $('detailBody').querySelector('.memo-toolbar .memo-head');
  const grid = $('detailBody').querySelector('.memo-grid');
  if(!head || !grid || head.querySelector('.v24-qv')) return;
  const card = st24.quoteView === 'card';
  head.insertAdjacentHTML('beforeend', '<div class="seg v24-qv" role="radiogroup" aria-label="引用の見せ方"><button type="button" role="radio" class="seg-btn' + (card ? '' : ' active') + '" aria-checked="' + !card + '" data-qv="list">一覧</button><button type="button" role="radio" class="seg-btn' + (card ? ' active' : '') + '" aria-checked="' + card + '" data-qv="card">カード</button></div>');
  if(card && grid.children.length > 1){
    const box = document.createElement('div');
    box.className = 'v24-car v24-qcar';
    grid.before(box);
    box.appendChild(grid);
    grid.classList.add('v24-car-track');
    box.insertAdjacentHTML('beforeend', '<div class="v24-car-foot"><span class="v24-dots" aria-hidden="true"></span><b class="v24-count" aria-live="polite"></b></div>');
    setupCarousel(box);
  }
}
$('detailBody').addEventListener('click', e => {
  const t = e.target.closest('[data-qv]');
  if(!t) return;
  e.stopPropagation();
  st24.quoteView = t.dataset.qv;
  save24();
  const b = bookById(currentDetailId);
  if(b){ const y = $('screenDetail').scrollTop; renderDetailBody(b); $('screenDetail').scrollTop = y; }
}, true);

// いちばん下：同じ著者・同じ分類の本（無ければ出さない）
function relatedHTML(b){
  const authors = authorsOf(b);
  const same = books.filter(x => x.id !== b.id && authorsOf(x).some(a => authors.includes(a))).slice(0, 12);
  const sameIds = new Set(same.map(x => x.id));
  const cat = b.majorCategory ? books.filter(x => x.id !== b.id && !sameIds.has(x.id) && x.majorCategory === b.majorCategory)
    .sort((a, c) => ((c.minorCategories || []).some(m => (b.minorCategories || []).includes(m))) - ((a.minorCategories || []).some(m => (b.minorCategories || []).includes(m))) || sortTimeOf(c) - sortTimeOf(a)).slice(0, 12) : [];
  const major = b.majorCategory ? findMajor(b.majorCategory) : null;
  const row = (title, sub, list) => list.length ? '<section class="v24-rel"><div class="v24-rel-h"><b>' + title + '</b><small>' + esc(sub) + '</small></div>' + carouselHTML(list.map(cardHTML), title) + '</section>' : '';
  return row('同じ著者の本', authors.join('・') + '・' + same.length + '冊', same) + row('同じ分類の本', (major ? major.label : '') + '・' + cat.length + '冊', cat);
}
const renderDetailBodyV23 = renderDetailBody;
renderDetailBody = function(b){
  renderDetailBodyV23.apply(this, arguments);
  try{
    foldDetail();
    quoteToggle();
    $('detailBody').insertAdjacentHTML('beforeend', relatedHTML(b));
    $('detailBody').querySelectorAll('.v24-rel .v24-car').forEach(setupCarousel);
    drawCrumb(b);
  }catch(e){ console.warn('v24 本の画面', e); }
};
// 状態を変える：ラジオで1つ選ぶ
const STATUS_CHOICES = [['reading', '読書中'], ['tsundoku', '積読'], ['done', '読了'], ['stay', 'ひと休み'], ['stop', '途中でやめた']];
const chip = $('detailStatusChip');
chip.setAttribute('role', 'button');
chip.setAttribute('tabindex', '0');
chip.setAttribute('aria-label', '状態を変える');
function openStatusSheet(){
  const b = bookById(currentDetailId);
  if(!b) return;
  const now = shelfStatusOf(b);
  const el = openSheet('状態を変える', '<div class="v24-radios" role="radiogroup" aria-label="状態">' + STATUS_CHOICES.map(s =>
    '<button type="button" class="v24-radio" role="radio" aria-checked="' + (now === s[0]) + '" data-st24="' + s[0] + '"><span class="t">' + s[1] + '</span></button>').join('') + '</div>');
  el.onclick = e => {
    const t = e.target.closest('[data-st24]');
    if(!t) return;
    const v = t.dataset.st24, id = b.id;
    if(v === now){ closeSheet(); return; }
    closeSheet();
    if(v === 'reading') makeReading(id);
    else if(v === 'done'){ markDone(id); refreshActive(); }
    else if(v === 'stop') openStopSheet(id);
    else { updateBook(id, (p, bk) => { bk.status = v; }); refreshActive(); showToast('「' + statusLabelMap[v] + '」にしました'); }
  };
}
chip.addEventListener('click', openStatusSheet);
chip.addEventListener('keydown', e => { if(e.key === 'Enter' || e.key === ' '){ e.preventDefault(); openStatusSheet(); } });
// 状態が変わったら、札をそっと入れ替える
const syncChromeV23 = v2SyncDetailChrome;
v2SyncDetailChrome = function(b){
  const before = chip.textContent;
  syncChromeV23.apply(this, arguments);
  if(before && before !== chip.textContent) anim(chip, [{ opacity: 0, transform: 'scale(.85)' }, { opacity: 1, transform: 'none' }], { duration: 220 });
};

/* =========================================================
   8. 本を追加：大きな下からの小窓（探す→選ぶ→今読む/積読→登録）
========================================================= */
const isAdding = () => $('screenForm').classList.contains('v20-add') && screenIs('Form');
const addBack = document.createElement('div');
addBack.id = 'v24AddBack';
addBack.setAttribute('aria-hidden', 'true');
phone.appendChild(addBack);
addBack.addEventListener('click', () => closeAdd());
$('screenForm').insertAdjacentHTML('afterbegin', '<div class="v24-grab v24-add-grab" aria-hidden="true"></div>');
let keptAdd = false, addFrom = 'List';
async function closeAdd(){
  const typed = $('titleInput').value.trim();
  if(!typed){ keptAdd = false; leaveAdd(); return; }
  const v = await askHere($('screenForm').querySelector('.v24-add-grab'), { top: true, text: '『' + oneLine(typed) + '』が書きかけです。残すと、次に「本を追加」を開いたときに続きから書けます。', buttons: [
    { label: '続ける', value: null }, { label: '捨てる', value: 'drop', kind: 'danger' }, { label: '残す', value: 'keep', kind: 'fill' }] });
  if(!isAdding()) return;
  if(v === 'keep'){ keptAdd = true; backTo(addFrom); showToast('書きかけを残しました'); }
  else if(v === 'drop'){ keptAdd = false; leaveAdd(); }
}
function leaveAdd(){
  const from = addFrom;
  $('titleInput').value = '';
  formBack();   // 題名が空なので確認なしで閉じる
  if(from !== 'List') backTo(from);
}
function backTo(name){ if(name === 'Home') goHome(); else if(name === 'Stats') openStats(); else if(name === 'Detail' && currentDetailId) openDetail(currentDetailId); else goToList(); }
const openFormNewV23 = openFormNew;
openFormNew = function(){
  const from = (activeScreen() || {}).id;
  addFrom = from ? from.replace('screen', '') : 'List';
  if(addFrom === 'Form') addFrom = 'List';
  if(keptAdd && $('screenForm').classList.contains('v20-add') && $('titleInput').value.trim()){
    keptAdd = false;
    v20Adding = true;
    showScreen('Form');
    showToast('書きかけを戻しました');
    return;
  }
  keptAdd = false;
  const r = openFormNewV23.apply(this, arguments);
  // v20 が「追加」の印を付けるのは画面を出したあとなので、ここで小窓の形にする
  phone.classList.add('v24-addsheet');
  const under = $('screen' + addFrom);
  if(under && under.id !== 'screenForm') under.classList.add('v24-under');
  return r;
};
const openFormEditV23 = openFormEdit;
openFormEdit = function(){ keptAdd = false; return openFormEditV23.apply(this, arguments); };
// 追加中の「戻る」は、残す／捨てるを聞く
document.addEventListener('click', e => {
  const t = e.target.closest && e.target.closest('#screenForm .topbar-back');
  if(!t || !isAdding()) return;
  e.stopPropagation();
  e.preventDefault();
  closeAdd();
}, true);

/* =========================================================
   9. 調べもの：記事のパンくず・寄る動き
========================================================= */
function drawWkCrumb(){
  const w = wk();
  if(!w) return;
  let nav = w.layer.querySelector('.v24-wkcrumb');
  if(!nav){
    nav = document.createElement('nav');
    nav.className = 'v24-wkcrumb';
    nav.setAttribute('aria-label', '現在地');
    w.layer.querySelector('.wk-scroll').prepend(nav);
    nav.addEventListener('click', e => {
      const t = e.target.closest('[data-wkc]');
      if(!t) return;
      const v = t.dataset.wkc;
      if(v === 'book') w.acts.read();
      else if(v === 'res') w.acts.result();
      else { const i = Number(v); if(i < w.trail.length - 1){ w.trail = w.trail.slice(0, i + 1); w.show(); } }
    });
  }
  const trail = w.trail;
  const b = activeSession ? bookById(activeSession.bookId) : null;
  const li = (v, text, cur) => '<li' + (cur ? ' aria-current="page"' : '') + '>' + (cur ? '<span>' + esc(text) + '</span>' : '<button type="button" data-wkc="' + v + '">' + esc(text) + '</button>') + '</li>';
  let html = li('book', b ? oneLine(b.title) : '本', false) + li('res', '調べた言葉', false);
  trail.forEach((e, i) => {
    if(trail.length > 4 && i > 0 && i < trail.length - 2){ if(i === 1) html += '<li class="gap"><span>…</span></li>'; return; }
    html += li(i, e.t, i === trail.length - 1);
  });
  nav.innerHTML = '<ol>' + html + '</ol>';
  const cur = nav.querySelector('[aria-current]');
  if(cur) nav.scrollLeft = nav.scrollWidth;
}
let wkFrom = null;
document.addEventListener('click', e => {
  const t = e.target.closest && e.target.closest('[data-wk], [data-wkact="wiki"], .lk-wiki, button');
  if(!t || !/ウィキペディア|data-wk/.test(t.textContent + (t.dataset.wk != null ? 'data-wk' : ''))) return;
  wkFrom = { r: t.getBoundingClientRect(), at: Date.now() };
}, true);
(function watchWk(){
  const w = wk();
  if(!w){ setTimeout(watchWk, 500); return; }
  let wasHidden = w.layer.hidden;
  new MutationObserver(() => {
    drawWkCrumb();
    const h = w.layer.hidden;
    if(wasHidden && !h && wkFrom && Date.now() - wkFrom.at < 800){
      const title = w.layer.querySelector('.wk-title');
      if(title) flyFrom(title, wkFrom.r);
    }
    if(h !== wasHidden) renderMini();
    wasHidden = h;
    wkFrom = null;
  }).observe(w.paper, { childList: true });
  new MutationObserver(() => { if(w.layer.hidden !== wasHidden){ wasHidden = w.layer.hidden; renderMini(); } }).observe(w.layer, { attributes: true, attributeFilter: ['hidden'] });
})();
// 元の場所から、いまの場所へ寄る（FLIP）
function flyFrom(el, from){
  const to = el.getBoundingClientRect();
  if(!to.width || !from.width) return;
  const dx = from.left - to.left, dy = from.top - to.top, s = Math.max(.35, Math.min(1.6, from.width / to.width));
  anim(el, [{ transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + s + ')', transformOrigin: 'left top', opacity: .6 }, { transform: 'none', transformOrigin: 'left top', opacity: 1 }], { duration: 280 });
}

/* =========================================================
   10. 寄る（Dolly In）：表紙 → 本の画面の表紙。戻るときは逆に
========================================================= */
let coverFrom = null;
document.addEventListener('click', e => {
  const host = e.target.closest && e.target.closest('.book-card, .v24-card, [data-open], [data-open-book], .v20-spine, .home-book, .day-covers button');
  if(!host) return;
  const cv = host.querySelector('.book-cover, .v2-cover, img') || host;
  coverFrom = { r: cv.getBoundingClientRect(), el: cv, at: Date.now() };
}, true);
function ghostOf(srcEl, r){
  const g = srcEl.cloneNode(true);
  g.classList.add('v24-ghost');
  Object.assign(g.style, { position: 'fixed', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', margin: 0, zIndex: 60, pointerEvents: 'none', transformOrigin: 'left top' });
  document.body.appendChild(g);
  return g;
}
function flight(srcEl, from, toEl){
  if(calm() || !srcEl || !toEl) return;
  const to = toEl.getBoundingClientRect();
  if(!to.width || !from.width || to.top > innerHeight || to.bottom < 0) return;
  const g = ghostOf(srcEl, from);
  const sx = to.width / from.width, sy = to.height / from.height;
  toEl.style.opacity = '0';
  const a = g.animate([{ transform: 'none' }, { transform: 'translate(' + (to.left - from.left) + 'px,' + (to.top - from.top) + 'px) scale(' + sx + ',' + sy + ')' }], { duration: 280, easing: EASE });
  const done = () => { g.remove(); toEl.style.opacity = ''; };
  a.onfinish = done; a.oncancel = done;
  setTimeout(done, 450);
}
const openDetailV23 = openDetail;
openDetail = function(id){
  const src = coverFrom && Date.now() - coverFrom.at < 600 ? coverFrom : null;
  coverFrom = null;
  const r = openDetailV23.apply(this, arguments);
  if(src && screenIs('Detail')){
    $('screenDetail').scrollTop = 0;
    flight(src.el, src.r, $('detailCover'));
  }
  return r;
};
const backFromDetailV23 = backFromDetail;
backFromDetail = function(){
  const cv = $('detailCover'), id = currentDetailId;
  const r0 = cv ? cv.getBoundingClientRect() : null;
  const r = backFromDetailV23.apply(this, arguments);
  if(r0 && r0.bottom > 0 && id){
    requestAnimationFrame(() => {
      const card = document.querySelector('.app-screen.active [data-book-id="' + CSS.escape(id) + '"] .book-cover, .app-screen.active [data-v24-open="' + CSS.escape(id) + '"] .v2-cover');
      if(card) flight(cv, r0, card);
    });
  }
  return r;
};

/* =========================================================
   11. 並走（Tracking）：読書中の帯に「96/257ページ・37%」と細い進み線。
       本の画面・記事の画面でもついてくる
========================================================= */
const renderMiniV23 = renderMini;
renderMini = function(){
  renderMiniV23.apply(this, arguments);
  const el = $('miniReading');
  const act = activeScreen();
  const onDetail = !!act && act.id === 'screenDetail';
  const onWk = wkShownNow();
  const extra = !!activeSession && !selectMode && (onWk || (onDetail && !ui.readingOpen));
  if(extra && !el.classList.contains('show')){
    // 本体はタブの画面でしか出さないので、同じ中身をここで描く
    el.classList.add('show');
    phone.classList.add('has-mini');
    el.innerHTML = miniInner();
  }
  el.classList.toggle('v24-over', extra);
  phone.classList.toggle('v24-mini-detail', extra && onDetail && !onWk);
  phone.classList.toggle('v24-mini-wk', extra && onWk);
  if(!el.classList.contains('show') || !activeSession) return;
  const b = bookById(activeSession.bookId);
  const total = b ? plusOf(b).totalPages : 0, cur = b ? currentPageOf(b) : 0;
  const t = el.querySelector('.t');
  if(t && settings.showPages && total && cur){
    const pct = Math.max(0, Math.min(100, Math.round(cur / total * 100)));
    t.insertAdjacentHTML('beforeend', '<small class="v24-pg">' + cur + '/' + total + 'ページ・' + pct + '%</small>');
    el.insertAdjacentHTML('beforeend', '<span class="v24-pgline" aria-hidden="true"><i style="width:' + pct + '%"></i></span>');
  }
};
function miniInner(){
  const b = bookById(activeSession.bookId);
  const looking = !!activeSession.lookingAt;
  const kind = kindOf(activeSession);
  const state = !activeSession.start ? '開始前' : looking ? '調べもの中' : kind === 'lookup' ? '調べもの・一時停止中' : kind === 'memo' ? 'メモ' + (activeSession.pausedAt ? '・一時停止中' : '中') : (activeSession.parent ? 'ちょい読み' : '') + (activeSession.pausedAt ? '一時停止中' : activeSession.parent ? '中' : '読書中');
  return coverHTML(b) + '<span class="t">' + state + '・' + esc(b ? oneLine(b.title) : '') +
    '<b id="miniTime">' + (settings.showTime ? clockText(looking || kind === 'lookup' ? lookupMsOf(activeSession) : elapsedOf(activeSession)) : '') + '</b></span><button type="button" class="v2-btn small">開く</button>';
}
$('miniReading').addEventListener('click', e => {
  if(wkShownNow()){ e.stopImmediatePropagation(); wk().hide(); openReading(); }
}, true);

/* =========================================================
   12. 表紙を指で傾ける（Orbit）：大きな表紙だけ。最大14°、離すと戻る
========================================================= */
(function(){
  const cover = $('scCover');
  if(!cover) return;
  let x0 = null, y0 = 0, mouse = false;
  cover.addEventListener('pointerdown', e => { if(calm()) return; x0 = e.clientX; y0 = e.clientY; mouse = e.pointerType === 'mouse'; cover.style.transition = 'none'; });
  cover.addEventListener('pointermove', e => {
    if(x0 == null) return;
    const ry = Math.max(-14, Math.min(14, (e.clientX - x0) / 6));
    const rx = mouse ? Math.max(-14, Math.min(14, -(e.clientY - y0) / 6)) : 0;
    cover.style.transform = 'perspective(700px) rotateY(' + ry + 'deg) rotateX(' + rx + 'deg)';
  });
  const end = () => { if(x0 == null) return; x0 = null; cover.style.transition = 'transform .45s cubic-bezier(.3,1.5,.5,1)'; cover.style.transform = ''; };
  cover.addEventListener('pointerup', end);
  cover.addEventListener('pointercancel', end);
  cover.addEventListener('pointerleave', end);
})();

/* =========================================================
   13. 読了の瞬間（Dolly Zoom＋動く文字）：1回だけ0.7秒。ボタンはすぐ押せる
========================================================= */
const playedDone = new Set();
const openDoneSheetV23 = openDoneSheet;
openDoneSheet = function(bookId){
  const r = openDoneSheetV23.apply(this, arguments);
  const b = bookById(bookId);
  const el = $('v2SheetBody');
  if(!b || !el || playedDone.has(bookId) || b.endDate !== todayStr()) return r;
  playedDone.add(bookId);
  const year = todayStr().slice(0, 4);
  const n = doneList().filter(x => (x.endDate || '').startsWith(year)).length;
  const spines = doneList().filter(x => x.id !== b.id).slice(-14).map(x => '<i style="background:' + genreColor(x.majorCategory) + ';height:' + (70 + (x.title.length * 7) % 30) + '%"></i>').join('');
  const text = '読み終えました';
  el.insertAdjacentHTML('afterbegin', '<div class="v24-fin"><div class="v24-fin-shelf" aria-hidden="true">' + spines + '</div><div class="v24-fin-cover">' + coverHTML(b) + '</div>' +
    '<div class="v24-fin-txt"><b class="v24-kt" aria-label="' + text + '">' + Array.from(text).map((c, i) => '<span style="--i:' + i + '" aria-hidden="true">' + c + '</span>').join('') + '</b><small>今年 ' + n + ' 冊目</small></div></div>');
  const fin = el.querySelector('.v24-fin');
  anim(fin.querySelector('.v24-fin-cover'), [{ transform: 'scale(.82)' }, { transform: 'scale(1)' }], { duration: 700 });
  anim(fin.querySelector('.v24-fin-shelf'), [{ transform: 'scale(1.35)', opacity: .9 }, { transform: 'scale(1)', opacity: .55 }], { duration: 700, fadeOk: false });
  fin.querySelectorAll('.v24-kt span').forEach((s, i) => anim(s, [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 260, delay: 160 + i * 55, fill: 'backwards', fadeOk: false }));
  return r;
};

/* =========================================================
   14. ふりかえり：タブを横に流す・年の暦・数字とグラフは一度だけ・ハイライト・足あと
========================================================= */
const TAB_ORDER = ['calendar', 'summary', 'bank'];
let prevTab = ui.tab;
$('recTabs').addEventListener('click', e => {
  const t = e.target.closest('[data-rec]');
  if(!t) return;
  const dir = TAB_ORDER.indexOf(ui.tab) - TAB_ORDER.indexOf(prevTab);
  if(dir) anim($('recBody'), [{ transform: 'translateX(' + (dir > 0 ? 28 : -28) + 'px)', opacity: .3 }, { transform: 'none', opacity: 1 }], { duration: 280 });
  prevTab = ui.tab;
});
$('recBody').addEventListener('click', e => {
  const c = e.target.closest('[data-cal]');
  if(c){
    const dir = Number(c.dataset.cal);
    Array.from($('recBody').children).slice(1).forEach(x => anim(x, [{ transform: 'translateX(' + (dir > 0 ? 28 : -28) + 'px)', opacity: .3 }, { transform: 'none', opacity: 1 }], { duration: 280 }));
  }
});
// 年の暦（Crane）：12か月を見渡して、押した月へ降りていく
const calendarHTMLV23 = calendarHTML;
calendarHTML = function(){
  const seg = '<div class="v2-seg v24-calseg" role="radiogroup" aria-label="暦の広さ"><button type="button" role="radio" data-calv="month" aria-checked="' + (st24.calView !== 'year') + '" class="' + (st24.calView !== 'year' ? 'on' : '') + '">月</button><button type="button" role="radio" data-calv="year" aria-checked="' + (st24.calView === 'year') + '" class="' + (st24.calView === 'year' ? 'on' : '') + '">年</button></div>';
  if(st24.calView !== 'year') return seg + calendarHTMLV23.apply(this, arguments);
  const y = Number(ui.calMonth.slice(0, 4));
  const thisYm = todayStr().slice(0, 7);
  let html = seg + '<div class="v2-nav"><button type="button" data-caly="-1" aria-label="前の年">‹</button><b>' + y + '年</b><button type="button" data-caly="1" aria-label="次の年"' + (y >= Number(thisYm.slice(0, 4)) ? ' disabled' : '') + '>›</button></div><div class="v24-year">';
  for(let m = 1; m <= 12; m++){
    const ym = y + '-' + String(m).padStart(2, '0');
    const list = doneList().filter(b => (b.endDate || '').startsWith(ym));
    html += '<button type="button" class="v24-ymon' + (ym === thisYm ? ' now' : '') + '" data-calm="' + ym + '" aria-label="' + m + '月 読了' + list.length + '冊"><b>' + m + '月</b><span class="cv">' + list.slice(0, 6).map(b => coverHTML(b)).join('') + '</span><small>' + (list.length ? list.length + '冊' : '—') + '</small></button>';
  }
  return html + '</div>';
};
$('recBody').addEventListener('click', e => {
  const v = e.target.closest('[data-calv],[data-caly],[data-calm]');
  if(!v) return;
  e.stopPropagation();
  const d = v.dataset;
  let origin = null;
  if(d.calv){ st24.calView = d.calv; save24(); }
  if(d.caly){ const y = Number(ui.calMonth.slice(0, 4)) + Number(d.caly); ui.calMonth = y + ui.calMonth.slice(4); }
  if(d.calm){
    const r = v.getBoundingClientRect(), box = $('recBody').getBoundingClientRect();
    origin = (r.left + r.width / 2 - box.left) + 'px ' + (r.top + r.height / 2 - box.top) + 'px';
    ui.calMonth = d.calm; st24.calView = 'month'; save24();
  }
  renderRecord();
  if(origin) anim($('recBody'), [{ transform: 'scale(.55)', transformOrigin: origin, opacity: .2 }, { transform: 'none', transformOrigin: origin, opacity: 1 }], { duration: 280 });
  else if(d.calv === 'year') anim($('recBody'), [{ transform: 'scale(1.12)', opacity: .3 }, { transform: 'none', opacity: 1 }], { duration: 280 });
}, true);

// 数字とグラフ：画面に入ったとき一度だけ伸びる（最初から正しい値が入っている）
const grown = new Set();
let recallDraw = false;
document.addEventListener('click', e => { if(e.target.closest && e.target.closest('#recallAgainBtn')) recallDraw = true; }, true);
const io = 'IntersectionObserver' in window ? new IntersectionObserver(list => {
  list.forEach(en => {
    if(!en.isIntersecting) return;
    io.unobserve(en.target);
    grow(en.target);
  });
}, { threshold: .35 }) : null;
function countUp(el){
  const node = Array.from(el.childNodes).find(n => n.nodeType === 3 && /\d/.test(n.textContent));
  if(!node) return;
  const raw = node.textContent, m = raw.match(/-?[\d,]+(\.\d+)?/);
  if(!m) return;
  const target = Number(m[0].replace(/,/g, ''));
  if(!target || calm()) return;
  const dec = (m[1] || '').length - 1, t0 = performance.now();
  const fmt = v => (dec > 0 ? v.toFixed(dec) : Math.round(v).toLocaleString('ja-JP'));
  const step = now => {
    const k = Math.min(1, (now - t0) / 600), e = 1 - Math.pow(1 - k, 3);
    node.textContent = raw.replace(m[0], fmt(target * e));
    if(k < 1) requestAnimationFrame(step); else node.textContent = raw;
  };
  requestAnimationFrame(step);
}
function grow(sec){
  if(calm()) return;
  sec.querySelectorAll('.tile .v.num, .streak b.num, .goal-center b, .yc-head b.num').forEach(countUp);
  sec.querySelectorAll('circle[stroke-dasharray]').forEach(c => {
    const v = c.getAttribute('stroke-dasharray'), parts = v.split(/\s+/);
    if(parts.length === 2 && Number(parts[0]) > 0) c.animate([{ strokeDasharray: '0 ' + parts[1] }, { strokeDasharray: v }], { duration: 600, easing: EASE });
  });
  sec.querySelectorAll('i[style*="height"]').forEach(i => i.animate([{ transform: 'scaleY(0)', transformOrigin: 'bottom' }, { transform: 'none', transformOrigin: 'bottom' }], { duration: 600, easing: EASE }));
  sec.querySelectorAll('.tr i[style*="width"], .hbar i[style*="width"], .v2-card i[style*="width"]:not(.v24-pgline i)').forEach(i => i.animate([{ transform: 'scaleX(0)', transformOrigin: 'left' }, { transform: 'none', transformOrigin: 'left' }], { duration: 600, easing: EASE }));
}
function kinetic(el){
  if(!el || calm() || el.dataset.kt) return;
  el.dataset.kt = '1';
  const text = el.textContent;
  if(text.length > 90) return anim(el, [{ opacity: 0 }, { opacity: 1 }], { duration: 400 });
  el.setAttribute('aria-label', text);
  el.innerHTML = Array.from(text).map((c, i) => '<span class="v24-ch" aria-hidden="true" style="animation-delay:' + Math.min(900, i * 22) + 'ms">' + esc(c) + '</span>').join('');
}
function afterRecord(){
  const body = $('recBody');
  // ハイライトの列：点と「3 / 8」
  body.querySelectorAll('.hl-row').forEach(row => {
    if(row.parentElement.classList.contains('v24-car')) return;
    const box = document.createElement('div');
    box.className = 'v24-car v24-hl';
    row.before(box);
    box.appendChild(row);
    box.insertAdjacentHTML('beforeend', '<div class="v24-car-foot"><span class="v24-dots" aria-hidden="true"></span><b class="v24-count" aria-live="polite"></b></div>');
    setupCarousel(box);
  });
  // グラフは初めて見たときだけ伸ばす
  body.querySelectorAll('.sum > .v2-card, .sum > .tiles, .sum > .stat-card').forEach((sec, i) => {
    const h = sec.previousElementSibling && sec.previousElementSibling.classList.contains('v2-sec') ? sec.previousElementSibling.textContent.trim().slice(0, 12) : 'c' + i;
    const key = ui.tab + ':' + h;
    if(grown.has(key)) return;
    grown.add(key);
    if(io) io.observe(sec);
  });
  // 残した言葉：1枚引いたときだけ、文字が順に現れる
  const rq = body.querySelector('.recall-quote');
  if(rq && (recallDraw || !grown.has('recall'))){
    grown.add('recall');
    if(recallDraw) kinetic(rq);
    else if(io){ const o = new IntersectionObserver(l => { if(l[0].isIntersecting){ o.disconnect(); kinetic(rq); } }, { threshold: .6 }); o.observe(rq); }
  }
  recallDraw = false;
}
// 足あと：小さなマスを押すと、その週を大きく並べる
$('recBody').addEventListener('click', e => {
  const d = e.target.closest('[data-hm-day]');
  if(!d || d.closest('.v24-week')) return;
  e.stopPropagation();
  const date = new Date(d.dataset.hmDay + 'T00:00:00');
  const start = new Date(date); start.setDate(date.getDate() - date.getDay());
  const names = ['日', '月', '火', '水', '木', '金', '土'];
  let html = '<div class="v24-week" role="group" aria-label="その週の読書"><div class="v24-week-h"><b>' + (start.getMonth() + 1) + '/' + start.getDate() + 'からの1週間</b><button type="button" class="v2-link" data-week-close>閉じる</button></div><div class="v24-week-row">';
  for(let i = 0; i < 7; i++){
    const x = new Date(start); x.setDate(start.getDate() + i);
    const ds = toDateStr(x), cell = $('recBody').querySelector('[data-hm-day="' + ds + '"]');
    const bg = cell ? getComputedStyle(cell).backgroundColor : '';
    const label = cell ? (cell.getAttribute('title') || cell.getAttribute('aria-label') || '') : '';
    html += '<button type="button" data-hm-day="' + ds + '"' + (ds > todayStr() ? ' disabled' : '') + ' style="--cell:' + bg + '" aria-label="' + esc(ds + ' ' + label) + '"><small>' + names[i] + '</small><b>' + x.getDate() + '</b><span>' + esc(label.replace(/^.*?[：:]\s*/, '').slice(0, 8)) + '</span></button>';
  }
  html += '</div></div>';
  const foot = d.closest('.foot') || d.closest('.v2-card');
  const old = foot.querySelector('.v24-week');
  if(old) old.remove();
  foot.insertAdjacentHTML('beforeend', html);
  anim(foot.querySelector('.v24-week'), [{ opacity: 0, transform: 'translateY(-6px)' }, { opacity: 1, transform: 'none' }]);
}, true);
$('recBody').addEventListener('click', e => { const c = e.target.closest('[data-week-close]'); if(c){ e.stopPropagation(); c.closest('.v24-week').remove(); } }, true);

/* =========================================================
   15. 保存したら ✓
========================================================= */
const showToastV23 = showToast;
showToast = function(message){
  const m = String(message || '');
  return showToastV23.call(this, /^(保存しました|登録しました)/.test(m) ? '✓ ' + m : m);
};

/* ---------- 並び替えの小窓も、丸い印で1つ選ぶ ---------- */
const renderSortV23 = renderSortPickerList;
renderSortPickerList = function(){
  renderSortV23.apply(this, arguments);
  const list = $('sortPickerList');
  list.setAttribute('role', 'radiogroup');
  list.classList.add('v24-radio-list');
  Array.from(list.querySelectorAll('.modal-item')).forEach((it, i) => {
    const on = SORT_OPTIONS[i] && SORT_OPTIONS[i][0] === sortOrder;
    it.setAttribute('role', 'radio');
    it.setAttribute('aria-checked', !!on);
    it.setAttribute('tabindex', '0');
  });
};

// 起動時：本棚を開いていれば描き直して、覚えた絞り込みを反映
try{ if(screenIs('List')) renderList(); }catch(e){}
renderMini();
window.v24Test = { topLayer, st24, openPicker, askSheet, grown };
})();
