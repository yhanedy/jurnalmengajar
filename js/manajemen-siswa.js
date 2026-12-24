/**
 * ============================================================================
 * MANAJEMEN SIKLUS SISWA & GURU - SMAN 2 KARANGANYAR
 * + PAGINATION 10 BARIS / HALAMAN (HEMAT READ)
 * ============================================================================
 */

let currentUserSession = null;
let tahunAjaranAktif = '2026/2027';
let semuaSiswaCache = [];
let semuaGuruCache = [];
let mutasiKeluarCache = [];

const PAGE_SIZE = 10;
const pageState = {
    tab1: 1,
    tab2: 1,
    tab3: 1,
    tab4: 1,
    tab5: 1
};
const totalPageState = {
    tab1: 1,
    tab2: 1,
    tab3: 1,
    tab4: 1,
    tab5: 1
};

// ============================================================================
// INIT
// ============================================================================
window.addEventListener('load', async function() {
    currentUserSession = requireLogin();
    if (!currentUserSession) return;

    const r = String(currentUserSession.role || '').toLowerCase();
    const isAllowed = r.includes('admin') || r.includes('superadmin') || r.includes('super_admin') || r.includes('admin_jurnal');
    if (!isAllowed) {
        alert('Akses Ditolak! Halaman ini khusus Administrator.');
        window.location.replace('index.html');
        return;
    }

    await pastikanTabelTahunAjaran();
    await muatTahunAjaran();
    await muatSemuaSiswa();
    await muatDataGuruTab4();
    await muatMutasiKeluar();

    isiDropdownKelasTab1();
    muatSiswaTab1();
    muatSiswaTab3();
    muatSiswaTabLulus();
});

// ============================================================================
// UTIL
// ============================================================================
function escapeHtml(str) {
    if (!str) return '';
    return String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;");
}

function normalizeKelas(val) {
    return String(val || '').replace(/\s+/g, ' ').trim();
}

function showTab(tabId) {
    document.querySelectorAll('.tab-content').forEach(el => el.classList.add('hidden'));
    const target = document.getElementById(tabId);
    if (target) target.classList.remove('hidden');

    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.className = "tab-btn px-3.5 py-2.5 rounded-lg text-slate-600 hover:bg-slate-100 transition flex items-center space-x-2 cursor-pointer";
    });
    const active = document.getElementById('btn-' + tabId);
    if (active) {
        active.className = "tab-btn px-3.5 py-2.5 rounded-lg bg-blue-900 text-white transition flex items-center space-x-2 cursor-pointer";
    }
}

// ============================================================================
// HELPER PAGINATION
// ============================================================================
function sliceHalaman(list, tabKey) {
    const total = list.length;
    const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    totalPageState[tabKey] = totalPages;

    if (pageState[tabKey] > totalPages) pageState[tabKey] = totalPages;
    if (pageState[tabKey] < 1) pageState[tabKey] = 1;

    const page = pageState[tabKey];
    const start = (page - 1) * PAGE_SIZE;
    const end = Math.min(start + PAGE_SIZE, total);
    const slice = list.slice(start, end);

    updatePaginationUI(tabKey, start, end, total, page, totalPages);
    return slice;
}

function updatePaginationUI(tabKey, start, end, total, page, totalPages) {
    const info = document.getElementById(`info-page-${tabKey}`);
    const label = document.getElementById(`page-label-${tabKey}`);
    const btnPrev = document.getElementById(`btn-prev-${tabKey}`);
    const btnNext = document.getElementById(`btn-next-${tabKey}`);

    if (info) info.textContent = total === 0
        ? 'Menampilkan 0 dari 0 data'
        : `Menampilkan ${start + 1}–${end} dari ${total} data`;
    if (label) label.textContent = `${page} / ${totalPages}`;
    if (btnPrev) btnPrev.disabled = page <= 1;
    if (btnNext) btnNext.disabled = page >= totalPages;
}

function gantiHalaman(tabKey, delta) {
    const totalPages = totalPageState[tabKey] || 1;
    const next = pageState[tabKey] + delta;
    if (next < 1 || next > totalPages) return;
    pageState[tabKey] = next;

    if (tabKey === 'tab1') muatSiswaTab1();
    else if (tabKey === 'tab2') muatSiswaTabLulus();
    else if (tabKey === 'tab3') muatSiswaTab3();
    else if (tabKey === 'tab4') renderTabelGuruTab4();
    else if (tabKey === 'tab5') renderTabelMutasiKeluar();
}

function resetKeHalaman1(tabKey) {
    pageState[tabKey] = 1;
}

// ============================================================================
// TAHUN AJARAN
// ============================================================================
async function pastikanTabelTahunAjaran() {
    try {
        await queryTurso(`CREATE TABLE IF NOT EXISTS pengaturan_sistem (
            kunci TEXT PRIMARY KEY,
            nilai TEXT NOT NULL
        )`, []);
        const existing = await queryTurso(`SELECT nilai FROM pengaturan_sistem WHERE kunci = 'tahun_ajaran' LIMIT 1`, []);
        if (!existing || existing.length === 0) {
            await queryTurso(`INSERT INTO pengaturan_sistem (kunci, nilai) VALUES ('tahun_ajaran', '2026/2027')`, []);
        }
    } catch (_) {}
}

