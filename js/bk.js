/**
 * ============================================================================
 * MENU BK - SMAN 2 KARANGANYAR (3 TAB: PRESENSI S/I/A/D, PELANGGARAN, LAPORAN)
 * ============================================================================
 */

let currentUserSession = null;
let currentBKData = [];
let currentKelasList = [];
let cacheSemuaSiswaBK = [];
let currentPelanggaranData = [];
let laporanMasukBKCache = [];
let laporanMasukTableName = 'laporan_bk';
let laporanAktifIndex = -1;

const MAP_STATUS_KODE = { 'S': 'Sakit', 'I': 'Izin', 'A': 'Alpa', 'D': 'Dispensasi' };

// ============================================================================
// INIT
// ============================================================================
window.addEventListener('load', async function() {
    currentUserSession = requireLogin();
    if (!currentUserSession) return;

    const r = String(currentUserSession.role || '').toLowerCase();
    const isAllowed = r.includes('bk') || r.includes('stp2k') || r.includes('admin') || r.includes('superadmin');
    if (!isAllowed) {
        alert('Akses Ditolak! Akun Anda tidak memiliki otoritas Guru BK.');
        window.location.replace('login.html');
        return;
    }

    document.getElementById('display-user-name').textContent =
        currentUserSession.nama || currentUserSession.username;
    document.getElementById('filterTanggal').value = getTanggalWIB();
    document.getElementById('pelanggaranTanggal').value = getTanggalWIB();

    renderMenu();
    await muatKelasList();
    await Promise.all([
        muatPresensiBK(),
        muatPelanggaranBK(),
        muatLaporanMasukBK()
    ]);
});

// ============================================================================
// MENU & NAVIGASI TAB
// ============================================================================
function renderMenu() {
    const container = document.getElementById('menuDropdown');
    if (!container || !currentUserSession) return;
    const menus = getInternalMenuItems(currentUserSession);
    container.innerHTML = menus.map(m => `
        <a href="${m.url}" class="flex items-center gap-2.5 px-3.5 py-2.5 text-slate-800 hover:bg-blue-50 hover:text-blue-950 font-bold transition">
            <i class="fa-solid ${m.icon} w-4 text-center text-blue-900"></i>
            <span>${escapeHtml(m.label)}</span>
        </a>
    `).join('') + `
        <div class="border-t border-slate-200 my-1"></div>
        <button onclick="bukaModalGantiPassword()" class="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-amber-700 hover:bg-amber-50 font-bold transition">
            <i class="fa-solid fa-key w-4 text-center"></i>
            <span>Ganti Password</span>
        </button>
        <button onclick="logoutUser()" class="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-rose-600 hover:bg-rose-50 font-bold transition">
            <i class="fa-solid fa-power-off w-4 text-center"></i>
            <span>Logout</span>
        </button>
    `;
}

function toggleMenu() {
    const dd = document.getElementById('menuDropdown');
    if (dd) dd.classList.toggle('hidden');
}

document.addEventListener('click', (e) => {
    const wrapper = document.getElementById('menuWrapper');
    const dd = document.getElementById('menuDropdown');
    if (wrapper && dd && !wrapper.contains(e.target)) {
        dd.classList.add('hidden');
    }
});

function switchTabBK(tabId) {
    document.querySelectorAll('.bk-tab-content').forEach(el => el.classList.add('hidden'));
    const target = document.getElementById(tabId);
    if (target) target.classList.remove('hidden');

    document.querySelectorAll('.tab-bk-btn').forEach(btn => {
        btn.className = "tab-bk-btn flex-1 min-w-[170px] px-4 py-2.5 rounded-xl font-black text-xs sm:text-sm transition cursor-pointer flex items-center justify-center gap-2 text-slate-600 hover:bg-slate-100";
    });
    const active = document.getElementById('btn-' + tabId);
    if (active) {
        active.className = "tab-bk-btn flex-1 min-w-[170px] px-4 py-2.5 rounded-xl font-black text-xs sm:text-sm transition cursor-pointer flex items-center justify-center gap-2 bg-blue-900 text-white shadow-sm";
    }

    if (tabId === 'tabPresensi') muatPresensiBK();
    if (tabId === 'tabPelanggaran') muatPelanggaranBK();
    if (tabId === 'tabLaporan') muatLaporanMasukBK();
}

