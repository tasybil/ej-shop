'use strict';
// EJ Shop: kedai online. Data produk dibaca terus daripada inventori EJ Scanner melalui /api.

const $ = (sel, root = document) => root.querySelector(sel);
const view = $('#view');
const CART_KEY = 'ej-shop-cart';
const LOW = 3; // "Tinggal N" bila stok sebanyak ini atau kurang

let shop = { whatsapp: '' };
let cats = null;

/* ---------- Bantuan ---------- */

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
class Html extends String {}
/** Templat HTML yang sentiasa escape nilai, kecuali hasil h`` yang lain. */
function h(parts, ...vals) {
  const one = v => v instanceof Html ? v : v === false || v == null ? '' : esc(v);
  return new Html(parts.reduce((out, p, i) => out + p + (i < vals.length ? (Array.isArray(vals[i]) ? vals[i].map(one).join('') : one(vals[i])) : ''), ''));
}

const rm = sen => 'RM ' + (sen / 100).toLocaleString('ms-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const slug = s => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9\s-]/g, '').trim().replace(/[\s-]+/g, '-').slice(0, 60);
const link = p => `/produk/${p.id}-${slug(p.name)}`;
const cover = c => `/img/${c.cover}?v=${encodeURIComponent(c.cover_at)}`;
const img = p => `/img/${p.id}?v=${encodeURIComponent(p.updated_at)}`;
/** "42" + "Saiz kasut" -> "Saiz 42"; "1" + "liter" -> "1 liter". */
const sizeOf = p => !p.size ? '' : p.unit?.startsWith('Saiz') ? `Saiz ${p.size}` : `${p.size} ${p.unit ?? ''}`.trim();
const off = p => p.original_price > p.sell_price ? Math.round((1 - p.sell_price / p.original_price) * 100) : 0;
const stock = p => p.quantity === 0 ? ['out', 'Habis'] : p.quantity <= LOW ? ['few', `Tinggal ${p.quantity}`] : ['', 'Ada stok'];
const waLink = text => `https://wa.me/${shop.whatsapp}?text=${encodeURIComponent(text)}`;

const icon = d => h`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const I = {
  find: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14M16.200 16.200 21 21',
  cart: 'M3 4h2l2.400 11.200a2 2 0 0 0 2 1.600h7.800a2 2 0 0 0 2-1.500L21 8H6.200M10 21h.01M17 21h.01',
  wa: 'M4 20l1.300-3.900A8 8 0 1 1 8 19zM9 9.500c0 3 2.500 5.500 5.500 5.500l1.500-1.500-2-1-1 1c-1 0-2-1-2-2l1-1-1-2z',
  share: 'M18 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6M6 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6M18 22a3 3 0 1 0 0-6 3 3 0 0 0 0 6M8.600 13.500l6.800 4M15.400 6.500l-6.800 4',
  fresh: 'M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.500 2.500M15.500 15.500 18 18M18 6l-2.500 2.500M8.500 15.500 6 18',
  chat: 'M4 5h16v11H8l-4 4z',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  plus: 'M12 5v14M5 12h14',
  tick: 'M5 12.500l4.500 4.500L19 7.500',
  next: 'M5 12h14M13 6l6 6-6 6',
  back: 'M19 12H5M11 6l-6 6 6 6',
  box: 'M12 3l8 4.500v9L12 21l-8-4.500v-9zM4 7.500l8 4.500 8-4.500M12 12v9',
};

function toast(text, cartLink = false) {
  const t = $('#toast');
  t.innerHTML = h`<span>${text}</span>${cartLink && h`<a href="/troli">Lihat troli</a>`}`;
  t.classList.add('on');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove('on'), cartLink ? 4500 : 2800);
}

async function api(path, body) {
  let res;
  const opts = body ? { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-EJ': '1' }, body: JSON.stringify(body) } : {};
  try { res = await fetch(`/api/${path}`, opts); } catch { throw new Error('Tiada sambungan internet. Cuba lagi.'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || 'Ralat pelayan. Cuba lagi.'), { status: res.status, kind: data.kind });
  return data;
}

async function categories() {
  cats ??= (await api('categories')).categories;
  return cats;
}

/* ---------- Troli (disimpan dalam pelayar) ---------- */

function loadCart() {
  try {
    const list = JSON.parse(localStorage.getItem(CART_KEY) ?? '[]');
    return Array.isArray(list) ? list.filter(l => Number.isInteger(l.id) && Number.isInteger(l.qty) && l.qty > 0) : [];
  } catch { return []; }
}
let cart = loadCart();

function saveCart() {
  try { localStorage.setItem(CART_KEY, JSON.stringify(cart)); } catch { /* mod peribadi */ }
  const n = cart.reduce((s, l) => s + l.qty, 0);
  document.querySelectorAll('.count').forEach(b => { b.textContent = n > 99 ? '99+' : n; b.hidden = n === 0; });
}

function addToCart(p, qty) {
  const line = cart.find(l => l.id === p.id);
  const have = line?.qty ?? 0;
  const want = Math.min(p.quantity, have + qty);
  if (want <= have) return toast(`Stok hanya ${p.quantity} unit dan semuanya sudah dalam troli`, true);
  if (line) line.qty = want; else cart.push({ id: p.id, qty: want });
  saveCart();
  toast(want - have < qty ? `Ditambah ${want - have} sahaja (had stok)` : `${p.name} ditambah ke troli`, true);
}

window.addEventListener('storage', e => { if (e.key === CART_KEY) { cart = loadCart(); saveCart(); } });

/* ---------- Penghala ---------- */

history.scrollRestoration = 'manual';

async function go(url) {
  history.replaceState({ y: scrollY }, ''); // supaya butang Kembali pulang ke tempat yang sama
  history.pushState(null, '', url);
  scrollTo(0, 0);
  await route();
  if (location.hash) toHash(location.hash);
}
const toHash = hash => document.getElementById(hash.slice(1))?.scrollIntoView();

document.addEventListener('click', e => {
  const a = e.target.closest('a');
  if (!a || a.target || a.origin !== location.origin || e.ctrlKey || e.metaKey || e.shiftKey || e.button) return;
  if (a.pathname.startsWith('/img/') || a.pathname.startsWith('/api/')) return;
  e.preventDefault();
  if (a.pathname === location.pathname && a.hash) return toHash(a.hash); // pautan dalam halaman yang sama
  go(a.pathname + a.search + a.hash);
});
window.addEventListener('popstate', async e => { const y = e.state?.y ?? 0; await route(); scrollTo(0, y); });

// Butang + pada kad produk.
const seen = new Map();
document.addEventListener('click', e => {
  const b = e.target.closest('[data-add]');
  if (b) addToCart(seen.get(Number(b.dataset.add)), 1);
});

// Carian di kepala (komputer): terus menapis jika halaman kedai sedang dibuka.
const topFind = $('#topfind');
topFind.addEventListener('submit', e => {
  e.preventDefault();
  const q = topFind.q.value.trim();
  if (!$('#q')) go(`/kedai${q ? `?q=${encodeURIComponent(q)}` : ''}`);
});
topFind.q.addEventListener('input', () => {
  const q = $('#q');
  if (q) { q.value = topFind.q.value; q.dispatchEvent(new Event('input')); }
});

let turn = 0;
async function route() {
  const mine = ++turn;
  const path = location.pathname;
  const nav = path === '/' ? 'home' : path.startsWith('/kedai') || path.startsWith('/produk') ? 'shop'
    : path.startsWith('/kategori') ? 'cats' : path.startsWith('/troli') ? 'cart' : '';
  document.querySelectorAll('a[data-nav]').forEach(a => { if (a.dataset.nav === nav) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  document.title = 'EJ Shop';
  document.body.classList.remove('has-bar');
  if (nav !== 'shop') topFind.q.value = '';
  try {
    const m = /^\/produk\/(\d+)/.exec(path);
    if (path === '/') await showHome(mine);
    else if (path === '/kedai') await showShop(mine);
    else if (path === '/kategori') await showCategories(mine);
    else if (m) await showProduct(mine, Number(m[1]));
    else if (path === '/troli') await showCart(mine);
    else if (path === '/app') showInstall();
    else view.innerHTML = h`<div class="empty"><h1>Halaman tidak dijumpai</h1><p><a class="btn main" href="/kedai">Lihat produk</a></p></div>`;
  } catch (ex) {
    if (mine === turn) view.innerHTML = h`<div class="empty"><p>${ex.message}</p><button class="btn main" id="retry">Cuba lagi</button></div>`;
    $('#retry')?.addEventListener('click', route);
  }
}

/* ---------- Kad produk ---------- */

/** Nama dan kategori sama tetapi saiz berbeza = satu kad. Wakilnya barang pertama yang masih ada stok. */
function grouped(list) {
  const map = new Map();
  for (const p of list) {
    const key = p.size ? `${p.category_id}|${p.name.trim().toLowerCase()}` : p.id;
    map.set(key, [...(map.get(key) ?? []), p]);
  }
  return [...map.values()].map(v => {
    if (v.length === 1) return v[0];
    const live = v.filter(p => p.quantity > 0);
    const from = live.length ? live : v;
    return { ...from[0], sizes: v.length, varied: new Set(from.map(p => p.sell_price)).size > 1, low: from.reduce((a, b) => b.sell_price < a.sell_price ? b : a) };
  });
}

function card(p) {
  if (p.varied) p = { ...p.low, sizes: p.sizes, varied: true };
  const [cls, label] = p.sizes && p.quantity > 0 ? ['', 'Ada stok'] : stock(p);
  seen.set(p.id, p);
  return h`<li class="card ${cls === 'out' && 'out'}"><a href="${link(p)}">
    <div class="pic"><img src="${img(p)}" alt="" loading="lazy">
      ${off(p) > 0 && h`<span class="tag">-${off(p)}%</span>`}</div>
    <div class="info"><small>${p.category}${p.sizes ? ` · ${p.sizes} saiz` : sizeOf(p) && ` · ${sizeOf(p)}`}</small><b>${p.name}</b>
      <span class="stk ${cls}">${label}</span>
      <div class="price"><strong>${p.varied && 'Dari '}${rm(p.sell_price)}</strong>${off(p) > 0 && !p.varied && h`<s>${rm(p.original_price)}</s>`}</div></div></a>
    ${p.quantity > 0 && p.sizes && h`<a class="plus" href="${link(p)}" aria-label="Pilih saiz ${p.name}">${icon(I.next)}</a>`}
    ${p.quantity > 0 && !p.sizes && h`<button type="button" class="plus" data-add="${p.id}" aria-label="Tambah ${p.name} ke troli">${icon(I.plus)}</button>`}</li>`;
}
const catList = list => h`<ul class="cats">${list.map(c => h`<li><a href="/kedai?kategori=${c.id}"><img src="${cover(c)}" alt="" loading="lazy"><span><b>${c.name}</b><small>${c.products} produk</small></span></a></li>`)}</ul>`;
const skeleton = n => h`<ul class="grid" aria-hidden="true">${Array.from({ length: n }, () => h`<li class="card ghost"><div class="pic"></div><div class="info"><i></i><i></i></div></li>`)}</ul>`;
const grid = list => list.length ? h`<ul class="grid ${list.length === 3 && 'three'}">${list.map(card)}</ul>` : h`<p class="empty">Tiada produk buat masa ini.</p>`;

/* ---------- Halaman utama ---------- */

async function showHome(mine) {
  if (!view.querySelector('.hero')) view.innerHTML = skeleton(4);
  const [a, b, cs] = await Promise.all([api('products?sort=new&limit=40'), api('products?deal=1&limit=20'), categories()]);
  if (mine !== turn) return;
  const products = grouped(a.products).slice(0, 8), deals = grouped(b.products).slice(0, 4);
  // Sepanduk memaparkan barang sebenar yang masih ada stok; barang diskaun didahulukan.
  const show = [...new Map([...deals, ...products].map(p => [p.id, p])).values()].filter(p => p.quantity > 0).slice(0, 3);
  view.innerHTML = h`
    <div class="hero">
      <div class="say">
        <h1>Pilih barang.<br>Pesan di WhatsApp.</h1>
        <p>Harga dan stok di sini sama seperti di kedai kami. Ambil sendiri atau minta kami pos.</p>
        <div class="row"><a class="btn sun" href="/kedai">Lihat semua produk</a><a class="btn ghost" href="#cara">Cara pesan</a></div>
      </div>
      ${show.length > 0 && h`<div class="shelf n${show.length}">${show.map(p => h`<a href="${link(p)}"><img src="${img(p)}" alt="${p.name}"><span class="sticker">${rm(p.sell_price)}</span></a>`)}</div>`}
    </div>
    <form class="search mob" id="find" role="search">${icon(I.find)}<input name="q" type="search" placeholder="Cari produk" aria-label="Cari produk"></form>
    ${cs.length > 0 && h`<section><div class="head"><h2>Beli ikut kategori</h2>${cs.length > 6 && h`<a href="/kategori">Semua kategori</a>`}</div>${catList(cs.slice(0, 6))}</section>`}
    ${deals.length > 1 && h`<section><div class="head"><h2>Sedang diskaun</h2><a href="/kedai?diskaun=1">Lihat semua</a></div>${grid(deals)}</section>`}
    <section><div class="head"><h2>Baru masuk</h2><a href="/kedai?susun=baru">Lihat semua</a></div>${grid(products)}</section>
    <section id="cara" class="how-to"><h2>Cara pesan</h2>
      <ol class="steps"><li><b>Pilih barang</b><span>Tekan + pada barang, atau buka untuk lihat butiran.</span></li>
        <li><b>Isi butiran</b><span>Dalam troli, isi nama dan pilih ambil sendiri atau pos.</span></li>
        <li><b>Hantar di WhatsApp</b><span>Senarai pesanan sudah siap ditulis. Tekan hantar sahaja.</span></li>
        <li><b>Kami sahkan</b><span>Kami balas dengan stok, jumlah dan cara bayaran.</span></li></ol></section>
    <section><a class="promo" href="/app"><img src="/icons/icon-192.png" alt=""><p><b>Pasang EJ Shop di telefon</b><span>Buka kedai terus dari skrin utama, macam app.</span></p>${icon(I.next)}</a></section>`;
  $('#find').addEventListener('submit', e => {
    e.preventDefault();
    const q = new FormData(e.target).get('q').trim();
    go(`/kedai${q ? `?q=${encodeURIComponent(q)}` : ''}`);
  });
}

/* ---------- Semua produk / carian ---------- */

/** Jari sudah boleh menggeser sendiri; ini untuk tetikus: seret, atau pusing roda. */
function mouseSlide(el) {
  let from = null, moved = false;
  el.addEventListener('dragstart', e => e.preventDefault()); // pautan jangan diseret keluar
  el.addEventListener('pointerdown', e => {
    moved = false;
    if (e.pointerType === 'mouse' && e.button === 0 && el.scrollWidth > el.clientWidth) from = { x: e.clientX, left: el.scrollLeft, id: e.pointerId };
  });
  el.addEventListener('pointermove', e => {
    if (!from) return;
    if (!e.buttons) { from = null; return; }
    const d = e.clientX - from.x;
    if (!moved && Math.abs(d) < 6) return;
    if (!moved) { moved = true; el.setPointerCapture(from.id); }
    el.scrollLeft = from.left - d;
  });
  for (const t of ['pointerup', 'pointercancel']) el.addEventListener(t, () => { from = null; });
  // Selepas menyeret, jangan kira sebagai tekan kategori.
  el.addEventListener('click', e => { if (moved) { e.preventDefault(); e.stopPropagation(); moved = false; } }, true);
  el.addEventListener('wheel', e => {
    if (Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
    const was = el.scrollLeft;
    el.scrollLeft += e.deltaY;
    if (el.scrollLeft !== was) e.preventDefault(); // di hujung baris, halaman skrol seperti biasa
  }, { passive: false });
}

async function showShop(mine) {
  const params = new URLSearchParams(location.search);
  const state = { q: params.get('q') ?? '', kategori: Number(params.get('kategori')) || 0, susun: params.get('susun') ?? '', diskaun: params.get('diskaun') === '1' };
  topFind.q.value = state.q;
  const cs = await categories();
  if (mine !== turn) return;
  const current = cs.find(c => c.id === state.kategori);
  view.innerHTML = h`<h1>${current ? current.name : state.diskaun ? 'Sedang diskaun' : 'Semua produk'}</h1>
    <div class="bar">
      <div class="search">${icon(I.find)}<input id="q" type="search" placeholder="Cari produk" aria-label="Cari produk" value="${state.q}"></div>
      <select id="susun" aria-label="Susun">
        <option value="">Disyorkan</option><option value="baru" ${state.susun === 'baru' && h`selected`}>Terbaru</option>
        <option value="murah" ${state.susun === 'murah' && h`selected`}>Harga: rendah</option><option value="mahal" ${state.susun === 'mahal' && h`selected`}>Harga: tinggi</option></select>
    </div>
    <div class="chips"><a class="chip" href="/kedai" aria-current="${!current && !state.diskaun}"><i class="all">${icon(I.grid)}</i>Semua</a>
      <a class="chip" href="/kedai?diskaun=1" aria-current="${state.diskaun}"><i class="deal">%</i>Diskaun</a>
      ${cs.map(c => h`<a class="chip" href="/kedai?kategori=${c.id}" aria-current="${c.id === state.kategori}"><i><img src="${cover(c)}" alt="" draggable="false"></i><span>${c.name}</span></a>`)}</div>
    <p class="found" aria-live="polite"></p><div id="list">${skeleton(4)}</div>`;

  // Telefon: baris kategori digeser. Bawa pilihan semasa ke tengah dan pudarkan tepi yang masih ada sambungan.
  const chips = $('.chips', view);
  const on = $('[aria-current=true]', chips);
  if (on) chips.scrollLeft = on.offsetLeft - chips.offsetLeft - (chips.clientWidth - on.offsetWidth) / 2;
  const edges = () => {
    chips.classList.toggle('left', chips.scrollLeft > 4);
    chips.classList.toggle('right', chips.scrollLeft + chips.clientWidth < chips.scrollWidth - 4);
  };
  chips.addEventListener('scroll', edges, { passive: true });
  edges();
  mouseSlide(chips);

  const sort = { baru: 'new', murah: 'cheap', mahal: 'dear' };
  let n = 0;
  const load = async () => {
    const me = ++n;
    const qs = new URLSearchParams();
    if (state.q) qs.set('q', state.q);
    if (state.kategori) qs.set('kategori', state.kategori);
    if (state.susun) qs.set('susun', state.susun);
    if (state.diskaun) qs.set('diskaun', '1');
    history.replaceState(null, '', `/kedai${qs.toString() ? `?${qs}` : ''}`);
    const { products: raw } = await api(`products?q=${encodeURIComponent(state.q)}&category=${state.kategori}&sort=${sort[state.susun] ?? ''}&deal=${state.diskaun ? 1 : 0}&limit=200`);
    if (me !== n || mine !== turn) return;
    const products = grouped(raw);
    $('.found', view).textContent = `${products.length} produk${state.q ? ` untuk "${state.q}"` : ''}`;
    $('#list', view).innerHTML = products.length ? grid(products)
      : h`<p class="empty">Tiada produk sepadan.${(state.q || state.kategori || state.diskaun) ? h` <a href="/kedai">Lihat semua produk</a>` : ''}</p>`;
  };
  let timer;
  const q = $('#q', view);
  q.addEventListener('input', () => { state.q = q.value.trim(); clearTimeout(timer); timer = setTimeout(() => load().catch(ex => toast(ex.message)), 250); });
  $('#susun', view).addEventListener('change', e => { state.susun = e.target.value; load().catch(ex => toast(ex.message)); });
  if (params.has('cari')) q.focus();
  await load();
}

/* ---------- Kategori ---------- */

async function showCategories(mine) {
  const cs = await categories();
  if (mine !== turn) return;
  view.innerHTML = h`<h1>Kategori</h1>${cs.length
    ? catList(cs)
    : h`<p class="empty">Belum ada produk di kedai.</p>`}`;
}

/* ---------- Produk ---------- */

async function showProduct(mine, id) {
  let data;
  try { data = await api(`product?id=${id}`); } catch (ex) {
    if (ex.status !== 404) throw ex;
    if (mine === turn) view.innerHTML = h`<div class="empty"><h1>Produk ini tiada lagi</h1><p>Mungkin sudah habis dijual atau dikeluarkan dari kedai.</p><a class="btn main" href="/kedai">Lihat produk lain</a></div>`;
    return;
  }
  if (mine !== turn) return;
  const p = data.product;
  if (location.pathname !== link(p)) history.replaceState(null, '', link(p));
  document.title = `${p.name} | EJ Shop`;
  const [cls, label] = stock(p);
  const ask = `Salam EJ Shop, saya berminat dengan produk ini:\n${p.name}${sizeOf(p) && ` (${sizeOf(p)})`}\nHarga: ${rm(p.sell_price)}\n${location.origin}${link(p)}\n\nMasih ada stok?`;
  view.innerHTML = h`<nav class="crumb" aria-label="Lokasi"><a class="back" href="/kedai"><i>${icon(I.back)}</i>Kedai</a><a class="in" href="/kedai?kategori=${p.category_id}">${p.category}</a></nav>
    <div class="item">
      <div class="photo"><img src="${img(p)}" alt="${p.name}"></div>
      <div class="panel">
        <h1>${p.name}</h1>
        <div class="price"><strong>${rm(p.sell_price)}</strong>${off(p) > 0 && h`<s>${rm(p.original_price)}</s><span class="tag">Jimat ${rm(p.original_price - p.sell_price)}</span>`}</div>
        ${data.sizes.length > 0 && h`<div class="sizes"><b>Pilih saiz</b><div>${data.sizes.map(s => h`<a href="${link(s)}" aria-current="${s.id === p.id}" class="${s.quantity === 0 && 'none'}">${s.size}${s.quantity === 0 && h`<small>Habis</small>`}</a>`)}</div></div>`}
        <div class="facts">${sizeOf(p) && h`<span>${sizeOf(p)}</span>`}<span class="stk ${cls}">${label}</span></div>
        <div class="buy">
          ${p.quantity > 0 ? h`
            <div class="qty"><button type="button" data-step="-1" aria-label="Kurangkan">−</button>
              <input id="qty" type="number" inputmode="numeric" min="1" max="${p.quantity}" value="1" aria-label="Kuantiti">
              <button type="button" data-step="1" aria-label="Tambah">+</button></div>
            <div class="buybar"><button type="button" id="add">${icon(I.cart)}Tambah ke troli</button><button type="button" class="main" id="now">Beli sekarang</button></div>`
            : h`<p class="msg err">Produk ini sudah habis. Tanya kami jika ada stok baharu akan masuk.</p>`}
          <div class="row">
            ${shop.whatsapp ? h`<a class="btn wa" href="${waLink(ask)}" target="_blank" rel="noopener">${icon(I.wa)}Tanya kami</a>` : h`<span></span>`}
            <button type="button" id="share">${icon(I.share)}Kongsi</button></div>
        </div>
        <ul class="assure"><li>${icon(I.chat)}${shop.payment ? `Bayaran: ${shop.payment}` : 'Pesanan dan bayaran disahkan dalam WhatsApp'}</li><li>${icon(I.box)}Ambil sendiri${shop.postWest == null && shop.postEast == null ? ' atau pos' : `, atau pos ${[shop.postWest != null && `Semenanjung ${fee(shop.postWest)}`, shop.postEast != null && `Sabah/Sarawak ${fee(shop.postEast)}`].filter(Boolean).join(', ')}`}</li></ul>
        ${p.description && h`<div class="desc"><h2>Butiran produk</h2>${p.description}</div>`}
      </div>
    </div>
    ${data.related.length > 0 && h`<section><div class="head"><h2>Anda mungkin juga suka</h2></div>${grid(data.related)}</section>`}`;

  document.body.classList.toggle('has-bar', p.quantity > 0);
  const qty = $('#qty', view);
  const clamp = () => { qty.value = Math.min(p.quantity, Math.max(1, Math.round(Number(qty.value) || 1))); };
  view.querySelectorAll('[data-step]').forEach(b => b.addEventListener('click', () => { qty.value = Number(qty.value) + Number(b.dataset.step); clamp(); }));
  qty?.addEventListener('change', clamp);
  $('#add', view)?.addEventListener('click', () => { clamp(); addToCart(p, Number(qty.value)); });
  $('#now', view)?.addEventListener('click', () => {
    clamp();
    // Jika sudah ada dalam troli, jangan gandakan kuantiti: terus ke troli.
    if (!cart.some(l => l.id === p.id)) { cart.push({ id: p.id, qty: Number(qty.value) }); saveCart(); }
    go('/troli');
  });
  $('#share', view).addEventListener('click', async () => {
    const url = `${location.origin}${link(p)}`;
    try {
      if (navigator.share) await navigator.share({ title: p.name, text: `${p.name} - ${rm(p.sell_price)}`, url });
      else { await navigator.clipboard.writeText(url); toast('Pautan disalin'); }
    } catch { /* dibatalkan */ }
  });
}

/* ---------- Troli dan pesanan ---------- */

const fee = sen => sen === 0 ? 'percuma' : rm(sen);
const hasPost = () => shop.postWest != null || shop.postEast != null;
/** Kos pos dalam sen; null = belum ditetapkan, dimaklumkan dalam WhatsApp. */
const postFee = () => buyer.ship !== 'pos' ? 0 : buyer.area === 'timur' ? shop.postEast : shop.postWest;
const REGION = { barat: 'Semenanjung', timur: 'Sabah, Sarawak dan Labuan' };
function sums(goods) {
  const post = postFee();
  return h`${buyer.ship === 'pos' && h`<div class="sub"><span>Barang</span><span>${rm(goods)}</span></div>
    <div class="sub"><span>Pos${hasPost() && ` (${REGION[buyer.area]})`}</span><span>${post == null ? 'Dimaklumkan dalam WhatsApp' : post === 0 ? 'Percuma' : rm(post)}</span></div>`}
    <div class="total"><span>${post == null ? 'Jumlah belum termasuk pos' : 'Jumlah'}</span><strong>${rm(goods + (post ?? 0))}</strong></div>`;
}

// Satu kunci bagi satu pesanan: membetulkan borang mengemas kini pesanan yang sama, bukan membuat yang baharu.
let orderKey = null;
async function placeOrder(lines) {
  const send = () => {
    orderKey ??= crypto.randomUUID();
    return api('order', { ...buyer, key: orderKey, items: lines.map(x => ({ id: x.p.id, qty: x.qty })), goods: lines.reduce((s, x) => s + x.p.sell_price * x.qty, 0), post: postFee() });
  };
  try { return (await send()).id; } catch (ex) {
    if (ex.kind === 'closed') { orderKey = null; return (await send()).id; }
    if (ex.status === 409 || ex.status === 422) throw ex;
    return null; // pelayan bermasalah: pelanggan masih boleh memesan melalui WhatsApp
  }
}

let buyer = { name: '', phone: '', ship: 'ambil', area: 'barat', address: '', note: '' };

/** Ambil harga dan stok terkini; betulkan troli. Pulangkan senarai baris dan notis perubahan. */
async function freshCart() {
  if (!cart.length) return { lines: [], notes: [] };
  const { products } = await api(`products?ids=${cart.map(l => l.id).join(',')}`);
  const byId = new Map(products.map(p => [p.id, p]));
  const notes = [];
  const lines = [];
  for (const l of cart) {
    const p = byId.get(l.id);
    if (!p) { notes.push('Satu produk dalam troli sudah tiada di kedai dan telah dikeluarkan.'); continue; }
    if (p.quantity === 0) { notes.push(`${p.name} sudah habis dan telah dikeluarkan.`); continue; }
    if (l.qty > p.quantity) { notes.push(`${p.name}: stok tinggal ${p.quantity}, kuantiti dikurangkan.`); l.qty = p.quantity; }
    lines.push({ p, qty: l.qty });
  }
  cart = lines.map(x => ({ id: x.p.id, qty: x.qty }));
  saveCart();
  return { lines, notes };
}

async function showCart(mine, notes = null) {
  const fresh = await freshCart();
  if (mine !== turn) return;
  const all = [...(notes ?? []), ...fresh.notes];
  if (!fresh.lines.length) {
    view.innerHTML = h`<h1>Troli</h1>${all.map(n => h`<p class="msg warn">${n}</p>`)}
      <div class="empty"><p>Troli anda masih kosong.</p><a class="btn main" href="/kedai">Mula membeli</a></div>`;
    return;
  }
  const total = fresh.lines.reduce((s, x) => s + x.p.sell_price * x.qty, 0);
  view.innerHTML = h`<a class="back" href="/kedai"><i>${icon(I.back)}</i>Sambung membeli</a><h1>Troli</h1>${all.map(n => h`<p class="msg warn">${n}</p>`)}
    <div class="cartpage">
      <div>
        <ul class="lines">${fresh.lines.map(({ p, qty }) => h`<li class="line">
          <a href="${link(p)}"><img src="${img(p)}" alt=""></a>
          <div><b>${p.name}</b><small>${sizeOf(p) && `${sizeOf(p)} · `}${rm(p.sell_price)}${p.quantity <= LOW && ` · tinggal ${p.quantity}`}</small>
            <div class="ctl"><div class="qty"><button type="button" data-id="${p.id}" data-step="-1" aria-label="Kurangkan">−</button>
              <input type="number" value="${qty}" readonly aria-label="Kuantiti ${p.name}">
              <button type="button" data-id="${p.id}" data-step="1" aria-label="Tambah" ${qty >= p.quantity && h`disabled`}>+</button></div>
              <strong>${rm(p.sell_price * qty)}</strong>
              <button type="button" class="rm" data-remove="${p.id}">Buang</button></div></div></li>`)}</ul>
        <div id="sums" aria-live="polite">${sums(total)}</div>
        <button type="button" class="empty-cart" id="emptycart">Kosongkan troli</button>
        ${shop.payment && h`<p class="note">Cara bayaran: ${shop.payment}</p>`}
      </div>
      <form id="order" novalidate>
        <h2>Butiran pesanan</h2>
        <label for="bname">Nama</label><input id="bname" name="name" required maxlength="80" autocomplete="name" value="${buyer.name}">
        <label for="bphone">No. telefon</label><input id="bphone" name="phone" required maxlength="20" inputmode="tel" autocomplete="tel" value="${buyer.phone}">
        <label>Penghantaran</label>
        <div class="radio"><label><input type="radio" name="ship" value="ambil" ${buyer.ship === 'ambil' && h`checked`}>Ambil sendiri</label>
          <label><input type="radio" name="ship" value="pos" ${buyer.ship === 'pos' && h`checked`}>Pos</label></div>
        ${(shop.address || shop.hours) && h`<div id="pickup" class="pickup" ${buyer.ship === 'pos' && h`hidden`}><b>Tempat ambil barang</b>${shop.address && h`<span>${shop.address}</span>`}${shop.hours && h`<span>${shop.hours}</span>`}</div>`}
        <div id="addr" ${buyer.ship !== 'pos' && h`hidden`}>${hasPost() && h`<label for="barea">Kawasan</label><select id="barea" name="area">${Object.entries(REGION).map(([k, v]) => h`<option value="${k}" ${buyer.area === k && h`selected`}>${v}</option>`)}</select>`}<label for="baddr">Alamat penghantaran</label>
          <textarea id="baddr" name="address" rows="3" maxlength="400" autocomplete="street-address">${buyer.address}</textarea></div>
        <label for="bnote">Catatan <small>(pilihan)</small></label><textarea id="bnote" name="note" rows="2" maxlength="300">${buyer.note}</textarea>
        <p class="msg err" id="oerr" role="alert" hidden></p>
        ${shop.whatsapp ? h`<button class="btn wa wide" id="send">${icon(I.wa)}Hantar pesanan di WhatsApp</button><p class="note keep">Butiran ini disimpan oleh EJ Shop untuk mengurus pesanan anda sahaja.</p>`
          : h`<p class="msg warn">Kedai belum menetapkan nombor WhatsApp. Sila cuba sebentar lagi.</p>`}
      </form>
    </div>`;

  view.querySelectorAll('[data-step]').forEach(b => b.addEventListener('click', () => {
    const l = cart.find(x => x.id === Number(b.dataset.id));
    l.qty += Number(b.dataset.step);
    if (l.qty <= 0) cart = cart.filter(x => x !== l);
    saveCart();
    showCart(turn);
  }));
  view.querySelectorAll('[data-remove]').forEach(b => b.addEventListener('click', () => {
    cart = cart.filter(x => x.id !== Number(b.dataset.remove));
    saveCart();
    showCart(turn);
  }));
  $('#emptycart', view).addEventListener('click', () => {
    if (!confirm('Buang semua barang dari troli?')) return;
    cart = [];
    saveCart();
    showCart(turn);
  });
  const form = $('#order', view);
  form.addEventListener('input', () => {
    Object.assign(buyer, Object.fromEntries(new FormData(form)));
    $('#addr', form).hidden = buyer.ship !== 'pos';
    if ($('#pickup', form)) $('#pickup', form).hidden = buyer.ship === 'pos';
    $('#sums', view).innerHTML = sums(total);
  });
  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (!shop.whatsapp) return;
    Object.assign(buyer, Object.fromEntries(new FormData(form)));
    const err = $('#oerr', form);
    const problem = !buyer.name.trim() ? 'Sila isi nama anda.'
      : !/^[+\d][\d\s-]{7,18}$/.test(buyer.phone.trim()) ? 'Sila isi nombor telefon yang sah.'
      : buyer.ship === 'pos' && buyer.address.trim().length < 10 ? 'Sila isi alamat penghantaran penuh.' : '';
    err.textContent = problem;
    err.hidden = !problem;
    if (problem) return;
    const btn = $('#send', form);
    const mine = turn;
    btn.disabled = true;
    try {
      // Semak semula stok dan harga sebelum mesej dibina.
      const before = JSON.stringify(fresh.lines.map(x => [x.p.id, x.qty, x.p.sell_price]));
      const now = await freshCart();
      if (now.notes.length || JSON.stringify(now.lines.map(x => [x.p.id, x.qty, x.p.sell_price])) !== before) {
        return showCart(turn, [...now.notes, 'Stok atau harga baru berubah. Sila semak troli sekali lagi sebelum menghantar.']);
      }
      let no;
      try { no = await placeOrder(now.lines); } catch (ex) {
        if (ex.kind !== 'changed') throw ex;
        try { shop = await api(`config?t=${Date.now()}`); } catch { /* guna yang lama */ }
        return showCart(turn, [ex.message]);
      }
      if (mine === turn) showPlaced(now.lines, no);
    } catch (ex) {
      err.textContent = ex.message;
      err.hidden = false;
    } finally {
      btn.disabled = false;
    }
  });
}

/** Halaman selepas pesanan dihantar: resit dan langkah seterusnya. */
function showPlaced(lines, no) {
  const text = orderText(lines, no);
  const goods = lines.reduce((s, x) => s + x.p.sell_price * x.qty, 0);
  view.innerHTML = h`<div class="done">
    <div class="status">
      <i class="tick">${icon(I.tick)}</i>
      <h1>${no ? `Pesanan #${no} diterima.` : 'Pesanan anda sudah sedia.'}</h1>
      <p id="lead">${no ? `Terima kasih, ${buyer.name.trim()}. Tinggal satu langkah: hantar pesanan ini kepada kami di WhatsApp.` : 'Tekan butang di bawah untuk membuka WhatsApp, kemudian tekan Hantar.'}</p>
      <a class="btn wa wide" id="openwa" href="${waLink(text)}" target="_blank" rel="noopener">${icon(I.wa)}<span>Buka WhatsApp</span></a>
      <ol class="track"><li class="ok"><b>Pesanan dibuat</b></li><li id="step2"><b>Hantar di WhatsApp</b><span>Mesej sudah siap ditulis. Tekan hantar sahaja.</span></li>
        <li><b>Kami sahkan</b><span>Kami balas tentang stok, bayaran dan ${buyer.ship === 'pos' ? 'penghantaran' : 'masa ambil barang'}.</span></li></ol>
    </div>
    <div class="receipt">
      <div class="rhead"><span class="logo"><span>EJ</span>Shop</span>${no && h`<b>#${no}</b>`}</div>
      <ul>${lines.map(({ p, qty }) => h`<li><img src="${img(p)}" alt=""><div><b>${p.name}</b><small>${sizeOf(p) && `${sizeOf(p)} · `}${qty} × ${rm(p.sell_price)}</small></div><strong>${rm(p.sell_price * qty)}</strong></li>`)}</ul>
      <div class="cut"></div>
      ${sums(goods)}
      <dl><div><dt>Penghantaran</dt><dd>${buyer.ship === 'pos' ? `Pos ke ${buyer.address.trim()}` : `Ambil sendiri${shop.address ? ` di ${shop.address}` : ''}`}</dd></div>
        <div><dt>Nama</dt><dd>${buyer.name.trim()}</dd></div><div><dt>Telefon</dt><dd>${buyer.phone.trim()}</dd></div>
        ${shop.payment && h`<div><dt>Bayaran</dt><dd>${shop.payment}</dd></div>`}
        ${buyer.note.trim() && h`<div><dt>Catatan</dt><dd>${buyer.note.trim()}</dd></div>`}</dl>
      <details><summary>Lihat mesej WhatsApp</summary><pre>${text}</pre></details>
    </div>
    <div class="after"><a class="btn" id="edit" href="/troli">Ubah pesanan</a><a class="btn" href="/kedai">Kembali ke kedai</a></div></div>`;
  scrollTo(0, 0);
  $('#openwa', view).addEventListener('click', () => {
    orderKey = null; // selepas ini, pesanan seterusnya ialah pesanan baharu
    if (!no) return; // tidak direkod di kedai: simpan troli sehingga pelanggan pasti sudah menghantar
    cart = [];
    saveCart();
    $('#edit', view).hidden = true;
    $('#lead', view).textContent = 'Sudah tekan hantar di WhatsApp? Kalau sudah, tunggu balasan kami. Kalau belum, buka semula di bawah.';
    $('#openwa span', view).textContent = 'Buka WhatsApp semula';
  });
}

function orderText(lines, no) {
  const post = postFee();
  const total = lines.reduce((s, x) => s + x.p.sell_price * x.qty, 0);
  const items = lines.map((x, i) => `${i + 1}. ${x.p.name}${sizeOf(x.p) && ` (${sizeOf(x.p)})`} [kod ${x.p.id}]\n   ${x.qty} x ${rm(x.p.sell_price)} = ${rm(x.p.sell_price * x.qty)}`);
  return [
    'Salam EJ Shop, saya ingin membuat pesanan:', ...(no ? [`No. pesanan: #${no}`] : []), '',
    ...items, '',
    ...(buyer.ship === 'pos' ? [`Barang: ${rm(total)}`, `Pos: ${post == null ? 'belum dikira' : post === 0 ? 'Percuma' : rm(post)}`] : []),
    `Jumlah: ${rm(total + (post ?? 0))}${post == null ? ' (belum termasuk pos)' : ''}`,
    `Penghantaran: ${buyer.ship === 'pos' ? `Pos${hasPost() ? ` (${REGION[buyer.area]})` : ''}` : 'Ambil sendiri'}`,
    `Nama: ${buyer.name.trim()}`,
    `Telefon: ${buyer.phone.trim()}`,
    ...(buyer.ship === 'pos' ? [`Alamat: ${buyer.address.trim()}`] : []),
    ...(buyer.note.trim() ? [`Catatan: ${buyer.note.trim()}`] : []),
  ].join('\n');
}

