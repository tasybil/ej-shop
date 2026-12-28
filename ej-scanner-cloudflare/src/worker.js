// EJ Scanner: server di Cloudflare Workers.
// Data dalam D1 (env.DB), gambar produk dalam R2 (env.PHOTOS), fail aplikasi dalam env.ASSETS.

const DAY = 86400;
const SESSION_DAYS = 14;
const MAX_IMAGE = 3_700_000;

class HttpError extends Error {
  constructor(status, message, kind = '', data = {}) {
    super(message);
    Object.assign(this, { status, kind, data });
  }
}

const now = () => new Date().toISOString();
const daysAgo = n => new Date(Date.now() - n * DAY * 1000).toISOString();

/* ---------- Pangkalan data ---------- */

const all = (db, sql, ...args) => db.prepare(sql).bind(...args).all().then(r => r.results);
const first = (db, sql, ...args) => db.prepare(sql).bind(...args).first();
const run = (db, sql, ...args) => db.prepare(sql).bind(...args).run();

async function setting(db, key) {
  return Number((await first(db, 'SELECT value FROM settings WHERE key = ?', key))?.value ?? 5);
}

/* ---------- Medan borang ---------- */

function text(input, key, label, max, required = true) {
  const v = typeof input[key] === 'string' ? input[key].trim() : '';
  if (required && v === '') throw new HttpError(422, `${label} perlu diisi.`);
  if ([...v].length > max) throw new HttpError(422, `${label} terlalu panjang (maksimum ${max} aksara).`);
  return v;
}

function whole(input, key, label, min, max = 1_000_000) {
  const raw = String(input[key] ?? '').trim();
  const n = Number(raw);
  if (!/^-?\d+$/.test(raw) || n < min || n > max) {
    throw new HttpError(422, `${label} mesti nombor bulat, sekurang-kurangnya ${min}.`);
  }
  return n;
}

/* ---------- Kata laluan (PBKDF2, had Workers ialah 100 000 pusingan) ---------- */

const enc = new TextEncoder();
const b64 = bytes => btoa(String.fromCharCode(...bytes));
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const ROUNDS = 100_000;

async function pbkdf2(password, salt, rounds) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: rounds }, key, 256));
}

