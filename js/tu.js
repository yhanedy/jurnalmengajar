/**
 * ============================================================================
 * JURNAL TU - SMAN 2 KARANGANYAR (KAMERA WAJIB + MULTI FOTO 1-3)
 * ============================================================================
 */

const GAS_UPLOAD_URL = "https://script.google.com/macros/s/AKfycbz4inApesetc3y14EJrgWUU-b_l9pKn8l0VVB6_mg2mJfjJS8XL4Gvjj45h29cvcggywA/exec";
const MAX_FOTO_PER_SESI = 3;

let currentUserSession = null;
let fotoPagiList = [];   // array of File / Blob
let fotoSiangList = [];
let listJurnalTuHariIni = [];
let lastPdfRecordsTu = [];

// State kamera live
let cameraStream = null;
let sesiKameraAktif = null;

// ============================================================================
// INIT
// ============================================================================
window.addEventListener('load', async function() {
    currentUserSession = requireLogin();
    if (!currentUserSession) return;

    const r = String(currentUserSession.role || '').toLowerCase();
    const isAllowed = r.includes('tu') || r.includes('tata_usaha') || r.includes('tatausaha') || r.includes('admin') || r.includes('superadmin');
    if (!isAllowed) {
        alert('Akses Ditolak! Akun Anda tidak memiliki otoritas Tata Usaha.');
        window.location.replace('login.html');
        return;
    }

    const today = getTanggalWIB();
    document.getElementById('inputTanggalTu').value = today;
    document.getElementById('display-nama-tu').textContent = currentUserSession.nama || currentUserSession.username;

    renderMenuTu();
    updateDisplayTanggalBesar();
    await pastikanTabelJurnalTu();
    await muatJurnalTu();

    // Fallback input kamera perangkat (jika getUserMedia gagal)
    document.getElementById('fallbackKameraInput').addEventListener('change', (e) => {
        const file = e.target.files?.[0];
        if (file && sesiKameraAktif) {
            tambahFotoKeSesi(sesiKameraAktif, file);
        }
        e.target.value = '';
    });
});

function escapeHtml(str) {
    if (!str) return '';
    return String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;");
}

async function pastikanTabelJurnalTu() {
    try {
        await queryTurso(`CREATE TABLE IF NOT EXISTS jurnal_tu (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            tanggal TEXT NOT NULL,
            sesi TEXT NOT NULL,
            uraian TEXT NOT NULL,
            foto_url TEXT,
            username_tu TEXT,
            nama_tu TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )`, []);
    } catch (_) {}
}

