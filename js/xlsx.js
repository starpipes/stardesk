// Loads the free SheetJS library only when an Excel file is made or read.
// After the first use it is kept for offline use by the service worker.
const SRC = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
let loading = null;

export function loadXLSX() {
  if (window.XLSX) return Promise.resolve(window.XLSX);
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = SRC;
      s.async = true;
      s.onload = () => (window.XLSX ? resolve(window.XLSX) : reject(new Error('Excel library did not load')));
      s.onerror = () => { loading = null; s.remove(); reject(new Error('Excel needs an internet connection the first time.')); };
      document.head.appendChild(s);
    });
  }
  return loading;
}

// First sheet of an Excel file as lines of tab-separated text.
export async function excelToText(file) {
  const XLSX = await loadXLSX();
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, dateNF: 'yyyy-mm-dd', blankrows: false });
  return rows.map(r => r.map(c => String(c ?? '').trim()).filter(Boolean).join('\t')).filter(Boolean).join('\n');
}
