'use strict';

const $ = (sel, root = document) => root.querySelector(sel);
const view = $('#view');
const UNITS = ['Saiz pakaian', 'Saiz kasut', 'mm', 'cm', 'm', 'inci', 'kaki', 'g', 'kg', 'ml', 'liter', 'keping', 'pek', 'set'];

let app = { user: null, categories: [], lowStock: 5 };
// Borang rekod dikekalkan semasa staff bertukar skrin.
let draft = emptyDraft();

function emptyDraft() {
  return { blob: null, url: '', name: '', category_id: '', quantity: '1', size: '', unit: '', cost_price: '', sell_price: '', original_price: '', show_in_shop: '', description: '', busy: false, error: '' };
}

/* ---------- Bantuan ---------- */

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
class Html extends String {}
/** Templat HTML yang sentiasa escape nilai, kecuali hasil h`` yang lain. */
function h(parts, ...vals) {
  const one = v => v instanceof Html ? v : v === false || v == null ? '' : esc(v);
  return new Html(parts.reduce((out, p, i) => out + p + (i < vals.length ? (Array.isArray(vals[i]) ? vals[i].map(one).join('') : one(vals[i])) : ''), ''));
}

function toast(text) {
  const t = $('#toast');
  t.textContent = text;
  t.classList.add('on');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove('on'), 3200);
}

async function api(action, body) {
  const opts = { headers: {} };
  if (body) {
    opts.method = 'POST';
    opts.headers['X-EJ'] = '1';
    if (!(body instanceof FormData)) opts.headers['Content-Type'] = 'application/json';
    opts.body = body instanceof FormData ? body : JSON.stringify(body);
  }
  let res, data;
  try {
    res = await fetch(`api/${action}`, opts);
  } catch {
    throw new Error('Tiada sambungan ke pelayan. Semak internet dan cuba lagi.');
  }
  try {
    data = await res.json();
  } catch {
    throw new Error('Pelayan tidak memberi jawapan yang betul. Sila cuba lagi.');
  }
  if (res.status === 401 && action !== 'login') {
    await refresh();
    route();
  }
  if (!res.ok) throw Object.assign(new Error(data.error), { data });
  return data;
}

async function refresh() { app = await api('state'); showWaiting(); }

function showWaiting() {
  const b = $('#waiting');
  b.hidden = !app.newOrders;
  b.textContent = app.newOrders > 99 ? '99+' : app.newOrders;
  b.setAttribute('aria-label', `${app.newOrders} pesanan baharu`);
}

/** Pasang penghantaran borang: kunci butang, papar ralat dalam borang. */
function onSubmit(form, work) {
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const btn = $('button.main, button[type=submit]', form);
    const err = $('.err', form);
    err.hidden = true;
    btn.disabled = true;
    try {
      await work(Object.fromEntries(new FormData(form)));
    } catch (ex) {
      err.textContent = ex.message;
      err.hidden = false;
      err.scrollIntoView({ block: 'nearest' });
    } finally {
      btn.disabled = false;
    }
  });
}

/** Tindakan butang di luar borang. */
async function act(btn, work) {
  btn.disabled = true;
  try { await work(); } catch (ex) { toast(ex.message); } finally { btn.disabled = false; }
}

const errBox = h`<p class="msg err" role="alert" hidden></p>`;

