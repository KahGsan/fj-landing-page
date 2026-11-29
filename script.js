// FJ — ไฟล์เดียวใช้ทุกหน้า: ดูจาก element ที่มีในหน้านั้นว่าต้องรันส่วนไหน

// ===== วางลิงก์จาก Google Sheet ตรงนี้ (เว้นว่างไว้ = เก็บออเดอร์ในเบราว์เซอร์แทน) =====
const APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbx5weoP1NcYn8Ktx1D4XCAL76Y5pLU9lxgtx7YuauF8nVjdOVtQQtGWbWwBou4F2WAJ/exec';
const CSV_URL = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vSAW-IX2iTjDhbHlBkrSU8KWrf2FsWDcHbhN9kiKsedSo5wkjhUMVlYS_NWYLwH2gkkKLjr0fB1a5d2/pub?gid=0&single=true&output=csv';
// ==========================================================================

const STORAGE_KEY = 'fjOrders';
const MOODS = {
  fresh: { label: 'First Light', color: '#2f5d4a' },
  sweet: { label: 'Soft Hug', color: '#7a5c99' },
  confident: { label: 'Own the Room', color: '#3d4a5c' },
  romance: { label: 'After Dusk', color: '#c0605a' }
};

function escapeHTML(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function loadOrders() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) || []; } catch { return []; }
}

/* ---------- product.html ---------- */
async function initProducts() {
  const list = document.getElementById('product-list');
  const bar = document.getElementById('filter-bar');
  let products = [];
  try {
    products = await (await fetch('products.json')).json();
  } catch (err) {
    console.error(err);
    list.innerHTML = '<p>โหลดสินค้าไม่สำเร็จ (ถ้าเปิดไฟล์ตรง ๆ ให้เปิดผ่านเว็บเซิร์ฟเวอร์หรือ Vercel)</p>';
    return;
  }

  const filters = [['all', 'ทั้งหมด'], ...Object.entries(MOODS).map(([k, m]) => [k, m.label])];
  bar.innerHTML = filters.map(([k, label]) => `<button type="button" data-mood="${k}">${label}</button>`).join('');

  function render(mood) {
    bar.querySelectorAll('button').forEach(b => b.classList.toggle('active', b.dataset.mood === mood));
    const shown = mood === 'all' ? products : products.filter(p => p.mood === mood);
    list.innerHTML = shown.map(p => {
      const m = MOODS[p.mood];
      const href = `order.html?item=${encodeURIComponent(p.name)}&price=${p.price}`;
      return `<article class="card">
        <img src="${p.image}" alt="${escapeHTML(p.name)}" loading="lazy">
        <div class="card-body">
          <span class="tag"><span class="dot" style="background:${m.color}"></span>${m.label} · ${p.type === 'rollon' ? 'Roll-on' : 'Body Mist'} · ${p.size}</span>
          <h3>${escapeHTML(p.name)}</h3>
          <p>${escapeHTML(p.description)}</p>
          <div class="price">฿${p.price}</div>
          <a class="btn" href="${href}">สั่งซื้อ</a>
        </div>
      </article>`;
    }).join('');
  }

  bar.addEventListener('click', e => {
    const mood = e.target.dataset.mood;
    if (mood) render(mood);
  });
  const urlMood = new URLSearchParams(location.search).get('mood');
  render(MOODS[urlMood] ? urlMood : 'all');
}

/* ---------- order.html ---------- */
function initOrder() {
  const form = document.getElementById('orderForm');
  const params = new URLSearchParams(location.search);
  // ต้องเติมทั้งสองช่อง (items + total) ตามสเปกของครู
  if (params.get('item')) document.getElementById('items').value = params.get('item');
  if (params.get('price')) document.getElementById('total').value = params.get('price');

  form.addEventListener('submit', e => {
    e.preventDefault();
    const val = id => document.getElementById(id).value.trim();
    const payload = {
      customerName: val('customerName'),
      contact: val('contact'),
      items: val('items'),
      total: val('total'),
      note: val('note'),
      timestamp: new Date().toISOString()
    };
    if (APPS_SCRIPT_URL) {
      // pattern ตามคู่มือครู: ห้ามตั้ง headers และห้ามใช้ mode: 'no-cors'
      const btn = form.querySelector('button[type="submit"]');
      btn.disabled = true;
      fetch(APPS_SCRIPT_URL, { method: 'POST', body: JSON.stringify(payload) })
        .then(() => { window.location.href = 'thankyou.html'; })
        .catch(error => {
          console.error(error);
          btn.disabled = false;
          alert('เกิดข้อผิดพลาด กรุณาลองใหม่อีกครั้ง');
        });
      return;
    }
    try {
      const orders = loadOrders();
      orders.push(payload);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(orders));
      window.location.href = 'thankyou.html';
    } catch (err) {
      console.error(err);
      alert('เกิดข้อผิดพลาด กรุณาลองใหม่อีกครั้ง');
    }
  });
}

/* ---------- admin.html ---------- */
// แปลง CSV เป็น array ของแถว (รองรับ "..." ที่มี , ขึ้นบรรทัดใหม่ และ "" ข้างใน) — ไม่ใช้ library
function parseCSV(text) {
  const rows = [];
  let row = [], cell = '', inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') inQuotes = false;
      else cell += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(v => v.trim() !== ''));
}

function renderOrders(tbody, rows) {
  if (!rows.length) {
    tbody.innerHTML = '<tr><td colspan="6" class="empty">ยังไม่มีคำสั่งซื้อ</td></tr>';
    return;
  }
  tbody.innerHTML = rows.map(r => `<tr>
    <td>${escapeHTML(r[0])}</td>
    <td>${escapeHTML(r[1])}</td>
    <td>${escapeHTML(r[2])}</td>
    <td>${escapeHTML(r[3])}</td>
    <td>฿${escapeHTML(r[4])}</td>
    <td>${escapeHTML(r[5])}</td>
  </tr>`).join('');
}

async function initAdmin() {
  const tbody = document.querySelector('#ordersTable tbody');
  if (CSV_URL) {
    tbody.innerHTML = '<tr><td colspan="6" class="empty">กำลังโหลด...</td></tr>';
    try {
      const rows = parseCSV(await (await fetch(CSV_URL)).text());
      // แถวแรกคือหัวคอลัมน์ในชีต; ชีตเพิ่มแถวใหม่ไว้ล่างสุด กลับลำดับ = ล่าสุดขึ้นก่อน
      renderOrders(tbody, rows.slice(1).reverse());
    } catch (err) {
      console.error(err);
      tbody.innerHTML = '<tr><td colspan="6" class="empty">โหลดข้อมูลจาก Google Sheet ไม่สำเร็จ</td></tr>';
    }
    return;
  }
  const orders = loadOrders().sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
  renderOrders(tbody, orders.map(o => [
    new Date(o.timestamp).toLocaleString('th-TH'), o.customerName, o.contact, o.items, o.total, o.note
  ]));
}

/* ---------- index.html: ค่อย ๆ โผล่ตอนเลื่อน ---------- */
function initReveal() {
  const io = new IntersectionObserver(entries => entries.forEach(en => {
    if (en.isIntersecting) { en.target.classList.add('show'); io.unobserve(en.target); }
  }), { threshold: 0.15 });
  document.querySelectorAll('.reveal').forEach(el => io.observe(el));
}

if (document.getElementById('product-list')) initProducts();
if (document.getElementById('orderForm')) initOrder();
if (document.getElementById('ordersTable')) initAdmin();
if (document.querySelector('.reveal')) initReveal();
