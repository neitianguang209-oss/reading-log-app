/* =========================================================
   v22（2026-12-22）途中でやめた・新刊のお知らせ・気分で選ぶ
   ① 途中でやめた：plus.stopped = { at, page, reason, note }。保存の形は「ステイ」のまま
      （古い版や Muse が知らない状態を読書中に直して書き戻さないように）。また読み始めたら stopLog に移す
   ② 新刊：好きな著者の新しい本を、国会図書館（紙・発売前も）と Apple の電子書籍の検索から探す
   ③ 気分で選ぶ：種類・重さ・長さ・気分から、積読の3冊を出す。重さはページ数だけでなく内容（紹介文・ジャンル）でも見る。
      自分で直した重さは plus.mood = { w: 1軽め|2ふつう|3重め, tags: [], src: 'manual'|'ai' }
   index.html → v2.js 〜 v21.js の後に読み込む。
========================================================= */

/* ---------- ① 途中でやめた ---------- */
const STOP_REASONS = ['合わなかった', '難しかった', '今の気分じゃない', '長すぎた', '返却日が来た', '欲しい所だけ読んだ'];
const isStopped = b => shelfStatusOf(b) === 'stop';
statusLabelMap.stop = '途中でやめた';

function openStopSheet(id){
  const b = bookById(id);
  if(!b) return;
  const was = isStopped(b) ? plusOf(b).stopped : null, total = plusOf(b).totalPages;
  const picked = new Set(was ? String(was.reason || '').split('・').filter(Boolean) : []);
  const el = openSheet('途中でやめる', '<div style="font-weight:700;line-height:1.5;margin-bottom:4px">' + esc(oneLine(b.title)) + '</div>' +
    '<label class="v2-label" for="stopPage">どこまで読んだ？' + (total ? '（全' + total + 'ページ）' : '') + '</label><input class="v2-input" id="stopPage" type="number" inputmode="numeric" min="0" value="' + ((was ? was.page : currentPageOf(b)) || '') + '" placeholder="ページ（空でも大丈夫）">' +
    '<label class="v2-label">理由</label><div class="v2-chips" id="stopWhy">' + STOP_REASONS.map(r => '<button type="button" class="v2-chip' + (picked.has(r) ? ' on' : '') + '" data-why="' + r + '">' + r + '</button>').join('') + '</div>' +
    '<label class="v2-label" for="stopNote">ひとこと</label><textarea class="v2-input" id="stopNote" rows="3" placeholder="例：3章まではよかった。また読むなら4章から">' + esc(was ? was.note || '' : '') + '</textarea>' +
    '<button type="button" class="v2-btn fill" id="stopSave" style="width:100%;margin-top:14px;padding:14px">' + (was ? '保存' : '途中でやめた本に入れる') + '</button>');
  el.querySelectorAll('[data-why]').forEach(c => c.addEventListener('click', () => { const r = c.dataset.why; if(!picked.delete(r)) picked.add(r); c.classList.toggle('on', picked.has(r)); }));
  el.querySelector('#stopSave').addEventListener('click', () => {
    let page = parseInt(el.querySelector('#stopPage').value, 10) || 0;
    if(total && page > total) page = total;
    updateBook(id, (p, bk) => {
      bk.status = 'stay';
      if(page) p.currentPage = page;
      p.stopped = { at: was ? was.at : todayStr(), page, reason: STOP_REASONS.filter(r => picked.has(r)).join('・'), note: el.querySelector('#stopNote').value.trim() };
    });
    closeSheet(); refreshActive();
    showToast(was ? '保存しました' : '「途中でやめた」に入れました');
  });
}
// どの入口から読み始めても・読了にしても、やめた印を外す（理由は履歴に残す）
const saveBooksV21 = saveBooks;
saveBooks = function(){
  (books || []).forEach(b => {
    const p = b.plus;
    if(p && p.stopped && b.status !== 'stay'){ p.stopLog = (p.stopLog || []).concat(p.stopped); delete p.stopped; }
  });
  return saveBooksV21.apply(this, arguments);
};
const stopText = s => [s.page ? 'p.' + s.page + 'まで' : '', mdText(s.at), s.reason].filter(Boolean).join('・');
const v2DetailTopV21 = v2DetailTop;
v2DetailTop = function(b){
  const html = v2DetailTopV21(b);
  if(b.status === 'done') return html;
  if(isStopped(b)){
    const s = plusOf(b).stopped;
    return '<div class="v22-stop"><b>途中でやめた本</b><span>' + esc(stopText(s)) + '</span>' + (s.note ? '<p>' + esc(s.note).replace(/\n/g, '<br>') + '</p>' : '') +
      '<button type="button" class="v2-link" data-v22="stop">直す</button></div>' + html;
  }
  const log = plusOf(b).stopLog || [], last = log[log.length - 1];
  const note = last ? '<div class="v2-sub v22-was">前にやめたとき：' + esc([stopText(last), last.note].filter(Boolean).join('　')) + '</div>' : '';
  return html.replace(/(<div class="v2-row d-quick">[\s\S]*?<\/div>)/, '$1' + note + (b.status === 'tsundoku' ? '' : '<button type="button" class="v2-link v22-stop-link" data-v22="stop">途中でやめる</button>'));
};
$('detailBody').addEventListener('click', e => { if(e.target.closest('[data-v22="stop"]')) openStopSheet(currentDetailId); });
const renderDetailBodyV21 = renderDetailBody;
renderDetailBody = function(b){
  const r = renderDetailBodyV21.apply(this, arguments);
  if(isStopped(b)) document.querySelectorAll('#detailBody .spec-note').forEach(n => { if(n.textContent === 'ひと休み中') n.textContent = '途中でやめた'; });
  fixStopChip(b);
  return r;
};
const fixStopChip = b => { if(b && isStopped(b)) $('detailStatusChip').textContent = statusLabelMap.stop; };
const v2SyncDetailChromeV21 = v2SyncDetailChrome;
v2SyncDetailChrome = function(b){ const r = v2SyncDetailChromeV21.apply(this, arguments); fixStopChip(b); return r; };

