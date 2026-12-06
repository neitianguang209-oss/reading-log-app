/* =========================================================
   v10（2026-12-06）：調べものの精度を上げる
   ・辞書サイト（コトバンク・Weblio）の結果を、中継（Supabase の word-lookup）を通してこの画面に出す
   ・ウィキペディアは「同じ名前の別のもの」（曲・映画・数の単位など）を拾いやすいので、
     国語辞典を先にし、ウィキペディアは見出しがぴったりのときだけ・順位は下げる
   ・見出しが調べた言葉と違うもの、作品名・会社名の説明は下げ、本の分野の言葉が多い意味を上げる
   ・「近い項目」は、調べた言葉を含むものだけ（関係のない言葉は出さない）
   index.html → v2.js 〜 v9.js の後に読み込む。
========================================================= */

const WORD_LOOKUP_URL = 'https://gzayrjlhruhvklsidraw.supabase.co/functions/v1/word-lookup';
async function dictLookup(word){
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 15000);
  try{
    const res = await fetch(WORD_LOOKUP_URL + '?w=' + encodeURIComponent(word), { headers: { apikey: SB_KEY }, signal: ctl.signal });
    if(!res.ok) return null;
    const j = await res.json();
    return Array.isArray(j.entries) ? j.entries : null;
  } catch(_) { return null; } finally { clearTimeout(timer); }
}

// 比べるための形（カタカナ→ひらがな・全角半角・記号を外す）
const lkFold = s => (typeof foldText === 'function' ? foldText(String(s || '')).str :String(s || '').normalize('NFKC').toLowerCase().replace(/[\s・‐\-ー]/g, ''));
// 辞書の見出し「しゅん‐じゅん【×逡巡】」「止揚【しよう】」から、言葉そのものを取り出す
function headWords(head){
  const h = String(head || '').split('\n')[0];
  const out = [];
  (h.match(/【([^】]+)】/g) || []).forEach(x => out.push(x.slice(1, -1)));
  out.push(h.replace(/【[^】]*】|〔[^〕]*〕|［[^］]*］|\([^)]*\)|（[^）]*）/g, ''));
  return out.map(x => x.replace(/[×▽△‐‥・〈〉]/g, '').trim()).filter(Boolean);
}
// 「〜する」などを外した形（辞書の見出しと比べるとき用）
const lkStem = w => w.replace(/(する|した|して|される|された|させる|しない|な|に|だ|である)$/, '') || w;

// 本の手がかり（分野の名前・題名の言葉・分野ごとのよく出る言葉）。1文字の「学」などは入れない
// 「行動経済学」のような長い言葉は「行動」「経済」…の2文字ずつも手がかりにする
function lookCtxWords(){
  const base = lookWords().filter(w => w.length >= 2);
  const parts = [];
  base.forEach(w => { if(/^[一-鿿]{4,}$/.test(w)) for(let i = 0; i + 2 <= w.length; i++) parts.push(w.slice(i, i + 2)); });
  const out = base.map(w => ({ w, k: 3 }));
  parts.forEach(w => { if(!base.includes(w)) out.push({ w, k: 1 }); });   // 2文字ずつのかけらは弱めに
  return out;
}
// 辞書ではないもの（活用形の一覧・人名の読み方など）
const NOT_DICT = /活用形|人名読み方|読み方字典|英和|和英|翻訳|例文|類語/;

const GENERAL_DICT = /大辞泉|大辞林|日本国語大辞典|国語辞典|実用日本語表現辞典|新語時事用語|難読語|字通|Wiktionary|三省堂|明鏡|新明解|ことわざ|四字熟語|故事成語/;
const ENCYC_DICT = /百科|ニッポニカ|ブリタニカ|マイペディア|知恵蔵|現代用語|共同通信|イミダス|imidas|世界大百科/;
// 作品・会社・人の名前の説明（「同じ名前の別のもの」）の書き出し
const PROPER_HEAD = /(楽曲|シングル|アルバム|映画|テレビドラマ|漫画|アニメ|ゲームソフト|ロックバンド|バンド|歌手|音楽ユニット|株式会社|企業|政治家|俳優|選手|小説|作品|番組)(である|。)|数の単位|命数法/;

