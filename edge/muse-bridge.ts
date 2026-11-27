// Muse用の中継。合言葉は x-kb-key ヘッダー(コネクタが差し込めるのはヘッダーだけなので)。
// 本体: {"fn":"kakeibo_api"|"shukatsu_api"|"jibun_api"|"reading_log", "action":"pull"…, "args":{…}}
// kakeibo/shukatsu/jibun は同じ名前の RPC(関数側でも合言葉を jibun_access と照合する)を呼ぶだけ。
// reading_log(2026-11-27 追加)は読書記録の控え app_backups(app='reading-log')を
//   この関数の中で「本ごと・項目ごと」に読み書きする。控えは表紙画像込みで約3MBあり、
//   Muse が丸ごと読んで書き戻すのは無理だったため。アプリは20秒以内に取り込む。
// 許可する動作を絞ってある: じぶんタブは読むだけ、削除系は通さない。
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});
const ALLOW: Record<string, string[]> = {
  kakeibo_api: ['pull', 'push', 'prices'],
  shukatsu_api: ['load', 'save_es', 'add_log', 'update_log', 'request_es'],
  jibun_api: ['load'],
  reading_log: ['list', 'get', 'update', 'add'],
};
const H = { 'Content-Type': 'application/json; charset=utf-8' };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: H });

// deno-lint-ignore no-explicit-any
type Any = any;

async function sha256hex(s: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}
async function keyOk(key: string) {
  const { data, error } = await db.from('jibun_access').select('token_hash').eq('token_hash', await sha256hex(key)).limit(1);
  return !error && Array.isArray(data) && data.length > 0;
}

/* ---------- 読書記録 ---------- */
const STATUS = ['done', 'reading', 'tsundoku', 'stay'];
const readStatus = (b: Any) =>
  b.status === 'done' ? 'done'
  : (b.status === 'tsundoku' || (b.status === 'reading' && b.tsundoku === true)) ? 'tsundoku'
  : (b.status === 'stay' || (b.status === 'reading' && b.stay === true)) ? 'stay' : 'reading';
const coverOut = (c: unknown) => typeof c !== 'string' || !c ? null : c.startsWith('data:') ? '(画像あり)' : c;
const fold = (s: unknown) => String(s ?? '').normalize('NFKC').replace(/\s+/g, '').toLowerCase();

function compact(b: Any, full = false) {
  const p = b.plus || {};
  const o: Any = {
    id: b.id, title: b.title, author: b.author || '', publisher: b.publisher || '', isbn: b.isbn || '',
    status: readStatus(b), startDate: b.startDate || '', endDate: b.endDate || '', rating: b.rating || 0,
    format: b.format || '', style: b.style || '', majorCategory: b.majorCategory || '', minorCategories: b.minorCategories || [],
    cover: coverOut(b.cover),
    plus: { price: p.price, priceBase: p.priceBase, paid: p.paid, sold: p.sold, totalPages: p.totalPages, currentPage: p.currentPage, series: p.series },
  };
  if (full) Object.assign(o, { synopsis: b.synopsis || '', kikkake: b.kikkake || '', nextAction: b.nextAction || '', recommend: b.recommend || '' });
  return o;
}

const TOP_FIELDS = ['title', 'author', 'publisher', 'isbn', 'startDate', 'endDate', 'rating', 'synopsis', 'format', 'style',
  'majorCategory', 'minorCategories', 'kikkake', 'nextAction', 'recommend', 'cover', 'status'];
const PLUS_FIELDS = ['totalPages', 'currentPage', 'series', 'paid', 'sold', 'price', 'priceBase', 'priceSource'];
const isEmpty = (v: unknown) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length);

