import { CONFIG, STATUS_LABELS } from './config.js';

/* ========== helpers ========== */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const fmt = (n) => Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
const money = (n) => `${fmt(n)} ${CONFIG.currency}`;
const toLatin = (s) => String(s || '').replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 0x660).replace(/[۰-۹]/g, (d) => d.charCodeAt(0) - 0x6f0);
const digitsOnly = (s) => toLatin(s).replace(/\D/g, '');
const intlPhone = (s) => { const d = digitsOnly(s); if (!d) return ''; if (d.startsWith('00')) return d.slice(2); if (d.startsWith('0')) return CONFIG.countryCode + d.slice(1); return d.startsWith(CONFIG.countryCode) ? d : CONFIG.countryCode + d; };
const ls = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
const imgTag = (src, alt = '') => `<img src="${esc(src)}" alt="${esc(alt)}" loading="lazy" referrerpolicy="no-referrer" onerror="this.onerror=null;this.src='${CONFIG.logo}';this.classList.add('fallback')">`;

async function api(path, opts = {}) {
  const res = await fetch(path, { ...opts, headers: { 'content-type': 'application/json', ...(opts.headers || {}) }, cache: 'no-store' });
  let data = null;
  try { data = await res.json(); } catch {}
  if (!res.ok) { const e = new Error((data && data.error) || 'خطأ في الاتصال'); e.status = res.status; e.data = data; throw e; }
  return data;
}

function toast(msg, type = '') {
  const t = el(`<div class="toast ${type}">${esc(msg)}</div>`);
  $('#toasts').appendChild(t);
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 320); }, 2600);
}
function flash(btn, text = 'تمت الإضافة ✓') {
  if (!btn || btn._flash) return;
  const old = btn.innerHTML; btn._flash = true; btn.classList.add('done'); btn.innerHTML = text;
  setTimeout(() => { btn.innerHTML = old; btn.classList.remove('done'); btn._flash = false; }, 1400);
}
async function copyText(text, btn) {
  try { await navigator.clipboard.writeText(text); } catch {
    const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); } catch {} ta.remove();
  }
  flash(btn, 'تم النسخ ✓');
}

const bc = 'BroadcastChannel' in window ? new BroadcastChannel('abuhabiba-store') : null;

/* ========== state ========== */
const state = {
  settings: null, products: [], categories: [], best: [], deals: [],
  cat: 'all', query: '', loaded: false, clockOffset: 0,
  cart: ls.get('cart.v1', []),
  fulfillment: ls.get('fulfillment.v1', 'delivery'),
  step: 1, drawerOpen: false,
  form: ls.get('form.v1', { name: '', phone: '', address: '', notes: '' }),
  method: 'cod', sender: '', receipt: '', submitting: false, lastOrder: null, formError: '',
};
const myOrders = ls.get('orders.v1', { codes: [], phone: '' });
const isOpen = () => !state.settings || state.settings.isOpen !== false;
const fee = () => (state.fulfillment === 'pickup' ? 0 : Number(state.settings?.deliveryFee || 0));

/* ========== swipe core (pointer capture, axis lock, flick, rubber band) ========== */
function swipe(viewport, track, count, onChange) {
  let index = 0, w = 0, sx = 0, sy = 0, dx = 0, t0 = 0, active = false, axis = null, pid = null, moved = false;
  const apply = (x, anim) => { track.style.transition = anim ? 'transform .45s cubic-bezier(.22,1,.36,1)' : 'none'; track.style.transform = `translate3d(${x}px,0,0)`; };
  const go = (i, anim = true) => { index = Math.max(0, Math.min(count - 1, i)); w = viewport.clientWidth; apply(-index * w, anim); onChange && onChange(index); };
  if (count > 1) {
    viewport.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      active = true; axis = null; sx = e.clientX; sy = e.clientY; dx = 0; t0 = performance.now(); w = viewport.clientWidth; pid = e.pointerId;
    });
    viewport.addEventListener('pointermove', (e) => {
      if (!active) return;
      dx = e.clientX - sx; const dy = e.clientY - sy;
      if (!axis && (Math.abs(dx) > 6 || Math.abs(dy) > 6)) {
        axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
        if (axis === 'x') { try { viewport.setPointerCapture(pid); } catch {} } else active = false;
      }
      if (axis === 'x') {
        let off = dx;
        if ((index === 0 && dx > 0) || (index === count - 1 && dx < 0)) off = dx * 0.3; // rubber band
        apply(-index * w + off, false); moved = true;
      }
    });
    const end = () => {
      if (axis === 'x') {
        const dt = Math.max(1, performance.now() - t0); const v = dx / dt; let next = index;
        if (Math.abs(dx) > w * 0.18 || Math.abs(v) > 0.45) next = index + (dx < 0 ? 1 : -1);
        go(next); setTimeout(() => { moved = false; }, 60);
      }
      active = false; axis = null;
    };
    viewport.addEventListener('pointerup', end);
    viewport.addEventListener('pointercancel', end);
    viewport.addEventListener('click', (e) => { if (moved) { e.stopPropagation(); e.preventDefault(); } }, true);
    window.addEventListener('resize', () => go(index, false));
  }
  return { go, get index() { return index; } };
}

