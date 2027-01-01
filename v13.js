/* =========================================================
   v13（2026-12-07）：調べものを「すぐ分かる」形に
   ・答えを1枚のカードに：言葉・読み方（ふりがな・読み上げ）・品詞・「ひとことで」・意味・似た言葉
   ・辞書の記号（［名］(スル)〘名詞〙[初出の実例]〔出典〕）を外し、例文の「―」は言葉に戻す
   ・辞書の本文のふりがなは、ふりがなとして出す（中継 word-lookup の fmt:2）
   ・辞書が届いたらすぐ出す（ウィキペディアは届きしだい足す）。一度調べた言葉は端末に控え、次はすぐ出す
   ・ほかの辞書の説明は「ほかの辞書の説明」にしまう。Google などは下にまとめる
   ・入力欄と「調べる」を1行に。タイマーは小さく。調べる前は最近調べた言葉を出す
   ・＋のメニューに「言葉を調べる」。本の画面の「調べた言葉」に読みと意味
   index.html → v2.js 〜 v12.js の後に読み込む。
========================================================= */

/* ---------- 辞書の中継（fmt:2 = 読み・ふりがな入り） ---------- */
async function dictLookup2(word){
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 15000);
  try{
    const res = await fetch(WORD_LOOKUP_URL + '?f=3&w=' + encodeURIComponent(word), { headers: { apikey: SB_KEY }, signal: ctl.signal });
    if(!res.ok) return null;
    const j = await res.json();
    return Array.isArray(j.entries) ? j.entries : null;
  } catch(_) { return null; } finally { clearTimeout(timer); }
}

/* ---------- 一度調べた言葉の控え（この端末だけ・30語） ---------- */
const LOOK_CACHE_KEY = 'reading-log-look-cache';
const LOOK_CACHE_DAYS = 14;
function lookCacheGet(word){
  const all = readJSON(LOOK_CACHE_KEY, {}) || {};
  const c = all[word];
  return c && Date.now() - c.at < LOOK_CACHE_DAYS * 86400000 ? c : null;
}
function lookCachePut(word, d, w){
  try{
    const all = readJSON(LOOK_CACHE_KEY, {}) || {};
    all[word] = { d: (d || []).slice(0, 8), w: w || null, at: Date.now() };
    const keys = Object.keys(all).sort((a, c) => all[c].at - all[a].at);
    keys.slice(30).forEach(k => delete all[k]);
    localStorage.setItem(LOOK_CACHE_KEY, JSON.stringify(all));
  } catch(_) {}
}

/* ---------- 見出しの書き分け「揶揄／邪揄」も、それぞれ見出しとして比べる ---------- */
const headWordsV10 = headWords;
headWords = function(head){
  const out = headWordsV10(head);
  const h = String(head || '').split('\n')[0].replace(/[×▽△]/g, '');
  (h.match(/【[^】]+】/g) || []).forEach(x => x.slice(1, -1).split(/[／・/]/).forEach(y => { y = y.replace(/[‐‥〈〉]/g, '').trim(); if(y) out.push(y); }));
  out.slice().forEach(x => x.split(/[／/]/).forEach(y => { y = y.trim(); if(y) out.push(y); }));
  return Array.from(new Set(out));
};

