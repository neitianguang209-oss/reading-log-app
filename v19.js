/* =========================================================
   v19（2026-12-17）
   ① 本棚・本の画面から読み始めるときは、先に「きっかけ」→そのまま読書中へ
   ② 調べもの：ネットの言葉の辞典と、AI（Google検索つき）で、辞書に無い言葉や「これ何？」にも答える
   ③ ふりかえりに「1冊ごとの読了タイム」（何時間で読んだか・1ページ何分か）
   （Google から戻ったら読書の画面へ、は v6.js）
   index.html → v2.js 〜 v18.js の後に読み込む。
========================================================= */

/* ---------- ① 読み始める流れ ---------- */
let v19Going = '';
const firstStart = b => !!b && b.status !== 'done' && !(b.kikkake || '').trim() && (b.status === 'tsundoku' || !(plusOf(b).sessions || []).length);
const startSessionV18 = startSession;
startSession = function(bookId){
  if(!activeSession && v19Going !== bookId && firstStart(bookById(bookId))){ openKikkakeSheet(bookId, { start: true }); return; }
  startSessionV18(bookId);
};
// きっかけの画面の「読み始める」：読書の画面を開いて、すぐ測り始める
function beginReading(id){
  v19Going = id;
  try{
    startSession(id);
    const b = bookById(id);
    if(activeSession && activeSession.bookId === id && !activeSession.start) startKind(typeof lastKindFor === 'function' ? lastKindFor(b) : 'read');
  } finally {
    v19Going = '';
    const i = kikkakeQueue.indexOf(id);
    if(i >= 0) kikkakeQueue.splice(i, 1);   // いま聞いたばかりなので、後でもう一度は聞かない
  }
}

/* ---------- ② 調べもの ---------- */
SRC_NAME.nico = 'ニコニコ大百科';
SRC_NAME.pixiv = 'ピクシブ百科事典';
// ネットの辞典は、国語辞典があるときは下にする
const scoreEntryV18 = scoreEntry2;
scoreEntry2 = function(e, word, ctx, entries){
  return scoreEntryV18(e, word, ctx, entries) - (e.src === 'nico' || e.src === 'pixiv' ? 8 : 0);
};
// 「〇〇って何」「〇〇の意味」は言葉だけにする
const askCore = w => String(w || '').replace(/[?？!！。]+$/, '').replace(/(って(何|なに|どういう意味)|とは(何|なに)?|の意味|の読み方|は何|ってなに)$/, '').trim() || w;
// 言葉ではなく、説明や質問の文
const isQuestion = w => w.length > 12 || /[?？]|って|どういう|なんて|みたいな|のような|という意味|何て|なに$|何$/.test(w) || /[ぁ-んァ-ヶ一-龠][ 　]+[ぁ-んァ-ヶ一-龠]/.test(w);