function buildStage(images, { tag = '' } = {}) {
  const imgs = images && images.length ? images : [CONFIG.logo];
  const multi = imgs.length > 1;
  const stage = el(`<div class="stage">${tag ? `<span class="tag">${esc(tag)}</span>` : ''}<div class="stage-track">${imgs.map((s, i) => (i === 0 && s === CONFIG.logo ? `<img src="${CONFIG.logo}" class="fallback" referrerpolicy="no-referrer" alt="">` : imgTag(s))).join('')}</div>${multi ? '<button class="nav-arrow prev" aria-label="السابق">‹</button><button class="nav-arrow next" aria-label="التالي">›</button><div class="dots">' + imgs.map(() => '<i></i>').join('') + '</div>' : ''}</div>`);
  const track = $('.stage-track', stage);
  const dots = $$('.dots i', stage);
  const sw = swipe(stage, track, imgs.length, (i) => dots.forEach((d, k) => d.classList.toggle('on', k === i)));
  if (multi) {
    dots[0].classList.add('on');
    const prev = $('.prev', stage), next = $('.next', stage);
    prev.onclick = (e) => { e.stopPropagation(); sw.go(sw.index - 1); };
    next.onclick = (e) => { e.stopPropagation(); sw.go(sw.index + 1); };
    dots.forEach((d, i) => { d.onclick = (e) => { e.stopPropagation(); sw.go(i); }; });
  }
  return { stage, sw };
}

/* ========== cart ========== */
function saveCart() { ls.set('cart.v1', state.cart); renderBadge(); bc && bc.postMessage({ t: 'cart' }); }
function renderBadge() {
  const n = state.cart.reduce((a, i) => a + i.qty, 0);
  const b = $('#cartBadge'); b.hidden = n === 0;
  if (b.textContent !== fmt(n)) { b.textContent = fmt(n); b.classList.add('pop'); setTimeout(() => b.classList.remove('pop'), 250); }
}
function addToCart(item, qty = 1) {
  const ex = state.cart.find((i) => i.id === item.id);
  if (ex) ex.qty = Math.min(99, ex.qty + qty); else state.cart.push({ ...item, qty: Math.min(99, qty) });
  saveCart(); if (state.drawerOpen) renderDrawer();
}
function pruneCart() {
  if (!state.loaded) return;
  const before = state.cart.length;
  state.cart = state.cart.filter((i) => {
    if (i.type === 'deal') { const d = state.deals.find((x) => 'deal-' + x.id === i.id); if (d) { i.price = d.price; return true; } return false; }
    const p = state.products.find((x) => x.id === i.id); if (!p) return false;
    i.price = p.price; i.name = p.name; i.image = p.images[0] || ''; return true;
  });
  if (state.cart.length !== before) toast('تم تحديث السلة حسب المنيو الحالي');
  saveCart();
}
const cartItemFromProduct = (p) => ({ id: p.id, type: 'product', name: p.name, price: p.price, image: p.images[0] || '', category: p.category });
const cartItemFromDeal = (d) => ({ id: 'deal-' + d.id, type: 'deal', name: d.name, price: d.price, image: d.imageUrl, category: 'عرض اليوم' });
const subtotal = () => state.cart.reduce((a, i) => a + i.price * i.qty, 0);

/* ========== overlays ========== */
function lockScroll() { document.body.style.overflow = $$('.modal-wrap:not([hidden]), .drawer-wrap:not([hidden])').length ? 'hidden' : ''; }
function showWrap(w) { w.classList.remove('closing'); w.hidden = false; lockScroll(); }
function hideWrap(w) { w.classList.add('closing'); setTimeout(() => { if (w.classList.contains('closing')) { w.hidden = true; w.classList.remove('closing'); lockScroll(); } }, 210); }

/* ========== settings / closed mode ========== */
function applySettings() {
  const s = state.settings; if (!s) return;
  const open = s.isOpen !== false;
  const banner = $('#closedBanner');
  banner.hidden = open;
  banner.textContent = `المطعم مغلق حالياً — يفتح الساعة ${s.openTime}`;
  $('#catalogWrap').hidden = !open;
  const card = $('#closedCard'); card.hidden = open;
  if (!open) {
    card.innerHTML = `<h2>المطعم مغلق حالياً 🌙</h2><p>نستقبل طلباتكم قريباً بإذن الله</p>
      <div class="closed-times"><div><small>موعد الفتح</small><b>${esc(s.openTime)}</b></div><div><small>موعد الإغلاق</small><b>${esc(s.closeTime)}</b></div></div>
      ${s.customerNote ? `<div class="closed-note">${esc(s.customerNote)}</div>` : ''}`;
  }
  $('#heroDelivery').textContent = `🛵 رسوم التوصيل ${money(s.deliveryFee)}`;
  const phone = s.supportNumber;
  $('#supportPhone').textContent = phone;
  $('#supportWa').href = `https://wa.me/${intlPhone(phone)}`;
  renderPromo();
  if (state.drawerOpen) renderDrawer();
}
async function loadSettings() {
  try { state.settings = await api('/api/settings'); applySettings(); } catch {}
}

/* ========== catalog ========== */
async function loadProducts(fresh = false) {
  const btn = $('#syncBtn'); btn.classList.add('spin');
  try {
    const d = await api('/api/products' + (fresh ? '?fresh=1' : ''));
    state.products = d.products; state.categories = d.categories; state.best = d.bestSellers || [];
    state.loaded = true; $('#loader').hidden = true; $('#empty').hidden = true;
    pruneCart(); renderCats(); renderMenu();
    if (fresh) toast('تم تحديث المنيو ✓');
    openFromUrl();
  } catch {
    $('#loader').hidden = true;
    if (!state.loaded) { const e = $('#empty'); e.hidden = false; e.innerHTML = 'تعذر تحميل المنيو. <button class="link-btn" id="retry">إعادة المحاولة</button>'; $('#retry').onclick = () => { $('#loader').hidden = false; loadProducts(true); }; }
    else toast('تعذر تحديث المنيو', 'err');
  } finally { setTimeout(() => btn.classList.remove('spin'), 500); }
}

function renderCats() {
  const box = $('#cats'); box.innerHTML = '';
  const mk = (key, name, count) => {
    const b = el(`<button class="cat ${state.cat === key ? 'active' : ''}"><span>${esc(name)}</span><small>${fmt(count)}</small></button>`);
    b.onclick = () => { state.cat = key; state.query = ''; $('#searchInput').value = ''; $('#searchClear').hidden = true; renderCats(); renderMenu(); b.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }); };
    box.appendChild(b);
  };
  mk('all', 'الكل', state.products.length);
  state.categories.forEach((c, i) => c.count > 0 && mk(String(i), c.name, c.count));
}

