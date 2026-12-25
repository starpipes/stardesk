// Styled Excel files, made with ExcelJS (loaded only when a file is made).
import { toast } from './ui.js';
import { dmyNum, todayYmd } from './dates.js';
import { getCfg } from './places.js';
import { claimRows, tripSum, formDates, inWords, tripName } from './trips.js';

const LIB = 'https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js';
let loading = null;
export function loadExcelJS() {
  if (window.ExcelJS) return Promise.resolve(window.ExcelJS);
  if (!loading) {
    loading = new Promise((ok, no) => {
      const s = document.createElement('script');
      s.src = LIB;
      s.onload = () => (window.ExcelJS ? ok(window.ExcelJS) : no(new Error('Excel could not load.')));
      s.onerror = () => no(new Error('Excel could not load. Check the internet connection.'));
      document.head.appendChild(s);
    }).catch(e => { loading = null; throw e; });
  }
  return loading;
}

let logo = null;
export async function logoBytes() {
  if (!logo) { const r = await fetch('icons/logo.png'); if (!r.ok) throw new Error('no logo'); logo = await r.arrayBuffer(); }
  return logo;
}
// The logo is 699 × 188. x and y count columns and rows from 0; h is in pixels.
export async function putLogo(wb, ws, x, y, h) {
  try {
    const id = wb.addImage({ buffer: await logoBytes(), extension: 'png' });
    ws.addImage(id, { tl: { col: x, row: y }, ext: { width: Math.round(h * 699 / 188), height: h }, editAs: 'oneCell' });
  } catch { /* the file is still useful without the logo */ }
}

export const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
export function saveFile(buffer, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([buffer], { type: XLSX_TYPE }));
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
export const fileName = s => String(s).replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim();
export const excelDate = d => { const [y, m, x] = d.split('-').map(Number); return new Date(Date.UTC(y, m - 1, x)); };
export const argb = hex => 'FF' + hex.replace('#', '').toUpperCase();
export const fill = hex => ({ type: 'pattern', pattern: 'solid', fgColor: { argb: argb(hex) } });
export const font = (o = {}) => ({ name: 'Arial', size: 10, ...o, color: { argb: argb(o.color || '#16181D') } });
export const line = (hex, style = 'thin') => ({ style, color: { argb: argb(hex) } });

