# Panduan deploy EJ Scanner ke Cloudflare

Selepas deploy, aplikasi berjalan sepenuhnya di Cloudflare. Komputer ini tidak perlu dibiarkan hidup.

| Bahagian | Perkhidmatan Cloudflare | Pelan percuma |
|---|---|---|
| Aplikasi dan server | Pages (alamat `*.pages.dev`) | 100,000 permintaan server sehari |
| Data produk, stok dan akaun | D1 | 5 GB |
| Gambar produk | R2 | 10 GB |

Kedai kecil biasanya tidak melebihi had percuma ini.

## Sebelum mula (sekali sahaja)

1. Daftar akaun di https://dash.cloudflare.com/sign-up.
2. Aktifkan R2: dalam dashboard Cloudflare, buka **Storage & databases → R2** dan tekan **Enable R2**.
   Cloudflare mungkin meminta kad bank walaupun untuk pelan percuma. Selagi penggunaan dalam had percuma, tiada caj dikenakan.

## Deploy

1. Buka folder `C:\Users\tasya\ej-scanner-cloudflare`.
2. Klik dua kali **deploy.cmd**.
3. Pelayar akan dibuka: log masuk ke Cloudflare dan tekan **Allow**.
4. Tunggu sehingga tertulis **Siap!**. Catat dua perkara yang dipaparkan:
   - alamat aplikasi, contohnya `https://ej-scanner.pages.dev`
   - **kod persediaan** (turut disimpan dalam `KOD-PERSEDIAAN.txt`)

## Selepas deploy

1. Buka alamat aplikasi dalam Chrome.
2. Isi borang **Cipta akaun admin** bersama kod persediaan tadi.
3. Pergi ke **Tetapan**:
   - masukkan senarai kategori EJ Shop
   - tetapkan **Had stok rendah** (asal: 5 unit)
   - tambah akaun staff
4. Padam `KOD-PERSEDIAAN.txt`. Kod itu tidak boleh digunakan lagi selepas admin pertama dicipta.
5. Pada telefon staff, buka alamat yang sama dan pilih **Add to Home Screen** supaya ia menjadi ikon aplikasi.

## Kemas kini aplikasi pada masa depan

Klik dua kali **deploy.cmd** sekali lagi. Data dan gambar tidak terjejas.

## Uji di komputer sebelum deploy (pilihan)

Jalankan arahan ini dalam PowerShell, di dalam folder projek:

```
$env:Path = "$env:USERPROFILE\tools\node;$env:Path"
npm run db:local
npm run dev
```

Kemudian buka http://127.0.0.1:8787. Kod persediaan versi ujian ada dalam fail `.dev.vars`.

## Domain sendiri (pilihan)

Jika EJ Shop ada domain di Cloudflare, buka **Workers & Pages → ej-scanner → Custom domains → Set up a custom domain**, kemudian masukkan contohnya `stok.ejshop.com`.
