/* =========================================================
   v21（2026-12-22）どの本でも：上下巻・シリーズ・短編集・エッセイ
   ① 話ごとの扱い：本ごとに「話ごとに書く／全体だけ書く」。話ごとに「感想なしで読んだ」も選べる
      plus.storyMode = 'each' | 'whole'（無ければ書き方から決める）、plus.storyRead = { 話のid: 1 }
   ② 話の名前の自動入力：読了の本・ISBNの無い本・書き方が空の小説も。見つからない本は目次をまとめて貼れる
   ③ 上下巻は「まとめて1つの感想」、1冊ずつ完結のシリーズは「巻ごとに感想」。plus.seriesMode = 'joined' | 'each'
   ④ 上巻を登録したとき・読み終えたときに、下巻をその場で足せる
   index.html → v2.js 〜 v20.js の後に読み込む。
========================================================= */

/* ---------- ① 話ごとの扱い ---------- */
const storyModeOf = b => plusOf(b).storyMode || (b.style === 'linked' || b.style === 'essay' ? 'whole' : 'each');
const storyWritten = s => !!(s.impression || s.rating);
const storyRead = (b, s) => storyWritten(s) || !!(plusOf(b).storyRead || {})[s.id];
const markStoryRead = (bookId, ids, on) => updateBook(bookId, p => {
  const m = Object.assign({}, p.storyRead || {});
  ids.forEach(id => { if(on) m[id] = 1; else delete m[id]; });
  p.storyRead = m;
});

const openStorySheetV20 = openStorySheet;
openStorySheet = function(bookId, storyId){
  openStorySheetV20(bookId, storyId);
  const b = bookById(bookId), st = b && (b.stories || []).find(x => x.id === storyId);
  const save = $('v2SheetBody').querySelector('#stSave');
  if(!st || !save || storyWritten(st)) return;
  const read = storyRead(b, st);
  save.insertAdjacentHTML('afterend', '<button type="button" class="v2-btn" id="stReadOnly" style="width:100%;margin-top:10px">' + (read ? '「読んだ」を取り消す' : '感想なしで「読んだ」にする') + '</button>');
  $('stReadOnly').addEventListener('click', () => {
    markStoryRead(bookId, [st.id], !read);
    closeSheet(); renderReading(); refreshActiveSafe();
  });
};

