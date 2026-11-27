// Muse用の中継。合言葉は x-kb-key ヘッダー(コネクタが差し込めるのはヘッダーだけなので)。
// 本体: {"fn":"kakeibo_api"|"shukatsu_api"|"jibun_api"|"reading_log", "action":"pull"…, "args":{…}}
// kakeibo/shukatsu/jibun は同じ名前の RPC(関数側でも合言葉を jibun_access と照合する)を呼ぶだけ。
// reading_log(2026-11-27 追加)は読書記録の表 reading_log_records(本1冊=1件)を
//   この関数の中で「本ごと・項目ごと」に読み書きする。書き込みはアプリと同じ
//   reading_log_apply を通り、直した項目だけが当たる。アプリは20秒以内に取り込む。
// shikou_memo / hikigatari / asayomi は 2026-11-27 追加。同日夜、書き込みも広げた。
// 許可する動作を絞ってある: 削除系は通さない。上書き前の中身はDBの履歴に残る。
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});
const ALLOW: Record<string, string[]> = {
  kakeibo_api: ['pull', 'push', 'prices'],
  shukatsu_api: ['load', 'save_es', 'add_log', 'update_log', 'request_es', 'save_note'],
  shukatsu_entry: ['upsert', 'mark', 'report'],
  jibun_api: ['load', 'add_question', 'update_question', 'import_talk'],
  reading_log: ['list', 'get', 'update', 'add', 'add_memo', 'add_impression'],
  shikou_memo: ['list', 'add', 'update'],
  hikigatari: ['list', 'get'],
  asayomi: ['day', 'state'],
  todo: ['add'],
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
  const { data: rows, error } = await db.from('reading_log_records').select('id,data').eq('deleted', false).neq('id', '__settings').limit(5000);
  if (error) throw new Error(error.message);
  if (!rows || !rows.length) throw new Error('読書記録が見つかりません');
  const books: Any[] = rows.map((r: Any) => ({ ...r.data, id: r.id }));

  if (action === 'list') {
    const q = fold(args.q);
    let list = books.filter((b) => b.title);
    if (q) list = list.filter((b) => fold(b.title).includes(q) || fold(b.author).includes(q) || fold(b.isbn).includes(q));
    if (args.status) list = list.filter((b) => readStatus(b) === args.status);
    return { count: list.length, books: list.map((b) => compact(b)) };
  }
  if (action === 'get') {
    const b = books.find((x) => x.id === args.id);
    if (!b) throw new Error('その id の本はありません: ' + args.id);
    return { book: compact(b, true) };
  }

  const results: Any[] = [];
  const changes: Any[] = [];
  if (action === 'update') {
    const items = Array.isArray(args.items) ? args.items : [];
    if (!items.length) throw new Error('items が空です。[{"id":"b12","set":{"cover":"https://…"}}] の形で');
    for (const it of items) {
      const b = books.find((x) => x.id === it.id);
      if (!b) { results.push({ id: it.id, ok: false, error: 'その id の本はありません' }); continue; }
      if (it.title && fold(it.title) !== fold(b.title)) { results.push({ id: it.id, ok: false, error: `題名が違います(記録では「${b.title}」)` }); continue; }
      const next = structuredClone(b);
      const errors: string[] = [];
      const done = applySet(next, it.set, errors);
      if (done.length) {
        const patch: Any = {}, plus: Any = {};
        for (const k of done) {
          if (k.startsWith('plus.')) {
            plus[k.slice(5)] = next.plus[k.slice(5)];
            if (k === 'plus.price') for (const x of ['priceChecked', 'priceVer', 'priceAt', 'priceSource']) plus[x] = next.plus[x];
          } else {
            patch[k] = next[k];
            if (k === 'status') { patch.tsundoku = next.tsundoku; patch.stay = next.stay; }
          }
        }
        changes.push({ id: b.id, patch, plus });
      }
      results.push({ id: b.id, title: b.title, ok: done.length > 0, updated: done, errors });
    }
  } else if (action === 'add') {
    const list = Array.isArray(args.books) ? args.books : [];
    if (!list.length) throw new Error('books が空です。[{"title":"…","author":"…"}] の形で');
    // 消した本の番号も使わない。端末でまだ送っていない新しい本とぶつからないよう、20 番あける
    const { data: ids, error: e1 } = await db.from('reading_log_records').select('id').limit(5000);
    if (e1) throw new Error(e1.message);
    let next = (ids || []).reduce((m: number, r: Any) => Math.max(m, parseInt(String(r.id).replace(/\D/g, ''), 10) || 0), 0) + 20;
    for (const nb of list) {
      if (!nb || typeof nb.title !== 'string' || !nb.title.trim()) { results.push({ ok: false, error: 'title が必要です' }); continue; }
      const dup = books.find((b) => fold(b.title) === fold(nb.title));
      if (dup && !args.force) { results.push({ ok: false, title: nb.title, error: `同じ題名の本があります(id ${dup.id})。足すなら force:true` }); continue; }
      const book: Any = { id: 'b' + next++, title: nb.title.trim(), status: 'reading', tsundoku: true, stay: false, memos: [], plus: {}, createdAt: Date.now() };
      const errors: string[] = [];
      const { title: _t, ...rest } = nb;
      const done = applySet(book, rest, errors);
      books.push(book);
      changes.push({ id: book.id, mode: 'new', full: book });
      results.push({ ok: true, id: book.id, title: book.title, updated: done, errors });
    }
  }
  if (!changes.length) return { results, note: '書き換えた本はありません' };
  const { error: e2 } = await db.rpc('reading_log_apply', { p_changes: changes, p_device: 'muse-bridge' });
  if (e2) throw new Error(e2.message);
  return { results, note: 'アプリを開いていれば20秒ほどで、閉じていれば次に開いたときに取り込まれます' };
}