async function hashPassword(input) {
  const p = typeof input.password === 'string' ? input.password : '';
  if (p.length < 8 || p.length > 128) throw new HttpError(422, 'Kata laluan mesti 8 hingga 128 aksara.');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${ROUNDS}$${b64(salt)}$${b64(await pbkdf2(p, salt, ROUNDS))}`;
}

function same(a, b) {
  return a.byteLength === b.byteLength && crypto.subtle.timingSafeEqual(a, b);
}

async function checkPassword(password, stored) {
  const [, rounds, salt, hash] = stored.split('$');
  return same(await pbkdf2(password, unb64(salt), Number(rounds)), unb64(hash));
}

/* ---------- Sesi ---------- */

async function sha256(s) {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
}

function cookie(req, value, maxAge) {
  const secure = new URL(req.url).protocol === 'https:' ? '; Secure' : '';
  return `ejscan=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${secure}`;
}

async function signIn(ctx, userId) {
  const token = [...crypto.getRandomValues(new Uint8Array(32))].map(b => b.toString(16).padStart(2, '0')).join('');
  const t = Math.floor(Date.now() / 1000);
  await ctx.env.DB.batch([
    ctx.env.DB.prepare('DELETE FROM sessions WHERE expires < ?').bind(t),
    ctx.env.DB.prepare('INSERT INTO sessions (id, user_id, expires) VALUES (?, ?, ?)').bind(await sha256(token), userId, t + SESSION_DAYS * DAY),
  ]);
  ctx.cookies.push(cookie(ctx.req, token, SESSION_DAYS * DAY));
}

function sessionToken(req) {
  const m = /(?:^|;\s*)ejscan=([0-9a-f]{64})(?:;|$)/.exec(req.headers.get('Cookie') ?? '');
  return m?.[1] ?? null;
}

async function currentUser(ctx) {
  if (ctx.user !== undefined) return ctx.user;
  const token = sessionToken(ctx.req);
  ctx.user = token
    ? await first(ctx.env.DB, `SELECT u.id, u.name, u.username, u.role FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.id = ? AND s.expires > ? AND u.active = 1`, await sha256(token), Math.floor(Date.now() / 1000))
    : null;
  return ctx.user;
}

async function needUser(ctx) {
  return (await currentUser(ctx)) ?? Promise.reject(new HttpError(401, 'Sila log masuk semula.'));
}

async function needAdmin(ctx) {
  const u = await needUser(ctx);
  if (u.role !== 'admin') throw new HttpError(403, 'Hanya admin boleh membuat tindakan ini.');
  return u;
}

/* ---------- Pengesan produk berulang ---------- */

const SIZES = {
  small: 's', kecil: 's', medium: 'm', sederhana: 'm', large: 'l', besar: 'l',
  extralarge: 'xl', xlarge: 'xl', '2xl': 'xxl', '3xl': 'xxxl',
};
const STOP = new Set(['', 'dan', 'untuk', 'dengan', 'yang', 'the', 'and', 'for', 'of']);
const COLOURS = ['merah', 'biru', 'hijau', 'kuning', 'hitam', 'putih', 'kelabu', 'coklat', 'ungu', 'oren', 'jingga', 'pink', 'krim', 'emas', 'perak'];

/** Saiz yang ditulis berbeza tetapi sama maksud: "Large" = "L", "30 x 20" = "30x20". */
function sizeKey(s) {
  const k = s.toLowerCase().replace(/[^\p{L}\p{N}.]+/gu, '');
  return SIZES[k] ?? k;
}

function nameWords(name) {
  return [...new Set(name.toLowerCase().split(/[^\p{L}\p{N}.]+/u).map(w => w.replace(/^\.+|\.+$/g, '')).filter(w => !STOP.has(w)))];
}

/** Bilangan aksara sepadan, seperti similar_text dalam PHP. */
function common(a, b) {
  let best = 0, pa = 0, pb = 0;
  for (let i = 0; i < a.length; i++) {
    for (let j = 0; j < b.length; j++) {
      let k = 0;
      while (a[i + k] !== undefined && a[i + k] === b[j + k]) k++;
      if (k > best) [best, pa, pb] = [k, i, j];
    }
  }
  return best && best + common(a.slice(0, pa), b.slice(0, pb)) + common(a.slice(pa + best), b.slice(pb + best));
}

/** 0 hingga 1. Perkataan hampir sama (kesilapan ejaan) dikira sama. */
function nameSimilarity(a, b) {
  const x = nameWords(a), y = nameWords(b);
  if (!x.length || !y.length) return 0;
  // Warna atau nombor model yang berlainan bermaksud produk berlainan.
  const digits = w => w.filter(s => /\d/.test(s));
  for (const [p, r] of [[x.filter(w => COLOURS.includes(w)), y.filter(w => COLOURS.includes(w))], [digits(x), digits(y)]]) {
    if (p.length && r.length && !p.some(w => r.includes(w))) return 0;
  }
  let hits = 0;
  const left = [...y];
  for (const w of x) {
    const i = left.findIndex(v => w === v
      || (w.length >= 5 && v.length >= 5 && !/\d/.test(w + v) && common(w, v) * 200 / (w.length + v.length) >= 85));
    if (i >= 0) { hits++; left.splice(i, 1); }
  }
  return 2 * hits / (x.length + y.length);
}

const PRODUCT_SQL = `SELECT p.id, p.name, p.category_id, c.name AS category, p.description, p.quantity, p.size, p.unit,
  p.cost_price, p.sell_price, p.original_price, p.show_in_shop, p.created_by, u.name AS staff, p.created_at, p.updated_at
  FROM products p JOIN categories c ON c.id = p.category_id JOIN users u ON u.id = p.created_by`;

async function findDuplicates(db, item) {
  const found = [];
  for (const p of await all(db, PRODUCT_SQL)) {
    const sameSize = sizeKey(p.size) === sizeKey(item.size) && (!p.unit || !item.unit || p.unit === item.unit);
    const score = sameSize ? nameSimilarity(p.name, item.name) : 0;
    if (score >= 0.65) found.push({ score, ...p });
  }
  return found.sort((a, b) => b.score - a.score).slice(0, 3);
}

/* ---------- Produk ---------- */

const canEdit = (u, p) => u.role === 'admin' || p.created_by === u.id;

async function needProduct(db, id) {
  const p = await first(db, `${PRODUCT_SQL} WHERE p.id = ?`, Number(id) || 0);
  if (!p) throw new HttpError(404, 'Produk tidak dijumpai.');
  return p;
}

/** Harga dalam RM (cth. "12.50" atau "RM 12,50") kepada sen. Kosong = null (belum diisi). */
function price(input, key, label) {
  const v = typeof input[key] === 'string' ? input[key].trim().replace(/^RM\s*/i, '').replace(',', '.') : '';
  if (v === '') return null;
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(v)) throw new HttpError(422, `${label} tidak sah. Contoh: 12.50`);
  return Math.round(Number(v) * 100);
}

/** "Papar di kedai online": hanya admin boleh menukarnya; untuk staff nilai lama dikekalkan. */
function shopFlag(user, input, old, item) {
  const flag = user.role === 'admin' ? (input.show_in_shop === '1' || input.show_in_shop === 1 ? 1 : 0) : old;
  // Kedai hanya memaparkan produk yang ada harga jual.
  if (flag && item.sell_price == null) throw new HttpError(422, 'Isi Harga jual dahulu untuk memaparkan produk ini di kedai online.');
  return flag;
}

/** Nombor WhatsApp kepada format antarabangsa tanpa +, cth. 012-345 6789 -> 60123456789. Kosong dibenarkan. */
function whatsapp(input) {
  let v = typeof input.shop_whatsapp === 'string' ? input.shop_whatsapp.replace(/[\s()+-]/g, '') : '';
  if (v === '') return '';
  if (v.startsWith('0')) v = `6${v}`;
  if (!/^\d{9,15}$/.test(v)) throw new HttpError(422, 'Nombor WhatsApp tidak sah. Contoh: 012-345 6789');
  return v;
}

async function productFields(db, input, oldCategory = null) {
  const item = {
    name: text(input, 'name', 'Nama produk', 200),
    category_id: Number(input.category_id) || 0,
    description: text(input, 'description', 'Penerangan', 2000, false),
    size: text(input, 'size', 'Saiz atau ukuran', 60, false),
    unit: text(input, 'unit', 'Jenis ukuran', 30, false),
    cost_price: price(input, 'cost_price', 'Harga kos'),
    sell_price: price(input, 'sell_price', 'Harga jual'),
    original_price: price(input, 'original_price', 'Harga asal'),
  };
  if (item.original_price != null && (item.sell_price == null || item.original_price <= item.sell_price)) {
    throw new HttpError(422, 'Harga asal mesti lebih tinggi daripada harga jual. Kosongkan jika tiada diskaun.');
  }
  // Kategori yang sudah dibuang masih sah untuk produk yang telah menggunakannya.
  const ok = item.category_id === oldCategory
    || await first(db, 'SELECT 1 FROM categories WHERE id = ? AND active = 1', item.category_id);
  if (!ok) throw new HttpError(422, 'Sila pilih kategori daripada senarai.');
  return item;
}

/** Jenis gambar dibaca daripada isi fail, bukan nama fail. */
function imageType(bytes) {
  const b = new Uint8Array(bytes, 0, Math.min(12, bytes.byteLength));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return ['image/jpeg', 'jpg'];
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return ['image/png', 'png'];
  if (String.fromCharCode(...b.slice(0, 4)) === 'RIFF' && String.fromCharCode(...b.slice(8, 12)) === 'WEBP') return ['image/webp', 'webp'];
  return null;
}

async function addProduct(ctx, form) {
  const user = await needUser(ctx);
  const db = ctx.env.DB;
  const input = Object.fromEntries([...form].filter(([, v]) => typeof v === 'string'));
  const item = await productFields(db, input);
  const shop = shopFlag(user, input, 0, item);
  const quantity = whole(input, 'quantity', 'Kuantiti', 1);

  const file = form.get('image');
  if (!file || typeof file === 'string') throw new HttpError(422, 'Ambil atau pilih gambar produk dahulu.');
  if (file.size > MAX_IMAGE) throw new HttpError(422, 'Gambar terlalu besar (maksimum 3.7 MB).');
  const bytes = await file.arrayBuffer();
  const type = imageType(bytes);
  if (!type) throw new HttpError(422, 'Gambar mesti JPEG, PNG atau WebP.');

  if (input.confirmed_new !== '1') {
    const duplicates = await findDuplicates(db, item);
    if (duplicates.length) throw new HttpError(409, 'Produk ini mungkin sudah ada dalam inventori.', 'duplicate', { duplicates });
  }

  const key = `p/${crypto.randomUUID()}.${type[1]}`;
  await ctx.env.PHOTOS.put(key, bytes, { httpMetadata: { contentType: type[0] } });
  const at = now();
  try {
    const [res] = await db.batch([
      db.prepare(`INSERT INTO products (image, name, category_id, description, quantity, size, unit, cost_price, sell_price, original_price,
        show_in_shop, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(key, item.name, item.category_id,
        item.description, quantity, item.size, item.unit, item.cost_price, item.sell_price, item.original_price,
        shop, user.id, at, at),
      db.prepare(`INSERT INTO stock_log (product_id, user_id, change, note, at) VALUES (last_insert_rowid(), ?, ?, 'Produk baharu', ?)`)
        .bind(user.id, quantity, at),
    ]);
    return { id: res.meta.last_row_id };
  } catch (e) {
    await ctx.env.PHOTOS.delete(key);
    throw e;
  }
}

