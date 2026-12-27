/* =========================================================
   v23（2026-12-28）：「調べる」の作り直し
   ① Google に渡す言葉に、本の分類（「仕事」など）や「という意味の言葉」を足さない
   index.html → v2.js 〜 v22.js の後に読み込む。
========================================================= */
(function(){

/* ---------- ① Google に渡す言葉（決まりはここ1か所） ----------
   足してよいのは「とは」だけ。漢字1字は「読み方 意味」。
   空白入り・文・質問・年入り・長い言葉は、打ったまま渡す */
const wkIsAsking = w => /[?？]|って(何|なに|どう.*)?$|とは|意味|読み方|画像|どういう|なんて|みたいな|のような|(何|なに|誰|だれ|どこ|いつ)$|なぜ|どうして/.test(w);
const wkIsSentence = w => (w.length >= 6 && /[はがを]/.test(w) && /(た|る|だ|い|う|く|す|つ|ぬ|む|ぶ|ない|です|ます|か)[。.!！]*$/.test(w)) || (w.length >= 9 && /.[をが]./.test(w));
const wkHasYear = w => /(^|\D)(1[0-9]|20)\d\d(\D|$)/.test(w.normalize('NFKC'));
shapeQuery = function(word){
  const w = String(word || '').trim();
  if(!w || wkIsAsking(w) || /[\s　]/.test(w) || w.length > 20 || wkHasYear(w) || wkIsSentence(w)) return w;
  if(/^[一-鿿㐀-䶿]$/.test(w)) return w + ' 読み方 意味';
  return w + ' とは';
};
// v13 の「〇〇 という意味の言葉」（8字を超えて見つからないとき）も、同じ決まりにそろえる
const drawLook2V22 = drawLook2;
drawLook2 = function(word, html){
  return drawLook2V22(word, String(html).split(encodeURIComponent(word + ' という意味の言葉')).join(encodeURIComponent(shapeQuery(word))));
};
// 検索したかどうかは答えの側に出るので、ボタンは「AIに聞く」だけに
const addAiBoxV22 = addAiBox;
addAiBox = function(){
  addAiBoxV22.apply(this, arguments);
  const btn = document.querySelector('#aiLook .lk-askai');
  if(btn) btn.textContent = 'AIに聞く';
};

})();
