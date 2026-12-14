/* =========================================================
   v18（2026-12-14）：2周目以降の引用は「付箋を貼るだけ」・読書ノートを終える流れ
   ① 引用：ページは空欄から自分で打つ。行目・＋−ボタン・本の選択・進み具合だけ記録は出さない
   ② 記録の時間は、読書と割り振らず全部「記録」へ
   ③ 「メモを終える」→ 1回目の感想を見て直す → 次にやりたいこと → 読了
   index.html → v2.js 〜 v17.js の後に読み込む。
========================================================= */

/* ---------- ① 2周目以降の引用 ---------- */
// 2周目以降は、ページを先に入れておかない
const pageForSectionV17 = pageForSection;
pageForSection = function(b, section){
  return b && laterReadingQuote(b.id) ? '' : pageForSectionV17(b, section);
};
const openQuoteSheetV17 = openQuoteSheet;
openQuoteSheet = function(bookId){
  openQuoteSheetV17(bookId);
  const el = $('v2SheetBody');
  const sel = el && el.querySelector('#quoteBook');
  const page = el && el.querySelector('#quotePage');
  if(!sel || !page) return;
  const known = !!bookById(bookId);   // 本を決めて開いた（いまその本を読み直している）
  const apply = () => {
    const later = laterReadingQuote(sel.value);
    el.classList.toggle('v18-later', later);
    el.classList.toggle('v18-fixed', later && known && sel.value === bookId);
    page.placeholder = later ? '' : 'p.';
  };
  sel.addEventListener('change', apply);
  apply();
  // 区分（本編・あとがき…）を押しても、打ったページは消さない
  const secs = el.querySelector('#quoteSecs');
  let typed = '';
  secs.addEventListener('click', () => { typed = page.value; }, true);
  secs.addEventListener('click', () => { if(laterReadingQuote(sel.value)) page.value = typed; });
};
// シートを開き直すときは、前の見た目の指定を外す
const openSheetV17 = openSheet;
openSheet = function(title, html){
  $('v2SheetBody').classList.remove('v18-later', 'v18-fixed');
  return openSheetV17(title, html);
};

/* ---------- ② 読了した本の記録時間は、全部「記録」へ ---------- */
const askMemoTimeV17 = askMemoTime;
askMemoTime = function(x){
  askMemoTimeV17(x);
  const b = bookById(x.bookId);
  if(!b || b.status !== 'done') return;
  const box = $('v2SheetBody').querySelector('.v14-share');
  if(box) box.remove();
  v14Share = null;
};

/* ---------- ③ 読書ノートを終える ---------- */
const openEndSheetV17 = openEndSheet;
openEndSheet = function(){
  const s = activeSession;
  if(!s || kindOf(s) !== 'memo' || !bookById(s.bookId)) return openEndSheetV17();
  if(s.lookingAt) stopLookup();
  openWrapImpression(s.bookId);
};
const wrapHead = b => '<div style="font-weight:700;line-height:1.5">' + esc(oneLine(b.title)) + '</div>';

