// Gambar produk untuk kedai: hanya produk yang dipaparkan di kedai. Kunci R2 tidak pernah didedahkan.
export async function onRequestGet({ params, env, request }) {
  const id = Number(params.id) || 0;
  const row = await env.DB.prepare('SELECT image FROM products WHERE id = ? AND show_in_shop = 1 AND sell_price IS NOT NULL').bind(id).first();
  const obj = row && await env.PHOTOS.get(row.image);
  if (!obj) return new Response('Tiada gambar', { status: 404, headers: { 'Cache-Control': 'no-store' } });
  if (request.headers.get('If-None-Match') === obj.httpEtag) return new Response(null, { status: 304 });
  return new Response(obj.body, {
    headers: {
      'Content-Type': obj.httpMetadata?.contentType ?? 'image/jpeg',
      // URL gambar membawa ?v=<masa kemas kini>, jadi selamat disimpan lama.
      'Cache-Control': 'public, max-age=86400',
      ETag: obj.httpEtag,
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