// ============================================================================
// MUAT DAFTAR KELAS & SISWA (GLOBAL UNTUK DROPDOWN)
// ============================================================================
async function muatKelasList() {
    try {
        const rows = await queryTurso(
            "SELECT DISTINCT kelas FROM siswa WHERE kelas IS NOT NULL AND TRIM(kelas) != '' ORDER BY kelas ASC",
            []
        );
        currentKelasList = [...new Set((rows || []).map(r => normalizeKelas(r.kelas)).filter(Boolean))]
            .sort((a, b) => a.localeCompare(b, 'id', { numeric: true }));

        const selFilter = document.getElementById('filterKelas');
        if (selFilter) {
            selFilter.innerHTML = '<option value="">-- Semua Kelas --</option>' +
                currentKelasList.map(k => `<option value="${escapeHtml(k)}">${escapeHtml(k)}</option>`).join('');
        }
        const selTambah = document.getElementById('tambahKelasPresensi');
        if (selTambah) {
            selTambah.innerHTML = '<option value="">-- Pilih Kelas --</option>' +
                currentKelasList.map(k => `<option value="${escapeHtml(k)}">${escapeHtml(k)}</option>`).join('');
        }
        const selPelanggaran = document.getElementById('pelanggaranKelas');
        if (selPelanggaran) {
            selPelanggaran.innerHTML = '<option value="">-- Pilih Kelas --</option>' +
                currentKelasList.map(k => `<option value="${escapeHtml(k)}">${escapeHtml(k)}</option>`).join('');
        }
    } catch (err) {
        console.error('Gagal muat kelas:', err);
    }
}

async function muatSemuaSiswaCache() {
    if (cacheSemuaSiswaBK.length > 0) return cacheSemuaSiswaBK;
    try {
        const rows = await queryTurso('SELECT nisn, nama, kelas FROM siswa ORDER BY kelas ASC, nama ASC', []);
        cacheSemuaSiswaBK = Array.isArray(rows) ? rows : [];
    } catch (_) {
        cacheSemuaSiswaBK = [];
    }
    return cacheSemuaSiswaBK;
}

function isiSiswaUntukTambahPresensi() {
    isiDropdownSiswa('tambahKelasPresensi', 'tambahSiswaPresensi', '-- Pilih Kelas Dahulu --');
}

function isiSiswaPelanggaran() {
    isiDropdownSiswa('pelanggaranKelas', 'pelanggaranSiswa', '-- Pilih Kelas Dahulu --');
}

async function isiDropdownSiswa(kelasId, siswaId, placeholder) {
    const kelas = normalizeKelas(document.getElementById(kelasId)?.value || '');
    const selectSiswa = document.getElementById(siswaId);
    if (!selectSiswa) return;

    if (!kelas) {
        selectSiswa.innerHTML = `<option value="">${placeholder}</option>`;
        return;
    }

    await muatSemuaSiswaCache();
    const list = cacheSemuaSiswaBK
        .filter(s => normalizeKelas(s.kelas).toUpperCase() === kelas.toUpperCase())
        .sort((a, b) => String(a.nama || '').localeCompare(String(b.nama || ''), 'id'));

    if (!list.length) {
        selectSiswa.innerHTML = '<option value="">-- Tidak ada siswa --</option>';
        return;
    }

    selectSiswa.innerHTML = '<option value="">-- Pilih Siswa --</option>' +
        list.map(s => `<option value="${escapeHtml(s.nisn)}" data-nama="${escapeHtml(s.nama)}">${escapeHtml(s.nama)} (${escapeHtml(s.nisn)})</option>`).join('');
}

