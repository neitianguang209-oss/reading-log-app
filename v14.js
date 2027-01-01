/* =========================================================
   v14（2026-12-10）：「読み始める」流れを、どの本でも同じにする
   ① 本が「読書中」になった瞬間（今読む本にする・読書開始・記録・編集画面、どの入口でも）
      きっかけが空なら、その場で「きっかけ」を書ける画面を出す（書かずに進んでもよい）
   ② 読み始めた日は、自動で今日。その画面で見えて、直せる
   ③ 「別の本をちょい読み」はやめる（一時停止で足りる）。途中のちょい読みは今まで通り戻れる
   ④ まだ読んでいない本は 0 ページから始める
   ⑤ 短編集・連作短編集・エッセイは、読書画面で「いま読んでいる話」を選び、その話の感想と★を書ける
   ⑥ 収録作品（目次）を国会図書館（内容細目）→ openBD（目次）から自動で入れる。書いてある話は消さない
   ⑦ 編集画面で感想・付箋を書いた時間を、読書中の本でも測る。記録するとき「読書」と「記録」に割り振れる
      （読書ノート＝紙の読書メモの時間も同じ）。本の画面に「かけた時間の合計」
   index.html → v2.js 〜 v13.js の後に読み込む。
========================================================= */

/* ---------- 共通 ---------- */
const STORY_STYLES = ['short', 'linked', 'essay'];
const isStoryBook = b => !!b && (STORY_STYLES.includes(b.style) || (b.stories || []).length > 0);
const normTitle = s => String(s || '').normalize('NFKC').replace(/[\s　「」『』"'“”・、。,.!！?？〜~ー―-]/g, '').toLowerCase();
const formOpenFor = id => formIsOpen() && editingBookId === id;
let v14LastAct = 0;
['pointerdown', 'keydown'].forEach(t => document.addEventListener(t, () => { v14LastAct = Date.now(); }, true));
const userJustActed = () => Date.now() - v14LastAct < 6000;

/* ---------- ①② 読書中になったら、きっかけを聞く ---------- */
const v14Status = new Map();
const kikkakeQueue = [];
function watchStatus(){
  (books || []).forEach(b => {
    const prev = v14Status.get(b.id);
    v14Status.set(b.id, b.status);
    if(!prev || prev === b.status || b.status !== 'reading' || (prev !== 'tsundoku' && prev !== 'stay')) return;
    // 他の端末・Museから届いた変化では聞かない（自分で押した直後だけ）
    if(!userJustActed() || (b.kikkake || '').trim()) return;
    if(formOpenFor(b.id)){
      // 編集画面で読書中にしたときは、その画面の「きっかけ」欄を開くだけ
      const fold = $('kikkakeFold');
      if(fold && !$('kikkakeInput').value.trim()) fold.open = true;
      return;
    }
    if(!kikkakeQueue.includes(b.id)) kikkakeQueue.push(b.id);
  });
}
const saveBooksV13 = saveBooks;
saveBooks = function(){
  const r = saveBooksV13.apply(this, arguments);
  try{ watchStatus(); }catch(e){ console.warn(e); }
  return r;
};
setTimeout(watchStatus, 0);
// 読書の画面・編集画面・ほかのシートが閉じてから出す（読んでいる最中には割り込まない）
setInterval(() => {
  if(!kikkakeQueue.length || document.visibilityState !== 'visible') return;
  if(sheet.classList.contains('show') || (activeSession && ui.readingOpen) || formIsOpen()) return;
  const id = kikkakeQueue.shift();
  const b = bookById(id);
  if(b && b.status === 'reading' && !(b.kikkake || '').trim()) openKikkakeSheet(id);
}, 700);

const KIKKAKE_HINTS = ['人にすすめられて', '書店で見かけて', 'SNSで見て', '著者が好き', '題名・表紙にひかれて', '授業・仕事で', '続きが気になって'];
function openKikkakeSheet(id, opts){
  const b = bookById(id);
  if(!b) return;
  const day = b.startDate || todayStr();
  const el = openSheet('読み始める前に', '<div class="v14-kk">' +
    '<div class="v14-kk-book">' + coverHTML(b) + '<div><b>' + esc(oneLine(b.title)) + '</b><small>' + esc(b.author || '') + '</small></div></div>' +
    '<label class="v2-label" for="kkText">きっかけ・期待<small class="v2-sub">　なぜ選んだか、何を得たいか（任意）</small></label>' +
    '<div class="v14-kk-hints">' + KIKKAKE_HINTS.map(h => '<button type="button" class="v2-chip" data-kk="' + esc(h) + '">' + esc(h) + '</button>').join('') + '</div>' +
    '<textarea class="v2-input" id="kkText" rows="4" placeholder="例：友だちが「最後の一話がいい」と言っていたから">' + esc(b.kikkake || '') + '</textarea>' +
    '<div class="set-line v14-kk-day"><span>読み始めた日</span><input class="v2-input" id="kkDay" type="date" value="' + esc(day) + '" max="' + todayStr() + '"></div>' +
    '<button type="button" class="v2-btn fill" id="kkSaveRead" style="width:100%;margin-top:14px;padding:14px">' + (opts && opts.reading ? 'きっかけを保存して読書の画面へ' : 'きっかけを保存して読書を始める') + '</button>' +
    '<button type="button" class="v2-btn" id="kkSave" style="width:100%;margin-top:10px">' + (opts && opts.reading ? 'きっかけを保存' : 'きっかけだけ保存') + '</button>' +
    '<button type="button" class="v2-btn quiet" id="kkSkip" style="width:100%;margin-top:6px">きっかけを書かずに閉じる</button></div>');
  const q = s => el.querySelector(s);
  el.querySelectorAll('[data-kk]').forEach(c => c.addEventListener('click', () => {
    const t = q('#kkText');
    t.value = t.value.trim() ? t.value.replace(/\s*$/, '') + '。' + c.dataset.kk : c.dataset.kk;
    t.focus();
  }));
  const save = () => {
    const text = q('#kkText').value.trim();
    const d = q('#kkDay').value || day;
    const bk = bookById(id);
    if(!bk) return;
    let changed = false;
    if(text && text !== (bk.kikkake || '')){ bk.kikkake = text; changed = true; }
    if(d && d !== bk.startDate && bk.status !== 'tsundoku'){ bk.startDate = d; changed = true; }
    if(changed){ saveBooks(); cloudSetBook(bk); }
    closeSheet(); refreshActive();
    if(text) showToast('きっかけを書きました');
  };
  q('#kkSave').addEventListener('click', save);
  q('#kkSaveRead').addEventListener('click', () => { save(); if(opts && opts.reading) openReading(); else beginReading(id); });
  if(opts && opts.start) q('#kkSkip').textContent = '書かずに読書を始める';
  q('#kkSkip').addEventListener('click', () => { closeSheet(); if(opts && opts.reading) openReading(); else if(opts && opts.start) beginReading(id); });
}

/* ---------- ④ 0ページから ---------- */
const notStarted = b => !!b && b.status !== 'done';
const startSessionV13 = startSession;
startSession = function(bookId){
  startSessionV13(bookId);
  const s = activeSession, b = bookById(bookId);
  if(s && !s.start && s.bookId === bookId && s.startPage == null && notStarted(b)){
    s.startPage = 0;
    writeJSON(SESSION_KEY, s);
    renderReading();
  }
};

/* ---------- ③ ちょい読みをやめる・⑤ いま読んでいる話 ---------- */
openAsideSheet = function(){};
const renderReadingV13 = renderReading;
renderReading = function(){
  renderReadingV13();
  const el = $('readingOverlay'), s = activeSession;
  if(!s || !ui.readingOpen) return;
  const aside = el.querySelector('[data-r="aside"]');
  if(aside) aside.remove();
  const b = bookById(s.bookId);
  // 開始前の手入力の欄も 0 から
  const from = el.querySelector('#directFrom');
  if(from && from.value === '' && notStarted(b) && ui.directFrom == null){ from.value = '0'; from.dataset.v14zero = '1'; }
  const to = el.querySelector('#directTo');
  if(to && from && from.dataset.v14zero) to.dataset.base = '0';
  if(s.start && !s.lookingAt && !s.parent && ['read', 'memo'].includes(kindOf(s)) && isStoryBook(b)) drawStoryBox(el, s, b);
};

function drawStoryBox(el, s, b){
  const btns = el.querySelector('.reading-btns');
  if(!btns) return;
  const list = b.stories || [];
  const cur = list.find(x => x.id === s.storyId);
  const chip = (x, i) => '<button type="button" class="v14-schip' + (x.id === s.storyId ? ' on' : '') + (x.impression || x.rating ? ' done' : '') + '" data-v14="pick" data-sid="' + esc(x.id) + '">' +
    '<i>' + (i + 1) + '</i>' + esc(oneLine(x.title) || '（題なし）') + '</button>';
  const box = document.createElement('div');
  box.className = 'v14-story';
  box.innerHTML = '<div class="v14-story-head"><span>' + (b.style === 'essay' ? 'いま読んでいる章・エッセイ' : 'いま読んでいる話') + '</span>' +
    (list.length ? '' : '<button type="button" class="v2-link" data-v14="toc">目次から入れる</button>') + '</div>' +
    (list.length ? '<div class="v14-schips">' + list.map(chip).join('') + '<button type="button" class="v14-schip add" data-v14="add" aria-label="話を足す">＋</button></div>'
      : '<div class="v2-sub v14-story-empty">' + (tocBusy.has(b.id) ? '目次を調べています…' : '話の名前がまだありません。') + '<button type="button" class="v2-link" data-v14="add">＋ 手で足す</button></div>') +
    (cur ? '<button type="button" class="v2-btn v14-story-write" data-v14="write">『' + esc(oneLine(cur.title) || '（題なし）') + '』の感想' + (cur.impression || cur.rating ? 'を直す' : 'を書く') + '</button>' : '');
  btns.before(box);
  // 話の名前が空なら、目次を一度だけ自動で調べる
  if(!list.length && !tocAsked.has(b.id)){ tocAsked.add(b.id); fillToc(b.id, { quiet: true }); }
}
const tocAsked = new Set();
$('readingOverlay').addEventListener('click', e => {
  const t = e.target.closest('[data-v14]');
  const s = activeSession;
  if(!t || !s) return;
  const act = t.dataset.v14;
  if(act === 'pick'){
    s.storyId = s.storyId === t.dataset.sid ? '' : t.dataset.sid;
    writeJSON(SESSION_KEY, s);
    renderReading();
  } else if(act === 'write'){
    openStorySheet(s.bookId, s.storyId);
  } else if(act === 'add'){
    openStorySheet(s.bookId, null);
  } else if(act === 'toc'){
    fillToc(s.bookId, {});
  }
});

// 話の感想と★を書く（読書の時計は止めない）
function openStorySheet(bookId, storyId){
  const b = bookById(bookId);
  if(!b) return;
  const st = (b.stories || []).find(x => x.id === storyId) || null;
  let rating = st ? st.rating || 0 : 0;
  const el = openSheet(st ? '話の感想' : '話を足す',
    '<label class="v2-label" for="stTitle">' + (b.style === 'essay' ? '章・エッセイの題' : '話の題') + '</label>' +
    '<input class="v2-input" id="stTitle" type="text" value="' + esc(st ? st.title : '') + '" placeholder="例：逆ソクラテス">' +
    '<label class="v2-label">評価</label><div class="v14-stars" id="stStars"></div>' +
    '<label class="v2-label" for="stImp">この話の感想</label>' +
    '<textarea class="v2-input" id="stImp" rows="7" placeholder="この話で残ったこと。あとで編集画面でも直せます">' + esc(st ? st.impression : '') + '</textarea>' +
    '<button type="button" class="v2-btn fill" id="stSave" style="width:100%;margin-top:14px;padding:14px">保存</button>');
  const q = sel => el.querySelector(sel);
  const drawStars = () => {
    q('#stStars').innerHTML = [1, 2, 3, 4, 5].map(n => '<button type="button" data-star="' + n + '" class="' + (rating >= n ? 'on' : rating >= n - 0.5 ? 'half' : '') + '" aria-label="' + n + '">★</button>').join('') +
      '<span class="v2-sub">' + (rating ? rating.toFixed(1) : 'なし') + '</span>';
    q('#stStars').querySelectorAll('[data-star]').forEach(x => x.addEventListener('click', () => {
      const n = Number(x.dataset.star);
      rating = rating === n ? n - 0.5 : rating === n - 0.5 ? 0 : n;   // 同じ星を押すたびに 満点→半分→なし
      drawStars();
    }));
  };
  drawStars();
  q('#stSave').addEventListener('click', () => {
    const title = q('#stTitle').value.trim(), impression = q('#stImp').value.trim();
    if(!title && !impression && !rating){ showToast('題か感想を入れてください'); return; }
    const story = Object.assign({ id: genCatId('s'), title: '', summary: '', impression: '', rating: 0 }, st || {}, { title, impression, rating });
    writeStories(bookId, list => st ? list.map(x => x.id === st.id ? story : x) : list.concat(story));
    if(activeSession && activeSession.bookId === bookId){ activeSession.storyId = story.id; writeJSON(SESSION_KEY, activeSession); }
    closeSheet(); renderReading();
    showToast(st ? '感想を保存しました' : '話を足しました');
  });
}

// 本の「収録されている話」を書き換える。編集画面で同じ本を開いていれば、画面の欄も合わせる
function writeStories(bookId, fn){
  const b = bookById(bookId);
  if(!b) return;
  const next = fn((b.stories || []).slice());
  b.stories = next;
  saveBooks(); cloudSetBook(b);
  if(formOpenFor(bookId)){
    next.forEach(x => {
      const card = document.querySelector('#storyList .story-card[data-story-id="' + CSS.escape(x.id) + '"]');
      if(!card){ addStory(x); return; }
      card.querySelector('.story-title').value = x.title;
      card.querySelector('.story-impression').value = x.impression;
      card.dataset.rating = x.rating || 0;
      renderStoryStars(card);
    });
  }
}

/* ---------- ⑥ 目次（収録作品）を自動で ---------- */
const TOC_KEY = 'reading-log-toc-tried';
const tocBusy = new Set();
let tocChain = Promise.resolve();
const wait = ms => new Promise(r => setTimeout(r, ms));
// 国会図書館は続けて叩くと断るので、1件ずつ3秒あける
const tocQueue = fn => (tocChain = tocChain.then(() => wait(3000)).then(fn, fn));
async function fetchText(url, ms){
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), ms || 15000);
  try{
    const res = await fetch(url, { signal: ctl.signal });
    if(!res.ok) throw new Error('HTTP ' + res.status);
    return await res.text();
  } finally { clearTimeout(timer); }
}
const unXml = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
// 国会図書館の「内容細目」。版が複数あれば、いちばん多く載っている版を使う
async function tocFromNdl(isbn){
  const q = encodeURIComponent('isbn=' + isbn);
  const text = unXml(await fetchText('https://ndlsearch.ndl.go.jp/api/sru?operation=searchRetrieve&recordSchema=dcndl&maximumRecords=5&query=' + q));
  let best = [];
  text.split(/<recordData/).slice(1).forEach(chunk => {
    const list = [];
    const re = /<dcndl:partInformation>[\s\S]*?<dcterms:title>([^<]*)<\/dcterms:title>/g;
    let m;
    while((m = re.exec(chunk))) list.push(unXml(m[1]).trim());
    if(list.length > best.length) best = list;
  });
  return best;
}
// openBD の「目次」（版元が書いた目次の文章）から題を拾う
const TOC_SKIP = /^(目次|もくじ|contents|はじめに|まえがき|序文?|おわりに|あとがき|解説|初出.*|文庫版あとがき|参考文献.*|装[丁幀].*|カバー.*)$/i;
async function tocFromOpenBd(isbn){
  const data = JSON.parse(await fetchText('https://api.openbd.jp/v1/get?isbn=' + isbn));
  const tc = (((data && data[0] || {}).onix || {}).CollateralDetail || {}).TextContent || [];
  const raw = (tc.find(t => t.TextType === '04') || {}).Text || '';
  if(!raw) return [];
  return raw.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').split(/\n|／|\s{2,}/)
    .map(t => t.replace(/^[\s　]*(第?[0-9０-９一二三四五六七八九十]+[章話編部]?[\s　.．、:：]*)/, '').replace(/[\s　]*[…・.．\-―]{2,}[\s　]*[0-9０-９]*$/, '').replace(/[\s　]+[0-9０-９]+$/, '').trim())
    .filter(t => t && t.length <= 40 && !TOC_SKIP.test(t));
}
async function findToc(b){
  let isbn = String(b.isbn || '').replace(/[^0-9X]/gi, '');
  if(!isbn && b.title && typeof findIsbnByTitle === 'function'){
    try{ isbn = await findIsbnByTitle(b.title, b.author || ''); }catch(e){ isbn = ''; }
    isbn = String(isbn || '').replace(/[^0-9X]/gi, '');
  }
  if(!isbn) return { list: [], isbn: '', ok: true };
  let list = [], ok = true;
  try{ list = await tocFromNdl(isbn); }catch(e){ ok = false; console.warn('国会図書館の目次', e); }
  if(list.length < 2){
    try{ const ob = await tocFromOpenBd(isbn); if(ob.length > list.length) list = ob; }catch(e){ console.warn('openBDの目次', e); }
  }
  // 国会図書館が混んでいて断られたときは「調べ済み」にしない（次に開いたときにまた調べる）
  return { list: Array.from(new Set(list)).slice(0, 80), isbn, ok: ok || list.length >= 2 };
}
// 目次の順に並べる。書いてある話（感想・★）はそのまま残し、目次に無い話は後ろに残す
function mergeToc(old, titles){
  const used = new Set();
  const out = titles.map(t => {
    const hit = old.find(x => !used.has(x.id) && normTitle(x.title) === normTitle(t));
    if(hit){ used.add(hit.id); return hit; }
    return { id: genCatId('s'), title: t, summary: '', impression: '', rating: 0 };
  });
  return out.concat(old.filter(x => !used.has(x.id)));
}
function fillToc(bookId, opts){
  const b = bookById(bookId);
  if(!b || tocBusy.has(bookId)) return Promise.resolve(0);
  tocBusy.add(bookId);
  if(!opts.quiet) showToast('目次を調べています…');
  if(activeSession && ui.readingOpen) renderReading();
  return tocQueue(async () => {
    let added = 0;
    try{
      const r = await findToc(b);
      if(r.ok){
        const tried = readJSON(TOC_KEY, {});
        tried[bookId] = Date.now();
        writeJSON(TOC_KEY, tried);
      }
      const bk = bookById(bookId);
      if(bk && r.list.length >= 2){
        const before = (bk.stories || []).length;
        writeStories(bookId, list => mergeToc(list, r.list));
        added = (bk.stories || []).length - before;
      }
      if(!opts.quiet || added) showToast(added ? '目次から' + added + '話を入れました' : r.list.length ? '目次の話はもう入っています' : '目次が見つかりませんでした。手で足せます');
    } catch(e){
      console.warn('目次の取得に失敗', e);
      if(!opts.quiet) showToast('目次を取れませんでした（通信を確かめてください）');
    } finally {
      tocBusy.delete(bookId);
      if(activeSession && ui.readingOpen) renderReading();
      refreshActiveSafe();
    }
    return added;
  });
}
const refreshActiveSafe = () => { if(!formIsOpen()) refreshActive(); };