/* ---------- ② 新刊のお知らせ ---------- */
const NEW_KEY = 'reading-log-newbooks';   // { authors: { 名前: { at, list } }, hidden: [], seen: [] }
const NEW_EVERY = 4 * 86400000;
const newState = () => Object.assign({ authors: {}, hidden: [], seen: [] }, readJSON(NEW_KEY, {}));
const nameKey = s => foldText(String(s || '').replace(/[\s　・･=＝／\/]/g, '')).str;
// 自分で選んでいなければ、★4以上の本がある著者と、2冊以上ある著者（読了・読書中の多い順）
function followable(){
  const m = new Map();
  books.forEach(b => authorsOf(b).forEach(a => {
    const x = m.get(a) || { name: a, n: 0, best: 0 };
    if(!isStopped(b)) x.n++;
    x.best = Math.max(x.best, ratingOf(b));
    m.set(a, x);
  }));
  return Array.from(m.values()).sort((a, c) => c.best - a.best || c.n - a.n);
}
const isFollowed = x => { const f = (settings.follow || {})[x.name]; return f === undefined ? x.best >= 4 || x.n >= 2 : f; };
const followed = () => followable().filter(isFollowed).slice(0, 20);
async function getJSON(url, ms){
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms);
  try{ const r = await fetch(url, { signal: ctl.signal }); if(!r.ok) throw new Error('HTTP ' + r.status); return await r.json(); } finally { clearTimeout(t); }
}
const dayOf = s => { const d = String(s || '').replace(/[^0-9]/g, ''); return d.length >= 8 ? d.slice(0, 4) + '-' + d.slice(4, 6) + '-' + d.slice(6, 8) : d.length >= 6 ? d.slice(0, 4) + '-' + d.slice(4, 6) : ''; };
async function newFromNdl(name){
  const from = addDays(todayStr(), -120).slice(0, 7);
  const url = NDL_OPENSEARCH + '?' + new URLSearchParams({ creator: name, from, cnt: 30, mediatype: 'books' });
  const ask = () => fetchText(url, 40000);   // 混んでいて断られたら、少し待って1回だけやり直す
  const xml = new DOMParser().parseFromString(await ask().catch(async e => { if(!/429/.test(e.message)) throw e; await wait(20000); return ask(); }), 'application/xml');
  const who = nameKey(name);
  const items = Array.from(xml.getElementsByTagName('item')).map(it => {
    const x = parseNdlItem(it), n = it.getElementsByTagNameNS(XML_NS.dc, 'date')[0];
    return { title: x.title + (x.volume ? '（' + normVol(x.volume) + '）' : ''), authors: x.authors, publisher: x.publisher, isbn: x.isbn, day: dayOf(n && n.textContent), kind: '紙' };
  }).filter(x => x.title && x.authors.some(a => nameKey(a) === who));   // 発売前の本はISBNがまだ無い
  // 月や日が無いものは openBD の発売日で補う
  const known = items.filter(x => x.isbn);
  if(known.length){
    try{
      const info = await getJSON('https://api.openbd.jp/v1/get?isbn=' + known.map(x => x.isbn).join(','), 12000);
      (info || []).forEach((d, i) => { const s = d && d.summary; if(!s) return; const day = dayOf(s.pubdate); if(day.length > known[i].day.length) known[i].day = day; if(s.cover) known[i].cover = s.cover; });
    }catch(e){ console.warn('発売日を補えませんでした', e); }
  }
  return items;
}
async function newFromApple(name){
  const j = await getJSON('https://itunes.apple.com/search?' + new URLSearchParams({ term: name, country: 'jp', media: 'ebook', entity: 'ebook', attribute: 'authorTerm', limit: 200, lang: 'ja_jp' }), 15000);
  const who = nameKey(name);
  return (j.results || []).filter(x => String(x.artistName || '').split(/[,&、]/).some(a => nameKey(a) === who) && /[ぁ-んァ-ヶ一-龠]/.test(x.trackName) && !/\d+年\s*\d+月号|試し読み|無料|単話|分冊/.test(x.trackName))
    .map(x => ({ title: x.trackName, authors: String(x.artistName).split(/[,&、]/).map(s => s.trim()), day: dayOf(String(x.releaseDate || '').slice(0, 10)), kind: '電子', cover: String(x.artworkUrl100 || ''), url: x.trackViewUrl || '' }));
}
const bareTitle = t => normTitle(String(t || '').replace(/[（(【\[［].*?(文庫|新書|新装版|電子|特典|ノベルス).*?[）)】\]］]/g, ''));
// 調べた先ごとに控える（電子書籍はすぐ返り、国会図書館は遅いので、先に出せるものから出す）
function keepNew(name, part, list, at){
  const st = newState(), a = st.authors[name] || {}, since = addDays(todayStr(), -120);
  if(list) a[part] = list.filter(x => !x.day || x.day >= since.slice(0, x.day.length)).map(x => { const y = Object.assign({ key: bareTitle(x.title), author: name, many: x.authors.length > 3 }, x); delete y.authors; return y; });
  if(at) a.at = at;
  st.authors[name] = a;
  writeJSON(NEW_KEY, st);
}
function newBooks(){
  const st = newState(), names = new Set(followed().map(x => x.name)), have = new Set(books.map(b => bareTitle(b.title))), out = new Map(), since = addDays(todayStr(), -120);
  Object.keys(st.authors).filter(a => names.has(a)).forEach(a => (st.authors[a].ndl || []).concat(st.authors[a].apple || []).forEach(x => {
    if((x.day && x.day < since.slice(0, x.day.length)) || have.has(x.key) || st.hidden.includes(x.key)) return;
    const had = out.get(x.key);
    if(!had){ out.set(x.key, Object.assign({}, x)); return; }
    had.cover = had.cover || x.cover; had.isbn = had.isbn || x.isbn; had.publisher = had.publisher || x.publisher;
    if(x.day.length > had.day.length) had.day = x.day;
    if(had.kind !== x.kind) had.kind = '紙・電子';
  }));
  // 年しか分からず、紙にも電子にも月が無い本は出さない
  return Array.from(out.values()).filter(x => x.day).sort((a, c) => c.day.localeCompare(a.day));
}
const unseenNew = () => { const s = newState().seen; return newBooks().filter(x => !s.includes(x.key)).length; };
let newBusy = false;
async function checkNewBooks(max, force){
  if(newBusy || navigator.onLine === false) return;
  newBusy = true;
  try{
    const st = newState();
    const due = followed().filter(x => force || !(st.authors[x.name] || {}).at || Date.now() - st.authors[x.name].at > NEW_EVERY).slice(0, max).map(x => x.name), failed = new Set();
    const tell = t => { const p = $('newProg'); if(p) p.textContent = t; };
    for(let i = 0; i < due.length; i++){
      tell('電子書籍を調べています…（' + (i + 1) + '/' + due.length + '人）');
      try{ keepNew(due[i], 'apple', await newFromApple(due[i])); }catch(e){ failed.add(due[i]); console.warn('電子書籍の新刊を調べられませんでした', due[i], e); }
      drawNewList();
    }
    for(let i = 0; i < due.length; i++){
      tell('紙の本も調べています…（' + (i + 1) + '/' + due.length + '人）閉じても続きます');
      let list = null;
      try{ list = await tocQueue(() => newFromNdl(due[i])); }catch(e){ failed.add(due[i]); console.warn('紙の新刊を調べられませんでした', due[i], e); }
      // 調べきれなかった著者は、1日後にもう一度
      keepNew(due[i], 'ndl', list, Date.now() - (failed.has(due[i]) ? NEW_EVERY - 86400000 : 0));
      drawNewList();
    }
  } finally {
    newBusy = false;
    const t = $('newProg'); if(t) t.textContent = '';
    drawNewList();
    if($('screenHome').classList.contains('active')) renderHome();
  }
}
setTimeout(() => checkNewBooks(4), 25000);   // 開いて少ししてから、1回に4人ずつ
const dayLabel = d => { const [, m, day] = d.split('-'), future = d > todayStr().slice(0, d.length); return (d.slice(0, 4) !== todayStr().slice(0, 4) ? d.slice(0, 4) + '年' : '') + Number(m) + '月' + (day ? Number(day) + '日' : '') + (future ? ' 発売予定' : ' 発売'); };
function drawNewList(){
  const list = newBooks(), box = $('newList');
  if(!box) return;
  // 画面に出した分は「見た」にして、ホームの数字から外す
  if(sheet.classList.contains('show')){
    const st = newState(), seen = Array.from(new Set(st.seen.concat(list.map(x => x.key)))).slice(-400);
    if(seen.length !== st.seen.length) writeJSON(NEW_KEY, Object.assign(st, { seen }));
  }
  box.innerHTML = list.length ? list.map(x => '<div class="v22-new"><div class="v2-cover">' + (x.cover ? '<img src="' + esc(x.cover) + '" alt="" loading="lazy">' : '<b style="color:var(--ink-faint)">' + esc(x.title[0] || '') + '</b>') + '</div><div class="t">' +
    '<small class="' + (x.day > todayStr().slice(0, x.day.length) ? 'soon' : '') + '">' + dayLabel(x.day) + '・' + x.kind + (x.many ? '・何人かの作品集' : '') + '</small><b>' + esc(x.title) + '</b><span>' + esc(x.author) + (x.publisher ? '・' + esc(x.publisher) : '') + '</span>' +
    '<div class="v22-acts"><button type="button" class="v2-btn small" data-new-add="' + esc(x.key) + '">積読に入れる</button><a class="v2-btn small quiet" target="_blank" rel="noopener" href="https://www.google.com/search?q=' + encodeURIComponent(x.title + ' ' + x.author) + '">くわしく</a><button type="button" class="v2-link" data-new-hide="' + esc(x.key) + '">消す</button></div></div></div>').join('')
    : '<div class="v2-sub" style="padding:14px 0">' + (newBusy ? 'もう少しお待ちください。' : 'この4か月に出た本・これから出る本は見つかっていません。') + '</div>';
}
function openNewBooks(){
  const el = openSheet('新刊のお知らせ', '<div class="v2-sub">好きな著者の、この4か月とこれからの本です。4日おきに自動で調べます。</div><div class="v2-sub" id="newProg"></div><div id="newList"></div>' +
    '<details class="v21-fold"><summary>お知らせする著者（' + followed().length + '人）</summary><div class="v2-chips" id="newWho">' +
    followable().slice(0, 60).map(x => '<button type="button" class="v2-chip' + (isFollowed(x) ? ' on' : '') + '" data-who="' + esc(x.name) + '">' + esc(x.name) + '</button>').join('') + '</div><div class="v2-sub" style="margin-top:8px">最初は、★4以上の本か2冊以上ある著者です。20人まで。</div></details>' +
    '<button type="button" class="v2-btn" id="newCheck" style="width:100%;margin-top:14px">いま調べる</button>');
  drawNewList();
  const st = newState();
  el.querySelector('#newCheck').addEventListener('click', () => { if(newBusy) showToast('いま調べています'); else checkNewBooks(20, true); });
  el.querySelector('#newWho').addEventListener('click', e => {
    const c = e.target.closest('[data-who]'); if(!c) return;
    const on = c.classList.toggle('on');
    settings.follow = Object.assign({}, settings.follow || {}, { [c.dataset.who]: on }); saveSettings();
    drawNewList();
  });
  el.querySelector('#newList').addEventListener('click', e => {
    const h = e.target.closest('[data-new-hide]'), a = e.target.closest('[data-new-add]');
    if(!h && !a) return;
    const x = newBooks().find(y => y.key === (h ? h.dataset.newHide : a.dataset.newAdd));
    if(!x) return;
    if(h){ const s = newState(); s.hidden.push(x.key); writeJSON(NEW_KEY, s); drawNewList(); return; }
    const mate = books.find(b => authorsOf(b)[0] === x.author) || {};
    const nb = normalizeAndMigrateBook({ id: uid(), title: x.title, author: x.author, publisher: cleanPublisher(x.publisher || ''), isbn: x.isbn || '', status: 'reading', tsundoku: true, cover: x.cover || null, coverAuto: !!x.cover,
      majorCategory: mate.majorCategory || null, createdAt: Date.now(), reviewV: BOOK_REVIEW_VERSION, plus: {} }, books.length, books.length + 1).book;
    books.push(nb); saveBooks(); cloudSetBook(nb); autoFillBookInfo();
    drawNewList(); showToast('積読に入れました');
    setTimeout(() => autoToc(nb.id), 1500);
  });
  if(followed().some(x => !(st.authors[x.name] || {}).at)){ checkNewBooks(20); drawNewList(); }
  renderHome();
}