async function muatTahunAjaran() {
    try {
        const rows = await queryTurso(`SELECT nilai FROM pengaturan_sistem WHERE kunci = 'tahun_ajaran' LIMIT 1`, []);
        if (rows && rows.length > 0) tahunAjaranAktif = rows[0].nilai || '2026/2027';
    } catch (_) {
        tahunAjaranAktif = '2026/2027';
    }

    document.getElementById('display-tahun-ajaran').textContent = tahunAjaranAktif;
    document.getElementById('lulus-ta-label').textContent = tahunAjaranAktif;

    const [y1, y2] = tahunAjaranAktif.split('/').map(Number);
    const nextTA = `${y1 + 1}/${y2 + 1}`;
    document.getElementById('label-next-ta').textContent = nextTA;
}

async function naikkanTahunAjaranBerikutnya() {
    const [y1, y2] = tahunAjaranAktif.split('/').map(Number);
    const nextTA = `${y1 + 1}/${y2 + 1}`;

    const belumLulus = semuaSiswaCache.filter(s => {
        const k = normalizeKelas(s.kelas).toUpperCase();
        return k.startsWith('XII') && String(s.status_siswa || '').toLowerCase() !== 'lulus';
    });

    if (belumLulus.length > 0) {
        if (!confirm(`Masih ada ${belumLulus.length} siswa Kelas XII yang belum diluluskan. Lanjutkan naikkan tahun ajaran ke ${nextTA}?`)) return;
    } else {
        if (!confirm(`Naikkan Tahun Pelajaran dari ${tahunAjaranAktif} ke ${nextTA}?`)) return;
    }

    try {
        await queryTurso(`UPDATE pengaturan_sistem SET nilai = ? WHERE kunci = 'tahun_ajaran'`, [nextTA]);
        await muatTahunAjaran();
        alert(`Tahun Pelajaran aktif sekarang: ${nextTA}`);
    } catch (err) {
        alert('Gagal naikkan tahun ajaran: ' + err.message);
    }
}

function bukaModalEditTahunAjaran() {
    document.getElementById('input-manual-ta').value = tahunAjaranAktif;
    document.getElementById('modal-edit-ta').classList.remove('hidden');
}

function tutupModalEditTahunAjaran() {
    document.getElementById('modal-edit-ta').classList.add('hidden');
}

async function simpanManualTahunAjaran() {
    const val = document.getElementById('input-manual-ta').value.trim();
    if (!/^\d{4}\/\d{4}$/.test(val)) {
        alert('Format harus YYYY/YYYY, contoh: 2026/2027');
        return;
    }
    try {
        await queryTurso(`UPDATE pengaturan_sistem SET nilai = ? WHERE kunci = 'tahun_ajaran'`, [val]);
        await muatTahunAjaran();
        tutupModalEditTahunAjaran();
        alert('Tahun Pelajaran diperbarui: ' + val);
    } catch (err) {
        alert('Gagal simpan: ' + err.message);
    }
}

// ============================================================================
// MUAT SEMUA SISWA (CACHE)
// ============================================================================
async function muatSemuaSiswa() {
    try {
        const rows = await queryTurso(`SELECT nisn, nama, kelas, status_siswa, status_presensi FROM siswa ORDER BY kelas ASC, nama ASC`, []);
        semuaSiswaCache = rows || [];
    } catch (err) {
        console.error('Gagal muat siswa:', err);
        semuaSiswaCache = [];
    }
}

function isiDropdownKelasTab1() {
    const sel = document.getElementById('filter-kelas-tab1');
    const selAsal = document.getElementById('naik-kelas-asal');
    const kelasSet = [...new Set(semuaSiswaCache.map(s => normalizeKelas(s.kelas)).filter(Boolean))]
        .sort((a, b) => a.localeCompare(b, 'id', { numeric: true }));

    if (sel) {
        sel.innerHTML = '<option value="semua">Semua Kelas</option>' +
            kelasSet.map(k => `<option value="${escapeHtml(k)}">${escapeHtml(k)}</option>`).join('');
    }
    if (selAsal) {
        selAsal.innerHTML = '<option value="">Pilih Kelas Asal...</option>' +
            kelasSet.filter(k => !k.toUpperCase().startsWith('XII')).map(k => `<option value="${escapeHtml(k)}">${escapeHtml(k)}</option>`).join('');
    }
}

