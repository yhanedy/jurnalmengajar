/**
 * ============================================================================
 * DASHBOARD KEPALA SEKOLAH (READ-ONLY) - SMAN 2 KARANGANYAR
 * ============================================================================
 */

let chartPresensiSiswa = null;
let chartPelanggaranAnonim = null;
let chartTopGuruJurnal = null;

let globalSiswaKepsek = [];
let globalPresensiHariIni = [];
let globalJurnalHariIni = [];
let globalKedisiplinan = [];
let globalLaporanAnonim = [];
let globalGuruList = [];
let globalKelasList = [];
let globalRekapStatusKelas = {};

let currentModalItems = [];
let currentModalRenderer = null;

const KEPSEK_BATAS_MASUK = '07:01:00';
const KEPSEK_BATAS_ALPHA = '08:30:00';
const KEPSEK_BATAS_PULANG = '17:30:00';

// ============================================================================
// INIT
// ============================================================================
window.addEventListener('load', async function() {
    const user = requireLogin();
    if (!user) return;

    const r = String(user.role || '').toLowerCase();
    const allowed = r.includes('kepsek') || r.includes('kepala') || r.includes('superadmin') || r.includes('super_admin') || r.includes('admin');
    if (!allowed) {
        alert('Akses Ditolak! Halaman ini khusus Kepala Sekolah.');
        window.location.replace('index.html');
        return;
    }

    const namaEl = document.getElementById('kepsek-nama-user');
    if (namaEl) namaEl.textContent = user.nama || user.username;

    const tglEl = document.getElementById('kepsek-filter-tanggal');
    if (tglEl) tglEl.value = getTanggalWIB();

    updateLabelTanggalKepsek();
    await muatSemuaDataKepsek();
});

// ============================================================================
// UTIL TANGGAL
// ============================================================================
function geserTanggalKepsek(delta) {
    const input = document.getElementById('kepsek-filter-tanggal');
    if (!input || !input.value) return;
    const [y, m, d] = input.value.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    dt.setDate(dt.getDate() + delta);
    input.value = dt.toISOString().slice(0, 10);
    updateLabelTanggalKepsek();
    muatSemuaDataKepsek();
}

function setTanggalHariIniKepsek() {
    const input = document.getElementById('kepsek-filter-tanggal');
    if (input) input.value = getTanggalWIB();
    updateLabelTanggalKepsek();
    muatSemuaDataKepsek();
}

function updateLabelTanggalKepsek() {
    const input = document.getElementById('kepsek-filter-tanggal');
    const display = document.getElementById('display-tanggal-kepsek');
    if (!input || !display || !input.value) return;
    const [y, m, d] = input.value.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    display.textContent = dt.toLocaleDateString('id-ID', {
        weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
    });
}

function isWaktuLewatKepsek(tanggalLaporan, batasJam) {
    const tglHariIni = getTanggalWIB();
    if (tanggalLaporan < tglHariIni) return true;
    if (tanggalLaporan > tglHariIni) return false;
    return getJamWIB() >= batasJam;
}

// ============================================================================
// MUAT SEMUA DATA (READ-ONLY)
// ============================================================================
async function muatSemuaDataKepsek() {
    const tgl = document.getElementById('kepsek-filter-tanggal')?.value || getTanggalWIB();
    const iconRefresh = document.getElementById('icon-refresh-kepsek');
    if (iconRefresh) iconRefresh.classList.add('fa-spin');

    try {
        const [siswaRows, presensiRows, jurnalRows, kedisiplinanRows, anonimRows, usersRows] = await Promise.all([
            queryTurso('SELECT nisn, nama, kelas FROM siswa ORDER BY kelas ASC, nama ASC', []).catch(() => []),
            queryTurso('SELECT nisn, tanggal, jam_masuk, jam_pulang, status, keterangan FROM presensi WHERE tanggal = ?', [tgl]).catch(() => []),
            queryTurso('SELECT * FROM jurnal_kbm WHERE SUBSTRING(created_at, 1, 10) = ?', [tgl]).catch(() => []),
            queryTurso('SELECT * FROM kedisiplinan ORDER BY created_at DESC LIMIT 500', []).catch(() => []),
            queryTurso('SELECT * FROM laporan_anonim ORDER BY created_at DESC LIMIT 500', []).catch(() => []),
            queryTurso('SELECT username, nama, role FROM users ORDER BY nama ASC', []).catch(() => [])
        ]);

        globalSiswaKepsek = siswaRows || [];
        globalPresensiHariIni = presensiRows || [];
        globalJurnalHariIni = jurnalRows || [];
        globalKedisiplinan = kedisiplinanRows || [];
        globalLaporanAnonim = anonimRows || [];
        globalGuruList = (usersRows || []).filter(u => {
            const r = String(u.role || '').toLowerCase();
            return !r.includes('admin') && !r.includes('kepsek') && !r.includes('bk') && !r.includes('tu');
        });

        hitungDanRenderSemua(tgl);
    } catch (err) {
        console.error('Gagal memuat data kepsek:', err);
    } finally {
        if (iconRefresh) iconRefresh.classList.remove('fa-spin');
    }
}

