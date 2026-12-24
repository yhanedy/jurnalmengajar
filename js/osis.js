/**
 * ============================================================================
 * PORTAL KEDISIPLINAN OSIS - SMAN 2 KARANGANYAR
 * Hanya bisa menambah laporan pelanggaran (ke tabel kedisiplinan)
 * ============================================================================
 */

let currentUserSession = null;
let daftarKelasOsis = [];
let cacheSiswaOsis = [];

window.addEventListener('load', async function() {
    currentUserSession = requireLogin();
    if (!currentUserSession) return;

    const r = String(currentUserSession.role || '').toLowerCase();
    const isAllowed = r.includes('osis') || r.includes('bk') || r.includes('stp2k') || r.includes('admin') || r.includes('superadmin');
    if (!isAllowed) {
        alert('Akses Ditolak! Halaman ini khusus Pengurus OSIS & Guru BK.');
        window.location.replace('index.html');
        return;
    }

    document.getElementById('display-user-name').textContent =
        currentUserSession.nama || currentUserSession.username;
    document.getElementById('osis-tanggal').value = getTanggalWIB();

    renderMenuOsis();
    await muatKelasOsis();
    await muatRiwayatOsis();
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
function renderMenuOsis() {
    const container = document.getElementById('menuDropdown');
    if (!container || !currentUserSession) return;
    const menus = getInternalMenuItems(currentUserSession);
    container.innerHTML = menus.map(m => `
        <a href="${m.url}" class="flex items-center gap-2.5 px-3.5 py-2.5 text-slate-800 hover:bg-teal-50 hover:text-teal-950 font-bold transition">
            <i class="fa-solid ${m.icon} w-4 text-center text-teal-800"></i>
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

// ============================================================================
// MUAT KELAS & SISWA
// ============================================================================
async function muatKelasOsis() {
    try {
        const rows = await queryTurso(
            "SELECT DISTINCT kelas FROM siswa WHERE kelas IS NOT NULL AND TRIM(kelas) != '' ORDER BY kelas ASC",
            []
        );
        daftarKelasOsis = [...new Set((rows || []).map(r => normalizeKelas(r.kelas)).filter(Boolean))]
            .sort((a, b) => a.localeCompare(b, 'id', { numeric: true }));

        const sel = document.getElementById('osis-kelas');
        sel.innerHTML = '<option value="">-- Pilih Kelas --</option>' +
            daftarKelasOsis.map(k => `<option value="${escapeHtml(k)}">${escapeHtml(k)}</option>`).join('');
    } catch (err) {
        console.error('Gagal muat kelas OSIS:', err);
    }
}

async function muatSiswaOsis(kelasId, siswaId) {
    const kelas = normalizeKelas(document.getElementById(kelasId)?.value || '');
    const selectSiswa = document.getElementById(siswaId);
    if (!selectSiswa) return;

    if (!kelas) {
        selectSiswa.innerHTML = '<option value="">-- Pilih Kelas Dahulu --</option>';
        return;
    }

    selectSiswa.innerHTML = '<option value="">Memuat siswa...</option>';
    try {
        if (!cacheSiswaOsis.length) {
            const rows = await queryTurso('SELECT nisn, nama, kelas FROM siswa ORDER BY nama ASC', []);
            cacheSiswaOsis = Array.isArray(rows) ? rows : [];
        }
        const list = cacheSiswaOsis
            .filter(s => normalizeKelas(s.kelas).toUpperCase() === kelas.toUpperCase())
            .sort((a, b) => String(a.nama || '').localeCompare(String(b.nama || ''), 'id'));

        if (!list.length) {
            selectSiswa.innerHTML = '<option value="">-- Tidak ada siswa --</option>';
            return;
        }
        selectSiswa.innerHTML = '<option value="">-- Pilih Siswa --</option>' +
            list.map(s => `<option value="${escapeHtml(s.nisn)}">${escapeHtml(s.nama)} (${escapeHtml(s.nisn)})</option>`).join('');
    } catch (err) {
        selectSiswa.innerHTML = '<option value="">Gagal memuat siswa</option>';
    }
}

// ============================================================================
// SIMPAN LAPORAN PELANGGARAN OSIS (INSERT ke kedisiplinan)
// ============================================================================
async function simpanPelanggaranOsis() {
    const nisn = document.getElementById('osis-nisn').value.trim();
    const tanggal = document.getElementById('osis-tanggal').value;
    const tingkat = document.getElementById('osis-tingkat').value;
    const catatan = document.getElementById('osis-catatan').value.trim();
    const btn = document.getElementById('btnKirimOsis');

    if (!nisn) { alert('Pilih siswa terlebih dahulu.'); return; }
    if (!tanggal) { alert('Pilih tanggal kejadian.'); return; }
    if (!catatan) { alert('Catatan pelanggaran wajib diisi.'); return; }

    const namaPelapor = currentUserSession.nama || currentUserSession.username || 'OSIS';
    const catatanLengkap = `[OSIS - ${tingkat}] ${catatan} (Dilaporkan oleh: ${namaPelapor})`;
    const waktuInput = `${tanggal} ${getJamWIB()}`;

    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Mengirim...';

    try {
        await queryTurso(
            'INSERT INTO kedisiplinan (nisn, catatan_pelanggaran, diinput_oleh, created_at, waktu_input) VALUES (?, ?, ?, ?, ?)',
            [nisn, catatanLengkap, `OSIS: ${namaPelapor}`, waktuInput, waktuInput]
        );
        alert('Laporan pelanggaran berhasil dikirim ke Guru BK!');
        document.getElementById('osis-nisn').value = '';
        document.getElementById('osis-catatan').value = '';
        document.getElementById('osis-tingkat').value = 'Ringan';
        await muatRiwayatOsis();
    } catch (err) {
        alert('Gagal mengirim laporan: ' + err.message);
    } finally {
        btn.disabled = false;
        btn.innerHTML = '<i class="fa-solid fa-paper-plane"></i> Kirim Laporan Ke Guru BK';
    }
}

// ============================================================================
// RIWAYAT LAPORAN OSIS (hanya laporan yang diinput oleh OSIS yang login)
// ============================================================================
async function muatRiwayatOsis() {
    const tbody = document.getElementById('tabel-osis-body');
    if (!tbody) return;
    tbody.innerHTML = '<tr><td colspan="4" class="p-4 text-center text-slate-400 font-bold"><i class="fa-solid fa-spinner fa-spin mr-1"></i> Memuat riwayat...</td></tr>';

    try {
        const namaPelapor = currentUserSession.nama || currentUserSession.username || '';
        const rows = await queryTurso(
            `SELECT k.id, k.nisn, k.catatan_pelanggaran, k.penanganan_bk, k.tindak_lanjut, k.diinput_oleh, k.created_at,
                    s.nama AS nama_siswa, s.kelas AS kelas_siswa
             FROM kedisiplinan k
             LEFT JOIN siswa s ON TRIM(CAST(s.nisn AS TEXT)) = TRIM(CAST(k.nisn AS TEXT))
             WHERE k.diinput_oleh LIKE 'OSIS:%' 
               AND LOWER(k.diinput_oleh) LIKE LOWER(?)
             ORDER BY k.created_at DESC LIMIT 100`,
            [`%${namaPelapor}%`]
        );

        const list = rows || [];
        if (!list.length) {
            tbody.innerHTML = '<tr><td colspan="4" class="p-4 text-center text-slate-400 font-bold">Belum ada laporan yang Anda kirim.</td></tr>';
            return;
        }

        tbody.innerHTML = list.map(k => {
            const status = k.penanganan_bk || k.tindak_lanjut
                ? '<span class="bg-emerald-100 text-emerald-800 border border-emerald-300 px-2 py-0.5 rounded-lg text-[10px] font-black">Ditindaklanjuti BK</span>'
                : '<span class="bg-amber-100 text-amber-800 border border-amber-300 px-2 py-0.5 rounded-lg text-[10px] font-black">Menunggu BK</span>';
            return `
                <tr class="hover:bg-teal-50/40">
                    <td class="p-3 font-mono text-[11px] text-slate-600 whitespace-nowrap">${escapeHtml(k.created_at || '-')}</td>
                    <td class="p-3 font-bold text-slate-900">${escapeHtml(k.nama_siswa || '(Siswa)')} <span class="text-[10px] font-mono text-teal-700">(${escapeHtml(k.kelas_siswa || '-')})</span></td>
                    <td class="p-3 text-[11px] text-slate-700">${escapeHtml(k.catatan_pelanggaran || '-')}</td>
                    <td class="p-3 text-center">${status}</td>
                </tr>
            `;
        }).join('');
    } catch (err) {
        tbody.innerHTML = `<tr><td colspan="4" class="p-4 text-center text-rose-500 font-bold">Error: ${escapeHtml(err.message)}</td></tr>`;
    }
}