// ---------- form TE-02 ----------
export async function buildTE02(trip) {
  const ExcelJS = await loadExcelJS();
  const cfg = getCfg(), rows = claimRows(trip), s = tripSum(trip);
  const wb = new ExcelJS.Workbook();
  wb.creator = cfg.company; wb.created = new Date();
  const ws = wb.addWorksheet('Expense claim', {
    views: [{ showGridLines: false }],
    pageSetup: { paperSize: 9, orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0, horizontalCentered: true, margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 } },
    headerFooter: { oddFooter: '&C&8Page &P of &N' }
  });
  ws.columns = [{ width: 14 }, { width: 48 }, { width: 17 }, { width: 22 }];
  const blue = '#1F4D7A', rule = '#D7DCE6', lab = '#F3F5F9', soft = '#5C5850';
  const grid = (r, a = 1, b = 4) => { for (let c = a; c <= b; c++) ws.getCell(r, c).border = { top: line(rule), left: line(rule), bottom: line(rule), right: line(rule) }; };

  ws.getRow(1).height = 44;
  await putLogo(wb, ws, 0.1, 0.28, 25);
  const t = ws.getCell('B1');
  t.value = { richText: [{ text: 'Outstation Expense Claim', font: font({ size: 16, bold: true }) }, { text: `\n${cfg.company}`, font: font({ size: 9, color: soft }) }] };
  t.alignment = { vertical: 'middle', wrapText: true, indent: 1 };
  ws.mergeCells('B1:C1');
  const fm = ws.getCell('D1');
  fm.value = 'Form TE-02'; fm.font = font({ size: 12, bold: true, color: '#FFFFFF' }); fm.fill = fill(blue); fm.alignment = { vertical: 'middle', horizontal: 'center' };

  const foreign = rows.some(r => r.e.cur && r.e.cur !== 'INR');
  const meta = [
    ['Date', excelDate(trip.claim_date || todayYmd()), 'Department', cfg.dept],
    ['Name', cfg.name, 'Place', trip.loose ? 'NA' : trip.place],
    ['Purpose', trip.loose ? 'Other expenses' : trip.purpose || '', 'Dates', formDates(trip)]
  ];
  if (foreign) meta.push(['Rate', +trip.rate || 0, '', '']);
  let r = 2;
  const rateCell = `$B$${r + 3}`;
  for (const m of meta) {
    ws.getRow(r).height = 21;
    m.forEach((v, i) => {
      const c = ws.getCell(r, i + 1);
      c.value = v;
      c.font = i % 2 ? font({ bold: true }) : font({ size: 9, color: soft });
      if (i % 2 === 0) c.fill = fill(lab);
      c.alignment = { vertical: 'middle', horizontal: 'left', indent: 1, wrapText: i % 2 === 1 };
    });
    grid(r);
    r++;
  }
  ws.getCell('B2').numFmt = 'dd-mm-yyyy';
  if (foreign) { const c = ws.getCell(r - 1, 2); c.numFmt = `"1 ${trip.cur} = ₹"0.00##`; }

  const head = r;
  ws.getRow(r).height = 24;
  ['Date', 'Particulars', 'Amount (₹)', 'Supporting reference'].forEach((v, i) => {
    const c = ws.getCell(r, i + 1);
    c.value = v; c.font = font({ size: 9.5, bold: true, color: '#FFFFFF' }); c.fill = fill(blue);
    c.alignment = { vertical: 'middle', horizontal: i === 2 ? 'right' : i === 3 ? 'center' : 'left', indent: i === 3 ? 0 : 1 };
  });
  r++;
  const first = r;
  for (const x of rows) {
    const e = x.e;
    const sum = (String(e.raw || '').replace(/[,\s₹]/g, '').match(/^[\d.+-]+$/) || [String(+e.base || 0)])[0];
    const isForeign = e.cur && e.cur !== 'INR';
    ws.getRow(r).height = x.text.length > 52 ? 32 : 21;
    ws.getCell(r, 1).value = excelDate(e.date); ws.getCell(r, 1).numFmt = 'dd-mm-yyyy';
    ws.getCell(r, 2).value = x.text;
    // the sum stays visible in the cell: =1219+200, or =ROUND((30)*rate,0)
    ws.getCell(r, 3).value = isForeign ? { formula: `ROUND((${sum})*${rateCell},0)`, result: x.amount } : /[+-]/.test(sum.slice(1)) ? { formula: sum, result: x.amount } : x.amount;
    ws.getCell(r, 3).numFmt = '#,##,##0.00';
    ws.getCell(r, 4).value = x.no || 'No bill';
    for (let c = 1; c <= 4; c++) {
      const k = ws.getCell(r, c);
      k.font = font(c === 3 ? { bold: true } : c === 4 && !x.no ? { color: '#8A3B12' } : {});
      k.alignment = { vertical: 'middle', horizontal: c === 3 ? 'right' : c === 4 ? 'center' : 'left', indent: c === 4 ? 0 : 1, wrapText: c === 2 };
    }
    grid(r);
    r++;
  }
  const last = Math.max(first, r - 1);
  if (r === first) { grid(r); r++; }
  ws.getRow(r).height = 26;
  ws.mergeCells(r, 1, r, 2);
  const tl = ws.getCell(r, 1); tl.value = 'Total claimed (₹)'; tl.font = font({ bold: true, color: blue }); tl.alignment = { vertical: 'middle', horizontal: 'right', indent: 1 };
  const tt = ws.getCell(r, 3); tt.value = { formula: `SUM(C${first}:C${last})`, result: s.total }; tt.numFmt = '#,##,##0.00'; tt.font = font({ size: 12, bold: true }); tt.alignment = { vertical: 'middle', horizontal: 'right', indent: 1 };
  for (let c = 1; c <= 4; c++) ws.getCell(r, c).fill = fill(lab);
  grid(r); r++;
  const note = (label, v) => {
    ws.getRow(r).height = 22;
    ws.mergeCells(r, 2, r, 4);
    const a = ws.getCell(r, 1), b = ws.getCell(r, 2);
    a.value = label; a.font = font({ size: 9, color: soft }); a.fill = fill(lab); a.alignment = { vertical: 'middle', indent: 1 };
    b.value = v; b.font = font({ bold: true }); b.alignment = { vertical: 'middle', indent: 1, wrapText: true };
    grid(r); r++;
  };
  note('In words', inWords(s.total));
  note('Bills', s.bills ? `${s.bills} attached, numbered ${s.bills === 1 ? '1' : `1 to ${s.bills}`}${s.missing ? `. ${s.missing} without a bill` : ''}` : 'None attached');
  ws.getRow(r).height = 46; r++;
  ws.mergeCells(r, 1, r, 2); ws.mergeCells(r, 3, r, 4);
  [[1, 'Authorised signature'], [3, 'Employee signature']].forEach(([c, v]) => {
    const k = ws.getCell(r, c); k.value = v; k.font = font({ size: 9, color: soft }); k.alignment = { indent: 1, vertical: 'middle' };
  });
  for (let c = 1; c <= 4; c++) ws.getCell(r, c).border = { top: line('#16181D') };
  ws.pageSetup.printArea = `A1:D${r}`;
  ws.pageSetup.printTitlesRow = `${head}:${head}`;
  return wb.xlsx.writeBuffer();
}

export async function tripExcel(trip) {
  toast('Preparing the Excel file…');
  try {
    const buf = await buildTE02(trip);
    saveFile(buf, fileName(`${tripName(trip)} claim ${dmyNum(trip.from)}.xlsx`));
    toast('Excel file saved to your downloads');
  } catch (e) { console.warn(e); toast(e.message || 'The Excel file could not be made', { duration: 6000 }); }
}
