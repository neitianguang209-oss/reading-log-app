// 読書記録アプリ用：ISBN から出版社側の今の定価(本体価格)とページ数を返す。
// 出どころは版元ドットコム(出版社が自分で登録している書誌)。ブラウザからは直接読めないので中継する。
// 取りに行く先は固定で、受け取るのは13桁の ISBN だけ。
const APP_KEY = 'sb_publishable_-sNQxpwsU7JxhPF9S2vn5A_-CCTqQZL';
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'apikey, authorization, content-type',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.headers.get('apikey') !== APP_KEY) return json({ error: 'forbidden' }, 403);
  const isbn = new URL(req.url).searchParams.get('isbn') || '';
  if (!/^97[89]\d{10}$/.test(isbn)) return json({ error: 'isbn' }, 400);
  try {
    const res = await fetch('https://www.hanmoto.com/bd/isbn/' + isbn, {
      headers: { 'User-Agent': 'reading-log-app (personal)' },
      signal: AbortSignal.timeout(10000),
    });
    if (res.status === 404) return json({ isbn, price: 0, pages: 0, found: false });
    if (!res.ok) return json({ error: 'upstream ' + res.status }, 502);
    const html = await res.text();
    // price-type 01/03 は税抜きの本体価格
    const price = /class="book-price"\s+data-price-type="0[13]"\s+data-price-amount="(\d+)"\s+data-price-currency="JPY"/.exec(html);
    const pages = /data-book-pages="(\d+)"/.exec(html);
    // 紹介文(出版社が登録した内容紹介)
    const desc = /<p class="book-info-more" itemprop="description"[^>]*>([\s\S]*?)<\/p>/.exec(html);
    const description = (desc ? desc[1] : '')
      .replace(/<br\s*\/?>/g, '\n').replace(/<[^>]+>/g, '')
      .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&nbsp;/g, ' ')
      .replace(/\n{3,}/g, '\n\n').trim().slice(0, 1200);
    return json({
      description,
      isbn,
      found: true,
      price: price ? Number(price[1]) : 0,
      pages: pages ? Number(pages[1]) : 0,
      source: 'hanmoto',
    });
  } catch (_e) {
    return json({ error: 'fetch' }, 502);
  }
});