/* ---------- 読むだけの3つ(思考メモ・ひきがたり・あさよみ) ---------- */
const lim = (v: unknown, d: number, max: number) => Math.min(max, Math.max(1, Number(v) || d));
async function pick(q: Any) { const { data, error } = await q; if (error) throw new Error(error.message); return data || []; }

async function shikouMemo(args: Any) {
  const tags = await pick(db.from('shikou_memo_records').select('id,data').eq('kind', 'tag').eq('deleted', false).limit(500));
  const name = new Map(tags.map((t: Any) => [t.id, t.data?.name || '']));
  const rows = await pick(db.from('shikou_memo_records').select('id,data').eq('kind', 'note').eq('deleted', false).limit(10000));
  const q = fold(args.q);
  const list = rows.map((r: Any) => ({ id: r.id, dateKey: r.data?.dateKey || '', createdAt: r.data?.createdAt || '', body: r.data?.body || '', tags: (r.data?.tagIds || []).map((i: string) => name.get(i) || i) }))
    .filter((n: Any) => (!q || fold(n.body).includes(q)) && (!args.from || n.dateKey >= args.from) && (!args.to || n.dateKey <= args.to) && (!args.tag || n.tags.includes(args.tag)))
    .sort((a: Any, b: Any) => String(b.createdAt).localeCompare(String(a.createdAt)));
  return { total: list.length, notes: list.slice(0, lim(args.limit, 50, 500)), tags: Array.from(name.values()) };
}

async function hikigatari(action: string, args: Any) {
  const head = (id: string, d: Any) => ({ id, title: d.title || '', artist: d.artist || '', key: d.sheet?.key ?? null, bpm: d.sheet?.bpm ?? d.tempo ?? null, fav: !!d.fav, openCount: d.openCount || 0, openedAt: d.openedAt || null, createdAt: d.createdAt || null, source: d.source || '', sourceUrl: d.sourceUrl || '' });
  if (action === 'get') {
    const rows = await pick(db.from('hikigatari_songs').select('id,data').eq('id', String(args.id || '')).eq('deleted', false).limit(1));
    if (!rows.length) throw new Error('その id の曲はありません');
    const d = rows[0].data || {};
    // 取り込んだ譜面の本文(歌詞)は返さない。自分で入力した譜面だけ本文つき
    return { song: { ...head(rows[0].id, d), ...(d.source === 'manual' ? { text: d.sheet?.text || '' } : {}) } };
  }
  const rows = await pick(db.from('hikigatari_songs').select('id,data').eq('deleted', false).limit(5000));
  const q = fold(args.q);
  const list = rows.map((r: Any) => head(r.id, r.data || {}))
    .filter((s: Any) => !q || fold(s.title).includes(q) || fold(s.artist).includes(q))
    .sort((a: Any, b: Any) => String(b.openedAt || b.createdAt || '').localeCompare(String(a.openedAt || a.createdAt || '')));
  return { total: list.length, songs: list.slice(0, lim(args.limit, 200, 1000)) };
}