// 読んでいる・これから読む短編集で、話の名前がまだ無い本は、開いたあと裏で1冊ずつ入れておく
setTimeout(() => {
  if(navigator.onLine === false) return;
  const tried = readJSON(TOC_KEY, {});
  const month = 30 * 86400000;
  (books || []).filter(b => b.status !== 'done' && STORY_STYLES.includes(b.style) && !(b.stories || []).length && b.isbn &&
    !(tried[b.id] && Date.now() - tried[b.id] < month)).slice(0, 6)
    .forEach(b => fillToc(b.id, { quiet: true }));
}, 8000);

// 編集画面：エッセイでも「収録されている話」を出す。目次から入れるボタン
const storyLabelTxt = document.querySelector('#storyField .section-label .txt');
const updateStoryFieldVisibilityV13 = updateStoryFieldVisibility;
updateStoryFieldVisibility = function(){
  updateStoryFieldVisibilityV13();
  if(selectedStyle === 'essay') $('storyField').style.display = '';
  if(storyLabelTxt) storyLabelTxt.textContent = selectedStyle === 'essay' ? '収録されている章・エッセイ' : '収録されている話';
  autoTocInForm();
};
const addStoryBtn = document.querySelector('#storyField .add-memo-btn');
if(addStoryBtn){
  addStoryBtn.insertAdjacentHTML('afterend', '<button class="add-memo-btn v14-toc-btn" type="button" id="v14TocBtn">目次から話の名前を入れる</button>');
  $('v14TocBtn').addEventListener('click', () => formToc(false));
}
const formTocDone = new Set();
function autoTocInForm(){
  if(!formIsOpen() || !STORY_STYLES.includes(selectedStyle) || currentStatus === 'done') return;
  if(document.querySelectorAll('#storyList .story-card').length || !formIsbn) return;
  const key = (editingBookId || 'new') + ':' + formIsbn;
  if(formTocDone.has(key)) return;
  formTocDone.add(key);
  setTimeout(() => formToc(true), 0);
}
// 画面の欄に足す（保存は自動保存に任せる）
async function formToc(quiet){
  const title = $('titleInput').value.trim();
  if(!formIsbn && !title){ if(!quiet) showToast('先に題名を入れてください'); return; }
  const btn = $('v14TocBtn');
  if(btn){ btn.disabled = true; btn.textContent = '目次を調べています…'; }
  const id = editingBookId;
  try{
    const r = await tocQueue(() => findToc({ isbn: formIsbn, title, author: $('authorInput').value.trim() }));
    if(!formIsOpen() || editingBookId !== id) return;
    const cards = Array.from(document.querySelectorAll('#storyList .story-card'));
    const have = new Set(cards.map(c => normTitle(c.querySelector('.story-title').value)));
    const fresh = r.list.length >= 2 ? r.list.filter(t => !have.has(normTitle(t))) : [];
    const untouched = typeof ft !== 'undefined' && ft && !ftChanged();
    fresh.forEach(t => addStory({ id: genCatId('s'), title: t, summary: '', impression: '', rating: 0 }));
    // 自動で入れただけなら「編集した」ことにしない（編集時間を聞かれないように）
    if(quiet && untouched && ft) ft.base = JSON.stringify(collectFormData());
    if(fresh.length) showToast('目次から' + fresh.length + '話を入れました');
    else if(!quiet) showToast(r.list.length ? '目次の話はもう入っています' : '目次が見つかりませんでした');
  } catch(e){
    if(!quiet) showToast('目次を取れませんでした');
  } finally {
    if(btn){ btn.disabled = false; btn.textContent = '目次から話の名前を入れる'; }
  }
}