function filtered() {
  const q = state.query.trim().toLowerCase();
  if (q) return state.products.filter((p) => (p.name + ' ' + p.category + ' ' + p.description).toLowerCase().includes(q));
  if (state.cat === 'all') return state.products;
  return state.products.filter((p) => String(p.categoryIdx) === state.cat);
}

function buildCard(p) {
  const card = el(`<article class="card" tabindex="0"><div class="card-body"><h3>${esc(p.name)}</h3><p class="card-desc">${esc(p.description)}</p>
    <div class="card-foot"><span class="price">${money(p.price)}</span><div class="card-actions"><button class="add-btn" data-add aria-label="أضف للسلة">＋</button><button class="buy-btn" data-buy>اطلب الآن</button></div></div></div></article>`);
  const { stage } = buildStage(p.images, { tag: p.category });
  card.insertBefore(stage, card.firstChild);
  card.onclick = (e) => { if (e.target.closest('button')) return; openProduct(p); };
  card.onkeydown = (e) => { if (e.key === 'Enter') openProduct(p); };
  $('[data-add]', card).onclick = (e) => { e.stopPropagation(); addToCart(cartItemFromProduct(p)); flash(e.currentTarget, '✓'); };
  $('[data-buy]', card).onclick = (e) => { e.stopPropagation(); buyNow(cartItemFromProduct(p), 1); };
  return card;
}

function renderMenu() {
  const list = filtered();
  const grid = $('#grid'); grid.innerHTML = '';
  list.forEach((p) => grid.appendChild(buildCard(p)));
  const empty = $('#empty');
  empty.hidden = list.length > 0 || !state.loaded;
  if (!empty.hidden) empty.textContent = state.query ? 'لا توجد نتائج مطابقة لبحثك' : 'لا توجد أصناف في هذا القسم حالياً';
  const cat = state.categories[Number(state.cat)];
  $('#menuTitle').textContent = state.query ? `نتائج البحث (${fmt(list.length)})` : state.cat === 'all' ? 'المنيو' : cat ? cat.name : 'المنيو';
  // best sellers
  const showBest = !state.query && state.cat === 'all' && state.best.length > 0;
  $('#bestSection').hidden = !showBest;
  if (showBest) {
    const row = $('#bestRow'); row.innerHTML = '';
    state.best.map((id) => state.products.find((p) => p.id === id)).filter(Boolean).forEach((p) => row.appendChild(buildCard(p)));
  }
}

/* ========== deals ========== */
let dealSig = '', dealSw = null;
const serverNow = () => Date.now() + state.clockOffset;
function renderDeals() {
  const live = state.deals.filter((d) => new Date(d.expiresAt).getTime() > serverNow());
  const sec = $('#dealsSection');
  const sig = live.map((d) => d.id + ':' + d.price).join(',');
  sec.hidden = live.length === 0 || !isOpen();
  if (sig === dealSig) return; dealSig = sig;
  state.deals = live;
  const track = $('#dealTrack'); track.innerHTML = ''; track.style.transform = '';
  live.forEach((d) => {
    const slide = el(`<div class="deal"><div class="deal-img">${imgTag(d.imageUrl, d.name).replace('loading="lazy"', '')}</div><div class="deal-info"><h3>${esc(d.name)}</h3><p>${esc(d.description)}</p>
      <div class="deal-prices"><span class="now">${money(d.price)}</span><span class="old">${money(d.originalPrice)}</span><small>بدلاً من</small></div><button class="btn btn-white" data-deal>اطلب العرض</button></div></div>`);
    $('[data-deal]', slide).onclick = () => buyNow(cartItemFromDeal(d), 1);
    track.appendChild(slide);
  });
  const dots = $('#dealDots'); dots.innerHTML = live.map(() => '<i></i>').join('');
  // clone viewport to drop old listeners, then bind to the fresh nodes
  const vp = $('#dealViewport'); const nvp = vp.cloneNode(true); vp.replaceWith(nvp);
  const prev = $('#dealPrev'), next = $('#dealNext');
  prev.hidden = next.hidden = live.length < 2;
  const upd = (i) => { $$('i', dots).forEach((x, k) => x.classList.toggle('on', k === i)); prev.disabled = i === 0; next.disabled = i === live.length - 1; };
  const ntrack = $('#dealTrack'); dealSw = swipe(nvp, ntrack, live.length, upd);
  upd(0);
  $$('#dealDots i').forEach((x, k) => { x.onclick = () => dealSw.go(k); });
  $('#dealPrev').onclick = () => dealSw.go(dealSw.index - 1);
  $('#dealNext').onclick = () => dealSw.go(dealSw.index + 1);
  $$('[data-deal]', nvp).forEach((b, i) => { b.onclick = () => buyNow(cartItemFromDeal(live[i]), 1); });
}
async function loadDeals() {
  try {
    const d = await api('/api/deals');
    state.clockOffset = (d.now || Date.now()) - Date.now();
    state.deals = d.deals; dealSig = ''; renderDeals(); pruneCart();
  } catch {}
}

