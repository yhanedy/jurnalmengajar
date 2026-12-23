/**
 * ============================================================================
 * JURNAL TU - SMAN 2 KARANGANYAR
 * - 2 sesi: Pagi (06:00-11:00) & Siang (11:00-16:00)
 * - Tanggal bisa dimundurkan (input date)
 * - Foto upload ke Google Drive (GAS)
 * - Ekspor PDF dengan foto
 * ============================================================================
 */

const GAS_UPLOAD_URL = "https://script.google.com/macros/s/AKfycbz4inApesetc3y14EJrgWUU-b_l9pKn8l0VVB6_mg2mJfjJS8XL4Gvjj45h29cvcggywA/exec";

let currentUserSession = null;
let fotoPagiBase64 = null;
let fotoSiangBase64 = null;
let listJurnalTuHariIni = [];
let lastPdfRecordsTu = [];

// ============================================================================
// INIT
// ============================================================================
window.addEventListener('load', async function() {
    currentUserSession = requireLogin();
    if (!currentUserSession) return;

    const r = String(currentUserSession.role || '').toLowerCase();
    if (!(r.includes('tu') || r.includes('tata_usaha') || r.includes('tatausaha') || r.includes('admin') || r.includes('superadmin'))) {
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
// MENU INTERNAL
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
// FOTO PREVIEW & UPLOAD GAS
// ============================================================================
function previewFoto(event, sesi) {
    const input = event.target;
    if (!input.files || !input.files[0]) return;
    const reader = new FileReader();
    reader.onload = function(e) {
        const img = new Image();
        img.src = e.target.result;
        img.onload = function() {
            const maxW = 800, maxH = 800;
            let w = img.width, h = img.height;
            if (w > h) { if (w > maxW) { h = Math.round(h * maxW / w); w = maxW; } }
            else { if (h > maxH) { w = Math.round(w * maxH / h); h = maxH; } }
            const canvas = document.createElement('canvas');
            canvas.width = w; canvas.height = h;
            canvas.getContext('2d').drawImage(img, 0, 0, w, h);
            const b64 = canvas.toDataURL('image/jpeg', 0.7);
            if (sesi === 'pagi') {
                fotoPagiBase64 = b64;
                document.getElementById('previewPagi').src = b64;
                document.getElementById('previewPagiContainer').classList.remove('hidden');
            } else {
                fotoSiangBase64 = b64;
                document.getElementById('previewSiang').src = b64;
                document.getElementById('previewSiangContainer').classList.remove('hidden');
            }
        };
    };
    reader.readAsDataURL(input.files[0]);
}

async function uploadFotoKeGoogleDrive(base64Data, sesi, tanggal) {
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
                fileName: `tu_${sesi.toLowerCase()}_${currentUserSession.username}_${tanggal}_${Date.now()}.jpg`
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
// SIMPAN JURNAL TU (per sesi)
// ============================================================================
async function simpanJurnalTu(sesi) {
    const tanggal = document.getElementById('inputTanggalTu').value;
    if (!tanggal) { alert('Pilih tanggal terlebih dahulu.'); return; }

    const uraianEl = sesi === 'Pagi' ? document.getElementById('uraianPagi') : document.getElementById('uraianSiang');
    const uraian = uraianEl.value.trim();
    if (!uraian) { alert(`Uraian jurnal ${sesi} tidak boleh kosong.`); return; }

    const fotoBase64 = sesi === 'Pagi' ? fotoPagiBase64 : fotoSiangBase64;

    try {
        // Upload foto (jika ada)
        let fotoUrl = "";
        if (fotoBase64) {
            fotoUrl = await uploadFotoKeGoogleDrive(fotoBase64, sesi, tanggal);
        }

        // Cek apakah sudah ada record untuk tanggal + sesi yang sama → update
        const existing = await queryTurso(
            'SELECT id FROM jurnal_tu WHERE tanggal = ? AND sesi = ? LIMIT 1',
            [tanggal, sesi]
        );

        const nowWib = `${tanggal} ${getJamWIB()}`;

        if (existing && existing.length > 0) {
            await queryTurso(
                'UPDATE jurnal_tu SET uraian = ?, foto_url = ?, username_tu = ?, nama_tu = ?, created_at = ? WHERE id = ?',
                [uraian, fotoUrl, currentUserSession.username, currentUserSession.nama || currentUserSession.username, nowWib, existing[0].id]
            );
        } else {
            await queryTurso(
                'INSERT INTO jurnal_tu (tanggal, sesi, uraian, foto_url, username_tu, nama_tu, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
                [tanggal, sesi, uraian, fotoUrl, currentUserSession.username, currentUserSession.nama || currentUserSession.username, nowWib]
            );
        }

        alert(`Jurnal ${sesi} berhasil disimpan!`);

        // Reset field sesi yang disimpan
        uraianEl.value = '';
        if (sesi === 'Pagi') {
            fotoPagiBase64 = null;
            document.getElementById('previewPagiContainer').classList.add('hidden');
            document.getElementById('fotoPagi').value = '';
        } else {
            fotoSiangBase64 = null;
            document.getElementById('previewSiangContainer').classList.add('hidden');
            document.getElementById('fotoSiang').value = '';
        }

        await muatJurnalTu();
    } catch (err) {
        alert('Gagal simpan jurnal: ' + err.message);
    }
}

// ============================================================================
// MUAT & RENDER LIST JURNAL TU (per tanggal)
// ============================================================================
async function muatJurnalTu() {
    const tanggal = document.getElementById('inputTanggalTu').value;
    const container = document.getElementById('containerListTu');
    if (!container) return;

    container.innerHTML = '<p class="text-xs text-slate-500 italic text-center py-6"><i class="fa-solid fa-spinner fa-spin mr-1"></i> Memuat data...</p>';

    try {
        const rows = await queryTurso(
            'SELECT * FROM jurnal_tu WHERE tanggal = ? ORDER BY CASE sesi WHEN "Pagi" THEN 1 ELSE 2 END',
            [tanggal]
        );
        listJurnalTuHariIni = rows || [];
        renderListTu(listJurnalTuHariIni);

        // Isi ulang textarea & foto bila sudah ada record pada tanggal itu
        const pagi = listJurnalTuHariIni.find(r => r.sesi === 'Pagi');
        const siang = listJurnalTuHariIni.find(r => r.sesi === 'Siang');
        if (pagi) {
            document.getElementById('uraianPagi').value = pagi.uraian || '';
            if (pagi.foto_url) {
                document.getElementById('previewPagi').src = toDriveImageUrl(pagi.foto_url);
                document.getElementById('previewPagiContainer').classList.remove('hidden');
            }
        }
        if (siang) {
            document.getElementById('uraianSiang').value = siang.uraian || '';
            if (siang.foto_url) {
                document.getElementById('previewSiang').src = toDriveImageUrl(siang.foto_url);
                document.getElementById('previewSiangContainer').classList.remove('hidden');
            }
        }
    } catch (err) {
        console.error(err);
        container.innerHTML = `<p class="text-xs text-rose-400 font-bold text-center py-6">Error: ${escapeHtml(err.message)}</p>`;
    }
}

function toDriveImageUrl(rawUrl) {
    if (!rawUrl) return '';
    const str = String(rawUrl).trim();
    const m = str.match(/\/d\/([a-zA-Z0-9_-]+)/) || str.match(/[?&]id=([a-zA-Z0-9_-]+)/);
    if (m && m[1]) return `https://lh3.googleusercontent.com/d/${m[1]}=w400`;
    return str;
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
        const fotoHtml = r.foto_url
            ? `<a href="${escapeHtml(r.foto_url)}" target="_blank" rel="noopener noreferrer" class="inline-block mt-2">
                 <img src="${escapeHtml(toDriveImageUrl(r.foto_url))}" alt="Foto ${r.sesi}"
                      class="w-40 h-28 object-cover rounded-xl border border-${info.color}-500/40"
                      onerror="this.style.display='none'; this.nextElementSibling.style.display='inline';">
                 <span style="display:none;" class="text-emerald-400 text-[10px] underline">Lihat Foto</span>
               </a>`
            : '<p class="mt-2 text-[11px] text-slate-500 italic">Tanpa foto.</p>';

        return `
            <div class="bg-slate-900 border border-${info.color}-500/30 rounded-2xl p-4 flex flex-col sm:flex-row gap-4">
                <div class="flex-1 space-y-1.5">
                    <div class="flex items-center gap-2">
                        <span class="bg-${info.color}-500/15 border border-${info.color}-500/40 text-${info.color}-300 text-[10px] font-black px-2 py-0.5 rounded-lg">
                            <i class="fa-solid ${info.icon} mr-1"></i>${info.label}
                        </span>
                    </div>
                    <p class="text-xs text-slate-200 whitespace-pre-line">${escapeHtml(r.uraian)}</p>
                    <p class="text-[10px] text-slate-500 font-mono">Diinput: ${escapeHtml(r.nama_tu || r.username_tu || '-')} • ${escapeHtml(r.created_at || '')}</p>
                </div>
                <div class="shrink-0">${fotoHtml}</div>
            </div>
        `;
    }).join('');
}

// ============================================================================
// CETAK PDF DENGAN FOTO PER HARI & SESI
// ============================================================================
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
             ORDER BY tanggal ASC, CASE sesi WHEN "Pagi" THEN 1 ELSE 2 END`,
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
            // Kelompokkan per tanggal
            const byDate = {};
            lastPdfRecordsTu.forEach(r => {
                if (!byDate[r.tanggal]) byDate[r.tanggal] = [];
                byDate[r.tanggal].push(r);
            });

            container.innerHTML = Object.keys(byDate).sort().map(tgl => {
                const list = byDate[tgl];
                const rowsHtml = list.map(r => {
                    const sesiLabel = r.sesi === 'Pagi' ? 'Pagi (06:00–11:00)' : 'Siang (11:00–16:00)';
                    const imgHtml = r.foto_url
                        ? `<a href="${escapeHtml(r.foto_url)}" target="_blank" rel="noopener noreferrer">
                             <img src="${escapeHtml(toDriveImageUrl(r.foto_url))}" alt="Bukti"
                                  crossorigin="anonymous"
                                  onerror="this.style.display='none'; this.nextElementSibling.style.display='inline';"
                                  style="width:110px;height:82px;object-fit:cover;border:1px solid #94a3b8;border-radius:4px;">
                             <span style="display:none;font-size:9px;color:#1d4ed8;text-decoration:underline;">Lihat Foto</span>
                           </a>`
                        : '<span style="font-size:10px;color:#94a3b8;font-style:italic;">Tidak ada</span>';
                    return `
                        <tr>
                            <td style="border:1px solid #94a3b8;padding:6px;font-weight:700;width:90px;">${escapeHtml(r.sesi)}<br><span style="font-size:9px;font-weight:400;color:#475569;">${sesiLabel}</span></td>
                            <td style="border:1px solid #94a3b8;padding:6px;font-size:11px;">${escapeHtml(r.uraian).replace(/\n/g, '<br>')}</td>
                            <td style="border:1px solid #94a3b8;padding:6px;text-align:center;width:130px;">${imgHtml}</td>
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

        // Tampilkan area cetak (yang biasanya tersembunyi di layar, tapi muncul saat print)
        document.getElementById('areaCetakTu').classList.remove('hidden');
        tutupModalCetakPdf();

        // Beri jeda agar gambar selesai loading, lalu print
        setTimeout(() => {
            window.print();
        }, 600);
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
    const headers = ['No', 'Tanggal', 'Sesi', 'Uraian', 'Foto URL', 'Petugas', 'Waktu Input'];
    const rows = listJurnalTuHariIni.map((r, idx) => [
        idx + 1,
        r.tanggal,
        r.sesi,
        r.uraian,
        r.foto_url || '-',
        r.nama_tu || r.username_tu || '-',
        r.created_at || '-'
    ]);
    exportToExcel('Jurnal_TU', 'Jurnal TU', headers, rows);
}
