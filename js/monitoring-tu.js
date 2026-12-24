/**
 * ============================================================================
 * EXECUTIVE MONITORING JURNAL TU - SMAN 2 KARANGANYAR
 * - Read-only: menampilkan jurnal_tu (Pagi & Siang) + foto
 * - Foto tampil sebagai thumbnail dan bisa diklik (lightbox)
 * ============================================================================
 */

let currentUserSession = null;
let dataJurnalTuHariIni = [];
let daftarFotoLightbox = [];
let indexFotoLightbox = 0;

window.addEventListener('load', async function() {
    currentUserSession = requireLogin();
    if (!currentUserSession) return;

    const r = String(currentUserSession.role || '').toLowerCase();
    const isAllowed = r.includes('kepsek') || r.includes('kepala') || r.includes('admin') || r.includes('superadmin') || r.includes('super_admin') || r.includes('tu') || r.includes('tata_usaha') || r.includes('tatausaha');
    if (!isAllowed) {
        alert('Akses Ditolak! Halaman ini khusus Kepala Sekolah, Admin, dan TU.');
        window.location.replace('index.html');
        return;
    }

    const namaEl = document.getElementById('mtu-nama-user');
    if (namaEl) namaEl.textContent = currentUserSession.nama || currentUserSession.username;

    const tglEl = document.getElementById('mtu-filter-tanggal');
    if (tglEl) tglEl.value = getTanggalWIB();

    updateLabelTanggalMtu();
    await muatDataMonitoringTu();
});

function escapeHtml(str) {
    if (!str) return '';
    return String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;");
}

function geserTanggalMtu(delta) {
    const input = document.getElementById('mtu-filter-tanggal');
    if (!input || !input.value) return;
    const [y, m, d] = input.value.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    dt.setDate(dt.getDate() + delta);
    input.value = dt.toISOString().slice(0, 10);
    updateLabelTanggalMtu();
    muatDataMonitoringTu();
}

function setTanggalHariIniMtu() {
    const input = document.getElementById('mtu-filter-tanggal');
    if (input) input.value = getTanggalWIB();
    updateLabelTanggalMtu();
    muatDataMonitoringTu();
}

function updateLabelTanggalMtu() {
    const input = document.getElementById('mtu-filter-tanggal');
    const display = document.getElementById('display-tanggal-mtu');
    if (!input || !display || !input.value) return;
    const [y, m, d] = input.value.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    display.textContent = dt.toLocaleDateString('id-ID', {
        weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
    });
}

function parseFotoUrls(raw) {
    if (!raw) return [];
    const str = String(raw).trim();
    if (str.startsWith('[')) {
        try {
            const arr = JSON.parse(str);
            if (Array.isArray(arr)) return arr.filter(Boolean);
        } catch (_) {}
    }
    return [str];
}

function toDriveImageUrl(rawUrl) {
    if (!rawUrl) return '';
    const str = String(rawUrl).trim();
    const m = str.match(/\/d\/([a-zA-Z0-9_-]+)/) || str.match(/[?&]id=([a-zA-Z0-9_-]+)/);
    if (m && m[1]) return `https://lh3.googleusercontent.com/d/${m[1]}=w800`;
    return str;
}

async function muatDataMonitoringTu() {
    const tgl = document.getElementById('mtu-filter-tanggal')?.value || getTanggalWIB();
    const iconRefresh = document.getElementById('icon-refresh-mtu');
    if (iconRefresh) iconRefresh.classList.add('fa-spin');

    const container = document.getElementById('container-kartu-tu');
    if (container) {
        container.innerHTML = '<div class="col-span-full glass-card rounded-3xl p-6 text-center text-blue-200/70 text-xs"><i class="fa-solid fa-spinner fa-spin mr-2"></i> Memuat jurnal TU...</div>';
    }

    try {
        const rows = await queryTurso(
            "SELECT * FROM jurnal_tu WHERE tanggal = ? ORDER BY CASE sesi WHEN 'Pagi' THEN 1 ELSE 2 END",
            [tgl]
        );
        dataJurnalTuHariIni = rows || [];

        const pagi = dataJurnalTuHariIni.find(r => r.sesi === 'Pagi');
        const siang = dataJurnalTuHariIni.find(r => r.sesi === 'Siang');
        const totalFoto = dataJurnalTuHariIni.reduce((acc, r) => acc + parseFotoUrls(r.foto_url).length, 0);

        document.getElementById('kpi-pagi-angka').textContent = pagi ? '1' : '0';
        document.getElementById('kpi-siang-angka').textContent = siang ? '1' : '0';
        document.getElementById('kpi-foto-angka').textContent = totalFoto;

        let belum = 0;
        if (!pagi) belum++;
        if (!siang) belum++;
        document.getElementById('kpi-belum-angka').textContent = belum;

        renderSemuaJurnalTu();
    } catch (err) {
        console.error('Gagal muat monitoring TU:', err);
        if (container) {
            container.innerHTML = `<div class="col-span-full glass-card rounded-3xl p-6 text-center text-rose-400 font-bold text-xs">Error: ${escapeHtml(err.message)}</div>`;
        }
    } finally {
        if (iconRefresh) iconRefresh.classList.remove('fa-spin');
    }
}

