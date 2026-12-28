# EJ Shop: kedai online

Alamat: **https://ej-shop-qol.pages.dev**

Kedai ini membaca terus inventori EJ Scanner (pangkalan data D1 dan gambar R2 yang sama). Kedai **hanya membaca** data: harga kos, nama staff dan data dalaman tidak pernah dipaparkan.

## Cara produk muncul di kedai

1. Dalam EJ Scanner, buka produk (atau rekod produk baharu) sebagai **admin**.
2. Isi **Harga jual**. Produk tanpa harga jual tidak akan dipaparkan.
3. Isi **Harga asal** jika ada diskaun. Kedai akan memaparkan harga asal yang dipotong dan peratus diskaun.
4. Tandakan **Papar di kedai online**, kemudian simpan.

Perubahan stok, harga dan nama kelihatan di kedai dalam beberapa saat. Stok 0 dipaparkan sebagai **Habis** dan tidak boleh dimasukkan ke troli.

Hanya admin boleh menanda atau menyahtanda produk. Staff masih boleh mengemas kini stok dan harga produk yang sudah dipaparkan.

## Pesanan

- Pelanggan memasukkan barang ke troli, mengisi nama, telefon dan cara penghantaran (ambil sendiri atau pos), kemudian menekan **Hantar pesanan**. WhatsApp kedai akan dibuka dengan senarai pesanan siap, termasuk kod produk.
- Pesanan **tidak** menolak stok secara automatik. Selepas jualan sah, kurangkan stok dalam EJ Scanner.
- Nombor WhatsApp ditetapkan dalam **EJ Scanner → Tetapan → Kedai online**. Selagi belum ditetapkan, pelanggan tidak boleh menghantar pesanan.

## Kemas kini kedai

Klik dua kali **deploy.cmd** dalam folder ini. Jika ada perubahan struktur pangkalan data, jalankan deploy EJ Scanner dahulu, kerana migrasi dimiliki oleh projek EJ Scanner.

## Uji di komputer

Jalankan EJ Scanner (`npm run dev` dalam folder ej-scanner-cloudflare, port 8787), kemudian dalam folder ini:

```
$env:Path = "$env:USERPROFILE\tools\node;$env:Path"
npm run dev
```

Buka http://127.0.0.1:8788. Kedua-dua app berkongsi pangkalan data ujian yang sama.
