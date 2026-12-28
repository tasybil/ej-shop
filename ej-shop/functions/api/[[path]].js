// API awam EJ Shop. Satu-satunya yang menulis ialah POST /api/order, dan ia hanya menulis ke jadual pesanan.
// Stok tidak pernah diubah di sini: admin menyahkan pesanan dalam EJ Scanner.
// Hanya produk yang admin tandakan "Papar di kedai online" dan ada harga jual akan keluar.
// JANGAN tambah cost_price, created_by, nama staff, stock_log, users atau settings lain di sini.

const COLS = `p.id, p.name, p.description, p.quantity, p.size, p.unit, p.sell_price, p.original_price,
  p.category_id, c.name AS category, p.created_at, p.updated_at`;
const VISIBLE = 'p.show_in_shop = 1 AND p.sell_price IS NOT NULL';
const FROM = `FROM products p JOIN categories c ON c.id = p.category_id WHERE ${VISIBLE}`;

const SORTS = {
  new: 'p.created_at DESC, p.id DESC',
  cheap: 'p.sell_price ASC, p.id DESC',
  dear: 'p.sell_price DESC, p.id DESC',
  // Barang yang masih ada stok dahulu, kemudian terkini dikemas kini.
  default: 'p.quantity = 0, p.updated_at DESC, p.id DESC',
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      // Sekejap sahaja supaya stok di kedai sentiasa hampir masa nyata.
      'Cache-Control': status === 200 ? 'public, max-age=15' : 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

const all = async (db, sql, ...args) => (await db.prepare(sql).bind(...args).all()).results;

async function products(db, q) {
  const ids = (q.get('ids') ?? '').split(',').map(Number).filter(n => Number.isInteger(n) && n > 0).slice(0, 100);
  if (q.has('ids')) {
    if (!ids.length) return { products: [] };
    return { products: await all(db, `SELECT ${COLS} ${FROM} AND p.id IN (${ids.map(() => '?').join(',')})`, ...ids) };
  }
  const search = `%${(q.get('q') ?? '').trim().slice(0, 100).replace(/[\\%_]/g, c => `\\${c}`)}%`;
  const category = Number(q.get('category')) || 0;
  const deal = q.get('deal') === '1' ? 1 : 0;
  const order = SORTS[q.get('sort')] ?? SORTS.default;
  const limit = Math.min(Math.max(Number(q.get('limit')) || 60, 1), 200);
  return {
    products: await all(db, `SELECT ${COLS} ${FROM}
      AND (p.name LIKE ?1 ESCAPE '\\' OR c.name LIKE ?1 ESCAPE '\\' OR p.description LIKE ?1 ESCAPE '\\') AND (?2 = 0 OR p.category_id = ?2)
      AND (?4 = 0 OR p.original_price > p.sell_price)
      ORDER BY ${order} LIMIT ?3`, search, category, limit, deal),
  };
}

async function product(db, q) {
  const id = Number(q.get('id')) || 0;
  const [p] = await all(db, `SELECT ${COLS} ${FROM} AND p.id = ?`, id);
  if (!p) return json({ error: 'Produk ini tiada di kedai.' }, 404);
  // Kategori yang sama dahulu, kemudian produk lain supaya bahagian ini tidak kosong.
  const related = await all(db, `SELECT ${COLS} ${FROM} AND p.id <> ? AND NOT (LOWER(TRIM(p.name)) = LOWER(TRIM(?)) AND p.category_id = ?) ORDER BY p.quantity = 0, p.category_id <> ?, RANDOM() LIMIT 4`, p.id, p.name, p.category_id, p.category_id);
  // Saiz lain: produk dengan nama dan kategori yang sama tetapi saiz berbeza.
  const sizes = p.size ? await all(db, `SELECT ${COLS} ${FROM} AND p.size <> '' AND LOWER(TRIM(p.name)) = LOWER(TRIM(?)) AND p.category_id = ? ORDER BY p.id`, p.name, p.category_id) : [];
  return { product: p, related, sizes: sizes.length > 1 ? sizes : [] };
}

async function categories(db) {
  return {
    // Dengan MAX(), SQLite mengambil p.id daripada baris yang sama: produk terkini jadi gambar kategori.
    categories: await all(db, `SELECT c.id, c.name, COUNT(DISTINCT CASE WHEN p.size = '' THEN p.id ELSE LOWER(TRIM(p.name)) END) AS products, p.id AS cover, MAX(p.updated_at) AS cover_at ${FROM} GROUP BY c.id ORDER BY c.name`),
  };
}

async function config(db) {
  // Senarai tetap: tetapan lain tidak boleh keluar.
  const rows = await all(db, `SELECT key, value FROM settings WHERE key IN ('shop_whatsapp', 'shop_address', 'shop_hours', 'shop_payment', 'post_west', 'post_east')`);
  const s = Object.fromEntries(rows.map(r => [r.key, r.value]));
  const sen = v => v ? Number(v) : null;
  return {
    whatsapp: s.shop_whatsapp ?? '', address: s.shop_address ?? '', hours: s.shop_hours ?? '', payment: s.shop_payment ?? '',
    postWest: sen(s.post_west), postEast: sen(s.post_east),
  };
}

class Bad extends Error { constructor(status, message, kind = '') { super(message); Object.assign(this, { status, kind }); } }

function field(input, key, label, max, min = 0) {
  const v = typeof input[key] === 'string' ? input[key].trim() : '';
  if (v.length < min) throw new Bad(422, `Sila isi ${label}.`);
  if (v.length > max) throw new Bad(422, `${label} terlalu panjang.`);
  return v;
}

async function order(request, env) {
  const db = env.DB;
  const url = new URL(request.url);
  const origin = request.headers.get('Origin');
  if (request.headers.get('X-EJ') !== '1' || (origin && origin !== url.origin)) throw new Bad(403, 'Permintaan ditolak.');
  const body = await request.text();
  if (body.length > 20_000) throw new Bad(413, 'Pesanan terlalu besar.');
  let i;
  try { i = JSON.parse(body); } catch { /* bukan JSON */ }
  if (!i || typeof i !== 'object') throw new Bad(422, 'Pesanan tidak sah.');

  const key = String(i.key ?? '');
  if (!/^[0-9a-f-]{36}$/.test(key)) throw new Bad(422, 'Pesanan tidak sah.');
  const name = field(i, 'name', 'nama', 80, 1);
  const phone = field(i, 'phone', 'nombor telefon', 20, 8);
  if (!/^[+\d][\d\s-]{7,18}$/.test(phone)) throw new Bad(422, 'Sila isi nombor telefon yang sah.');
  const ship = i.ship === 'pos' ? 'pos' : 'ambil';
  const address = ship === 'pos' ? field(i, 'address', 'alamat penghantaran penuh', 400, 10) : '';
  const note = field(i, 'note', 'catatan', 300);
  const want = new Map();
  for (const l of Array.isArray(i.items) ? i.items.slice(0, 100) : []) {
    if (!Number.isInteger(l?.id) || !Number.isInteger(l?.qty) || l.qty < 1 || l.qty > 100_000) throw new Bad(422, 'Pesanan tidak sah.');
    want.set(l.id, (want.get(l.id) ?? 0) + l.qty);
  }
  if (!want.size) throw new Bad(422, 'Troli kosong.');

  // Had: 10 cubaan setiap 10 minit bagi satu sambungan, 300 pesanan belum diurus bagi kedai.
  const t = Math.floor(Date.now() / 1000);
  const who = request.headers.get('CF-Connecting-IP') ?? 'tempatan';
  await db.batch([
    db.prepare('DELETE FROM order_tries WHERE at < ?').bind(t - 3600),
    db.prepare('INSERT INTO order_tries (who, at) VALUES (?, ?)').bind(who, t),
  ]);
  const [busy] = await all(db, `SELECT (SELECT COUNT(*) FROM order_tries WHERE who = ? AND at > ?) AS mine, (SELECT COUNT(*) FROM orders WHERE status = 'baru') AS waiting`, who, t - 600);
  if (busy.mine > 10 || busy.waiting >= 300) throw new Bad(429, 'Terlalu banyak pesanan. Cuba sebentar lagi.');

  // Harga, stok dan kos pos sentiasa daripada pangkalan data, bukan daripada pelayar.
  const ids = [...want.keys()];
  const list = await all(db, `SELECT ${COLS} ${FROM} AND p.id IN (${ids.map(() => '?').join(',')})`, ...ids);
  const c = await config(db);
  const area = ship === 'pos' && (c.postWest != null || c.postEast != null) ? (i.area === 'timur' ? 'timur' : 'barat') : '';
  const post = ship === 'ambil' ? 0 : area === 'timur' ? c.postEast : c.postWest;
  const goods = list.reduce((s, p) => s + p.sell_price * want.get(p.id), 0);
  if (list.length !== want.size || list.some(p => p.quantity < want.get(p.id)) || goods !== i.goods || post !== (i.post ?? null)) {
    throw new Bad(409, 'Stok atau harga baru berubah. Sila semak troli sekali lagi.', 'changed');
  }

  // Kunci yang sama dan belum diurus = pelanggan membetulkan pesanan yang sama.
  const size = p => !p.size ? '' : p.unit?.startsWith('Saiz') ? `Saiz ${p.size}` : `${p.size} ${p.unit ?? ''}`.trim();
  const open = `(SELECT id FROM orders WHERE key = ? AND status = 'baru')`;
  const out = await db.batch([
    db.prepare(`INSERT INTO orders (key, name, phone, ship, area, address, note, goods, post, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(key) DO UPDATE SET name = excluded.name, phone = excluded.phone, ship = excluded.ship, area = excluded.area, address = excluded.address,
        note = excluded.note, goods = excluded.goods, post = excluded.post WHERE orders.status = 'baru'`)
      .bind(key, name, phone, ship, area, address, note, goods, post, new Date().toISOString()),
    db.prepare(`DELETE FROM order_items WHERE order_id = ${open}`).bind(key),
    ...list.map(p => db.prepare(`INSERT INTO order_items (order_id, product_id, name, size, price, qty) SELECT id, ?, ?, ?, ?, ? FROM orders WHERE key = ? AND status = 'baru'`)
      .bind(p.id, p.name, size(p), p.sell_price, want.get(p.id), key)),
    db.prepare('SELECT id, status FROM orders WHERE key = ?').bind(key),
  ]);
  const row = out.at(-1).results[0];
  if (row.status !== 'baru') throw new Bad(409, 'Pesanan ini sudah diuruskan oleh kedai.', 'closed');
  return { id: row.id };
}

const ROUTES = { products, product, categories, config };

export async function onRequest({ request, env, params }) {
  if (request.method === 'POST' && (params.path ?? []).join('/') === 'order') {
    try {
      const res = json(await order(request, env));
      res.headers.set('Cache-Control', 'no-store');
      return res;
    } catch (e) {
      if (e instanceof Bad) return json({ error: e.message, kind: e.kind }, e.status);
      console.error(e);
      return json({ error: 'Ralat pelayan. Sila cuba lagi.' }, 500);
    }
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') return json({ error: 'Kaedah tidak dibenarkan.' }, 405);
  const name = (params.path ?? []).join('/');
  const fn = Object.hasOwn(ROUTES, name) ? ROUTES[name] : null;
  if (!fn) return json({ error: 'Tidak dijumpai.' }, 404);
  try {
    const out = await fn(env.DB, new URL(request.url).searchParams);
    return out instanceof Response ? out : json(out);
  } catch (e) {
    console.error(e);
    return json({ error: 'Ralat pelayan. Sila cuba lagi.' }, 500);
  }
}