// ============================================================================
// HITUNG STATUS SISWA
// ============================================================================
function cariPresensiSiswaKepsek(nisn) {
    if (!nisn) return [];
    return globalPresensiHariIni.filter(p =>
        String(p.nisn || '').trim() === String(nisn).trim()
    );
}

function hitungStatusSiswaKepsek(pList, tanggalLaporan) {
    const pSakit = pList.find(p => p.status === 'Sakit');
    if (pSakit) return { kategori: 'SI', label: 'Sakit', catatan: pSakit.keterangan || 'Sakit' };

    const pIzin = pList.find(p => p.status === 'Izin');
    if (pIzin) return { kategori: 'SI', label: 'Izin', catatan: pIzin.keterangan || 'Izin' };

    const pDispen = pList.find(p => p.status === 'Dispensasi');
    if (pDispen) return { kategori: 'SI', label: 'Dispensasi', catatan: pDispen.keterangan || 'Dispensasi' };

    const pAlpa = pList.find(p => p.status === 'Alpa' || p.status === 'Alpha');
    if (pAlpa) return { kategori: 'ALPHA', label: 'Alpha', catatan: pAlpa.keterangan || 'Alpha' };

    const pPulangAwal = pList.find(p => p.status === 'Pulang Mendahului');
    if (pPulangAwal) return { kategori: 'PULANG_AWAL', label: 'Pulang Awal', catatan: pPulangAwal.keterangan || 'Pulang Mendahului' };

    const pMasuk = pList.find(p => p.jam_masuk);
    if (!pMasuk) {
        if (isWaktuLewatKepsek(tanggalLaporan, KEPSEK_BATAS_ALPHA)) {
            return { kategori: 'ALPHA', label: 'Alpha', catatan: 'Tidak absen masuk s.d 08:30' };
        }
        return { kategori: 'BELUM', label: 'Belum Presensi', catatan: 'Belum presensi' };
    }

    const jamMasuk = pMasuk.jam_masuk;
    let terlambat = false;
    if (pMasuk.status !== 'Hadir') {
        terlambat = (jamMasuk > KEPSEK_BATAS_MASUK || pMasuk.status === 'Terlambat');
    }

    const pPulang = pList.find(p => p.jam_pulang);
    const jamPulang = pPulang ? pPulang.jam_pulang : '-';

    if (jamPulang === '-') {
        if (isWaktuLewatKepsek(tanggalLaporan, KEPSEK_BATAS_PULANG)) {
            return { kategori: 'PULANG_AWAL', label: 'TAP', catatan: 'Tidak absen pulang s.d 17:30' };
        }
        if (terlambat) return { kategori: 'TERLAMBAT', label: 'Terlambat', catatan: `Masuk ${jamMasuk}` };
        return { kategori: 'HADIR', label: 'Hadir Pagi', catatan: `Masuk ${jamMasuk}` };
    }

    if (terlambat) return { kategori: 'TERLAMBAT', label: 'Terlambat', catatan: `Masuk ${jamMasuk} - Pulang ${jamPulang}` };
    return { kategori: 'HADIR', label: 'Hadir Lengkap', catatan: `Masuk ${jamMasuk} - Pulang ${jamPulang}` };
}

