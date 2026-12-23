/**
 * ============================================================================
 * LOGIKA MENU BK - SMAN 2 KARANGANYAR
 * - Lihat siswa tidak masuk dari presensi (diinput guru via jurnal)
 * - Edit status (S/I/A/D) + keterangan
 * - Tulis penanganan BK di tabel kedisiplinan
 * - Export Excel
 * ============================================================================
 */

let currentUserSession = null;
let currentBKData = [];
let currentKelasList = [];

window.addEventListener('load', async function() {
    currentUserSession = requireLogin();
    if (!currentUserSession) return;

    const r = String(currentUserSession.role || '').toLowerCase();
    if (!(r.includes('bk') || r.includes('stp2k') || r.includes('admin') || r.includes('superadmin'))) {
        alert('Akses Ditolak! Akun Anda tidak memiliki otoritas Guru BK.');
        window.location.replace('login.html');
        return;
    }

    document.getElementById('display-user-name').textContent = currentUserSession.nama || currentUserSession.username;
    document.getElementById('filterTanggal').value = getTanggalWIB();

    renderMenu();
    await muatKelasList();
    await muatDataBK();
});

function escapeHtml(str) {
    if (!str) return '';
    return String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;");
}

function normalizeKelas(val) {
    return String(val || '').replace(/\s+/g, ' ').trim();
}

// ============================================================================
// MENU INTERNAL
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

// ============================================================================
// MUAT KELAS UNTUK FILTER
// ============================================================================
async function muatKelasList() {
    try {
        const rows = await queryTurso("SELECT DISTINCT kelas FROM siswa WHERE kelas IS NOT NULL AND TRIM(kelas) != '' ORDER BY kelas ASC", []);
        currentKelasList = [...new Set((rows || []).map(r => normalizeKelas(r.kelas)).filter(Boolean))]
            .sort((a, b) => a.localeCompare(b, 'id', { numeric: true }));

        const sel = document.getElementById('filterKelas');
        sel.innerHTML = '<option value="">-- Semua Kelas --</option>' +
            currentKelasList.map(k => `<option value="${escapeHtml(k)}">${escapeHtml(k)}</option>`).join('');
    } catch (err) {
        console.error('Gagal muat kelas:', err);
    }
}

