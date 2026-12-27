/* =========================================================
   v23（2026-12-28）：「調べる」の作り直し
   ① Google に渡す言葉に、本の分類（「仕事」など）や「という意味の言葉」を足さない
   ② 検索：直引き・全文検索・曖昧さ回避・補完・辞書を集めて、候補に点を付けて並べる
      決まり：同じ見出しの記事は、検索で出ただけの記事に負けない。
      読んでいる本の情報は、同じ見出しの候補どうしの並べ替えにだけ使う
   index.html → v2.js 〜 v22.js の後に読み込む。
========================================================= */
(function(){

/* ---------- ① Google に渡す言葉（決まりはここ1か所） ----------
   足してよいのは「とは」だけ。漢字1字は「読み方 意味」。
   空白入り・文・質問・年入り・長い言葉は、打ったまま渡す */
const wkIsAsking = w => /[?？]|って(何|なに|どう.*)?$|とは|意味|読み方|画像|どういう|なんて|みたいな|のような|(何|なに|誰|だれ|どこ|いつ)$|なぜ|どうして/.test(w);
const wkIsSentence = w => (w.length >= 6 && /[はがを]/.test(w) && /(た|る|だ|い|う|く|す|つ|ぬ|む|ぶ|ない|です|ます|か)[。.!！]*$/.test(w)) || (w.length >= 9 && /[一-鿿ァ-ヶ][をが]./.test(w));
const wkHasYear = w => /(^|\D)(1[0-9]|20)\d\d(\D|$)/.test(w.normalize('NFKC'));
shapeQuery = function(word){
  const w = String(word || '').trim();
  if(!w || wkIsAsking(w) || /[\s　]/.test(w) || w.length > 20 || wkHasYear(w) || wkIsSentence(w)) return w;
  if(/^[一-鿿㐀-䶿]$/.test(w)) return w + ' 読み方 意味';
  return w + ' とは';
};
// 検索したかどうかは答えの側に出るので、ボタンは「AIに聞く」だけに
const addAiBoxV22 = addAiBox;
addAiBox = function(){
  addAiBoxV22.apply(this, arguments);
  const btn = document.querySelector('#aiLook .lk-askai');
  if(btn) btn.textContent = 'AIに聞く';
};

/* ---------- ② 通信：同時に3件まで。失敗は「見つからない」と分けて _fail で返す ---------- */
const wkWait = ms => new Promise(r => setTimeout(r, ms));
let wkRunning = 0;
const wkQueue = [];
const wkSlot = () => wkRunning < 3 ? (wkRunning++, Promise.resolve()) : new Promise(r => wkQueue.push(r));
const wkFree = () => { const next = wkQueue.shift(); if(next) next(); else wkRunning--; };
wikiJSON = async function(host, params){
  await wkSlot();
  try{
    for(let turn = 0; turn < 2; turn++){
      const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 10000);
      try{
        const res = await fetch('https://' + host + '/w/api.php?format=json&origin=*&' + params, { signal: ctl.signal });
        if(res.status === 429 || res.status >= 500){
          if(turn) return { _fail: 'busy' };
          clearTimeout(timer);
          await wkWait(Math.min(15, Number(res.headers.get('Retry-After')) || 5) * 1000);
          continue;
        }
        if(!res.ok) return { _fail: 'offline' };
        const j = await res.json();
        if(!j.error) return j;
        if(turn || !/busy|ratelimited|maxlag/.test(j.error.code || '')) return { _fail: 'busy' };
        clearTimeout(timer);
        await wkWait(2000);
      } catch(_) { return { _fail: 'offline' }; } finally { clearTimeout(timer); }
    }
    return { _fail: 'busy' };
  } finally { wkFree(); }
};
// 辞書の中継。つながらなかったのか、見出しが無いのかを分ける
async function wkDict(word){
  if(word.length > 40) return { list: [], fail: '' };
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 15000);
  try{
    const res = await fetch(WORD_LOOKUP_URL + '?f=3&w=' + encodeURIComponent(word), { headers: { apikey: SB_KEY }, signal: ctl.signal });
    if(!res.ok) return { list: [], fail: 'offline' };
    const j = await res.json(), list = Array.isArray(j.entries) ? j.entries : [], r = j.reached || {};
    return { list, fail: !list.length && r.weblio === false && r.kotobank === false ? 'offline' : '' };
  } catch(_) { return { list: [], fail: 'offline' }; } finally { clearTimeout(timer); }
}