// ============================================================================
// RENDER SEMUA KOMPONEN
// ============================================================================
function hitungDanRenderSemua(tgl) {
    // 1) Hitung kehadiran siswa per kelas
    const kelasMap = {};
    let totalHadir = 0, totalTerlambat = 0, totalAlpha = 0, totalSI = 0;

    globalSiswaKepsek.forEach(s => {
        const k = normalizeKelas(s.kelas) || 'Tanpa Kelas';
        if (!kelasMap[k]) kelasMap[k] = { siswa: [], hadir: 0, terlambat: 0, alpha: 0, si: 0, belum: 0 };
        kelasMap[k].siswa.push(s);

        const pList = cariPresensiSiswaKepsek(s.nisn);
        const res = hitungStatusSiswaKepsek(pList, tgl);

        if (res.kategori === 'HADIR') { kelasMap[k].hadir++; totalHadir++; }
        else if (res.kategori === 'TERLAMBAT') { kelasMap[k].terlambat++; totalTerlambat++; }
        else if (res.kategori === 'ALPHA') { kelasMap[k].alpha++; totalAlpha++; }
        else if (res.kategori === 'SI') { kelasMap[k].si++; totalSI++; }
        else if (res.kategori === 'BELUM') { kelasMap[k].belum++; }
    });

    const totalSiswa = globalSiswaKepsek.length;
    const persenHadir = totalSiswa > 0 ? Math.round((totalHadir / totalSiswa) * 100) : 0;

    document.getElementById('kpi-hadir-angka').textContent = totalHadir;
    document.getElementById('kpi-hadir-persen').textContent = `${persenHadir}%`;
    document.getElementById('kpi-total-siswa').textContent = totalSiswa;
    document.getElementById('kpi-terlambat-angka').textContent = totalTerlambat;
    document.getElementById('kpi-alpha-angka').textContent = totalAlpha;

    // 2) Hitung BK & Aduan
    const pelanggaranHariIni = globalKedisiplinan.filter(k => String(k.created_at || '').slice(0, 10) === tgl);
    const anonimHariIni = globalLaporanAnonim.filter(l => String(l.created_at || '').slice(0, 10) === tgl);

    document.getElementById('kpi-pelanggaran-angka').textContent = pelanggaranHariIni.length;
    document.getElementById('kpi-anonim-badge').textContent = `${anonimHariIni.length} Aduan`;

    // 3) Hitung jurnal KBM & guru belum isi
    const jurnalHariIni = globalJurnalHariIni;
    const guruSudahIsiSet = new Set(jurnalHariIni.map(j => String(j.username_guru || '').toLowerCase()).filter(Boolean));
    const guruBelum = globalGuruList.filter(g => !guruSudahIsiSet.has(String(g.username || '').toLowerCase()));

    document.getElementById('kpi-jurnal-terisi').textContent = jurnalHariIni.length;
    document.getElementById('kpi-guru-belum').textContent = `${guruBelum.length} Blm Isi`;

    // 4) Render grafik
    renderChartPresensi({ hadir: totalHadir, terlambat: totalTerlambat, alpha: totalAlpha, si: totalSI });
    renderChartPelanggaran(pelanggaranHariIni.length, anonimHariIni.length);
    renderChartTopGuru(jurnalHariIni);

    // 5) Render grid kelas
    renderGridMonitoringKelas(kelasMap, jurnalHariIni);

    // 6) Render daftar guru belum
    renderDaftarGuruBelum(guruBelum);
}