/** Produk ini sudah ada: tambah kuantiti kepada stok sedia ada. */
async function mergeProduct(ctx, input) {
  const user = await needUser(ctx);
  const db = ctx.env.DB;
  const quantity = whole(input, 'quantity', 'Kuantiti', 1);
  const p = await needProduct(db, input.into);
  const at = now();
  await db.batch([
    db.prepare('UPDATE products SET quantity = quantity + ?, updated_at = ? WHERE id = ?').bind(quantity, at, p.id),
    db.prepare(`INSERT INTO stock_log (product_id, user_id, change, note, at) VALUES (?, ?, ?, 'Tambah stok', ?)`).bind(p.id, user.id, quantity, at),
  ]);
  return { id: p.id };
}

async function saveProduct(ctx, input) {
  const user = await needUser(ctx);
  const db = ctx.env.DB;
  const p = await needProduct(db, input.id);
  if (!canEdit(user, p)) throw new HttpError(403, 'Hanya admin atau staff yang merekod produk ini boleh mengubahnya.');
  const item = await productFields(db, input, p.category_id);
  const shop = shopFlag(user, input, p.show_in_shop, item);
  const quantity = whole(input, 'quantity', 'Kuantiti', 0);
  const was = Number(input.was);
  const change = quantity - was;
  const at = now();
  // Kemas kini hanya jika stok belum diubah oleh orang lain semasa borang ini terbuka.
  const [res] = await db.batch([
    db.prepare(`UPDATE products SET name=?, category_id=?, description=?, quantity=?, size=?, unit=?, cost_price=?, sell_price=?,
      original_price=?, show_in_shop=?, updated_at=? WHERE id=? AND quantity=?`)
      .bind(item.name, item.category_id, item.description, quantity, item.size, item.unit, item.cost_price, item.sell_price,
        item.original_price, shop, at, p.id, was),
    db.prepare(`INSERT INTO stock_log (product_id, user_id, change, note, at) SELECT ?, ?, ?, ?, ? WHERE changes() = 1 AND ? <> 0`)
      .bind(p.id, user.id, change, change > 0 ? 'Stok ditambah' : 'Stok dikurangkan', at, change),
  ]);
  if (res.meta.changes !== 1) {
    const fresh = await needProduct(db, p.id);
    throw new HttpError(409, `Stok telah berubah kepada ${fresh.quantity} unit. Buka semula produk ini sebelum mengubahnya.`);
  }
  return { id: p.id };
}