// 本の画面：感想のない話は1行にまとめ、押すとその話の画面が開く
function drawStoryCard(b){
  const body = $('detailBody'), list = b.stories || [];
  const first = body.querySelector('[data-find-key^="story:"]');
  if(!first){
    if(!STORY_STYLES.includes(b.style)) return;
    const card = document.createElement('div');
    card.className = 'info-card v21-stories';
    card.innerHTML = '<div class="ic-label">' + (b.style === 'essay' ? '収録されている章・エッセイ' : '収録されている話') + '</div><div class="v2-sub">' + (tocBusy.has(b.id) ? '目次を調べています…' : 'まだ入っていません。') + '</div>' + tocButtons(b);
    const at = body.querySelector('.spec-card');
    if(at) at.after(card); else body.appendChild(card);
    return;
  }
  const card = first.closest('.info-card');
  card.classList.add('v21-stories');
  const mode = storyModeOf(b), rest = list.filter(s => !storyRead(b, s));
  card.querySelectorAll('[data-find-key^="story:"]').forEach(el => {
    const st = list[Number(el.dataset.findKey.split(':')[1])];
    if(!st) return;
    el.dataset.v21Story = st.id;
    if(st.impression) return;
    const n = (b.memos || []).filter(m => m.storyId === st.id).length;
    el.className = 'v21-row';
    el.innerHTML = '<i>' + (list.indexOf(st) + 1) + '</i><b>' + esc(oneLine(st.title) || '（題なし）') + '</b>' + (n ? '<small>付箋' + n + '</small>' : '') +
      '<span>' + (st.rating ? '★' + st.rating.toFixed(1) : storyRead(b, st) ? '✓' : mode === 'each' ? '書く ›' : '') + '</span>';
  });
  const label = card.querySelector('.ic-label');
  const title = b.style === 'essay' ? '収録されている章・エッセイ' : '収録されている話';
  const written = list.filter(s => s.impression).length, read = list.length - rest.length;
  const head = document.createElement('div');
  head.className = 'v21-head';
  head.innerHTML = '<div class="v2-sub">' + [list.length + '話', read ? '読んだ ' + read : '', written ? '感想 ' + written : ''].filter(Boolean).join('・') + '</div>' +
    '<div class="v21-seg"><button type="button" data-v21="each" class="' + (mode === 'each' ? 'on' : '') + '">話ごとに書く</button><button type="button" data-v21="whole" class="' + (mode === 'whole' ? 'on' : '') + '">全体だけ書く</button></div>';
  label.textContent = title;
  label.after(head);
  const foot = (mode === 'each' && b.status === 'done' && rest.length ? '<button type="button" class="v2-link" data-v21="restread">残り' + rest.length + '話は感想なしでよい</button>' : '') + tocButtons(b);
  // 全体だけ書く本は、話の一覧を畳んでおく（感想を書いた話はそのまま出す）
  const rows = Array.from(card.querySelectorAll('.v21-row'));
  if(mode === 'whole' && rows.length){
    const fold = document.createElement('details');
    fold.className = 'v21-fold';
    fold.innerHTML = '<summary>' + (written ? '感想を書いていない話' : '話の一覧') + '（' + rows.length + '）</summary>';
    rows.forEach(r => fold.appendChild(r));
    card.appendChild(fold);
  }
  card.insertAdjacentHTML('beforeend', foot);
}
const tocButtons = b => '<div class="v21-tools"><button type="button" class="v2-btn small" data-v21="toc">話の名前を自動で探す</button><button type="button" class="v2-btn small" data-v21="paste">目次をまとめて貼る</button></div>';

const renderDetailBodyV20 = renderDetailBody;
renderDetailBody = function(b){
  const r = renderDetailBodyV20.apply(this, arguments);
  drawStoryCard(b);
  return r;
};
$('detailBody').addEventListener('click', e => {
  const b = bookById(currentDetailId);
  const t = e.target.closest('[data-v21]'), row = e.target.closest('[data-v21-story]');
  if(!b || (!t && !row)) return;
  e.stopPropagation();
  if(!t){ openStorySheet(b.id, row.dataset.v21Story); return; }
  const act = t.dataset.v21;
  if(act === 'each' || act === 'whole') updateBook(b.id, p => { p.storyMode = act; });
  else if(act === 'restread') markStoryRead(b.id, (b.stories || []).filter(s => !storyRead(b, s)).map(s => s.id), true);
  else if(act === 'toc'){ fillToc(b.id, {}); }
  else if(act === 'paste'){ openPasteToc(titles => { writeStories(b.id, list => mergeToc(list, titles)); refreshActive(); }); return; }
  else if(act === 'volmode') updateSeries(b, p => { p.seriesMode = isJoined(b) ? 'each' : 'joined'; });
  else if(act === 'voladd'){ openVolumeSheet(b.id); return; }
  else if(act === 'volnext'){ const n = nextVolOf(b); if(n){ makeReading(n.id, true); startSession(n.id); } return; }
  refreshActive();
}, true);

