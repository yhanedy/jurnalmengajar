// =========================================================================
// KONFIGURASI API GATEWAY SMADA (JURNAL KBM + MULTI ROLE EDITION)
// =========================================================================
const API_WORKER_BASE = "https://smada-api-gateway.yhanedy.workers.dev/api";
const API_WORKER_URL = `${API_WORKER_BASE}/query`;
const API_LOGIN_URL = `${API_WORKER_BASE}/auth/login`;
const API_PUBLIC_LAPORAN_URL = `${API_WORKER_BASE}/public/laporan`;

// =========================================================================
// UTILITAS DASAR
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
    return String(val || '').replace(/\s+/g, ' ').trim();
}

// =========================================================================
// AUTH: LOGIN / LOGOUT / SESSION
// =========================================================================
async function loginUser(identifier, password) {
    const res = await fetch(API_LOGIN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier, password })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) {
        throw new Error(data.error || `Login gagal (${res.status})`);
    }
    const user = {
        ...(data.user || {}),
        role: data.role || data.user?.role || 'guru',
        token: data.token
    };
    localStorage.setItem('smada_user', JSON.stringify(user));
    if (data.token) localStorage.setItem('smada_token', data.token);
    return user;
}

function logoutUser() {
    localStorage.removeItem('smada_user');
    localStorage.removeItem('smada_token');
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
 * Menentukan apakah user punya akses ke suatu peran tertentu.
 * Mendukung multi-role yang dipisahkan koma, misal: "admin,kepsek".
 */
function userHasRole(user, roleKeyword) {
    const r = String(user?.role || '').toLowerCase();
    const kw = String(roleKeyword || '').toLowerCase();
    if (!r || !kw) return false;

    const parts = r.split(',').map(s => s.trim()).filter(Boolean);
    return parts.some(p => p.includes(kw));
}

function redirectByRole(role) {
    const r = String(role || '').toLowerCase();
    const hasMulti = r.includes(',');
    const isAdmin = r.includes('admin') || r.includes('superadmin') || r.includes('super_admin');
    const isKepsek = r.includes('kepsek') || r.includes('kepala');
    const isBK = r.includes('bk') || r.includes('stp2k');
    const isTU = r.includes('tu') || r.includes('tata_usaha') || r.includes('tatausaha');

    // Jika multi-role atau admin (yang punya banyak akses), arahkan ke hub index.html
    if (hasMulti || isAdmin) {
        window.location.replace('index.html');
        return;
    }
    if (isKepsek) {
        window.location.replace('kepsek-dashboard.html');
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
// QUERY TURSO (via Worker, kirim JWT)
// =========================================================================
async function queryTurso(sql, params = []) {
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
            body: JSON.stringify({ sql, params }),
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

    if (isGuru || isAdmin || (!isBK && !isTU && !isKepsek)) {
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

    const items = [];

    if (isAdmin) {
        items.push({ label: 'Pilih Portal (Hub)', icon: 'fa-house', url: 'index.html' });
        items.push({ label: 'Admin Jurnal', icon: 'fa-user-shield', url: 'admin-jurnal.html' });
        items.push({ label: 'Menu BK', icon: 'fa-user-doctor', url: 'bk.html' });
        items.push({ label: 'Jurnal TU', icon: 'fa-briefcase', url: 'tu.html' });
        items.push({ label: 'Dashboard Kepsek', icon: 'fa-chart-pie', url: 'kepsek-dashboard.html' });
        items.push({ label: 'Jurnal Mengajar', icon: 'fa-book-open', url: 'jurnal.html' });
        items.push({ label: 'Laporan Publik', icon: 'fa-chart-column', url: 'laporan-publik.html' });
        return items;
    }

    if (isKepsek) {
        items.push({ label: 'Dashboard Kepsek', icon: 'fa-chart-pie', url: 'kepsek-dashboard.html' });
        items.push({ label: 'Laporan Publik', icon: 'fa-chart-column', url: 'laporan-publik.html' });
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