/* ========== product modal + deep link ========== */
let modalPushed = false, modalQty = 1;
function openProduct(p, push = true) {
  modalQty = 1;
  const body = $('#productBody'); body.innerHTML = '';
  const { stage, sw } = buildStage(p.images);
  const gal = el('<div class="pm-gallery"></div>'); gal.appendChild(stage);
  if (p.images.length > 1) {
    const th = el(`<div class="thumbs">${p.images.map((s, i) => `<img src="${esc(s)}" referrerpolicy="no-referrer" class="${i === 0 ? 'on' : ''}" alt="">`).join('')}</div>`);
    $$('img', th).forEach((im, i) => { im.onclick = () => sw.go(i); });
    gal.appendChild(th);
    const prevOn = stage.querySelector('.dots');
    const sync = new MutationObserver(() => { const idx = $$('.dots i', stage).findIndex((d) => d.classList.contains('on')); $$('img', th).forEach((im, k) => im.classList.toggle('on', k === idx)); });
    if (prevOn) sync.observe(prevOn, { subtree: true, attributes: true });
  }
  const url = `${location.origin}/${p.slug}`;
  const info = el(`<div class="pm-info"><h2>${esc(p.name)}</h2><span class="cat-tag">${esc(p.category)}</span><p>${esc(p.description)}</p>
    <div class="pm-row"><span class="price">${money(p.price)}</span><div class="qty"><button data-m>−</button><b id="mq">١</b><button data-p>＋</button></div></div>
    <div class="pm-row"><span>الإجمالي</span><span class="pm-total" id="mt">${money(p.price)}</span></div>
    <div class="pm-row"><button class="btn btn-gold" style="flex:1" data-buy>اطلب الآن</button><button class="btn btn-outline" style="flex:1" data-add>أضف للسلة</button></div>
    <div class="share"><input readonly value="${esc(url)}"><button class="btn btn-outline sm" data-copy>نسخ الرابط</button></div></div>`);
  const upd = () => { $('#mq', info).textContent = fmt(modalQty); $('#mt', info).textContent = money(p.price * modalQty); };
  $('[data-m]', info).onclick = () => { modalQty = Math.max(1, modalQty - 1); upd(); };
  $('[data-p]', info).onclick = () => { modalQty = Math.min(99, modalQty + 1); upd(); };
  $('[data-add]', info).onclick = (e) => { addToCart(cartItemFromProduct(p), modalQty); flash(e.currentTarget, 'تمت الإضافة ✓'); };
  $('[data-buy]', info).onclick = () => { closeProduct(false, true); buyNow(cartItemFromProduct(p), modalQty); };
  $('[data-copy]', info).onclick = (e) => copyText(url, e.currentTarget);
  body.append(gal, info);
  showWrap($('#productModal'));
  if (push && location.pathname !== '/' + p.slug) { history.pushState({ slug: p.slug }, '', '/' + p.slug); modalPushed = true; }
  document.title = `${p.name} | ${CONFIG.storeName}`;
}
function closeProduct(fromPop = false, silent = false) {
  const w = $('#productModal'); if (w.hidden) return;
  hideWrap(w); document.title = CONFIG.storeName;
  if (!fromPop) {
    if (modalPushed) { modalPushed = false; if (!silent) history.back(); else { history.back(); } }
    else if (location.pathname !== '/') history.replaceState(null, '', '/');
  } else modalPushed = false;
}
function openFromUrl() {
  const slug = decodeURIComponent(location.pathname.replace(/^\/+|\/+$/g, ''));
  if (!slug) return;
  const p = state.products.find((x) => x.slug === slug);
  if (p) openProduct(p, false); else if (state.loaded && !/^(index\.html)?$/.test(slug)) history.replaceState(null, '', '/');
}
window.addEventListener('popstate', () => {
  const slug = decodeURIComponent(location.pathname.replace(/^\/+|\/+$/g, ''));
  const p = slug && state.products.find((x) => x.slug === slug);
  if (p) openProduct(p, false); else closeProduct(true);
});

/* ========== cart drawer & checkout ========== */
function openDrawer(step = 1) { state.drawerOpen = true; state.step = step; showWrap($('#drawer')); renderDrawer(); }
function closeDrawer() { state.drawerOpen = false; hideWrap($('#drawer')); }
function buyNow(item, qty) {
  if (!isOpen()) { toast('المطعم مغلق حالياً', 'err'); return; }
  const ex = state.cart.find((i) => i.id === item.id);
  if (!ex) addToCart(item, qty);
  openDrawer(2);
}

function fulfillSeg() {
  const f = Number(state.settings?.deliveryFee || 0);
  return `<div class="seg" id="seg"><button data-f="delivery" class="${state.fulfillment === 'delivery' ? 'on' : ''}">🛵 توصيل<small>رسوم ${money(f)}</small></button><button data-f="pickup" class="${state.fulfillment === 'pickup' ? 'on' : ''}">🏪 استلام من الفرع<small>مجاناً — ${money(0)}</small></button></div>`;
}
function invoiceHtml() {
  const sub = subtotal();
  return `<div class="invoice"><div><span>المجموع</span><b>${money(sub)}</b></div><div><span>رسوم التوصيل</span><b>${fee() === 0 ? 'مجاناً' : money(fee())}</b></div><div class="total"><span>الإجمالي</span><span>${money(sub + fee())}</span></div></div>`;
}
function bindSeg(root, onChange) {
  $$('#seg button', root).forEach((b) => { b.onclick = () => { state.fulfillment = b.dataset.f; ls.set('fulfillment.v1', state.fulfillment); onChange(); }; });
}

function renderDrawer() {
  const body = $('#drawerBody');
  $$('#steps i').forEach((i, k) => i.classList.toggle('on', k < state.step));
  $('#drawerBack').hidden = state.step !== 2;
  $('#drawerTitle').textContent = ['', 'السلة', 'إتمام الطلب', 'تم استلام طلبك'][state.step];
  if (state.step === 1) renderCartStep(body); else if (state.step === 2) renderCheckoutStep(body); else renderDoneStep(body);
}