const when = iso => new Date(iso).toLocaleString('ms-MY', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
const num = n => Number(n).toLocaleString('ms-MY');
const signed = n => (n > 0 ? '+' : '−') + num(Math.abs(n));
const sizeOf = p => `${p.size} ${p.unit}`.trim();
/** Harga dari server dalam sen (nombor); dalam borang draf ialah teks RM. */
const priceInput = v => typeof v === 'number' ? (v / 100).toFixed(2) : (v ?? '');
const rm = sen => sen == null ? 'Belum diisi' : 'RM ' + (sen / 100).toLocaleString('ms-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const photoOf = p => `api/image?id=${p.id}`;
const isLow = p => p.quantity <= app.lowStock;

/* ---------- Ikon ---------- */

const icon = d => h`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const PERSON = 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4 21c0-4 3.5-6 8-6s8 2 8 6';
const EYE = 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6';
const KEY = 'M14 10a4 4 0 1 0-3.5 4L9 15.500V18H6.500v2.500H3V17l6.500-6.500A4 4 0 0 0 14 10M15.500 8.500h.01';
const FIND = 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14M16.200 16.200 21 21';
const BOX = 'M12 3l8 4.500v9L12 21l-8-4.500v-9zM4 7.500l8 4.500 8-4.500M12 12v9M8 5.200l8 4.600';
const BASKET = 'M3 9h18l-1.800 9.400a2 2 0 0 1-2 1.600H6.800a2 2 0 0 1-2-1.600zM8 9l2.500-5M16 9l-2.500-5';
const SPARK = 'M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.500 2.500M15.500 15.500 18 18M18 6l-2.500 2.500M8.500 15.500 6 18';
const ALERT = 'M12 3 2 20h20zM12 10v4M12 17h.01';

/* ---------- Medan dikongsi ---------- */

/** Medan kata laluan dengan butang mata untuk melihatnya. */
function passwordField(id, isNew) {
  return h`<div class="field">
    <input id="${id}" name="password" type="password" required placeholder="Kata laluan" autocomplete="${isNew ? 'new-password' : 'current-password'}" ${isNew && h`minlength="8"`}>
    <button type="button" data-eye aria-label="Lihat kata laluan" aria-pressed="false">${icon(EYE)}</button></div>`;
}

view.addEventListener('click', e => {
  const eye = e.target.closest('[data-eye]');
  if (!eye) return;
  const input = $('input', eye.parentNode);
  const show = input.type === 'password';
  input.type = show ? 'text' : 'password';
  eye.setAttribute('aria-pressed', show);
});

/** Nama, kategori, kuantiti, saiz dan penerangan: sama untuk rekod baharu dan kemas kini. */
function productFields(v, minQty) {
  const listed = app.categories.some(c => String(c.id) === String(v.category_id));
  const cats = v.category_id && !listed && v.category ? [{ id: v.category_id, name: v.category }, ...app.categories] : app.categories;
  const units = v.unit && !UNITS.includes(v.unit) ? [v.unit, ...UNITS] : UNITS;
  return h`
    <label for="name">Nama produk</label>
    <input id="name" name="name" required maxlength="200" autocomplete="off" placeholder="cth. Baju T-shirt Kolar Bulat" value="${v.name}">
    <label for="category_id">Kategori</label>
    <select id="category_id" name="category_id" required><option value="">Pilih kategori</option>
      ${cats.map(c => h`<option value="${c.id}" ${String(c.id) === String(v.category_id) && h`selected`}>${c.name}</option>`)}</select>
    <label for="quantity">Kuantiti</label>
    <div class="qty">
      <button type="button" data-step="-1" aria-label="Kurangkan kuantiti">−</button>
      <input id="quantity" name="quantity" type="number" inputmode="numeric" min="${minQty}" max="1000000" step="1" required value="${v.quantity}">
      <button type="button" data-step="1" aria-label="Tambah kuantiti">+</button>
    </div>
    <div class="row">
      <div><label for="size">Saiz / ukuran <small>(jika ada)</small></label>
        <input id="size" name="size" maxlength="60" autocomplete="off" placeholder="cth. Large" value="${v.size}"></div>
      <div><label for="unit">Jenis</label>
        <select id="unit" name="unit"><option value="">Tiada</option>
          ${units.map(u => h`<option ${u === v.unit && h`selected`}>${u}</option>`)}</select></div>
    </div>
    <div class="row">
      <div><label for="cost_price">Harga kos <small>(RM)</small></label>
        <input id="cost_price" name="cost_price" inputmode="decimal" autocomplete="off" maxlength="12" placeholder="0.00" value="${priceInput(v.cost_price)}"></div>
      <div><label for="sell_price">Harga jual <small>(RM)</small></label>
        <input id="sell_price" name="sell_price" inputmode="decimal" autocomplete="off" maxlength="12" placeholder="0.00" value="${priceInput(v.sell_price)}"></div>
    </div>
    <label for="original_price">Harga asal <small>(sebelum diskaun, jika ada)</small></label>
    <input id="original_price" name="original_price" inputmode="decimal" autocomplete="off" maxlength="12" placeholder="Kosongkan jika tiada diskaun" value="${priceInput(v.original_price)}">
    ${app.user?.role === 'admin' && h`<label class="check"><input type="checkbox" name="show_in_shop" value="1" ${(v.show_in_shop === 1 || v.show_in_shop === '1') && h`checked`}>
      <span>Papar di kedai online<small>Pelanggan boleh melihat dan memesan produk ini</small></span></label>`}
    <label for="description">Penerangan <small>(pilihan)</small></label>
    <textarea id="description" name="description" rows="3" maxlength="2000">${v.description}</textarea>`;
}

function wireSteps(root) {
  root.querySelectorAll('[data-step]').forEach(b => b.addEventListener('click', () => {
    const input = $('#quantity', root);
    input.value = Math.max(Number(input.min), (parseInt(input.value, 10) || 0) + Number(b.dataset.step));
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }));
}

/* ---------- Log masuk ---------- */

function showLogin() {
  view.innerHTML = h`<div class="auth"><h1>Selamat kembali!</h1>
    <p class="note">Log masuk untuk merekod produk</p>
    <form>
      <label for="username">Nama pengguna</label>
      <div class="field"><input id="username" name="username" required placeholder="Nama pengguna" autocomplete="username" autocapitalize="none" spellcheck="false">${icon(PERSON)}</div>
      <label for="password">Kata laluan</label>
      ${passwordField('password', false)}
      ${errBox}<button class="main">Log masuk</button>
    </form>
    <p class="help">Belum ada akaun atau terlupa kata laluan? <b>Hubungi admin kedai</b></p></div>`;
  onSubmit($('form', view), async f => {
    await api('login', f);
    await refresh();
    draft = emptyDraft();
    search = '';
    go(app.user.role === 'admin' ? 'dashboard' : 'scan');
  });
}

function showSetup() {
  view.innerHTML = h`<div class="auth"><h1>Cipta akaun admin</h1>
    <p class="note">Dibuat sekali sahaja. Nama pengguna untuk log masuk ialah <b>admin</b>.</p>
    <form>
      <input type="hidden" name="username" value="admin" autocomplete="username">
      <label for="name">Nama anda</label><div class="field"><input id="name" name="name" required maxlength="80" placeholder="Nama penuh" autocomplete="name">${icon(PERSON)}</div>
      <label for="password">Kata laluan <small>(sekurang-kurangnya 8 aksara)</small></label>
      ${passwordField('password', true)}
      ${errBox}<button class="main">Cipta akaun</button>
    </form></div>`;
  onSubmit($('form', view), async f => {
    await api('setup', f);
    await refresh();
    go('settings');
  });
}

/* ---------- Rekod produk baharu ---------- */

/** Kecilkan gambar dalam telefon: muat naik lebih laju, dan lokasi GPS dalam fail asal turut dibuang. */
async function shrink(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * scale);
    c.height = Math.round(img.naturalHeight * scale);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.85));
    if (!blob) throw new Error();
    return blob;
  } catch {
    throw new Error('Gambar ini tidak dapat dibuka. Pilih gambar JPEG atau PNG.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function pick(input) {
  const file = input.files[0];
  input.value = '';
  if (!file) return;
  try {
    const blob = await shrink(file);
    URL.revokeObjectURL(draft.url);
    Object.assign(draft, { blob, url: URL.createObjectURL(blob), error: '' });
  } catch (ex) {
    draft.error = ex.message;
  }
  if (page() === 'scan') showScan();
}

function showScan() {
  if (!app.categories.length) {
    view.innerHTML = h`<h1>Kategori belum diisi</h1>
      <p>Setiap produk perlu diletakkan dalam satu kategori EJ Shop. Senarai kategori masih kosong.</p>
      ${app.user.role === 'admin' ? h`<a class="btn" href="#settings">Isi senarai kategori</a>` : h`<p>Sila minta admin mengisinya.</p>`}`;
    return;
  }
  const d = draft;
  view.innerHTML = h`<h1>Rekod produk</h1>
    <form novalidate>
      <div class="photo ${d.url && 'has'}">${d.url
        ? h`<img src="${d.url}" alt="Gambar produk yang dipilih">`
        : h`<div>${icon('M3 8a2 2 0 0 1 2-2h2.500l1.500-2h6l1.500 2H19a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8')}Ambil gambar produk</div>`}</div>
      <div class="row">
        <button type="button" data-pick="cam">${d.url ? 'Ambil semula' : 'Ambil gambar'}</button>
        <button type="button" data-pick="gal">Pilih dari galeri</button>
      </div>
      <input id="cam" type="file" accept="image/*" capture="environment" hidden>
      <input id="gal" type="file" accept="image/*" hidden>
      ${productFields(d, 1)}
      <p class="msg err" role="alert" ${!d.error && h`hidden`}>${d.error}</p>
      <section id="dup" hidden></section>
      <button class="main">${d.busy ? 'Menyimpan…' : 'Simpan ke inventori'}</button>
    </form>`;
  const form = $('form', view);
  form.querySelectorAll('input, select, textarea, button').forEach(el => { el.disabled = d.busy; });
  form.addEventListener('input', e => {
    if (e.target.name) d[e.target.name] = e.target.type === 'checkbox' ? (e.target.checked ? '1' : '') : e.target.value;
    $('#dup', form).hidden = true;
  });
  wireSteps(form);
  form.querySelectorAll('[data-pick]').forEach(b => b.addEventListener('click', () => $(`#${b.dataset.pick}`, form).click()));
  ['#cam', '#gal'].forEach(id => $(id, form).addEventListener('change', e => pick(e.target)));
  form.addEventListener('submit', e => {
    e.preventDefault();
    if (!d.blob) {
      d.error = 'Ambil atau pilih gambar produk dahulu.';
      showScan();
      $('.err', view).scrollIntoView({ block: 'center' });
    } else if (form.reportValidity()) {
      saveNew(false);
    }
  });
}

async function saveNew(confirmed) {
  const d = draft;
  if (d.busy) return;
  const body = new FormData();
  body.append('image', d.blob, 'produk.jpg');
  for (const k of ['name', 'category_id', 'quantity', 'size', 'unit', 'cost_price', 'sell_price', 'original_price', 'show_in_shop', 'description']) body.append(k, d[k]);
  if (confirmed) body.append('confirmed_new', '1');
  Object.assign(d, { busy: true, error: '' });
  if (page() === 'scan') showScan();
  try {
    await api('add', body);
    done(`${d.name} disimpan ke inventori`);
  } catch (ex) {
    d.busy = false;
    if (page() !== 'scan' || !app.user) return toast(ex.message);
    const dup = ex.data?.kind === 'duplicate';
    if (!dup) d.error = ex.message;
    showScan();
    if (dup) return showDuplicates($('#dup', view), ex.data.duplicates);
    $('.err', view).scrollIntoView({ block: 'center' });
  }
}

/** Selesai: kosongkan borang supaya produk seterusnya boleh terus direkod. */
function done(msg) {
  URL.revokeObjectURL(draft.url);
  draft = emptyDraft();
  toast(msg);
  if (page() === 'scan') { showScan(); scrollTo(0, 0); }
}

/** Produk serupa sudah ada: staff pilih tambah stok atau simpan sebagai produk baharu. */
function showDuplicates(box, list) {
  const qty = draft.quantity;
  box.innerHTML = h`<h2>Produk ini mungkin sudah ada</h2>
    <p>Bandingkan gambar. Jika sama, tambah kepada stok sedia ada supaya rekod tidak berulang.</p>
    ${list.map(d => h`<div class="twin"><img src="${photoOf(d)}" alt="Gambar ${d.name}">
      <div><b>${d.name}</b><small>${d.category}${sizeOf(d) && ` · ${sizeOf(d)}`}</small><small>Stok sekarang: ${num(d.quantity)} unit</small></div>
      <button type="button" data-into="${d.id}">Sama, tambah ${num(qty)} unit</button></div>`)}
    <button type="button" id="isnew" class="wide">Bukan produk sama, simpan baharu</button>`;
  box.hidden = false;
  box.scrollIntoView({ block: 'start' });
  box.querySelectorAll('[data-into]').forEach(b => b.addEventListener('click', () => act(b, async () => {
    await api('merge', { into: Number(b.dataset.into), quantity: qty });
    done(`${num(qty)} unit ditambah kepada stok`);
  })));
  $('#isnew', box).addEventListener('click', () => saveNew(true));
}

/* ---------- Butiran produk ---------- */

async function showItem(id) {
  const { product: p, log } = await api(`product?id=${id}`);
  if (page() !== `item-${id}`) return;
  if (!p.can_edit) return showReadOnly(p, log);

  view.innerHTML = h`<a class="back" href="#records">‹ Inventori</a><h1>${p.name}</h1>
    <div class="photo"><img src="${photoOf(p)}" alt="Gambar produk"></div>
    <p class="note">Direkod oleh ${p.staff}, ${when(p.created_at)}</p>
    ${isLow(p) && h`<p class="msg warn">${p.quantity === 0 ? 'Stok sudah habis.' : `Stok rendah: tinggal ${num(p.quantity)} unit.`}</p>`}
    <form>
      ${productFields(p, 0)}
      ${errBox}
      <button class="main">Simpan perubahan</button>
      ${app.user.role === 'admin' && h`<button type="button" class="bad wide" id="del">Padam daripada inventori</button>`}
    </form>
    ${stockLog(log)}`;

  const form = $('form', view);
  wireSteps(form);
  onSubmit(form, async f => {
    await api('save', { ...f, id, was: p.quantity });
    toast('Perubahan disimpan');
    go('records');
  });
  $('#del', form)?.addEventListener('click', e => {
    if (confirm('Padam produk ini bersama gambarnya? Tindakan ini tidak boleh dibatalkan.')) {
      act(e.target, async () => {
        await api('delete', { id });
        toast('Produk dipadam');
        go('records');
      });
    }
  });
}

function stockLog(log) {
  return h`<h2>Pergerakan stok</h2><ul class="list">${log.map(l => h`<li class="item">
    <div><b>${l.note}</b><small>${l.staff}, ${when(l.at)}</small></div><span class="delta">${signed(l.change)}</span></li>`)}</ul>`;
}

function showReadOnly(p, log) {
  view.innerHTML = h`<a class="back" href="#records">‹ Inventori</a><h1>${p.name}</h1>
    <div class="photo"><img src="${photoOf(p)}" alt="Gambar produk"></div>
    <dl><dt>Kategori</dt><dd>${p.category}</dd>
      <dt>Saiz / ukuran</dt><dd>${sizeOf(p) || 'Tiada'}</dd>
      <dt>Stok</dt><dd>${num(p.quantity)} unit${isLow(p) && h` <span class="pill">${p.quantity === 0 ? 'Habis' : 'Rendah'}</span>`}</dd>
      <dt>Harga kos</dt><dd>${rm(p.cost_price)}</dd>
      <dt>Harga jual</dt><dd>${rm(p.sell_price)}${p.original_price != null && ` (asal ${rm(p.original_price)})`}</dd>
      <dt>Kedai online</dt><dd>${p.show_in_shop ? 'Dipaparkan' : 'Tidak dipaparkan'}</dd>
      <dt>Penerangan</dt><dd>${p.description || 'Tiada'}</dd>
      <dt>Direkod oleh</dt><dd>${p.staff}, ${when(p.created_at)}</dd></dl>
    <p class="note" style="margin-top:16px">Hanya admin atau staff yang merekod produk ini boleh mengubahnya.</p>
    ${stockLog(log)}`;
}

/* ---------- Inventori ---------- */

let search = '';
let lowOnly = false;

async function showRecords() {
  view.innerHTML = h`<h1>Inventori</h1>
    <div class="field"><input id="search" type="search" aria-label="Cari inventori" placeholder="Cari nama atau kategori" value="${search}">${icon(FIND)}</div>
    <div class="seg" role="group" aria-label="Tapis">
      <button type="button" data-low="0" aria-pressed="${!lowOnly}">Semua</button>
      <button type="button" data-low="1" aria-pressed="${lowOnly}">Stok rendah</button></div>
    <ul class="list"><li class="note">Memuatkan…</li></ul>`;
  const list = $('.list', view);
  let turn = 0;
  const load = async () => {
    const mine = ++turn;
    const { products } = await api(`products?q=${encodeURIComponent(search)}&low=${lowOnly ? 1 : 0}`);
    if (mine !== turn) return;
    list.innerHTML = products.length ? h`${products.map(p => h`<li><a class="item" href="#item-${p.id}">
        <img src="${photoOf(p)}" alt="" loading="lazy">
        <div><b>${p.name}</b><small>${p.category}${sizeOf(p) && ` · ${sizeOf(p)}`}${p.sell_price != null && ` · ${rm(p.sell_price)}`}${p.show_in_shop === 1 && (p.sell_price != null ? ' · Di kedai' : ' · Isi harga jual untuk ke kedai')}</small>
          ${isLow(p) && h`<span class="pill">${p.quantity === 0 ? 'Habis' : 'Stok rendah'}</span>`}</div>
        <span class="stock"><b>${num(p.quantity)}</b>unit</span></a></li>`)}`
      : h`<li class="note" style="padding:16px 0">${search || lowOnly ? 'Tiada produk sepadan.' : 'Inventori masih kosong. Rekod produk pertama anda.'}</li>`;
  };
  let timer;
  $('#search', view).addEventListener('input', e => {
    search = e.target.value;
    clearTimeout(timer);
    timer = setTimeout(() => load().catch(ex => toast(ex.message)), 250);
  });
  view.querySelectorAll('[data-low]').forEach(b => b.addEventListener('click', () => {
    lowOnly = b.dataset.low === '1';
    view.querySelectorAll('[data-low]').forEach(x => x.setAttribute('aria-pressed', x === b));
    load().catch(ex => toast(ex.message));
  }));
  await load();
}

/* ---------- Dashboard ---------- */

function tile(path, value, label, note, bad = false) {
  return h`<div class="tile ${bad && 'bad'}">${icon(path)}<b>${num(value)}</b><span>${label}</span><small>${note}</small></div>`;
}

async function showDashboard() {
  const d = await api('dashboard');
  if (page() !== 'dashboard') return;
  app.lowStock = d.low_stock;
  const top = Math.max(1, ...d.categories.map(c => c.stock));
  view.innerHTML = h`<div class="head"><h1>Dashboard</h1><a class="btn" href="#scan">+ Rekod produk</a></div>
    ${app.newOrders > 0 && h`<a class="waiting" href="#orders"><b>${num(app.newOrders)} pesanan baharu</b><span>Lihat pesanan ›</span></a>`}
    <div class="tiles">
      ${tile(BOX, d.products, 'Produk', d.categories.length ? `dalam ${num(d.categories.length)} kategori` : 'Belum ada produk')}
      ${tile(BASKET, d.stock, 'Unit stok', d.net_week ? `${signed(d.net_week)} dalam 7 hari` : 'Tiada perubahan 7 hari')}
      ${tile(SPARK, d.new_products, 'Produk baharu', '7 hari lepas')}
      ${tile(ALERT, d.low, 'Stok rendah', `${num(d.low_stock)} unit atau kurang`, d.low > 0)}
    </div>
    <div class="cards">
      <section class="card">
        <div class="head"><h2>Stok rendah</h2>${d.low > 0 && h`<a href="#records" data-go-low>Lihat semua ${num(d.low)}</a>`}</div>
        ${d.low_list.length ? h`<ul class="list">${d.low_list.map(p => h`<li><a class="item" href="#item-${p.id}">
            <div><b>${p.name}</b><small>${p.category}${sizeOf(p) && ` · ${sizeOf(p)}`}</small></div>
            <span class="stock low"><b>${num(p.quantity)}</b>${p.quantity === 0 ? 'habis' : 'unit'}</span></a></li>`)}</ul>`
          : h`<p class="note">Semua produk mempunyai stok yang mencukupi.</p>`}
      </section>
      <section class="card">
        <div class="head"><h2>Stok ikut kategori</h2></div>
        ${d.categories.length ? h`<ul class="bars">${d.categories.map(c => h`<li><button type="button" data-cat="${c.name}" aria-label="Lihat ${c.name}: ${c.stock} unit, ${c.products} produk">
            <span>${c.name}</span><span><b>${num(c.stock)}</b> unit · ${num(c.products)} produk</span><i style="width:${Math.max(1, c.stock / top * 100)}%"></i></button></li>`)}</ul>`
          : h`<p class="note">Belum ada stok. Produk yang direkod akan muncul di sini.</p>`}
      </section>
      <section class="card">
        <div class="head"><h2>Aktiviti terkini</h2></div>
        ${d.recent.length ? h`<ul class="list">${d.recent.map(l => h`<li><a class="item" href="#item-${l.id}">
            <div><b>${l.name}</b><small>${l.note} · ${l.staff} · ${when(l.at)}</small></div>
            <span class="delta">${signed(l.change)}</span></a></li>`)}</ul>`
          : h`<p class="note">Belum ada aktiviti.</p>`}
      </section>
    </div>`;

  view.querySelector('[data-go-low]')?.addEventListener('click', () => { search = ''; lowOnly = true; });
  view.querySelectorAll('[data-cat]').forEach(b => b.addEventListener('click', () => { search = b.dataset.cat; lowOnly = false; go('records'); }));
}

/* ---------- Pesanan ---------- */

let orderTab = 'baru';
const TABS = { baru: 'Baharu', sah: 'Disahkan', batal: 'Dibatalkan' };
const AREA = { barat: 'Semenanjung', timur: 'Sabah, Sarawak dan Labuan' };

function orderWa(o) {
  let n = o.phone.replace(/\D/g, '');
  if (n.startsWith('0')) n = `6${n}`;
  return `https://wa.me/${n}?text=${encodeURIComponent(`Salam ${o.name}, ini EJ Shop tentang pesanan #${o.id}.`)}`;
}

function orderCard(o) {
  const admin = app.user.role === 'admin';
  return h`<li class="card order">
    <div class="head"><h2>#${o.id} · ${o.name}</h2><strong>${rm(o.goods + (o.post ?? 0))}</strong></div>
    <p class="note">${when(o.created_at)} · ${o.phone}</p>
    <ul class="lines">${o.items.map(i => h`<li><span>${i.qty} × ${i.name}${i.size && ` (${i.size})`}${o.status === 'baru' && (i.stock == null || i.stock < i.qty) && h` <em>${i.stock == null ? 'Produk dipadam' : `Stok tinggal ${i.stock}`}</em>`}</span><span>${rm(i.price * i.qty)}</span></li>`)}
      ${o.ship === 'pos' && h`<li><span>Pos${o.area && ` (${AREA[o.area]})`}</span><span>${o.post == null ? 'Belum dikira' : rm(o.post)}</span></li>`}</ul>
    <p>${o.ship === 'pos' ? h`<b>Pos ke:</b> ${o.address}` : h`<b>Ambil sendiri</b>`}</p>
    ${o.note && h`<p><b>Catatan:</b> ${o.note}</p>`}
    ${o.status !== 'baru' && h`<p class="note">${TABS[o.status]} oleh ${o.staff}, ${when(o.decided_at)}</p>`}
    <div class="do"><a class="btn plain" href="${orderWa(o)}" target="_blank" rel="noopener">WhatsApp</a>
      ${admin && o.status === 'baru' && h`<button data-do="cancel" data-id="${o.id}">Batal</button><button class="go" data-do="confirm" data-id="${o.id}">Sahkan</button>`}
      ${admin && o.status === 'sah' && h`<button data-do="cancel" data-id="${o.id}" data-back="1">Batal dan pulangkan stok</button>`}
      ${admin && o.status !== 'baru' && h`<button class="bad" data-do="delete" data-id="${o.id}">Padam rekod</button>`}</div></li>`;
}

async function showOrders() {
  const { orders, waiting } = await api(`orders?status=${orderTab}`);
  if (page() !== 'orders') return;
  app.newOrders = waiting;
  showWaiting();
  view.innerHTML = h`<h1>Pesanan</h1>
    <div class="seg" role="group" aria-label="Status pesanan">${Object.entries(TABS).map(([k, v]) => h`<button type="button" data-tab="${k}" aria-pressed="${k === orderTab}">${v}${k === 'baru' && waiting > 0 && ` (${waiting})`}</button>`)}</div>
    ${orderTab === 'baru' && orders.length > 0 && h`<p class="note" style="margin-top:14px">Stok hanya ditolak selepas ${app.user.role === 'admin' ? 'anda' : 'admin'} menekan Sahkan.</p>`}
    <ul class="orders">${orders.length ? orders.map(orderCard) : h`<li class="note">${{ baru: 'Tiada pesanan baharu.', sah: 'Belum ada pesanan yang disahkan.', batal: 'Tiada pesanan dibatalkan.' }[orderTab]}</li>`}</ul>`;
  view.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => act(b, async () => { orderTab = b.dataset.tab; await showOrders(); })));
  const ASK = { cancel: 'Batalkan pesanan ini? Stok tidak berubah.', delete: 'Padam rekod pesanan ini? Tindakan ini tidak boleh dibatalkan dan stok tidak berubah.' };
  const DONE = { confirm: 'Pesanan disahkan, stok ditolak', cancel: 'Pesanan dibatalkan', delete: 'Rekod dipadam' };
  view.querySelectorAll('[data-do]').forEach(b => b.addEventListener('click', () => {
    const what = b.dataset.do;
    const ask = b.dataset.back ? 'Batalkan pesanan ini dan pulangkan barang ke stok?' : ASK[what];
    if (ask && !confirm(ask)) return;
    act(b, async () => {
      await api(`order_${what}`, { id: Number(b.dataset.id) });
      toast(DONE[what]);
      await showOrders();
    });
  }));
}

