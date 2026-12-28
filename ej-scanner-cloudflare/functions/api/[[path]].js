// Cloudflare Pages: semua permintaan /api/* dihantar ke server EJ Scanner (src/worker.js).
// Fail lain (halaman, gambar ikon, CSS) dihidangkan terus oleh Pages dari folder public.
import worker from '../../src/worker.js';

export const onRequest = (ctx) => worker.fetch(ctx.request, ctx.env, ctx);
