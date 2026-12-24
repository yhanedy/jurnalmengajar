// =========================================================================
// KONFIGURASI API GATEWAY SMADA (JURNAL KBM + MULTI ROLE + HARDENED)
// =========================================================================
const API_WORKER_BASE = "https://smada-api-gateway.yhanedy.workers.dev/api";
const API_WORKER_URL = `${API_WORKER_BASE}/query`;
const API_LOGIN_URL = `${API_WORKER_BASE}/auth/login`;
const API_PUBLIC_LAPORAN_URL = `${API_WORKER_BASE}/public/laporan`;

// =========================================================================
// UTILITAS DASAR (XSS-SAFE & NORMALISASI)
// =========================================================================
function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

function normalizeKelas(val) {
    return String(val || '')
        .replace(/[\u0000-\u001F\u007F]/g, '')   // buang control char
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 50);
}

function normalizeNisn(val) {
    return String(val || '')
        .replace(/[^0-9A-Za-z._-]/g, '')
        .trim()
        .slice(0, 30);
}

function normalizeText(val, maxLen = 500) {
    return String(val || '')
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
        .trim()
        .slice(0, maxLen);
}

// =========================================================================
// AUTH: LOGIN / LOGOUT / SESSION
// =========================================================================
async function loginUser(identifier, password) {
    const cleanId = String(identifier || '').trim();
    const cleanPass = String(password || '');

    if (!cleanId || !cleanPass) {
        throw new Error('Username/NISN dan password wajib diisi.');
    }

    const res = await fetch(API_LOGIN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: cleanId, password: cleanPass })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) {
        throw new Error(data.error || `Login gagal (${res.status})`);
    }
    const user = {
        ...(data.user || {}),
        role: String(data.role || data.user?.role || 'guru').toLowerCase(),
        token: data.token
    };
    localStorage.setItem('smada_user', JSON.stringify(user));
    if (data.token) localStorage.setItem('smada_token', data.token);
    return user;
}

function logoutUser() {
    localStorage.removeItem('smada_user');
    localStorage.removeItem('smada_token');
    localStorage.removeItem('smada_role');
    window.location.replace('login.html');
}

function getSessionUser() {
    const raw = localStorage.getItem('smada_user');
    if (!raw || raw === 'null' || raw === 'undefined') return null;
    try {
        const u = JSON.parse(raw);
        if (!u || !u.username) return null;
        return u;
    } catch (_) {
        return null;
    }
}

function requireLogin() {
    const user = getSessionUser();
    if (!user || !user.token) {
        window.location.replace('login.html');
        return null;
    }
    return user;
}

/**
 * Cek apakah user memiliki salah satu role yang diizinkan.
 * Mendukung multi-role dipisahkan koma, mis: "admin,kepsek".
 */
function userHasRole(user, roleKeyword) {
    const r = String(user?.role || '').toLowerCase();
    const kw = String(roleKeyword || '').toLowerCase();
    if (!r || !kw) return false;
    const parts = r.split(',').map(s => s.trim()).filter(Boolean);
    return parts.some(p => p.includes(kw));
}

/**
 * Guard halaman: wajib login + harus punya salah satu role.
 * Contoh: requireRole(['admin', 'superadmin'])
 */
function requireRole(allowedRoles = []) {
    const user = requireLogin();
    if (!user) return null;
    if (!Array.isArray(allowedRoles) || allowedRoles.length === 0) return user;

    const ok = allowedRoles.some(kw => userHasRole(user, kw));
    if (!ok) {
        alert('Akses Ditolak! Anda tidak memiliki otoritas untuk halaman ini.');
        window.location.replace('index.html');
        return null;
    }
    return user;
}

function redirectByRole(role) {
    const r = String(role || '').toLowerCase();
    const hasMulti = r.includes(',');
    const isAdmin = r.includes('admin') || r.includes('superadmin') || r.includes('super_admin');
    const isKepsek = r.includes('kepsek') || r.includes('kepala');
    const isBK = r.includes('bk') || r.includes('stp2k');
    const isTU = r.includes('tu') || r.includes('tata_usaha') || r.includes('tatausaha');
    const isOsis = r.includes('osis');

    // Multi-role atau admin → hub index.html
    if (hasMulti || isAdmin) {
        window.location.replace('index.html');
        return;
    }
    if (isKepsek) {
        window.location.replace('kepsek-dashboard.html');
        return;
    }
    if (isOsis) {
        window.location.replace('osis.html');
        return;
    }
    if (isBK) {
        window.location.replace('bk.html');
        return;
    }
    if (isTU) {
        window.location.replace('tu.html');
        return;
    }
    window.location.replace('jurnal.html');
}