// ============================================================================
// TAB 1: PRESENSI S/I/A/D
// ============================================================================
async function muatPresensiBK() {
    const tbody = document.getElementById('tabelBKBody');
    const tgl = document.getElementById('filterTanggal').value;
    const kelasFilter = normalizeKelas(document.getElementById('filterKelas').value);
    const statusFilter = document.getElementById('filterStatus').value;
    const cariFilter = document.getElementById('filterCari').value.trim().toLowerCase();

    if (!tgl) { alert('Pilih tanggal terlebih dahulu.'); return; }

    tbody.innerHTML = '<tr><td colspan="8" class="p-6 text-center text-slate-400 font-bold"><i class="fa-solid fa-spinner fa-spin mr-1"></i> Memuat data...</td></tr>';

    try {
        const presensiRows = await queryTurso(
            `SELECT p.id, p.nisn, p.tanggal, p.status, p.keterangan,
                    s.nama AS nama_siswa, s.kelas AS kelas_siswa
             FROM presensi p
             LEFT JOIN siswa s ON TRIM(CAST(s.nisn AS TEXT)) = TRIM(CAST(p.nisn AS TEXT))
             WHERE p.tanggal = ?
               AND p.status IN ('Sakit', 'Izin', 'Alpa', 'Alpha', 'Dispensasi', 'Pulang Mendahului')
             ORDER BY s.kelas ASC, s.nama ASC`,
            [tgl]
        );

        const kedisiplinanRows = await queryTurso(
            `SELECT id, nisn, catatan_pelanggaran, penanganan_bk, tindak_lanjut, created_at
             FROM kedisiplinan
             WHERE SUBSTRING(created_at, 1, 10) = ?`,
            [tgl]
        );

        const penangananMap = {};
        (kedisiplinanRows || []).forEach(k => {
            const key = String(k.nisn || '').trim();
            if (!penangananMap[key]) penangananMap[key] = [];
            penangananMap[key].push(k);
        });

        let combined = (presensiRows || []).map(p => {
            const nisn = String(p.nisn || '').trim();
            const penangananList = penangananMap[nisn] || [];
            const penangananTeks = penangananList
                .map(k => k.penanganan_bk || k.catatan_pelanggaran || '')
                .filter(Boolean)
                .join(' | ');
            return {
                presensi_id: p.id,
                nisn,
                nama: p.nama_siswa || '(Nama tidak ditemukan)',
                kelas: normalizeKelas(p.kelas_siswa),
                tanggal: p.tanggal,
                status: p.status === 'Alpha' ? 'Alpa' : p.status,
                keterangan: p.keterangan || '',
                penanganan_bk: penangananTeks,
                penanganan_raw: penangananList
            };
        });

        if (kelasFilter) {
            combined = combined.filter(c => c.kelas.toUpperCase() === kelasFilter.toUpperCase());
        }
        if (statusFilter) {
            combined = combined.filter(c => c.status === statusFilter);
        }
        if (cariFilter) {
            combined = combined.filter(c =>
                c.nama.toLowerCase().includes(cariFilter) ||
                c.nisn.toLowerCase().includes(cariFilter)
            );
        }

        currentBKData = combined;
        renderTabelBK(combined);
        updateStatistikPresensi(combined);
    } catch (err) {
        console.error('Gagal muat presensi BK:', err);
        tbody.innerHTML = `<tr><td colspan="8" class="p-6 text-center text-rose-500 font-bold">Error: ${escapeHtml(err.message)}</td></tr>`;
    }
}

function renderTabelBK(list) {
    const tbody = document.getElementById('tabelBKBody');
    const infoJumlah = document.getElementById('infoJumlah');
    infoJumlah.textContent = `${list.length} siswa`;

    if (!list || list.length === 0) {
        tbody.innerHTML = '<tr><td colspan="8" class="p-6 text-center text-slate-400 font-bold">Tidak ada siswa tidak masuk pada filter ini.</td></tr>';
        return;
    }

    const statusBadge = (st) => {
        const map = {
            'Sakit': 'bg-blue-100 text-blue-800 border-blue-300',
            'Izin': 'bg-indigo-100 text-indigo-800 border-indigo-300',
            'Alpa': 'bg-rose-100 text-rose-800 border-rose-300',
            'Dispensasi': 'bg-emerald-100 text-emerald-800 border-emerald-300',
            'Pulang Mendahului': 'bg-purple-100 text-purple-800 border-purple-300'
        };
        return map[st] || 'bg-slate-100 text-slate-800 border-slate-300';
    };

    tbody.innerHTML = list.map((item, idx) => `
        <tr class="hover:bg-blue-50/50">
            <td class="p-3 text-center font-mono text-slate-500">${idx + 1}</td>
            <td class="p-3 font-mono font-bold text-slate-700">${escapeHtml(item.nisn)}</td>
            <td class="p-3 font-black text-slate-900">${escapeHtml(item.nama)}</td>
            <td class="p-3 font-mono font-bold text-blue-900">${escapeHtml(item.kelas)}</td>
            <td class="p-3 text-center">
                <span class="inline-block px-2 py-0.5 rounded-lg text-[10px] font-black border ${statusBadge(item.status)}">${escapeHtml(item.status)}</span>
            </td>
            <td class="p-3 text-[11px] text-slate-600">${escapeHtml(item.keterangan || '-')}</td>
            <td class="p-3 text-[11px] text-purple-800">${item.penanganan_bk ? escapeHtml(item.penanganan_bk) : '<span class="text-slate-400 italic">Belum ada</span>'}</td>
            <td class="p-3 text-center">
                <button onclick="bukaModalEditPresensi(${idx})" class="bg-blue-950 hover:bg-blue-900 text-white font-black text-[10px] px-2.5 py-1.5 rounded-lg shadow inline-flex items-center gap-1 cursor-pointer">
                    <i class="fa-solid fa-pen-to-square"></i> Edit Status
                </button>
            </td>
        </tr>
    `).join('');
}

