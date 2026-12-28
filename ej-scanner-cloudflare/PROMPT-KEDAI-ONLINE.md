# Prompt: Kedai online EJ Shop yang bersambung dengan inventori EJ Scanner

Salin semua teks di bawah garisan ini ke dalam AI coding agent (contohnya Claude Code).

---

## Matlamat

Bina **kedai online EJ Shop**: laman web mesra telefon yang boleh dipasang sebagai app (PWA). Pelanggan boleh melihat produk, memasukkan barang ke troli dan **membuat pesanan melalui WhatsApp**.

Kedai ini **mesti bersambung terus dengan sistem inventori EJ Scanner** yang sudah berjalan. Bila staff merekod produk baharu atau mengubah stok dan harga dalam EJ Scanner, perubahan itu **terus kelihatan di kedai**, tanpa perlu kemas kini dua kali.

## Rujukan (konsep sahaja, jangan tiru)

Rujukan: https://shashop.my dan https://shashop.my/app. Ambil **konsep dan aliran** sahaja. **Jangan salin** reka bentuk, warna, logo, teks, gambar atau susunan visualnya. EJ Shop perlu ada identiti sendiri.

Ciri ShaShop yang patut ada dalam versi kita:
- Header dengan logo, carian produk, menu kategori dan ikon troli yang memaparkan bilangan barang
- Halaman utama:
  - hero dengan butang "Shop"
  - senarai kategori
  - "Barang baru masuk" (produk terkini)
  - grid produk
  - bahagian kenapa beli di sini
  - cara pesan
  - promosi "Pasang app"
- Kad produk: gambar, nama, harga jual dan label stok ("Tinggal 2", "Habis")
- Halaman produk:
  - gambar
  - nama, kategori, saiz
  - harga
  - penerangan
  - stok
  - pemilih kuantiti
  - butang "Tambah ke troli"
  - butang "Tanya melalui WhatsApp", dengan mesej yang sudah terisi nama produk, saiz, harga dan link
  - butang kongsi
  - "Produk lain yang mungkin anda suka" (kategori sama)
- Troli disimpan dalam pelayar (localStorage), tanpa akaun pelanggan
- **Checkout melalui WhatsApp:**
  - butang "Hantar pesanan" membuka WhatsApp kedai dengan mesej siap
  - mesej mengandungi senarai barang, kuantiti, harga dan jumlah, serta nama, telefon dan pilihan ambil sendiri atau pos
  - belum ada pembayaran online
- Halaman `/app`: cara "Add to Home Screen" untuk iPhone (Safari) dan Android (Chrome)
- Bar navigasi bawah di telefon: Utama, Kedai, Kategori, Troli, WhatsApp

## Sistem sedia ada: EJ Scanner (sumber data)

EJ Scanner ialah app dalaman staff untuk merekod produk dan stok. Kod sumbernya ada dalam folder `ej-scanner-cloudflare`. Minta folder itu daripada Tasya jika tiada.