// ============================================================================
// TAB 1: DAFTAR SISWA AKTIF & KENAIKAN KELAS (PAGINASI 10)
// ============================================================================
function muatSiswaTab1() {
    const tbody = document.getElementById('tabel-tab1-body');
    if (!tbody) return;

    const kelasFilter = document.getElementById('filter-kelas-tab1').value;
    const cari = document.getElementById('search-tab1').value.trim().toLowerCase();

    let list = semuaSiswaCache.filter(s => String(s.status_siswa || 'Aktif').toLowerCase() === 'aktif');
    if (kelasFilter !== 'semua') {
        list = list.filter(s => normalizeKelas(s.kelas).toUpperCase() === kelasFilter.toUpperCase());
    }
    if (cari) {
        list = list.filter(s =>
            String(s.nama || '').toLowerCase().includes(cari) ||
            String(s.nisn || '').toLowerCase().includes(cari)
        );
    }

    // Reset ke halaman 1 saat filter berubah (dipanggil dari input)
    const total = list.length;
    totalPageState.tab1 = Math.max(1, Math.ceil(total / PAGE_SIZE));
    if (pageState.tab1 > totalPageState.tab1) pageState.tab1 = totalPageState.tab1;

    const page = sliceHalaman(list, 'tab1');

    if (!page.length) {
        tbody.innerHTML = '<tr><td colspan="6" class="p-4 text-center text-slate-400 font-bold">Tidak ada siswa aktif.</td></tr>';
        return;
    }

    tbody.innerHTML = page.map((s, idx) => {
        const globalIdx = `${pageState.tab1}_${idx}`;
        return `
        <tr class="hover:bg-slate-50">
            <td class="p-3 font-mono font-bold text-slate-700">${escapeHtml(s.nisn)}</td>
            <td class="p-3 font-bold text-slate-900">${escapeHtml(s.nama)}</td>
            <td class="p-3 font-mono text-blue-900">${escapeHtml(normalizeKelas(s.kelas))}</td>
            <td class="p-3">
                <input type="text" id="kelas-baru-${globalIdx}" value="${escapeHtml(normalizeKelas(s.kelas))}"
                    class="w-28 border border-slate-300 rounded-lg px-2 py-1 text-xs font-bold outline-none">
            </td>
            <td class="p-3 text-center">
                <span class="bg-emerald-100 text-emerald-800 border border-emerald-300 px-2 py-0.5 rounded-lg text-[10px] font-black">
                    ${escapeHtml(s.status_siswa || 'Aktif')}
                </span>
            </td>
            <td class="p-3 text-center flex flex-wrap justify-center gap-1.5">
                <button onclick="simpanKelasIndividu('${escapeHtml(s.nisn)}', '${globalIdx}')"
                    class="bg-blue-900 hover:bg-blue-800 text-white font-black text-[10px] px-2.5 py-1.5 rounded-lg shadow cursor-pointer">
                    <i class="fa-solid fa-save mr-1"></i>Simpan
                </button>
                <button onclick="tandaiTinggalKelas('${escapeHtml(s.nisn)}')"
                    class="bg-rose-600 hover:bg-rose-700 text-white font-black text-[10px] px-2.5 py-1.5 rounded-lg shadow cursor-pointer">
                    <i class="fa-solid fa-triangle-exclamation mr-1"></i>Tinggal Kelas
                </button>
            </td>
        </tr>
    `}).join('');
}

async function simpanKelasIndividu(nisn, key) {
    const input = document.getElementById(`kelas-baru-${key}`);
    if (!input) return;
    const kelasBaru = normalizeKelas(input.value);
    if (!kelasBaru) { alert('Kelas baru tidak boleh kosong.'); return; }

    try {
        await queryTurso('UPDATE siswa SET kelas = ? WHERE TRIM(CAST(nisn AS TEXT)) = ?', [kelasBaru, nisn]);
        alert(`Kelas siswa ${nisn} berhasil diubah menjadi ${kelasBaru}.`);
        await muatSemuaSiswa();
        isiDropdownKelasTab1();
        muatSiswaTab1();
    } catch (err) {
        alert('Gagal update kelas: ' + err.message);
    }
}

async function tandaiTinggalKelas(nisn) {
    if (!confirm(`Tandai siswa NISN ${nisn} sebagai Tinggal Kelas?`)) return;
    try {
        await queryTurso("UPDATE siswa SET status_siswa = 'Tinggal Kelas' WHERE TRIM(CAST(nisn AS TEXT)) = ?", [nisn]);
        alert('Status siswa ditandai Tinggal Kelas.');
        await muatSemuaSiswa();
        muatSiswaTab1();
        muatSiswaTabLulus();
    } catch (err) {
        alert('Gagal tandai: ' + err.message);
    }
}

// ============================================================================
// TAB 1: PENJURUSAN EXCEL & KENAIKAN ROMBEL MASAL
// ============================================================================
async function prosesExcelPenjurusan() {
    const fileInput = document.getElementById('input-excel-penjurusan');
    if (!fileInput.files || !fileInput.files[0]) {
        alert('Pilih file Excel penjurusan terlebih dahulu.');
        return;
    }

    const file = fileInput.files[0];
    const reader = new FileReader();

    reader.onload = async (e) => {
        try {
            const data = new Uint8Array(e.target.result);
            const workbook = XLSX.read(data, { type: 'array' });
            const sheet = workbook.Sheets[workbook.SheetNames[0]];
            const rows = XLSX.utils.sheet_to_json(sheet, { defval: '' });

            if (!rows.length) { alert('File Excel kosong.'); return; }

            let berhasil = 0, gagal = 0;
            for (const row of rows) {
                const nisn = String(row.nisn || row.NISN || '').trim();
                const kelasBaru = normalizeKelas(row.kelas_baru || row.KELAS_BARU || row.kelas || '');
                if (!nisn || !kelasBaru) { gagal++; continue; }
                try {
                    await queryTurso('UPDATE siswa SET kelas = ? WHERE TRIM(CAST(nisn AS TEXT)) = ?', [kelasBaru, nisn]);
                    berhasil++;
                } catch (_) {
                    gagal++;
                }
            }

            alert(`Proses penjurusan selesai. Berhasil: ${berhasil}, Gagal: ${gagal}`);
            fileInput.value = '';
            await muatSemuaSiswa();
            isiDropdownKelasTab1();
            resetKeHalaman1('tab1');
            muatSiswaTab1();
        } catch (err) {
            alert('Gagal baca Excel: ' + err.message);
        }
    };
    reader.readAsArrayBuffer(file);
}