// =========================================================================
// PROTEKSI SQL (DEFENSE IN DEPTH DI SISI CLIENT)
// =========================================================================
/**
 * Membersihkan komentar SQL dan whitespace berlebih sebelum validasi.
 * Catatan: Worker tetap wajib memakai parameterized query (args).
 */
function stripSqlComments(sql) {
    return String(sql || '')
        .replace(/\/\*[\s\S]*?\*\//g, ' ')     // /* ... */
        .replace(/--[^\r\n]*/g, ' ')            // -- komentar
        .replace(/\s+/g, ' ')
        .trim();
}

/**
 * Validasi awal SQL agar tidak mengirim operasi berbahaya.
 * Bukan pengganti prepared statement di server — hanya lapisan tambahan.
 */
function validateSqlClient(sql) {
    if (typeof sql !== 'string' || !sql.trim()) {
        throw new Error('Query SQL kosong/tidak valid.');
    }
    const clean = stripSqlComments(sql);

    // Tolak multiple statement (; di tengah/akhir diizinkan 1 saja)
    const withoutTrailing = clean.replace(/;+\s*$/, '');
    if (withoutTrailing.includes(';')) {
        throw new Error('Multiple SQL statement tidak diizinkan.');
    }

    const upper = withoutTrailing.toUpperCase();

    // Hanya izinkan perintah aman yang dipakai aplikasi
    const allowedStart = ['SELECT ', 'INSERT ', 'UPDATE ', 'DELETE ', 'CREATE TABLE ', 'PRAGMA TABLE_INFO'];
    const isAllowedStart = allowedStart.some(prefix => upper.startsWith(prefix));
    if (!isAllowedStart) {
        throw new Error('Perintah SQL tidak diizinkan.');
    }

    // Tolak kata kunci berbahaya (DDL/DCL/serangan umum)
    const blockedPatterns = [
        /\bDROP\b/i,
        /\bALTER\b/i,
        /\bATTACH\b/i,
        /\bDETACH\b/i,
        /\bVACUUM\b/i,
        /\bREINDEX\b/i,
        /\bPRAGMA\s+(WRITABLE_SCHEMA|JOURNAL_MODE|FOREIGN_KEYS)\b/i,
        /\bLOAD_EXTENSION\b/i,
        /\bSQLITE_MASTER\b/i,
        /\bUNION\s+SELECT\b/i,
        /\bINTO\s+OUTFILE\b/i,
        /\bINTO\s+DUMPFILE\b/i,
        /\bEXEC(UTE)?\b/i,
        /\bSHUTDOWN\b/i,
        /\bGRANT\b/i,
        /\bREVOKE\b/i
    ];
    for (const pat of blockedPatterns) {
        if (pat.test(withoutTrailing)) {
            throw new Error('Query mengandung pola terlarang.');
        }
    }

    return withoutTrailing;
}

/**
 * Sanitasi parameter: hanya string/number/boolean/null.
 * Tidak mengizinkan objek/array yang bisa disalahgunakan.
 */
function sanitizeParams(params) {
    if (!Array.isArray(params)) return [];
    return params.map(p => {
        if (p === null || p === undefined) return null;
        if (typeof p === 'number' && isFinite(p)) return p;
        if (typeof p === 'boolean') return p ? 1 : 0;
        if (typeof p === 'string') return p.slice(0, 5000);
        return String(p);
    });
}

// =========================================================================
// QUERY TURSO (via Worker, kirim JWT)
// =========================================================================
async function queryTurso(sql, params = []) {
    // Validasi SQL di sisi client
    const cleanSql = validateSqlClient(sql);
    const cleanParams = sanitizeParams(params);

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 30000);

    let token = localStorage.getItem('smada_token') || '';
    if (!token) {
        const user = getSessionUser();
        token = user?.token || '';
    }

    try {
        const response = await fetch(API_WORKER_URL, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                ...(token ? { 'Authorization': `Bearer ${token}` } : {})
            },
            body: JSON.stringify({ sql: cleanSql, params: cleanParams }),
            signal: controller.signal
        });

        clearTimeout(timeoutId);

        if (response.status === 401) {
            alert('Sesi Anda telah berakhir. Silakan login ulang.');
            logoutUser();
            return [];
        }

        if (!response.ok) {
            const errJson = await response.json().catch(() => ({}));
            throw new Error(errJson.error || `Server Error (${response.status})`);
        }

        const data = await response.json().catch(() => ({}));
        if (Array.isArray(data)) return data;
        if (data && data.success === false && data.error) throw new Error(data.error);
        return data.rows || data.data || data.results || [];
    } catch (err) {
        clearTimeout(timeoutId);
        console.error('Gagal terhubung ke API:', err);
        if (err.name === 'AbortError') throw new Error('Koneksi terputus (Timeout).');
        throw err;
    }
}