async function deleteProduct(ctx, input) {
  await needAdmin(ctx);
  const row = await first(ctx.env.DB, 'SELECT id, image FROM products WHERE id = ?', Number(input.id) || 0);
  if (!row) throw new HttpError(404, 'Produk tidak dijumpai.');
  await run(ctx.env.DB, 'DELETE FROM products WHERE id = ?', row.id);
  await ctx.env.PHOTOS.delete(row.image);
  return {};
}

async function listProducts(ctx, url) {
  await needUser(ctx);
  const db = ctx.env.DB;
  const search = `%${(url.searchParams.get('q') ?? '').trim().replace(/[\\%_]/g, c => `\\${c}`)}%`;
  const low = url.searchParams.get('low') === '1';
  const products = await all(db, `${PRODUCT_SQL}
    WHERE (p.name LIKE ?1 ESCAPE '\\' OR c.name LIKE ?1 ESCAPE '\\') AND (?2 = 0 OR p.quantity <= ?3)
    ORDER BY CASE WHEN ?2 = 1 THEN p.quantity END, p.updated_at DESC LIMIT 300`, search, low ? 1 : 0, await setting(db, 'low_stock'));
  return { products };
}

async function getProduct(ctx, url) {
  const user = await needUser(ctx);
  const p = await needProduct(ctx.env.DB, url.searchParams.get('id'));
  const log = await all(ctx.env.DB, `SELECT l.change, l.note, l.at, u.name AS staff FROM stock_log l JOIN users u ON u.id = l.user_id
    WHERE l.product_id = ? ORDER BY l.id DESC LIMIT 20`, p.id);
  return { product: { ...p, can_edit: canEdit(user, p) }, log };
}