/* ---------- 言葉の形のゆれ ---------- */
const wkKata = s => s.replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 0x60));
const wkOld = { '薮': '藪', '桧': '檜', '鴎': '鷗', '竜': '龍', '龍': '竜', '沢': '澤', '渕': '淵', '蝋': '蠟', '頬': '頰', '掴': '摑', '填': '塡', '剥': '剝', '繋': '繫', '噛': '嚙', '醤': '醬', '侠': '俠', '嘘': '噓', '涜': '瀆', '祷': '禱', '餅': '餠' };
function wkVariants(word){
  const out = [word], add = x => { if(x && x !== word && !out.includes(x) && out.length < 14) out.push(x); };
  add(wkKata(word));
  add(word.replace(/[ぁ-ゖー]{3,}/g, wkKata));
  if(word.includes('の')){ const at = word.indexOf('の'); add(wkKata(word.slice(0, at)) + word.slice(at)); }
  add(word.replace(/[ぁ-んァ-ヶ一-鿿]/g, c => wkOld[c] || c));
  add(word.replace(/ビ/g, 'ヴィ')); add(word.replace(/^ビ/, 'ウィ')); add(word.replace(/ブ/g, 'ヴ')); add(word.replace(/ヴィ/g, 'ビ')); add(word.replace(/ヴ/g, 'ブ'));
  add(word.replace(/[=＝・\s　]+/g, '')); add(word.replace(/[\s　]+/g, '・')); add(word.replace(/[\s　・]+/g, '＝'));
  return out;
}
const wkBare = t => String(t || '').replace(/\s*[（(][^（()）]*[)）]\s*$/, '');
const wkSame = (a, b) => { const x = lkFold(wkBare(a)); return !!x && x === lkFold(b); };
// 読んでいる本が、調べた言葉そのもの（題名・著者名の一部）か
function wkOwn(word, b){
  if(!b) return null;
  const title = oneLine(b.title).replace(/\s*[（(〈].*$/, '').trim(), author = authorsOf(b)[0] || '';
  const w = lkFold(word), a = lkFold(author);
  if(w && w === lkFold(title)) return { kind: 'title', title, author };
  if(w.length >= 2 && a.length > w.length && (a.startsWith(w) || a.endsWith(w))) return { kind: 'author', title: author.replace(/[\s　]/g, ''), author };
  // 「ぼっちゃん」→『坊っちゃん』：かなで打ったときは、題名の中のかなが全部入っていれば候補に足す（読みは記事で確かめる）
  const kana = lkFold(title).replace(/[^ぁ-ゖー]/g, '');
  if(/^[ぁ-ゖァ-ヺー]+$/.test(word) && kana.length >= 2 && w.includes(kana)) return { kind: 'yomi', title, author };
  return null;
}

/* ---------- 候補を集める ---------- */
const WK_PROPS = 'prop=description|pageprops|extracts|pageviews|pageimages&ppprop=disambiguation&exintro=1&explaintext=1&exlimit=20&pvipdays=30&piprop=thumbnail&pithumbsize=200&pilimit=50';
const wkText = h => String(h || '').replace(/<[^>]+>/g, '').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
function wkPage(p){
  const pv = p.pageviews ? Object.values(p.pageviews).filter(n => n != null) : null;
  return { t: p.title, d: p.description || '', x: String(p.extract || '').trim().slice(0, 3000), v: pv && pv.length ? pv.reduce((n, x) => n + x, 0) : null,
    im: (p.thumbnail || {}).source || '', dis: !!(p.pageprops && 'disambiguation' in p.pageprops), from: [] };
}
const wkTitles = titles => wikiJSON('ja.wikipedia.org', 'action=query&redirects=1&' + WK_PROPS + '&titles=' + encodeURIComponent(titles.slice(0, 20).join('|')));
// 直引きの返事を候補に足す。どの形で当たったか（from）も残す
function wkAddDirect(mat, j, asked, tag){
  const q = j.query || {}, next = new Map();
  (q.normalized || []).concat(q.redirects || []).forEach(r => next.set(r.from, r));
  const pages = Object.values(q.pages || {}).filter(p => p.pageid && p.ns === 0);
  asked.forEach(a => {
    let t = a, frag = '';
    for(let i = 0; i < 4 && next.has(t); i++){ frag = next.get(t).tofragment || frag; t = next.get(t).to; }
    const p = pages.find(x => x.title === t);
    if(!p) return;
    const c = wkPut(mat, wkPage(p));
    c.from.push(tag + a);
    if(frag) c.frag = frag;
  });
}
function wkPut(mat, c){
  const old = mat.pages.find(x => x.t === c.t);
  if(!old){ mat.pages.push(c); return c; }
  ['d', 'x', 'im'].forEach(k => { if(!old[k]) old[k] = c[k]; });
  if(old.v == null) old.v = c.v;
  if(c.i != null) old.i = c.i;
  if(c.sn) old.sn = c.sn;
  if(c.line) old.line = c.line;
  if(c.fz != null) old.fz = c.fz;
  return old;
}
// 曖昧さ回避のページの「* [[記事名]] - 説明」の行
function wkLines(text, word){
  const out = [];
  String(text || '').split('\n').forEach(raw => {
    if(!/^[*:;]/.test(raw)) return;
    const m = /\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]*))?\]\]/.exec(raw);
    if(!m || /^(Category|カテゴリ|ファイル|File|Image|画像|[a-z-]+):/i.test(m[1])) return;
    const plain = raw.replace(/\{\{[^{}]*\}\}/g, '').replace(/<ref[\s\S]*?(<\/ref>|\/>)/g, '').replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/'''?|<[^>]+>/g, '').replace(/^[*:;\s]+/, '').trim();
    const desc = (/^.*?\s*(?:[-–—―:：]|は、)\s*(.+)$/.exec(plain) || [])[1] || '';
    if(wkSame(m[1].trim(), word) || wkSame(m[2] || '', word)) out.push({ t: m[1].trim(), d: desc.slice(0, 80) });
  });
  return out.slice(0, 20);
}
async function wkFetchWord(word, b, step, followed){
  step = step || (() => {});
  const mat = { word, pages: [], dict: [], dictFail: '', fail: '', sug: '', at: Date.now() };
  const sentence = wkIsSentence(word) || wkIsAsking(word) || word.length > 20, spaced = /[\s　]/.test(word);
  const own = wkOwn(word, b);
  const year = wkHasYear(word) ? (/(?:1[0-9]|20)\d\d/.exec(word.normalize('NFKC')) || [])[0] : '', base = year ? word.normalize('NFKC').replace(new RegExp(year + '\\s*(年度?)?'), ' ').replace(/\s+の?|の$/g, ' ').trim() : '';
  const plain = sentence ? [word.replace(/[。.!！?？]+$/, ''), word].filter((x, i, a) => a.indexOf(x) === i && x.length <= 60) : wkVariants(word);
  const extra = sentence || spaced ? [] : [word + ' (曖昧さ回避)', word + ' (小説)'].concat(own && own.kind === 'title' && own.author ? [word + ' (' + own.author.replace(/[\s　]/g, '') + ')'] : []);
  const ownAsk = own && own.kind !== 'title' ? [own.title] : [];
  const yearAsk = base ? [base] : [];
  const asked = plain.concat(extra, ownAsk, yearAsk);
  let left = 2;
  const dictP = wkDict(word).then(async r => {
    // 中継に届かない・辞書に無いときは、ウィクショナリーを直接見る
    if(!sentence && !spaced && !r.list.some(e => !NOT_DICT.test(e.dict) && !/ウィキペディア/.test(e.dict))){
      const t = japanesePart(await wikiExtract('ja.wiktionary.org', word).catch(() => ''));
      if(t) r.list = r.list.concat({ src: 'wiktionary', dict: 'ウィクショナリー（辞書）', head: word, text: t, url: 'https://ja.wiktionary.org/wiki/' + encodeURIComponent(word) });
    }
    mat.dict = r.list; mat.dictFail = r.fail; if(--left) step(mat, 'wiki'); });
  const wikiP = (async () => {
    const [d, s] = await Promise.all([
      asked.length ? wkTitles(asked) : {},
      wikiJSON('ja.wikipedia.org', 'action=query&generator=search&gsrlimit=8&gsrsearch=' + encodeURIComponent(word) + '&list=search&srlimit=8&srinfo=suggestion&srprop=snippet&srsearch=' + encodeURIComponent(word) + '&' + WK_PROPS)
    ]);
    mat.fail = d._fail || s._fail || '';
    wkAddDirect(mat, d, plain, 'w:'); wkAddDirect(mat, d, extra, 'x:'); wkAddDirect(mat, d, ownAsk, 'o:'); wkAddDirect(mat, d, yearAsk, 'y:');
    const q = s.query || {}, hits = q.search || [];
    mat.sug = (q.searchinfo || {}).suggestion || '';
    Object.values(q.pages || {}).sort((x, y) => x.index - y.index).forEach(p => {
      const c = wkPage(p), at = hits.findIndex(h => h.title === p.title);
      c.i = at >= 0 ? at : p.index - 1;
      c.sn = at >= 0 ? wkText(hits[at].snippet) : '';
      wkPut(mat, c);
    });
    // 曖昧さ回避のページは、書いてある行から候補を拾う
    const dis = mat.pages.filter(p => p.dis && p.from.length).slice(0, 2);
    if(dis.length){
      const r = await wikiJSON('ja.wikipedia.org', 'action=query&prop=revisions&rvprop=content&rvslots=main&titles=' + encodeURIComponent(dis.map(p => p.t).join('|')));
      if(r._fail) mat.fail = r._fail;
      const lines = Object.values((r.query || {}).pages || {}).flatMap(p => { const rev = (p.revisions || [])[0]; return wkLines(rev && ((rev.slots || {}).main || {})['*'], word); });
      const miss = Array.from(new Set(lines.map(l => l.t))).filter(t => !mat.pages.some(p => p.t === t));
      if(miss.length){ const j = await wkTitles(miss); if(j._fail) mat.fail = j._fail; wkAddDirect(mat, j, miss, 'l:'); }
      lines.forEach(l => { const p = mat.pages.find(x => x.t === l.t || x.from.includes('l:' + l.t)); if(p && !p.line) p.line = l.d || '-'; });
    }
    if(--left) step(mat, 'dict');
  })();
  await Promise.all([dictP, wikiP]);
  // 強い候補が無いときだけ、綴りを直して探す
  if(!sentence && !spaced && word.length <= 20 && !mat.fail && !wkRank(mat, b).some(c => c.p >= 60) && !wkDictBest(word, mat.dict).ok) await wkFuzzy(mat, word);
  // 「〇〇」の誤り、とだけ書いてある言葉は、正しい言葉で調べ直す
  const wrong = followed ? null : mat.dict.filter(e => headSame(e, word)).map(e => /^「([^」]{2,20})」の(誤り|誤用|誤記|間違い)/.exec(tidyText(e.text))).find(Boolean);
  if(wrong){
    const right = await wkFetchWord(wrong[1], b, null, true);
    if(right.pages.length || right.dict.length){ right.note = '「' + word + '」は「' + wrong[1] + '」のまちがいのようです。'; return right; }
  }
  if(year && !mat.fail){
    const c = mat.pages.find(p => p.from.includes('y:' + base) && !p.dis) || (wkRank(mat, null)[0] || {}).c;
    if(c){ const rows = await wkYearRows(c.t, year); if(rows.length) mat.year = { y: year, t: c.t, rows }; }
  }
  return mat;
}
async function wkFuzzy(mat, word){
  const forms = [word], k = wkVariants(word).filter(x => x !== word && /[ァ-ヶ]{3}/.test(x) && /[ぁ-ゖ]{2}/.test(word)).sort((x, y) => y.includes('の') - x.includes('の'))[0];
  if(k) forms.unshift(k.includes('の') ? k.slice(0, k.indexOf('の') + 1) : k);
  const got = await Promise.all(forms.slice(0, 2).map(f => wikiJSON('ja.wikipedia.org', 'action=opensearch&profile=fuzzy&redirects=resolve&limit=8&search=' + encodeURIComponent(f))));
  const titles = Array.from(new Set(got.flatMap(g => Array.isArray(g) ? g[1] : []))).slice(0, 14);
  if(!titles.length) return;
  const j = await wkTitles(titles);
  const pages = Object.values((j.query || {}).pages || {}).filter(p => p.pageid && p.ns === 0).map(wkPage).filter(p => !p.dis);
  pages.sort((x, y) => (y.v || 0) - (x.v || 0)).forEach((p, i) => { p.fz = i; wkPut(mat, p); });
}

/* ---------- 点を付ける ---------- */
const WK_ADULT = /アダルト|AV女優|AV監督|成人向け|ポルノ|アダルトゲーム|性風俗/;
const WK_LOWER = /楽曲|シングル|アルバム|バンド|ゲームソフト|コンピュータゲーム|株式会社|企業|鉄道駅|の駅|テレビドラマ|テレビ番組|漫画作品|アニメ/;
const WK_BOOKISH = /小説|文学|随筆|戯曲|詩集|著作|概念|理論|心理学|経済学|哲学|思考実験|用語/;
// 記事の頭の「題（よみ、…）」の読みが、打ったかなと同じか
function wkYomiSame(c, word){
  if(!/^[ぁ-ゖァ-ヺー]+$/.test(word) || (/[)）]$/.test(c.t) && WK_LOWER.test(c.d + c.t))) return false;
  const m = /^[^（(\n]{1,40}[（(]([^）)\n]{1,60})/.exec(c.x);
  return !!m && m[1].split(/[、,;；／/]/).some(y => lkFold(y.replace(/^[^ぁ-ゖァ-ヺ]*[:：]/, '')) === lkFold(word));
}
// 「あくたがわ賞」：漢字の部分が題にあり、かなの部分が記事の読みにある
function wkHalfKana(c, word){
  const m = /^([ぁ-ゖー]{3,})([一-鿿].*)$/.exec(word) || (/^([一-鿿]+)([ぁ-ゖー]{3,})$/.exec(word) || []).slice(0, 3);
  if(!m[1]) return false;
  const kana = /^[ぁ-ゖー]/.test(m[1]) ? m[1] : m[2], kanji = kana === m[1] ? m[2] : m[1];
  const head = c.x.slice(0, 80), yomi = (head.match(/[（(]([^）)]*)/g) || []).join('');
  return lkFold(c.t).includes(lkFold(kanji)) && (lkFold(yomi).includes(lkFold(kana + ''))) && !lkFold(c.t).includes(lkFold(kana));
}
function wkRank(mat, b){
  const word = mat.word, spaced = /[\s　]/.test(word), w = lkFold(word), own = wkOwn(word, b);
  const forms = wkVariants(word);
  const list = mat.pages.filter(c => !c.dis && !/^(もしかして|「?.{1,30}」?ではありませんか)/.test(c.x) && (WK_ADULT.test(word) || !WK_ADULT.test(c.d + c.x.slice(0, 200))));
  const authorIn = c => { const a = lkFold(own && own.author || ''); return a.length >= 2 && lkFold(c.t + c.d + c.x.slice(0, 400) + (c.line || '')).includes(a); };
  const rows = list.map(c => {
    const base = lkFold(wkBare(c.t)), o = { c, t: c.t, p: 0, own: false, why: '' };
    const same = c.from.some(f => f.startsWith('w:')) || forms.some(f => base === lkFold(f)) || !!c.line || c.from.some(f => f.startsWith('x:')) || wkYomiSame(c, word);
    if(own && own.kind === 'author' && wkSame(c.t, own.title)){ o.p = 100; o.own = true; o.why = 'author'; }
    else if(own && own.kind !== 'author' && authorIn(c) && (wkSame(c.t, own.title) || same) && (own.kind === 'title' || wkYomiSame(c, word))){ o.p = 100; o.own = true; o.why = 'title'; }
    else if(same) o.p = 100;
    else if(c.from.some(f => f.startsWith('y:'))) o.p = 100;
    else if(wkHalfKana(c, word)) o.p = 92;
    else if(!spaced && c.i != null && c.i < 3 && base.length >= 2 && (base.includes(w) || w.includes(base))) o.p = 60;
    if(c.fz != null) o.p = Math.max(o.p, 62 - 6 * c.fz);
    if(c.i != null) o.p = Math.max(o.p, 45 - 5 * c.i);
    o.tier = o.p >= 90 ? 'A' : o.p >= 50 ? 'B' : 'C';
    return o;
  });
  const many = rows.filter(o => o.tier === 'A').length >= 2;
  rows.forEach(o => {
    const kind = o.c.d + ' ' + (o.c.line || '') + ' ' + o.t + ' ' + o.c.x.slice(0, 120);
    let add = o.c.v == null ? 4 : Math.min(10, 5 * Math.log10(1 + o.c.v / 100));
    if(o.tier === 'A' && many){
      if(o.own) add += 25;
      if(WK_BOOKISH.test(kind)) add += 5;
      if(!/[（(]/.test(o.t)) add += 3;   // かっこの付かない記事は、その言葉の代表
    }
    if(o.tier === 'A' && WK_LOWER.test((o.c.d || o.c.line || '') + ' ' + (/[（(]([^)）]*)[)）]$/.exec(o.t) || ['', ''])[1])) add -= 15;
    if(o.tier === 'A' && !o.own && /映画/.test(o.c.d + ' ' + o.t)) add -= 10;
    if(o.c.frag) add -= 4;
    if(o.c.line && !forms.some(f => lkFold(wkBare(o.t)) === lkFold(f))) add -= 14;   // 別の題の記事の中で触れているだけ
    o.p += Math.min(25, add);
    if(o.own && /映画|ドラマ|アニメ|漫画|舞台|楽曲/.test(o.c.d + ' ' + o.t)) o.p -= 12;   // 読んでいる本の映画版などは、本の後
    if(o.c.fz != null && o.tier === 'B' && /[)）]$/.test(o.t)) o.p -= 8;
  });
  // 段を越えさせない：A どうし・B・C の順は保つ
  const order = { A: 0, B: 1, C: 2 };
  return rows.filter(o => o.p > 0).sort((x, y) => order[x.tier] - order[y.tier] || y.p - x.p);
}
// 辞書の中でいちばん合うもの
const WK_PROPER = /^[^。]{0,60}(小説|戯曲|短編|長編|作品|歌手|俳優|作家|映画|楽曲|テレビドラマ|漫画|政治家|選手|会社|曲名|謡曲|童話|随筆|詩集|歌集|絵本)/;
function wkDictBest(word, list){
  const entries = (list || []).filter(e => !NOT_DICT.test(e.dict) && !/ウィキペディア|Wikipedia/.test(e.dict));
  const w = lkFold(word), ws = lkFold(lkStem(word));
  const hit = entries.map(e => ({ e, s: scoreEntry2(e, word, [], entries) })).filter(x => headWords(x.e.head).map(lkFold).some(h => h === w || h === ws) || x.s >= 20).sort((x, y) => y.s - x.s);
  const best = hit[0] || null;
  // 国語辞典にふつうの言葉としてある（作品名・別の見出しへの矢印・英字の略語だけ、ではない）
  const plain = x => { const t = tidyText(x.e.text); return !/^[⇒→]/.test(t) && !WK_PROPER.test(firstLineOf(t)) && !/書籍タイトル[:：]/.test(t.slice(0, 120)) && !(/^[ァ-ヺー]+$/.test(word) && /^[A-Z.\s]{2,}$/.test(parseHead(x.e.head).origin)); };
  const dic = hit.filter(x => GENERAL_DICT.test(x.e.dict) && !isNetDict(x.e)), main = dic.filter(x => /大辞泉/.test(x.e.dict));
  const general = main.length && !main.some(plain) ? null : dic.find(plain);
  return { ok: !!best && best.s >= 20, best: best && best.e, score: best ? best.s : -99, general: general ? general.e : null, count: entries.length };
}
/* ---------- 何を答えにするか ---------- */
const wkBook = () => { const s = activeSession; return s && !s.noBook ? bookById(s.bookId) || null : null; };
// 文から、内容の言葉（漢字・カタカナのまとまり）を取り出す
const WK_THIN = /^(前|中|上|下|人|物|事|時|方|何|手|目|日|一|番|一番|今|他|的|言葉|意味|自分|作品|本)$/;
const wkTokens = w => Array.from(new Set((w.normalize('NFKC').match(/[ァ-ヶー]{2,}|[一-鿿々]+|[A-Za-z0-9]{2,}/g) || []).filter(x => !WK_THIN.test(x))));
const wkBody = c => c.t + ' ' + (c.sn || '') + ' ' + c.x.slice(0, 600) + ' ' + c.d;
function wkDecide(mat, b, pick){
  const word = mat.word, rows = wkRank(mat, b), spaced = /[\s　]/.test(word);
  // 文の形でも、そのままの題の記事があれば題名として扱う（吾輩は猫である）
  const sentence = (wkIsSentence(word) || wkIsAsking(word) || word.length > 20) && !(rows[0] && rows[0].tier === 'A'), tokens = wkTokens(word), w = lkFold(word);
  rows.forEach(o => { const body = lkFold(wkBody(o.c)); o.hit = tokens.filter(x => body.includes(lkFold(x))).length; o.near = o.hit + 2 * tokens.filter(x => x.length >= 2 && lkFold(o.t).includes(lkFold(x))).length; o.whole = w.length >= 4 && lkFold(o.c.sn || '').includes(w); if(o.whole) o.near++; });
  const dict = wkDictBest(word, mat.dict);
  const out = { rows, dict, sentence, tokens, type: 'none', row: null, note: '' };
  if(pick === '*dict' && dict.ok){ out.type = 'dict'; return out; }
  const chosen = pick && rows.find(o => o.t === pick);
  if(chosen){ out.type = 'wiki'; out.row = chosen; return out; }
  const top = rows[0];
  if(sentence){
    // 文は「答え」と言い切らない。言葉の重なりが多い順の一覧にする
    rows.sort((x, y) => y.near - x.near || y.p - x.p);
    if(dict.ok) out.type = 'dict';
    return out;
  }
  if(top && top.own){ out.type = 'wiki'; out.row = top; out.note = top.why === 'author' ? '『' + oneLine(b.title) + '』の著者なので、先に出しています。' : '『' + oneLine(b.title) + '』を読んでいるので、この作品を先に出しています。'; }
  else if(dict.ok && (dict.general || !top || top.tier !== 'A')) out.type = 'dict';
  else if(top && top.tier !== 'C'){ out.type = 'wiki'; out.row = top; if(top.tier === 'B') out.note = '「' + word + '」の見出しは無いので、いちばん近い記事を出しています。'; }
  else if(top && spaced && tokens.length > 1 && top.hit === tokens.length){ out.type = 'wiki'; out.row = top; out.note = '「' + word + '」にいちばん合いそうな記事です。'; }
  return out;
}

/* ---------- 画面 ---------- */
// 読んでいる物語の記事は、筋を書いてあることがあるので、開くまで見せない
const wkIsStory = b => !!b && (b.majorCategory === 'novel' || ['short', 'linked'].includes(b.style));
function wkSpoils(c, b){
  if(!wkIsStory(b) || (b.status === 'done')) return false;
  const a = lkFold(authorsOf(b)[0] || ''), body = lkFold(c.t + c.d + c.x.slice(0, 400) + (c.line || ''));
  if(wkSame(c.t, oneLine(b.title).replace(/\s*[（(〈].*$/, ''))) return !a || body.includes(a);
  return (b.stories || []).some(x => x.title && wkSame(c.t, oneLine(x.title))) && (!a || body.includes(a));
}
const wkURL = t => 'https://ja.wikipedia.org/wiki/' + encodeURIComponent(String(t).replace(/ /g, '_'));
const wkDesc = c => (c.line && c.line !== '-' ? c.line : '') || c.d || shortOf(c.x).slice(0, 44);
let wkReadBtn = (c, name) => '<a class="v2-btn wide wk-read" href="' + esc(wkURL(c.t)) + '" target="_blank" rel="noopener">ウィキペディア' + (name ? '「' + esc(c.t) + '」' : 'の記事') + 'を読む</a>';
function wkMark(text, words){
  let html = esc(text);
  words.filter(x => x.length >= 2).slice(0, 5).forEach(x => { html = html.split(esc(x)).join('\u0001' + esc(x) + '\u0002'); });
  return html.replace(/\u0001/g, '<mark>').replace(/\u0002/g, '</mark>');
}
let wkItemBtn = c => 'data-wkpick="' + esc(c.t) + '"';
function wkItemHTML(o, b, tokens){
  const c = o.c, hide = wkSpoils(c, b), sn = (c.sn || c.x).slice(0, 110);
  return '<div class="wk-item"><button type="button" class="wk-item-main" ' + wkItemBtn(c) + '>' + (c.im ? '<img src="' + esc(c.im) + '" alt="" loading="lazy">' : '') +
    '<span><b>' + esc(c.t) + '</b>' + (c.d ? '<small>' + esc(c.d) + '</small>' : '') + (hide ? '' : '<em>' + wkMark(sn, tokens) + '…</em>') + '</span></button>' +
    (hide ? '<details class="wk-spoil"><summary>物語の内容が書いてあるかも（見る）</summary><p>' + esc(sn) + '…</p></details>' : '') + '</div>';
}
const parseHeadV22 = parseHead;
parseHead = head => parseHeadV22(String(head || '').replace(/【[（(][^）)】]{1,8}[）)]\s*([A-Za-z][^】]*)】/, '【$1】').replace(/([ぁ-ゖ])[ァ-ヶー]+‥/, '$1'));
let wkForce = null;
const scoreEntryV22 = scoreEntry2;
scoreEntry2 = function(e){
  const s = scoreEntryV22.apply(this, arguments);
  return wkForce && e.dict === wkForce.dict && e.text === wkForce.text && e.head === wkForce.head ? s + 500 : s;
};
lookCtxWords = () => [];   // 本の分類の言葉では、辞書の順番を変えない
function wkAnswerHTML(mat, d, b){
  const list = mat.dict.filter(e => !/ウィキペディア|Wikipedia/.test(e.dict) || (mat.fail && !/小見出し/.test(e.dict)));
  const box = document.createElement('div');
  if(d.type === 'wiki'){
    const c = d.row.c, w = { title: c.t, text: c.x || c.d || c.t, others: [] };
    wkForce = { dict: 'ウィキペディア', text: w.text, head: w.title };
    try{ box.innerHTML = composeLook(mat.word, list, w, false).html; } finally { wkForce = null; }
    const card = box.querySelector('.lk-ans');
    if(card){
      const name = wkBare(c.t), m = /^[^（(\n]{1,40}[（(]\s*([ぁ-ゖー・\s]{2,30})(?=[）)、,／;])/.exec(c.x), yomi = m && !/^[ぁ-ゖァ-ヺー・\s＝=]+$/.test(name) ? m[1].replace(/[\s・]+/g, '') : '';
      card.querySelector('.lk-word').innerHTML = (yomi ? '<span class="lk-yomi">' + esc(yomi) + '</span>' : '') + '<b>' + esc(name) + '</b>';
      card.querySelector('.lk-say').dataset.say = yomi || name;
      card.querySelector('.lk-from').firstChild.textContent = '出典：ウィキペディア　';
      if(name !== c.t) card.querySelector('.lk-from').insertAdjacentText('afterbegin', '「' + c.t + '」の記事　');
      if(c.d) card.querySelector('.lk-top').insertAdjacentHTML('afterend', '<div class="lk-meta">' + esc(c.d) + '</div>');
      if(wkSpoils(c, b)){
        const det = document.createElement('details');
        det.className = 'wk-spoil';
        det.innerHTML = '<summary>物語の内容が書いてあるかも（見る）</summary>';
        const parts = card.querySelectorAll('.lk-short, .lk-body, .lk-open');
        if(parts.length){ parts[0].before(det); parts.forEach(x => det.appendChild(x)); }
        card.dataset.text = c.d || c.t;
      }
      card.querySelector('.look-save').insertAdjacentHTML('beforebegin', wkReadBtn(c));
    }
  } else {
    const e = d.dict.general || d.dict.best;
    wkForce = e;
    try{ box.innerHTML = composeLook(mat.word, list.length ? list : mat.dict, null, false).html; } finally { wkForce = null; }
    const top = d.rows[0], save = box.querySelector('.lk-ans .look-save');
    if(save && top && top.tier === 'A') save.insertAdjacentHTML('beforebegin', wkReadBtn(top.c, true));
  }
  return { ans: Array.from(box.querySelectorAll('.lk-ans')).map(x => x.outerHTML).join(''), more: Array.from(box.querySelectorAll('.v20-tatoe, details.look-more')).map(x => x.outerHTML).join('') };
}
function wkView(mat, b, st){
  const word = mat.word, d = wkDecide(mat, b, st.pick);
  let html = (mat.note ? '<div class="v2-sub wk-note">' + esc(mat.note) + '</div>' : '') + (mat.year ? wkYearHTML(mat.year) : ''), more = '';
  const waiting = st.wait === 'dict' && !(d.row && d.row.own) || st.wait === 'wiki' && d.type !== 'dict';
  if(waiting) html += '<div class="lk-loading"><i></i><i></i><i></i><span>' + (st.wait === 'dict' ? '辞書を見ています…' : 'ウィキペディアを見ています…') + '</span></div>';
  else if(d.type !== 'none'){
    const a = wkAnswerHTML(mat, d, b);
    html += (d.note ? '<div class="v2-sub wk-note">' + esc(d.note) + '</div>' : '') + a.ans;
    more = a.more;
  }
  // ちがう意味
  const used = new Set(d.row && !waiting ? [d.row.t] : []);
  const senses = waiting || d.sentence ? [] : d.rows.filter(o => o.tier === 'A' && !used.has(o.t)).slice(0, 10);
  senses.forEach(o => used.add(o.t));
  const chip = (id, name, desc) => '<button type="button" class="wk-sense" data-wkpick="' + esc(id) + '"><b>' + esc(name) + '</b>' + (desc ? '<small>' + esc(desc) + '</small>' : '') + '</button>';
  const backToDict = d.type === 'wiki' && !waiting && d.dict.ok ? chip('*dict', '辞書の意味', shortOf(tidyText((d.dict.general || d.dict.best).text)).slice(0, 40)) : '';
  if(senses.length || backToDict) html += '<div class="wk-senses"><div class="lk-near-h">' + (d.type === 'dict' ? 'ウィキペディア・ちがう意味' : 'ちがう意味') + '</div>' + backToDict + senses.slice(0, 4).map(o => chip(o.t, o.t, wkDesc(o.c))).join('') +
    (senses.length > 4 ? '<details class="wk-moreitems"><summary>ちがう意味をもっと見る（' + (senses.length - 4) + '）</summary>' + senses.slice(4).map(o => chip(o.t, o.t, wkDesc(o.c))).join('') + '</details>' : '') + '</div>';
  // もしかして
  const maybe = [];
  const sug = /[\s　]/.test(word) ? mat.sug : mat.sug.replace(/[\s　]+/g, '');
  if(sug && lkFold(sug) !== lkFold(word) && (d.type === 'none' || d.type === 'wiki' && d.row.tier !== 'A')) maybe.push(sug);
  if(d.type === 'none') d.rows.filter(o => o.tier === 'B' && o.c.fz != null && !used.has(o.t)).slice(0, 4).forEach(o => maybe.push(o.t));
  if(maybe.length && !d.sentence) html += '<div class="look-others"><span>もしかして</span>' + Array.from(new Set(maybe)).slice(0, 4).map(t => '<button type="button" class="v2-chip" data-hit="' + esc(t) + '">' + esc(t) + '</button>').join('') + '</div>';
  // ほかの記事。言葉がまったく出てこないものは出さない
  const w = lkFold(word), need = d.sentence ? Math.min(2, d.tokens.length || 2) : 1;
  const rest = d.rows.filter(o => !used.has(o.t) && (d.sentence ? o.near >= need : o.tier !== 'C' || lkFold(wkBody(o.c)).includes(w) || (d.tokens.some(x => x.length >= 2) && o.hit === d.tokens.length) || /[\s　]/.test(word) && o.hit));
  if(rest.length){
    const quote = d.sentence && rest.some(o => o.whole);
    html += '<div class="lk-near-h">' + (quote ? 'この文が出てくる作品・記事' : d.type === 'none' ? '近い記事' : 'ほかの記事') + '</div><div class="wk-list">' + rest.slice(0, 5).map(o => wkItemHTML(o, b, d.tokens)).join('') + '</div>' +
      (rest.length > 5 ? '<details class="wk-moreitems"><summary>もっと見る（' + (rest.length - 5) + '）</summary><div class="wk-list">' + rest.slice(5).map(o => wkItemHTML(o, b, d.tokens)).join('') + '</div></details>' : '');
  }
  // 見つからない・つながらないの言い分け
  const cant = [mat.dictFail ? '辞書サイト' : '', mat.fail ? 'ウィキペディア' : ''].filter(Boolean).join('と');
  const busy = mat.fail === 'busy' && !mat.dictFail;
  const again = '<button type="button" class="v2-link lk-again" data-relook="' + esc(word) + '">調べ直す</button>';
  if(!st.wait){
    if(d.type === 'none' && !rest.length && !mat.year) html = '<div class="lk-none"><b>「' + esc(word) + '」</b>' + (cant ? 'は、' + cant + (busy ? 'が混み合っていて調べられませんでした。少し待って「調べ直す」を押してください。' : 'につながらず調べられませんでした（電波が弱いときなど）。')
      : d.sentence ? 'にぴったりの記事は見つかりませんでした。うろ覚えの説明から探すときは、下のボタンが確かです。' : 'は、辞書にもウィキペディアにも見出しがありませんでした。') + '</div>' + html;
    else if(cant) html += '<div class="v2-sub wk-note">' + cant + (busy ? 'が混み合っていて' : 'につながらず') + '、ここにあるものだけ出しています。</div>';
    if(cant || st.cached) more += again;
    if(d.type === 'none') more += '<a class="v2-btn fill wide lk-google" href="' + esc(googleURL(shapeQuery(word))) + '" target="_blank" rel="noopener">Googleで「' + esc(word) + '」を調べる</a>';
  } else if(!waiting) html += '<div class="v2-sub lk-wait">' + (st.wait === 'dict' ? '辞書も見ています…' : 'ウィキペディアも見ています…') + '</div>';
  return { html: html + more, d };
}

/* ---------- 年の入った言葉（本屋大賞 2025） ---------- */
const wkClean = el => { const c = el.cloneNode(true); c.querySelectorAll('style,script,sup.mw-ref,.reference,.mw-editsection,rt,rp').forEach(x => x.remove()); return c.textContent.replace(/\s+/g, ' ').trim(); };
async function wkYearRows(title, year){
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 12000);
  try{
    const res = await fetch('https://ja.wikipedia.org/w/rest.php/v1/page/' + encodeURIComponent(title.replace(/ /g, '_')) + '/html', { signal: ctl.signal });
    if(!res.ok) return [];
    const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
    doc.querySelectorAll('.navbox, .infobox, .metadata, [role="navigation"]').forEach(x => x.remove());
    const has = new RegExp('(^|\\D)' + year + '(\\D|$)'), out = [];
    const cells = (tr, n) => Array.from(tr.children).map(wkClean).filter(Boolean).slice(0, n || 5).map(x => x.slice(0, 80)).join('　');
    // 「2025年（第22回）」のような見出しの下の表・箇条書き
    const h = Array.from(doc.querySelectorAll('h2,h3,h4')).find(x => has.test(wkClean(x)) && wkClean(x).length < 40);
    const sec = h && h.closest('section');
    if(sec){
      const rows = Array.from(sec.querySelectorAll('tr')).filter(r => r.querySelector('td')).slice(0, 4).map(r => cells(r));
      const lis = rows.length ? [] : Array.from(sec.querySelectorAll('li')).slice(0, 5).map(x => wkClean(x).slice(0, 120));
      if(rows.length || lis.length) return [wkClean(h)].concat(rows, lis);
    }
    // 年ごとの行がある表・箇条書き
    doc.querySelectorAll('tr').forEach(r => { const first = Array.from(r.children).slice(0, 2).map(wkClean).join(' '); if(r.querySelector('td') && has.test(first) && first.length < 90) out.push(cells(r, 7)); });
    if(!out.length) doc.querySelectorAll('li').forEach(x => { const t = wkClean(x); if(has.test(t.slice(0, 24)) && t.length < 260) out.push(t.slice(0, 160)); });
    return out.slice(0, 6);
  } catch(_) { return []; } finally { clearTimeout(timer); }
}
function wkYearHTML(y){
  return '<div class="look-card wk-year" data-src="ウィキペディア" data-text="' + esc(y.rows.join('\n')) + '"><small>「' + esc(y.t) + '」の記事の、' + y.y + '年のところ</small>' + y.rows.map((r, i) => '<p' + (i === 0 && /年/.test(r) && r.length < 40 ? ' class="h"' : '') + '>' + esc(r) + '</p>').join('') + saveRowHTML + '</div>';
}

/* ---------- 控え（この端末だけ・20語）。並べ替えは毎回やり直すので、材料だけ残す ---------- */
const WK_CACHE = 'reading-log-look-cache2';
try{ localStorage.removeItem('reading-log-look-cache'); } catch(_) {}
function wkCacheGet(key){ const c = (readJSON(WK_CACHE, {}) || {})[key]; return c && Date.now() - c.at < 14 * 86400000 ? c : null; }
function wkCachePut(key, mat){
  if(mat.fail || mat.dictFail) return;
  try{
    const all = readJSON(WK_CACHE, {}) || {};
    all[key] = Object.assign({}, mat, { at: Date.now(), dict: mat.dict.slice(0, 9), pages: mat.pages.slice(0, 18).map((p, i) => Object.assign({}, p, { x: p.x.slice(0, i < 4 ? 1000 : 260) })) });
    Object.keys(all).sort((a, c) => all[c].at - all[a].at).slice(20).forEach(k => delete all[k]);
    localStorage.setItem(WK_CACHE, JSON.stringify(all));
  } catch(_) {}
}
// 用語集：辞書か、同じ見出しの記事だけ残す。同じ中身なら書かない
function wkSaveGloss(mat, d, b, asked){
  const s = activeSession;
  if(!s || d.sentence || d.type === 'none' || (d.type === 'wiki' && d.row.tier !== 'A')) return;
  const e = d.type === 'wiki' ? { src: 'wikipedia', dict: 'ウィキペディア', head: d.row.t, text: wkSpoils(d.row.c, b) ? (d.row.c.d || shortOf(d.row.c.x)) : d.row.c.x } : d.dict.general || d.dict.best;
  if(!e.text) return;
  const t = noRuby(fillDash(tidyText(e.text), parseHead(e.head), mat.word)), text = t.length > 400 ? t.slice(0, 400) + '…' : t;
  const old = (plusOf(bookById(s.bookId)).glossary || []).find(g => g.w === asked);
  if(old && old.v >= 4 && old.text === text) return;
  const yomi = readingOf([e].concat(mat.dict), mat.word, d.type === 'wiki' ? d.row.c.x : '');
  updateBook(s.bookId, plus => {
    const rec = { w: asked, text, src: srcLabel(e), at: old && old.v >= 4 ? old.at : Date.now(), v: 4, yomi: yomi || '', short: shortOf(t) };
    if(d.type === 'wiki') rec.title = d.row.t; else if(e.url) rec.url = e.url;
    plus.glossary = (plus.glossary || []).filter(g => g.w !== asked).concat(rec).slice(-300);
  });
}

/* ---------- AIの見立て：答えが弱いときだけ、当てはまりそうな言葉を挙げてもらい、実在するものだけ出す ---------- */
const WK_AI_STOP = 'reading-log-ai-stop';
const wkGuessMemo = new Map();
async function wkGuess(word, seq){
  if(!readOcrKey() || localStorage.getItem(WK_AI_STOP) === ocrQuotaDay()) return;
  const box = $('wkGuess');
  if(!box) return;
  box.innerHTML = '<div class="lk-loading"><i></i><i></i><i></i><span>AIが、当てはまりそうな言葉を考えています…</span></div>';
  let html = '';
  try{
    if(!wkGuessMemo.has(word)){
      const body = { systemInstruction: { parts: [{ text: '日本語の調べもの係です。うろ覚えの説明や打ち間違いから、当てはまりそうな正式な言葉（ウィキペディアか国語辞典の見出しになっているもの）を、可能性の高い順に3つまで挙げます。JSONの文字列の配列だけを返します。例：["社会的手抜き","傍観者効果"]' }] },
        contents: [{ role: 'user', parts: [{ text: word }] }], generationConfig: { maxOutputTokens: 1024 } };
      let words = null, quota = false;
      for(const model of ocrModelsForToday().slice(0, 2)){
        const r = await postGemini(model, body, { cancelled: false, abort: null });
        if(r.status === 429) quota = true;
        if(r.status !== 200) continue;
        const t = ((((r.data || {}).candidates || [])[0] || {}).content || {}).parts || [];
        const m = /\[[\s\S]*\]/.exec(t.filter(p => p.text && !p.thought).map(p => p.text).join(''));
        try{ words = JSON.parse(m[0]).filter(x => typeof x === 'string' && x.length <= 40).slice(0, 3); } catch(_) {}
        if(words) break;
      }
      if(!words && quota) localStorage.setItem(WK_AI_STOP, ocrQuotaDay());
      if(words && words.length){
        const mat = { word, pages: [] };
        wkAddDirect(mat, await wkTitles(words), words, 'w:');
        const found = [];
        for(const x of words){
          const p = mat.pages.find(c => c.from.includes('w:' + x));
          if(p){ found.push({ w: x, text: shortOf(p.x) || p.d }); continue; }
          const best = wkDictBest(x, (await wkDict(x)).list);
          if(best.ok) found.push({ w: x, text: shortOf(tidyText((best.general || best.best).text)) });
        }
        wkGuessMemo.set(word, found);
      }
    }
    const list = wkGuessMemo.get(word) || [];
    if(list.length) html = '<div class="lk-near-h">AIの見立て（押すと調べます）</div>' + list.map(x => '<button type="button" class="lk-near wk-guess" data-hit="' + esc(x.w) + '"><b>' + esc(x.w) + '</b><span>' + esc(x.text) + '</span></button>').join('');
  } catch(_) {}
  const now = $('wkGuess');
  if(now && wkSeq === seq) now.innerHTML = html;
}

/* ---------- 調べる ---------- */
let wkSeq = 0;
const wkJobs = new Map();   // 同じ言葉を二重に取りに行かない
showMeaning = async function(word){
  word = oneLine(word).trim().replace(/^[「『](.*)[」』]$/, '$1');
  if(!word) return;
  word = askCore(word);
  const seq = ++wkSeq, b = wkBook();
  if(ui.lookShown !== word) ui.wkPick = '';
  ui.lookShown = word; ui.lookSel = '';
  const alive = () => wkSeq === seq && ui.lookShown === word;
  if(ui.lookTab === 'img'){
    const head = lookHeadHTML(word), draw = html => { if(alive()) drawLook(word, head + html); };
    draw('<div class="v2-sub">画像を探しています…</div>');
    const imgs = await lookImages(word);
    draw(imgs.length ? '<div class="look-imgs">' + imgs.map(x => '<a href="' + esc(x.url) + '" target="_blank" rel="noopener"><img src="' + esc(x.src) + '" alt="" loading="lazy"><span>' + esc(x.title) + '</span></a>').join('') + '</div>'
      : '<div class="v2-sub">画像が見つかりませんでした。上の「Google画像」で探せます。</div>');
    return;
  }
  const again = ui.lookAgain === word;
  ui.lookAgain = '';
  const own = wkOwn(word, b), key = word + (own ? '\t' + b.id : '');
  const paint = (mat, st) => {
    if(!alive()) return;
    st.pick = ui.wkPick;
    const v = wkView(mat, b, st);
    drawLook2(word, lookTabsHTML() + v.html + lookExtHTML(mat.word));
    if(st.wait) return;
    const weak = v.d.type === 'none' || (v.d.type === 'wiki' && v.d.row.tier !== 'A' && !ui.wkPick);
    const asking = /[?？]|何|なに|なぜ|どう|誰|だれ/.test(word) && v.d.sentence;
    addAiBox(word, asking || (weak && !readOcrKey()));
    if(weak && !asking && readOcrKey()){
      const at = document.querySelector('#aiLook');
      if(at) at.insertAdjacentHTML('beforebegin', '<div id="wkGuess"></div>');
      wkGuess(word, seq);
    }
    wkSaveGloss(mat, v.d, b, word);
  };
  const cached = again ? null : wkCacheGet(key);
  if(cached){ paint(cached, { cached: true }); return; }
  const saved = glossaryOf(word);
  if(!ui.wkPick) drawLook2(word, lookTabsHTML() + (saved && saved.v >= 2 ? '<div class="look-card saved" data-src="' + esc(saved.src || '用語集') + '" data-text="' + esc(saved.text) + '"><small>前に調べた意味（最新を確かめています…）</small>' + rubyHTML(saved.text) + '</div>' : '') +
    '<div class="lk-loading"><i></i><i></i><i></i><span>辞書とウィキペディアで調べています…</span></div>' + lookExtHTML(word));
  let job = again ? null : wkJobs.get(key);
  if(!job){
    job = { steps: [] };
    job.p = wkFetchWord(word, b, (mat, wait) => job.steps.forEach(f => f(mat, wait))).then(mat => { wkCachePut(key, mat); return mat; }).finally(() => { if(wkJobs.get(key) === job) wkJobs.delete(key); });
    wkJobs.set(key, job);
  }
  job.steps.push((mat, wait) => paint(mat, { wait }));
  paint(await job.p, {});
};
$('readingOverlay').addEventListener('click', e => {
  const t = e.target.closest('[data-wkpick]');
  if(!t || !ui.lookShown) return;
  ui.wkPick = t.dataset.wkpick;
  showMeaning(ui.lookShown);
  const box = $('lookResult');
  if(box && box.getBoundingClientRect().top < 0) box.scrollIntoView({ block: 'start' });
});

/* ---------- 記録する言葉・入力欄 ---------- */
// 「とは」などは外して残す。「、」は言葉の区切りに使っているので空白にする
const addWordV22 = addWord;
addWord = function(word){
  const w = oneLine(word).trim();
  return addWordV22((askCore(w) || w).replace(/\s*とは$/, '').replace(/[、,，]+/g, ' ').trim());
};
// 目次の取得などで画面が描き直されても、打ちかけの文字を消さない
const renderLookupV22 = renderLookup;
renderLookup = function(){
  const old = $('lookWord'), v = old ? old.value : '', on = !!old && document.activeElement === old, at = on ? [old.selectionStart, old.selectionEnd] : null;
  renderLookupV22();
  const now = $('lookWord');
  if(!now || !v) return;
  now.value = v;
  if(on){ now.focus(); try{ now.setSelectionRange(at[0], at[1]); } catch(_) {} }
};
// ＋から調べたときは、本の情報を順番決めに使わない
const lookFromAnywhereV22 = lookFromAnywhere;
lookFromAnywhere = function(){
  const before = activeSession && activeSession.id;
  lookFromAnywhereV22();
  const s = activeSession;
  if(s && s.id !== before && kindOf(s) === 'lookup'){ s.noBook = true; writeJSON(SESSION_KEY, s); }
};
window.wkTest = { fetchWord: wkFetchWord, rank: wkRank, decide: wkDecide };   // 手元で当たり具合を測るとき用

})();