/* ---------- ③ 気分で選ぶ ---------- */
const MOODS = [
  ['laugh', '笑いたい', /笑|ユーモア|コメディ|爆笑|おかし|痛快|抱腹/g],
  ['cry', '泣きたい', /涙|泣|感動|別れ|余命|喪失|切な|絆/g],
  ['thrill', 'ドキドキ', /謎|事件|殺人|犯人|ミステリ|サスペンス|スリル|ホラー|恐怖|どんでん返し|驚愕|冒険/g],
  ['warm', 'ほっこり', /優し|温か|あたたか|癒|ほっこり|日常|家族|食堂|喫茶|猫|料理/g],
  ['think', '考えたい', /問い|社会|哲学|生き方|人生|価値観|正義|本質|思考|倫理|差別/g],
  ['learn', '学びたい', /入門|解説|知識|科学|歴史|経済|心理|データ|研究|技術|方法|教養/g]
];
const HEAVY = [[/虐待|自殺|戦争|貧困|差別|死刑|難病|暴力|加害|被害|絶望|壮絶/g, 1.2], [/殺人|罪|喪失|孤独|死|闇|闘病|衝撃|重厚|骨太|大作/g, .6], [/哲学|理論|学術|原論|概論|思想|古典|論考|専門/g, .9]];
const LIGHT = [[/笑|ユーモア|コメディ|痛快|ほっこり|癒|軽妙|軽やか|気軽/g, 1], [/エッセイ|日常|青春|猫|食堂|喫茶|やさしく|わかりやすく|はじめて|図解|マンガ|まんが|すぐ/g, .6]];
const hits = (text, re) => new Set(text.match(re) || []).size;
const moodText = b => [b.title, b.synopsis, minorLabelsOf(b).join(' ')].join(' ');
function moodOf(b){
  const saved = plusOf(b).mood || {}, text = moodText(b), pages = plusOf(b).totalPages || 0, why = [];
  let n = 0;
  const heavy = HEAVY.reduce((a, x) => a + hits(text, x[0]) * x[1], 0), light = LIGHT.reduce((a, x) => a + hits(text, x[0]) * x[1], 0);
  n += Math.min(3, heavy) - Math.min(3, light);
  if(heavy > light && heavy >= 1) why.push('内容が重め'); else if(light > heavy && light >= .6) why.push('内容は軽め');
  if(b.style === 'essay' || b.style === 'short'){ n -= .8; why.push(b.style === 'essay' ? 'エッセイ' : '短編集で区切りやすい'); }
  if(b.majorCategory === 'liberal' && b.style !== 'essay') n += .7;
  if(pages >= 450){ n += 1; } else if(pages && pages < 230){ n -= .7; }
  if(pages) why.push(pages + 'ページ');
  const tags = (saved.tags && saved.tags.length) ? saved.tags : MOODS.filter(m => hits(text, m[2]) > 0).map(m => m[0]);
  if(b.style !== 'essay' && b.majorCategory && !['novel', 'nonfiction'].includes(b.majorCategory) && !tags.includes('learn')) tags.push('learn');
  return { w: saved.w || (n <= -.8 ? 1 : n >= 1.2 ? 3 : 2), tags: Array.from(new Set(tags)), why, src: saved.src || '' };
}
const WEIGHTS = ['', '軽め', 'ふつう', '重め'];
const LENGTHS = [['s', '短い', p => p && p < 230], ['m', 'ふつう', p => p >= 230 && p < 400], ['l', '長い', p => p >= 400]];
const pick = { kind: '', w: 0, len: '', mood: '', skip: 0 };
const pickPool = () => books.filter(b => b.status === 'tsundoku' || (b.status === 'stay' && !isStopped(b)));
const kindFit = b => !pick.kind || (pick.kind === 'shinsho' ? b.format === 'shinsho' : pick.kind === 'essay' ? b.style === 'essay' : b.majorCategory === pick.kind);
function pickRank(){
  return pickPool().filter(kindFit).map(b => {
    const m = moodOf(b), pages = plusOf(b).totalPages || 0, ok = [];
    let s = 0;
    if(pick.w){ const d = Math.abs(m.w - pick.w); s += d === 0 ? 3 : d === 1 ? 0 : -3; if(!d) ok.push(WEIGHTS[m.w]); }
    if(pick.mood){ if(m.tags.includes(pick.mood)){ s += 3; ok.push(MOODS.find(x => x[0] === pick.mood)[1]); } else s -= 1; }
    if(pick.len){ const l = LENGTHS.find(x => x[0] === pick.len); if(l[2](pages)){ s += 2.5; ok.push(l[1]); } else if(pages) s -= 1.5; }
    const same = books.filter(x => x.id !== b.id && ratingOf(x) >= 4 && authorsOf(x)[0] && authorsOf(x)[0] === authorsOf(b)[0]);
    if(same.length){ s += .5; m.why.push('好きな著者'); }
    // 続きの巻は、前の巻を読み終えていないと出さない
    const k = seriesKey(b), before = k ? seriesMembers(k).filter(x => volOrder(seriesOf(x).vol) < volOrder(seriesOf(b).vol)) : [];
    if(before.some(x => x.status !== 'done')) s -= 20;
    return { b, m, s, ok, all: ok.length === [pick.w, pick.mood, pick.len].filter(Boolean).length };
  }).filter(x => x.s > -15).sort((a, c) => c.s - a.s || (a.b.createdAt || 0) - (c.b.createdAt || 0));
}
function drawPick(){
  const box = $('pickBody');
  if(!box) return;
  const pool = pickPool();
  const kinds = categories.filter(c => pool.some(b => b.majorCategory === c.id)).map(c => [c.id, c.label])
    .concat(pool.some(b => b.format === 'shinsho') ? [['shinsho', '新書']] : [], pool.some(b => b.style === 'essay') ? [['essay', 'エッセイ']] : []);
  const row = (key, label, list) => '<div class="v22-pr"><small>' + label + '</small><div>' + list.map(x => '<button type="button" class="v2-chip' + (pick[key] === x[0] ? ' on' : '') + '" data-pick="' + key + '" data-val="' + esc(x[0]) + '">' + esc(x[1]) + '</button>').join('') + '</div></div>';
  const all = pickRank(), at = all.length ? pick.skip % all.length : 0, show = all.slice(at, at + 3);
  box.innerHTML = row('kind', '種類', kinds) + row('w', '重さ', [[1, '軽め'], [2, 'ふつう'], [3, '重め']]) + row('len', '長さ', LENGTHS) + row('mood', '気分', MOODS) +
    (show.length && !show[0].all && (pick.w || pick.len || pick.mood) ? '<div class="v2-sub" style="margin-top:10px">ぴったりの本は' + (at ? 'もう' : '') + 'ないので、近い本です。</div>' : '') +
    (show.length ? show.map(x => '<div class="v22-new">' + coverHTML(x.b, 'data-pick-open="' + esc(x.b.id) + '"') + '<div class="t"><b data-pick-open="' + esc(x.b.id) + '">' + esc(oneLine(x.b.title)) + '</b><span>' + esc(x.b.author || '') + '</span><span>' + esc(x.m.why.join('・')) + '</span>' +
      '<div class="v22-acts"><button type="button" class="v2-btn small fill" data-pick-read="' + esc(x.b.id) + '">これを読む</button><button type="button" class="v2-link" data-pick-w="' + esc(x.b.id) + '">' + WEIGHTS[x.m.w] + (x.m.src === 'manual' ? '' : '（推定）') + ' 直す</button></div></div></div>').join('')
      : '<div class="v2-sub" style="padding:14px 0">' + (pool.length ? 'この種類の積読はありません。' : '積読がまだありません。') + '</div>') +
    (all.length > 3 ? '<button type="button" class="v2-btn" data-pick-more style="width:100%;margin-top:12px">ほかの本を見る（' + all.length + '冊）</button>' : '');
}
function openPick(){
  pick.skip = 0;
  const el = openSheet('気分で選ぶ', '<div id="pickBody"></div>');
  drawPick();
  el.querySelector('#pickBody').addEventListener('click', e => {
    const t = e.target.closest('[data-pick],[data-pick-open],[data-pick-read],[data-pick-w],[data-pick-more]');
    if(!t) return;
    const d = t.dataset;
    if(d.pick){ const v = d.pick === 'w' ? Number(d.val) : d.val; pick[d.pick] = pick[d.pick] === v ? (d.pick === 'w' ? 0 : '') : v; pick.skip = 0; }
    else if(d.pickOpen){ closeSheet(); openDetail(d.pickOpen); return; }
    else if(d.pickRead){ closeSheet(); makeReading(d.pickRead); return; }
    else if(d.pickW){ const m = moodOf(bookById(d.pickW)); updateBook(d.pickW, p => { p.mood = Object.assign({}, p.mood || {}, { w: m.w % 3 + 1, src: 'manual' }); }); showToast(WEIGHTS[m.w % 3 + 1] + 'にしました'); }
    else pick.skip += 3;
    drawPick();
  });
  askAiMoods();
}
// AIのキーがある端末では、内容を見て重さと気分をまとめて付ける（1冊1回だけ。自分で直した重さは変えない）
let moodAsking = false;
async function askAiMoods(){
  const list = pickPool().filter(b => !plusOf(b).mood || (plusOf(b).mood.src === 'manual' && !plusOf(b).mood.tags)).slice(0, 40);
  if(moodAsking || !list.length || !readOcrKey() || navigator.onLine === false) return;
  moodAsking = true;
  try{
    const prompt = '次の本それぞれについて、読むときの内容の重さ w（1=軽い 2=ふつう 3=重い。題材の深刻さと難しさで決め、ページ数では決めない）と、合う気分 tags（' + MOODS.map(m => m[0] + '=' + m[1]).join('、') + ' から0〜3個）を、[{"n":番号,"w":数,"tags":[]}] のJSONだけで返して。知らない本は返さない。\n' +
      list.map((b, i) => i + '. 『' + oneLine(b.title) + '』' + (b.author || '') + '：' + oneLine(b.synopsis || '').slice(0, 160)).join('\n');
    const r = await postGemini(ocrModelsForToday()[0], { contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 8192 } }, { cancelled: false, abort: null });
    if(r.status !== 200) return;
    const text = ((((r.data.candidates || [])[0] || {}).content || {}).parts || []).filter(p => p.text && !p.thought).map(p => p.text).join('');
    JSON.parse(text).forEach(x => {
      const b = list[x.n] && bookById(list[x.n].id);
      if(!b || ![1, 2, 3].includes(x.w)) return;
      if(!b.plus) b.plus = {};
      const was = b.plus.mood || {}, tags = (Array.isArray(x.tags) ? x.tags : []).filter(t => MOODS.some(m => m[0] === t));
      b.plus.mood = was.src === 'manual' ? Object.assign({}, was, { tags }) : { w: x.w, tags, src: 'ai' };
      cloudSetBook(b);
    });
    saveBooks(); drawPick();
  }catch(e){ console.warn('気分の推定に失敗しました', e); } finally { moodAsking = false; }
}

/* ---------- ホームの入口（1行だけ） ---------- */
const renderHomeV21 = renderHome;
renderHome = function(){
  renderHomeV21.apply(this, arguments);
  const bank = $('homeBody').querySelector('.home-bank');
  if(!bank) return;
  const n = unseenNew();
  bank.insertAdjacentHTML('beforebegin', '<div class="v22-home"><button type="button" class="v2-btn" data-v22h="pick">気分で選ぶ</button><button type="button" class="v2-btn" data-v22h="new">新刊' + (n ? '<i>' + n + '</i>' : '') + '</button></div>');
};
$('homeBody').addEventListener('click', e => {
  const t = e.target.closest('[data-v22h]');
  if(t) (t.dataset.v22h === 'pick' ? openPick : openNewBooks)();
});
if($('screenHome').classList.contains('active')) renderHome();