/* ---------- 辞書の文を読みやすく ---------- */
const toHira = s => String(s || '').replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));
// ふりがなの印は漢字のすぐ後ろだけ（語源の《…》は残す）
const noRuby = t => String(t || '').replace(/([々〆ヵヶ一-鿿㐀-䶿])《[^《》\n]{1,20}》/g, '$1');
// 「嘲弄《ちょうろう》」→ ふりがな
const rubyHTML = t => esc(t).replace(/([々〆ヵヶ一-鿿㐀-䶿]+)《([^《》\n]{1,20})》/g, '<ruby>$1<rt>$2</rt></ruby>');
// 見出し「かんが・みる【鑑みる／×鑒みる】」「レバレッジ【leverage】」「し‐よう〔‐ヤウ〕【止揚】」を分ける
function parseHead(head){
  const h = String(head || '').split('\n')[0].replace(/[×▽△]/g, '').trim();
  const m = /^(.*?)【([^】]*)】/.exec(h);
  const before = (m ? m[1] : h).replace(/〔[^〕]*〕/g, '').replace(/‥.*$/, '').trim();
  const inner = m ? m[2].trim() : '';
  const latin = /^[A-Za-z][A-Za-z .'’&-]*$/.test(inner);
  const kana = before.replace(/[‐・\s]/g, '');
  const isKana = /^[ぁ-ゖァ-ヺー]+$/.test(kana);
  const kanji = latin ? '' : inner.split(/[／/]/)[0].replace(/[〈〉]/g, '').trim();
  return {
    reading: isKana && kanji ? kana : '',
    kanji,
    kanaHead: isKana && !kanji ? kana : '',
    origin: latin ? inner : '',
    okuri: before.includes('・') ? before.split('・').pop().replace(/[‐\s]/g, '') : '',
    readStem: before.includes('・') ? before.split('・')[0].replace(/[‐\s]/g, '') : ''
  };
}
// 品詞の印
function hinshiOf(raw){
  const m = String(raw || '').match(/^(?:\s*(?:［[^］\n]{1,10}］|\(\s*スル\s*\)|〘[^〙\n]{1,24}〙|\(\s*形動タリ\s*\)))+/);
  if(!m) return '';
  const out = [];
  const add = x => { if(x && !out.includes(x)) out.push(x); };
  (m[0].match(/［[^］]+］|\(\s*スル\s*\)|〘[^〙]+〙/g) || []).forEach(t => {
    const x = t.replace(/[［］〘〙()\s]/g, '');
    if(x === 'スル') add('「〜する」でも使う');
    else if(/^形動/.test(x) || /形容動詞/.test(x)) add('形容動詞');
    else if(/^名/.test(x) || /名詞/.test(x)) add(/代名詞/.test(x) ? '代名詞' : '名詞');
    else if(/^動/.test(x) || /動詞/.test(x)) add('動詞');
    else if(/^形/.test(x) || /形容詞/.test(x)) add('形容詞');
    else if(/^副/.test(x)) add('副詞');
    else if(/^連体/.test(x)) add('連体詞');
    else if(/^感/.test(x)) add('感動詞');
    else if(/^接/.test(x)) add('接続詞');
  });
  return out.join('・');
}
// 辞書の記号・出典・用例の引用を外す
function tidyText(t){
  return cleanLookText(t)
    .replace(/\[初出の実例\][^\n]*/g, '')
    .replace(/〔[^〕\n]{1,40}〕/g, '')
    .replace(/［[^］\n]{1,10}］/g, '')
    .replace(/〘[^〙\n]{1,24}〙/g, '')
    .replace(/\(\s*スル\s*\)/g, '')
    .replace(/\(\s*形動タリ\s*\)/g, '')
    .replace(/\n?\[類語\][^\n]*/g, '')
    .replace(/\n?[（(]\d{4}年\d{1,2}月\d{1,2}日更新[）)]/g, '')
    .replace(/^[ \t/]+/gm, '')
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{2,}/g, '\n')
    .trim();
}
// 例文の「―」を言葉に戻す（「世相を―する」→「世相を揶揄する」、「時局に―・みて」→「時局に鑑みて」）
function fillDash(t, ph, word){
  const base = ph.kanji || ph.kanaHead || word;
  const stem = ph.okuri && base.endsWith(ph.okuri) ? base.slice(0, -ph.okuri.length) : ph.readStem;
  return String(t).replace(/―・/g, stem || base).replace(/―/g, base);
}
const synonymsOf = raw => {
  const m = /\[類語\]([^\n]*)/.exec(String(raw || ''));
  if(!m) return [];
  return Array.from(new Set(noRuby(m[1]).split(/[・、]/).map(x => x.replace(/…$/, '').trim()).filter(x => x && x.length <= 12))).slice(0, 8);
};
// 「ひとことで」：最初の意味の、最初のちゃんとした一文（例文「」・「仏語。」のような札は外す）
const LABEL_SENT = /^(仏語|俗語|古語|文語|雅語|略語|方言|児童語|女房詞|.{0,10}の用語|.{0,8}の訳語)$/;
function shortOf(t){
  const lines = noRuby(t).split('\n').map(x => x.replace(/^[①-⑳❶-❿]|^[１-９0-9][\s.．、]?|^\[\s*\d+\s*\]\s*/, '').replace(/^《[^》]*》/, '').replace(/^[（(][^）)\n]{0,40}[）)]\s*/, '').trim()).filter(Boolean);
  for(const line of lines){
    if(/^(別表記|読み方|出典)[:：]/.test(line) || /^[⇒→]/.test(line) || /^「[^」]+」(に同じ|の略|を見よ)/.test(line)) continue;
    if(!line.includes('。') && (/の意味$|とは$|とは・|^\S{1,12}$/.test(line))) continue;
    const sents = line.replace(/「[^」]*」/g, '').replace(/〈[^〉]*〉/g, '').split('。').map(x => x.trim()).filter(Boolean);
    for(const one of sents){
      if(one.length < 4 || LABEL_SENT.test(one)) continue;
      const out = one + '。';
      return out.length > 90 ? out.slice(0, 90) + '…' : out;
    }
  }
  return '';
}
// 「に同じ」「⇒」だけの項目は下げる。一般の言葉は国語辞典を上に（本の分野の言葉が多い長い解説が勝ちすぎないように）
const firstLineOf = t => noRuby(t).split('\n')[0].replace(/^《[^》]*》/, '').replace(/^[（(][^）)\n]{0,40}[）)]\s*/, '').trim();
function kanjiFormOf(e){
  const ph = parseHead(e.head);
  return ph.kanji || headWords(e.head).find(h => !/^[ぁ-ゖー]+$/.test(h)) || '';
}
function scoreEntry2(e, word, ctx, entries){
  const base = scoreEntry(e, word, []);
  const withCtx = scoreEntry(e, word, ctx);
  const general = /大辞泉|大辞林|日本国語大辞典|国語辞典|字通|三省堂|明鏡|新明解|Wiktionary|ウィクショナリー/.test(e.dict);
  let s = base + Math.min(withCtx - base, general ? 18 : 6);
  if(/実用日本語表現辞典|新語時事用語/.test(e.dict)) s -= 4;
  const t = tidyText(e.text);
  if(/^「[^」]+」(に同じ|の略|を見よ)/.test(firstLineOf(t)) || /^[⇒→]/.test(t)) s -= 12;
  // ひらがなで調べたとき：同じ読みの別の言葉より、辞書に何度も出てくる言葉を上に
  if(entries && /^[ぁ-ゖー]+$/.test(word)){
    const k = kanjiFormOf(e);
    if(k){ const n = entries.filter(x => kanjiFormOf(x) === k).length; s += Math.min(18, (n - 1) * 6); }
  }
  return s;
}
// 読み方：見出し → 辞書サイトの読み → ウィキペディアの（）
function readingOf(entries, word, wikiText){
  const w = lkFold(word), ws = lkFold(lkStem(word));
  const same = e => headWords(e.head).map(lkFold).some(h => h === w || h === ws);
  for(const e of entries){ if(e.src !== 'wikipedia' && same(e)){ const r = parseHead(e.head).reading; if(r) return toHira(r); } }
  for(const e of entries){ if(e.yomi && same(e) && /^[ぁ-ゖァ-ヺー・]+$/.test(e.yomi)) return toHira(e.yomi.replace(/・/g, '')); }
  const m = new RegExp('^' + word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[（(]([ぁ-ゖー・\\s]+)[）)、,]').exec(String(wikiText || ''));
  return m ? m[1].replace(/[・\s]/g, '') : '';
}

/* ---------- 画面を組み立てる ---------- */
const sayIcon = '<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9H4Z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/></svg>';
function srcLabel(e){ return e.dict + '（' + (SRC_NAME[e.src] || e.src) + '）'; }
function otherCardHTML(e, word){
  const ph = parseHead(e.head);
  const head = headWords(e.head)[0] || '';
  const label = e.dict + (head && lkFold(head) !== lkFold(word) && lkFold(head) !== lkFold(lkStem(word)) ? '（' + head + '）' : '');
  const t = fillDash(tidyText(e.text), ph, word);
  const ptr = /^[⇒→]\s*(\S+)/.exec(t);
  const link = e.url ? ' <a class="look-src" href="' + esc(e.url) + '" target="_blank" rel="noopener">' + (SRC_NAME[e.src] || '') + 'で見る</a>' : '';
  return '<div class="look-card" data-src="' + esc(srcLabel(e)) + '" data-text="' + esc(noRuby(t)) + '"><small>' + esc(label) + link + '</small>' +
    '<div class="lk-text">' + rubyHTML(t.length > 320 ? t.slice(0, 320) + '…' : t) + '</div>' +
    (ptr ? '<button type="button" class="look-hit" data-hit="' + esc(ptr[1].replace(/[。、]$/, '')) + '">「' + esc(ptr[1].replace(/[。、]$/, '')) + '」を調べる</button>' : '') + saveRowHTML + '</div>';
}
function answerHTML(best, entries, word, wikiText){
  const ph = parseHead(best.head);
  const w = lkFold(word), ws = lkFold(lkStem(word));
  const sameHead = headWords(best.head).map(lkFold).some(h => h === w || h === ws) || /^[ぁ-ゖー]+$/.test(word);
  const title = sameHead ? (ph.kanji || ph.kanaHead || kanjiFormOf(best) || word) : word;
  const yomiRaw = readingOf([best].concat(entries), word, wikiText) || (sameHead ? toHira(ph.reading) : '');
  const yomi = /^[ぁ-ゖァ-ヺー]+$/.test(title) || lkFold(yomiRaw) === lkFold(title) ? '' : yomiRaw;
  const t = fillDash(tidyText(best.text), ph, word);
  const short = shortOf(t);
  const syn = synonymsOf(best.text);
  const hin = hinshiOf(cleanLookText(best.text));
  const ptr = /^[⇒→]\s*(\S+)/.exec(t) || /^「([^」]+)」に同じ/.exec(noRuby(t));
  const long = noRuby(t).length > 200;
  const meta = [hin, ph.origin ? '元の言葉：' + ph.origin : ''].filter(Boolean).join('　');
  return '<div class="look-card lk-ans" data-src="' + esc(srcLabel(best)) + '" data-text="' + esc(noRuby(t)) + '">' +
    '<div class="lk-top"><div class="lk-word">' + (yomi ? '<span class="lk-yomi">' + esc(yomi) + '</span>' : '') + '<b>' + esc(title) + '</b></div>' +
    '<button type="button" class="lk-say" data-say="' + esc(yomi || title) + '" aria-label="読み上げる">' + sayIcon + '</button></div>' +
    (meta ? '<div class="lk-meta">' + esc(meta) + '</div>' : '') +
    (short && short !== noRuby(t) ? '<div class="lk-short"><span>ひとことで</span>' + esc(short) + '</div>' : '') +
    '<div class="lk-text lk-body' + (long ? ' clamp' : '') + '">' + rubyHTML(t) + '</div>' +
    (long ? '<button type="button" class="lk-open" data-lkopen>全部読む</button>' : '') +
    (ptr ? '<button type="button" class="look-hit" data-hit="' + esc(ptr[1].replace(/[。、]$/, '')) + '">「' + esc(ptr[1].replace(/[。、]$/, '')) + '」を調べる</button>' : '') +
    (syn.length ? '<div class="lk-syn"><span>似た言葉</span>' + syn.map(x => '<button type="button" class="v2-chip" data-hit="' + esc(x) + '">' + esc(x) + '</button>').join('') + '</div>' : '') +
    '<div class="lk-from">出典：' + esc(srcLabel(best)) + (best.url ? ' <a class="look-src" href="' + esc(best.url) + '" target="_blank" rel="noopener">元のページ</a>' : '') + '</div>' +
    saveRowHTML + '</div>';
}
function lookTabsHTML(){
  const tab = ui.lookTab === 'img' ? 'img' : 'text';
  return '<div class="v2-seg look-tabs"><button type="button" data-look-tab="text" class="' + (tab === 'text' ? 'on' : '') + '">意味</button><button type="button" data-look-tab="img" class="' + (tab === 'img' ? 'on' : '') + '">画像</button></div>';
}
function lookExtHTML(word){
  const q = encodeURIComponent(word);
  return '<div class="lk-ext"><span>もっと詳しく</span>' + lookLink('Google', googleURL(shapeQuery(word))) + lookLink('Google画像', googleURL(word, true)) +
    lookLink('コトバンク', 'https://kotobank.jp/search?q=' + q) + lookLink('Weblio', 'https://www.weblio.jp/content/' + q) + '</div>';
}
function drawLook2(word, html){
  const el = $('lookResult');
  if(el && ui.lookShown === word) el.innerHTML = html;
}
// 辞書とウィキペディアをまとめて並べる。いちばん合うものを答えに
function composeLook(word, dict, wiki, waitingWiki){
  let entries = (dict || []).filter(e => !NOT_DICT.test(e.dict)).map(e => Object.assign({}, e));
  if(wiki && wiki.text){
    entries = entries.filter(e => !/ウィキペディア|Wikipedia/.test(e.dict));
    entries.push({ src: 'wikipedia', dict: 'ウィキペディア', head: wiki.title, text: wiki.text, url: 'https://ja.wikipedia.org/wiki/' + encodeURIComponent(wiki.title) });
  }
  const ctx = lookCtxWords();
  entries.forEach((e, i) => { e.score = scoreEntry2(e, word, ctx, entries); e.order = i; });
  entries.sort((a, c) => c.score - a.score || a.order - c.order);
  if(!entries.length) return { html: '', best: null };
  const best = entries[0];
  const rest = entries.slice(1);
  let html = answerHTML(best, entries, word, wiki && wiki.text);
  if(rest.length) html += '<details class="look-more"><summary>ほかの辞書の説明（' + rest.length + '）</summary>' + rest.map(e => otherCardHTML(e, word)).join('') + '</details>';
  if(waitingWiki) html += '<div class="v2-sub lk-wait">ウィキペディアも見ています…</div>';
  if(wiki && (wiki.others || []).length) html += '<div class="look-others"><span>同じ名前の別の項目</span>' + wiki.others.map(t => '<button type="button" class="v2-chip" data-hit="' + esc(t) + '">' + esc(t) + '</button>').join('') + '</div>';
  return { html, best };
}

const showMeaningV10 = showMeaning;
showMeaning = async function(word){
  word = oneLine(word).trim();
  if(!word) return;
  ui.lookShown = word;
  if(ui.lookTab === 'img') return showMeaningV10(word);
  const head = lookTabsHTML(), ext = lookExtHTML(word);
  const draw = html => drawLook2(word, head + html + ext);
  // 一度調べた言葉は、控えからすぐ出す
  const cached = ui.lookAgain === word ? null : lookCacheGet(word);
  ui.lookAgain = '';
  if(cached){
    const c = composeLook(word, cached.d, cached.w, false);
    if(c.best){
      draw(c.html + '<button type="button" class="v2-link lk-again" data-relook="' + esc(word) + '">調べ直す</button>');
      const g = glossaryOf(word);
      if(c.best.score >= 20 && !(g && g.v >= 3 && g.src === srcLabel(c.best))) saveGlossaryV3(word, c.best, cached.d, cached.w && cached.w.text);
      return;
    }
  }
  const saved = glossaryOf(word);
  draw((saved && saved.v >= 2 ? '<div class="look-card saved" data-src="' + esc(saved.src || '用語集') + '" data-text="' + esc(saved.text) + '"><small>前に調べた意味（最新を確かめています…）</small>' + rubyHTML(saved.text) + '</div>' : '') +
    '<div class="lk-loading"><i></i><i></i><i></i><span>辞書で調べています…</span></div>');
  const wikiP = wikiMeaningStrict(word).catch(() => ({ title: '', text: '', others: [] }));
  const dict = await dictLookup2(word);
  if(ui.lookShown !== word || ui.lookTab === 'img') return;
  let wiki = null;
  if(dict && dict.length){
    const c = composeLook(word, dict, null, true);
    if(c.best) draw(c.html);
  }
  wiki = await wikiP;
  if(ui.lookShown !== word || ui.lookTab === 'img') return;
  let d = dict || [];
  // 中継に届かないとき・辞書に無いときは、ウィクショナリーを直接見る
  if(!d.filter(e => !NOT_DICT.test(e.dict)).length){
    const wk = japanesePart(await wikiExtract('ja.wiktionary.org', word).catch(() => ''));
    if(ui.lookShown !== word) return;
    if(wk) d = [{ src: 'wiktionary', dict: 'ウィクショナリー（辞書）', head: word, text: wk, url: 'https://ja.wiktionary.org/wiki/' + encodeURIComponent(word) }];
  }
  const c = composeLook(word, d, wiki, false);
  if(c.best){
    draw(c.html);
    if(dict) lookCachePut(word, d, wiki);
    if(c.best.score >= 20) saveGlossaryV3(word, c.best, d.concat(wiki && wiki.text ? [{ src: 'wikipedia', head: wiki.title, text: wiki.text }] : []), wiki && wiki.text);
    return;
  }
  // 見つからないとき：もしかして・関係がありそうな項目・Google を大きく
  const [sug, hits] = await Promise.all([lookSuggest(word), wikiSearchHits(word)]);
  if(ui.lookShown !== word) return;
  let html = '<div class="lk-none"><b>「' + esc(word) + '」</b>' + (dict === null
    ? 'は、辞書サイトにつながらず調べられませんでした（電波が弱いときなど）。'
    : 'は、辞書にもウィキペディアにも見出しがありませんでした。') + '</div>';
  const longQ = word.length > 8;
  if(longQ) sug.length = 0;
  if(sug.length) html += '<div class="look-others"><span>もしかして</span>' + sug.map(t => '<button type="button" class="v2-chip" data-hit="' + esc(t) + '">' + esc(t) + '</button>').join('') + '</div>';
  const near = longQ ? [] : hits.filter(h => !sug.includes(h.title) && (lkFold(h.title).includes(lkFold(word)) || lkFold(word).includes(lkFold(h.title)))).slice(0, 3);
  if(near.length) html += '<div class="lk-near-h">関係がありそうな項目</div>' + near.map(h => '<button type="button" class="lk-near" data-hit="' + esc(h.title) + '"><b>' + esc(h.title) + '</b><span>' + esc(h.text.slice(0, 70)) + '</span></button>').join('');
  // 説明の文（うろ覚え）なら「〜という意味の言葉」で探す
  html += longQ ? '<div class="v2-sub">説明の文から言葉を探すときは、Google がいちばん確かです。</div>' : '';
  html += '<a class="v2-btn fill wide lk-google" href="' + esc(googleURL(longQ ? word + ' という意味の言葉' : shapeQuery(word))) + '" target="_blank" rel="noopener">Googleで' + (longQ ? '言葉を探す' : '「' + esc(word) + '」を調べる') + '</a>';
  draw(html);
};
// 用語集へ（読み・見出し・ひとことも残す）
function saveGlossaryV3(word, best, entries, wikiText){
  const s = activeSession;
  if(!s || !word || !best) return;
  const ph = parseHead(best.head);
  const t = noRuby(fillDash(tidyText(best.text), ph, word));
  const text = t.length > 400 ? t.slice(0, 400) + '…' : t;
  const yomi = readingOf(entries, word, wikiText);
  updateBook(s.bookId, plus => {
    const list = (plus.glossary || []).filter(g => g.w !== word);
    list.push({ w: word, text, src: srcLabel(best), at: Date.now(), v: 3, yomi: yomi || '', short: shortOf(t) });
    plus.glossary = list.slice(-300);
  });
}

/* ---------- 画面の操作 ---------- */
$('readingOverlay').addEventListener('click', e => {
  const say = e.target.closest('[data-say]');
  if(say){
    try{
      const u = new SpeechSynthesisUtterance(say.dataset.say);
      u.lang = 'ja-JP'; u.rate = 0.9;
      speechSynthesis.cancel(); speechSynthesis.speak(u);
    } catch(_) { showToast('この端末では読み上げできません'); }
    return;
  }
  const open = e.target.closest('[data-lkopen]');
  if(open){
    const body = open.parentNode.querySelector('.lk-body');
    const on = body.classList.toggle('clamp');
    open.textContent = on ? '全部読む' : 'たたむ';
    return;
  }
  // 引用・メモに残す（答えのカードは、組み立て前の文を data-text に持っている）
  const t = e.target.closest('[data-ls]');
  const card = t && t.closest('.look-card[data-text]');
  if(!card || !activeSession) return;
  e.stopPropagation();
  const word = ui.lookShown || '';
  const src = card.dataset.src || '調べもの';
  const text = (ui.lookSel || card.dataset.text || '').trim();
  ui.lookSel = '';
  const bookId = activeSession.bookId;
  const old = readJSON(QUOTE_DRAFT_KEY, null);
  const d = old && old.bookId === bookId ? old : { bookId, section: '', page: '', quote: '', insight: '', emotions: [] };
  const add = (a, b) => [a, b].filter(Boolean).join('\n');
  if(t.dataset.ls === 'quote'){ d.quote = add(d.quote, text); d.insight = add(d.insight, '（調べた言葉：' + word + '／' + src + '）'); }
  else d.insight = add(d.insight, word + '：' + text + '（' + src + '）');
  writeJSON(QUOTE_DRAFT_KEY, d);
  openQuoteSheet(bookId);
}, true);

/* ---------- 調べる前の画面 ---------- */
const renderLookupV10 = renderLookup;
renderLookup = function(){
  renderLookupV10();
  const go = document.querySelector('#lookForm .look-go');
  if(go) go.innerHTML = '<button type="submit" class="v2-btn fill" value="app">調べる</button>';
  const input = $('lookWord');
  if(input) input.placeholder = '言葉・漢字・ひらがな';
  const box = $('lookResult');
  if(!box || ui.lookShown) return;
  const list = glossaryAll();
  const row = g => '<button type="button" class="lk-recent" data-gloss="' + esc(g.w) + '"><b>' + esc(g.w) + '</b>' + (g.yomi && g.yomi !== g.w ? '<small>' + esc(g.yomi) + '</small>' : '') +
    '<span>' + esc(shortOf(tidyText(g.text)) || g.short || oneLine(noRuby(g.text)).slice(0, 40)) + '</span></button>';
  box.innerHTML = '<div class="v2-sub lk-hint">言葉を入れて「調べる」を押すと、読み方と意味がこの画面に出ます。押した言葉は記録され、アプリを離れると調べものは自動で終わります。</div>' +
    (list.length ? '<div class="lk-recent-h">最近調べた言葉</div>' + list.slice(0, 6).map(row).join('') +
      (list.length > 6 ? '<details class="gloss"><summary>用語集をすべて見る（' + list.length + '語）</summary>' + list.slice(6, 120).map(row).join('') + '</details>' : '') : '');
};

/* ---------- ＋のメニューに「言葉を調べる」 ---------- */
function lookFromAnywhere(){
  const s = activeSession;
  if(s && s.start){
    openReading();
    if(!s.lookingAt) startLookup(); else renderReading();
    return;
  }
  const b = (s && bookById(s.bookId)) || currentReading()[0] || books.slice().sort((a, c) => lastTouched(c) - lastTouched(a))[0];
  if(!b){ showToast('先に本を追加してください'); return; }
  ui.lookShown = '';
  startLookOnly(b.id);
}
const openQuickMenuV12 = openQuickMenu;
openQuickMenu = function(){
  openQuickMenuV12();
  const memo = document.querySelector('.quick-action[data-q="memo"]');
  if(!memo || document.querySelector('.quick-action[data-q="look"]')) return;
  memo.insertAdjacentHTML('afterend', '<button type="button" class="quick-action" data-q="look"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><span>言葉を調べる</span><i class="v25-go" aria-hidden="true">›</i></button>');
  document.querySelector('.quick-action[data-q="look"]').addEventListener('click', () => { closeSheet(); lookFromAnywhere(); });
};

/* ---------- 本の画面：調べた言葉に読みと意味 ---------- */
function enhanceDetailWords(){
  document.querySelectorAll('#screenDetail .sessions .look-tags').forEach(box => {
    if(box.dataset.lk) return;
    box.dataset.lk = '1';
    box.classList.add('lk-words');
    box.innerHTML = Array.from(box.querySelectorAll('span')).map(sp => {
      const w = sp.textContent, g = glossaryOf(w);
      if(!g) return '<div class="lk-dw"><b>' + esc(w) + '</b></div>';
      return '<details class="lk-dw"><summary><b>' + esc(w) + '</b>' + (g.yomi && g.yomi !== w ? '<small>' + esc(g.yomi) + '</small>' : '') + '<span>' + esc(shortOf(tidyText(g.text)) || g.short || oneLine(noRuby(g.text)).slice(0, 36)) + '</span></summary><div class="lk-dw-text">' + esc(noRuby(g.text)) + '<small>' + esc(g.src || '') + '</small></div></details>';
    }).join('');
  });
}
const renderDetailBodyV12 = renderDetailBody;
renderDetailBody = function(b){
  const r = renderDetailBodyV12.apply(this, arguments);
  try{ enhanceDetailWords(); } catch(_) {}
  return r;
};