async function sendImage(ctx, url) {
  await needUser(ctx);
  const row = await first(ctx.env.DB, 'SELECT image FROM products WHERE id = ?', Number(url.searchParams.get('id')) || 0);
  const obj = row && await ctx.env.PHOTOS.get(row.image);
  if (!obj) return new Response('Tiada gambar', { status: 404 });
  return new Response(obj.body, {
    headers: {
      'Content-Type': obj.httpMetadata?.contentType ?? 'image/jpeg',
      'Cache-Control': 'private, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

/* ---------- Dashboard ---------- */

async function dashboard(ctx) {
  await needUser(ctx);
  const db = ctx.env.DB;
  const low = await setting(db, 'low_stock');
  const week = daysAgo(7);
  const [totals, net, lowList, categories, recent] = await Promise.all([
    first(db, `SELECT COUNT(*) AS products, COALESCE(SUM(quantity), 0) AS stock,
      COALESCE(SUM(created_at >= ?), 0) AS new_products, COALESCE(SUM(quantity <= ?), 0) AS low FROM products`, week, low),
    first(db, 'SELECT COALESCE(SUM(change), 0) AS n FROM stock_log WHERE at >= ?', week),
    all(db, `SELECT p.id, p.name, p.quantity, p.size, p.unit, c.name AS category FROM products p JOIN categories c ON c.id = p.category_id
      WHERE p.quantity <= ? ORDER BY p.quantity, p.name LIMIT 5`, low),
    all(db, `SELECT c.name, COUNT(*) AS products, SUM(p.quantity) AS stock FROM products p JOIN categories c ON c.id = p.category_id
      GROUP BY c.id ORDER BY stock DESC, c.name`),
    all(db, `SELECT l.change, l.note, l.at, u.name AS staff, p.id, p.name FROM stock_log l
      JOIN users u ON u.id = l.user_id JOIN products p ON p.id = l.product_id ORDER BY l.id DESC LIMIT 6`),
  ]);
  return { ...totals, net_week: net.n, low_stock: low, low_list: lowList, categories, recent };
}

/* ---------- Pesanan kedai online ---------- */

const newOrders = async db => (await first(db, `SELECT COUNT(*) AS n FROM orders WHERE status = 'baru'`)).n;

async function listOrders(ctx, url) {
  await needUser(ctx);
  const db = ctx.env.DB;
  const status = ['baru', 'sah', 'batal'].find(s => s === url.searchParams.get('status')) ?? 'baru';
  const orders = await all(db, `SELECT o.id, o.status, o.name, o.phone, o.ship, o.area, o.address, o.note, o.goods, o.post, o.created_at, o.decided_at, u.name AS staff
    FROM orders o LEFT JOIN users u ON u.id = o.decided_by WHERE o.status = ? ORDER BY o.id DESC LIMIT 100`, status);
  const items = await all(db, `SELECT i.order_id, i.product_id, i.name, i.size, i.price, i.qty, p.quantity AS stock FROM order_items i
    LEFT JOIN products p ON p.id = i.product_id WHERE i.order_id IN (SELECT id FROM orders WHERE status = ? ORDER BY id DESC LIMIT 100)`, status);
  return { orders: orders.map(o => ({ ...o, items: items.filter(i => i.order_id === o.id) })), waiting: await newOrders(db) };
}

async function needOrder(db, id) {
  const o = await first(db, 'SELECT id, status FROM orders WHERE id = ?', Number(id) || 0);
  if (!o) throw new HttpError(404, 'Pesanan tidak dijumpai.');
  return o;
}

/** Tukar status dan stok dalam satu transaksi. sign: -1 tolak stok, +1 pulangkan. */
function moveStock(db, order, user, sign, note, token, at) {
  const mine = 'EXISTS (SELECT 1 FROM orders WHERE id = ?1 AND decision = ?2)';
  return [
    db.prepare(`UPDATE products SET updated_at = ?3, quantity = quantity + ?4 * (SELECT qty FROM order_items WHERE order_id = ?1 AND product_id = products.id)
      WHERE id IN (SELECT product_id FROM order_items WHERE order_id = ?1) AND ${mine}`).bind(order.id, token, at, sign),
    db.prepare(`INSERT INTO stock_log (product_id, user_id, change, note, at)
      SELECT i.product_id, ?3, ?4 * i.qty, ?5, ?6 FROM order_items i JOIN products p ON p.id = i.product_id WHERE i.order_id = ?1 AND ${mine}`)
      .bind(order.id, token, user.id, sign, note, at),
  ];
}

async function confirmOrder(ctx, input) {
  const user = await needAdmin(ctx);
  const db = ctx.env.DB;
  const o = await needOrder(db, input.id);
  const token = crypto.randomUUID();
  const at = now();
  // Sah hanya jika SEMUA barang cukup stok; jika tidak, tiada apa yang berubah.
  const [res] = await db.batch([
    db.prepare(`UPDATE orders SET status = 'sah', decided_at = ?2, decided_by = ?3, decision = ?4 WHERE id = ?1 AND status = 'baru' AND NOT EXISTS (
      SELECT 1 FROM order_items i LEFT JOIN products p ON p.id = i.product_id WHERE i.order_id = ?1 AND (p.id IS NULL OR p.quantity < i.qty))`).bind(o.id, at, user.id, token),
    ...moveStock(db, o, user, -1, `Pesanan #${o.id}`, token, at),
  ]);
  if (res.meta.changes !== 1) {
    if ((await needOrder(db, o.id)).status !== 'baru') throw new HttpError(409, 'Pesanan ini sudah diuruskan. Muat semula halaman.');
    const short = await all(db, `SELECT i.name, i.qty, p.quantity FROM order_items i LEFT JOIN products p ON p.id = i.product_id
      WHERE i.order_id = ? AND (p.id IS NULL OR p.quantity < i.qty)`, o.id);
    throw new HttpError(409, `Stok tidak cukup: ${short.map(s => `${s.name} (perlu ${s.qty}, ${s.quantity == null ? 'produk sudah dipadam' : `ada ${s.quantity}`})`).join(', ')}. Stok tidak diubah.`);
  }
  return {};
}

async function cancelOrder(ctx, input) {
  const user = await needAdmin(ctx);
  const db = ctx.env.DB;
  const o = await needOrder(db, input.id);
  if (o.status === 'batal') throw new HttpError(409, 'Pesanan ini sudah dibatalkan.');
  const token = crypto.randomUUID();
  const at = now();
  const [res] = await db.batch([
    db.prepare(`UPDATE orders SET status = 'batal', decided_at = ?, decided_by = ?, decision = ? WHERE id = ? AND status = ?`).bind(at, user.id, token, o.id, o.status),
    // Pesanan yang sudah disahkan: pulangkan stoknya.
    ...(o.status === 'sah' ? moveStock(db, o, user, 1, `Pesanan #${o.id} dibatalkan`, token, at) : []),
  ]);
  if (res.meta.changes !== 1) throw new HttpError(409, 'Pesanan ini baru sahaja diuruskan. Muat semula halaman.');
  return {};
}

async function deleteOrder(ctx, input) {
  await needAdmin(ctx);
  const o = await needOrder(ctx.env.DB, input.id);
  if (o.status === 'baru') throw new HttpError(409, 'Sahkan atau batalkan pesanan ini dahulu.');
  await run(ctx.env.DB, `DELETE FROM orders WHERE id = ? AND status <> 'baru'`, o.id);
  return {};
}

/* ---------- Akaun ---------- */

async function login(ctx, input) {
  const db = ctx.env.DB;
  const username = text(input, 'username', 'Nama pengguna', 40);
  const who = `${username.toLowerCase()}|${ctx.req.headers.get('CF-Connecting-IP') ?? ''}`;
  const t = Math.floor(Date.now() / 1000);
  await run(db, 'DELETE FROM login_fails WHERE at < ?', t - 900);
  if ((await first(db, 'SELECT COUNT(*) AS n FROM login_fails WHERE who = ?', who)).n >= 5) {
    throw new HttpError(429, 'Terlalu banyak percubaan. Cuba lagi selepas 15 minit.');
  }
  const user = await first(db, 'SELECT id, password FROM users WHERE username = ? AND active = 1', username);
  const password = typeof input.password === 'string' ? input.password : '';
  // Kira hash walaupun pengguna tiada, supaya masa jawapan tidak mendedahkan nama pengguna.
  const ok = await checkPassword(password, user?.password ?? `pbkdf2$${ROUNDS}$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=`);
  if (!user || !ok) {
    await run(db, 'INSERT INTO login_fails (who, at) VALUES (?, ?)', who, t);
    throw new HttpError(422, 'Nama pengguna atau kata laluan salah.');
  }
  await run(db, 'DELETE FROM login_fails WHERE who = ?', who);
  await signIn(ctx, user.id);
  return {};
}

async function logout(ctx) {
  const token = sessionToken(ctx.req);
  if (token) await run(ctx.env.DB, 'DELETE FROM sessions WHERE id = ?', await sha256(token));
  ctx.cookies.push(cookie(ctx.req, '', 0));
  return {};
}

async function createUser(db, input, role) {
  const username = text(input, 'username', 'Nama pengguna', 40);
  if (!/^[a-z0-9._-]{3,40}$/i.test(username)) throw new HttpError(422, 'Nama pengguna: 3 hingga 40 huruf atau nombor, tanpa ruang.');
  if (await first(db, 'SELECT 1 FROM users WHERE username = ?', username)) throw new HttpError(422, 'Nama pengguna ini sudah digunakan.');
  const res = await run(db, 'INSERT INTO users (username, name, password, role) VALUES (?, ?, ?, ?)',
    username, text(input, 'name', 'Nama', 80), await hashPassword(input), role);
  return res.meta.last_row_id;
}

/** Admin pertama: hanya dibenarkan selagi belum ada sebarang akaun. */
async function setup(ctx, input) {
  const db = ctx.env.DB;
  if ((await first(db, 'SELECT COUNT(*) AS n FROM users')).n > 0) throw new HttpError(409, 'Admin sudah dicipta. Sila log masuk.');
  // Nama pengguna admin pertama sentiasa "admin".
  await signIn(ctx, await createUser(db, { ...input, username: 'admin' }, 'admin'));
  return {};
}

async function updateUser(ctx, input) {
  const admin = await needAdmin(ctx);
  const db = ctx.env.DB;
  const id = Number(input.id) || 0;
  if ('password' in input) {
    await db.batch([
      db.prepare('UPDATE users SET password = ? WHERE id = ?').bind(await hashPassword(input), id),
      // Kata laluan baharu menamatkan semua sesi lama.
      db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(id),
    ]);
    if (id === admin.id) await signIn(ctx, id);
    return {};
  }
  if (id === admin.id) throw new HttpError(422, 'Anda tidak boleh menyahaktifkan akaun sendiri.');
  const active = input.active ? 1 : 0;
  await db.batch([
    db.prepare('UPDATE users SET active = ? WHERE id = ?').bind(active, id),
    db.prepare('DELETE FROM sessions WHERE user_id = ? AND ? = 0').bind(id, active),
  ]);
  return {};
}

async function addCategories(ctx, input) {
  await needAdmin(ctx);
  const db = ctx.env.DB;
  const names = text(input, 'names', 'Senarai kategori', 20000).split('\n').map(s => s.trim()).filter(Boolean);
  const long = names.find(n => [...n].length > 80);
  if (long) throw new HttpError(422, `Nama kategori maksimum 80 aksara: ${long.slice(0, 40)}…`);
  await db.batch(names.map(n => db.prepare('INSERT INTO categories (name) VALUES (?) ON CONFLICT(name) DO UPDATE SET active = 1').bind(n)));
  return {};
}

const SHOP_INFO = ['shop_address', 'shop_hours', 'shop_payment', 'post_west', 'post_east'];

async function state(ctx) {
  const u = await currentUser(ctx);
  const db = ctx.env.DB;
  return {
    needsSetup: !u && (await first(db, 'SELECT COUNT(*) AS n FROM users')).n === 0,
    user: u ? { id: u.id, name: u.name, role: u.role } : null,
    categories: u ? await all(db, 'SELECT id, name FROM categories WHERE active = 1 ORDER BY name') : [],
    newOrders: u ? await newOrders(db) : 0,
    lowStock: u ? await setting(db, 'low_stock') : null,
    shopInfo: u?.role === 'admin' ? Object.fromEntries((await all(db, `SELECT key, value FROM settings WHERE key IN (${SHOP_INFO.map(() => '?').join(',')})`, ...SHOP_INFO)).map(r => [r.key, r.value])) : undefined,
    shopWhatsapp: u?.role === 'admin' ? (await first(db, `SELECT value FROM settings WHERE key = 'shop_whatsapp'`))?.value ?? '' : undefined,
  };
}

/* ---------- Penghala ---------- */

const POST = {
  setup, login, logout,
  merge: mergeProduct,
  save: saveProduct,
  delete: deleteProduct,
  categories_add: addCategories,
  category_remove: async (ctx, i) => { await needAdmin(ctx); await run(ctx.env.DB, 'UPDATE categories SET active = 0 WHERE id = ?', Number(i.id) || 0); return {}; },
  user_add: async (ctx, i) => { await needAdmin(ctx); await createUser(ctx.env.DB, i, i.role === 'admin' ? 'admin' : 'staff'); return {}; },
  user_update: updateUser,
  order_confirm: confirmOrder,
  order_cancel: cancelOrder,
  order_delete: deleteOrder,
  settings: async (ctx, i) => {
    await needAdmin(ctx);
    const put = (key, value) => run(ctx.env.DB, `INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`, key, value);
    if ('low_stock' in i) await put('low_stock', String(whole(i, 'low_stock', 'Had stok rendah', 0, 100000)));
    if ('shop_whatsapp' in i) await put('shop_whatsapp', whatsapp(i));
    // Semak semua dahulu supaya tiada yang tersimpan separuh jalan. Kos pos dalam sen; '' = belum ditetapkan.
    const info = {};
    if ('shop_address' in i) info.shop_address = text(i, 'shop_address', 'Alamat', 400, false);
    if ('shop_hours' in i) info.shop_hours = text(i, 'shop_hours', 'Waktu buka', 200, false);
    if ('shop_payment' in i) info.shop_payment = text(i, 'shop_payment', 'Cara bayaran', 200, false);
    if ('post_west' in i) info.post_west = String(price(i, 'post_west', 'Kos pos Semenanjung') ?? '');
    if ('post_east' in i) info.post_east = String(price(i, 'post_east', 'Kos pos Sabah dan Sarawak') ?? '');
    for (const [k, v] of Object.entries(info)) await put(k, v);
    return {};
  },
};

const GET = {
  state: ctx => state(ctx),
  products: listProducts,
  product: getProduct,
  dashboard: ctx => dashboard(ctx),
  image: sendImage,
  orders: listOrders,
  orders_new: async ctx => { await needUser(ctx); return { waiting: await newOrders(ctx.env.DB) }; },
  users: async ctx => {
    await needAdmin(ctx);
    return { users: await all(ctx.env.DB, 'SELECT id, username, name, role, active FROM users ORDER BY active DESC, name') };
  },
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  });
}

async function handleApi(req, env, url) {
  const ctx = { req, env, cookies: [], user: undefined };
  const action = url.pathname.slice('/api/'.length);
  let res;
  try {
    if (req.method === 'POST') {
      // Halang permintaan daripada laman lain: pelayar tidak membenarkan mereka menghantar pengepala ini tanpa kebenaran.
      const origin = req.headers.get('Origin');
      if (req.headers.get('X-EJ') !== '1' || (origin && origin !== url.origin)) throw new HttpError(403, 'Permintaan ditolak.');
      if (action === 'add') {
        res = json(await addProduct(ctx, await req.formData()));
      } else {
        const fn = Object.hasOwn(POST, action) ? POST[action] : null;
        if (!fn) throw new HttpError(404, 'Tindakan tidak dikenali.');
        let input = {};
        try { input = await req.json(); } catch { /* badan kosong */ }
        res = json(await fn(ctx, input && typeof input === 'object' ? input : {}));
      }
    } else if (req.method === 'GET') {
      const fn = Object.hasOwn(GET, action) ? GET[action] : null;
      if (!fn) throw new HttpError(404, 'Tindakan tidak dikenali.');
      const out = await fn(ctx, url);
      res = out instanceof Response ? out : json(out);
    } else {
      throw new HttpError(405, 'Kaedah tidak dibenarkan.');
    }
  } catch (e) {
    if (e instanceof HttpError) {
      res = json({ error: e.message, kind: e.kind, ...e.data }, e.status);
    } else {
      console.error(e);
      res = json({ error: 'Ralat pelayan. Sila cuba lagi atau maklumkan admin.' }, 500);
    }
  }
  for (const c of ctx.cookies) res.headers.append('Set-Cookie', c);
  return res;
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname.startsWith('/api/')) return handleApi(req, env, url);
    return env.ASSETS.fetch(req);
  },
};