async function prosesKenaikanRombelMasal() {
    const asal = normalizeKelas(document.getElementById('naik-kelas-asal').value);
    const tujuan = normalizeKelas(document.getElementById('naik-kelas-tujuan').value);

    if (!asal || !tujuan) { alert('Pilih kelas asal dan isi kelas tujuan.'); return; }
    if (!confirm(`Naikkan SEMUA siswa dari "${asal}" ke "${tujuan}"?`)) return;

    try {
        const target = semuaSiswaCache.filter(s =>
            normalizeKelas(s.kelas).toUpperCase() === asal.toUpperCase() &&
            String(s.status_siswa || 'Aktif').toLowerCase() === 'aktif'
        );
        for (const s of target) {
            await queryTurso('UPDATE siswa SET kelas = ? WHERE TRIM(CAST(nisn AS TEXT)) = ?', [tujuan, s.nisn]);
        }
        alert(`Berhasil menaikkan ${target.length} siswa dari ${asal} ke ${tujuan}.`);
        document.getElementById('naik-kelas-tujuan').value = '';
        await muatSemuaSiswa();
        isiDropdownKelasTab1();
        resetKeHalaman1('tab1');
        muatSiswaTab1();
    } catch (err) {
        alert('Gagal kenaikan masal: ' + err.message);
    }
}

// ============================================================================
// TAB 2: KELULUSAN KELAS XII (PAGINASI 10)
// ============================================================================
function muatSiswaTabLulus() {
    const tbody = document.getElementById('tabel-lulus-body');
    if (!tbody) return;

    const list = semuaSiswaCache.filter(s => {
        const k = normalizeKelas(s.kelas).toUpperCase();
        return k.startsWith('XII');
    });

    const banner = document.getElementById('teks-status-siklus');
    const belum = list.filter(s => String(s.status_siswa || '').toLowerCase() !== 'lulus');
    if (banner) {
        banner.innerHTML = belum.length === 0
            ? `<i class="fa-solid fa-circle-check text-emerald-600 mr-1.5"></i>Semua siswa Kelas XII sudah diproses. Silakan lanjutkan Kenaikan Kelas.`
            : `<i class="fa-solid fa-circle-info mr-1.5"></i>Masih ada <b>${belum.length}</b> siswa Kelas XII yang belum diluluskan.`;
    }

    const page = sliceHalaman(list, 'tab2');

    if (!page.length) {
        tbody.innerHTML = '<tr><td colspan="6" class="p-4 text-center text-slate-400 font-bold">Tidak ada siswa Kelas XII.</td></tr>';
        return;
    }

    tbody.innerHTML = page.map(s => {
        const isLulus = String(s.status_siswa || '').toLowerCase() === 'lulus';
        return `
            <tr class="hover:bg-indigo-50/40">
                <td class="p-3 text-center">
                    <input type="checkbox" class="cb-lulus-siswa rounded" value="${escapeHtml(s.nisn)}" ${isLulus ? 'disabled' : ''}>
                </td>
                <td class="p-3 font-mono font-bold text-slate-700">${escapeHtml(s.nisn)}</td>
                <td class="p-3 font-bold text-slate-900">${escapeHtml(s.nama)}</td>
                <td class="p-3 font-mono text-blue-900">${escapeHtml(normalizeKelas(s.kelas))}</td>
                <td class="p-3 text-center">
                    <span class="px-2 py-0.5 rounded-lg text-[10px] font-black border ${isLulus ? 'bg-emerald-100 text-emerald-800 border-emerald-300' : 'bg-slate-100 text-slate-700 border-slate-300'}">
                        ${escapeHtml(s.status_siswa || 'Aktif')}
                    </span>
                </td>
                <td class="p-3 text-center">
                    ${isLulus
                        ? '<span class="text-[10px] text-emerald-700 font-bold">Sudah Lulus</span>'
                        : `<button onclick="luluskanIndividu('${escapeHtml(s.nisn)}')" class="bg-emerald-600 hover:bg-emerald-700 text-white font-black text-[10px] px-2.5 py-1.5 rounded-lg shadow cursor-pointer">
                            <i class="fa-solid fa-graduation-cap mr-1"></i>Luluskan
                           </button>
                           <button onclick="tandaiTinggalKelas('${escapeHtml(s.nisn)}')" class="bg-rose-600 hover:bg-rose-700 text-white font-black text-[10px] px-2.5 py-1.5 rounded-lg shadow cursor-pointer ml-1">
                            Tinggal
                           </button>`}
                </td>
            </tr>
        `;
    }).join('');
}

function toggleCheckAllLulus(checkbox) {
    document.querySelectorAll('.cb-lulus-siswa:not(:disabled)').forEach(cb => {
        cb.checked = checkbox.checked;
    });
}