/* ---------- ⑦ 記録を書く時間：読書中の本でも測る・読書と記録に割り振る ---------- */
// v5 は読了した本だけ編集時間を測っていた。読書中・ステイの本も、読書の時計が動いていなければ測る
setInterval(() => {
  if(typeof ft === 'undefined' || !ft || ft.start || !formIsOpen() || currentStatus === 'done') return;
  if(activeSession && activeSession.start && (!activeSession.pausedAt || kindOf(activeSession) === 'memo')) return;
  ft.start = Date.now();
}, 500);

// 割り振り：0〜100%を「読書の時間」へ。残りは「記録（編集・読書ノート）」
let v14Share = null;   // { bookId, share }
function shareHTML(ms, share){
  return '<div class="v14-share" data-ms="' + ms + '"><div class="v2-label">この時間の入れ先</div>' +
    '<div class="v14-share-btns">' + [[0, 'ぜんぶ記録'], [50, '半分ずつ'], [100, 'ぜんぶ読書']].map(([v, l]) => '<button type="button" class="v2-chip" data-share="' + v + '">' + l + '</button>').join('') + '</div>' +
    '<input type="range" min="0" max="100" step="10" value="' + share + '" class="v14-share-range" aria-label="読書の時間に入れる割合">' +
    '<div class="v14-share-text num"></div>' +
    '<div class="v2-sub">「読書」に入れた分は、その日の読書時間に足されます（ページは数えないので、読む速さには入りません）。</div></div>';
}
function bindShare(el, bookId, msOf){
  const box = el.querySelector('.v14-share');
  if(!box) return;
  const range = box.querySelector('.v14-share-range');
  const draw = () => {
    const share = Number(range.value), ms = msOf();
    const rd = Math.round(ms * share / 100);
    box.querySelector('.v14-share-text').textContent = settings.showTime ? '読書 ' + durationText(rd) + '　／　記録 ' + durationText(ms - rd) : '読書 ' + share + '%　／　記録 ' + (100 - share) + '%';
    box.querySelectorAll('[data-share]').forEach(c => c.classList.toggle('on', Number(c.dataset.share) === share));
    v14Share = { bookId, share };
    settings.v14Share = share; saveSettings();
  };
  box.querySelectorAll('[data-share]').forEach(c => c.addEventListener('click', () => { range.value = c.dataset.share; draw(); }));
  range.addEventListener('input', draw);
  el.querySelectorAll('input[type=number]').forEach(i => i.addEventListener('input', draw));
  draw();
}
const shareDefault = () => typeof settings.v14Share === 'number' ? settings.v14Share : 0;