function updateStatistikPresensi(list) {
    let sakit = 0, izin = 0, alpa = 0, dispen = 0;
    list.forEach(i => {
        if (i.status === 'Sakit') sakit++;
        else if (i.status === 'Izin') izin++;
        else if (i.status === 'Alpa') alpa++;
        else if (i.status === 'Dispensasi') dispen++;
    });
    document.getElementById('statSakit').textContent = sakit;
    document.getElementById('statIzin').textContent = izin;
    document.getElementById('statAlpa').textContent = alpa;
    document.getElementById('statDispen').textContent = dispen;
    document.getElementById('statTotal').textContent = list.length;
}

// Tambah Presensi Manual
function bukaFormTambahPresensi() {
    document.getElementById('panelTambahPresensi').classList.remove('hidden');
    document.getElementById('tambahKelasPresensi').value = '';
    document.getElementById('tambahSiswaPresensi').innerHTML = '<option value="">-- Pilih Kelas Dahulu --</option>';
    document.getElementById('tambahStatusPresensi').value = 'Sakit';
    document.getElementById('tambahKeteranganPresensi').value = '';
}

function tutupFormTambahPresensi() {
    document.getElementById('panelTambahPresensi').classList.add('hidden');
}

async function simpanTambahPresensiManual() {
    const nisn = document.getElementById('tambahSiswaPresensi').value.trim();
    const status = document.getElementById('tambahStatusPresensi').value;
    const keterangan = document.getElementById('tambahKeteranganPresensi').value.trim();
    const tgl = document.getElementById('filterTanggal').value;
    const nama = document.getElementById('tambahSiswaPresensi').selectedOptions[0]?.dataset?.nama || '';

    if (!nisn) { alert('Pilih siswa terlebih dahulu.'); return; }

    try {
        await queryTurso('DELETE FROM presensi WHERE TRIM(CAST(nisn AS TEXT)) = ? AND tanggal = ?', [nisn, tgl]);
        await queryTurso(
            'INSERT INTO presensi (nisn, tanggal, status, keterangan, created_at) VALUES (?, ?, ?, ?, ?)',
            [nisn, tgl, status, keterangan || `Input BK ${currentUserSession.nama || currentUserSession.username}`, `${tgl} ${getJamWIB()}`]
        );
        alert(`Presensi ${nama} (${status}) berhasil ditambahkan!`);
        tutupFormTambahPresensi();
        await muatPresensiBK();
    } catch (err) {
        alert('Gagal tambah presensi: ' + err.message);
    }
}

// Edit Status Presensi (Modal kecil)
function bukaModalEditPresensi(idx) {
    const item = currentBKData[idx];
    if (!item) return;
    document.getElementById('editPresensiNama').textContent = item.nama;
    document.getElementById('editPresensiKelas').textContent = item.kelas;
    document.getElementById('editPresensiTanggal').textContent = item.tanggal;
    document.getElementById('editPresensiNisn').value = item.nisn;
    document.getElementById('editPresensiTanggalVal').value = item.tanggal;
    document.getElementById('editPresensiStatus').value = item.status;
    document.getElementById('editPresensiKeterangan').value = item.keterangan || '';
    document.getElementById('modalEditPresensi').classList.remove('hidden');
}

function tutupModalEditPresensi() {
    document.getElementById('modalEditPresensi').classList.add('hidden');
}

async function simpanEditPresensi() {
    const nisn = document.getElementById('editPresensiNisn').value.trim();
    const tanggal = document.getElementById('editPresensiTanggalVal').value.trim();
    const status = document.getElementById('editPresensiStatus').value;
    const keterangan = document.getElementById('editPresensiKeterangan').value.trim();

    if (!nisn || !tanggal) { alert('Data tidak lengkap.'); return; }

    try {
        await queryTurso(
            'UPDATE presensi SET status = ?, keterangan = ? WHERE TRIM(CAST(nisn AS TEXT)) = ? AND tanggal = ?',
            [status, keterangan, nisn, tanggal]
        );
        alert('Status kehadiran berhasil diperbarui!');
        tutupModalEditPresensi();
        await muatPresensiBK();
    } catch (err) {
        alert('Gagal update status: ' + err.message);
    }
}

