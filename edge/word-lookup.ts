// 読書記録アプリ用：調べものの言葉を、辞書サイト(Weblio・コトバンク)とネット辞典(ニコニコ大百科・ピクシブ百科事典)から引いて、
// 辞書ごとの見出しと説明だけを返す。ブラウザからは直接読めない(CORS)ので中継する。
// 取りに行く先は固定。受け取るのは言葉だけ。本人が「調べる」を押したときに1回ずつ呼ばれる。
// 正本: reading-log-app/edge/word-lookup.ts
const APP_KEY = 'sb_publishable_-sNQxpwsU7JxhPF9S2vn5A_-CCTqQZL';
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'apikey, authorization, content-type',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=86400' } });

type Entry = { src: 'weblio' | 'kotobank' | 'nico' | 'pixiv'; dict: string; head: string; text: string; url: string; yomi?: string };

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', raquo: '»', laquo: '«', hellip: '…', mdash: '—', ndash: '–' };
function plain(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->/g, '')
    // ふりがな（<ruby>嘲弄<rt>ちょうろう</rt></ruby>）は「嘲弄《ちょうろう》」の形で残す。アプリ側でふりがなに戻す
    .replace(/<rp>[^<]*<\/rp>/gi, '')
    .replace(/<ruby>\s*(?:<rb>)?([\s\S]*?)(?:<\/rb>)?\s*<rt>([\s\S]*?)<\/rt>\s*<\/ruby>/gi, (_, b, r) => b.replace(/<[^>]+>/g, '') + '《' + r.replace(/<[^>]+>/g, '') + '》')
    .replace(/<br\s*\/?>|<\/p>|<\/li>|<\/div>|<\/dd>|<\/h\d>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => ENT[n.toLowerCase()] ?? m)
    .replace(/[ \t　]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim();
}
const cut = (s: string, n = 700) => (s.length > n ? s.slice(0, n) + '…' : s);

async function get(url: string): Promise<{ status: number; html: string; url: string }> {
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'reading-log-app (personal dictionary lookup)', 'Accept-Language': 'ja' },
      signal: AbortSignal.timeout(9000),
    });
    return { status: res.status, html: res.ok ? await res.text() : '', url: res.url || url };
  } catch (_e) {
    return { status: 0, html: '', url };
  }
}

// 辞書ではないもの(英和・翻訳・類語の一覧・例文)は外す
const SKIP_DICT = /英和|和英|英語|翻訳|中国語|韓国語|例文|類語|対訳|用例|Weblio英|日中|中日|日韓|韓日|手話|古語辞典の索引|活用形|人名読み方|読み方字典/;