async function asayomi(action: string, args: Any) {
  if (action === 'state') {
    let query = db.from('asayomi_state').select('id,data,updated_at').eq('deleted', false);
    const prefix = String(args.prefix || '').replace(/[^a-z]/gi, '');
    if (prefix) query = query.like('id', prefix + ':%');
    const rows = await pick(query.order('updated_at', { ascending: false }).limit(lim(args.limit, 100, 1000)));
    return { records: rows };
  }
  const kind = String(args.kind || 'news');
  if (!['news', 'trivia', 'manner', 'study'].includes(kind)) throw new Error('kind は news / trivia / manner / study');
  let date = String(args.date || '');
  if (!date) {
    const last = await pick(db.from('asayomi_items').select('date').eq('kind', kind).order('date', { ascending: false }).limit(1));
    date = last[0]?.date || '';
  }
  const items = await pick(db.from('asayomi_items').select('n,data').eq('kind', kind).eq('date', date).order('n'));
  return { kind, date, items };
}

/* ---------- 書き込み(2026-11-27 追加)。消す動作は通さない。上書き前の中身はクラウドの履歴に残る ---------- */
const todayJST = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const str = (v: unknown) => typeof v === 'string' ? v.trim() : '';
const isDate = (v: unknown) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));
const noEmpty = (o: Any) => Object.fromEntries(Object.entries(o || {}).filter(([, v]) => !isEmpty(v)));
async function call(fn: string, params: Any) { const { data, error } = await db.rpc(fn, params); if (error) throw new Error(error.message); return data; }

async function shikouWrite(action: string, args: Any) {
  const list = Array.isArray(args.notes) ? args.notes.slice(0, 100) : [];
  if (!list.length) throw new Error('notes が空です');
  const tags = await pick(db.from('shikou_memo_records').select('id,data').eq('kind', 'tag').eq('deleted', false).limit(500));
  const byName = new Map(tags.map((t: Any) => [fold(t.data?.name), t.id]));
  const tagIds = (names: unknown) => (Array.isArray(names) ? names : []).map((n) => {
    const id = byName.get(fold(n));
    if (!id) throw new Error(`タグ「${n}」はありません。使えるタグ: ${tags.map((t: Any) => t.data?.name).join('、')}`);
    return id;
  });
  const results: Any[] = [], changes: Any[] = [];
  for (const n of list) {
    const now = new Date().toISOString(), body = str(n?.body);
    if (action === 'add') {
      if (!body) { results.push({ ok: false, error: 'body が必要です' }); continue; }
      const dateKey = isDate(n.dateKey) ? n.dateKey : todayJST();
      const same = await pick(db.from('shikou_memo_records').select('id,data').eq('kind', 'note').eq('deleted', false).eq('data->>dateKey', dateKey).limit(1000));
      const dup = same.find((r: Any) => r.data?.body === body);
      if (dup) { results.push({ ok: false, id: dup.id, error: '同じ日に同じ本文のメモがあります' }); continue; }
      const id = crypto.randomUUID();
      changes.push({ id, kind: 'note', deleted: false, updatedAt: now, data: { id, body, tagIds: tagIds(n.tags), dateKey, createdAt: now, updatedAt: now } });
      results.push({ ok: true, id });
    } else {
      const rows = await pick(db.from('shikou_memo_records').select('data').eq('id', String(n?.id || '')).eq('kind', 'note').eq('deleted', false).limit(1));
      if (!rows.length) { results.push({ ok: false, id: n?.id, error: 'その id のメモはありません' }); continue; }
      if (!body && !(Array.isArray(n.tags) && n.tags.length)) { results.push({ ok: false, id: n.id, error: 'body か tags が必要です' }); continue; }
      const data = { ...rows[0].data, ...(body ? { body } : {}), ...(Array.isArray(n.tags) && n.tags.length ? { tagIds: tagIds(n.tags) } : {}), updatedAt: now };
      changes.push({ id: n.id, kind: 'note', deleted: false, updatedAt: now, data });
      results.push({ ok: true, id: n.id });
    }
  }
  if (changes.length) await call('shikou_memo_sync', { p_changes: changes, p_since: null, p_device: 'muse-bridge' });
  return { results };
}