function renderCartStep(body) {
  if (!state.cart.length) {
    body.innerHTML = `<div class="empty">🛒<br>السلة فارغة<br><br><button class="btn btn-gold" id="goShop">تصفح المنيو</button></div>`;
    $('#goShop').onclick = () => { closeDrawer(); scrollToEl('#menuSection'); };
    return;
  }
  const closedMsg = !isOpen() ? '<div class="err-box">المطعم مغلق حالياً — لا يمكن إتمام الطلب الآن.</div>' : '';
  body.innerHTML = `${closedMsg}<div id="lines">${state.cart.map((i) => `<div class="line" data-id="${esc(i.id)}">${imgTag(i.image, i.name).replace('loading="lazy"', '')}<div><div class="nm">${esc(i.name)}</div><div class="sub">${money(i.price)}</div><button class="rm" data-rm>حذف</button></div><div class="qty"><button data-m>−</button><b>${fmt(i.qty)}</b><button data-p>＋</button></div></div>`).join('')}</div>
    <button class="link-btn" id="clearCart" style="margin-top:8px">إفراغ السلة</button>${fulfillSeg()}${invoiceHtml()}
    <div class="sticky-foot"><button class="btn btn-gold block" id="toCheckout" ${isOpen() ? '' : 'disabled'}>متابعة لإتمام الطلب</button></div>`;
  $$('.line', body).forEach((ln) => {
    const it = state.cart.find((i) => i.id === ln.dataset.id);
    $('[data-m]', ln).onclick = () => { it.qty = Math.max(1, it.qty - 1); saveCart(); renderDrawer(); };
    $('[data-p]', ln).onclick = () => { it.qty = Math.min(99, it.qty + 1); saveCart(); renderDrawer(); };
    $('[data-rm]', ln).onclick = () => { state.cart = state.cart.filter((x) => x !== it); saveCart(); renderDrawer(); };
  });
  $('#clearCart').onclick = () => { state.cart = []; saveCart(); renderDrawer(); };
  bindSeg(body, renderDrawer);
  $('#toCheckout').onclick = () => { state.step = 2; renderDrawer(); };
}

function renderCheckoutStep(body) {
  if (!state.cart.length) { state.step = 1; return renderDrawer(); }
  const s = state.settings || {};
  const pays = Object.entries(CONFIG.payments);
  body.innerHTML = `${!isOpen() ? '<div class="err-box">المطعم مغلق حالياً — لا يمكن إتمام الطلب الآن.</div>' : ''}
    ${fulfillSeg()}
    <div class="field" data-f="name"><label>الاسم</label><input id="fName" autocomplete="name" value="${esc(state.form.name)}" placeholder="اسمك الكريم"><div class="msg"></div></div>
    <div class="field" data-f="phone"><label>رقم الهاتف</label><input id="fPhone" type="tel" inputmode="tel" autocomplete="tel" value="${esc(state.form.phone)}" placeholder="01xxxxxxxxx"><div class="msg"></div></div>
    <div class="field" data-f="address" id="addrField"><label>العنوان بالتفصيل</label><textarea id="fAddr" rows="2" placeholder="المنطقة، الشارع، رقم العمارة، الدور">${esc(state.form.address)}</textarea><div class="msg"></div></div>
    <div class="field"><label>ملاحظات</label><textarea id="fNotes" rows="2">${esc(state.form.notes)}</textarea></div>
    <label style="font-weight:800">طريقة الدفع</label>
    <div class="pay-grid" id="pays" style="margin-top:6px">${pays.map(([k, v]) => `<button type="button" class="pay ${v.electronic ? '' : 'cod'} ${state.method === k ? 'on' : ''}" data-m="${k}">${v.logo ? `<img src="${v.logo}" alt="" referrerpolicy="no-referrer">` : '💵'}<span>${v.label === 'الدفع عند الاستلام' ? '<span id="codLbl"></span>' : v.label}</span></button>`).join('')}</div>
    <div id="elec"></div>
    <div id="inv"></div>
    <div id="formErr"></div>
    <div class="sticky-foot"><button class="btn btn-gold block" id="submitOrder">تأكيد الطلب</button></div>`;
  const bindText = () => {
    $('#fName').oninput = (e) => { state.form.name = e.target.value; };
    $('#fPhone').oninput = (e) => { state.form.phone = e.target.value; };
    $('#fAddr').oninput = (e) => { state.form.address = e.target.value; };
    $('#fNotes').oninput = (e) => { state.form.notes = e.target.value; };
  };
  bindText();
  const refresh = () => {
    const pickup = state.fulfillment === 'pickup';
    $('#addrField').hidden = pickup;
    $('#fNotes').placeholder = pickup ? 'ملاحظات للفرع (مثال: موعد الاستلام)' : 'ملاحظات للتوصيل (مثال: الدور، علامة مميزة)';
    $('#codLbl').textContent = pickup ? 'الدفع عند الاستلام من الفرع' : 'الدفع عند التوصيل';
    $$('#seg button').forEach((b) => b.classList.toggle('on', b.dataset.f === state.fulfillment));
    $('#inv').innerHTML = invoiceHtml();
    $$('#pays .pay').forEach((b) => b.classList.toggle('on', b.dataset.m === state.method));
    const pm = CONFIG.payments[state.method];
    const elec = $('#elec');
    if (pm.electronic) {
      const total = subtotal() + fee();
      const keep = $('#fSender') ? $('#fSender').value : state.sender;
      elec.innerHTML = `<div class="transfer-box"><div class="row"><span>حوّل إلى (${pm.label})</span></div><div class="row"><span class="big">${esc(s.transferNumber || '')}</span><button type="button" class="btn btn-outline sm" id="copyTr">نسخ</button></div><div class="row"><span>المبلغ المطلوب تحويله</span><b class="big" style="direction:rtl">${money(total)}</b></div></div>
        <div class="field" data-f="sender"><label>رقم المحفظة / حساب إنستا باي المحوَّل منه</label><input id="fSender" type="tel" inputmode="tel" value="${esc(keep)}" placeholder="01xxxxxxxxx"><div class="msg"></div></div>
        <div class="field" data-f="receipt"><label>صورة إيصال التحويل</label><label class="file-btn">📷 اختر صورة الإيصال<input type="file" id="fFile" accept="image/*"></label><div class="msg"></div><div id="rprev"></div></div>`;
      $('#copyTr').onclick = (e) => copyText(s.transferNumber || '', e.currentTarget);
      $('#fSender').oninput = (e) => { state.sender = e.target.value; };
      $('#fFile').onchange = onReceipt;
      drawReceipt();
    } else elec.innerHTML = '';
  };
  $$('#pays .pay').forEach((b) => { b.onclick = () => { state.method = b.dataset.m; refresh(); }; });
  bindSeg(body, () => { refresh(); });
  refresh();
  $('#submitOrder').onclick = submitOrder;
}

