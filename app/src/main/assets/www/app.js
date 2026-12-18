/* Sổ Thu Chi — logic ứng dụng */
(function () {
  'use strict';

  // ================== DỮ LIỆU & LƯU TRỮ ==================
  const KEY_TX = 'sothuchi.tx.v1';
  const KEY_CATS = 'sothuchi.cats.v2';   // v2: bộ danh mục mới theo yêu cầu
  const KEY_LIMITS = 'sothuchi.limits.v1';
  const KEY_PASS = 'sothuchi.pass.v1';

  const DEFAULT_CATS = {
    chi: [
      ['🏠', 'Tiền nhà'], ['🧴', 'Sinh hoạt'], ['🍜', 'Ăn hàng'], ['🍳', 'Tự nấu'],
      ['⛽', 'Xăng xe'], ['⚡', 'Phát sinh'], ['💊', 'Sức khỏe'], ['🎮', 'Giải trí']
    ],
    thu: [
      ['💰', 'Lương'], ['🎉', 'Thưởng'], ['🏪', 'Bán hàng'], ['📦', 'Khác']
    ]
  };

  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  function loadJSON(key, fallback) {
    try { const v = JSON.parse(localStorage.getItem(key)); return v ?? fallback; } catch { return fallback; }
  }
  function defaultCats() {
    const o = {};
    for (const type of ['chi', 'thu']) o[type] = DEFAULT_CATS[type].map(([icon, name]) => ({ id: uid(), icon, name }));
    return o;
  }

  let txs = loadJSON(KEY_TX, []);
  let cats = loadJSON(KEY_CATS, null) || defaultCats();
  // Hạn mức chi tiêu hằng tháng: total = tổng cả tháng, cats = { 'Tên mục': số tiền }
  let limits = normLimits(loadJSON(KEY_LIMITS, null));
  let passData = loadJSON(KEY_PASS, null);
  const hasPassword = () => !!(passData && passData.hash && passData.salt);

  function savePass() {
    try {
      if (passData) localStorage.setItem(KEY_PASS, JSON.stringify(passData));
      else localStorage.removeItem(KEY_PASS);
    } catch { /* bỏ qua */ }
  }

  // Băm mật khẩu an toàn (dùng SHA-256 của trình duyệt; fallback nhẹ nếu chạy file://)
  async function hashPassword(pw, salt) {
    const raw = `${salt}:${pw}:sothuchi-v1`;
    if (window.crypto && crypto.subtle) {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
      return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
    }
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (let i = 0; i < raw.length; i++) {
      const ch = raw.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
  }

  function normLimits(l) {
    const out = { total: 0, cats: {} };
    if (l && typeof l === 'object') {
      out.total = Math.max(0, Math.round(Number(l.total) || 0));
      if (l.cats && typeof l.cats === 'object') {
        for (const [k, v] of Object.entries(l.cats)) { const n = Math.round(Number(v) || 0); if (n > 0) out.cats[k] = n; }
      }
    }
    return out;
  }

  function save() {
    try {
      localStorage.setItem(KEY_TX, JSON.stringify(txs));
      localStorage.setItem(KEY_CATS, JSON.stringify(cats));
      localStorage.setItem(KEY_LIMITS, JSON.stringify(limits));
    } catch (e) {
      toast('⚠️ Không lưu được dữ liệu: bộ nhớ đầy hoặc bị chặn');
    }
  }

  // ================== TIỆN ÍCH ==================
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const pad = (n) => String(n).padStart(2, '0');
  const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const monthOf = (iso) => iso.slice(0, 7);
  const money = (n) => Math.round(n).toLocaleString('vi-VN') + ' đ';
  const num = (n) => Math.round(n).toLocaleString('vi-VN');
  const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtDate = (iso) => { const [y, m, d] = iso.split('-'); return `${d}/${m}/${y}`; };
  const WEEKDAYS = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
  const PALETTE = ['#0f766e', '#f97316', '#3b82f6', '#e11d48', '#a855f7', '#eab308', '#14b8a6', '#6366f1', '#84cc16', '#ec4899', '#0ea5e9', '#78716c'];

  function shiftMonth(ym, delta) {
    let [y, m] = ym.split('-').map(Number);
    m += delta;
    while (m < 1) { m += 12; y--; }
    while (m > 12) { m -= 12; y++; }
    return `${y}-${pad(m)}`;
  }
  const daysInMonth = (ym) => { const [y, m] = ym.split('-').map(Number); return new Date(y, m, 0).getDate(); };
  const monthText = (ym) => { const [y, m] = ym.split('-'); return `Tháng ${Number(m)}/${y}`; };

  function sumOf(list) {
    let thu = 0, chi = 0;
    for (const t of list) { if (t.type === 'thu') thu += t.amount; else chi += t.amount; }
    return { thu, chi, bal: thu - chi };
  }

  let toastTimer;
  function toast(msg, ms) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), ms || 2400);
  }

  // ================== TRẠNG THÁI GIAO DIỆN ==================
  let viewMonth = monthOf(todayISO());
  let statType = 'chi';
  let catType = 'chi';
  let formType = 'chi';
  let selectedCat = null;
  let editingId = null;
  let catFilter = '';
  let filterPeriod = 'this_month'; // 'this_month' | 'prev_month' | 'custom'
  let filterFrom = `${viewMonth}-01`;
  let filterTo = `${viewMonth}-${pad(daysInMonth(viewMonth))}`;
  let limitExpanded = false;
  let statPeriod = 'month'; // 'month' | 'months' | 'year' | 'custom'
  let statMonths = 6;
  let statYear = Number(viewMonth.slice(0, 4));
  let statFrom = shiftMonth(viewMonth, -2) + '-01';
  let statTo = `${viewMonth}-${pad(daysInMonth(viewMonth))}`;
  let trendView = 'chart';  // 'chart' | 'detail'

  const txOfMonth = (ym) => txs.filter(t => monthOf(t.date) === ym);
  const catIcon = (name) => { for (const ty of ['chi', 'thu']) { const c = cats[ty].find(x => x.name === name); if (c) return c.icon; } const t = txs.find(x => x.cat === name); return t ? t.icon : '🏷️'; };
  const pctText = (p) => p.toFixed(1).replace('.', ',') + '%';

  // ================== HẠN MỨC CHI TIÊU ==================
  function limitLevel(spent, limit) {
    const p = spent / limit * 100;
    return p > 100 ? 'over' : p >= 80 ? 'warn' : 'ok';
  }
  function chiByCat(ym) {
    const map = {}; let total = 0;
    txOfMonth(ym).forEach(t => { if (t.type === 'chi') { map[t.cat] = (map[t.cat] || 0) + t.amount; total += t.amount; } });
    return { map, total };
  }
  function limitRowHtml(icon, name, spent, limit, catAttr) {
    const p = spent / limit * 100;
    const lv = limitLevel(spent, limit);
    const left = limit - spent;
    return `<button class="limit-row ${lv}" ${catAttr ? `data-cat="${esc(catAttr)}"` : 'disabled'}>
      <div class="lr-top"><span>${esc(icon)} ${esc(name)}</span><span><b>${num(spent)}</b> / ${num(limit)}</span></div>
      <div class="lr-bar"><div style="width:${Math.min(p, 100)}%"></div></div>
      <div class="lr-bottom"><span>Đã dùng ${pctText(p)}</span><span>${left >= 0 ? `Còn ${num(left)} đ` : `⚠️ Vượt ${num(-left)} đ`}</span></div>
    </button>`;
  }
  function renderLimitCard() {
    const box = $('#limitCard');
    const catLimits = Object.entries(limits.cats).filter(([, v]) => v > 0);
    if (!limits.total && !catLimits.length) {
      box.innerHTML = `<div class="limit-empty">🎯 Chưa đặt hạn mức chi tiêu. <button class="link-btn" data-goto="settings">Đặt ngay ›</button></div>`;
      return;
    }
    const { map, total } = chiByCat(viewMonth);
    let html = `<div class="card limit-card"><div class="lc-head"><h3 class="card-title">🎯 Hạn mức ${monthText(viewMonth).toLowerCase()}</h3><button class="link-btn" data-goto="settings">Sửa</button></div>`;
    if (limits.total) {
      html += limitRowHtml('📊', 'Tổng chi cả tháng', total, limits.total, '');
      const today = todayISO();
      const left = limits.total - total;
      if (monthOf(today) === viewMonth && left > 0) {
        const daysLeft = daysInMonth(viewMonth) - Number(today.slice(8, 10)) + 1;
        html += `<p class="hint lc-tip">💡 Còn ${daysLeft} ngày (kể cả hôm nay): nên chi tối đa <b>${money(left / daysLeft)}</b>/ngày.</p>`;
      }
    }
    const sortedCats = catLimits
      .map(([name, lim]) => ({ name, lim, spent: map[name] || 0 }))
      .sort((a, b) => b.spent / b.lim - a.spent / a.lim);
    const visible = limitExpanded ? sortedCats : sortedCats.slice(0, 2);
    visible.forEach(x => { html += limitRowHtml(catIcon(x.name), x.name, x.spent, x.lim, x.name); });
    if (sortedCats.length > 2) {
      html += `<button class="expand-btn" data-toggle-limits="1">${limitExpanded ? 'Thu gọn ▴' : `Xem tất cả ${sortedCats.length} mục hạn mức ▾`}</button>`;
    }
    box.innerHTML = html + `</div>`;
  }
  // Cảnh báo sau khi ghi một khoản chi
  function limitWarning(tx) {
    if (tx.type !== 'chi') return '';
    const { map, total } = chiByCat(monthOf(tx.date));
    const msgs = [];
    const lc = limits.cats[tx.cat];
    if (lc) {
      const s = map[tx.cat] || 0;
      if (s > lc) msgs.push(`⚠️ Mục “${tx.cat}” đã vượt hạn mức ${money(s - lc)}`);
      else if (s >= lc * 0.8) msgs.push(`🔶 Mục “${tx.cat}” đã dùng ${pctText(s / lc * 100)} hạn mức`);
    }
    if (limits.total) {
      if (total > limits.total) msgs.push(`⚠️ Tổng chi tháng đã vượt hạn mức ${money(total - limits.total)}`);
      else if (total >= limits.total * 0.8) msgs.push(`🔶 Tổng chi tháng đã dùng ${pctText(total / limits.total * 100)} hạn mức`);
    }
    return msgs.join('\n');
  }

  // ================== HIỂN THỊ DANH SÁCH GIAO DỊCH ==================
  function renderTxGroups(items, showYear) {
    const groups = new Map();
    [...items].sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : (b.created || 0) - (a.created || 0))
      .forEach(t => { if (!groups.has(t.date)) groups.set(t.date, []); groups.get(t.date).push(t); });

    const today = todayISO();
    const yd = new Date(); yd.setDate(yd.getDate() - 1);
    const yesterday = `${yd.getFullYear()}-${pad(yd.getMonth() + 1)}-${pad(yd.getDate())}`;

    let html = '';
    for (const [date, arr] of groups) {
      const [y, m, d] = date.split('-').map(Number);
      const wd = WEEKDAYS[new Date(y, m - 1, d).getDay()];
      const label = date === today ? 'Hôm nay' : date === yesterday ? 'Hôm qua' : wd;
      const ds = sumOf(arr);
      const yr = showYear ? `/${y}` : '';
      html += `<div class="day-group"><div class="day-head"><div><b>${label}</b> · ${pad(d)}/${pad(m)}${yr}</div><div class="day-sum">`
        + (ds.thu ? `<span class="thu-text">+${num(ds.thu)}</span>` : '')
        + (ds.chi ? `<span class="chi-text">−${num(ds.chi)}</span>` : '')
        + `</div></div>`;
      for (const t of arr) {
        html += `<button class="tx" data-id="${t.id}">
          <div class="tx-icon ${t.type}">${esc(t.icon || '📦')}</div>
          <div class="tx-main"><div class="tx-cat">${esc(t.cat)}</div>${t.note ? `<div class="tx-note">${esc(t.note)}</div>` : ''}</div>
          <div class="tx-amt ${t.type}-text">${t.type === 'thu' ? '+' : '−'}${num(t.amount)}</div>
        </button>`;
      }
      html += `</div>`;
    }
    return html;
  }

  // ================== LỌC THEO MỤC (TRONG TAB THỐNG KÊ) ==================
  function renderCatChips(tf) {
    const names = [];
    const push = (n) => { if (!names.includes(n)) names.push(n); };
    const types = tf === 'all' ? ['chi', 'thu'] : [tf];
    types.forEach(ty => {
      cats[ty].forEach(c => push(c.name));
      txs.forEach(t => { if (t.type === ty) push(t.cat); });
    });
    if (catFilter && !names.includes(catFilter)) catFilter = '';
    $('#catChips').innerHTML = `<button class="fchip ${catFilter ? '' : 'active'}" data-cat="">Tất cả mục</button>`
      + names.map(n => `<button class="fchip ${n === catFilter ? 'active' : ''}" data-cat="${esc(n)}">${esc(catIcon(n))} ${esc(n)}</button>`).join('');
  }

  function getFilterRange() {
    const curYm = monthOf(todayISO());
    if (filterPeriod === 'this_month') {
      const nd = daysInMonth(curYm);
      return { from: `${curYm}-01`, to: `${curYm}-${pad(nd)}`, ym: curYm, label: `Tháng này (${monthText(curYm)})` };
    }
    if (filterPeriod === 'prev_month') {
      const prevYm = shiftMonth(curYm, -1);
      const nd = daysInMonth(prevYm);
      return { from: `${prevYm}-01`, to: `${prevYm}-${pad(nd)}`, ym: prevYm, label: `Tháng trước (${monthText(prevYm)})` };
    }
    let from = filterFrom || `${curYm}-01`;
    let to = filterTo || `${curYm}-${pad(daysInMonth(curYm))}`;
    if (from > to) { const tmp = from; from = to; to = tmp; }
    return { from, to, ym: null, label: `${fmtDate(from)} – ${fmtDate(to)}` };
  }

  function renderStatFilter() {
    $$('#filterPeriodSeg button').forEach(b => b.classList.toggle('active', b.dataset.fp === filterPeriod));
    $('#filterCustomRange').hidden = filterPeriod !== 'custom';
    if (!$('#filterFrom').value) $('#filterFrom').value = filterFrom;
    if (!$('#filterTo').value) $('#filterTo').value = filterTo;

    const range = getFilterRange();
    $('#filterRangeText').textContent = range.label;

    const q = $('#searchBox').value.trim().toLowerCase();
    const qDigits = q.replace(/\D/g, '');
    const tf = $('#typeFilter').value;
    renderCatChips(tf);
    const cf = catFilter;

    const inRange = txs.filter(t => t.date >= range.from && t.date <= range.to);
    const filtered = inRange.filter(t =>
      (tf === 'all' || t.type === tf) &&
      (!cf || t.cat === cf) &&
      (!q || t.cat.toLowerCase().includes(q) || (t.note || '').toLowerCase().includes(q) || (qDigits.length >= 3 && String(t.amount).includes(qDigits))));

    const hasActive = !!(q || tf !== 'all' || cf || filterPeriod !== 'this_month');
    $('#clearFilter').hidden = !hasActive;

    const fs = sumOf(filtered);
    let limitTxt = '';
    if (cf && range.ym && limits.cats[cf]) {
      const lim = limits.cats[cf];
      const left = lim - fs.chi;
      limitTxt = `<div class="fi-lim">Hạn mức ${money(lim)} · ${left >= 0 ? `còn <b class="thu-text">${money(left)}</b>` : `vượt <b class="chi-text">${money(-left)}</b>`}</div>`;
    }
    const labelParts = [];
    if (cf) labelParts.push(`<b>${esc(catIcon(cf))} ${esc(cf)}</b>`);
    if (tf !== 'all') labelParts.push(tf === 'thu' ? 'Khoản thu' : 'Khoản chi');
    if (q) labelParts.push(`“${esc(q)}”`);
    $('#filterInfo').innerHTML = `<div class="fi-main">
      <div>${labelParts.length ? labelParts.join(' · ') + ' — ' : ''}<b>${filtered.length}</b> giao dịch</div>
      <div>`
      + (fs.thu ? `Thu <b class="thu-text">${money(fs.thu)}</b>` : '')
      + (fs.thu && fs.chi ? ' · ' : '')
      + (fs.chi ? `Chi <b class="chi-text">${money(fs.chi)}</b>` : '')
      + (!fs.thu && !fs.chi ? '<span style="color:var(--muted)">Chưa có phát sinh</span>' : '')
      + `</div>${limitTxt}</div>`;

    const box = $('#filteredTxList');
    if (!filtered.length) {
      box.innerHTML = `<div class="empty compact"><span class="big">🔎</span>Không có giao dịch phù hợp trong kỳ đang lọc.</div>`;
      return;
    }
    const multiYear = range.from.slice(0, 4) !== range.to.slice(0, 4);
    box.innerHTML = renderTxGroups(filtered, multiYear);
  }

  function setCatFilter(name) {
    catFilter = name || '';
    renderStatFilter();
    const a = $('#catChips .fchip.active');
    if (a) a.scrollIntoView({ block: 'nearest', inline: 'center' });
  }

  // ================== TAB SỔ THU CHI ==================
  function renderHome() {
    $('#monthLabel').textContent = monthText(viewMonth);
    const list = txOfMonth(viewMonth);
    const s = sumOf(list);
    $('#sumThu').textContent = money(s.thu);
    $('#sumChi').textContent = money(s.chi);
    $('#sumBalance').textContent = (s.bal < 0 ? '−' : '') + money(Math.abs(s.bal));

    const pct = s.thu > 0 ? (s.chi / s.thu) * 100 : (s.chi > 0 ? 100 : 0);
    $('#spendPct').textContent = s.thu > 0 ? `${pct.toFixed(1).replace('.', ',')}%` : (s.chi > 0 ? 'Chưa có thu' : '0%');
    const bar = $('#spendBar');
    bar.style.width = Math.min(pct, 100) + '%';
    bar.classList.toggle('over', pct > 100);

    renderLimitCard();

    const box = $('#txList');
    if (!list.length) {
      box.innerHTML = `<div class="empty"><span class="big">📝</span>Chưa có giao dịch nào trong ${monthText(viewMonth).toLowerCase()}.<br>Bấm nút <b>＋</b> để ghi khoản thu hoặc chi đầu tiên.</div>`;
      return;
    }
    box.innerHTML = renderTxGroups(list, false);
  }

  // ================== TAB THỐNG KÊ ==================
  function shortMoney(n) {
    const a = Math.abs(n);
    const s = n < 0 ? '−' : '';
    if (a >= 1e9) return s + (a / 1e9).toFixed(1).replace(/\.0$/, '').replace('.', ',') + 'tỷ';
    if (a >= 1e6) return s + (a / 1e6).toFixed(1).replace(/\.0$/, '').replace('.', ',') + 'tr';
    if (a >= 1e3) return s + Math.round(a / 1e3) + 'k';
    return s + Math.round(a);
  }

  function isoToUtc(iso) { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d); }
  function utcToIso(ms) {
    const d = new Date(ms);
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  }
  function diffDaysInc(from, to) { return Math.max(1, Math.round((isoToUtc(to) - isoToUtc(from)) / 86400000) + 1); }
  function monthsBetween(fromYm, toYm) {
    const out = [];
    let cur = fromYm, guard = 0;
    while (cur <= toYm && guard++ < 120) { out.push(cur); cur = shiftMonth(cur, 1); }
    return out;
  }

  function getStatContext() {
    const today = todayISO();
    if (statPeriod === 'month') {
      const nd = daysInMonth(viewMonth);
      const from = `${viewMonth}-01`, to = `${viewMonth}-${pad(nd)}`;
      const list = txOfMonth(viewMonth);
      const elapsed = viewMonth === monthOf(today) ? Number(today.slice(8, 10)) : nd;
      return {
        period: 'month', mode: 'daily', list, from, to,
        title: monthText(viewMonth),
        rangeText: `01/${viewMonth.slice(5)} – ${pad(nd)}/${viewMonth.slice(5)}/${viewMonth.slice(0, 4)}`,
        avgUnit: 'ngày', avgDiv: elapsed
      };
    }
    if (statPeriod === 'months') {
      const n = Math.max(2, Math.min(36, Math.round(Number(statMonths) || 6)));
      const months = [];
      for (let i = n - 1; i >= 0; i--) months.push(shiftMonth(viewMonth, -i));
      const from = `${months[0]}-01`;
      const last = months[months.length - 1];
      const to = `${last}-${pad(daysInMonth(last))}`;
      const set = new Set(months);
      const list = txs.filter(t => set.has(monthOf(t.date)));
      return {
        period: 'months', mode: 'monthly', list, months, from, to,
        title: `${n} tháng gần nhất`,
        rangeText: `T${Number(months[0].slice(5))}/${months[0].slice(0, 4)} – T${Number(last.slice(5))}/${last.slice(0, 4)}`,
        avgUnit: 'tháng', avgDiv: n
      };
    }
    if (statPeriod === 'year') {
      const y = String(statYear);
      const months = Array.from({ length: 12 }, (_, i) => `${y}-${pad(i + 1)}`);
      const list = txs.filter(t => t.date.slice(0, 4) === y);
      const elapsedM = y === today.slice(0, 4) ? Number(today.slice(5, 7)) : 12;
      return {
        period: 'year', mode: 'monthly', list, months, from: `${y}-01-01`, to: `${y}-12-31`,
        title: `Năm ${y}`,
        rangeText: `01/01/${y} – 31/12/${y}`,
        avgUnit: 'tháng', avgDiv: elapsedM
      };
    }
    // Tùy chọn khoảng ngày
    let from = statFrom || `${viewMonth}-01`;
    let to = statTo || `${viewMonth}-${pad(daysInMonth(viewMonth))}`;
    if (from > to) { const tmp = from; from = to; to = tmp; }
    const list = txs.filter(t => t.date >= from && t.date <= to);
    const days = diffDaysInc(from, to);
    if (days <= 62) {
      return {
        period: 'custom', mode: 'daily', list, from, to,
        title: `${days} ngày tùy chọn`,
        rangeText: `${fmtDate(from)} – ${fmtDate(to)}`,
        avgUnit: 'ngày', avgDiv: days
      };
    }
    const months = monthsBetween(monthOf(from), monthOf(to));
    return {
      period: 'custom', mode: 'monthly', list, months, from, to,
      title: `Khoảng tùy chọn (${months.length} tháng)`,
      rangeText: `${fmtDate(from)} – ${fmtDate(to)}`,
      avgUnit: 'tháng', avgDiv: months.length
    };
  }

  function renderPeriodControls() {
    $$('#statPeriodSeg button').forEach(b => b.classList.toggle('active', b.dataset.period === statPeriod));
    ['month', 'months', 'year', 'custom'].forEach(p => {
      const el = $(`#ctrl-${p}`);
      if (el) el.hidden = p !== statPeriod;
    });
    $('#periodMonthText').textContent = `Đang xem: ${monthText(viewMonth)}`;
    $$('#monthPresets button').forEach(b => b.classList.toggle('active', Number(b.dataset.n) === statMonths));
    if (document.activeElement !== $('#customMonthsInput')) $('#customMonthsInput').value = statMonths;
    $('#yearLabel').textContent = `Năm ${statYear}`;
    if (!$('#statFrom').value) $('#statFrom').value = statFrom;
    if (!$('#statTo').value) $('#statTo').value = statTo;
  }

  function renderStatOverview(ctx) {
    const s = sumOf(ctx.list);
    $('#tcOverviewTitle').textContent = `Tổng quan — ${ctx.title}`;
    $('#tcPeriodRange').textContent = `${ctx.rangeText} · ${ctx.list.length} giao dịch`;
    const pct = s.thu > 0 ? (s.chi / s.thu) * 100 : (s.chi > 0 ? 100 : 0);
    const spendRatio = s.thu > 0 ? pctText(pct) : (s.chi > 0 ? 'Chưa có thu' : '0,0%');
    const saveRatio = s.thu > 0 ? pctText(s.bal / s.thu * 100) : '0,0%';
    const avgChi = ctx.avgDiv > 0 ? s.chi / ctx.avgDiv : 0;

    $('#thuChiOverview').innerHTML = `
      <div class="stat-kpis">
        <div class="skpi thu"><small>Thu nhập</small><b>${money(s.thu)}</b></div>
        <div class="skpi chi"><small>Chi tiêu</small><b>${money(s.chi)}</b></div>
        <div class="skpi bal ${s.bal < 0 ? 'neg' : ''}"><small>${s.bal >= 0 ? 'Còn lại (Tích lũy)' : 'Thâm hụt'}</small><b>${s.bal < 0 ? '−' : '+'}${money(Math.abs(s.bal))}</b></div>
      </div>
      <div class="ratio-box">
        <div class="ratio-head"><span>Tỷ lệ chi / thu: <b>${spendRatio}</b></span><span>Tiết kiệm: <b class="${s.bal >= 0 ? 'thu-text' : 'chi-text'}">${saveRatio}</b></span></div>
        <div class="tc-track"><div class="tc-fill ${pct > 100 ? 'neg' : pct >= 80 ? 'chi' : 'bal'}" style="width:${Math.min(pct, 100)}%"></div></div>
        <div class="ratio-foot">Chi trung bình: <b>${money(avgChi)}/${ctx.avgUnit}</b> <small>(÷ ${ctx.avgDiv} ${ctx.avgUnit})</small></div>
      </div>`;
  }

  function renderTrendDaily(ctx) {
    const startMs = isoToUtc(ctx.from);
    const nd = diffDaysInc(ctx.from, ctx.to);
    const thuDay = new Array(nd).fill(0);
    const chiDay = new Array(nd).fill(0);
    ctx.list.forEach(t => {
      const idx = Math.round((isoToUtc(t.date) - startMs) / 86400000);
      if (idx >= 0 && idx < nd) {
        if (t.type === 'thu') thuDay[idx] += t.amount; else chiDay[idx] += t.amount;
      }
    });
    const cumThu = [], cumChi = [];
    let aT = 0, aC = 0;
    for (let i = 0; i < nd; i++) { aT += thuDay[i]; aC += chiDay[i]; cumThu.push(aT); cumChi.push(aC); }

    $('#trendTitle').textContent = trendView === 'chart' ? 'Diễn biến Thu – Chi lũy kế' : 'Chi tiết theo ngày';
    $('#trendSub').textContent = `${ctx.rangeText} · Đơn vị: đồng`;
    $('#trendLegend').hidden = trendView !== 'chart';
    $('#trendLegend').innerHTML = `<span class="dot thu"></span>Thu tích lũy <span class="dot chi"></span>Chi tích lũy`;
    $('#trendChartWrap').hidden = trendView !== 'chart';
    $('#trendDetailWrap').hidden = trendView !== 'detail';

    const maxY = Math.max(aT, aC);
    if (!maxY) {
      $('#trendChartWrap').innerHTML = `<p class="hint center">Chưa có dữ liệu thu hoặc chi trong kỳ này.</p>`;
      $('#trendDetailWrap').innerHTML = `<p class="hint center">Chưa có giao dịch phát sinh.</p>`;
      $('#trendHint').textContent = '';
      return;
    }

    // 1. Biểu đồ đường SVG
    const W = 360, H = 185, padL = 46, padR = 12, padT = 14, padB = 26;
    const pw = W - padL - padR, ph = H - padT - padB;
    const xOf = (i) => padL + (nd > 1 ? (i / (nd - 1)) * pw : pw / 2);
    const yOf = (v) => padT + ph - (v / maxY) * ph;

    let grid = '';
    for (let k = 0; k <= 3; k++) {
      const val = (maxY * k) / 3;
      const y = yOf(val);
      grid += `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="#e2e8f0" stroke-dasharray="${k ? '3,3' : ''}"/>`;
      grid += `<text x="${padL - 6}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" font-size="10" fill="#64748b">${shortMoney(val)}</text>`;
    }
    const tickIdxs = [...new Set([0, Math.floor((nd - 1) / 3), Math.floor((nd - 1) * 2 / 3), nd - 1])];
    let xLabels = '';
    tickIdxs.forEach(i => {
      const iso = utcToIso(startMs + i * 86400000);
      const lbl = ctx.period === 'month' ? `N${Number(iso.slice(8, 10))}` : `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
      xLabels += `<text x="${xOf(i).toFixed(1)}" y="${H - 6}" text-anchor="middle" font-size="10" fill="#64748b">${lbl}</text>`;
    });
    const pts = (arr) => arr.map((v, i) => `${xOf(i).toFixed(1)},${yOf(v).toFixed(1)}`).join(' ');
    const area = (arr) => `${padL},${(padT + ph).toFixed(1)} ${pts(arr)} ${xOf(nd - 1).toFixed(1)},${(padT + ph).toFixed(1)}`;
    const lastX = xOf(nd - 1).toFixed(1);

    $('#trendChartWrap').innerHTML = `<div class="svg-chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Biểu đồ đường Thu Chi lũy kế">
      ${grid}
      <polygon points="${area(cumThu)}" fill="#16a34a" fill-opacity="0.11"/>
      <polygon points="${area(cumChi)}" fill="#dc2626" fill-opacity="0.11"/>
      <polyline points="${pts(cumThu)}" fill="none" stroke="#16a34a" stroke-width="2.4" stroke-linejoin="round"/>
      <polyline points="${pts(cumChi)}" fill="none" stroke="#dc2626" stroke-width="2.4" stroke-linejoin="round"/>
      <circle cx="${lastX}" cy="${yOf(aT).toFixed(1)}" r="4" fill="#16a34a" stroke="#fff" stroke-width="1.5"/>
      <circle cx="${lastX}" cy="${yOf(aC).toFixed(1)}" r="4" fill="#dc2626" stroke="#fff" stroke-width="1.5"/>
      ${xLabels}
    </svg></div>`;

    // 2. Chi tiết theo ngày (cột chi từng ngày + bảng các ngày có phát sinh)
    const dmax = Math.max(1, ...chiDay);
    const activeDays = [];
    for (let i = nd - 1; i >= 0; i--) {
      if (thuDay[i] || chiDay[i]) {
        const iso = utcToIso(startMs + i * 86400000);
        activeDays.push({ iso, thu: thuDay[i], chi: chiDay[i], bal: thuDay[i] - chiDay[i] });
      }
    }
    const dayBarsHtml = `<div class="day-bars">${chiDay.map((v, i) => {
      const iso = utcToIso(startMs + i * 86400000);
      return `<div class="${v ? '' : 'zero'}" style="height:${v ? Math.max(v / dmax * 100, 3) : 1}%" title="${fmtDate(iso)}: Chi ${num(v)} đ"></div>`;
    }).join('')}</div>`;
    const tableHtml = `<table class="mini-table"><tr><th>Ngày</th><th>Thu</th><th>Chi</th><th>Còn lại</th></tr>`
      + activeDays.map(x => `<tr><td>${x.iso.slice(8, 10)}/${x.iso.slice(5, 7)}</td><td class="thu-text">${num(x.thu)}</td><td class="chi-text">${num(x.chi)}</td><td>${x.bal < 0 ? '−' : ''}${num(Math.abs(x.bal))}</td></tr>`).join('')
      + `<tr><th>Tổng (${activeDays.length} ngày)</th><th class="thu-text">${num(aT)}</th><th class="chi-text">${num(aC)}</th><th>${aT - aC < 0 ? '−' : ''}${num(Math.abs(aT - aC))}</th></tr></table>`;
    $('#trendDetailWrap').innerHTML = dayBarsHtml + tableHtml;

    if (aC) {
      const maxIdx = chiDay.indexOf(Math.max(...chiDay));
      const maxDate = fmtDate(utcToIso(startMs + maxIdx * 86400000));
      $('#trendHint').innerHTML = `Chi nhiều nhất ngày <b>${maxDate}</b> (${money(chiDay[maxIdx])}).`;
    } else {
      $('#trendHint').textContent = 'Chưa có khoản chi nào trong kỳ này.';
    }
  }

  function renderTrendMonthly(ctx) {
    // Gom nhóm theo tháng trong đúng khoảng [ctx.from, ctx.to]
    const ms = ctx.months.map(m => {
      const inM = ctx.list.filter(t => monthOf(t.date) === m);
      return { m, ...sumOf(inM) };
    });
    const max = Math.max(1, ...ms.map(x => Math.max(x.thu, x.chi)));
    const tot = ms.reduce((a, x) => ({ thu: a.thu + x.thu, chi: a.chi + x.chi }), { thu: 0, chi: 0 });
    const totBal = tot.thu - tot.chi;
    const multiYear = new Set(ctx.months.map(m => m.slice(0, 4))).size > 1;

    $('#trendTitle').textContent = trendView === 'chart' ? `Thu – Chi theo tháng (${ctx.months.length} tháng)` : 'Bảng chi tiết theo tháng';
    $('#trendSub').textContent = `${ctx.rangeText} · Đơn vị: đồng`;
    $('#trendLegend').hidden = trendView !== 'chart';
    $('#trendLegend').innerHTML = `<span class="dot thu"></span>Thu nhập <span class="dot chi"></span>Chi tiêu`;
    $('#trendChartWrap').hidden = trendView !== 'chart';
    $('#trendDetailWrap').hidden = trendView !== 'detail';

    const scrollClass = ms.length > 7 ? ' bars-scroll' : '';
    $('#trendChartWrap').innerHTML = `<div class="bars-outer"><div class="bars${scrollClass}">${ms.map(x => {
      const [yy, mm] = x.m.split('-');
      const lbl = multiYear ? `T${Number(mm)}/${yy.slice(2)}` : `T${Number(mm)}`;
      return `<div class="bar-group ${x.m === viewMonth ? 'current' : ''}">
        <div class="b thu" style="height:${x.thu / max * 100}%" title="Thu ${num(x.thu)}">${x.thu ? `<span class="bv">${shortMoney(x.thu)}</span>` : ''}</div>
        <div class="b chi" style="height:${x.chi / max * 100}%" title="Chi ${num(x.chi)}">${x.chi ? `<span class="bv">${shortMoney(x.chi)}</span>` : ''}</div>
        <span class="lbl">${lbl}</span></div>`;
    }).join('')}</div></div>`;
    if (scrollClass) {
      const outer = $('#trendChartWrap .bars-outer');
      if (outer) outer.scrollLeft = outer.scrollWidth;
    }

    const avgT = tot.thu / ctx.avgDiv, avgC = tot.chi / ctx.avgDiv, avgB = avgT - avgC;
    $('#trendDetailWrap').innerHTML = `<table class="mini-table"><tr><th>Tháng</th><th>Thu</th><th>Chi</th><th>Còn lại</th></tr>`
      + ms.map(x => `<tr><td>${monthText(x.m).replace('Tháng ', 'T')}</td><td class="thu-text">${num(x.thu)}</td><td class="chi-text">${num(x.chi)}</td><td>${x.bal < 0 ? '−' : ''}${num(Math.abs(x.bal))}</td></tr>`).join('')
      + `<tr><th>Tổng cộng</th><th class="thu-text">${num(tot.thu)}</th><th class="chi-text">${num(tot.chi)}</th><th>${totBal < 0 ? '−' : ''}${num(Math.abs(totBal))}</th></tr>`
      + `<tr class="avg-row"><td>TB / tháng <small>(÷${ctx.avgDiv})</small></td><td class="thu-text">${num(avgT)}</td><td class="chi-text">${num(avgC)}</td><td>${avgB < 0 ? '−' : ''}${num(Math.abs(avgB))}</td></tr></table>`;

    const peak = ms.reduce((best, x) => x.chi > best.chi ? x : best, { chi: 0, m: '' });
    $('#trendHint').innerHTML = peak.chi
      ? `Tháng chi nhiều nhất: <b>${monthText(peak.m).toLowerCase()}</b> (${money(peak.chi)}).`
      : 'Chưa có dữ liệu chi tiêu trong kỳ này.';
  }

  function renderStats() {
    renderPeriodControls();
    $$('#trendViewSeg button').forEach(b => b.classList.toggle('active', b.dataset.view === trendView));
    const ctx = getStatContext();
    renderStatOverview(ctx);
    if (ctx.mode === 'daily') renderTrendDaily(ctx);
    else renderTrendMonthly(ctx);

    const list = ctx.list.filter(t => t.type === statType);
    const total = list.reduce((s, t) => s + t.amount, 0);
    const map = new Map();
    list.forEach(t => {
      const cur = map.get(t.cat) || { amount: 0, icon: t.icon, count: 0 };
      cur.amount += t.amount; cur.count++;
      map.set(t.cat, cur);
    });
    const entries = [...map.entries()].sort((a, b) => b[1].amount - a[1].amount);

    $('#donutTitle').textContent = `Cơ cấu ${statType === 'chi' ? 'chi tiêu' : 'thu nhập'}`;
    $('#donutTotal').textContent = money(total);

    let acc = 0;
    const stops = entries.map(([, v], i) => {
      const from = acc / total * 360;
      acc += v.amount;
      const to = acc / total * 360;
      return `${PALETTE[i % PALETTE.length]} ${from}deg ${to}deg`;
    });
    $('#donut').style.background = total ? `conic-gradient(${stops.join(',')})` : 'var(--line)';

    $('#catBreakdown').innerHTML = entries.length
      ? entries.map(([cat, v], i) => {
        const p = v.amount / total * 100;
        const c = PALETTE[i % PALETTE.length];
        return `<button class="cat-row" data-cat="${esc(cat)}" data-type="${statType}"><div class="swatch" style="background:${c}"></div>
          <div><div class="name">${esc(v.icon || '')} ${esc(cat)} <small style="color:var(--muted)">(${v.count} lần)</small></div>
          <div class="bar"><div style="width:${p}%;background:${c}"></div></div></div>
          <div class="val">${num(v.amount)}<small>${p.toFixed(1).replace('.', ',')}%</small></div></button>`;
      }).join('')
      : `<p class="hint center">Chưa có dữ liệu ${statType === 'chi' ? 'chi tiêu' : 'thu nhập'} trong kỳ này.</p>`;

    renderStatFilter();
  }

  // ================== TAB CÀI ĐẶT ==================
  function updateLimitSumInfo() {
    const total = parseAmount($('#limitTotal').value);
    const sumCats = $$('#limitCats input').reduce((s, i) => s + parseAmount(i.value), 0);
    const el = $('#limitSumInfo');
    if (!sumCats && !total) { el.textContent = ''; return; }
    let txt = `Tổng hạn mức các mục: <b>${money(sumCats)}</b>`;
    if (total && sumCats > total) txt += ` <span class="chi-text">(vượt hạn mức cả tháng ${money(sumCats - total)})</span>`;
    el.innerHTML = txt;
  }

  function renderSettings() {
    // Hạn mức chi tiêu
    $('#limitTotal').value = limits.total ? num(limits.total) : '';
    const catNames = cats.chi.map(c => ({ icon: c.icon, name: c.name }));
    Object.keys(limits.cats).forEach(n => {
      if (!catNames.some(c => c.name === n)) catNames.push({ icon: catIcon(n), name: n });
    });
    $('#limitCats').innerHTML = catNames.map(c => {
      const v = limits.cats[c.name] ? num(limits.cats[c.name]) : '';
      return `<label class="limit-line"><span>${esc(c.icon)} ${esc(c.name)}</span><input type="text" inputmode="numeric" class="money-input" data-cat="${esc(c.name)}" value="${v}" placeholder="Không giới hạn"></label>`;
    }).join('');
    updateLimitSumInfo();

    $$('#catTypeSeg button').forEach(b => b.classList.toggle('active', b.dataset.type === catType));
    $('#catManage').innerHTML = cats[catType].map(c =>
      `<span class="chip">${esc(c.icon)} ${esc(c.name)}<button data-del="${c.id}" aria-label="Xóa ${esc(c.name)}">✕</button></span>`).join('');
    if (!$('#exportFrom').value) $('#exportFrom').value = `${viewMonth}-01`;
    if (!$('#exportTo').value) $('#exportTo').value = `${viewMonth}-${pad(daysInMonth(viewMonth))}`;
    $('#exportMonth').textContent = `Xuất Excel ${monthText(viewMonth).toLowerCase()}`;
    const s = sumOf(txs);
    $('#statsInfo').innerHTML = `Đang lưu <b>${txs.length}</b> giao dịch · Tổng thu ${money(s.thu)} · Tổng chi ${money(s.chi)}.`;

    // Trạng thái mật khẩu bảo vệ
    const on = hasPassword();
    $('#passBadge').hidden = !on;
    $('#passStatusText').textContent = on ? 'Đang bật' : 'Chưa bật';
    $('#passStatusText').classList.toggle('on', on);
    $('#passActions').innerHTML = on
      ? `<div class="pw-btn-row"><button class="btn outline grow" id="changePassBtn">🔑 Đổi mật khẩu</button><button class="btn danger grow" id="removePassBtn">🔓 Tắt mật khẩu</button></div>`
      : `<button class="btn primary block" id="setPassBtn">🔒 Đặt mật khẩu bảo vệ</button>`;
  }

  // ================== HỘP THOẠI MẬT KHẨU ==================
  let passModalState = null; // { mode: 'verify'|'set'|'change'|'remove', onPass?: fn }

  function openPassModal(mode, desc, onPass) {
    passModalState = { mode, onPass };
    const titles = {
      verify: '🔒 Nhập mật khẩu',
      set: '🔒 Đặt mật khẩu bảo vệ',
      change: '🔑 Đổi mật khẩu',
      remove: '🔓 Tắt mật khẩu bảo vệ'
    };
    $('#passModalTitle').textContent = titles[mode] || 'Mật khẩu';
    $('#passModalDesc').textContent = desc || '';
    $('#passModalDesc').hidden = !desc;
    $('#pwOldWrap').hidden = !(mode === 'change' || mode === 'remove');
    $('#pwNewWrap').hidden = mode === 'remove';
    $('#pwConfirmWrap').hidden = !(mode === 'set' || mode === 'change');
    $('#pwNewLabel').textContent = mode === 'verify' ? 'Mật khẩu' : 'Mật khẩu mới';
    $('#pwNew').placeholder = mode === 'verify' ? 'Nhập mật khẩu của bạn' : 'Tối thiểu 4 ký tự';
    $('#pwOld').value = ''; $('#pwNew').value = ''; $('#pwConfirm').value = '';
    ['#pwOld', '#pwNew', '#pwConfirm'].forEach(sel => { $(sel).type = 'password'; });
    $('#passErr').hidden = true;
    $('#passBackdrop').classList.add('show');
    $('#passModal').classList.add('show');
    setTimeout(() => {
      const first = (mode === 'change' || mode === 'remove') ? $('#pwOld') : $('#pwNew');
      first && first.focus();
    }, 200);
  }

  function closePassModal() {
    $('#passBackdrop').classList.remove('show');
    $('#passModal').classList.remove('show');
    passModalState = null;
    document.activeElement && document.activeElement.blur();
  }

  function showPassErr(msg) {
    const el = $('#passErr');
    el.textContent = msg;
    el.hidden = false;
  }

  function requirePassword(actionLabel, callback) {
    if (!hasPassword()) { callback(); return; }
    openPassModal('verify', `Nhập mật khẩu để ${actionLabel}.`, callback);
  }

  async function submitPassForm(e) {
    e.preventDefault();
    if (!passModalState) return;
    const { mode, onPass } = passModalState;
    const oldVal = $('#pwOld').value;
    const newVal = $('#pwNew').value;
    const cfVal = $('#pwConfirm').value;

    if (mode === 'verify') {
      if (!newVal) { showPassErr('Vui lòng nhập mật khẩu'); return; }
      const h = await hashPassword(newVal, passData.salt);
      if (h !== passData.hash) { showPassErr('Mật khẩu không đúng, vui lòng thử lại'); $('#pwNew').select(); return; }
      const fn = onPass;
      closePassModal();
      if (fn) fn();
      return;
    }

    if (mode === 'change' || mode === 'remove') {
      if (!oldVal) { showPassErr('Vui lòng nhập mật khẩu hiện tại'); return; }
      const h = await hashPassword(oldVal, passData.salt);
      if (h !== passData.hash) { showPassErr('Mật khẩu hiện tại không đúng'); $('#pwOld').select(); return; }
      if (mode === 'remove') {
        passData = null;
        savePass();
        closePassModal();
        renderSettings();
        toast('🔓 Đã tắt mật khẩu bảo vệ');
        return;
      }
    }

    if (newVal.length < 4) { showPassErr('Mật khẩu mới cần ít nhất 4 ký tự'); return; }
    if (newVal !== cfVal) { showPassErr('Mật khẩu nhập lại không khớp'); return; }
    const salt = uid() + Math.random().toString(36).slice(2, 8);
    const hash = await hashPassword(newVal, salt);
    passData = { salt, hash, updatedAt: Date.now() };
    savePass();
    closePassModal();
    renderSettings();
    toast(mode === 'set' ? '🔒 Đã bật mật khẩu bảo vệ' : '🔑 Đã đổi mật khẩu thành công');
  }

  function renderAll() { renderHome(); renderStats(); renderSettings(); }

  // ================== BẢNG NHẬP GIAO DỊCH ==================
  const QUICK = [10000, 20000, 50000, 100000, 200000, 500000, 1000000];

  function setFormType(type) {
    formType = type;
    $$('#formTypeSeg button').forEach(b => b.classList.toggle('active', b.dataset.type === type));
    $('#amountInput').classList.toggle('thu', type === 'thu');
    if (!cats[type].some(c => c.name === selectedCat)) selectedCat = null;
    renderCatGrid();
  }
  function renderCatGrid() {
    $('#catGrid').innerHTML = cats[formType].map(c =>
      `<button type="button" class="cat-btn ${c.name === selectedCat ? 'active' : ''}" data-cat="${esc(c.name)}"><span>${esc(c.icon)}</span>${esc(c.name)}</button>`).join('');
  }
  function parseAmount(str) { return Number(String(str).replace(/\D/g, '')) || 0; }
  function formatMoneyEl(el) {
    const digits = el.value.replace(/\D/g, '').replace(/^0+/, '').slice(0, 13);
    el.value = digits ? Number(digits).toLocaleString('vi-VN') : '';
  }
  function formatAmountInput() { formatMoneyEl($('#amountInput')); }

  function openSheet(tx) {
    editingId = tx ? tx.id : null;
    $('#sheetTitle').textContent = tx ? 'Sửa giao dịch' : 'Thêm giao dịch';
    $('#deleteTx').hidden = !tx;
    selectedCat = tx ? tx.cat : null;
    setFormType(tx ? tx.type : formType);
    $('#amountInput').value = tx ? num(tx.amount) : '';
    const today = todayISO();
    $('#dateInput').value = tx ? tx.date : (monthOf(today) === viewMonth ? today : `${viewMonth}-01`);
    $('#noteInput').value = tx ? (tx.note || '') : '';
    $('#sheetBackdrop').classList.add('show');
    $('#txSheet').classList.add('show');
    if (!tx) setTimeout(() => $('#amountInput').focus(), 300);
  }
  function closeSheet() {
    $('#sheetBackdrop').classList.remove('show');
    $('#txSheet').classList.remove('show');
    document.activeElement && document.activeElement.blur();
  }

  function submitForm(e) {
    e.preventDefault();
    const amount = parseAmount($('#amountInput').value);
    if (amount <= 0) { toast('Vui lòng nhập số tiền lớn hơn 0'); $('#amountInput').focus(); return; }
    if (!selectedCat) { toast('Vui lòng chọn danh mục'); return; }
    const date = $('#dateInput').value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { toast('Vui lòng chọn ngày'); return; }
    const catObj = cats[formType].find(c => c.name === selectedCat);
    const data = {
      type: formType, amount, cat: selectedCat, icon: catObj ? catObj.icon : '📦',
      date, note: $('#noteInput').value.trim()
    };
    let okMsg;
    if (editingId) {
      const t = txs.find(x => x.id === editingId);
      Object.assign(t, data);
      okMsg = '✅ Đã cập nhật giao dịch';
    } else {
      txs.push({ id: uid(), created: Date.now(), ...data });
      okMsg = `✅ Đã ghi ${formType === 'thu' ? 'khoản thu' : 'khoản chi'} ${money(amount)}`;
    }
    save();
    viewMonth = monthOf(date);
    closeSheet();
    renderAll();
    const warn = limitWarning(data);
    toast(warn ? `${okMsg}\n${warn}` : okMsg, warn ? 4200 : 2400);
  }

  function deleteCurrent() {
    if (!editingId) return;
    if (!confirm('Bạn có chắc muốn xóa giao dịch này?')) return;
    txs = txs.filter(t => t.id !== editingId);
    save();
    closeSheet();
    renderAll();
    toast('🗑️ Đã xóa giao dịch');
  }

  // ================== XUẤT EXCEL & SAO LƯU ==================
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  async function saveFile(bytes, filename, mime) {
    // Khi chạy trong app Android (.apk): lưu thẳng vào thư mục Tải xuống & mở bảng chia sẻ
    if (window.AndroidBridge && typeof window.AndroidBridge.saveFile === 'function') {
      try {
        let bin = '';
        for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
        window.AndroidBridge.saveFile(btoa(bin), filename, mime);
        return;
      } catch (err) {
        console.error(err);
        toast('⚠️ Không lưu được tệp trên thiết bị');
        return;
      }
    }
    const blob = new Blob([bytes], { type: mime });
    // iPhone: dùng bảng Chia sẻ để "Lưu vào Tệp" hoặc gửi Zalo/Email
    if (isIOS && navigator.canShare) {
      try {
        const file = new File([blob], filename, { type: mime });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file], title: filename });
          return;
        }
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast(`📥 Đã tải: ${filename}`);
  }

  const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

  function doExport(list, title, rangeText, filename, extra) {
    if (!list.length) { toast('Không có giao dịch nào để xuất'); return; }
    try {
      const bytes = window.ThuChiExport.build(list, Object.assign({ title, rangeText }, extra || {}));
      saveFile(bytes, filename, XLSX_MIME);
    } catch (err) {
      console.error(err);
      toast('⚠️ Lỗi khi tạo file Excel');
    }
  }

  function exportMonth() {
    const list = txOfMonth(viewMonth);
    const [y, m] = viewMonth.split('-');
    doExport(list, `SỔ THU CHI ${monthText(viewMonth).toUpperCase()}`,
      `Từ 01/${m}/${y} đến ${daysInMonth(viewMonth)}/${m}/${y}`, `SoThuChi_${y}-${m}.xlsx`, { limits });
  }
  function exportRange() {
    const from = $('#exportFrom').value, to = $('#exportTo').value;
    if (!from || !to) { toast('Vui lòng chọn đủ ngày bắt đầu và kết thúc'); return; }
    if (from > to) { toast('Ngày bắt đầu phải trước ngày kết thúc'); return; }
    const list = txs.filter(t => t.date >= from && t.date <= to);
    doExport(list, 'SỔ THU CHI', `Từ ${fmtDate(from)} đến ${fmtDate(to)}`, `SoThuChi_${from}_den_${to}.xlsx`);
  }
  function exportAll() {
    if (!txs.length) { toast('Không có giao dịch nào để xuất'); return; }
    const dates = txs.map(t => t.date).sort();
    doExport(txs, 'SỔ THU CHI — TOÀN BỘ DỮ LIỆU',
      `Từ ${fmtDate(dates[0])} đến ${fmtDate(dates[dates.length - 1])}`, `SoThuChi_TatCa_${todayISO()}.xlsx`, { limits });
  }

  function downloadTemplate() {
    const d = todayISO();
    const sample = [
      { id: '1', type: 'thu', amount: 15000000, cat: 'Lương', icon: '💰', date: d, note: 'Ví dụ khoản thu (xóa hoặc sửa lại)', created: 1 },
      { id: '2', type: 'chi', amount: 3500000, cat: 'Tiền nhà', icon: '🏠', date: d, note: 'Ví dụ tiền nhà', created: 2 },
      { id: '3', type: 'chi', amount: 55000, cat: 'Ăn hàng', icon: '🍜', date: d, note: 'Ví dụ ăn trưa', created: 3 }
    ];
    doExport(sample, 'FILE MẪU NHẬP SỔ THU CHI', 'Điền thêm dòng vào bảng dưới rồi nạp lại vào app', 'Mau_SoThuChi.xlsx', { limits });
  }

  let importMode = 'merge';
  const txSignature = (t) => `${t.date}|${t.type}|${t.amount}|${t.cat.trim().toLowerCase()}|${(t.note || '').trim().toLowerCase()}`;

  async function importFromExcel(file) {
    try {
      const buf = await file.arrayBuffer();
      const wb = await window.XLSX_READER.parse(buf);
      const parsed = window.XLSX_READER.extractThuChi(wb);
      if (!parsed.txs.length) {
        toast('⚠️ Không tìm thấy giao dịch hợp lệ nào trong file Excel', 3500);
        return;
      }

      const existingKeys = new Set(txs.map(txSignature));
      let toAdd = parsed.txs;
      let dupCount = 0;
      if (importMode === 'merge') {
        toAdd = [];
        for (const item of parsed.txs) {
          const k = txSignature(item);
          if (existingKeys.has(k)) { dupCount++; continue; }
          existingKeys.add(k);
          toAdd.push(item);
        }
        if (!toAdd.length && !parsed.limits) {
          toast(`ℹ️ Tất cả ${parsed.txs.length} giao dịch trong file đều đã có sẵn`, 3500);
          return;
        }
      }

      const addSum = sumOf(toAdd);
      const modeText = importMode === 'merge'
        ? `GỘP THÊM ${toAdd.length} giao dịch mới` + (dupCount ? ` (bỏ qua ${dupCount} dòng đã có)` : '')
        : `THAY THẾ toàn bộ ${txs.length} giao dịch hiện có bằng ${parsed.txs.length} giao dịch từ file Excel`;
      const limNote = parsed.limits ? '\n• Có kèm dữ liệu hạn mức chi tiêu' : '';
      const skipNote = parsed.skipped ? `\n• Bỏ qua ${parsed.skipped} dòng không hợp lệ` : '';

      const msg = `Đọc được ${parsed.txs.length} giao dịch từ "${file.name}".\n`
        + `• ${modeText}\n`
        + `• Thu: ${money(addSum.thu)} · Chi: ${money(addSum.chi)}`
        + limNote + skipNote + '\n\nTiếp tục?';
      if (!confirm(msg)) return;

      // Tự thêm các danh mục mới chưa có vào danh sách
      const newItems = (importMode === 'replace' ? parsed.txs : toAdd).map((item, idx) => {
        if (!cats[item.type].some(c => c.name.toLowerCase() === item.cat.toLowerCase())) {
          cats[item.type].push({ id: uid(), icon: '🏷️', name: item.cat });
        }
        const matched = cats[item.type].find(c => c.name.toLowerCase() === item.cat.toLowerCase());
        return {
          id: uid(),
          created: Date.now() + idx,
          type: item.type,
          amount: item.amount,
          cat: matched ? matched.name : item.cat,
          icon: matched ? matched.icon : '🏷️',
          date: item.date,
          note: item.note || ''
        };
      });

      if (importMode === 'replace') txs = newItems;
      else txs = txs.concat(newItems);

      if (parsed.limits && (importMode === 'replace' || (!limits.total && !Object.keys(limits.cats).length))) {
        limits = normLimits(parsed.limits);
      }

      // Chuyển tới tháng mới nhất trong các giao dịch vừa nhập
      if (newItems.length) {
        const latestDate = newItems.map(x => x.date).sort().pop();
        viewMonth = monthOf(latestDate);
      }
      save();
      renderAll();
      toast(`✅ Đã nhập ${newItems.length} giao dịch từ Excel`, 3500);
    } catch (err) {
      console.error(err);
      toast('⚠️ Không đọc được file Excel: ' + (err && err.message ? err.message : 'Sai định dạng'), 4200);
    }
  }

  function backup() {
    const data = { app: 'so-thu-chi', version: 2, exportedAt: new Date().toISOString(), txs, cats, limits };
    saveFile(new TextEncoder().encode(JSON.stringify(data, null, 1)), `SaoLuu_SoThuChi_${todayISO()}.json`, 'application/json');
  }
  function restore(file) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(reader.result);
        if (!data || !Array.isArray(data.txs)) throw new Error('Sai định dạng');
        const valid = data.txs.filter(t => t && (t.type === 'thu' || t.type === 'chi') && Number(t.amount) > 0 && /^\d{4}-\d{2}-\d{2}$/.test(t.date));
        if (!confirm(`File sao lưu có ${valid.length} giao dịch.\nKhôi phục sẽ THAY THẾ toàn bộ dữ liệu hiện tại (${txs.length} giao dịch). Tiếp tục?`)) return;
        txs = valid.map(t => ({ id: t.id || uid(), created: t.created || Date.now(), type: t.type, amount: Math.round(Number(t.amount)), cat: String(t.cat || 'Khác'), icon: t.icon || '📦', date: t.date, note: String(t.note || '') }));
        if (data.cats && Array.isArray(data.cats.thu) && Array.isArray(data.cats.chi)) cats = data.cats;
        if (data.limits) limits = normLimits(data.limits);
        save();
        renderAll();
        toast(`✅ Đã khôi phục ${txs.length} giao dịch`);
      } catch {
        toast('⚠️ File sao lưu không hợp lệ');
      }
    };
    reader.readAsText(file);
  }

  // ================== GẮN SỰ KIỆN ==================
  function switchTab(name) {
    $$('.tab').forEach(t => t.classList.toggle('active', t.id === 'tab-' + name));
    $$('.bottom-nav button').forEach(b => b.classList.toggle('active', b.dataset.tab === name));
    $('#fab').style.display = name === 'home' ? '' : 'none';
    window.scrollTo({ top: 0 });
  }

  function changeMonth(ym) {
    viewMonth = ym;
    statYear = Number(ym.slice(0, 4));
    $('#exportFrom').value = ''; $('#exportTo').value = '';
    renderAll();
  }

  $('#prevMonth').addEventListener('click', () => changeMonth(shiftMonth(viewMonth, -1)));
  $('#nextMonth').addEventListener('click', () => changeMonth(shiftMonth(viewMonth, 1)));
  $('#monthLabel').addEventListener('click', () => {
    const p = $('#monthPicker');
    p.value = viewMonth;
    if (p.showPicker) { try { p.showPicker(); return; } catch { /* bỏ qua */ } }
    const v = prompt('Nhập tháng cần xem (MM/YYYY):', `${viewMonth.slice(5)}/${viewMonth.slice(0, 4)}`);
    const m = v && v.match(/^\s*(\d{1,2})\s*[\/\-.]\s*(\d{4})\s*$/);
    if (m && +m[1] >= 1 && +m[1] <= 12) changeMonth(`${m[2]}-${pad(+m[1])}`);
  });
  $('#monthPicker').addEventListener('change', (e) => { if (e.target.value) changeMonth(e.target.value); });

  $$('.bottom-nav button').forEach(b => b.addEventListener('click', () => switchTab(b.dataset.tab)));
  $('#searchBox').addEventListener('input', renderStatFilter);
  $('#typeFilter').addEventListener('change', renderStatFilter);
  $('#filterPeriodSeg').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    filterPeriod = b.dataset.fp;
    renderStatFilter();
  });
  $('#filterFrom').addEventListener('change', (e) => { if (e.target.value) { filterFrom = e.target.value; renderStatFilter(); } });
  $('#filterTo').addEventListener('change', (e) => { if (e.target.value) { filterTo = e.target.value; renderStatFilter(); } });
  $('#catChips').addEventListener('click', (e) => {
    const b = e.target.closest('.fchip'); if (!b) return;
    setCatFilter(b.dataset.cat);
  });
  $('#clearFilter').addEventListener('click', () => {
    $('#searchBox').value = '';
    $('#typeFilter').value = 'all';
    filterPeriod = 'this_month';
    catFilter = '';
    renderStatFilter();
  });
  $('#limitCard').addEventListener('click', (e) => {
    if (e.target.closest('[data-toggle-limits]')) {
      limitExpanded = !limitExpanded;
      renderLimitCard();
      return;
    }
    const go = e.target.closest('[data-goto]');
    if (go) { switchTab(go.dataset.goto); return; }
    const row = e.target.closest('.limit-row[data-cat]');
    if (row) {
      const curYm = monthOf(todayISO());
      const prevYm = shiftMonth(curYm, -1);
      if (viewMonth === curYm) filterPeriod = 'this_month';
      else if (viewMonth === prevYm) filterPeriod = 'prev_month';
      else {
        filterPeriod = 'custom';
        filterFrom = `${viewMonth}-01`;
        filterTo = `${viewMonth}-${pad(daysInMonth(viewMonth))}`;
        $('#filterFrom').value = filterFrom;
        $('#filterTo').value = filterTo;
      }
      $('#typeFilter').value = 'chi';
      catFilter = row.dataset.cat;
      switchTab('stats');
      renderStatFilter();
      setTimeout(() => $('#statFilterCard').scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
    }
  });
  $('#catBreakdown').addEventListener('click', (e) => {
    const row = e.target.closest('.cat-row[data-cat]'); if (!row) return;
    const ctx = getStatContext();
    const curYm = monthOf(todayISO());
    const prevYm = shiftMonth(curYm, -1);
    if (ctx.period === 'month' && viewMonth === curYm) filterPeriod = 'this_month';
    else if (ctx.period === 'month' && viewMonth === prevYm) filterPeriod = 'prev_month';
    else {
      filterPeriod = 'custom';
      filterFrom = ctx.from;
      filterTo = ctx.to;
      $('#filterFrom').value = filterFrom;
      $('#filterTo').value = filterTo;
    }
    $('#typeFilter').value = row.dataset.type || 'all';
    catFilter = row.dataset.cat;
    renderStatFilter();
    $('#statFilterCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  $('#limitSettings').addEventListener('input', (e) => {
    if (!e.target.classList.contains('money-input')) return;
    formatMoneyEl(e.target);
    updateLimitSumInfo();
  });
  $('#saveLimits').addEventListener('click', () => {
    const next = { total: parseAmount($('#limitTotal').value), cats: {} };
    $$('#limitCats input').forEach(inp => {
      const v = parseAmount(inp.value);
      if (v > 0) next.cats[inp.dataset.cat] = v;
    });
    limits = next;
    save();
    renderAll();
    toast('✅ Đã lưu hạn mức chi tiêu');
  });
  const onTxClick = (e) => {
    const b = e.target.closest('.tx');
    if (b) openSheet(txs.find(t => t.id === b.dataset.id));
  };
  $('#txList').addEventListener('click', onTxClick);
  $('#filteredTxList').addEventListener('click', onTxClick);

  $('#statPeriodSeg').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    statPeriod = b.dataset.period;
    trendView = 'chart';
    renderStats();
  });
  $('#monthPresets').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-n]'); if (!b) return;
    statMonths = Number(b.dataset.n);
    $('#customMonthsInput').value = statMonths;
    renderStats();
  });
  $('#customMonthsInput').addEventListener('change', (e) => {
    const v = Math.max(2, Math.min(36, Math.round(Number(e.target.value) || 6)));
    statMonths = v;
    e.target.value = v;
    renderStats();
  });
  $('#prevYear').addEventListener('click', () => { statYear--; renderStats(); });
  $('#nextYear').addEventListener('click', () => { statYear++; renderStats(); });
  $('#statFrom').addEventListener('change', (e) => { if (e.target.value) { statFrom = e.target.value; renderStats(); } });
  $('#statTo').addEventListener('change', (e) => { if (e.target.value) { statTo = e.target.value; renderStats(); } });
  $('#trendViewSeg').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    trendView = b.dataset.view;
    renderStats();
  });

  $('#statTypeSeg').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    statType = b.dataset.type;
    $$('#statTypeSeg button').forEach(x => x.classList.toggle('active', x === b));
    renderStats();
  });

  $('#fab').addEventListener('click', () => openSheet(null));
  $('#closeSheet').addEventListener('click', closeSheet);
  $('#sheetBackdrop').addEventListener('click', closeSheet);
  $('#formTypeSeg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setFormType(b.dataset.type); });
  $('#catGrid').addEventListener('click', (e) => {
    const b = e.target.closest('.cat-btn'); if (!b) return;
    selectedCat = b.dataset.cat;
    renderCatGrid();
  });
  $('#amountInput').addEventListener('input', formatAmountInput);
  $('#quickAmounts').innerHTML = QUICK.map(v => `<button type="button" data-v="${v}">${v >= 1000000 ? (v / 1000000) + ' triệu' : (v / 1000) + 'k'}</button>`).join('');
  $('#quickAmounts').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    $('#amountInput').value = num(Number(b.dataset.v));
  });
  $('#txForm').addEventListener('submit', submitForm);
  $('#deleteTx').addEventListener('click', deleteCurrent);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { closeSheet(); closePassModal(); }
  });

  $('#exportMonth').addEventListener('click', exportMonth);
  $('#exportRange').addEventListener('click', exportRange);
  $('#exportAll').addEventListener('click', exportAll);
  $('#importModeSeg').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    importMode = b.dataset.mode;
    $$('#importModeSeg button').forEach(x => x.classList.toggle('active', x === b));
    $('#importExcelBtn').textContent = importMode === 'merge'
      ? '📥 Thêm dữ liệu từ file Excel (.xlsx)'
      : '📥 Khôi phục (thay thế) từ Excel (.xlsx)';
  });
  $('#importExcelBtn').addEventListener('click', () => {
    const act = importMode === 'merge' ? 'thêm dữ liệu từ file Excel' : 'khôi phục (thay thế) dữ liệu từ file Excel';
    requirePassword(act, () => $('#importExcelFile').click());
  });
  $('#importExcelFile').addEventListener('change', (e) => {
    if (e.target.files[0]) importFromExcel(e.target.files[0]);
    e.target.value = '';
  });
  $('#downloadTemplateBtn').addEventListener('click', downloadTemplate);
  $('#backupBtn').addEventListener('click', () => requirePassword('tải file sao lưu dữ liệu', backup));
  $('#restoreBtn').addEventListener('click', () => requirePassword('khôi phục dữ liệu từ file sao lưu', () => $('#restoreFile').click()));
  $('#restoreFile').addEventListener('change', (e) => { if (e.target.files[0]) restore(e.target.files[0]); e.target.value = ''; });
  $('#clearBtn').addEventListener('click', () => {
    if (!txs.length) { toast('Chưa có dữ liệu để xóa'); return; }
    requirePassword('xóa toàn bộ dữ liệu', () => {
      if (!confirm(`Xóa TOÀN BỘ ${txs.length} giao dịch? Hành động này không thể hoàn tác.`)) return;
      if (!confirm('Bạn đã sao lưu chưa? Bấm OK để xóa vĩnh viễn.')) return;
      txs = []; save(); renderAll(); toast('🗑️ Đã xóa toàn bộ dữ liệu');
    });
  });

  $('#passActions').addEventListener('click', (e) => {
    if (e.target.closest('#setPassBtn')) {
      openPassModal('set', 'Mật khẩu sẽ được hỏi mỗi khi Sao lưu, Nhập/Khôi phục hoặc Xóa toàn bộ dữ liệu.');
    } else if (e.target.closest('#changePassBtn')) {
      openPassModal('change', 'Nhập mật khẩu hiện tại và mật khẩu mới.');
    } else if (e.target.closest('#removePassBtn')) {
      openPassModal('remove', 'Nhập mật khẩu hiện tại để tắt khóa bảo vệ.');
    }
  });
  $('#closePassModal').addEventListener('click', closePassModal);
  $('#cancelPassModal').addEventListener('click', closePassModal);
  $('#passBackdrop').addEventListener('click', closePassModal);
  $('#passForm').addEventListener('submit', submitPassForm);
  $('#passForm').addEventListener('click', (e) => {
    const eye = e.target.closest('.pw-eye'); if (!eye) return;
    const inp = $(`#${eye.dataset.for}`);
    if (inp) inp.type = inp.type === 'password' ? 'text' : 'password';
  });

  $('#catTypeSeg').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    catType = b.dataset.type; renderSettings();
  });
  $('#catManage').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-del]'); if (!b) return;
    if (cats[catType].length <= 1) { toast('Cần giữ lại ít nhất 1 danh mục'); return; }
    const c = cats[catType].find(x => x.id === b.dataset.del);
    if (!confirm(`Xóa danh mục "${c.name}"? Các giao dịch cũ vẫn được giữ nguyên.`)) return;
    cats[catType] = cats[catType].filter(x => x.id !== c.id);
    save(); renderSettings(); renderCatGrid();
  });
  $('#addCatBtn').addEventListener('click', () => {
    const name = $('#newCatName').value.trim();
    const icon = $('#newCatIcon').value.trim() || '🏷️';
    if (!name) { toast('Vui lòng nhập tên danh mục'); return; }
    if (cats[catType].some(c => c.name.toLowerCase() === name.toLowerCase())) { toast('Danh mục này đã có'); return; }
    cats[catType].push({ id: uid(), icon, name });
    $('#newCatName').value = ''; $('#newCatIcon').value = '';
    save(); renderSettings(); renderCatGrid();
    toast(`✅ Đã thêm danh mục "${name}"`);
  });

  // ================== CÀI ĐẶT ỨNG DỤNG (PWA) ==================
  let deferredPrompt = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    $('#installBtn').hidden = false;
  });
  $('#installBtn').addEventListener('click', async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    deferredPrompt = null;
    $('#installBtn').hidden = true;
  });
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol) && !window.AndroidBridge) {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

  // Khi chạy trong app Android (.apk): ẩn hướng dẫn cài PWA và hỗ trợ nút Quay lại
  if (window.AndroidBridge) {
    const installCard = $('#installBtn') && $('#installBtn').closest('.card');
    if (installCard) {
      installCard.querySelector('.card-title').textContent = '📱 Thông tin ứng dụng';
      const ul = installCard.querySelector('ul');
      if (ul) ul.hidden = true;
    }
    window.__handleBack = () => {
      if ($('#passModal').classList.contains('show')) { closePassModal(); return true; }
      if ($('#txSheet').classList.contains('show')) { closeSheet(); return true; }
      if (!$('#tab-home').classList.contains('active')) { switchTab('home'); return true; }
      return false;
    };
  }

  setFormType('chi');
  const [startTab, startSub] = location.hash.slice(1).split(':');
  if (['month', 'months', 'year', 'custom'].includes(startSub)) statPeriod = startSub;
  renderAll();
  if (['home', 'stats', 'settings'].includes(startTab)) switchTab(startTab);
  if (startTab === 'add') openSheet(null);
})();