// ============================================================================
// GRAFIK
// ============================================================================
function renderChartPresensi(data) {
    const ctx = document.getElementById('chartPresensiSiswa');
    if (!ctx) return;
    if (chartPresensiSiswa) chartPresensiSiswa.destroy();

    chartPresensiSiswa = new Chart(ctx, {
        type: 'doughnut',
        data: {
            labels: ['Hadir', 'Terlambat', 'Alpha', 'S/I/D'],
            datasets: [{
                data: [data.hadir, data.terlambat, data.alpha, data.si],
                backgroundColor: ['#10b981', '#f59e0b', '#f43f5e', '#38bdf8'],
                borderColor: '#0a2463',
                borderWidth: 2
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { labels: { color: '#e2e8f0', font: { size: 10, weight: 'bold' } } }
            },
            onClick: (evt, elements) => {
                if (!elements.length) return;
                const idx = elements[0].index;
                const kategori = ['HADIR', 'TERLAMBAT', 'ALPHA', 'SI'][idx];
                bukaDetailPresensiKategori(kategori);
            }
        }
    });
}

function renderChartPelanggaran(jmlPelanggaran, jmlAnonim) {
    const ctx = document.getElementById('chartPelanggaranAnonim');
    if (!ctx) return;
    if (chartPelanggaranAnonim) chartPelanggaranAnonim.destroy();

    chartPelanggaranAnonim = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: ['Pelanggaran BK', 'Aduan Anonim'],
            datasets: [{
                data: [jmlPelanggaran, jmlAnonim],
                backgroundColor: ['#f43f5e', '#a855f7'],
                borderRadius: 8
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: {
                x: { ticks: { color: '#cbd5e1', font: { size: 10, weight: 'bold' } }, grid: { display: false } },
                y: { beginAtZero: true, ticks: { color: '#94a3b8', stepSize: 1 }, grid: { color: 'rgba(148,163,184,0.15)' } }
            },
            onClick: (evt, elements) => {
                if (!elements.length) return;
                const idx = elements[0].index;
                bukaDetailPelanggaranDanAnonim(idx === 0 ? 'PELANGGARAN' : 'ANONIM');
            }
        }
    });
}

function renderChartTopGuru(jurnalList) {
    const ctx = document.getElementById('chartTopGuruJurnal');
    if (!ctx) return;
    if (chartTopGuruJurnal) chartTopGuruJurnal.destroy();

    const countMap = {};
    (jurnalList || []).forEach(j => {
        const nama = j.nama_guru || j.username_guru || 'Guru';
        countMap[nama] = (countMap[nama] || 0) + 1;
    });

    const sorted = Object.entries(countMap).sort((a, b) => b[1] - a[1]).slice(0, 6);
    const labels = sorted.length ? sorted.map(s => s[0]) : ['Belum ada'];
    const values = sorted.length ? sorted.map(s => s[1]) : [0];

    chartTopGuruJurnal = new Chart(ctx, {
        type: 'bar',
        data: {
            labels,
            datasets: [{
                data: values,
                backgroundColor: '#38bdf8',
                borderRadius: 6
            }]
        },
        options: {
            indexAxis: 'y',
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: {
                x: { beginAtZero: true, ticks: { color: '#94a3b8', stepSize: 1 }, grid: { color: 'rgba(148,163,184,0.15)' } },
                y: { ticks: { color: '#e2e8f0', font: { size: 10, weight: 'bold' } }, grid: { display: false } }
            },
            onClick: (evt, elements) => {
                if (!elements.length) return;
                const nama = labels[elements[0].index];
                const list = (jurnalList || []).filter(j => (j.nama_guru || j.username_guru || 'Guru') === nama);
                bukaModalDetailKepsek('Jurnal Guru', `Jurnal oleh ${nama}`, list, item => `
                    <div class="bg-white/5 rounded-xl p-3 border border-blue-400/20">
                        <div class="flex justify-between text-[10px] text-cyan-300 font-mono">
                            <span>${escapeHtml(item.kelas || '-')} • ${escapeHtml(item.mapel || '-')}</span>
                            <span>${escapeHtml(item.created_at || '')}</span>
                        </div>
                        <p class="text-xs text-white font-semibold mt-1">${escapeHtml(item.materi || '-')}</p>
                    </div>
                `);
            }
        }
    });
}