function drawReceipt() {
  const box = $('#rprev'); if (!box) return;
  if (!state.receipt) { box.innerHTML = ''; return; }
  box.innerHTML = `<div class="receipt-prev"><img src="${state.receipt}" alt=""></div><div><button type="button" class="link-btn" id="rmReceipt">إزالة الصورة</button></div>`;
  $('#rmReceipt').onclick = () => { state.receipt = ''; drawReceipt(); };
}
async function onReceipt(e) {
  const f = e.target.files && e.target.files[0]; if (!f) return;
  if (!f.type.startsWith('image/')) { toast('الملف يجب أن يكون صورة', 'err'); return; }
  if (f.size > 8 * 1024 * 1024) { toast('حجم الصورة أكبر من 8 ميجابايت', 'err'); return; }
  try { state.receipt = await compressImage(f, 1280); drawReceipt(); } catch { toast('تعذرت قراءة الصورة', 'err'); }
}
function compressImage(file, max) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file); const img = new Image();
    img.onload = () => {
      let { width: w, height: h } = img; const r = Math.min(1, max / Math.max(w, h)); w = Math.round(w * r); h = Math.round(h * r);
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); ctx.drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url); resolve(c.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('img')); };
    img.src = url;
  });
}

function setErr(key, msg) {
  const f = $(`[data-f="${key}"]`); if (!f) return;
  f.classList.toggle('err', !!msg); const m = $('.msg', f); if (m) m.textContent = msg || '';
}
function validate() {
  const pickup = state.fulfillment === 'pickup'; let ok = true;
  const name = state.form.name.trim(), phone = digitsOnly(state.form.phone);
  setErr('name', name.length < 2 ? 'الاسم مطلوب (حرفان على الأقل)' : ''); if (name.length < 2) ok = false;
  setErr('phone', phone.length < 8 ? 'رقم الهاتف غير صحيح (8 أرقام على الأقل)' : ''); if (phone.length < 8) ok = false;
  if (!pickup) { const bad = state.form.address.trim().length < 4; setErr('address', bad ? 'العنوان مطلوب للتوصيل' : ''); if (bad) ok = false; }
  if (CONFIG.payments[state.method].electronic) {
    const bad = digitsOnly(state.sender).length < 8; setErr('sender', bad ? 'رقم المحفظة / الحساب مطلوب' : ''); if (bad) ok = false;
    setErr('receipt', state.receipt ? '' : 'صورة إيصال التحويل مطلوبة'); if (!state.receipt) ok = false;
  }
  return ok;
}
async function submitOrder() {
  if (state.submitting) return;
  if (!isOpen()) { toast('المطعم مغلق حالياً', 'err'); return; }
  if (!validate()) { toast('يرجى مراجعة الحقول المطلوبة', 'err'); const bad = $('.field.err'); bad && bad.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
  const btn = $('#submitOrder'); state.submitting = true; btn.disabled = true; btn.innerHTML = '<span class="spinner" style="width:20px;height:20px;border-width:2px"></span> جاري الإرسال...';
  ls.set('form.v1', state.form);
  const pm = CONFIG.payments[state.method];
  try {
    const d = await api('/api/orders', { method: 'POST', body: JSON.stringify({
      items: state.cart.map((i) => ({ id: i.id, qty: i.qty })),
      fulfillmentType: state.fulfillment, customerName: state.form.name.trim(), customerPhone: digitsOnly(state.form.phone),
      deliveryAddress: state.fulfillment === 'pickup' ? '' : state.form.address.trim(), deliveryNotes: state.form.notes.trim(),
      paymentMethod: state.method, senderWalletPhone: pm.electronic ? digitsOnly(state.sender) : '', receiptImage: pm.electronic ? state.receipt : '',
    }) });
    state.lastOrder = d.order; state.lastOrder.support = d.supportNumber;
    myOrders.codes = [d.order.orderCode, ...myOrders.codes.filter((c) => c !== d.order.orderCode)].slice(0, 50);
    myOrders.phone = digitsOnly(state.form.phone); ls.set('orders.v1', myOrders);
    state.cart = []; state.receipt = ''; state.sender = ''; saveCart();
    bc && bc.postMessage({ t: 'orders' });
    state.step = 3; renderDrawer(); pollOrderDot();
  } catch (e) {
    if (e.status === 403) { loadSettings(); }
    const box = $('#formErr'); if (box) box.innerHTML = `<div class="err-box">${esc(e.message)}</div>`;
    btn.disabled = false; btn.textContent = 'تأكيد الطلب';
  } finally { state.submitting = false; }
}

function renderDoneStep(body) {
  const o = state.lastOrder; if (!o) { state.step = 1; return renderDrawer(); }
  const pm = CONFIG.payments[o.paymentMethod];
  const sup = o.support || state.settings?.supportNumber || '';
  body.innerHTML = `<div class="done-card"><div class="check">✓</div><h2>شكراً لك! تم استلام طلبك</h2><p>رقم الطلب</p><div class="code-big">${esc(o.orderCode)}</div></div>
    <div class="invoice"><div><span>الاستلام</span><b>${o.fulfillmentType === 'pickup' ? 'من الفرع' : 'توصيل'}</b></div><div><span>الدفع</span><b>${esc(pm ? pm.label : o.paymentMethod)}</b></div><div><span>المجموع</span><b>${money(o.subtotal)}</b></div><div><span>التوصيل</span><b>${o.deliveryFee ? money(o.deliveryFee) : 'مجاناً'}</b></div><div class="total"><span>الإجمالي</span><span>${money(o.grandTotal)}</span></div></div>
    <div class="support-card"><h3>للاستفسار أو الشكاوى</h3><div class="support-phone" dir="ltr">${esc(sup)}</div><div class="support-actions"><button class="btn btn-outline" id="dCopy">نسخ الرقم</button><a class="btn btn-wa" target="_blank" rel="noopener" href="https://wa.me/${intlPhone(sup)}"><img src="${CONFIG.whatsappIcon}" alt="" referrerpolicy="no-referrer" style="width:20px;height:20px"> واتساب</a></div></div>
    <div class="sticky-foot"><button class="btn btn-gold block" id="dTrack">تتبع طلبي</button><br><button class="btn btn-outline block" id="dShop" style="margin-top:8px">متابعة التسوق</button></div>`;
  $('#dCopy').onclick = (e) => copyText(sup, e.currentTarget);
  $('#dTrack').onclick = () => { closeDrawer(); openOrders(); };
  $('#dShop').onclick = () => closeDrawer();
}

/* ========== my orders ========== */
let ordersTimer = null, lastStatuses = ls.get('orders.status.v1', {});
const ordersOpen = () => !$('#ordersModal').hidden;
async function fetchOrders() {
  const q = new URLSearchParams();
  if (myOrders.codes.length) q.set('codes', myOrders.codes.join(','));
  if (myOrders.phone) q.set('phone', myOrders.phone);
  if (!q.toString()) return [];
  const d = await api('/api/orders?' + q); return d.orders;
}
function noteChanges(list) {
  let changed = false;
  list.forEach((o) => { if (lastStatuses[o.orderCode] && lastStatuses[o.orderCode] !== o.status) { toast(`طلبك ${o.orderCode}: ${STATUS_LABELS[o.status]}`); changed = true; } lastStatuses[o.orderCode] = o.status; });
  ls.set('orders.status.v1', lastStatuses); return changed;
}
async function refreshOrders() {
  try {
    const list = await fetchOrders(); noteChanges(list);
    $('#ordersDot').hidden = !list.some((o) => o.status === 'pending' || o.status === 'in_progress');
    if (!ordersOpen()) return;
    const box = $('#ordersList');
    if (!list.length) { box.innerHTML = '<div class="empty">لا توجد طلبات بعد.<br>أدخل رقم هاتفك لعرض طلباتك السابقة.</div>'; return; }
    box.innerHTML = list.map((o) => `<div class="ord"><div class="ord-head"><b>${esc(o.orderCode)}</b><span class="st ${o.status}">${STATUS_LABELS[o.status] || o.status}</span></div>
      <ul>${o.items.map((i) => `<li>${fmt(i.qty)} × ${esc(i.name)} — ${money(i.unitPrice * i.qty)}</li>`).join('')}</ul>
      ${o.status === 'rejected' && o.rejectionReason ? `<div class="reject-note">سبب الرفض: ${esc(o.rejectionReason)}</div>` : ''}
      <div class="meta"><span>${o.fulfillmentType === 'pickup' ? '🏪 استلام من الفرع' : '🛵 توصيل'}</span><span>${new Date(o.createdAt).toLocaleString('ar-EG')}</span><b style="color:var(--gold)">${money(o.grandTotal)}</b></div></div>`).join('');
  } catch {}
}
function pollOrderDot() { if (myOrders.codes.length || myOrders.phone) refreshOrders(); }
function openOrders() {
  showWrap($('#ordersModal')); $('#lookupPhone').value = myOrders.phone ? myOrders.phone : '';
  refreshOrders(); clearInterval(ordersTimer); ordersTimer = setInterval(refreshOrders, 4500);
}
function closeOrders() { hideWrap($('#ordersModal')); clearInterval(ordersTimer); }
$('#lookupForm').onsubmit = (e) => { e.preventDefault(); myOrders.phone = digitsOnly($('#lookupPhone').value); ls.set('orders.v1', myOrders); refreshOrders(); };

/* ========== PWA install / offline ========== */
let deferredPrompt = null;
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const ua = navigator.userAgent;
const iosSafari = /iphone|ipad|ipod/i.test(ua) && /safari/i.test(ua) && !/crios|fxios|edgios/i.test(ua);
let installedFlag = ls.get('installed.v1', false);
async function refreshInstallUi() {
  let installed = standalone() || installedFlag;
  if (!installed && navigator.getInstalledRelatedApps) { try { installed = (await navigator.getInstalledRelatedApps()).length > 0; } catch {} }
  const can = !installed && (!!deferredPrompt || iosSafari);
  $('#installBtn').hidden = !can;
  const dismissed = Date.now() - ls.get('install.dismiss', 0) < 7 * 864e5;
  $('#installBanner').hidden = !can || dismissed;
}
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredPrompt = e; refreshInstallUi(); });
window.addEventListener('appinstalled', () => { installedFlag = true; ls.set('installed.v1', true); deferredPrompt = null; refreshInstallUi(); toast('تم تثبيت التطبيق ✓'); });
async function doInstall() {
  if (deferredPrompt) { deferredPrompt.prompt(); await deferredPrompt.userChoice.catch(() => {}); deferredPrompt = null; refreshInstallUi(); }
  else if (iosSafari) showWrap($('#iosModal'));
}
$('#installBtn').onclick = doInstall; $('#installGo').onclick = doInstall;
$('#installDismiss').onclick = () => { ls.set('install.dismiss', Date.now()); $('#installBanner').hidden = true; };
const syncOnline = () => { $('#offline').hidden = navigator.onLine !== false; };
window.addEventListener('online', syncOnline); window.addEventListener('offline', syncOnline);
if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));