const AI_NOSEARCH_KEY = 'reading-log-ai-nosearch';
const aiMemo = new Map();
async function askAiWord(word){
  if(aiMemo.has(word)) return aiMemo.get(word);
  const b = activeSession && bookById(activeSession.bookId);
  const prompt = '調べたいこと：' + word + '\n' +
    (b ? '読んでいる本：『' + oneLine(b.title) + '』' + (b.author || '') + '（この本に関係があれば、その意味を先に。関係なければ触れない）\n' : '') +
    '言葉ならその意味、漢字なら読みと意味、うろ覚えの説明や質問なら当てはまる言葉や答えを教えてください。新しい言葉・ネットの言葉・固有名詞も対象です。';
  const system = '日本語の調べもの係です。最初の行は「言葉（読み）」、次の行から意味を短く分かりやすく。必要なら使い方の例を1つ。全体で350字以内。たとえ・比喩・慣用句としても使う言葉（例：パブロフの犬）は、意味を「【もとの意味】」「【たとえとしての使い方】」「【例文】」の3つに分け、たとえの方を具体的に書く。記号の装飾（** や #）は使わない。分からないときは正直に「はっきりしません」と書く。';
  const body = search => {
    const o = { systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { maxOutputTokens: 2048 } };
    if(search) o.tools = [{ google_search: {} }];
    return o;
  };
  const today = ocrQuotaDay();
  const noSearch = localStorage.getItem(AI_NOSEARCH_KEY) === today;
  let searchRefused = false, last = 0;
  // 検索つきを先に試し、使えない（回数切れ・未対応）ときは検索なしで答える。写真の読み取りの回数の控えは変えない
  for(const search of (noSearch ? [false] : [true, false])){
    for(const model of ocrModelsForToday().slice(0, 3)){
      const r = await postGemini(model, body(search), { cancelled: false, abort: null });
      last = r.status;
      if(r.status !== 200){
        if(classifyOcrHttpError(r.status, r.data) === 'key') throw new Error('key');
        if(search && (r.status === 429 || r.status === 400 || r.status === 403)) searchRefused = true;
        continue;
      }
      const cand = r.data && r.data.candidates && r.data.candidates[0];
      const text = (((cand || {}).content || {}).parts || []).filter(p => p && p.text && !p.thought).map(p => p.text).join('').replace(/\*\*|^#+\s*/gm, '').trim();
      if(!text) continue;
      const g = cand.groundingMetadata || {};
      const out = { text, searched: !!(g.groundingChunks || []).length,
        sites: (g.groundingChunks || []).map(c => c.web).filter(w => w && /^https:/.test(w.uri || '')).slice(0, 4),
        queries: (g.webSearchQueries || []).slice(0, 3) };
      if(searchRefused) localStorage.setItem(AI_NOSEARCH_KEY, today);
      aiMemo.set(word, out);
      return out;
    }
  }
  throw new Error(last === 429 ? 'quota' : 'fail');
}
function aiCardHTML(word, a){
  return '<div class="look-card lk-ai" data-src="AI" data-text="' + esc(a.text) + '"><small>AIの答え' + (a.searched ? '（Google検索つき）' : '（検索なし・まちがうことがあります）') + '</small>' +
    '<div class="lk-text">' + esc(a.text) + '</div>' +
    (a.sites.length ? '<div class="lk-sites">' + a.sites.map(s => '<a href="' + esc(s.uri) + '" target="_blank" rel="noopener">' + esc(s.title || 'ページ') + '</a>').join('') + '</div>' : '') +
    (a.queries.length ? '<div class="lk-sites">' + a.queries.map(q => '<a href="' + esc(googleURL(q)) + '" target="_blank" rel="noopener">🔍 ' + esc(q) + '</a>').join('') + '</div>' : '') +
    saveRowHTML + '</div>';
}
async function fillAi(word){
  const box = $('aiLook');
  if(!box || box.dataset.word !== word || box.dataset.busy) return;
  box.dataset.busy = '1';
  box.innerHTML = '<div class="lk-loading"><i></i><i></i><i></i><span>AIが調べています…</span></div>';
  const show = html => { const el = $('aiLook'); if(el && el.dataset.word === word){ delete el.dataset.busy; el.innerHTML = html; } };
  try{ show(aiCardHTML(word, await askAiWord(word))); }
  catch(e){
    const why = e.message === 'key' ? 'AIのキーが使えません。設定で入れ直してください。' : e.message === 'quota' ? 'AIの今日の回数を使い切ったようです。' : 'AIにつながりませんでした。';
    show('<div class="v2-sub">' + why + '</div><button type="button" class="v2-btn wide" data-askai>もう一度AIに聞く</button>');
  }
}
// 辞書の結果の下に、AI の欄を足す。辞書で足りないときは自動で聞く
function addAiBox(word, auto){
  const res = $('lookResult');
  if(!res || ui.lookShown !== word || ui.lookTab === 'img' || $('aiLook')) return;
  const box = document.createElement('div');
  box.id = 'aiLook';
  box.dataset.word = word;
  const has = !!readOcrKey();
  box.innerHTML = has ? '<button type="button" class="v2-btn wide lk-askai" data-askai>AIに聞く（Google検索つき）</button>'
    : (auto ? '<div class="v2-sub">設定の「写真から引用を読み取る」でAIのキーを入れると、辞書に無い言葉や「これ何？」にもこの画面で答えます。</div>' : '');
  const before = res.querySelector('.lk-ext, .lk-google');
  if(auto){ res.querySelectorAll('.lk-none + .v2-sub').forEach(x => x.remove()); }
  if(before) before.parentNode.insertBefore(box, before); else res.appendChild(box);
  if(has && auto) fillAi(word);
}
const showMeaningV18 = showMeaning;
showMeaning = async function(word){
  word = oneLine(word).trim();
  if(!word) return;
  const core = askCore(word), question = isQuestion(core);
  if(ui.lookTab === 'img') return showMeaningV18(word);
  if(question){
    // 文は辞書の見出しに無いので、先に AI に聞く
    ui.lookShown = word;
    drawLook2(word, lookTabsHTML() + lookExtHTML(word));
    addAiBox(word, true);
    return;
  }
  await showMeaningV18(core);
  if(ui.lookShown !== core) return;
  const g = composeBest;
  const phrase = /[ぁ-んァ-ヶ一-龠]の[ァ-ヶ一-龠ぁ-ん]/.test(core) || core.length >= 5;   // たとえで使いそうな言葉は、キーがあれば自動で聞く
  addAiBox(core, !g || g.word !== core || g.score < 20 || (phrase && !!readOcrKey()));
};
let composeBest = null;
const composeLookV18 = composeLook;
composeLook = function(word){
  const c = composeLookV18.apply(this, arguments);
  composeBest = { word, score: c.best ? c.best.score : -99 };
  return c;
};
$('readingOverlay').addEventListener('click', e => {
  if(e.target.closest('[data-askai]')){ const box = $('aiLook'); if(box) fillAi(box.dataset.word); }
  if(e.target.closest('#lookResult a')) ui.lookOut = Date.now();
}, true);
const renderLookupV18 = renderLookup;
renderLookup = function(){
  renderLookupV18();
  const input = $('lookWord');
  if(input) input.placeholder = '言葉・漢字・「これ何？」でも';
};

/* ---------- ③ 1冊ごとの読了タイム ---------- */
// その本を読むのにかかった時間。全部測れていれば実績、一部だけなら1ページの速さから計算
function bookTime(b){
  const list = plusOf(b).sessions || [];
  const ms = list.reduce((n, s) => n + readMs(s), 0);
  const v = speedOf(list), total = plusOf(b).totalPages || 0;
  if(!ms) return null;
  const whole = total && v.pages >= total * 0.9;
  const est = !whole && total && v.pages >= 10 ? v.perPage * total : 0;
  return { ms, perPage: v.perPage, pages: v.pages, total, whole, est, time: whole ? ms : est };
}
const daysText = b => b.startDate && b.endDate && b.endDate >= b.startDate ? Math.round((dateToTime(b.endDate) - dateToTime(b.startDate)) / 86400000) + 1 + '日間' : '';
function bookTimeLine(b, t){
  return t.whole ? '<em>' + durationText(t.time) + '</em>で読みました' : t.est ? '約<em>' + roughText(t.est) + '</em>で読める速さ' : '測った時間 <em>' + durationText(t.ms) + '</em>';
}
function bookTimeSub(b, t){
  return [t.perPage ? '1ページ ' + perPageText(t.perPage) : '', t.total ? t.total + 'ページ' : '', daysText(b),
    !t.whole && t.pages ? '測れたのは' + t.pages + 'ページ分' : ''].filter(Boolean).join('・');
}
function bookTimeHTML(){
  if(!settings.showTime) return '';
  const range = periodRange(ui.period, ui.periodOffset);
  const list = doneList().filter(b => range.from === '' || (b.endDate >= range.from && b.endDate <= range.to))
    .sort((a, c) => String(c.endDate || '').localeCompare(String(a.endDate || '')))
    .map(b => ({ b, t: bookTime(b) })).filter(x => x.t);
  const head = '<div class="v2-sec"><h2>1冊ごとの読了タイム</h2></div>';
  if(!list.length) return head + '<div class="v2-card v2-empty">読書タイマーで測った本を読み終えると、何時間で読んだかがここに出ます。</div>';
  const known = list.filter(x => x.t.time), paced = list.filter(x => x.t.perPage);
  const avg = known.length ? known.reduce((n, x) => n + x.t.time, 0) / known.length : 0;
  const per = paced.length ? paced.reduce((n, x) => n + x.t.perPage * x.t.pages, 0) / paced.reduce((n, x) => n + x.t.pages, 0) : 0;
  const cell = (k, v, d) => '<div><div class="k">' + k + '</div><div class="v">' + v + '</div><div class="d">' + d + '</div></div>';
  const row = x => '<button type="button" class="bt-row" data-open="' + esc(x.b.id) + '">' + coverHTML(x.b) + '<span><b>' + esc(oneLine(x.b.title)) + '</b><span class="bt-main">' + bookTimeLine(x.b, x.t) + '</span><small>' + esc(bookTimeSub(x.b, x.t)) + '</small></span></button>';
  return head + '<div class="v2-card"><div class="stat-row two">' + cell('1冊あたり', avg ? roughText(avg) : '—', known.length ? known.length + '冊の平均' : '') + cell('1ページあたり', per ? perPageText(per) : '—', '') + '</div>' +
    list.slice(0, 5).map(row).join('') + (list.length > 5 ? '<details><summary class="v2-link">ほかの本（' + (list.length - 5) + '冊）</summary>' + list.slice(5).map(row).join('') + '</details>' : '') + '</div>';
}
const summaryHTMLV18 = summaryHTML;
summaryHTML = function(){
  const html = summaryHTMLV18();
  const add = bookTimeHTML();
  const marks = ['<div class="v2-sec"><h2>ハイライト</h2>', '<div class="v2-sec"><h2>1年の推移</h2>', '<div class="v2-sec"><h2>読書の足あと</h2>'];
  for(const m of marks){ const at = html.indexOf(m); if(at >= 0) return html.slice(0, at) + add + html.slice(at); }
  return html.replace(/<\/div>$/, add + '</div>');
};
// 本の画面にも
const renderDetailBodyV18 = renderDetailBody;
renderDetailBody = function(b){
  const r = renderDetailBodyV18.apply(this, arguments);
  const body = $('detailBody');
  body.querySelectorAll('.bt-detail').forEach(x => x.remove());
  const t = b && b.status === 'done' && settings.showTime ? bookTime(b) : null;
  if(t){
    const html = '<div class="v2-card bt-detail"><div class="bt-main">この本は' + bookTimeLine(b, t) + '</div><small>' + esc(bookTimeSub(b, t)) + '</small></div>';
    const total = body.querySelector('.v14-total');
    if(total) total.insertAdjacentHTML('beforebegin', html); else body.insertAdjacentHTML('afterbegin', html);
  }
  return r;
};

/* 戻る前にアプリが閉じられていたときも、読書の画面を開く */
if(window.returnedFromGoogle && activeSession && activeSession.start) openReading();