async function luluskanIndividu(nisn) {
    if (!confirm(`Luluskan siswa NISN ${nisn}?`)) return;
    try {
        await queryTurso("UPDATE siswa SET status_siswa = 'Lulus' WHERE TRIM(CAST(nisn AS TEXT)) = ?", [nisn]);
        alert('Siswa diluluskan.');
        await muatSemuaSiswa();
        muatSiswaTabLulus();
        muatSiswaTab3();
    } catch (err) {
        alert('Gagal luluskan: ' + err.message);
    }
}

async function luluskanMasalSelected() {
    const checked = Array.from(document.querySelectorAll('.cb-lulus-siswa:checked')).map(cb => cb.value);
    if (checked.length === 0) { alert('Pilih minimal 1 siswa.'); return; }
    if (!confirm(`Luluskan ${checked.length} siswa terpilih?`)) return;

    let berhasil = 0;
    for (const nisn of checked) {
        try {
            await queryTurso("UPDATE siswa SET status_siswa = 'Lulus' WHERE TRIM(CAST(nisn AS TEXT)) = ?", [nisn]);
            berhasil++;
        } catch (_) {}
    }
    alert(`Berhasil meluluskan ${berhasil} siswa.`);
    const chkAll = document.getElementById('check-all-lulus');
    if (chkAll) chkAll.checked = false;
    await muatSemuaSiswa();
    muatSiswaTabLulus();
    muatSiswaTab3();
}

// ============================================================================
// TAB 3: KELOLA DATA SISWA (PAGINASI 10)
// ============================================================================
function muatSiswaTab3() {
    const tbody = document.getElementById('tabel-tab3-body');
    if (!tbody) return;

    const cari = (document.getElementById('search-tab3')?.value || '').toLowerCase().trim();
    let list = semuaSiswaCache.slice();
    if (cari) {
        list = list.filter(s =>
            String(s.nama || '').toLowerCase().includes(cari) ||
            String(s.nisn || '').toLowerCase().includes(cari)
        );
    }

    const page = sliceHalaman(list, 'tab3');

    if (!page.length) {
        tbody.innerHTML = '<tr><td colspan="6" class="p-4 text-center text-slate-400 font-bold">Tidak ada data siswa.</td></tr>';
        return;
    }

    tbody.innerHTML = page.map(s => {
        const statusPresensi = s.status_presensi || 'Normal';
        const isKhusus = ['Bebas Presensi', 'Disabilitas'].includes(statusPresensi);
        return `
            <tr class="hover:bg-slate-50">
                <td class="p-3 font-mono font-bold text-slate-700">${escapeHtml(s.nisn)}</td>
                <td class="p-3 font-bold text-slate-900">${escapeHtml(s.nama)}</td>
                <td class="p-3 font-mono text-blue-900">${escapeHtml(normalizeKelas(s.kelas))}</td>
                <td class="p-3 text-center">
                    <span class="bg-slate-100 border border-slate-300 px-2 py-0.5 rounded-lg text-[10px] font-black">
                        ${escapeHtml(s.status_siswa || 'Aktif')}
                    </span>
                </td>
                <td class="p-3 text-center">
                    <span class="px-2 py-0.5 rounded-lg text-[10px] font-black border ${isKhusus ? 'bg-purple-100 text-purple-800 border-purple-300' : 'bg-emerald-100 text-emerald-800 border-emerald-300'}">
                        ${escapeHtml(statusPresensi)}
                    </span>
                </td>
                <td class="p-3 text-center">
                    <button onclick="toggleStatusPresensiSiswa('${escapeHtml(s.nisn)}', '${escapeHtml(statusPresensi)}')"
                        class="bg-purple-700 hover:bg-purple-800 text-white font-black text-[10px] px-2.5 py-1.5 rounded-lg shadow cursor-pointer">
                        <i class="fa-solid fa-toggle-on mr-1"></i>Ubah
                    </button>
                </td>
            </tr>
        `;
    }).join('');
}

async function toggleStatusPresensiSiswa(nisn, current) {
    const next = current === 'Normal' ? 'Bebas Presensi' : 'Normal';
    if (!confirm(`Ubah aturan presensi siswa ${nisn} menjadi "${next}"?`)) return;
    try {
        await queryTurso('UPDATE siswa SET status_presensi = ? WHERE TRIM(CAST(nisn AS TEXT)) = ?', [next, nisn]);
        alert('Status presensi diperbarui.');
        await muatSemuaSiswa();
        muatSiswaTab3();
    } catch (err) {
        alert('Gagal update: ' + err.message);
    }
}

async function simpanSiswaManual() {
    const nisn = document.getElementById('manual-siswa-nisn').value.trim();
    const nama = document.getElementById('manual-siswa-nama').value.trim();
    const kelas = normalizeKelas(document.getElementById('manual-siswa-kelas').value);

    if (!nisn || !nama || !kelas) { alert('Semua kolom wajib diisi.'); return; }

    try {
        await queryTurso(
            'INSERT INTO siswa (nisn, nama, kelas, status_siswa, status_presensi) VALUES (?, ?, ?, ?, ?)',
            [nisn, nama, kelas, 'Aktif', 'Normal']
        );
        alert('Siswa berhasil ditambahkan.');
        document.getElementById('manual-siswa-nisn').value = '';
        document.getElementById('manual-siswa-nama').value = '';
        document.getElementById('manual-siswa-kelas').value = '';
        await muatSemuaSiswa();
        isiDropdownKelasTab1();
        resetKeHalaman1('tab1'); resetKeHalaman1('tab3'); resetKeHalaman1('tab2');
        muatSiswaTab1();
        muatSiswaTab3();
        muatSiswaTabLulus();
    } catch (err) {
        alert('Gagal simpan siswa: ' + err.message);
    }
}

