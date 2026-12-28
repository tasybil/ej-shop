-- Harga kos dan harga jual, disimpan dalam sen (RM 12.50 = 1250). NULL bermaksud belum diisi.
ALTER TABLE products ADD COLUMN cost_price INTEGER CHECK (cost_price >= 0);
ALTER TABLE products ADD COLUMN sell_price INTEGER CHECK (sell_price >= 0);
