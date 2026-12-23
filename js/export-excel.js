/**
 * Helper ekspor Excel via SheetJS (XLSX)
 * Pastikan XLSX sudah termuat di halaman (CDN):
 * <script src="https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js"></script>
 */
function exportToExcel(filename, sheetName, headers, rows) {
    if (typeof XLSX === 'undefined') {
        alert('Library XLSX belum termuat.');
        return;
    }
    const wsData = [headers, ...rows];
    const ws = XLSX.utils.aoa_to_sheet(wsData);

    // Auto column width
    ws['!cols'] = headers.map((h, i) => {
        const maxLen = Math.max(
            String(h).length,
            ...rows.map(r => String(r[i] === null || r[i] === undefined ? '' : r[i]).length)
        );
        return { wch: Math.min(maxLen + 2, 45) };
    });

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, sheetName || 'Sheet1');

    const tanggal = (typeof getTanggalWIB === 'function') ? getTanggalWIB() : new Date().toISOString().slice(0, 10);
    XLSX.writeFile(wb, `${filename}_${tanggal}.xlsx`);
}