function renderSemuaJurnalTu() {
    const container = document.getElementById('container-kartu-tu');
    if (!container) return;

    const cari = (document.getElementById('mtu-search')?.value || '').toLowerCase().trim();
    const sesiFilter = document.getElementById('mtu-filter-sesi')?.value || '';

    let list = dataJurnalTuHariIni.slice();
    if (sesiFilter) list = list.filter(r => String(r.sesi) === sesiFilter);
    if (cari) {
        list = list.filter(r => {
            const text = `${r.uraian || ''} ${r.nama_tu || ''} ${r.username_tu || ''} ${r.sesi || ''}`.toLowerCase();
            return text.includes(cari);
        });
    }

    if (!list.length) {
        container.innerHTML = `
            <div class="col-span-full glass-card rounded-3xl p-8 text-center space-y-2">
                <i class="fa-solid fa-folder-open text-blue-300/50 text-4xl"></i>
                <p class="text-xs font-bold text-blue-200/80">Belum ada jurnal TU pada filter/tanggal ini.</p>
            </div>
        `;
        return;
    }

    container.innerHTML = list.map((r, idxCard) => {
        const isPagi = r.sesi === 'Pagi';
        const sesiLabel = isPagi ? 'Pagi (06:00–11:00)' : 'Siang (11:00–16:00)';
        const iconSesi = isPagi ? 'fa-sun' : 'fa-cloud-sun';
        const warnaBorder = isPagi ? 'border-amber-400/30' : 'border-indigo-400/30';
        const warnaBadge = isPagi ? 'bg-amber-500/20 text-amber-300 border-amber-400/40' : 'bg-indigo-500/20 text-indigo-300 border-indigo-400/40';
        const urls = parseFotoUrls(r.foto_url);

        const fotoHtml = urls.length
            ? urls.map((u, i) => `
                <img src="${escapeHtml(toDriveImageUrl(u))}" alt="Foto ${i + 1}"
                    class="foto-thumb w-24 h-20 sm:w-28 sm:h-24 object-cover rounded-xl border border-cyan-400/30 bg-slate-950"
                    onerror="this.style.display='none'; this.nextElementSibling && (this.nextElementSibling.style.display='inline-block');"
                    onclick="bukaLightboxFoto(${idxCard}, ${i})">
              `).join('')
            : `<span class="text-[11px] text-blue-200/60 italic">Tidak ada foto</span>`;

        return `
            <div class="glass-card glass-card-hover rounded-3xl p-4 sm:p-5 border-2 ${warnaBorder} space-y-3">
                <div class="flex flex-wrap items-center justify-between gap-2">
                    <span class="inline-flex items-center gap-1.5 text-[10px] font-black px-2.5 py-1 rounded-lg border ${warnaBadge}">
                        <i class="fa-solid ${iconSesi}"></i> ${sesiLabel}
                    </span>
                    <span class="text-[10px] font-mono text-blue-200/70">${escapeHtml(r.created_at || '')}</span>
                </div>

                <p class="text-xs sm:text-sm text-slate-100 font-medium whitespace-pre-line leading-relaxed">${escapeHtml(r.uraian || '-')}</p>

                <div class="flex flex-wrap items-center gap-2 pt-1 border-t border-cyan-400/15">
                    <span class="text-[10px] font-bold text-cyan-300">
                        <i class="fa-solid fa-user-pen mr-1"></i>${escapeHtml(r.nama_tu || r.username_tu || '-')}
                    </span>
                    <span class="text-[10px] text-blue-200/60">•</span>
                    <span class="text-[10px] font-mono text-blue-200/70"><i class="fa-solid fa-calendar-day mr-1"></i>${escapeHtml(r.tanggal || '-')}</span>
                </div>

                <div class="flex flex-wrap gap-2 items-center pt-1">
                    ${fotoHtml}
                </div>
            </div>
        `;
    }).join('');
}