// 読書の画面：「読んだ → 次の話へ」
const drawStoryBoxV20 = drawStoryBox;
drawStoryBox = function(el, s, b){
  drawStoryBoxV20(el, s, b);
  const box = el.querySelector('.v14-story');
  if(!box) return;
  const list = b.stories || [], cur = list.find(x => x.id === s.storyId);
  box.querySelectorAll('.v14-schip[data-sid]').forEach(c => { const x = list.find(y => y.id === c.dataset.sid); c.classList.toggle('done', !!x && storyRead(b, x)); });
  if(cur){
    const write = box.querySelector('.v14-story-write');
    const row = document.createElement('div');
    row.className = 'v21-now';
    write.replaceWith(row);
    write.textContent = cur.impression ? '感想を直す' : 'この話の感想';
    row.appendChild(write);
    row.insertAdjacentHTML('beforeend', '<button type="button" class="v2-btn fill" data-v21r="next">' + (list.some(x => x.id !== cur.id && !storyRead(b, x)) ? '読んだ → 次の話へ' : 'この話を読んだ') + '</button>');
    const on = box.querySelector('.v14-schip.on'), wrap = box.querySelector('.v14-schips');
    if(on && wrap) wrap.scrollLeft = Math.max(0, on.offsetLeft - wrap.offsetLeft - 20);
  } else if(!list.length){
    const add = box.querySelector('.v14-story-empty');
    if(add) add.insertAdjacentHTML('beforeend', '<button type="button" class="v2-link" data-v21r="paste">目次を貼る</button>');
  }
};
$('readingOverlay').addEventListener('click', e => {
  const t = e.target.closest('[data-v21r]'), s = activeSession;
  if(!t || !s) return;
  const b = bookById(s.bookId);
  if(!b) return;
  if(t.dataset.v21r === 'paste'){ openPasteToc(titles => { writeStories(b.id, list => mergeToc(list, titles)); renderReading(); }); return; }
  markStoryRead(b.id, [s.storyId], true);
  const now = bookById(b.id), list = now.stories || [], i = list.findIndex(x => x.id === s.storyId);
  const next = list.slice(i + 1).concat(list.slice(0, Math.max(0, i))).find(x => !storyRead(now, x));
  s.storyId = next ? next.id : '';
  writeJSON(SESSION_KEY, s);
  renderReading();
  showToast(next ? '次は『' + (oneLine(next.title) || '題なし') + '』' : '全部の話を読みました');
});

// 編集画面：感想のない話は1行に。「感想」を押すと欄が開く
const buildFormStoryCardV20 = buildFormStoryCard;
buildFormStoryCard = function(story){
  const card = buildFormStoryCardV20(story);
  const open = document.createElement('button');
  open.type = 'button'; open.className = 'v21-open'; open.textContent = '感想';
  open.addEventListener('click', () => card.classList.remove('v21-mini'));
  card.querySelector('.story-title').after(open);
  if(story && story.title && !story.impression && !story.rating) card.classList.add('v21-mini');
  return card;
};
const writeStoriesV20 = writeStories;
writeStories = function(bookId, fn){
  writeStoriesV20(bookId, fn);
  document.querySelectorAll('#storyList .story-card.v21-mini').forEach(c => { if(c.querySelector('.story-impression').value || Number(c.dataset.rating)) c.classList.remove('v21-mini'); });
};

/* ---------- ② 話の名前の自動入力 ---------- */
// 行頭の番号と行末のページだけを外す（「三月十日」「1Q84」のような題の数字は残す）
const cleanTocLine = t => String(t || '').normalize('NFC').replace(/^[\s　・●■◆○◇]+/, '')
  .replace(/^第[0-9０-９一二三四五六七八九十百]+[章話編部回][\s　.．、:：]*/, '')
  .replace(/^[0-9０-９]{1,3}(?:[.．、:：)）]+[\s　]*|[\s　]+)(?=\S)/, '')
  .replace(/[\s　]*[…‥・.．\-―─]{2,}[\s　]*[0-9０-９]*[\s　]*$/, '').replace(/[\s　]+[0-9０-９]{1,4}$/, '').trim();
