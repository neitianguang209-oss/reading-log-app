/* =========================================================
   v7（2026-12-02）：
   ① 調べものは同じ画面に答えを出す（Google へはボタンを押したときだけ）。出た文は引用・メモに残せる
   ② 読書の記録は「本ごと・1日ごと」に1件へまとめる
   ③ 読書の開始前の画面に「今日読んだ分数を直接書く」欄
   index.html → v2.js 〜 v6.js の後に読み込む。
========================================================= */

/* ---------- ② 1日1件にまとめる（本への書き込みは必ず updateBook を通る） ---------- */
function compactDays(plus){
  const list = plus.sessions || [];
  if(list.length < 2) return;
  const groups = new Map();
  list.forEach(s => {
    const d = dateOfMs(s.start);
    if(!groups.has(d)) groups.set(d, []);
    groups.get(d).push(s);
  });
  if(groups.size === list.length) return;
  const out = [];
  groups.forEach(g => {
    if(g.length === 1){ out.push(g[0]); return; }
    g.sort((a, c) => a.start - c.start);
    const sum = f => g.reduce((n, s) => n + f(s), 0);
    const starts = g.map(s => s.startPage).filter(n => n != null), ends = g.map(s => s.endPage).filter(n => n != null);
    const m = Object.assign({}, g[0]);
    m.elapsed = sum(readMs);                       // 読書時間は全部
    m.lookupMs = sum(s => s.lookupMs || 0);        // 調べものはその内数
    if(m.lookupMs){ m.lookIn = true; m.lookupMs = Math.min(m.lookupMs, m.elapsed); } else { delete m.lookupMs; delete m.lookIn; }
    m.paused = sum(s => s.paused || 0);
    m.end = Math.max(...g.map(s => s.end || s.start));
    m.startPage = starts.length ? Math.min(...starts) : null;
    m.endPage = ends.length ? Math.max(...ends) : null;
    const words = [];
    g.forEach(s => (s.words || []).forEach(x => { if(!words.some(y => y.w === x.w)) words.push(x); }));
    if(words.length) m.words = words; else delete m.words;
    if(m.elapsed) delete m.quick; else m.quick = true;
    if(g.every(s => s.aside)) m.aside = true; else delete m.aside;
    if(g.some(s => !s.manual)) delete m.manual;
    out.push(m);
  });
  plus.sessions = out.sort((a, c) => a.start - c.start);
}
const updateBookRaw = updateBook;
updateBook = function(id, fn){
  return updateBookRaw(id, (plus, book) => { fn(plus, book); compactDays(plus); });
};

/* ---------- ① 調べもの：同じ画面で見る ---------- */
const renderLookupRaw = renderLookup;
renderLookup = function(){
  renderLookupRaw();
  const go = document.querySelector('#lookForm .look-go');
  if(go) go.innerHTML = '<button type="submit" class="v2-btn fill" value="app">調べる</button>' +
    '<button type="submit" class="v2-btn" value="web">Googleで詳しく</button><button type="submit" class="v2-btn" value="img">Google画像</button>';
  const box = $('lookResult');
  if(box && !ui.lookShown) box.innerHTML = '<div class="v2-sub">「調べる」は、この画面の中で辞書とウィキペディアを見せます。Google は「Googleで詳しく」を押したときだけ開きます。出た文は、押して引用やメモに残せます。戻るのを忘れても、アプリを離れると調べものは自動で終わり、読書時間は全部残ります。</div>';
};
// 「調べる」はアプリの中だけで。Google のボタンは今までどおり
$('readingOverlay').addEventListener('submit', e => {
  if(e.target.id !== 'lookForm') return;
  if(e.submitter && e.submitter.value !== 'app') return;
  e.preventDefault(); e.stopPropagation();
  const input = $('lookWord');
  const w = input ? oneLine(input.value).trim().slice(0, 60) : '';
  if(!w) return;
  addWord(w);
  input.value = ''; input.blur();
  showMeaning(w);
}, true);

