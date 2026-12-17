/* Tạo nội dung file Excel cho Sổ Thu Chi.
 * ThuChiExport.build(danhSachGiaoDich, { title, rangeText }) -> Uint8Array (.xlsx)
 * Mỗi giao dịch: { id, type: 'thu'|'chi', amount, cat, icon, date: 'YYYY-MM-DD', note, created }
 */
(function (global) {
  'use strict';
  const W = global.XLSX_WRITER;

  function fmtDate(iso) { const [y, m, d] = iso.split('-'); return `${d}/${m}/${y}`; }
  const H = (v) => ({ v, s: 1 });           // ô tiêu đề bảng
  const T = (v) => ({ v, s: 8 });           // ô chữ có viền
  const B = (v) => ({ v, s: 5 });           // ô chữ đậm
  const N = (v) => ({ v, t: 'n', s: 2 });   // ô số
  const NB = (v, f) => ({ v, t: 'n', s: 4, f }); // ô số đậm (có thể kèm công thức)

  function sortAsc(list) {
    return [...list].sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : (a.created || 0) - (b.created || 0));
  }

  function build(list, meta) {
    meta = meta || {};
    const data = sortAsc(list);
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const stamp = `${pad(now.getDate())}/${pad(now.getMonth() + 1)}/${now.getFullYear()} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
    const subtitle = `${meta.rangeText || ''}${meta.rangeText ? ' — ' : ''}Xuất lúc ${stamp}`;

    let totalThu = 0, totalChi = 0;
    data.forEach(t => { if (t.type === 'thu') totalThu += t.amount; else totalChi += t.amount; });

    // ===== Trang 1: Giao dịch =====
    const r1 = [];
    r1.push([{ v: meta.title || 'SỔ THU CHI', s: 7 }]);
    r1.push([subtitle]);
    r1.push([]);
    r1.push([H('STT'), H('Ngày'), H('Loại'), H('Danh mục'), H('Thu nhập (đồng)'), H('Chi tiêu (đồng)'), H('Ghi chú')]);
    const headRow = 4;
    data.forEach((t, i) => {
      r1.push([
        { v: i + 1, t: 'n', s: 8 },
        { v: t.date, t: 'd', s: 3 },
        T(t.type === 'thu' ? 'Thu' : 'Chi'),
        T(t.cat),
        t.type === 'thu' ? N(t.amount) : N(null),
        t.type === 'chi' ? N(t.amount) : N(null),
        T(t.note || '')
      ]);
    });
    const firstData = headRow + 1;
    const lastData = headRow + data.length;
    const totalRowNo = lastData + 1;
    const hasData = data.length > 0;
    r1.push([
      B('TỔNG CỘNG'), B(''), B(''), B(`${data.length} giao dịch`),
      NB(totalThu, hasData ? `SUM(E${firstData}:E${lastData})` : null),
      NB(totalChi, hasData ? `SUM(F${firstData}:F${lastData})` : null),
      B('')
    ]);
    r1.push([
      B('CHÊNH LỆCH (THU − CHI)'), B(''), B(''), B(''),
      NB(totalThu - totalChi, `E${totalRowNo}-F${totalRowNo}`), B(''), B('')
    ]);
    const sheet1 = {
      name: 'Giao dịch',
      cols: [6, 12, 7, 18, 16, 16, 34],
      rows: r1,
      freezeRow: headRow,
      merges: ['A1:G1', 'A2:G2', `A${totalRowNo}:C${totalRowNo}`, `A${totalRowNo + 1}:D${totalRowNo + 1}`],
      autoFilter: hasData ? `A${headRow}:G${lastData}` : null
    };

    // ===== Trang 2: Tổng hợp theo danh mục =====
    const byCat = { thu: new Map(), chi: new Map() };
    data.forEach(t => {
      const m = byCat[t.type];
      const cur = m.get(t.cat) || { amount: 0, count: 0 };
      cur.amount += t.amount; cur.count += 1;
      m.set(t.cat, cur);
    });
    const r2 = [];
    r2.push([{ v: 'TỔNG HỢP THEO DANH MỤC', s: 7 }]);
    r2.push([subtitle]);
    r2.push([]);
    r2.push([H('Loại'), H('Danh mục'), H('Số giao dịch'), H('Số tiền (đồng)'), H('Tỷ lệ trong loại')]);
    [['chi', 'Chi tiêu', totalChi], ['thu', 'Thu nhập', totalThu]].forEach(([type, label, total]) => {
      const entries = [...byCat[type].entries()].sort((a, b) => b[1].amount - a[1].amount);
      let count = 0;
      entries.forEach(([cat, v]) => {
        count += v.count;
        r2.push([T(label), T(cat), { v: v.count, t: 'n', s: 2 }, N(v.amount),
          { v: total ? v.amount / total : 0, t: 'n', s: 6 }]);
      });
      r2.push([B(`Tổng ${label.toLowerCase()}`), B(''), { v: count, t: 'n', s: 4 }, NB(total),
        { v: total ? 1 : 0, t: 'n', s: 6 }]);
      r2.push([]);
    });
    r2.push([B('Tổng thu nhập'), '', '', NB(totalThu)]);
    r2.push([B('Tổng chi tiêu'), '', '', NB(totalChi)]);
    r2.push([B('Chênh lệch (thu − chi)'), '', '', NB(totalThu - totalChi)]);
    r2.push([B('Tỷ lệ chi / thu'), '', '', { v: totalThu ? totalChi / totalThu : 0, t: 'n', s: 6 }]);
    const sheet2 = { name: 'Theo danh mục', cols: [22, 22, 13, 18, 16], rows: r2, freezeRow: 4, merges: ['A1:E1', 'A2:E2'] };

    // ===== Trang 3: Tổng hợp theo ngày =====
    const byDay = new Map();
    data.forEach(t => {
      const cur = byDay.get(t.date) || { thu: 0, chi: 0 };
      cur[t.type] += t.amount;
      byDay.set(t.date, cur);
    });
    const r3 = [];
    r3.push([{ v: 'TỔNG HỢP THEO NGÀY', s: 7 }]);
    r3.push([subtitle]);
    r3.push([]);
    r3.push([H('Ngày'), H('Thu nhập (đồng)'), H('Chi tiêu (đồng)'), H('Chênh lệch (đồng)'), H('Lũy kế (đồng)')]);
    let run = 0;
    [...byDay.keys()].sort().forEach(d => {
      const v = byDay.get(d);
      run += v.thu - v.chi;
      r3.push([{ v: d, t: 'd', s: 3 }, N(v.thu), N(v.chi), N(v.thu - v.chi), N(run)]);
    });
    const dayCount = byDay.size;
    const lastDay = 4 + dayCount;
    r3.push([
      B(`Tổng (${dayCount} ngày)`),
      NB(totalThu, dayCount ? `SUM(B5:B${lastDay})` : null),
      NB(totalChi, dayCount ? `SUM(C5:C${lastDay})` : null),
      NB(totalThu - totalChi, dayCount ? `SUM(D5:D${lastDay})` : null),
      B('')
    ]);
    r3.push([B('Chi trung bình / ngày có chi'), '', NB(
      (() => { const n = [...byDay.values()].filter(v => v.chi > 0).length; return n ? Math.round(totalChi / n) : 0; })()
    )]);
    const sheet3 = { name: 'Theo ngày', cols: [14, 17, 17, 17, 17], rows: r3, freezeRow: 4, merges: ['A1:E1', 'A2:E2'] };

    const sheets = [sheet1, sheet2, sheet3];

    // ===== Trang 4: Hạn mức chi tiêu (nếu có) =====
    const lim = meta.limits;
    const catLims = lim && lim.cats ? Object.entries(lim.cats).filter(([, v]) => v > 0) : [];
    if (lim && (lim.total > 0 || catLims.length)) {
      const r4 = [];
      r4.push([{ v: 'THEO DÕI HẠN MỨC CHI TIÊU', s: 7 }]);
      r4.push([subtitle]);
      r4.push([]);
      r4.push([H('Mục chi tiêu'), H('Hạn mức (đồng)'), H('Đã chi (đồng)'), H('Còn lại (đồng)'), H('Tỷ lệ dùng'), H('Trạng thái')]);
      const pushLim = (label, limitVal, spentVal, bold) => {
        const rowNo = r4.length + 1;
        const left = limitVal - spentVal;
        const ratio = limitVal > 0 ? spentVal / limitVal : 0;
        const status = ratio > 1 ? 'Vượt hạn mức' : ratio >= 0.8 ? 'Sắp chạm mức' : 'Trong hạn mức';
        r4.push([
          bold ? B(label) : T(label),
          bold ? NB(limitVal) : N(limitVal),
          bold ? NB(spentVal) : N(spentVal),
          { v: left, t: 'n', s: bold ? 4 : 2, f: `B${rowNo}-C${rowNo}` },
          { v: ratio, t: 'n', s: 6, f: `IF(B${rowNo}>0,C${rowNo}/B${rowNo},0)` },
          bold ? B(status) : T(status)
        ]);
      };
      if (lim.total > 0) pushLim('TỔNG CHI CẢ THÁNG', lim.total, totalChi, true);
      catLims
        .map(([cat, v]) => ({ cat, lim: v, spent: (byCat.chi.get(cat) || { amount: 0 }).amount }))
        .sort((a, b) => b.spent / b.lim - a.spent / a.lim)
        .forEach(x => pushLim(x.cat, x.lim, x.spent, false));
      sheets.push({ name: 'Hạn mức', cols: [24, 17, 17, 17, 14, 17], rows: r4, freezeRow: 4, merges: ['A1:F1', 'A2:F2'] });
    }

    return W.build(sheets);
  }

  global.ThuChiExport = { build, fmtDate };
})(typeof window !== 'undefined' ? window : globalThis);