// ============================================================================
// MENU
// ============================================================================
function renderMenuTu() {
    const container = document.getElementById('menuDropdown');
    if (!container || !currentUserSession) return;
    const menus = getInternalMenuItems(currentUserSession);
    container.innerHTML = menus.map(m => `
        <a href="${m.url}" class="flex items-center gap-2.5 px-3.5 py-2.5 text-slate-200 hover:bg-indigo-600/20 hover:text-indigo-300 font-semibold transition">
            <i class="fa-solid ${m.icon} w-4 text-center text-indigo-400"></i>
            <span>${escapeHtml(m.label)}</span>
        </a>
    `).join('') + `
        <div class="border-t border-slate-800 my-1"></div>
        <button onclick="bukaModalGantiPassword()" class="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-amber-300 hover:bg-amber-500/10 font-semibold transition">
            <i class="fa-solid fa-key w-4 text-center"></i>
            <span>Ganti Password</span>
        </button>
        <button onclick="logoutUser()" class="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-rose-400 hover:bg-rose-500/10 font-semibold transition">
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
// TANGGAL
// ============================================================================
function onTanggalChanged() {
    updateDisplayTanggalBesar();
    muatJurnalTu();
}

function updateDisplayTanggalBesar() {
    const val = document.getElementById('inputTanggalTu').value;
    if (!val) return;
    const [y, m, d] = val.split('-').map(Number);
    const dateObj = new Date(y, m - 1, d);
    const opsi = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };
    document.getElementById('displayTanggalBesar').innerText = dateObj.toLocaleDateString('id-ID', opsi);
    document.getElementById('labelTanggalList').innerText = val;
}

// ============================================================================
// KAMERA LIVE (WAJIB KAMERA, TANPA GALERI)
// ============================================================================
async function bukaKamera(sesi) {
    sesiKameraAktif = sesi;
    document.getElementById('judulKameraTu').innerHTML = `<i class="fa-solid fa-camera text-amber-400"></i><span>Ambil Foto ${sesi}</span>`;
    document.getElementById('modalKameraTu').classList.remove('hidden');

    const video = document.getElementById('videoKameraTu');
    const infoKosong = document.getElementById('infoKameraKosong');
    infoKosong.classList.add('hidden');

    try {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            throw new Error('Kamera tidak didukung browser.');
        }
        cameraStream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: 'environment' } },
            audio: false
        });
        video.srcObject = cameraStream;
        await video.play().catch(() => {});
    } catch (err) {
        console.warn('Gagal buka kamera live:', err);
        infoKosong.classList.remove('hidden');
    }
}

function tutupKamera() {
    document.getElementById('modalKameraTu').classList.add('hidden');
    if (cameraStream) {
        cameraStream.getTracks().forEach(t => t.stop());
        cameraStream = null;
    }
    sesiKameraAktif = null;
}

function pakaiKameraPerangkat() {
    // Fallback: buka input capture (kamera perangkat, bukan galeri di mobile)
    const input = document.getElementById('fallbackKameraInput');
    input.value = '';
    input.click();
}

function jepretKamera() {
    if (!sesiKameraAktif) return;
    const video = document.getElementById('videoKameraTu');

    if (!cameraStream || !video.videoWidth) {
        alert('Kamera belum siap. Coba lagi atau gunakan tombol kamera perangkat.');
        return;
    }

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);

    canvas.toBlob((blob) => {
        if (!blob) { alert('Gagal mengambil foto.'); return; }
        const file = new File([blob], `foto_${sesiKameraAktif.toLowerCase()}_${Date.now()}.jpg`, { type: 'image/jpeg' });
        tambahFotoKeSesi(sesiKameraAktif, file);
    }, 'image/jpeg', 0.85);
}

// ============================================================================
// KELOLA DAFTAR FOTO (MAKS 3 PER SESI)
// ============================================================================
function getListFoto(sesi) {
    return sesi === 'Pagi' ? fotoPagiList : fotoSiangList;
}

function setListFoto(sesi, list) {
    if (sesi === 'Pagi') fotoPagiList = list;
    else fotoSiangList = list;
    renderDaftarFoto(sesi);
}

function tambahFotoKeSesi(sesi, file) {
    const list = getListFoto(sesi);
    if (list.length >= MAX_FOTO_PER_SESI) {
        alert(`Maksimal ${MAX_FOTO_PER_SESI} foto untuk sesi ${sesi}.`);
        return;
    }
    list.push(file);
    renderDaftarFoto(sesi);
    if (list.length >= MAX_FOTO_PER_SESI) {
        tutupKamera();
    }
}

function hapusFotoSesi(sesi, idx) {
    const list = getListFoto(sesi);
    list.splice(idx, 1);
    renderDaftarFoto(sesi);
}

function renderDaftarFoto(sesi) {
    const list = getListFoto(sesi);
    const container = document.getElementById(sesi === 'Pagi' ? 'listFotoPagi' : 'listFotoSiang');
    const counter = document.getElementById(sesi === 'Pagi' ? 'counterFotoPagi' : 'counterFotoSiang');
    if (!container || !counter) return;

    counter.textContent = `${list.length} / ${MAX_FOTO_PER_SESI}`;

    if (!list.length) {
        container.innerHTML = '';
        return;
    }

    container.innerHTML = list.map((f, idx) => `
        <div class="relative w-20 h-16 rounded-lg overflow-hidden border border-slate-700 bg-slate-950">
            <img src="${URL.createObjectURL(f)}" class="w-full h-full object-cover" alt="Foto ${idx + 1}">
            <button type="button" onclick="hapusFotoSesi('${sesi}', ${idx})"
                class="absolute top-0.5 right-0.5 bg-rose-600 hover:bg-rose-700 text-white w-5 h-5 rounded-full text-[10px] font-black flex items-center justify-center cursor-pointer">&times;</button>
        </div>
    `).join('');
}

// ============================================================================
// KOMPRES & UPLOAD FOTO
// ============================================================================
function fileToCompressedBase64(file, maxSize = 800, quality = 0.7) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (e) => {
            const img = new Image();
            img.onload = () => {
                let w = img.width, h = img.height;
                if (w > h) { if (w > maxSize) { h = Math.round(h * maxSize / w); w = maxSize; } }
                else { if (h > maxSize) { w = Math.round(w * maxSize / h); h = maxSize; } }
                const canvas = document.createElement('canvas');
                canvas.width = w; canvas.height = h;
                canvas.getContext('2d').drawImage(img, 0, 0, w, h);
                resolve(canvas.toDataURL('image/jpeg', quality));
            };
            img.onerror = () => reject(new Error('Gagal memuat gambar.'));
            img.src = e.target.result;
        };
        reader.onerror = () => reject(new Error('Gagal membaca file.'));
        reader.readAsDataURL(file);
    });
}

async function uploadFotoKeGoogleDrive(base64Data, sesi, tanggal, urutan) {
    if (!base64Data) return "";
    try {
        const cleanBase64 = base64Data.includes('base64,') ? base64Data.split('base64,')[1] : base64Data;
        const res = await fetch(GAS_UPLOAD_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify({
                base64: cleanBase64,
                image: base64Data,
                mimeType: "image/jpeg",
                fileName: `tu_${sesi.toLowerCase()}_${urutan}_${currentUserSession.username}_${tanggal}_${Date.now()}.jpg`
            })
        });
        const j = await res.json();
        return (j.status === 'success' || j.success) ? (j.url || j.fileUrl || "") : "";
    } catch (err) {
        console.error("Upload gagal:", err);
        return "";
    }
}

// ============================================================================
// SIMPAN JURNAL TU (MULTI FOTO: JSON ARRAY URL)
// ============================================================================
async function simpanJurnalTu(sesi) {
    const tanggal = document.getElementById('inputTanggalTu').value;
    if (!tanggal) { alert('Pilih tanggal terlebih dahulu.'); return; }

    const uraianEl = sesi === 'Pagi' ? document.getElementById('uraianPagi') : document.getElementById('uraianSiang');
    const uraian = uraianEl.value.trim();
    if (!uraian) { alert(`Uraian jurnal ${sesi} tidak boleh kosong.`); return; }

    const listFile = getListFoto(sesi).slice();
    const btn = document.querySelector(`button[onclick="simpanJurnalTu('${sesi}')"]`);
    const originalHtml = btn ? btn.innerHTML : '';
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Mengunggah ${listFile.length} foto...`;
    }

    try {
        // Upload semua foto berurutan
        const urls = [];
        for (let i = 0; i < listFile.length; i++) {
            const b64 = await fileToCompressedBase64(listFile[i]);
            const url = await uploadFotoKeGoogleDrive(b64, sesi, tanggal, i + 1);
            if (url) urls.push(url);
        }

        const fotoUrlJson = urls.length ? JSON.stringify(urls) : '';

        const existing = await queryTurso(
            'SELECT id, foto_url FROM jurnal_tu WHERE tanggal = ? AND sesi = ? LIMIT 1',
            [tanggal, sesi]
        );

        const nowWib = `${tanggal} ${getJamWIB()}`;

        if (existing && existing.length > 0) {
            const finalFoto = fotoUrlJson || existing[0].foto_url || '';
            await queryTurso(
                'UPDATE jurnal_tu SET uraian = ?, foto_url = ?, username_tu = ?, nama_tu = ?, created_at = ? WHERE id = ?',
                [uraian, finalFoto, currentUserSession.username, currentUserSession.nama || currentUserSession.username, nowWib, existing[0].id]
            );
        } else {
            await queryTurso(
                'INSERT INTO jurnal_tu (tanggal, sesi, uraian, foto_url, username_tu, nama_tu, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
                [tanggal, sesi, uraian, fotoUrlJson, currentUserSession.username, currentUserSession.nama || currentUserSession.username, nowWib]
            );
        }

        alert(`Jurnal ${sesi} berhasil disimpan (${urls.length} foto terunggah).`);
        uraianEl.value = '';
        setListFoto(sesi, []);
        await muatJurnalTu();
    } catch (err) {
        alert('Gagal simpan jurnal: ' + err.message);
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = originalHtml;
        }
    }
}