/* ---------- Pasang app ---------- */

let installPrompt = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installPrompt = e; if (location.pathname === '/app') showInstall(); });

function showInstall() {
  const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  view.innerHTML = h`<h1>Pasang EJ Shop di telefon</h1>
    ${installed ? h`<p class="msg ok">Anda sedang menggunakan app EJ Shop. Terima kasih!</p>`
      : h`<p class="note">Tidak perlu muat turun dari App Store atau Play Store. Sekali pasang, tekan ikon EJ Shop di skrin utama untuk terus masuk ke kedai.</p>`}
    ${installPrompt && !installed && h`<p><button class="main wide" id="install">Pasang sekarang</button></p>`}
    <div class="how">
      <div><h2>iPhone (Safari)</h2><ol><li>Buka laman ini dalam Safari.</li><li>Tekan butang Kongsi (petak dengan anak panah ke atas).</li>
        <li>Pilih "Add to Home Screen" (Tambah ke Skrin Utama).</li><li>Tekan "Add".</li></ol></div>
      <div><h2>Android (Chrome)</h2><ol><li>Buka laman ini dalam Chrome.</li><li>Tekan menu ⋮ di penjuru kanan atas.</li>
        <li>Pilih "Install app" atau "Add to Home screen".</li><li>Tekan "Install".</li></ol></div>
    </div>`;
  $('#install', view)?.addEventListener('click', async () => {
    installPrompt.prompt();
    await installPrompt.userChoice;
    installPrompt = null;
    showInstall();
  });
}

/* ---------- Mula ---------- */

(async () => {
  saveCart();
  try { shop = await api('config'); } catch { /* butang WhatsApp disembunyikan */ }
  if (shop.whatsapp) document.querySelectorAll('[data-wa]').forEach(a => { a.href = `https://wa.me/${shop.whatsapp}`; a.hidden = false; });
  if (shop.address || shop.hours) {
    $('#visit').innerHTML = h`<b>Ambil sendiri di</b>${shop.address && h`<span>${shop.address}</span>`}${shop.hours && h`<span>${shop.hours}</span>`}`;
    $('#visit').hidden = false;
  }
  await route();
  if (location.hash) toHash(location.hash);
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
})();