const cleanToc = lines => {
  const seen = new Set();
  return lines.map(cleanTocLine).filter(t => t && t.length <= 60 && !TOC_SKIP.test(t) && !/^[0-9０-９]+$/.test(t) && !seen.has(normTitle(t)) && seen.add(normTitle(t)));
};
tocFromOpenBd = async function(isbn){
  const data = JSON.parse(await fetchText('https://api.openbd.jp/v1/get?isbn=' + isbn));
  const tc = (((data && data[0] || {}).onix || {}).CollateralDetail || {}).TextContent || [];
  const raw = (tc.find(t => t.TextType === '04') || {}).Text || '';
  return cleanToc(raw.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').split(/\n|／/));
};
const findTocV20 = findToc;
findToc = async function(b){
  const r = await findTocV20(b);
  r.list = r.list.filter(t => !TOC_SKIP.test(t));
  return r;
};
function openPasteToc(done){
  const el = openSheet('目次をまとめて貼る',
    '<div class="v2-sub" style="margin-bottom:10px">1行に1つずつ。番号とページ数は自動で外します。<br>iPhoneなら、下の欄を長押しして「テキストをスキャン」を選ぶと、本の目次をカメラで読み取れます。</div>' +
    '<textarea class="v2-input" id="tocPaste" rows="9" placeholder="1 違う羽の鳥 …… 5&#10;2 ロマンス☆ …… 57"></textarea>' +
    '<div class="v2-sub" id="tocCount" style="margin-top:8px"></div>' +
    '<button type="button" class="v2-btn fill" id="tocSave" style="width:100%;margin-top:12px;padding:14px">入れる</button>');
  const read = () => cleanToc(el.querySelector('#tocPaste').value.split('\n'));
  el.querySelector('#tocPaste').addEventListener('input', () => { const l = read(); $('tocCount').textContent = l.length ? l.length + '話：' + l.join('／') : ''; });
  el.querySelector('#tocSave').addEventListener('click', () => {
    const l = read();
    if(!l.length){ showToast('話の名前を入れてください'); return; }
    closeSheet(); done(l);
    showToast(l.length + '話を入れました');
  });
}
if($('v14TocBtn')){
  $('v14TocBtn').insertAdjacentHTML('afterend', '<button class="add-memo-btn v14-toc-btn" type="button" id="v21PasteBtn">目次をまとめて貼る</button>');
  $('v21PasteBtn').addEventListener('click', () => openPasteToc(titles => {
    const have = new Set(Array.from(document.querySelectorAll('#storyList .story-title')).map(i => normTitle(i.value)));
    titles.filter(t => !have.has(normTitle(t))).forEach(t => addStory({ id: genCatId('s'), title: t, summary: '', impression: '', rating: 0 }));
    scheduleAutosave();
  }));
}
// 裏で話の名前を入れる。書き方が空の小説は、収録作品が3つ以上あれば「短編集」にする
const isChapterList = list => list.filter(t => /^(第.{1,4}[章部話]|[0-9０-９]+|[一二三四五六七八九十]+|.{0,6}月.{0,6}|プロローグ|エピローグ)$/.test(t)).length * 2 > list.length;
const wantsToc = b => !(b.stories || []).length && (STORY_STYLES.includes(b.style) || (!b.style && b.majorCategory === 'novel'));
async function autoToc(id){
  const b = bookById(id);
  if(!b || !wantsToc(b)) return;
  if(b.style){ await fillToc(id, { quiet: true }); return; }
  try{
    const r = await tocQueue(() => findToc(b));
    if(!r.ok) return;
    const tried = readJSON(TOC_KEY, {}); tried[id] = Date.now(); writeJSON(TOC_KEY, tried);
    const now = bookById(id);
    if(!now || !wantsToc(now) || now.style || r.list.length < 3 || isChapterList(r.list) || formOpenFor(id)) return;
    now.style = 'short';
    writeStories(id, list => mergeToc(list, r.list));
    refreshActiveSafe();
    showToast('『' + oneLine(now.title) + '』は短編集でした。' + r.list.length + '話を入れました');
  }catch(e){ console.warn('話の名前を調べられませんでした', e); }
}
// 開いたあと1回に6冊まで（v14 の分＝未読了でISBNのある本 とは重ならない）
setTimeout(() => {
  if(navigator.onLine === false) return;
  const tried = readJSON(TOC_KEY, {});
  books.filter(b => wantsToc(b) && !(b.status === 'done' && b.style === 'essay') && !(b.status !== 'done' && b.style && b.isbn) && !(tried[b.id] && Date.now() - tried[b.id] < 30 * 86400000))
    .slice(0, 6).forEach(b => autoToc(b.id));
}, 15000);

/* ---------- ③ 上下巻か、1冊ずつのシリーズか ---------- */
const parseSeriesTitleV20 = parseSeriesTitle;
parseSeriesTitle = function(title){
  const r = parseSeriesTitleV20(title);
  if(r) return r;
  const m = /^(.+?)[\s　:：]*(?:BOOK|VOL\.?|PART)[\s　]*([0-9]{1,2})$/i.exec(oneLine(title).normalize('NFKC').trim());
  return m ? { name: m[1].trim(), vol: m[2] } : null;
};
function isJoined(b){
  const s = seriesOf(b), mode = plusOf(b).seriesMode;
  if(!s) return false;
  return mode ? mode === 'joined' : !!VOL_ORDER[s.vol] || /BOOK\s*\d+$/i.test(oneLine(b.title).normalize('NFKC'));
}
const updateSeries = (b, fn) => { const set = seriesMembers(seriesKey(b)); const mode = {}; fn(mode); set.forEach(x => updateBook(x.id, p => Object.assign(p, mode))); };
const seriesListOfV20 = seriesListOf;
seriesListOf = function(b){ return b && isJoined(b) ? seriesListOfV20(b) : []; };
function nextVolOf(b){
  const k = seriesKey(b);
  if(!k) return null;
  const list = seriesMembers(k), i = list.findIndex(x => x.id === b.id);
  return list.slice(i + 1).find(x => x.status !== 'done') || null;
}
const seriesDetailHTMLV20 = seriesDetailHTML;
seriesDetailHTML = function(b){
  const s = seriesOf(b);
  if(!s) return '';
  const next = nextVolOf(b), joined = isJoined(b), many = seriesMembers(seriesKey(b)).length > 1;
  const html = seriesDetailHTMLV20(b) || '<div class="info-card"><div class="ic-label">シリーズ『' + esc(s.name) + '』' + esc(volText(s.vol)) + '</div></div>';
  return html.replace(/<\/div>$/, '<div class="v21-tools">' +
    (b.status === 'done' && next ? '<button type="button" class="v2-btn small fill" data-v21="volnext">続けて' + esc(volText(seriesOf(next).vol) || '次') + 'を読む</button>' : '') +
    '<button type="button" class="v2-btn small" data-v21="voladd">ほかの巻を足す</button></div>' +
    (many ? '<button type="button" class="v2-link" data-v21="volmode">' + (joined ? 'いま：全巻まとめて1つの感想 → 巻ごとに書くに変える' : 'いま：巻ごとに感想 → 全巻まとめて1つに変える') + '</button>' : '') + '</div>');
};

/* ---------- ④ ほかの巻を足す ---------- */
const normVol = v => String(v || '').normalize('NFKC').replace(/[()（）\s]|BOOK|VOL\.?|巻|第/gi, '');
const okVol = v => !!VOL_ORDER[v] || (/^\d{1,2}$/.test(v) && +v > 0);
function missingPair(b){
  const s = seriesOf(b);
  if(!s) return [];
  const pair = { '上': ['下'], '中': ['下'], '前編': ['後編'], '下': ['上'], '後編': ['前編'] }[s.vol] || [];
  const have = new Set(seriesMembers(seriesKey(b)).map(x => seriesOf(x).vol));
  return pair.filter(v => !have.has(v));
}
async function findVolumes(b){
  const s = seriesOf(b), who = foldForMatch(authorsOf(b)[0] || ''), want = foldForMatch(s.name);
  const items = await fetchNdl({ title: s.name, cnt: 50, mediatype: 'books' });
  const out = new Set(items.filter(i => i.paper && foldForMatch(i.title) === want && (!who || (i.authors || []).some(a => { const f = foldForMatch(a); return f && (f.includes(who) || who.includes(f)); })))
    .map(i => normVol(i.volume)).filter(okVol));
  // 文庫で分け方が違うことがあるので、上下で持っている本には上下だけ、数字の本には数字だけを出す
  const word = !!VOL_ORDER[s.vol];
  const list = Array.from(out).filter(v => !!VOL_ORDER[v] === word).sort((a, c) => volOrder(a) - volOrder(c));
  // 数字の巻は、登録の抜けがあっても最後の巻まで続けて出す
  return word || !list.length ? list : Array.from({ length: +list[list.length - 1] }, (_, i) => String(i + 1));
}
function addVolumes(baseId, vols){
  const base = bookById(baseId), s = base && seriesOf(base);
  if(!s) return [];
  const have = new Set(seriesMembers(seriesKey(base)).map(x => seriesOf(x).vol));
  const joined = isJoined(base), mode = plusOf(base).seriesMode, added = [];
  // 題名の形（全角かっこ・BOOK など）は、いまの本に合わせる
  const t = oneLine(base.title).trim(), at = t.normalize('NFKC').lastIndexOf(s.vol);
  const titleOf = v => at > 0 && t.normalize('NFKC').length === t.length && seriesKey(base) === foldText((parseSeriesTitle(t) || {}).name || '').str + '|' + foldText(authorsOf(base)[0] || '').str
    ? t.slice(0, at) + v + t.slice(at + s.vol.length) : s.name + '（' + v + '）';
  vols.filter(v => !have.has(v)).forEach(v => {
    const nb = normalizeAndMigrateBook({ id: uid(), title: titleOf(v), author: base.author, publisher: base.publisher, status: 'reading', tsundoku: true,
      majorCategory: base.majorCategory, minorCategories: (base.minorCategories || []).slice(), format: base.format, style: base.style, kikkake: joined ? base.kikkake || '' : '',
      createdAt: Date.now() + added.length + 1, coverColorIndex: base.coverColorIndex, reviewV: BOOK_REVIEW_VERSION,
      plus: Object.assign({ series: { name: s.name, vol: v } }, mode ? { seriesMode: mode } : {}) }, books.length, books.length + 1).book;
    books.push(nb); added.push(nb);
  });
  if(!added.length) return added;
  updateBook(baseId, p => { p.series = { name: s.name, vol: s.vol }; if(joined && base.status === 'done' && p.phase === 'wait' && laterVols(base).length) delete p.phase; });
  added.forEach((nb, i) => { cloudSetBook(nb); setTimeout(() => findVolumeIsbn(nb.id, s.name), i * 3500); });
  return added;
}
function openVolumeSheet(bookId, opts){
  const b = bookById(bookId), s = b && seriesOf(b);
  if(!s) return;
  opts = opts || {};
  const have = new Set(seriesMembers(seriesKey(b)).map(x => seriesOf(x).vol));
  const word = !!VOL_ORDER[s.vol];
  let vols = word ? missingPair(b) : [], busy = true;
  const picked = new Set(vols);
  if(!word && /^\d+$/.test(s.vol)){
    const n = String(Math.max(...Array.from(have).map(v => +v || 0)) + 1);
    vols = [n]; picked.add(n);
  }
  const el = openSheet(opts.title || 'ほかの巻を足す', '<div class="v2-sub" style="margin-bottom:10px">『' + esc(s.name) + '』' + (opts.text || 'の、足りない巻を「積読」に入れます。') + '</div><div class="v2-chips" id="volPick"></div><div class="v2-sub" id="volNote" style="margin-top:8px"></div>' +
    (opts.read ? '<button type="button" class="v2-btn fill" id="volRead" style="width:100%;margin-top:14px;padding:14px">足して、続けて読む</button>' : '') +
    '<button type="button" class="v2-btn' + (opts.read ? '' : ' fill') + '" id="volSave" style="width:100%;margin-top:10px;padding:13px">積読に入れる</button>' +
    '<button type="button" class="v2-btn quiet" id="volSkip" style="width:100%;margin-top:8px">' + (opts.skip || 'いまはいい') + '</button>');
  const box = el.querySelector('#volPick'), note = el.querySelector('#volNote');
  const draw = () => {
    if(!box.isConnected) return;
    box.innerHTML = vols.map(v => '<button type="button" class="v2-chip' + (picked.has(v) ? ' on' : '') + '" data-v="' + esc(v) + '">' + esc(volText(v)) + '</button>').join('');
    note.textContent = busy ? 'ほかに出ている巻を調べています…' : vols.length ? '' : '足りない巻は見つかりませんでした。';
  };
  box.addEventListener('click', e => { const c = e.target.closest('[data-v]'); if(!c) return; if(!picked.delete(c.dataset.v)) picked.add(c.dataset.v); draw(); });
  const save = read => {
    const list = vols.filter(v => picked.has(v));
    if(!list.length){ showToast('足す巻を選んでください'); return; }
    const added = addVolumes(bookId, list);
    closeSheet(); refreshActive();
    showToast(added.map(x => volText(seriesOf(x).vol)).join('・') + 'を積読に入れました');
    if(read && added[0]){ makeReading(added[0].id, true); startSession(added[0].id); }
  };
  el.querySelector('#volSave').addEventListener('click', () => save(false));
  if(opts.read) el.querySelector('#volRead').addEventListener('click', () => save(true));
  el.querySelector('#volSkip').addEventListener('click', () => { closeSheet(); if(opts.onSkip) opts.onSkip(); });
  draw();
  findVolumes(b).then(found => {
    if(found.length){
      const list = found.filter(v => !have.has(v));
      // 国会図書館に載っている巻だけにする（最終巻より先の「次の巻」を出さない）
      if(!word){ Array.from(picked).forEach(v => { if(!list.includes(v)) picked.delete(v); }); vols = list; }
      else { vols = Array.from(new Set(vols.concat(list))).sort((a, c) => volOrder(a) - volOrder(c)); list.forEach(v => picked.add(v)); }
    }
  }).catch(e => console.warn('ほかの巻を調べられませんでした', e)).finally(() => { busy = false; draw(); });
}
// 上巻だけ持っていて読み終えたとき：下巻をその場で足して続ける
const markDoneV20 = markDone;
markDone = function(id){
  const b = bookById(id);
  const s = b && b.status !== 'done' && isJoined(b) ? seriesOf(b) : null;
  if(!s || !['上', '中', '前編'].includes(s.vol) || !missingPair(b).length || laterVols(b).length){ markDoneV20(id); return; }
  b.status = 'done';
  if(!b.endDate) b.endDate = todayStr();
  if(!b.plus) b.plus = {};
  if(!b.plus.phase){ b.plus.phase = 'wait'; b.plus.phaseAt = Date.now(); }
  saveBooks(); cloudSetBook(b); autoFillBookInfo(); refreshActive();
  openVolumeSheet(id, { read: true, title: volText(s.vol) + 'を読み終えました', text: 'の続きの巻が、まだ本棚にありません。', skip: '続きは読まない（感想を書く）', onSkip: () => openDoneSheet(id) });
};

// 検索・バーコードで選んだ本の巻（上・下など）が題名に入っていなければ足す
const applyLookedUpBookV20 = applyLookedUpBook;
applyLookedUpBook = function(book, token){
  const v = normVol(book && book.volume);
  if(book && book.title && okVol(v) && !parseSeriesTitle(book.title)) book = Object.assign({}, book, { title: book.title + '（' + v + '）' });
  return applyLookedUpBookV20.call(this, book, token);
};
// 登録したあと（v20 の「登録する」から呼ぶ）
function afterRegister(b){
  setTimeout(() => autoToc(b.id), 1500);
  if(isJoined(b) && missingPair(b).length) setTimeout(() => {
    if(!sheet.classList.contains('show') && !activeSession) openVolumeSheet(b.id, { title: missingPair(b).map(volText).join('・') + 'も入れておく？' });
  }, 600);
}

if($('screenDetail') && $('screenDetail').classList.contains('active') && bookById(currentDetailId)) renderDetailBody(bookById(currentDetailId));
