/* Sổ Thu Chi — logic ứng dụng */
(function () {
  'use strict';

  // ================== DỮ LIỆU & LƯU TRỮ ==================
  const KEY_TX = 'sothuchi.tx.v1';
  const KEY_CATS = 'sothuchi.cats.v2';   // v2: bộ danh mục mới theo yêu cầu
  const KEY_LIMITS = 'sothuchi.limits.v1';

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
    catLimits
      .map(([name, lim]) => ({ name, lim, spent: map[name] || 0 }))
      .sort((a, b) => b.spent / b.lim - a.spent / a.lim)
      .forEach(x => { html += limitRowHtml(catIcon(x.name), x.name, x.spent, x.lim, x.name); });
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

  // ================== LỌC THEO DANH MỤC ==================
  function renderCatChips(tf) {
    const names = [];
    const push = (n) => { if (!names.includes(n)) names.push(n); };
    const types = tf === 'all' ? ['chi', 'thu'] : [tf];
    types.forEach(ty => {
      cats[ty].forEach(c => push(c.name));
      txs.forEach(t => { if (t.type === ty) push(t.cat); }); // cả mục cũ đã xóa nhưng còn giao dịch
    });
    if (catFilter && !names.includes(catFilter)) catFilter = '';
    $('#catChips').innerHTML = `<button class="fchip ${catFilter ? '' : 'active'}" data-cat="">Tất cả mục</button>`
      + names.map(n => `<button class="fchip ${n === catFilter ? 'active' : ''}" data-cat="${esc(n)}">${esc(catIcon(n))} ${esc(n)}</button>`).join('');
  }
  function setCatFilter(name) {
    catFilter = name || '';
    renderHome();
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

    const q = $('#searchBox').value.trim().toLowerCase();
    const qDigits = q.replace(/\D/g, '');
    const tf = $('#typeFilter').value;
    const scope = $('#scopeFilter').value;
    renderCatChips(tf);
    const cf = catFilter;
    const base = scope === 'all' ? txs : list;
    const filtered = base.filter(t =>
      (tf === 'all' || t.type === tf) &&
      (!cf || t.cat === cf) &&
      (!q || t.cat.toLowerCase().includes(q) || (t.note || '').toLowerCase().includes(q) || (qDigits.length >= 3 && String(t.amount).includes(qDigits))));

    // Thanh tóm tắt kết quả lọc
    const info = $('#filterInfo');
    const filtering = q || tf !== 'all' || cf || scope === 'all';
    info.hidden = !filtering;
    if (filtering) {
      const fs = sumOf(filtered);
      const parts = [];
      if (cf) parts.push(`mục <b>${esc(cf)}</b>`);
      if (tf !== 'all') parts.push(tf === 'thu' ? 'khoản thu' : 'khoản chi');
      if (q) parts.push(`từ khóa “${esc(q)}”`);
      parts.push(scope === 'all' ? 'mọi tháng' : monthText(viewMonth).toLowerCase());
      let limitTxt = '';
      if (cf && scope !== 'all' && limits.cats[cf]) {
        const lim = limits.cats[cf];
        const left = lim - fs.chi;
        limitTxt = `<div>Hạn mức ${money(lim)} · ${left >= 0 ? `còn lại <b class="thu-text">${money(left)}</b>` : `vượt <b class="chi-text">${money(-left)}</b>`}</div>`;
      }
      info.innerHTML = `<div class="fi-main"><div>🔎 Lọc theo ${parts.join(' · ')}</div>
        <div><b>${filtered.length}</b> giao dịch`
        + (fs.thu ? ` · Thu <b class="thu-text">${money(fs.thu)}</b>` : '')
        + (fs.chi ? ` · Chi <b class="chi-text">${money(fs.chi)}</b>` : '')
        + `</div>${limitTxt}</div><button class="fi-clear" id="clearFilter">Bỏ lọc</button>`;
    }

    const box = $('#txList');
    if (!filtered.length) {
      box.innerHTML = (base.length || filtering)
        ? `<div class="empty"><span class="big">🔎</span>Không tìm thấy giao dịch phù hợp.</div>`
        : `<div class="empty"><span class="big">📝</span>Chưa có giao dịch nào trong ${monthText(viewMonth).toLowerCase()}.<br>Bấm nút <b>＋</b> để ghi khoản thu hoặc chi đầu tiên.</div>`;
      return;
    }

    const groups = new Map();
    filtered.sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : (b.created || 0) - (a.created || 0))
      .forEach(t => { if (!groups.has(t.date)) groups.set(t.date, []); groups.get(t.date).push(t); });

    const today = todayISO();
    const yd = new Date(); yd.setDate(yd.getDate() - 1);
    const yesterday = `${yd.getFullYear()}-${pad(yd.getMonth() + 1)}-${pad(yd.getDate())}`;

    let html = '';
    for (const [date, items] of groups) {
      const [y, m, d] = date.split('-').map(Number);
      const wd = WEEKDAYS[new Date(y, m - 1, d).getDay()];
      const label = date === today ? 'Hôm nay' : date === yesterday ? 'Hôm qua' : wd;
      const ds = sumOf(items);
      const showYear = scope === 'all' ? `/${y}` : '';
      html += `<div class="day-group"><div class="day-head"><div><b>${label}</b> · ${pad(d)}/${pad(m)}${showYear}</div><div class="day-sum">`
        + (ds.thu ? `<span class="thu-text">+${num(ds.thu)}</span>` : '')
        + (ds.chi ? `<span class="chi-text">−${num(ds.chi)}</span>` : '')
        + `</div></div>`;
      for (const t of items) {
        html += `<button class="tx" data-id="${t.id}">
          <div class="tx-icon ${t.type}">${esc(t.icon || '📦')}</div>
          <div class="tx-main"><div class="tx-cat">${esc(t.cat)}</div>${t.note ? `<div class="tx-note">${esc(t.note)}</div>` : ''}</div>
          <div class="tx-amt ${t.type}-text">${t.type === 'thu' ? '+' : '−'}${num(t.amount)}</div>
        </button>`;
      }
      html += `</div>`;
    }
    box.innerHTML = html;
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

  function renderThuChiOverview(monthList) {
    $('#tcOverviewTitle').textContent = `Biểu đồ so sánh Thu – Chi — ${monthText(viewMonth).toLowerCase()}`;
    const s = sumOf(monthList);
    const maxVal = Math.max(1, s.thu, s.chi, Math.abs(s.bal));
    const thuW = s.thu ? Math.max(s.thu / maxVal * 100, 2) : 0;
    const chiW = s.chi ? Math.max(s.chi / maxVal * 100, 2) : 0;
    const balW = s.bal ? Math.max(Math.abs(s.bal) / maxVal * 100, 2) : 0;
    const spendRatio = s.thu > 0 ? pctText(s.chi / s.thu * 100) : (s.chi > 0 ? 'Chưa có thu' : '0,0%');
    const saveRatio = s.thu > 0 ? pctText(s.bal / s.thu * 100) : '0,0%';
    $('#thuChiOverview').innerHTML = `
      <div class="tc-row">
        <div class="tc-row-head"><span>▲ Tổng thu nhập</span><b class="thu-text">${money(s.thu)}</b></div>
        <div class="tc-track"><div class="tc-fill thu" style="width:${thuW}%"></div></div>
      </div>
      <div class="tc-row">
        <div class="tc-row-head"><span>▼ Tổng chi tiêu</span><b class="chi-text">${money(s.chi)}</b></div>
        <div class="tc-track"><div class="tc-fill chi" style="width:${chiW}%"></div></div>
      </div>
      <div class="tc-row">
        <div class="tc-row-head"><span>${s.bal >= 0 ? '💰 Còn lại (Tích lũy)' : '⚠️ Thâm hụt (Chi vượt Thu)'}</span>
          <b class="${s.bal >= 0 ? 'thu-text' : 'chi-text'}">${s.bal < 0 ? '−' : '+'}${money(Math.abs(s.bal))}</b></div>
        <div class="tc-track"><div class="tc-fill ${s.bal >= 0 ? 'bal' : 'neg'}" style="width:${balW}%"></div></div>
      </div>
      <div class="tc-kpis">
        <div class="tc-kpi"><small>Tỷ lệ chi / thu</small><b class="${s.chi > s.thu ? 'chi-text' : ''}">${spendRatio}</b></div>
        <div class="tc-kpi"><small>Tỷ lệ tiết kiệm</small><b class="${s.bal >= 0 ? 'thu-text' : 'chi-text'}">${saveRatio}</b></div>
      </div>`;
  }

  function renderFlowChart(monthList, nd) {
    $('#flowTitle').innerHTML = `Diễn biến Thu – Chi lũy kế — ${monthText(viewMonth).toLowerCase()} <small>(đơn vị: đồng)</small>`;
    const thuDay = new Array(nd).fill(0);
    const chiDay = new Array(nd).fill(0);
    monthList.forEach(t => {
      const idx = Number(t.date.slice(8, 10)) - 1;
      if (idx >= 0 && idx < nd) {
        if (t.type === 'thu') thuDay[idx] += t.amount; else chiDay[idx] += t.amount;
      }
    });
    const cumThu = [], cumChi = [];
    let aT = 0, aC = 0;
    for (let i = 0; i < nd; i++) { aT += thuDay[i]; aC += chiDay[i]; cumThu.push(aT); cumChi.push(aC); }

    const maxY = Math.max(aT, aC);
    if (!maxY) {
      $('#flowChart').innerHTML = `<p class="hint" style="text-align:center;margin:18px 0">Chưa có dữ liệu thu hoặc chi trong tháng này.</p>`;
      $('#flowHint').textContent = '';
      return;
    }

    const W = 360, H = 185, padL = 46, padR = 12, padT = 14, padB = 26;
    const pw = W - padL - padR, ph = H - padT - padB;
    const xOf = (i) => padL + (nd > 1 ? (i / (nd - 1)) * pw : pw / 2);
    const yOf = (v) => padT + ph - (v / maxY) * ph;

    // Lưới ngang 4 mốc (0%, 33%, 66%, 100%)
    let grid = '';
    for (let k = 0; k <= 3; k++) {
      const val = (maxY * k) / 3;
      const y = yOf(val);
      grid += `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="#e2e8f0" stroke-dasharray="${k ? '3,3' : ''}"/>`;
      grid += `<text x="${padL - 6}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" font-size="10" fill="#64748b">${shortMoney(val)}</text>`;
    }

    // Mốc trục X (ngày 1, 10, 20, cuối tháng)
    const ticks = [1, 10, 20, nd].filter((v, i, arr) => v <= nd && arr.indexOf(v) === i);
    let xLabels = '';
    ticks.forEach(d => {
      const x = xOf(d - 1);
      xLabels += `<text x="${x.toFixed(1)}" y="${H - 6}" text-anchor="middle" font-size="10" fill="#64748b">N${d}</text>`;
    });

    const pts = (arr) => arr.map((v, i) => `${xOf(i).toFixed(1)},${yOf(v).toFixed(1)}`).join(' ');
    const area = (arr) => `${padL},${(padT + ph).toFixed(1)} ${pts(arr)} ${xOf(nd - 1).toFixed(1)},${(padT + ph).toFixed(1)}`;
    const lastX = xOf(nd - 1).toFixed(1);

    $('#flowChart').innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Biểu đồ đường Thu Chi lũy kế">
      ${grid}
      <polygon points="${area(cumThu)}" fill="#16a34a" fill-opacity="0.12"/>
      <polygon points="${area(cumChi)}" fill="#dc2626" fill-opacity="0.12"/>
      <polyline points="${pts(cumThu)}" fill="none" stroke="#16a34a" stroke-width="2.4" stroke-linejoin="round"/>
      <polyline points="${pts(cumChi)}" fill="none" stroke="#dc2626" stroke-width="2.4" stroke-linejoin="round"/>
      <circle cx="${lastX}" cy="${yOf(aT).toFixed(1)}" r="4" fill="#16a34a" stroke="#fff" stroke-width="1.5"/>
      <circle cx="${lastX}" cy="${yOf(aC).toFixed(1)}" r="4" fill="#dc2626" stroke="#fff" stroke-width="1.5"/>
      ${xLabels}
    </svg>`;

    const bal = aT - aC;
    $('#flowHint').innerHTML = bal >= 0
      ? `Cuối kỳ đang dương <b class="thu-text">+${money(bal)}</b> (Thu ${money(aT)} · Chi ${money(aC)}).`
      : `Chi đang vượt thu <b class="chi-text">${money(-bal)}</b> (Thu ${money(aT)} · Chi ${money(aC)}).`;
  }

  function renderStats() {
    const monthList = txOfMonth(viewMonth);
    const nd = daysInMonth(viewMonth);
    renderThuChiOverview(monthList);
    renderFlowChart(monthList, nd);

    const list = monthList.filter(t => t.type === statType);
    const total = list.reduce((s, t) => s + t.amount, 0);
    const map = new Map();
    list.forEach(t => {
      const cur = map.get(t.cat) || { amount: 0, icon: t.icon, count: 0 };
      cur.amount += t.amount; cur.count++;
      map.set(t.cat, cur);
    });
    const entries = [...map.entries()].sort((a, b) => b[1].amount - a[1].amount);

    $('#donutTitle').textContent = `Cơ cấu ${statType === 'chi' ? 'chi tiêu' : 'thu nhập'} theo danh mục — ${monthText(viewMonth).toLowerCase()}`;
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
      : `<p class="hint" style="text-align:center">Chưa có dữ liệu ${statType === 'chi' ? 'chi tiêu' : 'thu nhập'} trong tháng này.</p>`;

    // 6 tháng gần nhất
    const months = [];
    for (let i = 5; i >= 0; i--) months.push(shiftMonth(viewMonth, -i));
    const ms = months.map(m => ({ m, ...sumOf(txOfMonth(m)) }));
    const max = Math.max(1, ...ms.map(x => Math.max(x.thu, x.chi)));
    $('#monthBars').innerHTML = ms.map(x => {
      const [, mm] = x.m.split('-');
      return `<div class="bar-group ${x.m === viewMonth ? 'current' : ''}">
        <div class="b thu" style="height:${x.thu / max * 100}%" title="Thu ${num(x.thu)}">${x.thu ? `<span class="bv">${shortMoney(x.thu)}</span>` : ''}</div>
        <div class="b chi" style="height:${x.chi / max * 100}%" title="Chi ${num(x.chi)}">${x.chi ? `<span class="bv">${shortMoney(x.chi)}</span>` : ''}</div>
        <span class="lbl">T${Number(mm)}</span></div>`;
    }).join('');
    const tot = ms.reduce((a, x) => ({ thu: a.thu + x.thu, chi: a.chi + x.chi }), { thu: 0, chi: 0 });
    $('#monthTable').innerHTML = `<tr><th>Tháng</th><th>Thu</th><th>Chi</th><th>Còn lại</th></tr>`
      + ms.map(x => `<tr><td>${monthText(x.m).replace('Tháng ', 'T')}</td><td class="thu-text">${num(x.thu)}</td><td class="chi-text">${num(x.chi)}</td><td>${x.bal < 0 ? '−' : ''}${num(Math.abs(x.bal))}</td></tr>`).join('')
      + `<tr><th>Cộng 6 tháng</th><th class="thu-text">${num(tot.thu)}</th><th class="chi-text">${num(tot.chi)}</th><th>${tot.thu - tot.chi < 0 ? '−' : ''}${num(Math.abs(tot.thu - tot.chi))}</th></tr>`;

    // Chi theo ngày
    const perDay = new Array(nd).fill(0);
    monthList.forEach(t => { if (t.type === 'chi') perDay[Number(t.date.slice(8, 10)) - 1] += t.amount; });
    const dmax = Math.max(1, ...perDay);
    $('#dayBars').innerHTML = perDay.map((v, i) =>
      `<div class="${v ? '' : 'zero'}" style="height:${v ? Math.max(v / dmax * 100, 3) : 1}%" title="Ngày ${i + 1}: ${num(v)} đ"></div>`).join('');
    const totalChi = perDay.reduce((a, b) => a + b, 0);
    const curMonth = monthOf(todayISO());
    const nDays = viewMonth === curMonth ? new Date().getDate() : nd;
    if (totalChi) {
      const maxIdx = perDay.indexOf(Math.max(...perDay));
      $('#dayHint').innerHTML = `Chi nhiều nhất: <b>ngày ${maxIdx + 1}</b> (${money(perDay[maxIdx])}).<br>`
        + `Trung bình mỗi ngày: <b>${money(totalChi / nDays)}</b> (tổng ${money(totalChi)} ÷ ${nDays} ngày).`;
    } else {
      $('#dayHint').textContent = 'Chưa có khoản chi nào trong tháng này.';
    }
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
    $('#fab').style.display = name === 'settings' ? 'none' : '';
    window.scrollTo({ top: 0 });
  }

  function changeMonth(ym) {
    viewMonth = ym;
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
  $('#searchBox').addEventListener('input', renderHome);
  $('#typeFilter').addEventListener('change', renderHome);
  $('#scopeFilter').addEventListener('change', renderHome);
  $('#catChips').addEventListener('click', (e) => {
    const b = e.target.closest('.fchip'); if (!b) return;
    setCatFilter(b.dataset.cat);
  });
  $('#filterInfo').addEventListener('click', (e) => {
    if (!e.target.closest('#clearFilter')) return;
    $('#searchBox').value = '';
    $('#typeFilter').value = 'all';
    $('#scopeFilter').value = 'month';
    catFilter = '';
    renderHome();
  });
  $('#limitCard').addEventListener('click', (e) => {
    const go = e.target.closest('[data-goto]');
    if (go) { switchTab(go.dataset.goto); return; }
    const row = e.target.closest('.limit-row[data-cat]');
    if (row) {
      $('#typeFilter').value = 'chi';
      $('#scopeFilter').value = 'month';
      setCatFilter(row.dataset.cat);
      $('#filterInfo').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  });
  $('#catBreakdown').addEventListener('click', (e) => {
    const row = e.target.closest('.cat-row[data-cat]'); if (!row) return;
    $('#typeFilter').value = row.dataset.type || 'all';
    $('#scopeFilter').value = 'month';
    catFilter = row.dataset.cat;
    switchTab('home');
    renderHome();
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
  $('#txList').addEventListener('click', (e) => {
    const b = e.target.closest('.tx');
    if (b) openSheet(txs.find(t => t.id === b.dataset.id));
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
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });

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
  $('#importExcelBtn').addEventListener('click', () => $('#importExcelFile').click());
  $('#importExcelFile').addEventListener('change', (e) => {
    if (e.target.files[0]) importFromExcel(e.target.files[0]);
    e.target.value = '';
  });
  $('#downloadTemplateBtn').addEventListener('click', downloadTemplate);
  $('#backupBtn').addEventListener('click', backup);
  $('#restoreBtn').addEventListener('click', () => $('#restoreFile').click());
  $('#restoreFile').addEventListener('change', (e) => { if (e.target.files[0]) restore(e.target.files[0]); e.target.value = ''; });
  $('#clearBtn').addEventListener('click', () => {
    if (!txs.length) { toast('Chưa có dữ liệu để xóa'); return; }
    if (!confirm(`Xóa TOÀN BỘ ${txs.length} giao dịch? Hành động này không thể hoàn tác.`)) return;
    if (!confirm('Bạn đã sao lưu chưa? Bấm OK để xóa vĩnh viễn.')) return;
    txs = []; save(); renderAll(); toast('🗑️ Đã xóa toàn bộ dữ liệu');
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
      if ($('#txSheet').classList.contains('show')) { closeSheet(); return true; }
      if (!$('#tab-home').classList.contains('active')) { switchTab('home'); return true; }
      return false;
    };
  }

  setFormType('chi');
  renderAll();
  const startTab = location.hash.slice(1);
  if (['home', 'stats', 'settings'].includes(startTab)) switchTab(startTab);
  if (startTab === 'add') openSheet(null);
})();