function eksporExcelPresensiBK() {
    if (!currentBKData || currentBKData.length === 0) {
        alert('Tidak ada data untuk diexport.');
        return;
    }
    const headers = ['No', 'NISN', 'Nama Siswa', 'Kelas', 'Tanggal', 'Status', 'Keterangan', 'Penanganan BK'];
    const rows = currentBKData.map((item, idx) => [
        idx + 1, item.nisn, item.nama, item.kelas, item.tanggal,
        item.status, item.keterangan || '-', item.penanganan_bk || '-'
    ]);
    exportToExcel('BK_Siswa_Tidak_Masuk', 'BK Presensi', headers, rows);
}

// ============================================================================
// TAB 2: PELANGGARAN SISWA (KEDISIPLINAN)
// ============================================================================
async function muatPelanggaranBK() {
    const tbody = document.getElementById('tabelPelanggaranBody');
    if (!tbody) return;
    tbody.innerHTML = '<tr><td colspan="9" class="p-6 text-center text-slate-400 font-bold"><i class="fa-solid fa-spinner fa-spin mr-1"></i> Memuat data pelanggaran...</td></tr>';

    try {
        const rows = await queryTurso(
            `SELECT k.id, k.nisn, k.catatan_pelanggaran, k.penanganan_bk, k.tindak_lanjut,
                    k.diinput_oleh, k.created_at,
                    s.nama AS nama_siswa, s.kelas AS kelas_siswa
             FROM kedisiplinan k
             LEFT JOIN siswa s ON TRIM(CAST(s.nisn AS TEXT)) = TRIM(CAST(k.nisn AS TEXT))
             ORDER BY k.created_at DESC LIMIT 300`,
            []
        );
        currentPelanggaranData = rows || [];
        renderTabelPelanggaran();
    } catch (err) {
        console.error('Gagal muat pelanggaran:', err);
        tbody.innerHTML = `<tr><td colspan="9" class="p-6 text-center text-rose-500 font-bold">Error: ${escapeHtml(err.message)}</td></tr>`;
    }
}

function renderTabelPelanggaran() {
    const tbody = document.getElementById('tabelPelanggaranBody');
    if (!tbody) return;

    const kw = (document.getElementById('cariPelanggaran')?.value || '').toLowerCase().trim();
    let list = currentPelanggaranData.slice();
    if (kw) {
        list = list.filter(k => {
            const text = `${k.nama_siswa || ''} ${k.nisn || ''} ${k.kelas_siswa || ''} ${k.catatan_pelanggaran || ''} ${k.penanganan_bk || ''}`.toLowerCase();
            return text.includes(kw);
        });
    }

    if (!list.length) {
        tbody.innerHTML = '<tr><td colspan="9" class="p-6 text-center text-slate-400 font-bold">Belum ada catatan pelanggaran.</td></tr>';
        return;
    }

    tbody.innerHTML = list.map((item, idx) => `
        <tr class="hover:bg-rose-50/40">
            <td class="p-3 text-center font-mono text-slate-500">${idx + 1}</td>
            <td class="p-3 font-mono text-[11px] text-slate-600">${escapeHtml(item.created_at || '-')}</td>
            <td class="p-3 font-mono font-bold text-slate-700">${escapeHtml(item.nisn || '-')}</td>
            <td class="p-3 font-black text-slate-900">${escapeHtml(item.nama_siswa || '(Siswa)')}</td>
            <td class="p-3 font-mono font-bold text-blue-900">${escapeHtml(item.kelas_siswa || '-')}</td>
            <td class="p-3 text-[11px] text-rose-900 font-semibold">${escapeHtml(item.catatan_pelanggaran || '-')}</td>
            <td class="p-3 text-[11px] text-purple-800">${item.penanganan_bk ? escapeHtml(item.penanganan_bk) : '<span class="text-slate-400 italic">Belum ada</span>'}</td>
            <td class="p-3 text-[11px] text-slate-600">${escapeHtml(item.diinput_oleh || '-')}</td>
            <td class="p-3 text-center">
                <button onclick="bukaEditPenangananPelanggaran(${item.id}, '${escapeHtml(item.nama_siswa || '').replace(/'/g, "\\'")}')"
                    class="bg-purple-700 hover:bg-purple-800 text-white font-black text-[10px] px-2.5 py-1.5 rounded-lg shadow inline-flex items-center gap-1 cursor-pointer">
                    <i class="fa-solid fa-notes-medical"></i> Penanganan
                </button>
            </td>
        </tr>
    `).join('');
}