/* ========== misc UI wiring ========== */
function scrollToEl(sel) { const t = $(sel); if (!t) return; const y = t.getBoundingClientRect().top + scrollY - 130; scrollTo({ top: y, behavior: 'smooth' }); }
function resetAll() {
  closeProduct(); if (!$('#ordersModal').hidden) closeOrders(); if (state.drawerOpen) closeDrawer();
  state.cat = 'all'; state.query = ''; $('#searchInput').value = ''; $('#searchClear').hidden = true;
  $('#searchbar').classList.remove('open'); renderCats(); renderMenu(); scrollTo({ top: 0, behavior: 'smooth' });
}
$('#brandBtn').onclick = resetAll;
$('#cartBtn').onclick = () => openDrawer(1);
$('#ordersBtn').onclick = openOrders;
$('#drawerClose').onclick = closeDrawer; $('#drawerBackdrop').onclick = closeDrawer;
$('#drawerBack').onclick = () => { state.step = 1; renderDrawer(); };
$$('#productModal [data-close]').forEach((b) => (b.onclick = () => closeProduct()));
$$('#ordersModal [data-close]').forEach((b) => (b.onclick = closeOrders));
$$('#iosModal [data-close]').forEach((b) => (b.onclick = () => hideWrap($('#iosModal'))));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeProduct(); if (!$('#ordersModal').hidden) closeOrders(); if (state.drawerOpen) closeDrawer(); } });
$('#searchBtn').onclick = () => { const sb = $('#searchbar'); sb.classList.toggle('open'); if (sb.classList.contains('open')) setTimeout(() => $('#searchInput').focus(), 200); };
$('#searchInput').oninput = (e) => { state.query = e.target.value; $('#searchClear').hidden = !state.query; renderMenu(); };
$('#searchClear').onclick = () => { state.query = ''; $('#searchInput').value = ''; $('#searchClear').hidden = true; renderMenu(); $('#searchInput').focus(); };
$('#syncBtn').onclick = () => loadProducts(true);
$('#seeAll').onclick = () => scrollToEl('#menuSection');
$('#heroMenu').onclick = () => scrollToEl('#menuSection');
$('#heroOrder').onclick = () => { if (!isOpen()) { scrollTo({ top: 0, behavior: 'smooth' }); toast('المطعم مغلق حالياً', 'err'); } else state.cart.length ? openDrawer(1) : scrollToEl('#menuSection'); };
$('#supportCopy').onclick = (e) => copyText(state.settings?.supportNumber || '', e.currentTarget);
$$('#bottomNav button').forEach((b) => {
  b.onclick = () => {
    $$('#bottomNav button').forEach((x) => x.classList.toggle('active', x === b));
    const n = b.dataset.nav;
    if (n === 'home') resetAll();
    else if (n === 'menu') scrollToEl('#menuSection');
    else if (n === 'deals') { if (!$('#dealsSection').hidden) scrollToEl('#dealsSection'); else toast('لا توجد عروض متاحة الآن'); }
    else if (n === 'orders') openOrders();
    else if (n === 'contact') $('#contact').scrollIntoView({ behavior: 'smooth' });
  };
});
function renderPromo() {
  const f = Number(state.settings?.deliveryFee || 0);
  $('#promo').innerHTML = `<div><h3>توصيل لحد باب البيت 🛵</h3><p>رسوم التوصيل ${money(f)} — واستلام الفرع بدون رسوم</p></div><img src="${CONFIG.logo}" alt="" referrerpolicy="no-referrer">`;
}