// ============================================================================
// MUAT & RENDER LIST JURNAL TU
// ============================================================================
async function muatJurnalTu() {
    const tanggal = document.getElementById('inputTanggalTu').value;
    const container = document.getElementById('containerListTu');
    if (!container) return;

    container.innerHTML = '<p class="text-xs text-slate-500 italic text-center py-6"><i class="fa-solid fa-spinner fa-spin mr-1"></i> Memuat data...</p>';

    try {
        const rows = await queryTurso(
            "SELECT * FROM jurnal_tu WHERE tanggal = ? ORDER BY CASE sesi WHEN 'Pagi' THEN 1 ELSE 2 END",
            [tanggal]
        );
        listJurnalTuHariIni = rows || [];
        renderListTu(listJurnalTuHariIni);

        const pagi = listJurnalTuHariIni.find(r => r.sesi === 'Pagi');
        const siang = listJurnalTuHariIni.find(r => r.sesi === 'Siang');
        if (pagi) document.getElementById('uraianPagi').value = pagi.uraian || '';
        if (siang) document.getElementById('uraianSiang').value = siang.uraian || '';
    } catch (err) {
        console.error(err);
        container.innerHTML = `<p class="text-xs text-rose-400 font-bold text-center py-6">Error: ${escapeHtml(err.message)}</p>`;
    }
}