const askMemoTimeV13 = askMemoTime;
askMemoTime = function(x){
  askMemoTimeV13(x);
  const el = $('v2SheetBody'), save = el && el.querySelector('#ftSave');
  if(!save) return;
  $('v2SheetTitle').textContent = '記録を書いた時間を残す？';
  save.insertAdjacentHTML('beforebegin', shareHTML(x.rec.elapsed, shareDefault()));
  bindShare(el, x.bookId, () => x.rec.elapsed);
};
const openWorkSheetV13 = openWorkSheet;
openWorkSheet = function(bookId, workId, live, opts){
  openWorkSheetV13(bookId, workId, live, opts);
  if(!live || live.kind !== 'memo') return;
  const el = $('v2SheetBody'), save = el && el.querySelector('#workSave');
  if(!save) return;
  const ms0 = elapsedOf(live);
  save.insertAdjacentHTML('beforebegin', shareHTML(ms0, shareDefault()));
  bindShare(el, bookId, () => timeValue(el, 'end', ms0) || ms0);
};
const closeSheetV13 = closeSheet;
closeSheet = function(){ closeSheetV13(); v14Share = null; };
const openSheetV13 = openSheet;
openSheet = function(title, html){ v14Share = null; return openSheetV13(title, html); };

// 記録の時間を保存するとき、決めた割合を読書の回として切り出す
const recordWorkV13 = recordWork;
recordWork = function(bookId, rec){
  const sh = v14Share;
  v14Share = null;
  if(!sh || sh.bookId !== bookId || rec.kind !== 'memo' || !sh.share || !rec.elapsed) return recordWorkV13(bookId, rec);
  const readPart = Math.round(rec.elapsed * sh.share / 100);
  const s = { id: newId('s'), start: rec.start, end: rec.start + readPart, elapsed: readPart, paused: 0, startPage: null, endPage: null, manual: true, fromRecord: true };
  updateBook(bookId, plus => { plus.sessions = (plus.sessions || []).concat(s).sort((a, c) => a.start - c.start); });
  if(readPart >= rec.elapsed) return;
  recordWorkV13(bookId, Object.assign({}, rec, { start: rec.start + readPart, elapsed: rec.elapsed - readPart }));
};

// 本の画面：かけた時間の合計（読書＋記録）
const v2DetailTopV13 = v2DetailTop;
v2DetailTop = function(b){
  let html = v2DetailTopV13(b);
  if(!settings.showTime) return html;
  const read = (plusOf(b).sessions || []).reduce((n, s) => n + readMs(s), 0);
  const rec = workOf(b).filter(w => w.kind === 'memo').reduce((n, w) => n + (w.elapsed || 0), 0);
  if(!rec) return html;
  const line = '<div class="d-line v14-total"><span>この本にかけた時間</span><b>' + durationText(read + rec) + '<span class="v2-sub">　読書 ' + durationText(read) + '・記録 ' + durationText(rec) + '</span></b></div>';
  return html.replace(/(data-fold="読書の記録"[^>]*><summary>[\s\S]*?<\/summary>)/, '$1' + line);
};