// Weblio：<!--開始 辞書名 --> 〜 <!--終了 辞書名--> が辞書1つ分
async function weblio(word: string): Promise<{ entries: Entry[]; ok: boolean }> {
  const url = 'https://www.weblio.jp/content/' + encodeURIComponent(word);
  const r = await get(url);
  if (!r.html) return { entries: [], ok: r.status === 404 };
  const out: Entry[] = [];
  const re = /<!--開始\s*([^>]*?)\s*-->([\s\S]*?)<!--終了\s*\1\s*-->/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(r.html)) && out.length < 14) {
    const dict = plain(m[1]);
    if (!dict || SKIP_DICT.test(dict)) continue;
    const body = m[2];
    // 1つの辞書に見出しがいくつかあることがある
    const heads = [...body.matchAll(/<h2 class=["']?midashigo["']?[^>]*>([\s\S]*?)<\/h2>/g)];
    heads.forEach((h, i) => {
      const from = (h.index ?? 0) + h[0].length;
      const to = i + 1 < heads.length ? heads[i + 1].index ?? body.length : body.length;
      const raw = plain(body.slice(from, to));
      const yomi = (/^読み方：(\S+)/.exec(raw) || [])[1];
      const text = raw.replace(/^読み方：\S+\n?/, '');
      if (text.length >= 4) out.push({ src: 'weblio', dict, head: plain(h[1]), text: cut(text), url: r.url, ...(yomi ? { yomi } : {}) });
    });
  }
  return { entries: out, ok: true };
}

// コトバンク：<article class="dictype cf 辞書id"> が辞書1つ分。/word/ は言葉どおりの見出しがあるときだけ開ける
async function kotobankOnce(word: string): Promise<Entry[] | null> {
  const r = await get('https://kotobank.jp/word/' + encodeURIComponent(word));
  if (!r.html) return r.status === 404 ? [] : null;
  const out: Entry[] = [];
  // ページの題「揶揄(ヤユ)とは？」の読み
  const kana = (/<title>[^<(（]*[(（]([ァ-ヶー・]+)[)）]とは/.exec(r.html) || [])[1];
  const arts = r.html.split(/<article [^>]*class="dictype cf /).slice(1);
  for (const a of arts) {
    const art = a.split(/<\/article>/)[0];
    const dict = plain((/<h2>\s*<a[^>]*>([\s\S]*?)<\/a>/.exec(art) || [])[1] || '');
    if (!dict || SKIP_DICT.test(dict)) continue;
    const blocks = [...art.matchAll(/<h3>([\s\S]*?)<\/h3>[\s\S]*?<section class="description">([\s\S]*?)<\/section>/g)];
    for (const b of blocks) {
      const text = plain(b[2]).replace(/\n?更新日:.*$/s, '');
      if (text.length >= 4) out.push({ src: 'kotobank', dict, head: plain(b[1]), text: cut(text), url: r.url, ...(kana ? { yomi: kana } : {}) });
    }
    if (out.length >= 14) break;
  }
  return out;
}
// 「〜する」「〜な」などが付いたままだとコトバンクは見つからないので、外した形でも試す
function stems(word: string): string[] {
  const list = [word];
  const s = word.replace(/(する|した|して|される|された|させる|しない|しよう|な|に|だ|である|的な|的に)$/, m => (/^的/.test(m) ? '的' : ''));
  if (s && s !== word && s.length >= 2) list.push(s);
  return list;
}
async function kotobank(word: string): Promise<{ entries: Entry[]; ok: boolean }> {
  for (const w of stems(word)) {
    const got = await kotobankOnce(w);
    if (got === null) return { entries: [], ok: false };
    if (got.length) return { entries: got, ok: true };
  }
  return { entries: [], ok: true };
}

// ネットの言葉・新しい言葉：ニコニコ大百科・ピクシブ百科事典。見出しのページの紹介文(description)だけを使う
async function netDict(src: 'nico' | 'pixiv', word: string): Promise<Entry[]> {
  const base = src === 'nico' ? 'https://dic.nicovideo.jp/a/' : 'https://dic.pixiv.net/a/';
  const r = await get(base + encodeURIComponent(word));
  if (!r.html) return [];
  const meta = (k: string) => (new RegExp('<meta\\s+' + k + '\\s+content="([^"]*)"', 'i').exec(r.html) || [])[1] || '';
  const text = plain(meta('name="description"') || meta('property="og:description"')).replace(/(以下で[^。]*。|「[^」]*」の意味\.\.\.).*$/s, '').trim();
  if (text.length < 8) return [];
  return [{ src, dict: 'ネットの言葉', head: word, text: cut(text, 400), url: r.url }];
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.headers.get('apikey') !== APP_KEY) return json({ error: 'forbidden' }, 403);
  const word = (new URL(req.url).searchParams.get('w') || '').normalize('NFKC').replace(/[「」『』"“”]/g, '').trim();
  if (!word || word.length > 40) return json({ error: 'word' }, 400);
  const [w, k, n, p] = await Promise.all([weblio(word), kotobank(word), netDict('nico', word), netDict('pixiv', word)]);
  // 同じ辞書が両方にあるときはコトバンクの方を残す(見出しと説明の区切りがはっきりしている)
  const seen = new Set(k.entries.map(e => e.dict + '|' + e.text.slice(0, 20)));
  const kdicts = new Set(k.entries.map(e => e.dict));
  const entries = k.entries.concat(w.entries.filter(e => !kdicts.has(e.dict) && !seen.has(e.dict + '|' + e.text.slice(0, 20))), n, p);
  return json({ word, entries, fmt: 2, reached: { weblio: w.ok, kotobank: k.ok } });
});