function scoreEntry(e, word, ctx){
  const w = lkFold(word), ws = lkFold(lkStem(word));
  const heads = headWords(e.head).map(lkFold);
  const text = String(e.text || '');
  let s = 0;
  if(heads.some(h => h === w || h === ws)) s += 30;
  else if(new RegExp('別表記：[^\\n]*' + word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(text)) s += 22;
  else if(heads.some(h => h.includes(ws) || ws.includes(h))) s += 8;
  else s -= 25;                                   // 見出しが違う言葉
  if(e.src === 'wikipedia') s += 2;
  else if(/大辞泉|大辞林|日本国語大辞典/.test(e.dict)) s += 22;
  else if(GENERAL_DICT.test(e.dict)) s += 18;
  else if(ENCYC_DICT.test(e.dict)) s += 12;
  else if(/ウィキペディア|Wikipedia/.test(e.dict)) s += 2;
  else s += 6;                                    // 分野ごとの専門の辞書
  const lead = text.replace(/^出典[^\n]*\n?/, '').slice(0, 70);
  if(PROPER_HEAD.test(lead)) s -= 22;
  if(/^([⇒→]|参照[:：])/.test(text) && text.length < 30) s -= 12;   // 「⇒アウフヘーベン」「参照：leverage」だけの項目
  if(/曖昧さ回避|この項目では/.test(text.slice(0, 120))) s -= 8;
  // 本の分野の言葉が、辞書の名前や説明に出てくるほど上げる
  let hit = 0;
  ctx.forEach(c => { if(e.dict.includes(c.w)) hit += 3 * c.k; hit += c.k * Math.min(2, text.split(c.w).length - 1); });
  s += Math.min(18, hit * 2);
  return s;
}

// ウィキペディア：見出しがぴったり（転送を含む）のときだけ。曖昧さ回避なら「言葉（分野）」の形の項目から選ぶ
async function wikiMeaningStrict(word){
  const intro = async title => {
    const j = await wikiJSON('ja.wikipedia.org', 'action=query&prop=extracts|pageprops&ppprop=disambiguation&explaintext=1&exintro=1&redirects=1&titles=' + encodeURIComponent(title));
    const p = Object.values((j.query || {}).pages || {})[0] || {};
    const text = (p.extract || '').trim();
    return { title: p.title || title, text, ambiguous: !!(p.pageprops && 'disambiguation' in p.pageprops) || /曖昧さ回避/.test(text) };
  };
  const exact = await intro(word);
  if(exact.text && !exact.ambiguous){
    // 転送先が別の言葉（例：「〇〇」→ 人名）のときは、その言葉の説明ではないことがある
    const same = lkFold(exact.title).includes(lkFold(lkStem(word))) || exact.text.slice(0, 80).includes(word);
    return same ? { title: exact.title, text: exact.text, others: [] } : { title: '', text: '', others: [exact.title] };
  }
  if(!exact.ambiguous) return { title: '', text: '', others: [] };
  const links = await wikiJSON('ja.wikipedia.org', 'action=query&prop=links&plnamespace=0&pllimit=80&redirects=1&titles=' + encodeURIComponent(exact.title));
  const near = ((Object.values((links.query || {}).pages || {})[0] || {}).links || []).map(x => x.title)
    .filter(t => t !== exact.title && (t.startsWith(word + ' (') || t.startsWith(word + '（') || t.startsWith(word + '_(')) && !/曖昧さ回避|一覧/.test(t)).slice(0, 20);
  if(!near.length) return { title: '', text: '', others: [] };
  const j = await wikiJSON('ja.wikipedia.org', 'action=query&prop=extracts&explaintext=1&exintro=1&exlimit=20&redirects=1&titles=' + encodeURIComponent(near.join('|')));
  const pages = Object.values((j.query || {}).pages || {}).filter(p => p.extract);
  if(!pages.length) return { title: '', text: '', others: near.slice(0, 5) };
  const ctx = lookCtxWords();
  const sc = p => scoreEntry({ src: 'wikipedia', dict: p.title, head: word, text: p.extract }, word, ctx) + (ctx.some(c => c.k === 3 && p.title.includes(c.w)) ? 10 : 0);
  pages.sort((x, y) => sc(y) - sc(x));
  return { title: pages[0].title, text: pages[0].extract.trim(), others: pages.slice(1, 6).map(p => p.title) };
}

// 見つからないときの「もしかして」：ウィキペディアの綴りの提案と、調べた言葉を含む項目だけ
async function lookSuggest(word){
  const j = await wikiJSON('ja.wikipedia.org', 'action=query&list=search&srlimit=10&srinfo=suggestion&srsearch=' + encodeURIComponent(word));
  const out = [];
  const sug = ((j.query || {}).searchinfo || {}).suggestion;
  if(sug && sug !== word) out.push(sug);
  const ws = lkFold(lkStem(word));
  ((j.query || {}).search || []).forEach(x => { if(lkFold(x.title).includes(ws) && x.title !== word) out.push(x.title); });
  return Array.from(new Set(out)).slice(0, 5);
}

const SRC_NAME = { kotobank: 'コトバンク', weblio: 'Weblio', wikipedia: 'ウィキペディア', wiktionary: 'ウィクショナリー' };
const cleanLookText = t => String(t || '').replace(/^出典[:：][^\n]*\n?/, '').replace(/^この項目では[^\n]*\n?/, '').trim();
function entryCardHTML(e, word, max, best){
  const head = headWords(e.head)[0] || e.head || '';
  const label = e.dict + (head && lkFold(head) !== lkFold(word) && lkFold(head) !== lkFold(lkStem(word)) ? '（' + head + '）' : '');
  const src = e.dict + '（' + (SRC_NAME[e.src] || e.src) + '）';
  const text = cleanLookText(e.text);
  const ptr = /^[⇒→]\s*(\S+)/.exec(text);
  const more = e.url ? ' <a class="look-src" href="' + esc(e.url) + '" target="_blank" rel="noopener">' + (SRC_NAME[e.src] || '') + 'で見る</a>' : '';
  return '<div class="look-card' + (best ? ' best' : '') + '" data-src="' + esc(src) + '"><small>' + (best ? '<span class="look-best">いちばん合いそうな意味</span>' : '') + esc(label) + more + '</small>' +
    esc(text.length > max ? text.slice(0, max) + '…' : text) +
    (ptr ? '<button type="button" class="look-hit" data-hit="' + esc(ptr[1].replace(/[。、]$/, '')) + '">「' + esc(ptr[1].replace(/[。、]$/, '')) + '」を調べる</button>' : '') +
    saveRowHTML + '</div>';
}

showMeaning = async function(word){
  ui.lookShown = word;
  const head = lookHeadHTML(word);
  const draw = html => drawLook(word, head + html);
  if(ui.lookTab === 'img'){
    draw('<div class="v2-sub">画像を探しています…</div>');
    const imgs = await lookImages(word);
    draw(imgs.length ? '<div class="look-imgs">' + imgs.map(x => '<a href="' + esc(x.url) + '" target="_blank" rel="noopener"><img src="' + esc(x.src) + '" alt="" loading="lazy"><span>' + esc(x.title) + '</span></a>').join('') + '</div>'
      : '<div class="v2-sub">ウィキペディアに画像が見つかりませんでした。上の「Google画像」で探せます。</div>');
    return;
  }
  // 用語集に残っていても、v10 より前に残したもの（違う意味を拾っていたことがある）は調べ直す
  const savedAny = glossaryOf(word);
  const saved = savedAny && savedAny.v >= 2 ? savedAny : null;
  const savedCard = saved ? '<div class="look-card saved" data-src="' + esc(saved.src || '用語集') + '"><small>用語集（' + mdText(dateOfMs(saved.at)) + '・『' + esc(oneLine(saved.book.title)) + '』で調べた）</small>' + esc(saved.text) + saveRowHTML + '</div>' : '';
  const q = encodeURIComponent(word);
  const links = '<div class="look-links">' + lookLink('コトバンク', 'https://kotobank.jp/search?q=' + q) + lookLink('Weblio', 'https://www.weblio.jp/content/' + q) + '</div>';
  if(saved && ui.lookAgain !== word){
    draw(savedCard + '<button type="button" class="v2-link" data-relook="' + esc(word) + '">辞書とウィキペディアで調べ直す</button>' + links);
    return;
  }
  ui.lookAgain = '';
  draw('<div class="v2-sub">辞書（コトバンク・Weblio）とウィキペディアで調べています…</div>');
  const [dict, wiki] = await Promise.all([dictLookup(word), wikiMeaningStrict(word)]);
  if(ui.lookShown !== word || ui.lookTab === 'img') return;
  let entries = (dict || []).filter(e => !NOT_DICT.test(e.dict));
  // 中継に届かないとき・辞書に無いときは、ウィクショナリー（辞書）を直接見る
  if(!entries.length){
    const wk = japanesePart(await wikiExtract('ja.wiktionary.org', word).catch(() => ''));
    if(ui.lookShown !== word) return;
    if(wk) entries.push({ src: 'wiktionary', dict: 'ウィクショナリー（辞書）', head: word, text: wk, url: 'https://ja.wiktionary.org/wiki/' + q });
  }
  if(wiki.text) entries = entries.filter(e => !/ウィキペディア|Wikipedia/.test(e.dict));   // Weblio に載っている写しと重ねない
  if(wiki.text) entries.push({ src: 'wikipedia', dict: 'ウィキペディア', head: wiki.title, text: wiki.text, url: 'https://ja.wikipedia.org/wiki/' + encodeURIComponent(wiki.title) });
  const ctx = lookCtxWords();
  entries.forEach((e, i) => { e.score = scoreEntry(e, word, ctx); e.order = i; });
  entries.sort((a, c) => c.score - a.score || a.order - c.order);
  // 見出しが違う言葉のもの（点が低いもの）は、ほかに合うものがあれば奥にしまう
  // 上に出す3つは、同じ辞書が重ならないように選ぶ
  const good = entries.filter(e => e.score >= 20);
  const shown = [];
  (good.length ? good : entries).forEach(e => { if(shown.length < 3 && !shown.some(x => x.dict === e.dict)) shown.push(e); });
  const rest = entries.filter(e => !shown.includes(e));
  let html = '';
  shown.forEach((e, i) => { html += entryCardHTML(e, word, i === 0 ? 360 : 240, i === 0 && entries.length > 1); });
  if(rest.length) html += '<details class="look-more"><summary>ほかの辞書・ほかの意味（' + rest.length + '）</summary>' + rest.map(e => entryCardHTML(e, word, 280, false)).join('') + '</details>';
  if((wiki.others || []).length) html += '<div class="look-others"><span>同じ名前の別の項目</span>' + wiki.others.map(t => '<button type="button" class="v2-chip" data-hit="' + esc(t) + '">' + esc(t) + '</button>').join('') + '</div>';
  if(!entries.length){
    const sug = await lookSuggest(word);
    if(ui.lookShown !== word) return;
    html += dict === null
      ? '<div class="v2-sub">辞書サイトにつながりませんでした（電波が弱いときなど）。下のボタンで開けます。</div>'
      : '<div class="v2-sub">辞書にもウィキペディアにも、この言葉の見出しはありませんでした。言葉は記録しました。</div>';
    if(sug.length) html += '<div class="look-others"><span>もしかして</span>' + sug.map(t => '<button type="button" class="v2-chip" data-hit="' + esc(t) + '">' + esc(t) + '</button>').join('') + '</div>';
  }
  draw(html + links);
  const best = shown[0];
  if(best && best.score >= 20) saveGlossaryV2(word, cleanLookText(best.text), best.dict);
};
// 用語集へ残す（v:2 の印つき。中身は v8 の saveGlossary と同じ）
function saveGlossaryV2(word, text, src){
  const s = activeSession;
  if(!s || !word || !text) return;
  const t = text.length > 400 ? text.slice(0, 400) + '…' : text;
  updateBook(s.bookId, plus => {
    const list = (plus.glossary || []).filter(g => g.w !== word);
    list.push({ w: word, text: t, src, at: Date.now(), v: 2 });
    plus.glossary = list.slice(-300);
  });
}

// 調べる前の説明文
const renderLookupV8 = renderLookup;
renderLookup = function(){
  renderLookupV8();
  const box = $('lookResult');
  if(!box || ui.lookShown) return;
  const note = box.querySelector('.v2-sub');
  const ctx = lookContext();
  if(note) note.textContent = '「調べる」を押すと、国語辞典・百科事典（コトバンク・Weblio）とウィキペディアの説明をこの画面に出します。本の分野' + (ctx ? '（' + ctx + '）' : '') + 'に合う意味を上にします。Google は「Googleで詳しく」を押したときだけ開きます。';
};