async function simpanPelanggaranBaru() {
    const nisn = document.getElementById('pelanggaranSiswa').value.trim();
    const tanggal = document.getElementById('pelanggaranTanggal').value;
    const tingkat = document.getElementById('pelanggaranTingkat').value;
    const catatan = document.getElementById('pelanggaranCatatan').value.trim();

    if (!nisn) { alert('Pilih siswa terlebih dahulu.'); return; }
    if (!tanggal) { alert('Pilih tanggal kejadian.'); return; }
    if (!catatan) { alert('Catatan pelanggaran wajib diisi.'); return; }

    const catatanLengkap = `[${tingkat}] ${catatan}`;
    const waktuInput = `${tanggal} ${getJamWIB()}`;

    try {
        await queryTurso(
            'INSERT INTO kedisiplinan (nisn, catatan_pelanggaran, diinput_oleh, created_at, waktu_input) VALUES (?, ?, ?, ?, ?)',
            [nisn, catatanLengkap, currentUserSession.nama || currentUserSession.username, waktuInput, waktuInput]
        );
        alert('Catatan pelanggaran berhasil disimpan!');
        document.getElementById('pelanggaranCatatan').value = '';
        document.getElementById('pelanggaranSiswa').value = '';
        await muatPelanggaranBK();
    } catch (err) {
        alert('Gagal simpan pelanggaran: ' + err.message);
    }
}

