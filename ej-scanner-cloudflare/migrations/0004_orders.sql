-- Pesanan daripada kedai online. Harga dalam sen, disalin semasa pesanan dibuat.
-- status: baru (belum menyentuh stok), sah (stok sudah ditolak), batal.
CREATE TABLE orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  key TEXT NOT NULL UNIQUE,              -- UUID rawak dari pelayar pelanggan; elak pesanan berganda
  status TEXT NOT NULL DEFAULT 'baru' CHECK (status IN ('baru', 'sah', 'batal')),
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  ship TEXT NOT NULL CHECK (ship IN ('ambil', 'pos')),
  area TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  goods INTEGER NOT NULL CHECK (goods >= 0),
  post INTEGER,                          -- NULL = kos pos belum ditetapkan
  created_at TEXT NOT NULL,
  decided_at TEXT,
  decided_by INTEGER REFERENCES users(id),
  decision TEXT                          -- token tindakan terakhir, supaya stok hanya diubah sekali
);
CREATE INDEX orders_status ON orders(status, id);

-- product_id tanpa REFERENCES: rekod pesanan kekal walaupun produk dipadam.
CREATE TABLE order_items (
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  size TEXT NOT NULL DEFAULT '',
  price INTEGER NOT NULL,
  qty INTEGER NOT NULL CHECK (qty > 0),
  PRIMARY KEY (order_id, product_id)
);

-- Had cubaan untuk elak spam. Dibuang selepas sejam.
CREATE TABLE order_tries (who TEXT NOT NULL, at INTEGER NOT NULL);