// ============================================================================
// LIGHTBOX FOTO (KLIK THUMBNAIL → MUNCUL BESAR, BISA GESER)
// ============================================================================
function bukaLightboxFoto(idxKartu, idxFoto) {
    // Bangun daftar semua foto dari kartu yang sedang tampil (berdasarkan filter)
    const cari = (document.getElementById('mtu-search')?.value || '').toLowerCase().trim();
    const sesiFilter = document.getElementById('mtu-filter-sesi')?.value || '';
    let list = dataJurnalTuHariIni.slice();
    if (sesiFilter) list = list.filter(r => String(r.sesi) === sesiFilter);
    if (cari) {
        list = list.filter(r => {
            const text = `${r.uraian || ''} ${r.nama_tu || ''} ${r.username_tu || ''} ${r.sesi || ''}`.toLowerCase();
            return text.includes(cari);
        });
    }

    const rec = list[idxKartu];
    if (!rec) return;
    const urls = parseFotoUrls(rec.foto_url);
    if (!urls.length) return;

    daftarFotoLightbox = urls.map(u => ({
        url: toDriveImageUrl(u),
        rawUrl: u,
        judul: `Jurnal ${rec.sesi} - ${rec.nama_tu || rec.username_tu || 'TU'}`,
        sub: rec.tanggal || ''
    }));
    indexFotoLightbox = idxFoto;

    tampilkanLightboxAktif();
    document.getElementById('modalLightboxFoto').classList.remove('hidden');
}

function tampilkanLightboxAktif() {
    const item = daftarFotoLightbox[indexFotoLightbox];
    if (!item) return;
    document.getElementById('lightbox-judul').textContent = item.judul;
    document.getElementById('lightbox-sub').textContent = item.sub;
    document.getElementById('lightbox-img').src = item.url;
    document.getElementById('lightbox-index').textContent = `${indexFotoLightbox + 1} / ${daftarFotoLightbox.length}`;
}

function geserLightbox(delta) {
    if (!daftarFotoLightbox.length) return;
    indexFotoLightbox = (indexFotoLightbox + delta + daftarFotoLightbox.length) % daftarFotoLightbox.length;
    tampilkanLightboxAktif();
}

function tutupLightboxFoto() {
    document.getElementById('modalLightboxFoto').classList.add('hidden');
    document.getElementById('lightbox-img').src = '#';
}

// Tutup lightbox dengan tombol Escape
document.addEventListener('keydown', (e) => {
    const modal = document.getElementById('modalLightboxFoto');
    if (!modal || modal.classList.contains('hidden')) return;
    if (e.key === 'Escape') tutupLightboxFoto();
    if (e.key === 'ArrowLeft') geserLightbox(-1);
    if (e.key === 'ArrowRight') geserLightbox(1);
});

// ============================================================================
// EXPORT EXCEL
// ============================================================================
function eksporExcelMonitoringTu() {
    if (!dataJurnalTuHariIni || dataJurnalTuHariIni.length === 0) {
        alert('Tidak ada data untuk diexport.');
        return;
    }
    const headers = ['No', 'Tanggal', 'Sesi', 'Uraian', 'Jumlah Foto', 'Foto URLs', 'Petugas', 'Waktu Input'];
    const rows = dataJurnalTuHariIni.map((r, idx) => {
        const urls = parseFotoUrls(r.foto_url);
        return [
            idx + 1, r.tanggal, r.sesi, r.uraian,
            urls.length, urls.join(' | ') || '-',
            r.nama_tu || r.username_tu || '-', r.created_at || '-'
        ];
    });
    exportToExcel('Monitoring_Jurnal_TU', 'Jurnal TU', headers, rows);
}
