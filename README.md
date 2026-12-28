# EJ Shop

Dua aplikasi Cloudflare Pages yang berkongsi satu pangkalan data D1 (`ej-scanner`) dan satu bucket R2 (`ej-scanner-photos`).

| Folder | Laman | Kegunaan |
|---|---|---|
| `ej-scanner-cloudflare/` | https://ej-scanner.pages.dev | Sistem dalaman: rekod barang, stok, harga, pesanan, akaun staff |
| `ej-shop/` | https://ej-shop-qol.pages.dev | Kedai online untuk pelanggan |

Pangkalan data diurus oleh `ej-scanner-cloudflare/migrations/`. Kedai hanya **membaca** produk yang admin tandakan "Papar di kedai online". Satu-satunya yang ia tulis ialah pesanan baharu (`POST /api/order`). Stok hanya berubah bila admin menekan **Sahkan** dalam EJ Scanner.

## Keperluan
- Node.js 20 atau lebih baharu
- Akaun Cloudflare dengan D1 dan R2. ID pangkalan data ada dalam `wrangler.jsonc` setiap folder.

## Jalankan di komputer sendiri
```
cd ej-scanner-cloudflare
npm install
npx wrangler d1 migrations apply ej-scanner --local
npm run dev            # http://127.0.0.1:8787

cd ../ej-shop
npm install
npm run dev            # http://127.0.0.1:8788, guna pangkalan data tempatan EJ Scanner
```
Kedua-dua folder mesti bersebelahan, sebab kedai membaca pangkalan data tempatan di `../ej-scanner-cloudflare/.wrangler/state`.

## Terbitkan
1. Log masuk sekali: `npx wrangler login`
2. Jika ada fail baharu dalam `migrations/`, jalankan dahulu: `npx wrangler d1 migrations apply ej-scanner --remote`
3. Dalam setiap folder: `npm run deploy`, atau klik dua kali `deploy.cmd`

Setiap kali fail dalam `public/` berubah, naikkan nombor `CACHE` dalam `public/sw.js` supaya telefon pengguna mendapat versi baharu.

## Jangan naikkan ke repo ini
`.dev.vars`, `.env`, `KOD-PERSEDIAAN.txt`, `node_modules/` dan `.wrangler/` (pangkalan data tempatan). Semuanya sudah dikecualikan dalam `.gitignore`.