async function prosesImportSiswaBaru() {
    const fileInput = document.getElementById('excel-siswa-baru');
    if (!fileInput.files || !fileInput.files[0]) { alert('Pilih file Excel siswa.'); return; }

    const reader = new FileReader();
    reader.onload = async (e) => {
        try {
            const data = new Uint8Array(e.target.result);
            const workbook = XLSX.read(data, { type: 'array' });
            const sheet = workbook.Sheets[workbook.SheetNames[0]];
            const rows = XLSX.utils.sheet_to_json(sheet, { defval: '' });

            if (!rows.length) { alert('File kosong.'); return; }

            let berhasil = 0, gagal = 0;
            for (const row of rows) {
                const nisn = String(row.nisn || row.NISN || '').trim();
                const nama = String(row.nama || row.NAMA || '').trim();
                const kelas = normalizeKelas(row.kelas || row.KELAS || '');
                if (!nisn || !nama || !kelas) { gagal++; continue; }
                try {
                    const existing = await queryTurso('SELECT nisn FROM siswa WHERE TRIM(CAST(nisn AS TEXT)) = ? LIMIT 1', [nisn]);
                    if (existing && existing.length > 0) {
                        await queryTurso('UPDATE siswa SET nama = ?, kelas = ? WHERE TRIM(CAST(nisn AS TEXT)) = ?', [nama, kelas, nisn]);
                    } else {
                        await queryTurso(
                            'INSERT INTO siswa (nisn, nama, kelas, status_siswa, status_presensi) VALUES (?, ?, ?, ?, ?)',
                            [nisn, nama, kelas, 'Aktif', 'Normal']
                        );
                    }
                    berhasil++;
                } catch (_) {
                    gagal++;
                }
            }

            alert(`Import siswa selesai. Berhasil: ${berhasil}, Gagal: ${gagal}`);
            fileInput.value = '';
            await muatSemuaSiswa();
            isiDropdownKelasTab1();
            resetKeHalaman1('tab1'); resetKeHalaman1('tab3'); resetKeHalaman1('tab2');
            muatSiswaTab1();
            muatSiswaTab3();
        } catch (err) {
            alert('Gagal import: ' + err.message);
        }
    };
    reader.readAsArrayBuffer(fileInput.files[0]);
}

// ============================================================================
// TAB 4: KELOLA DATA GURU / PETUGAS (PAGINASI 10)
// ============================================================================
async function muatDataGuruTab4() {
    const tbody = document.getElementById('tabel-tab4-body');
    if (!tbody) return;
    tbody.innerHTML = '<tr><td colspan="6" class="p-4 text-center text-slate-400 font-bold"><i class="fa-solid fa-spinner fa-spin mr-1"></i> Memuat data guru...</td></tr>';

    try {
        const rows = await queryTurso('SELECT id, username, nama, role, mapel FROM users ORDER BY nama ASC', []);
        semuaGuruCache = rows || [];
        resetKeHalaman1('tab4');
        renderTabelGuruTab4();
    } catch (err) {
        tbody.innerHTML = `<tr><td colspan="6" class="p-4 text-center text-rose-500 font-bold">Error: ${escapeHtml(err.message)}</td></tr>`;
    }
}

function renderTabelGuruTab4() {
    const tbody = document.getElementById('tabel-tab4-body');
    if (!tbody) return;

    if (!semuaGuruCache.length) {
        tbody.innerHTML = '<tr><td colspan="6" class="p-4 text-center text-slate-400 font-bold">Belum ada data guru.</td></tr>';
        sliceHalaman([], 'tab4');
        return;
    }

    const page = sliceHalaman(semuaGuruCache, 'tab4');
    const offset = (pageState.tab4 - 1) * PAGE_SIZE;

    tbody.innerHTML = page.map((g, i) => {
        const idx = offset + i;
        return `
            <tr class="hover:bg-slate-50">
                <td class="p-3 font-mono font-bold text-slate-700">${escapeHtml(g.username)}</td>
                <td class="p-3 font-bold text-slate-900">${escapeHtml(g.nama)}</td>
                <td class="p-3 text-center">
                    <span class="bg-indigo-100 text-indigo-800 border border-indigo-300 px-2 py-0.5 rounded-lg text-[10px] font-black">
                        ${escapeHtml(g.role || 'guru')}
                    </span>
                </td>
                <td class="p-3 text-center">
                    <button onclick="bukaModalEditRole(${idx})" class="bg-blue-900 hover:bg-blue-800 text-white font-black text-[10px] px-2.5 py-1.5 rounded-lg shadow cursor-pointer">
                        <i class="fa-solid fa-user-gear mr-1"></i>Edit Role
                    </button>
                </td>
                <td class="p-3 text-center">
                    <button onclick="resetPasswordGuru('${escapeHtml(g.username)}')" class="bg-amber-600 hover:bg-amber-700 text-white font-black text-[10px] px-2.5 py-1.5 rounded-lg shadow cursor-pointer">
                        <i class="fa-solid fa-key mr-1"></i>Reset
                    </button>
                </td>
                <td class="p-3 text-center">
                    <button onclick="hapusGuru('${escapeHtml(g.username)}')" class="bg-rose-600 hover:bg-rose-700 text-white font-black text-[10px] px-2.5 py-1.5 rounded-lg shadow cursor-pointer">
                        <i class="fa-solid fa-trash mr-1"></i>Hapus
                    </button>
                </td>
            </tr>
        `;
    }).join('');
}