// ============================================================================
// GRID MONITORING KELAS
// ============================================================================
function renderGridMonitoringKelas(kelasMap, jurnalList) {
    const container = document.getElementById('grid-monitoring-kelas');
    if (!container) return;

    const sortedKelas = Object.keys(kelasMap).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    if (!sortedKelas.length) {
        container.innerHTML = '<div class="col-span-full text-center text-blue-200/70 text-xs py-8">Data kelas belum tersedia.</div>';
        return;
    }

    globalRekapStatusKelas = kelasMap;

    container.innerHTML = sortedKelas.map(namaKelas => {
        const info = kelasMap[namaKelas];
        const jurnalKelas = (jurnalList || []).filter(j => normalizeKelas(j.kelas).toUpperCase() === namaKelas.toUpperCase());
        const adaJurnal = jurnalKelas.length > 0;
        const totalSiswa = info.siswa.length;
        const persen = totalSiswa > 0 ? Math.round((info.hadir / totalSiswa) * 100) : 0;

        return `
            <button onclick="bukaDetailKelasKepsek('${escapeHtml(namaKelas).replace(/'/g, "\\'")}')"
                class="text-left p-3 rounded-2xl border ${adaJurnal ? 'border-emerald-400/40 bg-emerald-950/40 hover:bg-emerald-900/50' : 'border-rose-400/40 bg-rose-950/40 hover:bg-rose-900/50'} transition cursor-pointer">
                <div class="flex justify-between items-center">
                    <span class="font-black text-sm text-white">${escapeHtml(namaKelas)}</span>
                    <span class="text-[10px] font-mono font-bold ${adaJurnal ? 'text-emerald-300' : 'text-rose-300'}">
                        ${adaJurnal ? `${jurnalKelas.length} Jurnal` : 'Belum Isi'}
                    </span>
                </div>
                <div class="mt-1 flex items-center justify-between text-[10px] font-mono text-blue-200/80">
                    <span>Hadir: <b class="text-emerald-300">${info.hadir}</b>/${totalSiswa}</span>
                    <span>${persen}%</span>
                </div>
                <div class="mt-1 flex gap-1.5 text-[9px] font-bold">
                    <span class="text-amber-300">T:${info.terlambat}</span>
                    <span class="text-rose-300">A:${info.alpha}</span>
                    <span class="text-sky-300">S:${info.si}</span>
                </div>
            </button>
        `;
    }).join('');
}

// ============================================================================
// DAFTAR GURU BELUM ISI
// ============================================================================
function renderDaftarGuruBelum(list) {
    const container = document.getElementById('list-guru-belum-jurnal');
    const badge = document.getElementById('badge-count-guru-belum');
    if (badge) badge.textContent = list.length;
    if (!container) return;

    if (!list.length) {
        container.innerHTML = '<p class="text-center text-emerald-300 text-xs font-bold py-6">Semua guru sudah mengisi jurnal.</p>';
        return;
    }

    container.innerHTML = list.map(g => `
        <div class="bg-white/5 border border-amber-400/20 rounded-xl px-3 py-2 flex items-center justify-between">
            <div class="min-w-0">
                <p class="text-xs font-bold text-white truncate">${escapeHtml(g.nama || g.username)}</p>
                <p class="text-[10px] font-mono text-blue-200/70">${escapeHtml(g.username || '')}</p>
            </div>
            <span class="text-[9px] font-black bg-amber-400/20 text-amber-200 border border-amber-400/30 px-2 py-0.5 rounded-full shrink-0">Belum</span>
        </div>
    `).join('');
}

function filterDaftarGuruBelum() {
    const kw = (document.getElementById('search-guru-belum')?.value || '').toLowerCase().trim();
    const items = Array.from(document.querySelectorAll('#list-guru-belum-jurnal > div'));
    items.forEach(el => {
        const text = el.textContent.toLowerCase();
        el.style.display = (!kw || text.includes(kw)) ? '' : 'none';
    });
}

function scrollKeMonitoringGuru() {
    const el = document.getElementById('section-monitoring-kelas-guru');
    if (el) el.scrollIntoView({ behavior: 'smooth' });
}

// ============================================================================
// MODAL DETAIL DRILL-DOWN
// ============================================================================
function bukaModalDetailKepsek(subtitle, title, items, renderer) {
    currentModalItems = items || [];
    currentModalRenderer = renderer;

    document.getElementById('modal-detail-subtitle').textContent = subtitle;
    document.getElementById('modal-detail-title').textContent = title;
    document.getElementById('modal-search-input').value = '';
    document.getElementById('modal-detail-count').textContent = `${currentModalItems.length} Data`;
    document.getElementById('modal-detail-body').innerHTML = currentModalItems.length
        ? currentModalItems.map(renderer).join('')
        : '<p class="text-center text-blue-200/70 py-6 text-xs">Tidak ada data.</p>';
    document.getElementById('modalDetailKepsek').classList.remove('hidden');
}

