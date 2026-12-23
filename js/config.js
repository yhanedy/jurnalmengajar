// =========================================================================
// KONFIGURASI API GATEWAY SMADA (JURNAL KBM EDITION)
// =========================================================================
const API_WORKER_BASE = "https://smada-api-gateway.yhanedy.workers.dev/api";
const API_WORKER_URL = `${API_WORKER_BASE}/query`;
const API_LOGIN_URL = `${API_WORKER_BASE}/auth/login`;
const API_PUBLIC_LAPORAN_URL = `${API_WORKER_BASE}/public/laporan`;

// =========================================================================
// AUTH: LOGIN / LOGOUT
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
    } catch (_) { return null; }
}

function redirectByRole(role) {
    const r = String(role || '').toLowerCase();
    // Multi-role / admin diarahkan ke hub pemilih portal
    if (r.includes('admin') || r.includes('superadmin') || r.includes('super_admin')) {
        window.location.replace('index.html');
        return;
    }
    if (r.includes('kepsek') || r.includes('kepala')) {
        window.location.replace('kepsek-dashboard.html');
        return;
    }
    if (r.includes('bk') || r.includes('stp2k')) {
        window.location.replace('bk.html');
        return;
    }
    if (r.includes('tu') || r.includes('tata_usaha') || r.includes('tatausaha')) {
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
// MENU INTERNAL (pengganti lintas portal)
// =========================================================================
function getInternalMenuItems(sessionUser) {
    const r = String(sessionUser?.role || '').toLowerCase();
    const items = [];

    // Menu selalu ada untuk semua role (kecuali kepsek yang read-only di dashboard-nya)
    const isAdmin = r.includes('admin') || r.includes('superadmin');
    const isKepsek = r.includes('kepsek') || r.includes('kepala');

    if (isAdmin) {
        items.push({ label: 'Pilih Portal (Hub)', icon: 'fa-house', url: 'index.html' });
        items.push({ label: 'Admin Jurnal', icon: 'fa-user-shield', url: 'admin-jurnal.html' });
        items.push({ label: 'Menu BK', icon: 'fa-user-doctor', url: 'bk.html' });
        items.push({ label: 'Jurnal TU', icon: 'fa-briefcase', url: 'tu.html' });
        items.push({ label: 'Dashboard Kepsek', icon: 'fa-chart-pie', url: 'kepsek-dashboard.html' });
    } else if (isKepsek) {
        items.push({ label: 'Dashboard Kepsek', icon: 'fa-chart-pie', url: 'kepsek-dashboard.html' });
        items.push({ label: 'Laporan Publik', icon: 'fa-chart-column', url: 'laporan-publik.html' });
        return items; // Kepsek tidak perlu menu input guru/bk/tu
    } else if (r.includes('bk') || r.includes('stp2k')) {
        items.push({ label: 'Menu BK', icon: 'fa-user-doctor', url: 'bk.html' });
    } else if (r.includes('tu') || r.includes('tata_usaha') || r.includes('tatausaha')) {
        items.push({ label: 'Jurnal TU', icon: 'fa-briefcase', url: 'tu.html' });
    }

    items.push({ label: 'Jurnal Mengajar', icon: 'fa-book-open', url: 'jurnal.html' });
    items.push({ label: 'Laporan Publik', icon: 'fa-chart-column', url: 'laporan-publik.html' });
    return items;
}

// =========================================================================
// GUARD: PASTIKAN SUDAH LOGIN
// =========================================================================
function requireLogin() {
    const user = getSessionUser();
    if (!user || !user.token) {
        window.location.replace('login.html');
        return null;
    }
    return user;
}