async function simpanGuruManual() {
    const username = document.getElementById('manual-guru-user').value.trim();
    const password = document.getElementById('manual-guru-pass').value.trim() || 'guru123';
    const nama = document.getElementById('manual-guru-nama').value.trim();
    const roles = Array.from(document.querySelectorAll('.cb-manual-guru-role:checked')).map(cb => cb.value);

    if (!username || !nama) { alert('Username dan Nama wajib diisi.'); return; }
    if (roles.length === 0) { alert('Pilih minimal 1 peran.'); return; }

    const roleStr = roles.join(',');

    try {
        const existing = await queryTurso('SELECT username FROM users WHERE LOWER(username) = LOWER(?) LIMIT 1', [username]);
        if (existing && existing.length > 0) {
            alert('Username sudah terdaftar. Gunakan username lain atau edit yang ada.');
            return;
        }
        await queryTurso(
            'INSERT INTO users (username, nama, password, role, mapel) VALUES (?, ?, ?, ?, ?)',
            [username, nama, password, roleStr, null]
        );
        alert('Data guru berhasil disimpan.');
        document.getElementById('manual-guru-user').value = '';
        document.getElementById('manual-guru-nama').value = '';
        document.getElementById('manual-guru-pass').value = 'guru123';
        document.querySelectorAll('.cb-manual-guru-role').forEach(cb => cb.checked = false);
        await muatDataGuruTab4();
    } catch (err) {
        alert('Gagal simpan guru: ' + err.message);
    }
}

async function prosesImportGuruExcel() {
    const fileInput = document.getElementById('excel-guru-file');
    if (!fileInput.files || !fileInput.files[0]) { alert('Pilih file Excel guru.'); return; }

    const reader = new FileReader();
    reader.onload = async (e) => {
        try {
            const data = new Uint8Array(e.target.result);
            const workbook = XLSX.read(data, { type: 'array' });
            const sheet = workbook.Sheets[workbook.SheetNames[0]];
            const rows = XLSX.utils.sheet_to_json(sheet, { defval: '' });

            if (!rows.length) { alert('File kosong.'); return; }

            let berhasil = 0, gagal = 0;
            for (const row of rows) {
                const username = String(row.username || row.USERNAME || '').trim();
                const nama = String(row.nama || row.NAMA || '').trim();
                const password = String(row.password || row.PASSWORD || 'guru123').trim();
                const role = String(row.role || row.ROLE || 'mapel').trim();
                if (!username || !nama) { gagal++; continue; }
                try {
                    const existing = await queryTurso('SELECT username FROM users WHERE LOWER(username) = LOWER(?) LIMIT 1', [username]);
                    if (existing && existing.length > 0) {
                        await queryTurso('UPDATE users SET nama = ?, password = ?, role = ? WHERE username = ?', [nama, password, role, username]);
                    } else {
                        await queryTurso(
                            'INSERT INTO users (username, nama, password, role, mapel) VALUES (?, ?, ?, ?, ?)',
                            [username, nama, password, role, null]
                        );
                    }
                    berhasil++;
                } catch (_) {
                    gagal++;
                }
            }

            alert(`Import guru selesai. Berhasil: ${berhasil}, Gagal: ${gagal}`);
            fileInput.value = '';
            await muatDataGuruTab4();
        } catch (err) {
            alert('Gagal import: ' + err.message);
        }
    };
    reader.readAsArrayBuffer(fileInput.files[0]);
}

function bukaModalEditRole(idx) {
    const g = semuaGuruCache[idx];
    if (!g) return;
    document.getElementById('edit-role-guru-user').value = g.username;
    document.getElementById('edit-role-guru-nama').textContent = `${g.nama} (${g.username})`;

    const rolesArr = String(g.role || '').split(',').map(s => s.trim().toLowerCase());
    document.querySelectorAll('.cb-edit-role-item').forEach(cb => {
        cb.checked = rolesArr.includes(cb.value.toLowerCase());
    });

    document.getElementById('modal-edit-role-guru').classList.remove('hidden');
}

function tutupModalEditRole() {
    document.getElementById('modal-edit-role-guru').classList.add('hidden');
}

async function simpanEditRoleGuru() {
    const username = document.getElementById('edit-role-guru-user').value;
    const roles = Array.from(document.querySelectorAll('.cb-edit-role-item:checked')).map(cb => cb.value);
    if (!username) return;
    if (roles.length === 0) { alert('Pilih minimal 1 role.'); return; }

    try {
        await queryTurso('UPDATE users SET role = ? WHERE username = ?', [roles.join(','), username]);
        alert('Role guru berhasil diperbarui.');
        tutupModalEditRole();
        await muatDataGuruTab4();
    } catch (err) {
        alert('Gagal update role: ' + err.message);
    }
}