// ============================================================================
// MUAT DATA BK (presensi + kedisiplinan)
// ============================================================================
async function muatDataBK() {
    const tbody = document.getElementById('tabelBKBody');
    const tgl = document.getElementById('filterTanggal').value;
    const kelasFilter = normalizeKelas(document.getElementById('filterKelas').value);
    const statusFilter = document.getElementById('filterStatus').value;
    const cariFilter = document.getElementById('filterCari').value.trim().toLowerCase();

    if (!tgl) { alert('Pilih tanggal terlebih dahulu.'); return; }

    tbody.innerHTML = '<tr><td colspan="8" class="p-6 text-center text-slate-400 font-bold"><i class="fa-solid fa-spinner fa-spin mr-1"></i> Memuat data...</td></tr>';

    try {
        // 1) Ambil data presensi tidak hadir pada tanggal itu (join ke siswa untuk nama/kelas)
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

        // 2) Ambil data penanganan BK pada tanggal itu (kedisiplinan)
        const kedisiplinanRows = await queryTurso(
            `SELECT id, nisn, catatan_pelanggaran, penanganan_bk, tindak_lanjut, created_at
             FROM kedisiplinan
             WHERE SUBSTRING(created_at, 1, 10) = ?`,
            [tgl]
        );

        // Map penanganan by nisn (gabungkan catatan)
        const penangananMap = {};
        (kedisiplinanRows || []).forEach(k => {
            const key = String(k.nisn || '').trim();
            if (!penangananMap[key]) penangananMap[key] = [];
            penangananMap[key].push(k);
        });

        // 3) Gabungkan & filter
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

        // Filter kelas
        if (kelasFilter) {
            combined = combined.filter(c => c.kelas.toUpperCase() === kelasFilter.toUpperCase());
        }
        // Filter status
        if (statusFilter) {
            combined = combined.filter(c => c.status === statusFilter);
        }
        // Filter cari
        if (cariFilter) {
            combined = combined.filter(c =>
                c.nama.toLowerCase().includes(cariFilter) ||
                c.nisn.toLowerCase().includes(cariFilter)
            );
        }

        currentBKData = combined;
        renderTabelBK(combined);
        updateStatistik(combined);
    } catch (err) {
        console.error('Gagal muat data BK:', err);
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
                <div class="flex flex-col sm:flex-row gap-1.5 justify-center">
                    <button onclick="bukaModalEditPresensi(${idx})" class="bg-blue-950 hover:bg-blue-900 text-white font-black text-[10px] px-2.5 py-1.5 rounded-lg shadow flex items-center gap-1 justify-center">
                        <i class="fa-solid fa-pen-to-square"></i> Edit Status
                    </button>
                    <button onclick="bukaModalPenangananBK(${idx})" class="bg-purple-700 hover:bg-purple-800 text-white font-black text-[10px] px-2.5 py-1.5 rounded-lg shadow flex items-center gap-1 justify-center">
                        <i class="fa-solid fa-notes-medical"></i> Penanganan
                    </button>
                </div>
            </td>
        </tr>
    `).join('');
}

function updateStatistik(list) {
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

// ============================================================================
// EDIT STATUS PRESENSI
// ============================================================================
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
        // Update presensi untuk nisn+tanggal tersebut
        await queryTurso(
            'UPDATE presensi SET status = ?, keterangan = ? WHERE TRIM(CAST(nisn AS TEXT)) = ? AND tanggal = ?',
            [status, keterangan, nisn, tanggal]
        );
        alert('Status kehadiran berhasil diperbarui!');
        tutupModalEditPresensi();
        muatDataBK();
    } catch (err) {
        alert('Gagal update status: ' + err.message);
    }
}

// ============================================================================
// PENANGANAN BK (kedisiplinan)
// ============================================================================
function bukaModalPenangananBK(idx) {
    const item = currentBKData[idx];
    if (!item) return;
    document.getElementById('penangananNama').textContent = item.nama;
    document.getElementById('penangananKelas').textContent = item.kelas;
    document.getElementById('penangananTanggal').textContent = item.tanggal;
    document.getElementById('penangananNisn').value = item.nisn;
    document.getElementById('penangananTanggalVal').value = item.tanggal;
    document.getElementById('penangananCatatan').value = item.penanganan_bk || '';
    document.getElementById('modalPenangananBK').classList.remove('hidden');
}

function tutupModalPenangananBK() {
    document.getElementById('modalPenangananBK').classList.add('hidden');
}

async function simpanPenangananBK() {
    const nisn = document.getElementById('penangananNisn').value.trim();
    const tanggal = document.getElementById('penangananTanggalVal').value.trim();
    const catatan = document.getElementById('penangananCatatan').value.trim();

    if (!nisn || !tanggal) { alert('Data tidak lengkap.'); return; }
    if (!catatan) { alert('Catatan penanganan tidak boleh kosong.'); return; }

    try {
        // Cek apakah sudah ada record kedisiplinan untuk nisn + tanggal ini
        const existing = await queryTurso(
            'SELECT id FROM kedisiplinan WHERE TRIM(CAST(nisn AS TEXT)) = ? AND SUBSTRING(created_at, 1, 10) = ? LIMIT 1',
            [nisn, tanggal]
        );

        const jamWib = getJamWIB();
        const createdStr = `${tanggal} ${jamWib}`;

        if (existing && existing.length > 0) {
            await queryTurso(
                'UPDATE kedisiplinan SET penanganan_bk = ?, diinput_oleh = ? WHERE id = ?',
                [catatan, currentUserSession.nama || currentUserSession.username, existing[0].id]
            );
        } else {
            // Insert baru: catatan_pelanggaran diisi penanda agar tidak kosong
            await queryTurso(
                'INSERT INTO kedisiplinan (nisn, catatan_pelanggaran, penanganan_bk, diinput_oleh, created_at) VALUES (?, ?, ?, ?, ?)',
                [nisn, '(Dari Menu BK - Siswa Tidak Masuk)', catatan, currentUserSession.nama || currentUserSession.username, createdStr]
            );
        }

        alert('Penanganan BK berhasil disimpan!');
        tutupModalPenangananBK();
        muatDataBK();
    } catch (err) {
        alert('Gagal simpan penanganan: ' + err.message);
    }
}

// ============================================================================
// EXPORT EXCEL
// ============================================================================
function eksporExcelBK() {
    if (!currentBKData || currentBKData.length === 0) {
        alert('Tidak ada data untuk diexport.');
        return;
    }
    const headers = ['No', 'NISN', 'Nama Siswa', 'Kelas', 'Tanggal', 'Status', 'Keterangan', 'Penanganan BK'];
    const rows = currentBKData.map((item, idx) => [
        idx + 1,
        item.nisn,
        item.nama,
        item.kelas,
        item.tanggal,
        item.status,
        item.keterangan || '-',
        item.penanganan_bk || '-'
    ]);
    exportToExcel('BK_Siswa_Tidak_Masuk', 'BK', headers, rows);
}