// 1冊に set を当てる。当てた項目名を返す。使えない値は errors へ
function applySet(book: Any, set: Any, errors: string[]) {
  const done: string[] = [];
  if (!set || typeof set !== 'object') { errors.push('set がありません'); return done; }
  for (const [k0, v] of Object.entries(set)) {
    const k = k0.startsWith('plus.') ? k0.slice(5) : k0;
    const inPlus = k0.startsWith('plus.') || (PLUS_FIELDS.includes(k) && !TOP_FIELDS.includes(k));
    if (k0 === 'plus' && v && typeof v === 'object') { done.push(...applySet(book, Object.fromEntries(Object.entries(v as Any).map(([a, b]) => ['plus.' + a, b])), errors)); continue; }
    if (isEmpty(v)) { errors.push(`${k0}: 空にする書き換えはできません`); continue; }
    if (inPlus) {
      if (!PLUS_FIELDS.includes(k)) { errors.push(`${k0}: この項目は書き換えられません`); continue; }
      if (['totalPages', 'currentPage', 'paid', 'price', 'priceBase'].includes(k) && !(Number.isInteger(v) && (v as number) >= 0)) { errors.push(`${k0}: 0以上の整数で`); continue; }
      if (k === 'sold') {
        const s = v as Any;
        if (typeof s !== 'object' || !Number.isInteger(s.price)) { errors.push('plus.sold: {"price":販売価格,"fee":手数料,"ship":送料} の整数で'); continue; }
      }
      book.plus = book.plus || {};
      book.plus[k] = v;
      if (k === 'price') Object.assign(book.plus, { priceChecked: true, priceVer: 2, priceAt: Date.now(), priceSource: book.plus.priceSource || 'muse' });
      done.push('plus.' + k);
      continue;
    }
    if (!TOP_FIELDS.includes(k)) { errors.push(`${k0}: この項目は書き換えられません(引用・感想・メモは不可)`); continue; }
    if (k === 'cover') {
      if (typeof v !== 'string' || !/^https:\/\/\S+$/.test(v)) { errors.push('cover: https:// で始まる画像のURLで'); continue; }
      book.cover = v; done.push('cover'); continue;
    }
    if (k === 'status') {
      if (!STATUS.includes(String(v))) { errors.push('status: done / reading / tsundoku / stay のどれか'); continue; }
      book.status = v === 'done' ? 'done' : 'reading';
      book.tsundoku = v === 'tsundoku'; book.stay = v === 'stay';
      done.push('status'); continue;
    }
    if ((k === 'startDate' || k === 'endDate') && !/^\d{4}-\d{2}-\d{2}$/.test(String(v))) { errors.push(`${k}: YYYY-MM-DD で`); continue; }
    if (k === 'rating' && !(typeof v === 'number' && v > 0 && v <= 5 && (v * 2) % 1 === 0)) { errors.push('rating: 0.5〜5 の0.5刻み'); continue; }
    if (k === 'minorCategories' && !Array.isArray(v)) { errors.push('minorCategories: 配列で'); continue; }
    book[k] = v; done.push(k);
  }
  return done;
}