function bukaEditPenangananPelanggaran(id, nama) {
    const item = currentPelanggaranData.find(k => k.id === id);
    if (!item) return;
    document.getElementById('editPenangananId').value = id;
    document.getElementById('editPenangananNama').textContent = nama || item.nama_siswa || item.nisn;
    document.getElementById('editPenangananCatatan').value = item.penanganan_bk || '';
    document.getElementById('panelEditPenangananPelanggaran').classList.remove('hidden');
    document.getElementById('panelEditPenangananPelanggaran').scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function tutupEditPenangananPelanggaran() {
    document.getElementById('panelEditPenangananPelanggaran').classList.add('hidden');
}

async function simpanEditPenangananPelanggaran() {
    const id = document.getElementById('editPenangananId').value;
    const catatan = document.getElementById('editPenangananCatatan').value.trim();
    if (!id) return;

    try {
        await queryTurso('UPDATE kedisiplinan SET penanganan_bk = ? WHERE id = ?', [catatan, id]);
        alert('Penanganan BK berhasil disimpan!');
        tutupEditPenangananPelanggaran();
        await muatPelanggaranBK();
    } catch (err) {
        alert('Gagal simpan penanganan: ' + err.message);
    }
}

function eksporExcelPelanggaranBK() {
    if (!currentPelanggaranData || currentPelanggaranData.length === 0) {
        alert('Tidak ada data untuk diexport.');
        return;
    }
    const headers = ['No', 'Tanggal', 'NISN', 'Nama', 'Kelas', 'Catatan Pelanggaran', 'Penanganan BK', 'Diinput Oleh'];
    const rows = currentPelanggaranData.map((k, idx) => [
        idx + 1, k.created_at || '-', k.nisn || '-', k.nama_siswa || '-', k.kelas_siswa || '-',
        k.catatan_pelanggaran || '-', k.penanganan_bk || '-', k.diinput_oleh || '-'
    ]);
    exportToExcel('BK_Pelanggaran_Siswa', 'Pelanggaran', headers, rows);
}

// ============================================================================
// TAB 3: LAPORAN MASUK BK (ANONIM) — DUA KOLOM INLINE, TANPA POP-UP
// ============================================================================
async function cekTabelLaporanBK() {
    try {
        const res = await queryTurso(
            "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('laporan_bk', 'laporan_anonim', 'pengaduan') LIMIT 1",
            []
        );
        laporanMasukTableName = (res && res.length > 0) ? res[0].name : 'laporan_bk';
    } catch (_) {
        laporanMasukTableName = 'laporan_bk';
    }
}

async function muatLaporanMasukBK() {
    const container = document.getElementById('containerLaporanMasukBK');
    if (container) {
        container.innerHTML = '<p class="text-center text-slate-400 italic py-6 text-xs"><i class="fa-solid fa-spinner fa-spin mr-1"></i> Memuat laporan...</p>';
    }

    try {
        await cekTabelLaporanBK();
        const rows = await queryTurso(
            `SELECT * FROM ${laporanMasukTableName} ORDER BY created_at DESC LIMIT 200`,
            []
        );
        laporanMasukBKCache = rows || [];
        renderDaftarLaporanBK();
        updateBadgeLaporanBaru();
    } catch (err) {
        if (container) {
            container.innerHTML = `<p class="text-center text-rose-500 font-bold py-6 text-xs">Gagal memuat laporan: ${escapeHtml(err.message)}</p>`;
        }
    }
}

function updateBadgeLaporanBaru() {
    const badge = document.getElementById('badgeLaporanBaruBK');
    if (!badge) return;
    const count = laporanMasukBKCache.filter(l => {
        const st = String(l.status || '').toLowerCase();
        return st === 'pending' || st === 'baru' || st === '';
    }).length;
    if (count > 0) {
        badge.textContent = count;
        badge.classList.remove('hidden');
    } else {
        badge.classList.add('hidden');
    }
}

function getFilteredLaporanBK() {
    const statusFilter = (document.getElementById('filterStatusLaporanBK')?.value || '').toLowerCase();
    const cariFilter = (document.getElementById('filterCariLaporanBK')?.value || '').toLowerCase().trim();

    let list = laporanMasukBKCache.slice();
    if (statusFilter) {
        if (statusFilter === 'pending') {
            list = list.filter(l => {
                const st = String(l.status || '').toLowerCase();
                return st === 'pending' || st === 'baru' || st === '';
            });
        } else {
            list = list.filter(l => String(l.status || '').toLowerCase() === statusFilter);
        }
    }
    if (cariFilter) {
        list = list.filter(l => {
            const text = `${l.kategori || ''} ${l.kronologi || ''} ${l.isi_laporan || ''} ${l.tempat || l.tempat_kejadian || ''}`.toLowerCase();
            return text.includes(cariFilter);
        });
    }
    return list;
}

function renderDaftarLaporanBK() {
    const container = document.getElementById('containerLaporanMasukBK');
    if (!container) return;
    const list = getFilteredLaporanBK();

    if (!list.length) {
        container.innerHTML = '<p class="text-center text-slate-400 italic py-6 text-xs">Tidak ada laporan masuk.</p>';
        return;
    }

    container.innerHTML = list.map((l, idx) => {
        const status = String(l.status || 'pending').toLowerCase();
        const statusClass = status === 'selesai'
            ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
            : status === 'diproses'
                ? 'bg-amber-100 text-amber-800 border-amber-300'
                : 'bg-rose-100 text-rose-800 border-rose-300';
        const isAnonim = l.is_anonim === 1 || l.anonim === 1 || String(l.nisn || '').toUpperCase() === 'ANONIM' || !l.nama;
        const isi = l.kronologi || l.isi_laporan || l.isi || '-';
        const kategori = l.kategori || l.jenis_laporan || 'Umum';
        const tanggal = l.tanggal || (l.created_at ? String(l.created_at).slice(0, 10) : '-');
        const aktif = idx === laporanAktifIndex;

        return `
            <button onclick="pilihLaporanBK(${idx})"
                class="w-full text-left p-3 rounded-2xl border-2 transition cursor-pointer ${aktif ? 'border-purple-600 bg-purple-50 shadow-md' : 'border-slate-200 bg-slate-50 hover:border-purple-300 hover:bg-purple-50/40'}">
                <div class="flex items-center justify-between gap-2 mb-1">
                    <span class="text-[10px] font-black px-2 py-0.5 rounded-lg border ${statusClass}">${escapeHtml(status.toUpperCase())}</span>
                    <span class="text-[10px] font-mono text-slate-500">${escapeHtml(tanggal)}</span>
                </div>
                <p class="text-xs font-black text-slate-900">${escapeHtml(kategori)}</p>
                <p class="text-[11px] text-slate-600 line-clamp-2 mt-0.5">${escapeHtml(isi)}</p>
                <div class="flex items-center justify-between mt-1.5 text-[10px]">
                    <span class="font-bold ${isAnonim ? 'text-purple-700' : 'text-blue-700'}">
                        <i class="fa-solid ${isAnonim ? 'fa-user-secret' : 'fa-user'} mr-1"></i>
                        ${isAnonim ? 'ANONIM' : escapeHtml(l.nama || 'Siswa')}
                    </span>
                    ${l.tindak_lanjut ? '<span class="text-emerald-700 font-bold"><i class="fa-solid fa-check mr-1"></i>Ada tindak lanjut</span>' : ''}
                </div>
            </button>
        `;
    }).join('');
}

function pilihLaporanBK(idx) {
    const list = getFilteredLaporanBK();
    const item = list[idx];
    if (!item) return;
    laporanAktifIndex = idx;

    document.getElementById('panelDetailLaporanKosong').classList.add('hidden');
    document.getElementById('panelDetailLaporanIsi').classList.remove('hidden');

    const status = String(item.status || 'pending').toLowerCase();
    const kategori = item.kategori || item.jenis_laporan || 'Umum';
    const tanggal = item.tanggal || (item.created_at ? String(item.created_at).slice(0, 10) : '-');
    const tempat = item.tempat || item.tempat_kejadian || '-';
    const isAnonim = item.is_anonim === 1 || item.anonim === 1 || String(item.nisn || '').toUpperCase() === 'ANONIM' || !item.nama;
    const pelapor = isAnonim ? 'Anonim (Rahasia)' : `${item.nama || 'Siswa'} ${item.kelas ? '(' + item.kelas + ')' : ''}`;
    const kronologi = item.kronologi || item.isi_laporan || item.isi || '-';

    document.getElementById('detailLaporanKategori').textContent = kategori;
    document.getElementById('detailLaporanTanggal').textContent = tanggal;
    document.getElementById('detailLaporanTempat').textContent = tempat;
    document.getElementById('detailLaporanPelapor').textContent = pelapor;
    document.getElementById('detailLaporanKronologi').textContent = kronologi;
    document.getElementById('detailLaporanId').value = item.id || '';
    document.getElementById('detailLaporanTable').value = laporanMasukTableName;
    document.getElementById('detailLaporanStatus').value = ['pending', 'diproses', 'selesai'].includes(status) ? status : 'pending';
    document.getElementById('detailLaporanTindakLanjut').value = item.tindak_lanjut || '';

    const badge = document.getElementById('laporanAktifBadge');
    if (badge) {
        badge.textContent = `ID #${item.id || '-'}`;
        badge.className = 'text-[10px] font-black px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 border border-purple-300';
    }

    renderDaftarLaporanBK();
}

async function simpanTindakLanjutLaporan() {
    const id = document.getElementById('detailLaporanId').value;
    const table = document.getElementById('detailLaporanTable').value || laporanMasukTableName;
    const status = document.getElementById('detailLaporanStatus').value;
    const catatanRaw = document.getElementById('detailLaporanTindakLanjut').value.trim();

    if (!id) { alert('ID laporan tidak ditemukan.'); return; }

    const petugas = currentUserSession.nama || currentUserSession.username || 'BK';
    const waktu = `${getTanggalWIB()} ${getJamWIB()}`;
    const catatan = catatanRaw ? `[${petugas} - ${waktu}] ${catatanRaw}` : '';

    try {
        const pragma = await queryTurso(`PRAGMA table_info(${table})`, []);
        const cols = (pragma || []).map(c => String(c.name).toLowerCase());
        const updates = [];
        const params = [];

        if (cols.includes('status')) { updates.push('status = ?'); params.push(status); }
        if (cols.includes('tindak_lanjut')) { updates.push('tindak_lanjut = ?'); params.push(catatan); }
        else if (cols.includes('penanganan_bk')) { updates.push('penanganan_bk = ?'); params.push(catatan); }

        if (!updates.length) {
            alert('Tabel laporan tidak memiliki kolom status/tindak_lanjut.');
            return;
        }

        params.push(id);
        await queryTurso(`UPDATE ${table} SET ${updates.join(', ')} WHERE id = ?`, params);

        alert('Tindak lanjut laporan berhasil disimpan!');
        laporanAktifIndex = -1;
        await muatLaporanMasukBK();

        // Reset panel kanan
        document.getElementById('panelDetailLaporanIsi').classList.add('hidden');
        document.getElementById('panelDetailLaporanKosong').classList.remove('hidden');
        const badge = document.getElementById('laporanAktifBadge');
        if (badge) {
            badge.textContent = 'Belum dipilih';
            badge.className = 'text-[10px] font-black px-2 py-0.5 rounded-full bg-slate-100 text-slate-600';
        }
    } catch (err) {
        alert('Gagal simpan tindak lanjut: ' + err.message);
    }
}