const apiQuery = queryTurso;

// =========================================================================
// HELPER WAKTU WIB
// =========================================================================
function getTanggalWIB() {
    try {
        return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jakarta' }).format(new Date());
    } catch (_) {
        const wib = new Date(Date.now() + 7 * 60 * 60 * 1000);
        return `${wib.getUTCFullYear()}-${String(wib.getUTCMonth() + 1).padStart(2, '0')}-${String(wib.getUTCDate()).padStart(2, '0')}`;
    }
}

function getJamWIB() {
    try {
        return new Intl.DateTimeFormat('en-GB', {
            timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
        }).format(new Date());
    } catch (_) {
        const now = new Date();
        return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
    }
}

function getNamaHariIndo(dateStr) {
    const hariArr = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
    const parts = String(dateStr || getTanggalWIB()).split('-');
    if (parts.length !== 3) return 'Senin';
    const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    return hariArr[d.getDay()] || 'Senin';
}

function isTanggalValid(str) {
    return /^\d{4}-\d{2}-\d{2}$/.test(String(str || '').trim());
}

// =========================================================================
// MENU INTERNAL & DAFTAR PORTAL (MULTI-ROLE)
// =========================================================================
function getAvailablePortals(sessionUser) {
    const r = String(sessionUser?.role || '').toLowerCase();
    const parts = r.split(',').map(s => s.trim()).filter(Boolean);
    const has = (kw) => parts.some(p => p.includes(kw));

    const isAdmin = has('admin') || has('superadmin') || has('super_admin');
    const isKepsek = has('kepsek') || has('kepala');
    const isBK = has('bk') || has('stp2k');
    const isTU = has('tu') || has('tata_usaha') || has('tatausaha');
    const isOsis = has('osis');
    const isGuru = has('guru');

    const portals = [];

    if (isAdmin) {
        portals.push({
            label: 'Admin Jurnal',
            desc: 'Deteksi kelas kosong, plotting mapel, jam & piket',
            url: 'admin-jurnal.html',
            icon: 'fa-user-shield',
            iconBg: 'bg-blue-500/25',
            iconColor: 'text-cyan-300',
            border: 'border-cyan-400/30',
            bg: 'bg-blue-950/40',
            descColor: 'text-cyan-200/80'
        });
    }

    if (isAdmin) {
        portals.push({
            label: 'Manajemen Siswa & Guru',
            desc: 'Kelulusan, kenaikan kelas, data siswa/guru, mutasi',
            url: 'manajemen-siswa.html',
            icon: 'fa-users-gear',
            iconBg: 'bg-emerald-500/25',
            iconColor: 'text-emerald-300',
            border: 'border-emerald-400/30',
            bg: 'bg-emerald-950/40',
            descColor: 'text-emerald-200/80'
        });
    }

    if (isBK || isAdmin) {
        portals.push({
            label: 'Menu BK',
            desc: 'Siswa tidak masuk, edit status, penanganan BK',
            url: 'bk.html',
            icon: 'fa-user-doctor',
            iconBg: 'bg-purple-500/25',
            iconColor: 'text-purple-300',
            border: 'border-purple-400/30',
            bg: 'bg-purple-950/40',
            descColor: 'text-purple-200/80'
        });
    }

    if (isTU || isAdmin) {
        portals.push({
            label: 'Jurnal TU',
            desc: 'Jurnal harian pagi & siang, foto, cetak PDF',
            url: 'tu.html',
            icon: 'fa-briefcase',
            iconBg: 'bg-amber-500/25',
            iconColor: 'text-amber-300',
            border: 'border-amber-400/30',
            bg: 'bg-amber-950/40',
            descColor: 'text-amber-200/80'
        });
    }

    if (isKepsek || isAdmin) {
        portals.push({
            label: 'Dashboard Kepala Sekolah',
            desc: 'Executive monitoring (hanya baca / read-only)',
            url: 'kepsek-dashboard.html',
            icon: 'fa-chart-pie',
            iconBg: 'bg-emerald-500/25',
            iconColor: 'text-emerald-300',
            border: 'border-emerald-400/30',
            bg: 'bg-emerald-950/40',
            descColor: 'text-emerald-200/80'
        });
    }

    if (isOsis || isAdmin) {
        portals.push({
            label: 'Portal OSIS',
            desc: 'Lapor pelanggaran siswa ke Guru BK (tambah laporan)',
            url: 'osis.html',
            icon: 'fa-clipboard-list',
            iconBg: 'bg-teal-500/25',
            iconColor: 'text-teal-300',
            border: 'border-teal-400/30',
            bg: 'bg-teal-950/40',
            descColor: 'text-teal-200/80'
        });
    }

    if (isGuru || isAdmin || (!isBK && !isTU && !isKepsek && !isOsis)) {
        portals.push({
            label: 'Jurnal Mengajar Guru',
            desc: 'Input jurnal KBM harian, presensi, foto, rekap PDF',
            url: 'jurnal.html',
            icon: 'fa-book-open',
            iconBg: 'bg-indigo-500/25',
            iconColor: 'text-indigo-300',
            border: 'border-indigo-400/30',
            bg: 'bg-indigo-950/40',
            descColor: 'text-indigo-200/80'
        });
    }

    portals.push({
        label: 'Laporan Publik',
        desc: 'Transparansi presensi & kedisiplinan siswa',
        url: 'laporan-publik.html',
        icon: 'fa-chart-column',
        iconBg: 'bg-slate-500/25',
        iconColor: 'text-slate-200',
        border: 'border-slate-400/30',
        bg: 'bg-slate-900/40',
        descColor: 'text-slate-300/80'
    });

    return portals;
}