/* ========== boot ========== */
function boot() {
  document.title = CONFIG.storeName;
  $('#brandLogo').src = CONFIG.logo; $('#brandName').textContent = CONFIG.shortName;
  $('#heroBg').style.backgroundImage = `url("${CONFIG.hero}")`;
  $('#heroTitle').textContent = CONFIG.shortName;
  $('#footLogo').src = CONFIG.logo; $('#footName').textContent = CONFIG.storeName; $('#footTag').textContent = CONFIG.tagline;
  $('#installLogo').src = CONFIG.logo;
  $('#footTags').innerHTML = Object.values(CONFIG.payments).map((p) => `<span>${p.logo ? `<img src="${p.logo}" alt="" referrerpolicy="no-referrer">` : '💵'}${esc(p.label)}</span>`).join('');
  $('#copy').textContent = `© ${new Date().getFullYear()} ${CONFIG.storeName} — ${CONFIG.tagline}`;
  renderBadge(); renderPromo(); syncOnline(); refreshInstallUi();
  loadSettings(); loadProducts(); loadDeals(); pollOrderDot();
  setInterval(loadDeals, 15000);
  setInterval(renderDeals, 1000);
  setInterval(loadSettings, 15000);
  window.addEventListener('storage', (e) => { if (e.key === 'cart.v1') { state.cart = ls.get('cart.v1', []); renderBadge(); if (state.drawerOpen && state.step < 3) renderDrawer(); } });
  if (bc) bc.onmessage = (e) => {
    if (e.data.t === 'cart') { state.cart = ls.get('cart.v1', []); renderBadge(); if (state.drawerOpen && state.step < 3) renderDrawer(); }
    if (e.data.t === 'orders') { Object.assign(myOrders, ls.get('orders.v1', myOrders)); refreshOrders(); }
  };
  window.addEventListener('focus', () => { loadSettings(); if (ordersOpen()) refreshOrders(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { loadSettings(); loadDeals(); } });
}
boot();