async function wikiSearchHits(word){
  const url = 'https://ja.wikipedia.org/w/api.php?action=query&list=search&format=json&origin=*&srlimit=4&srsearch=' + encodeURIComponent(word);
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 8000);
  try{
    const res = await fetch(url, { signal: ctl.signal });
    if(!res.ok) return [];
    return (((await res.json()).query || {}).search || []).map(x => ({ title: x.title, text: String(x.snippet || '').replace(/<[^>]+>/g, '').replace(/&quot;/g, '"').replace(/&amp;/g, '&') }));
  } catch(_) { return []; } finally { clearTimeout(timer); }
}
const saveRowHTML = '<div class="look-save"><button type="button" data-ls="quote">引用に残す</button><button type="button" data-ls="memo">メモに残す</button></div>';
const showMeaningRaw = showMeaning;
showMeaning = async function(word){
  await showMeaningRaw(word);
  const box = $('lookResult');
  if(!box || ui.lookShown !== word) return;
  if(!box.querySelector('.look-card')){
    const hits = await wikiSearchHits(word);
    if(ui.lookShown !== word) return;
    if(hits.length){
      const note = box.querySelector('.v2-sub');
      if(note) note.textContent = '一致する項目はありませんでした。近い項目です（押すとその言葉を調べます）。';
      const links = box.querySelectorAll('.look-links');
      const last = links[links.length - 1];
      const html = hits.map(h => '<div class="look-card" data-src="ウィキペディア"><small>近い項目</small><button type="button" class="look-hit" data-hit="' + esc(h.title) + '">' + esc(h.title) + '</button>' + esc(h.text) + '</div>').join('');
      if(last) last.insertAdjacentHTML('beforebegin', html); else box.insertAdjacentHTML('beforeend', html);
    }
  }
  box.querySelectorAll('.look-card').forEach(c => { if(!c.querySelector('.look-save')) c.insertAdjacentHTML('beforeend', saveRowHTML); });
};
// 文字をなぞって選んだときは、その部分だけを残す
document.addEventListener('selectionchange', () => {
  const sel = window.getSelection(), box = $('lookResult');
  const t = sel ? sel.toString().trim() : '';
  if(t && box && sel.anchorNode && box.contains(sel.anchorNode)) ui.lookSel = t;
});
$('readingOverlay').addEventListener('click', e => {
  const hit = e.target.closest('[data-hit]');
  if(hit){ addWord(hit.dataset.hit); showMeaning(hit.dataset.hit); return; }
  const t = e.target.closest('[data-ls]');
  if(!t || !activeSession) return;
  const card = t.closest('.look-card');
  const clone = card.cloneNode(true);
  clone.querySelectorAll('small, .look-save, .look-hit').forEach(x => x.remove());
  const word = ui.lookShown || '';
  const src = card.dataset.src || (card.querySelector('small') ? card.querySelector('small').textContent.replace(/（.*$/, '') : '調べもの');
  const text = (ui.lookSel || clone.textContent).trim();
  ui.lookSel = '';
  const bookId = activeSession.bookId;
  const old = readJSON(QUOTE_DRAFT_KEY, null);
  const d = old && old.bookId === bookId ? old : { bookId, section: '', page: '', quote: '', insight: '', emotions: [] };
  const add = (a, b) => [a, b].filter(Boolean).join('\n');
  if(t.dataset.ls === 'quote'){ d.quote = add(d.quote, text); d.insight = add(d.insight, '（調べた言葉：' + word + '／' + src + '）'); }
  else d.insight = add(d.insight, word + '：' + text + '（' + src + '）');
  writeJSON(QUOTE_DRAFT_KEY, d);
  openQuoteSheet(bookId);
});

/* ---------- ③ 開始前の画面：今日読んだ分数を直接書く ---------- */
const renderReadingRaw = renderReading;
renderReading = function(){
  renderReadingRaw();
  const s = activeSession;
  if(!s || s.start || s.lookingAt || !ui.readingOpen) return;
  const host = $('readingOverlay').querySelector('.reading-btns');
  if(!host) return;
  const day = ui.directDay || todayStr();
  host.insertAdjacentHTML('beforebegin', '<div class="direct-box"><div class="direct-title">タイマーを使わず、読んだ分数を直接書く</div>' + dayPickHTML(day) +
    '<div class="direct-row"><label><input class="v2-input" id="directMin" type="number" inputmode="numeric" min="1" placeholder="分" value="' + esc(ui.directMin || '') + '" aria-label="読んだ分数">分</label>' +
    '<label><input class="v2-input" id="directPages" type="number" inputmode="numeric" min="1" placeholder="ページ(任意)" value="' + esc(ui.directPages || '') + '" aria-label="読んだページ数">ページ</label></div>' +
    '<button type="button" class="v2-btn fill wide" id="directSave">この分数を記録する</button></div>');
};
$('readingOverlay').addEventListener('input', e => {
  if(e.target.id === 'directMin') ui.directMin = e.target.value;
  else if(e.target.id === 'directPages') ui.directPages = e.target.value;
  else if(e.target.matches && e.target.matches('[data-day-input]') && $('directSave')){ ui.directDay = e.target.value || ''; }
});
$('readingOverlay').addEventListener('change', e => {
  if(e.target.matches && e.target.matches('[data-day-input]') && $('directSave')){
    const d = e.target.value;
    if(d && d <= todayStr()){ ui.directDay = d; renderReading(); }
  }
});
$('readingOverlay').addEventListener('click', e => {
  const pick = e.target.closest('[data-day-pick]');
  if(pick && $('directSave')){ ui.directDay = pick.dataset.dayPick; renderReading(); return; }
  if(!e.target.closest('#directSave')) return;
  const s = activeSession, b = s && bookById(s.bookId);
  const min = parseInt(ui.directMin, 10);
  if(!b){ showToast('本が見つかりません'); return; }
  if(!(min > 0)){ showToast('分数を入れてください'); $('directMin').focus(); return; }
  const day = ui.directDay || todayStr(), ms = min * 60000;
  const start = day === todayStr() ? Math.max(new Date(day + 'T00:00:00').getTime(), Date.now() - ms) : new Date(day + 'T12:00:00').getTime();
  const n = parseInt(ui.directPages, 10) > 0 ? parseInt(ui.directPages, 10) : 0;
  const from = n ? (pageAt(b, start) || 0) : null;
  const rec = { id: newId('s'), start, end: start + ms, elapsed: ms, paused: 0, startPage: from, endPage: n ? from + n : null, manual: true };
  updateBook(b.id, (plus, book) => {
    if(n) followPage(plus, null, rec);
    plus.sessions = (plus.sessions || []).concat(rec).sort((a, c) => a.start - c.start);
    if(book.status === 'tsundoku' || book.status === 'stay'){ book.status = 'reading'; if(!book.startDate) book.startDate = day; }
  });
  ui.directMin = ui.directPages = ui.directDay = '';
  endSession(); refreshActive();
  showToast(mdText(day) + '　『' + oneLine(b.title) + '』' + min + '分を記録しました');
});
