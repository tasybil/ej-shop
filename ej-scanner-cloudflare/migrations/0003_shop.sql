-- Kedai online EJ Shop (projek ej-shop) membaca jadual products secara terus.
-- original_price: harga asal sebelum diskaun, dalam sen (NULL = tiada diskaun).
-- show_in_shop: 1 = dipaparkan di kedai online. Hanya admin boleh menukarnya.
ALTER TABLE products ADD COLUMN original_price INTEGER CHECK (original_price >= 0);
ALTER TABLE products ADD COLUMN show_in_shop INTEGER NOT NULL DEFAULT 0 CHECK (show_in_shop IN (0, 1));
CREATE INDEX idx_products_shop ON products (show_in_shop, updated_at);
-- Nombor WhatsApp kedai untuk pesanan (format antarabangsa tanpa +, cth. 60123456789). Kosong = belum ditetapkan.
INSERT INTO settings (key, value) VALUES ('shop_whatsapp', '');