// 1回目の感想を見て、直す（時計は動いたまま＝この時間も「記録」に入る）
function openWrapImpression(bookId){
  const b = bookById(bookId);
  if(!b) return;
  const imps = (b.impressions || []).map((x, i) => ({ i, date: x.date, text: x.text || '' }));
  const stories = (b.stories || []).filter(s => s.impression);
  const area = (attr, label, text, hint) => '<label class="v2-label">' + esc(label) + '</label><textarea class="v2-input v18-text" ' + attr + ' placeholder="' + esc(hint || '') + '">' + esc(text) + '</textarea>';
  const el = openSheet('1回目の感想',
    wrapHead(b) +
    (imps.length ? imps.map(x => area('data-imp="' + x.i + '"', x.date ? mdText(x.date) + ' の感想' : '感想', x.text)).join('')
      : area('data-imp="new"', '感想', '', '感想はまだ残っていません。あれば、ここに書けます')) +
    stories.map(s => area('data-story="' + esc(s.id) + '"', '「' + (s.title || '無題の話') + '」の感想', s.impression)).join('') +
    '<button type="button" class="v2-btn fill" id="wrapNext" style="width:100%;margin-top:16px;padding:14px">次へ</button>');
  el.querySelectorAll('.v18-text').forEach(t => { t.style.height = Math.min(Math.max(t.scrollHeight + 4, 110), 320) + 'px'; });
  el.querySelector('#wrapNext').addEventListener('click', () => {
    const now = bookById(bookId);
    if(!now) return;
    let changed = false;
    el.querySelectorAll('.v18-text').forEach(t => {
      const text = t.value.trim();
      if(!text) return;   // 全部消したときは、前の文を残す（削除は編集画面で）
      if(t.dataset.imp === 'new'){
        now.impressions = (now.impressions || []).concat({ date: todayStr(), text });
        changed = true;
      } else if(t.dataset.imp != null){
        const x = (now.impressions || [])[Number(t.dataset.imp)];
        if(x && (x.text || '').trim() !== text){ x.text = text; changed = true; }
      } else {
        const st = (now.stories || []).find(s => s.id === t.dataset.story);
        if(st && st.impression.trim() !== text){ st.impression = text; changed = true; }
      }
    });
    if(changed){ saveBooks(); cloudSetBook(now); }
    openWrapNext(bookId);
  });
}

// 次にやりたいこと → 読了
function openWrapNext(bookId){
  const b = bookById(bookId);
  const s = activeSession;
  if(!b || !s) return;
  const ms = elapsedOf(s);
  const el = openSheet('次にやりたいこと',
    wrapHead(b) +
    '<textarea class="v2-input v18-text" id="wrapText" rows="5" placeholder="読んで得た気づきを、どう行動に移すか（なければ空のままで）">' + esc(b.nextAction || '') + '</textarea>' +
    '<button type="button" class="v2-btn fill" id="wrapDone" style="width:100%;margin-top:16px;padding:14px">読了</button>' +
    '<button type="button" class="v2-btn" id="wrapLater" style="width:100%;margin-top:10px">今日はここまで（あとで続きを書く）</button>' +
    '<button type="button" class="v2-link" id="wrapBack" style="margin-top:12px">← 感想に戻る</button>' +
    '<details class="v18-time"><summary>メモの時間を直す・残さない</summary>' + timeFieldsHTML('end', 'メモの時間', ms) +
    '<button type="button" class="v2-btn quiet" id="wrapDiscard" style="width:100%;margin-top:10px">時間を記録せずに終える</button></details>');
  const q = sel => el.querySelector(sel);
  const saveNext = () => {
    const now = bookById(bookId);
    const text = q('#wrapText').value.trim();
    if(now && (now.nextAction || '') !== text){ now.nextAction = text; saveBooks(); cloudSetBook(now); }
  };
  const finish = (done, keepTime) => {
    saveNext();
    const live = activeSession;
    let spent = 0;
    if(keepTime && live){
      spent = Math.max(1000, timeValue(el, 'end', ms) || ms);
      recordWork(bookId, workRecord(live, spent));
    }
    endSession();
    if(done){
      const now = bookById(bookId);
      if(now && now.status !== 'done'){
        now.status = 'done';
        if(!now.endDate) now.endDate = todayStr();
        saveBooks(); cloudSetBook(now);
        autoFillBookInfo();
      }
      setPhase(bookId, 'complete');
    }
    refreshActive();
    showToast((done ? '読了にしました' : '保存しました') + (spent ? '（メモの時間 ' + durationText(spent) + '）' : ''));
  };
  q('#wrapDone').addEventListener('click', () => finish(true, true));
  q('#wrapLater').addEventListener('click', () => finish(false, true));
  q('#wrapDiscard').addEventListener('click', () => { if(confirm('今回の時間は残りません。よいですか？')) finish(false, false); });
  q('#wrapBack').addEventListener('click', () => { saveNext(); openWrapImpression(bookId); });
}
