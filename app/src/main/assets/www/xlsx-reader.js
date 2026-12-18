/* Bộ đọc file Excel (.xlsx) thuần JavaScript, chạy hoàn toàn offline.
 * Dùng: await XLSX_READER.parse(ArrayBuffer | Uint8Array) -> { sheets: [{ name, rows: [[cell,...]] }] }
 * Hỗ trợ:
 *  - ZIP phương thức STORE (0) và DEFLATE (8, qua DecompressionStream('deflate-raw'))
 *  - Chuỗi inlineStr và sharedStrings.xml
 *  - Số, công thức (lấy giá trị cached <v>), ngày seri Excel và ngày dạng chuỗi dd/mm/yyyy hoặc yyyy-mm-dd
 */
(function (global) {
  'use strict';

  const dec = new TextDecoder('utf-8');

  async function inflateRaw(bytes) {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('Trình duyệt không hỗ trợ giải nén file Excel này');
    }
    const ds = new DecompressionStream('deflate-raw');
    const writer = ds.writable.getWriter();
    writer.write(bytes);
    writer.close();
    const reader = ds.readable.getReader();
    const chunks = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      total += value.length;
    }
    const out = new Uint8Array(total);
    let offset = 0;
    for (const c of chunks) { out.set(c, offset); offset += c.length; }
    return out;
  }

  // Đọc danh sách tệp từ Central Directory của file ZIP (.xlsx)
  async function unzip(input) {
    const u8 = input instanceof Uint8Array ? input : new Uint8Array(input);
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);

    // Tìm End of Central Directory (0x06054b50) từ cuối file
    let eocd = -1;
    const minPos = Math.max(0, u8.length - 65557);
    for (let i = u8.length - 22; i >= minPos; i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('Tệp không phải định dạng Excel (.xlsx) hợp lệ');

    const totalEntries = dv.getUint16(eocd + 10, true);
    let pos = dv.getUint32(eocd + 16, true);
    const entries = new Map();

    for (let i = 0; i < totalEntries; i++) {
      if (dv.getUint32(pos, true) !== 0x02014b50) break;
      const method = dv.getUint16(pos + 10, true);
      const compSize = dv.getUint32(pos + 20, true);
      const nameLen = dv.getUint16(pos + 28, true);
      const extraLen = dv.getUint16(pos + 30, true);
      const commentLen = dv.getUint16(pos + 32, true);
      const localOff = dv.getUint32(pos + 42, true);
      const name = dec.decode(u8.subarray(pos + 46, pos + 46 + nameLen));
      pos += 46 + nameLen + extraLen + commentLen;

      if (name.endsWith('/')) continue;
      if (dv.getUint32(localOff, true) !== 0x04034b50) continue;
      const lhNameLen = dv.getUint16(localOff + 26, true);
      const lhExtraLen = dv.getUint16(localOff + 28, true);
      const dataStart = localOff + 30 + lhNameLen + lhExtraLen;
      const raw = u8.subarray(dataStart, dataStart + compSize);

      let data;
      if (method === 0) data = raw;
      else if (method === 8) data = await inflateRaw(raw);
      else throw new Error('Không hỗ trợ kiểu nén ZIP #' + method);

      entries.set(name.replace(/\\/g, '/').replace(/^\/+/, ''), data);
    }
    return entries;
  }

  function parseXml(bytes) {
    const text = dec.decode(bytes);
    return new DOMParser().parseFromString(text, 'application/xml');
  }

  function colIndex(ref) {
    const m = ref.match(/^([A-Z]+)/i);
    if (!m) return 0;
    let idx = 0;
    const s = m[1].toUpperCase();
    for (let i = 0; i < s.length; i++) idx = idx * 26 + (s.charCodeAt(i) - 64);
    return idx - 1;
  }

  // Số seri Excel -> 'YYYY-MM-DD'
  function serialToISO(serial) {
    const n = Math.floor(Number(serial));
    if (!Number.isFinite(n) || n < 1 || n > 2958465) return '';
    const ms = Date.UTC(1899, 11, 30) + n * 86400000;
    const d = new Date(ms);
    const pad = (x) => String(x).padStart(2, '0');
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  }

  // Chuyển giá trị ô ngày (số seri Excel hoặc chuỗi dd/mm/yyyy, yyyy-mm-dd) -> 'YYYY-MM-DD'
  function parseExcelDate(val) {
    if (val === null || val === undefined || val === '') return '';
    if (typeof val === 'number' && val > 20000 && val < 90000) return serialToISO(val);
    const s = String(val).trim();
    if (/^\d{5}(\.\d+)?$/.test(s)) return serialToISO(Number(s));
    let m = s.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/);
    if (m) {
      const y = +m[1], mo = +m[2], d = +m[3];
      if (y >= 1970 && y <= 2100 && mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
        return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      }
    }
    m = s.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4})/);
    if (m) {
      const d = +m[1], mo = +m[2], y = +m[3];
      if (y >= 1970 && y <= 2100 && mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
        return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      }
    }
    return '';
  }

  function parseExcelNumber(val) {
    if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
    if (val === null || val === undefined) return 0;
    let s = String(val).trim().replace(/\s+/g, '').replace(/[đ₫VNDvnd]/g, '');
    if (!s) return 0;
    // Xử lý định dạng số Việt Nam (1.500.000) hoặc quốc tế (1,500,000)
    if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    else if (/^-?\d{1,3}(,\d{3})+$/.test(s)) s = s.replace(/,/g, '');
    else s = s.replace(/,/g, '.');
    const n = Number(s);
    return Number.isFinite(n) ? n : 0;
  }

  function readSharedStrings(entries) {
    const bytes = entries.get('xl/sharedStrings.xml');
    if (!bytes) return [];
    const doc = parseXml(bytes);
    const sis = doc.getElementsByTagName('si');
    const out = [];
    for (let i = 0; i < sis.length; i++) {
      const ts = sis[i].getElementsByTagName('t');
      let txt = '';
      for (let j = 0; j < ts.length; j++) txt += ts[j].textContent || '';
      out.push(txt);
    }
    return out;
  }

  function readDateStyleIds(entries) {
    const dateStyles = new Set();
    const bytes = entries.get('xl/styles.xml');
    if (!bytes) return dateStyles;
    const doc = parseXml(bytes);
    const customDateFmts = new Set();
    const numFmts = doc.getElementsByTagName('numFmt');
    for (let i = 0; i < numFmts.length; i++) {
      const id = Number(numFmts[i].getAttribute('numFmtId'));
      const code = (numFmts[i].getAttribute('formatCode') || '').toLowerCase();
      if (/[dy]/.test(code) && !/0\./.test(code)) customDateFmts.add(id);
    }
    const cellXfs = doc.getElementsByTagName('cellXfs')[0];
    if (!cellXfs) return dateStyles;
    const xfs = cellXfs.getElementsByTagName('xf');
    for (let i = 0; i < xfs.length; i++) {
      const fmtId = Number(xfs[i].getAttribute('numFmtId'));
      if ((fmtId >= 14 && fmtId <= 22) || customDateFmts.has(fmtId)) dateStyles.add(i);
    }
    return dateStyles;
  }

  function readSheetRows(xmlBytes, sharedStrings, dateStyles) {
    const doc = parseXml(xmlBytes);
    const rowEls = doc.getElementsByTagName('row');
    const rows = [];
    for (let i = 0; i < rowEls.length; i++) {
      const cells = rowEls[i].getElementsByTagName('c');
      const row = [];
      for (let j = 0; j < cells.length; j++) {
        const c = cells[j];
        const ref = c.getAttribute('r') || '';
        const col = ref ? colIndex(ref) : j;
        const t = c.getAttribute('t') || '';
        const s = Number(c.getAttribute('s') || -1);
        let val = '';
        if (t === 'inlineStr') {
          const ts = c.getElementsByTagName('t');
          for (let k = 0; k < ts.length; k++) val += ts[k].textContent || '';
        } else if (t === 's') {
          const vEl = c.getElementsByTagName('v')[0];
          const idx = vEl ? Number(vEl.textContent) : -1;
          val = sharedStrings[idx] ?? '';
        } else if (t === 'str' || t === 'b') {
          const vEl = c.getElementsByTagName('v')[0];
          val = vEl ? vEl.textContent : '';
        } else {
          const vEl = c.getElementsByTagName('v')[0];
          if (vEl && vEl.textContent !== '') {
            const num = Number(vEl.textContent);
            if (Number.isFinite(num)) {
              val = dateStyles.has(s) ? serialToISO(num) : num;
            } else {
              val = vEl.textContent;
            }
          }
        }
        row[col] = val;
      }
      rows.push(row);
    }
    return rows;
  }

  async function parse(input) {
    const entries = await unzip(input);
    const wbBytes = entries.get('xl/workbook.xml');
    const relsBytes = entries.get('xl/_rels/workbook.xml.rels');
    if (!wbBytes) throw new Error('Không tìm thấy cấu trúc workbook trong file Excel');

    const relMap = new Map();
    if (relsBytes) {
      const relDoc = parseXml(relsBytes);
      const rels = relDoc.getElementsByTagName('Relationship');
      for (let i = 0; i < rels.length; i++) {
        const id = rels[i].getAttribute('Id');
        const target = (rels[i].getAttribute('Target') || '').replace(/\\/g, '/').replace(/^\/+/, '');
        relMap.set(id, target.startsWith('xl/') ? target : 'xl/' + target);
      }
    }

    const sharedStrings = readSharedStrings(entries);
    const dateStyles = readDateStyleIds(entries);
    const wbDoc = parseXml(wbBytes);
    const sheetEls = wbDoc.getElementsByTagName('sheet');
    const sheets = [];

    for (let i = 0; i < sheetEls.length; i++) {
      const name = sheetEls[i].getAttribute('name') || `Sheet${i + 1}`;
      const rId = sheetEls[i].getAttribute('r:id')
        || sheetEls[i].getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
      const path = relMap.get(rId) || `xl/worksheets/sheet${i + 1}.xml`;
      const sBytes = entries.get(path);
      if (!sBytes) continue;
      sheets.push({ name, rows: readSheetRows(sBytes, sharedStrings, dateStyles) });
    }
    return { sheets };
  }

  // Chuẩn hóa tiếng Việt để nhận diện tên cột linh hoạt (bỏ dấu, chữ thường)
  function normHeader(s) {
    return String(s || '')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd').replace(/Đ/g, 'd')
      .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  }

  // Phân tích dữ liệu Sổ Thu Chi từ workbook đã đọc -> { txs, limits, skipped }
  function extractThuChi(wb) {
    if (!wb || !wb.sheets || !wb.sheets.length) throw new Error('File Excel không có trang dữ liệu nào');

    // 1. Tìm trang Giao dịch (ưu tiên trang tên chứa "giao dich", nếu không lấy trang đầu tiên có tiêu đề hợp lệ)
    const ordered = [
      ...wb.sheets.filter(s => normHeader(s.name).includes('giao dich')),
      ...wb.sheets.filter(s => !normHeader(s.name).includes('giao dich'))
    ];

    let found = null;
    for (const sh of ordered) {
      for (let r = 0; r < Math.min(sh.rows.length, 15); r++) {
        const row = sh.rows[r] || [];
        const cols = {};
        row.forEach((cell, ci) => {
          const h = normHeader(cell);
          if (!h) return;
          if (cols.date === undefined && (h === 'ngay' || h.startsWith('ngay '))) cols.date = ci;
          else if (cols.type === undefined && (h === 'loai' || h.includes('loai giao dich'))) cols.type = ci;
          else if (cols.cat === undefined && (h.includes('danh muc') || h.includes('hang muc') || h === 'muc')) cols.cat = ci;
          else if (cols.thu === undefined && (h.includes('thu nhap') || h === 'thu' || h.startsWith('tien thu'))) cols.thu = ci;
          else if (cols.chi === undefined && (h.includes('chi tieu') || h === 'chi' || h.startsWith('tien chi'))) cols.chi = ci;
          else if (cols.amount === undefined && (h.includes('so tien') || h === 'tien')) cols.amount = ci;
          else if (cols.note === undefined && (h.includes('ghi chu') || h.includes('dien giai') || h.includes('mo ta'))) cols.note = ci;
        });
        const hasMoneyCol = (cols.thu !== undefined || cols.chi !== undefined || cols.amount !== undefined);
        if (cols.date !== undefined && hasMoneyCol) {
          found = { sheet: sh, headerRow: r, cols };
          break;
        }
      }
      if (found) break;
    }

    if (!found) {
      throw new Error('Không tìm thấy bảng giao dịch (cần có cột "Ngày" và cột "Thu nhập" / "Chi tiêu" hoặc "Số tiền")');
    }

    const txs = [];
    let skipped = 0;
    const { sheet, headerRow, cols } = found;
    for (let r = headerRow + 1; r < sheet.rows.length; r++) {
      const row = sheet.rows[r] || [];
      // Bỏ qua dòng trống hoặc dòng TỔNG CỘNG / CHÊNH LỆCH
      const firstText = normHeader(row.find(c => c !== undefined && c !== ''));
      if (!firstText) continue;
      if (firstText.startsWith('tong') || firstText.startsWith('chenh lech') || firstText.startsWith('cong ')) continue;

      const date = parseExcelDate(row[cols.date]);
      if (!date) { skipped++; continue; }

      const thuVal = cols.thu !== undefined ? Math.round(Math.abs(parseExcelNumber(row[cols.thu]))) : 0;
      const chiVal = cols.chi !== undefined ? Math.round(Math.abs(parseExcelNumber(row[cols.chi]))) : 0;
      const amtVal = cols.amount !== undefined ? Math.round(Math.abs(parseExcelNumber(row[cols.amount]))) : 0;

      const rawType = cols.type !== undefined ? normHeader(row[cols.type]) : '';
      let type = '';
      let amount = 0;

      if (thuVal > 0 && chiVal === 0) { type = 'thu'; amount = thuVal; }
      else if (chiVal > 0 && thuVal === 0) { type = 'chi'; amount = chiVal; }
      else if (amtVal > 0) {
        type = rawType.startsWith('thu') ? 'thu' : 'chi';
        amount = amtVal;
      } else if (thuVal > 0 || chiVal > 0) {
        if (rawType.startsWith('thu')) { type = 'thu'; amount = thuVal || chiVal; }
        else { type = 'chi'; amount = chiVal || thuVal; }
      }

      if (!type || amount <= 0) { skipped++; continue; }

      const cat = String((cols.cat !== undefined ? row[cols.cat] : '') || '').trim() || (type === 'thu' ? 'Khác' : 'Phát sinh');
      const note = String((cols.note !== undefined ? row[cols.note] : '') || '').trim();
      txs.push({ type, amount, cat, date, note });
    }

    // 2. Đọc thêm trang Hạn mức (nếu có)
    let limits = null;
    const limSheet = wb.sheets.find(s => normHeader(s.name).includes('han muc'));
    if (limSheet) {
      let lh = -1, cName = 0, cLim = 1;
      for (let r = 0; r < Math.min(limSheet.rows.length, 10); r++) {
        const row = limSheet.rows[r] || [];
        const iName = row.findIndex(c => { const h = normHeader(c); return h.includes('muc') && !h.includes('han muc'); });
        const iLim = row.findIndex(c => normHeader(c).includes('han muc'));
        if (iName >= 0 && iLim >= 0 && iName !== iLim) { lh = r; cName = iName; cLim = iLim; break; }
      }
      if (lh >= 0) {
        const parsed = { total: 0, cats: {} };
        let hasAny = false;
        for (let r = lh + 1; r < limSheet.rows.length; r++) {
          const row = limSheet.rows[r] || [];
          const name = String(row[cName] || '').trim();
          const val = Math.round(parseExcelNumber(row[cLim]));
          if (!name || val <= 0) continue;
          if (normHeader(name).includes('tong chi')) parsed.total = val;
          else parsed.cats[name] = val;
          hasAny = true;
        }
        if (hasAny) limits = parsed;
      }
    }

    return { txs, limits, skipped };
  }

  global.XLSX_READER = { parse, extractThuChi, parseExcelDate, parseExcelNumber, serialToISO };
})(typeof window !== 'undefined' ? window : globalThis);