// Semak pesanan baharu setiap minit semasa aplikasi terbuka.
setInterval(async () => {
  if (!app.user || document.hidden) return;
  try {
    const { waiting } = await api('orders_new');
    const more = waiting > app.newOrders;
    app.newOrders = waiting;
    showWaiting();
    if (more) {
      toast('Ada pesanan baharu');
      if (page() === 'orders' && orderTab === 'baru') await showOrders();
    }
  } catch { /* cuba lagi minit seterusnya */ }
}, 60_000);

/* ---------- Mod cerah dan gelap ---------- */

function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  $('#theme').setAttribute('aria-checked', theme === 'dark');
  $('meta[name=theme-color]').content = theme === 'dark' ? '#15151c' : '#ffffff';
}
setTheme(document.documentElement.dataset.theme);
$('#theme').addEventListener('click', () => {
  const theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  setTheme(theme);
  try { localStorage.setItem('ej-theme', theme); } catch { /* mod peribadi: pilihan tidak disimpan */ }
});

/* ---------- Tetapan ---------- */

async function showSettings() {
  const admin = app.user.role === 'admin';
  const users = admin ? (await api('users')).users : [];
  const info = app.shopInfo ?? {};
  const postage = v => v ? (Number(v) / 100).toFixed(2) : '';
  if (page() !== 'settings') return;
  view.innerHTML = h`<h1>Tetapan</h1>
    ${admin && h`
    <h2 style="margin-top:0">Kategori produk</h2>
    <p class="note">Staff memilih kategori daripada senarai ini semasa merekod produk.</p>
    <form id="fcat"><label for="names">Tambah kategori <small>(satu setiap baris)</small></label>
      <textarea id="names" name="names" rows="4" required></textarea>
      ${errBox}<button type="submit" style="margin-top:10px">Tambah</button></form>
    <ul class="list">${app.categories.map(c => h`<li class="item"><div>${c.name}</div><button class="bad" data-cat="${c.id}" aria-label="Buang ${c.name}">Buang</button></li>`)}</ul>

    <h2>Had stok rendah</h2>
    <form id="flow"><label for="low_stock">Produk dengan stok sebanyak ini atau kurang dianggap rendah</label>
      <div class="row"><input id="low_stock" name="low_stock" type="number" inputmode="numeric" min="0" max="100000" required value="${app.lowStock}">
        <button type="submit">Simpan</button></div>${errBox}</form>

    <h2>Kedai online</h2>
    <form id="fshop"><label for="shop_whatsapp">Nombor WhatsApp untuk pesanan pelanggan</label>
      <div class="row"><input id="shop_whatsapp" name="shop_whatsapp" inputmode="tel" maxlength="20" autocomplete="off" placeholder="cth. 012-345 6789" value="${app.shopWhatsapp ?? ''}">
        <button type="submit">Simpan</button></div>${errBox}</form>
    <p class="note">${app.shopWhatsapp ? h`Pesanan dihantar ke WhatsApp +${app.shopWhatsapp}.` : 'Belum ditetapkan: pelanggan belum boleh menghantar pesanan.'} Tandakan "Papar di kedai online" pada produk untuk memaparkannya.</p>
    <form id="finfo">
      <p class="note">Maklumat di bawah boleh dilihat oleh semua pelanggan. Bahagian yang kosong tidak dipaparkan.</p>
      <label for="shop_address">Alamat ambil barang</label><textarea id="shop_address" name="shop_address" rows="3" maxlength="400">${info.shop_address ?? ''}</textarea>
      <label for="shop_hours">Waktu buka</label><textarea id="shop_hours" name="shop_hours" rows="2" maxlength="200" placeholder="cth. Isnin hingga Sabtu, 10 pagi - 7 malam">${info.shop_hours ?? ''}</textarea>
      <div class="row"><div><label for="post_west">Pos Semenanjung</label><input id="post_west" name="post_west" inputmode="decimal" autocomplete="off" placeholder="cth. RM 8" value="${postage(info.post_west)}"></div>
        <div><label for="post_east">Pos Sabah/Sarawak</label><input id="post_east" name="post_east" inputmode="decimal" autocomplete="off" placeholder="cth. RM 15" value="${postage(info.post_east)}"></div></div>
      <p class="note" style="margin-top:8px">Kos pos dikira sekali untuk setiap pesanan. Isi 0 jika percuma.</p>
      <label for="shop_payment">Cara bayaran</label><input id="shop_payment" name="shop_payment" maxlength="200" autocomplete="off" placeholder="cth. DuitNow QR, pindahan bank, tunai" value="${info.shop_payment ?? ''}">
      ${errBox}<button type="submit" style="margin-top:10px">Simpan maklumat kedai</button></form>

    <h2>Akaun staff</h2>
    <ul class="list">${users.map(u => h`<li class="item"><div><b>${u.name}</b><small>${u.username} · ${u.role === 'admin' ? 'Admin' : 'Staff'}${!u.active && ' · Tidak aktif'}</small></div>
      <button data-pass="${u.id}">Tukar kata laluan</button>
      ${u.id !== app.user.id && h`<button data-user="${u.id}" data-active="${u.active ? 0 : 1}">${u.active ? 'Nyahaktif' : 'Aktifkan'}</button>`}</li>`)}</ul>
    <form id="fpass" hidden><label for="newpass">Kata laluan baharu <small id="passfor"></small></label>
      ${passwordField('newpass', true)}
      ${errBox}<button type="submit" style="margin-top:10px">Simpan kata laluan</button></form>
    <form id="fuser"><label for="uname">Nama staff baharu</label><input id="uname" name="name" required maxlength="80" autocomplete="off">
      <div class="row"><div><label for="ulogin">Nama pengguna</label><input id="ulogin" name="username" required maxlength="40" autocomplete="off" autocapitalize="none"></div>
        <div><label for="urole">Peranan</label><select id="urole" name="role"><option value="staff">Staff</option><option value="admin">Admin</option></select></div></div>
      <label for="upass">Kata laluan <small>(sekurang-kurangnya 8 aksara)</small></label>
      ${passwordField('upass', true)}
      ${errBox}<button type="submit" style="margin-top:10px">Tambah akaun</button></form>`}
    <h2>Pasang pada telefon</h2>
    <p id="how">${/iphone|ipad/i.test(navigator.userAgent)
      ? 'Dalam Safari, tekan butang Kongsi, kemudian “Add to Home Screen”.'
      : 'Dalam Chrome, buka menu ⋮, kemudian “Install app” atau “Add to Home screen”.'}</p>
    <button id="install" ${!installer && h`hidden`}>Pasang aplikasi</button>
    <h2>Akaun anda</h2><p class="note">${app.user.name}, ${admin ? 'admin' : 'staff'}</p>
    <button id="out">Log keluar</button>`;

  $('#install', view).addEventListener('click', async () => { installer?.prompt(); installer = null; });
  $('#out', view).addEventListener('click', e => act(e.target, async () => {
    await api('logout', {});
    draft = emptyDraft();
    await refresh();
    route();
  }));
  if (!admin) return;

  const reload = async msg => { await refresh(); await showSettings(); toast(msg); };
  onSubmit($('#fcat', view), async f => { await api('categories_add', f); await reload('Kategori ditambah'); });
  onSubmit($('#flow', view), async f => { await api('settings', f); await reload('Had stok rendah disimpan'); });
  onSubmit($('#fshop', view), async f => { await api('settings', f); await reload('Nombor WhatsApp disimpan'); });
  onSubmit($('#finfo', view), async f => { await api('settings', f); await reload('Maklumat kedai disimpan'); });
  onSubmit($('#fuser', view), async f => { await api('user_add', f); await reload('Akaun ditambah'); });
  let passId;
  onSubmit($('#fpass', view), async f => { await api('user_update', { ...f, id: passId }); await reload('Kata laluan ditukar'); });
  view.querySelectorAll('[data-pass]').forEach(b => b.addEventListener('click', () => {
    passId = Number(b.dataset.pass);
    $('#passfor', view).textContent = `(${users.find(u => u.id === passId).name})`;
    $('#fpass', view).hidden = false;
    $('#newpass', view).focus();
  }));
  view.querySelectorAll('[data-cat]').forEach(b => b.addEventListener('click', () => {
    if (confirm('Buang kategori ini daripada senarai? Produk sedia ada tidak berubah.')) {
      act(b, async () => { await api('category_remove', { id: Number(b.dataset.cat) }); await reload('Kategori dibuang'); });
    }
  }));
  view.querySelectorAll('[data-user]').forEach(b => b.addEventListener('click', () => act(b, async () => {
    await api('user_update', { id: Number(b.dataset.user), active: b.dataset.active === '1' });
    await reload('Akaun dikemas kini');
  })));
}