async function readingLog(action: string, args: Any) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const { data: row, error } = await db.from('app_backups').select('data,updated_at').eq('app', 'reading-log').maybeSingle();
    if (error) throw new Error(error.message);
    if (!row || !row.data || !Array.isArray(row.data.books)) throw new Error('読書記録の控えが見つかりません');
    const books: Any[] = row.data.books;

    if (action === 'list') {
      const q = fold(args.q);
      let list = books.filter((b) => b && b.id && b.title);
      if (q) list = list.filter((b) => fold(b.title).includes(q) || fold(b.author).includes(q) || fold(b.isbn).includes(q));
      if (args.status) list = list.filter((b) => readStatus(b) === args.status);
      return { updated_at: row.updated_at, count: list.length, books: list.map((b) => compact(b)) };
    }
    if (action === 'get') {
      const b = books.find((x) => x && x.id === args.id);
      if (!b) throw new Error('その id の本はありません: ' + args.id);
      return { updated_at: row.updated_at, book: compact(b, true) };
    }

    const results: Any[] = [];
    let changed = 0;
    if (action === 'update') {
      const items = Array.isArray(args.items) ? args.items : [];
      if (!items.length) throw new Error('items が空です。[{"id":"b12","set":{"cover":"https://…"}}] の形で');
      for (const it of items) {
        const b = books.find((x) => x && x.id === it.id);
        if (!b) { results.push({ id: it.id, ok: false, error: 'その id の本はありません' }); continue; }
        if (it.title && fold(it.title) !== fold(b.title)) { results.push({ id: it.id, ok: false, error: `題名が違います(控えでは「${b.title}」)` }); continue; }
        const errors: string[] = [];
        const done = applySet(b, it.set, errors);
        if (done.length) changed++;
        results.push({ id: b.id, title: b.title, ok: done.length > 0, updated: done, errors });
      }
    } else if (action === 'add') {
      const list = Array.isArray(args.books) ? args.books : [];
      if (!list.length) throw new Error('books が空です。[{"title":"…","author":"…"}] の形で');
      // 端末でまだ送っていない新しい本と番号がぶつからないよう、20 番あけて振る
      let next = books.reduce((m, b) => Math.max(m, parseInt(String(b?.id || '').replace(/\D/g, ''), 10) || 0), 0) + 20;
      for (const nb of list) {
        if (!nb || typeof nb.title !== 'string' || !nb.title.trim()) { results.push({ ok: false, error: 'title が必要です' }); continue; }
        const dup = books.find((b) => b && fold(b.title) === fold(nb.title));
        if (dup && !args.force) { results.push({ ok: false, title: nb.title, error: `同じ題名の本があります(id ${dup.id})。足すなら force:true` }); continue; }
        const book: Any = { id: 'b' + next++, title: nb.title.trim(), status: 'reading', tsundoku: true, stay: false, memos: [], plus: {} };
        const errors: string[] = [];
        const { title: _t, ...rest } = nb;
        const done = applySet(book, rest, errors);
        books.push(book); changed++;
        results.push({ ok: true, id: book.id, title: book.title, updated: done, errors });
      }
    }
    if (!changed) return { updated_at: row.updated_at, results, note: '書き換えた本はありません' };

    // 読んだ後で誰か(アプリ)が書いていたら 0 件になるので、読み直してやり直す
    const now = new Date().toISOString();
    const { data: upd, error: e2 } = await db.from('app_backups')
      .update({ data: row.data, item_count: books.length, device: 'muse-bridge', updated_at: now })
      .eq('app', 'reading-log').eq('updated_at', row.updated_at).select('updated_at');
    if (e2) throw new Error(e2.message);
    if (upd && upd.length) return { updated_at: upd[0].updated_at, results, note: 'アプリを開いていれば20秒ほどで、閉じていれば次に開いたときに取り込まれます' };
  }
  throw new Error('控えが続けて書き換わっています。少し待ってもう一度');
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  const key = (req.headers.get('x-kb-key') || '').trim();
  if (key.length < 6) return json({ error: 'bad key' }, 401);
  let b: Any = {};
  try { b = await req.json(); } catch { return json({ error: 'JSONが読めません' }, 400); }
  const fn = String(b.fn || '');
  const action = String(b.action || '');
  if (!ALLOW[fn]) return json({ error: 'fn は ' + Object.keys(ALLOW).join(' / ') + ' のどれか' }, 400);
  if (!ALLOW[fn].includes(action)) return json({ error: `${fn} で使える action: ${ALLOW[fn].join(' / ')}` }, 400);
  const args = b.args ?? {};

  if (fn === 'reading_log') {
    if (!(await keyOk(key))) return json({ error: 'bad key' }, 401);
    try { return json(await readingLog(action, args)); }
    catch (e) { return json({ error: (e as Error).message }, 400); }
  }

  // 家計簿の「消す印」(deleted:true)は通さない
  if (fn === 'kakeibo_api' && action === 'push') {
    const items = Array.isArray(args.items) ? args.items : [];
    if (!items.length) return json({ error: 'items が空です' }, 400);
    if (items.some((e: { deleted?: unknown }) => e && e.deleted)) return json({ error: '削除は中継では通しません' }, 400);
  }
  const { data, error } = await db.rpc(fn, { p_key: key, p_action: action, p_args: args });
  if (error) {
    const bad = /bad key/.test(error.message);
    return json({ error: error.message }, bad ? 401 : 400);
  }
  return json(data);
});