async function resetPasswordGuru(username) {
    if (!confirm(`Reset password ${username} ke "guru123"?`)) return;
    try {
        await queryTurso('UPDATE users SET password = ? WHERE username = ?', ['guru123', username]);
        alert('Password berhasil direset ke: guru123');
    } catch (err) {
        alert('Gagal reset password: ' + err.message);
    }
}

async function hapusGuru(username) {
    if (!confirm(`Hapus akun guru ${username}? Tindakan ini tidak dapat dibatalkan.`)) return;
    try {
        await queryTurso('DELETE FROM users WHERE username = ?', [username]);
        alert('Akun guru dihapus.');
        await muatDataGuruTab4();
    } catch (err) {
        alert('Gagal hapus guru: ' + err.message);
    }
}

// ============================================================================
// TAB 5: MUTASI SISWA (PAGINASI 10)
// ============================================================================
async function muatMutasiKeluar() {
    const tbody = document.getElementById('tabel-mutasi-keluar-body');
    if (!tbody) return;

    try {
        const rows = await queryTurso(
            "SELECT nisn, nama, kelas, status_siswa FROM siswa WHERE LOWER(COALESCE(status_siswa, '')) IN ('mutasi keluar', 'non-aktif', 'keluar') ORDER BY nama ASC",
            []
        );
        mutasiKeluarCache = rows || [];
        resetKeHalaman1('tab5');
        renderTabelMutasiKeluar();
    } catch (err) {
        tbody.innerHTML = `<tr><td colspan="5" class="p-4 text-center text-rose-500 font-bold">Error: ${escapeHtml(err.message)}</td></tr>`;
    }
}

function renderTabelMutasiKeluar() {
    const tbody = document.getElementById('tabel-mutasi-keluar-body');
    if (!tbody) return;

    const page = sliceHalaman(mutasiKeluarCache, 'tab5');
    if (!page.length) {
        tbody.innerHTML = '<tr><td colspan="5" class="p-4 text-center text-slate-400 font-bold">Tidak ada siswa mutasi keluar.</td></tr>';
        return;
    }

    tbody.innerHTML = page.map(s => `
        <tr class="hover:bg-slate-50">
            <td class="p-3 font-mono font-bold text-slate-700">${escapeHtml(s.nisn)}</td>
            <td class="p-3 font-bold text-slate-900">${escapeHtml(s.nama)}</td>
            <td class="p-3 font-mono text-blue-900">${escapeHtml(normalizeKelas(s.kelas))}</td>
            <td class="p-3 text-center">
                <span class="bg-rose-100 text-rose-800 border border-rose-300 px-2 py-0.5 rounded-lg text-[10px] font-black">
                    ${escapeHtml(s.status_siswa || 'Non-Aktif')}
                </span>
            </td>
            <td class="p-3 text-center">
                <button onclick="aktifkanKembaliSiswa('${escapeHtml(s.nisn)}')" class="bg-emerald-600 hover:bg-emerald-700 text-white font-black text-[10px] px-2.5 py-1.5 rounded-lg shadow cursor-pointer">
                    <i class="fa-solid fa-user-check mr-1"></i>Aktifkan
                </button>
            </td>
        </tr>
    `).join('');
}

async function simpanMutasiMasuk() {
    const nisn = document.getElementById('mutasi-masuk-nisn').value.trim();
    const nama = document.getElementById('mutasi-masuk-nama').value.trim();
    const kelas = normalizeKelas(document.getElementById('mutasi-masuk-kelas').value);

    if (!nisn || !nama || !kelas) { alert('Semua kolom wajib diisi.'); return; }

    try {
        const existing = await queryTurso('SELECT nisn FROM siswa WHERE TRIM(CAST(nisn AS TEXT)) = ? LIMIT 1', [nisn]);
        if (existing && existing.length > 0) {
            await queryTurso("UPDATE siswa SET nama = ?, kelas = ?, status_siswa = 'Aktif' WHERE TRIM(CAST(nisn AS TEXT)) = ?", [nama, kelas, nisn]);
        } else {
            await queryTurso(
                "INSERT INTO siswa (nisn, nama, kelas, status_siswa, status_presensi) VALUES (?, ?, ?, 'Aktif', 'Normal')",
                [nisn, nama, kelas]
            );
        }
        alert('Siswa mutasi masuk berhasil disimpan.');
        document.getElementById('mutasi-masuk-nisn').value = '';
        document.getElementById('mutasi-masuk-nama').value = '';
        document.getElementById('mutasi-masuk-kelas').value = '';
        await muatSemuaSiswa();
        isiDropdownKelasTab1();
        await muatMutasiKeluar();
        resetKeHalaman1('tab1'); resetKeHalaman1('tab3');
        muatSiswaTab1();
        muatSiswaTab3();
    } catch (err) {
        alert('Gagal simpan mutasi masuk: ' + err.message);
    }
}

async function aktifkanKembaliSiswa(nisn) {
    if (!confirm(`Aktifkan kembali siswa NISN ${nisn}?`)) return;
    try {
        await queryTurso("UPDATE siswa SET status_siswa = 'Aktif' WHERE TRIM(CAST(nisn AS TEXT)) = ?", [nisn]);
        alert('Siswa diaktifkan kembali.');
        await muatSemuaSiswa();
        await muatMutasiKeluar();
        muatSiswaTab1();
        muatSiswaTab3();
    } catch (err) {
        alert('Gagal aktifkan kembali: ' + err.message);
    }
}