/**
 * foto_url bisa berupa:
 * - JSON array string: ["https://...", "https://..."]
 * - string URL tunggal (kompatibel data lama)
 */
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

function renderListTu(rows) {
    const container = document.getElementById('containerListTu');
    if (!rows || rows.length === 0) {
        container.innerHTML = '<p class="text-xs text-slate-500 italic text-center py-6">Belum ada jurnal TU untuk tanggal ini.</p>';
        return;
    }

    const sesiLabel = (s) => s === 'Pagi'
        ? { icon: 'fa-sun', color: 'amber', label: 'Pagi (06:00–11:00)' }
        : { icon: 'fa-cloud-sun', color: 'indigo', label: 'Siang (11:00–16:00)' };

    container.innerHTML = rows.map(r => {
        const info = sesiLabel(r.sesi);
        const urls = parseFotoUrls(r.foto_url);
        const statusFoto = urls.length
            ? `<span class="inline-flex items-center gap-1 text-[10px] text-emerald-400 font-bold"><i class="fa-solid fa-image"></i> ${urls.length} foto tersimpan (tampil di PDF)</span>`
            : `<span class="text-[10px] text-slate-500 italic">Tanpa foto</span>`;
        return `
            <div class="bg-slate-900 border border-${info.color}-500/30 rounded-2xl p-4 space-y-2">
                <div class="flex flex-wrap items-center justify-between gap-2">
                    <span class="bg-${info.color}-500/15 border border-${info.color}-500/40 text-${info.color}-300 text-[10px] font-black px-2 py-0.5 rounded-lg">
                        <i class="fa-solid ${info.icon} mr-1"></i>${info.label}
                    </span>
                    ${statusFoto}
                </div>
                <p class="text-xs text-slate-200 whitespace-pre-line">${escapeHtml(r.uraian)}</p>
                <p class="text-[10px] text-slate-500 font-mono">Diinput: ${escapeHtml(r.nama_tu || r.username_tu || '-')} • ${escapeHtml(r.created_at || '')}</p>
            </div>
        `;
    }).join('');
}

// ============================================================================
// CETAK PDF DENGAN FOTO PER BARIS (SEMUA FOTO 1-3)
// ============================================================================
function toDriveImageUrl(rawUrl) {
    if (!rawUrl) return '';
    const str = String(rawUrl).trim();
    const m = str.match(/\/d\/([a-zA-Z0-9_-]+)/) || str.match(/[?&]id=([a-zA-Z0-9_-]+)/);
    if (m && m[1]) return `https://lh3.googleusercontent.com/d/${m[1]}=w400`;
    return str;
}

function bukaModalCetakPdf() {
    const tanggal = document.getElementById('inputTanggalTu').value || getTanggalWIB();
    document.getElementById('pdfTglMulaiTu').value = tanggal;
    document.getElementById('pdfTglSelesaiTu').value = tanggal;
    document.getElementById('modalCetakPdfTu').classList.remove('hidden');
}

function tutupModalCetakPdf() {
    document.getElementById('modalCetakPdfTu').classList.add('hidden');
}