- **Hosting:** Cloudflare Pages, projek `ej-scanner` (https://ej-scanner.pages.dev)
- **Pangkalan data:** Cloudflare D1, nama `ej-scanner`, ID `4780e5d1-f78d-4b7a-a3c2-9489819d6bed`
- **Gambar produk:** Cloudflare R2, bucket `ej-scanner-photos`. Kunci gambar disimpan dalam `products.image`, contohnya `p/<uuid>.jpg`.
- **Struktur jadual** (migrasi dalam `migrations/`):
  - `products`:
    - `id`, `image`, `name`, `category_id`, `description`
    - `quantity` (stok semasa, ≥ 0)
    - `size`, `unit`
    - `cost_price`, `sell_price` (dalam **sen**, boleh NULL)
    - `created_by`, `created_at`, `updated_at`
  - `categories`: `id`, `name`, `active`
  - `users`, `sessions`, `login_fails`, `stock_log`, `settings`: **dalaman sahaja, jangan disentuh oleh kedai**

## Seni bina yang disyorkan

1. **Projek Cloudflare Pages baharu**, contohnya `ej-shop`, dalam akaun Cloudflare yang sama. Ikat (bind) **D1 `ej-scanner` yang sama** dan **R2 `ej-scanner-photos` yang sama**. Dengan cara ini data sentiasa terkini tanpa sebarang penyegerakan.
2. **Kedai hanya membaca data (read-only).** Kedai tidak boleh menulis ke mana-mana jadual EJ Scanner.
3. **Perubahan struktur jadual hanya dibuat melalui migrasi dalam projek EJ Scanner**, supaya ada satu pemilik skema. Perubahan yang diperlukan:
   - lajur `show_in_shop INTEGER NOT NULL DEFAULT 0`: hanya produk yang ditanda akan muncul di kedai
   - lajur `slug TEXT UNIQUE` untuk URL produk, contohnya `/produk/baju-tshirt-hitam-12`
   - dalam app EJ Scanner, tambah suis **"Papar di kedai online"** pada borang produk. Hanya admin boleh menukarnya.
4. **API awam kedai** (Pages Functions), hanya GET:
   - `/api/products?category=&q=&sort=`: produk dengan `show_in_shop = 1`
   - `/api/product/:slug`
   - `/api/categories`: kategori aktif yang ada produk untuk dipaparkan
   - `/img/:id`: gambar dari R2, **hanya untuk produk yang dipaparkan**, dengan cache header
5. **Stok:**
   - papar label berdasarkan `quantity` semasa: 0 bermaksud "Habis" (butang troli dimatikan), 1–3 bermaksud "Tinggal N", selebihnya "Ada stok"
   - semak semula stok sebelum mesej WhatsApp dijana
   - pesanan WhatsApp **tidak** menolak stok secara automatik; staff mengemas kini stok dalam EJ Scanner selepas jualan sah

## Peraturan keselamatan (wajib)

- **Jangan sekali-kali dedahkan `cost_price`**, data staff (`users`, `created_by`, nama staff), `stock_log` atau `settings` dalam API atau HTML kedai.
- Pilih lajur secara eksplisit dalam SQL. Jangan guna `SELECT *`. Semua query mesti guna parameter (prepared statements).
- Kedai tiada login dan tiada endpoint yang menulis data.
- Gambar hanya untuk produk yang `show_in_shop = 1`. Jangan benarkan pelawat meneka kunci R2.
- Escape semua teks produk semasa dipaparkan (elak XSS).
- Tambah header keselamatan: `X-Content-Type-Options`, `Referrer-Policy` dan Content-Security-Policy yang ketat.

## Reka bentuk

- Mesra telefon dahulu (mobile-first), pantas dan ringan. Tidak perlu framework besar; HTML, CSS dan JS biasa sudah memadai.
- Identiti EJ Shop sendiri, **berbeza daripada ShaShop**. Cadangkan 2–3 pilihan palet warna dan fon sebelum membina, dan biar Tasya memilih.
- Harga dalam format `RM 25.00`. Bahasa Melayu sebagai bahasa utama.
- PWA: manifest, ikon dan service worker. Jangan cache respons API terlalu lama supaya stok sentiasa terkini.

## Perkara yang perlu ditanya kepada Tasya sebelum mula

1. Nama kedai dan domain: `ej-shop.pages.dev` atau domain sendiri?
2. Nombor WhatsApp kedai untuk pesanan.
3. Pilihan penghantaran: ambil sendiri, pos, atau kedua-duanya? Ada caj pos tetap?
4. Perlu "harga asal" dan peratus diskaun seperti ShaShop? Jika ya, tambah lajur `original_price` melalui migrasi EJ Scanner.
5. Perlu label keadaan barang (Baru, Dibuka, Terpakai)? Jika ya, tambah lajur `condition`.
6. Polisi pemulangan barang yang hendak dipaparkan.

## Hasil yang diharapkan

- Projek `ej-shop` yang sudah dideploy di Cloudflare Pages, berkongsi D1 dan R2 dengan EJ Scanner.
- Migrasi baharu dan suis "Papar di kedai online" dalam EJ Scanner.
- Skrip deploy dan panduan ringkas dalam Bahasa Melayu.
- Ujian yang membuktikan:
  - produk yang tidak ditanda tidak muncul di kedai
  - `cost_price` tidak pernah muncul dalam mana-mana respons
  - perubahan stok dalam EJ Scanner terus kelihatan di kedai
  - produk yang habis stok tidak boleh dimasukkan ke troli
  - mesej WhatsApp mengandungi senarai barang dan jumlah yang betul