function tutupModalDetailKepsek() {
    document.getElementById('modalDetailKepsek').classList.add('hidden');
}

function filterIsiModalDetail() {
    const kw = (document.getElementById('modal-search-input')?.value || '').toLowerCase().trim();
    const filtered = currentModalItems.filter(item => {
        const text = Object.values(item).join(' ').toLowerCase();
        return !kw || text.includes(kw);
    });
    document.getElementById('modal-detail-count').textContent = `${filtered.length} Data`;
    document.getElementById('modal-detail-body').innerHTML = filtered.length
        ? filtered.map(currentModalRenderer).join('')
        : '<p class="text-center text-blue-200/70 py-6 text-xs">Tidak ada yang cocok.</p>';
}

// ============================================================================
// DRILL-DOWN: PRESENSI
// ============================================================================
function bukaDetailPresensiKategori(kategori) {
    const tgl = document.getElementById('kepsek-filter-tanggal')?.value || getTanggalWIB();
    let list = [];

    globalSiswaKepsek.forEach(s => {
        const pList = cariPresensiSiswaKepsek(s.nisn);
        const res = hitungStatusSiswaKepsek(pList, tgl);
        if (kategori === 'TERLAMBAT_ALPHA') {
            if (res.kategori === 'TERLAMBAT' || res.kategori === 'ALPHA') {
                list.push({ ...s, statusLabel: res.label, catatan: res.catatan, kategori: res.kategori });
            }
        } else if (kategori === 'ALL') {
            list.push({ ...s, statusLabel: res.label, catatan: res.catatan, kategori: res.kategori });
        } else if (res.kategori === kategori) {
            list.push({ ...s, statusLabel: res.label, catatan: res.catatan, kategori: res.kategori });
        }
    });

    bukaModalDetailKepsek(
        `Presensi: ${kategori}`,
        `Daftar Siswa (${list.length})`,
        list,
        item => `
            <div class="bg-white/5 rounded-xl p-3 border border-blue-400/20 flex justify-between items-center gap-2">
                <div class="min-w-0">
                    <p class="text-xs font-bold text-white truncate">${escapeHtml(item.nama)}</p>
                    <p class="text-[10px] font-mono text-cyan-300">${escapeHtml(item.kelas)} • ${escapeHtml(item.nisn)}</p>
                    <p class="text-[10px] text-blue-200/70 mt-0.5">${escapeHtml(item.catatan || '-')}</p>
                </div>
                <span class="text-[10px] font-black px-2 py-1 rounded-lg bg-cyan-400/15 text-cyan-200 border border-cyan-400/30 shrink-0">${escapeHtml(item.statusLabel)}</span>
            </div>
        `
    );
}

// ============================================================================
// DRILL-DOWN: PELANGGARAN & ANONIM
// ============================================================================
function bukaDetailPelanggaranDanAnonim(mode) {
    const tgl = document.getElementById('kepsek-filter-tanggal')?.value || getTanggalWIB();
    if (mode === 'PELANGGARAN' || mode === 'ALL') {
        const list = globalKedisiplinan.filter(k => String(k.created_at || '').slice(0, 10) === tgl);
        bukaModalDetailKepsek(
            'Catatan BK',
            `Pelanggaran / Kedisiplinan (${list.length})`,
            list,
            item => `
                <div class="bg-rose-500/10 rounded-xl p-3 border border-rose-400/25">
                    <p class="text-[10px] font-mono text-rose-300">${escapeHtml(item.created_at || '')} • NISN: ${escapeHtml(item.nisn || '-')}</p>
                    <p class="text-xs text-white font-semibold mt-1">${escapeHtml(item.catatan_pelanggaran || '-')}</p>
                    ${item.penanganan_bk ? `<p class="text-[11px] text-emerald-300 mt-1">Penanganan: ${escapeHtml(item.penanganan_bk)}</p>` : ''}
                </div>
            `
        );
        if (mode === 'ALL') return;
    }

    if (mode === 'ANONIM' || mode === 'ALL') {
        const list = globalLaporanAnonim.filter(l => String(l.created_at || '').slice(0, 10) === tgl);
        bukaModalDetailKepsek(
            'Aduan Anonim',
            `Laporan Masuk (${list.length})`,
            list,
            item => `
                <div class="bg-purple-500/10 rounded-xl p-3 border border-purple-400/25">
                    <p class="text-[10px] font-mono text-purple-300">${escapeHtml(item.created_at || '')} • ${escapeHtml(item.kategori || 'Umum')}</p>
                    <p class="text-xs text-white font-semibold mt-1">${escapeHtml(item.isi_laporan || '-')}</p>
                    ${item.tempat_kejadian ? `<p class="text-[11px] text-blue-200/80 mt-1">Tempat: ${escapeHtml(item.tempat_kejadian)}</p>` : ''}
                </div>
            `
        );
    }
}