async function prosesGeneratePdfTu() {
    const tglMulai = document.getElementById('pdfTglMulaiTu').value;
    const tglSelesai = document.getElementById('pdfTglSelesaiTu').value;
    if (!tglMulai || !tglSelesai) { alert('Isi rentang tanggal.'); return; }
    if (tglMulai > tglSelesai) { alert('Tanggal mulai harus <= tanggal selesai.'); return; }

    try {
        const rows = await queryTurso(
            `SELECT * FROM jurnal_tu WHERE tanggal >= ? AND tanggal <= ?
             ORDER BY tanggal ASC, CASE sesi WHEN 'Pagi' THEN 1 ELSE 2 END`,
            [tglMulai, tglSelesai]
        );
        lastPdfRecordsTu = rows || [];

        document.getElementById('pdfInfoTu').innerText = `Periode: ${tglMulai} s.d ${tglSelesai} • Petugas: ${currentUserSession.nama || currentUserSession.username}`;
        document.getElementById('pdfPrintDateTu').innerText = new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' });
        document.getElementById('pdfTtdNamaTu').innerText = currentUserSession.nama || currentUserSession.username;

        const container = document.getElementById('pdfContentTu');
        if (!lastPdfRecordsTu.length) {
            container.innerHTML = '<p class="p-4 text-center text-slate-500 font-bold">Tidak ada data jurnal TU pada periode ini.</p>';
        } else {
            const byDate = {};
            lastPdfRecordsTu.forEach(r => {
                if (!byDate[r.tanggal]) byDate[r.tanggal] = [];
                byDate[r.tanggal].push(r);
            });

            container.innerHTML = Object.keys(byDate).sort().map(tgl => {
                const list = byDate[tgl];
                const rowsHtml = list.map(r => {
                    const sesiLabel = r.sesi === 'Pagi' ? 'Pagi (06:00–11:00)' : 'Siang (11:00–16:00)';
                    const urls = parseFotoUrls(r.foto_url);
                    const imgHtml = urls.length
                        ? urls.map(u => `
                            <a href="${escapeHtml(u)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;margin:2px;">
                                <img src="${escapeHtml(toDriveImageUrl(u))}" alt="Bukti" crossorigin="anonymous"
                                     onerror="this.style.display='none'; this.nextElementSibling.style.display='inline';"
                                     style="width:90px;height:68px;object-fit:cover;border:1px solid #94a3b8;border-radius:4px;">
                                <span style="display:none;font-size:9px;color:#1d4ed8;text-decoration:underline;">Lihat Foto</span>
                            </a>`).join('')
                        : '<span style="font-size:10px;color:#94a3b8;font-style:italic;">Tidak ada</span>';
                    return `
                        <tr>
                            <td style="border:1px solid #94a3b8;padding:6px;font-weight:700;width:90px;">${escapeHtml(r.sesi)}<br><span style="font-size:9px;font-weight:400;color:#475569;">${sesiLabel}</span></td>
                            <td style="border:1px solid #94a3b8;padding:6px;font-size:11px;">${escapeHtml(r.uraian).replace(/\n/g, '<br>')}</td>
                            <td style="border:1px solid #94a3b8;padding:6px;text-align:center;width:220px;">${imgHtml}</td>
                        </tr>
                    `;
                }).join('');

                const tglIndo = (() => {
                    const [y, m, d] = tgl.split('-').map(Number);
                    return new Date(y, m - 1, d).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
                })();

                return `
                    <div style="margin-bottom:14px; page-break-inside: avoid;">
                        <h5 style="font-weight:800;font-size:12px;color:#0f172a;margin-bottom:4px;">${tglIndo}</h5>
                        <table style="width:100%;border-collapse:collapse;font-size:11px;color:#1e293b;">
                            <thead>
                                <tr style="background:#f1f5f9;">
                                    <th style="border:1px solid #94a3b8;padding:5px;text-align:left;">Sesi</th>
                                    <th style="border:1px solid #94a3b8;padding:5px;text-align:left;">Uraian Pekerjaan</th>
                                    <th style="border:1px solid #94a3b8;padding:5px;text-align:center;">Bukti Foto</th>
                                </tr>
                            </thead>
                            <tbody>${rowsHtml}</tbody>
                        </table>
                    </div>
                `;
            }).join('');
        }

        document.getElementById('areaCetakTu').classList.remove('hidden');
        tutupModalCetakPdf();

        const imgs = Array.from(document.querySelectorAll('#areaCetakTu img'));
        await Promise.all(imgs.map(img => new Promise(resolve => {
            if (img.complete) return resolve();
            img.onload = resolve;
            img.onerror = resolve;
            setTimeout(resolve, 3000);
        })));
        setTimeout(() => window.print(), 300);
    } catch (err) {
        alert('Gagal generate PDF: ' + err.message);
    }
}

// ============================================================================
// EXPORT EXCEL
// ============================================================================
function eksporExcelTu() {
    if (!listJurnalTuHariIni || listJurnalTuHariIni.length === 0) {
        alert('Tidak ada data untuk diexport.');
        return;
    }
    const headers = ['No', 'Tanggal', 'Sesi', 'Uraian', 'Jumlah Foto', 'Foto URLs', 'Petugas', 'Waktu Input'];
    const rows = listJurnalTuHariIni.map((r, idx) => {
        const urls = parseFotoUrls(r.foto_url);
        return [
            idx + 1, r.tanggal, r.sesi, r.uraian, urls.length,
            urls.join(' | ') || '-',
            r.nama_tu || r.username_tu || '-', r.created_at || '-'
        ];
    });
    exportToExcel('Jurnal_TU', 'Jurnal TU', headers, rows);
}