/* ---------- Navigasi ---------- */

const page = () => location.hash.slice(1) || 'scan';

function go(to) {
  if (page() === to) route();
  else location.hash = to;
}

async function route() {
  const on = Boolean(app.user);
  $('#nav').hidden = !on;
  scrollTo(0, 0);
  if (app.needsSetup) return showSetup();
  if (!on) return showLogin();
  const p = page();
  const item = /^item-(\d+)$/.exec(p);
  document.querySelectorAll('#nav a').forEach(a => a.toggleAttribute('aria-current', a.hash === `#${item ? 'records' : p}`));
  try {
    if (item) await showItem(Number(item[1]));
    else if (p === 'records') await showRecords();
    else if (p === 'dashboard') await showDashboard();
    else if (p === 'orders') await showOrders();
    else if (p === 'settings') await showSettings();
    else showScan();
  } catch (ex) {
    if (app.user && page() === p) view.innerHTML = h`<p class="msg err" role="alert">${ex.message}</p>`;
  }
}

let installer = null;
addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  installer = e;
  const b = $('#install');
  if (b) b.hidden = false;
});
addEventListener('hashchange', route);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

(async function start() {
  try {
    await refresh();
    route();
  } catch (ex) {
    view.innerHTML = h`<h1>Tidak dapat disambungkan</h1><p>${ex.message}</p><button id="again">Cuba lagi</button>`;
    $('#again').addEventListener('click', start);
  }
})();