function getInternalMenuItems(sessionUser) {
    const r = String(sessionUser?.role || '').toLowerCase();
    const isAdmin = r.includes('admin') || r.includes('superadmin') || r.includes('super_admin');
    const isKepsek = r.includes('kepsek') || r.includes('kepala');
    const isBK = r.includes('bk') || r.includes('stp2k');
    const isTU = r.includes('tu') || r.includes('tata_usaha') || r.includes('tatausaha');
    const isOsis = r.includes('osis');

    const items = [];

    if (isAdmin) {
        items.push({ label: 'Pilih Portal (Hub)', icon: 'fa-house', url: 'index.html' });
        items.push({ label: 'Admin Jurnal', icon: 'fa-user-shield', url: 'admin-jurnal.html' });
        items.push({ label: 'Manajemen Siswa & Guru', icon: 'fa-users-gear', url: 'manajemen-siswa.html' });
        items.push({ label: 'Menu BK', icon: 'fa-user-doctor', url: 'bk.html' });
        items.push({ label: 'Jurnal TU', icon: 'fa-briefcase', url: 'tu.html' });
        items.push({ label: 'Dashboard Kepsek', icon: 'fa-chart-pie', url: 'kepsek-dashboard.html' });
        items.push({ label: 'Portal OSIS', icon: 'fa-clipboard-list', url: 'osis.html' });
        items.push({ label: 'Jurnal Mengajar', icon: 'fa-book-open', url: 'jurnal.html' });
        items.push({ label: 'Laporan Publik', icon: 'fa-chart-column', url: 'laporan-publik.html' });
        return items;
    }

    if (isKepsek) {
        items.push({ label: 'Dashboard Kepsek', icon: 'fa-chart-pie', url: 'kepsek-dashboard.html' });
        items.push({ label: 'Laporan Publik', icon: 'fa-chart-column', url: 'laporan-publik.html' });
        return items;
    }

    if (isOsis) {
        items.push({ label: 'Portal OSIS', icon: 'fa-clipboard-list', url: 'osis.html' });
        items.push({ label: 'Pilih Portal (Hub)', icon: 'fa-house', url: 'index.html' });
        return items;
    }

    if (isBK) {
        items.push({ label: 'Menu BK', icon: 'fa-user-doctor', url: 'bk.html' });
    } else if (isTU) {
        items.push({ label: 'Jurnal TU', icon: 'fa-briefcase', url: 'tu.html' });
    }

    items.push({ label: 'Jurnal Mengajar', icon: 'fa-book-open', url: 'jurnal.html' });
    items.push({ label: 'Laporan Publik', icon: 'fa-chart-column', url: 'laporan-publik.html' });
    return items;
}