// ============================================================================
// DRILL-DOWN: KELAS
// ============================================================================
function bukaDetailKelasKepsek(namaKelas) {
    const info = globalRekapStatusKelas[namaKelas];
    if (!info) return;
    const jurnalKelas = globalJurnalHariIni.filter(j => normalizeKelas(j.kelas).toUpperCase() === namaKelas.toUpperCase());

    const html = `
        <div class="space-y-3">
            <div class="bg-emerald-500/10 border border-emerald-400/30 rounded-2xl p-3 text-xs">
                <p class="font-black text-emerald-300 mb-1">Ringkasan Kelas ${escapeHtml(namaKelas)}</p>
                <div class="grid grid-cols-4 gap-2 text-center font-mono text-[11px]">
                    <div><span class="block text-emerald-300 font-black">${info.hadir}</span>Hadir</div>
                    <div><span class="block text-amber-300 font-black">${info.terlambat}</span>Telat</div>
                    <div><span class="block text-rose-300 font-black">${info.alpha}</span>Alpha</div>
                    <div><span class="block text-sky-300 font-black">${info.si}</span>S/I/D</div>
                </div>
            </div>
            <div class="bg-blue-500/10 border border-blue-400/30 rounded-2xl p-3 text-xs space-y-2">
                <p class="font-black text-cyan-300">Jurnal Guru di Kelas Ini (${jurnalKelas.length})</p>
                ${jurnalKelas.length ? jurnalKelas.map(j => `
                    <div class="bg-white/5 rounded-xl p-2.5 border border-blue-400/20">
                        <p class="text-[10px] font-mono text-cyan-300">${escapeHtml(j.nama_guru || j.username_guru || '-')} • ${escapeHtml(j.mapel || '-')} • Jam ${escapeHtml(j.jam_ke || '-')}</p>
                        <p class="text-xs text-white font-semibold mt-1">${escapeHtml(j.materi || '-')}</p>
                    </div>
                `).join('') : '<p class="text-blue-200/70 italic">Belum ada jurnal untuk kelas ini pada tanggal terpilih.</p>'}
            </div>
        </div>
    `;

    document.getElementById('modal-detail-subtitle').textContent = 'Monitoring Kelas';
    document.getElementById('modal-detail-title').textContent = `Kelas ${namaKelas}`;
    document.getElementById('modal-search-input').value = '';
    document.getElementById('modal-detail-count').textContent = '';
    document.getElementById('modal-detail-body').innerHTML = html;
    document.getElementById('modalDetailKepsek').classList.remove('hidden');
}

// ============================================================================
// DRILL-DOWN: SEMUA JURNAL HARI INI
// ============================================================================
function bukaDetailSemuaJurnalHariIni() {
    bukaModalDetailKepsek(
        'Jurnal KBM',
        `Semua Jurnal Terisi (${globalJurnalHariIni.length})`,
        globalJurnalHariIni,
        item => `
            <div class="bg-white/5 rounded-xl p-3 border border-blue-400/20">
                <div class="flex justify-between text-[10px] font-mono text-cyan-300">
                    <span>${escapeHtml(item.kelas || '-')} • ${escapeHtml(item.mapel || '-')}</span>
                    <span>${escapeHtml(item.created_at || '')}</span>
                </div>
                <p class="text-xs font-bold text-white mt-1">${escapeHtml(item.nama_guru || item.username_guru || '-')}</p>
                <p class="text-[11px] text-blue-200/80 mt-1">${escapeHtml(item.materi || '-')}</p>
            </div>
        `
    );
}