// 引用・感想は「足すだけ」。書いてあるものは書き換えない
async function readingAppend(action: string, args: Any) {
  const rows = await pick(db.from('reading_log_records').select('data').eq('id', String(args.id || '')).eq('deleted', false).limit(1));
  if (!rows.length) throw new Error('その id の本はありません');
  const b = rows[0].data;
  if (args.title && fold(args.title) !== fold(b.title)) throw new Error(`題名が違います(記録では「${b.title}」)`);
  const date = isDate(args.date) ? args.date : todayJST();
  const field = action === 'add_memo' ? 'memos' : 'impressions';
  const old: Any[] = Array.isArray(b[field]) ? b[field] : [];
  let item: Any;
  if (action === 'add_memo') {
    if (!str(args.quote) && !str(args.insight)) throw new Error('quote(引用)か insight(気づき)が必要です');
    const emotions = (Array.isArray(args.emotions) ? args.emotions : []).filter((e: string) => ['共感', '気づき', '違和感', '感動', '疑問', '学び'].includes(e));
    item = { date, page: String(args.page ?? ''), quote: str(args.quote), insight: str(args.insight), section: '', storyId: '', emotions };
    if (old.some((m) => (m.quote || '') === item.quote && (m.insight || '') === item.insight)) throw new Error('同じ引用がもうあります');
  } else {
    if (!str(args.text)) throw new Error('text(感想)が必要です');
    item = { date, text: str(args.text) };
    if (old.some((m) => m.text === item.text)) throw new Error('同じ感想がもうあります');
  }
  await call('reading_log_apply', { p_changes: [{ id: args.id, patch: { [field]: [...old, item] } }], p_device: 'muse-bridge' });
  return { ok: true, id: args.id, title: b.title, added: item, total: old.length + 1 };
}

async function shukatsuEntry(action: string, args: Any) {
  if (action === 'upsert') {
    if (!str(args.company)) throw new Error('company が必要です');
    return await call('shukatsu_entry_upsert', { p: noEmpty(args) });
  }
  if (action === 'mark') {
    if (!['es', 'web', 'other', 'next_ok'].includes(args.what)) throw new Error('what は es / web / other / next_ok');
    return await call('shukatsu_entry_mark', { p_entry_id: String(args.entry_id || ''), p_what: args.what });
  }
  const events = ['es_done', 'web_done', 'other_done', 'step_done', 'pass', 'fail', 'decline', 'offer', 'phase'];
  if (!events.includes(args.event)) throw new Error('event は ' + events.join(' / '));
  return await call('shukatsu_report', { p: noEmpty(args) });
}

async function todoAdd(args: Any) {
  if (!str(args.title)) throw new Error('title が必要です');
  return await call('asayomi_todo_add', { p_title: str(args.title), p_notes: str(args.notes) || null });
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

  // この中継の中で処理するもの(RPC に合言葉を渡さないので、ここで確かめる)
  const local: Record<string, () => Promise<unknown>> = {
    reading_log: () => action === 'add_memo' || action === 'add_impression' ? readingAppend(action, args) : readingLog(action, args),
    shikou_memo: () => action === 'list' ? shikouMemo(args) : shikouWrite(action, args),
    hikigatari: () => hikigatari(action, args),
    asayomi: () => asayomi(action, args),
    shukatsu_entry: () => shukatsuEntry(action, args),
    todo: () => todoAdd(args),
  };
  if (local[fn]) {
    if (!(await keyOk(key))) return json({ error: 'bad key' }, 401);
    try { return json(await local[fn]()); }
    catch (e) { return json({ error: (e as Error).message }, 400); }
  }

  // 家計簿の「消す印」(deleted:true)は通さない
  if (fn === 'kakeibo_api' && action === 'push') {
    const items = Array.isArray(args.items) ? args.items : [];
    if (!items.length) return json({ error: 'items が空です' }, 400);
    if (items.some((e: { deleted?: unknown }) => e && e.deleted)) return json({ error: '削除は中継では通しません' }, 400);
  }
  // 空の値で中身を消さないようにする。問いを「しまう」(隠す)のも通さない
  if (action === 'update_question' && args.status === 'しまう') return json({ error: '問いを「しまう」のは中継では通しません' }, 400);
  const pArgs = ['update_log', 'save_note', 'update_question'].includes(action) ? noEmpty(args) : args;
  const { data, error } = await db.rpc(fn, { p_key: key, p_action: action, p_args: pArgs });
  if (error) {
    const bad = /bad key/.test(error.message);
    return json({ error: error.message }, bad ? 401 : 400);
  }
  return json(data);
});
