/**
 * ============================================================================
 * POPUP GANTI PASSWORD (Mandiri) — dipakai semua role
 * ============================================================================
 */
(function() {
    'use strict';

    function ensureModal() {
        if (document.getElementById('modalGantiPasswordGlobal')) return;
        const div = document.createElement('div');
        div.id = 'modalGantiPasswordGlobal';
        div.className = 'hidden fixed inset-0 bg-slate-900/80 backdrop-blur-sm z-[999] flex items-center justify-center p-4';
        div.innerHTML = `
            <div class="bg-white rounded-3xl max-w-sm w-full p-6 space-y-3 shadow-2xl border-2 border-amber-300">
                <div class="flex justify-between items-center border-b pb-2">
                    <h3 class="font-black text-slate-900 text-sm flex items-center gap-2">
                        <i class="fa-solid fa-key text-amber-600"></i> Ganti Password
                    </h3>
                    <button onclick="tutupModalGantiPassword()" class="text-slate-400 hover:text-red-600 font-black text-xl cursor-pointer">&times;</button>
                </div>
                <div class="bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 text-[11px] font-bold text-amber-800">
                    Akun: <span id="gpUsernameLabel" class="font-mono">-</span>
                </div>
                <div>
                    <label class="block text-xs font-black text-slate-700 mb-1">Password Lama</label>
                    <input type="password" id="gpOldPassword" class="w-full border-2 border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold outline-none focus:border-amber-500" placeholder="Masukkan password lama">
                </div>
                <div>
                    <label class="block text-xs font-black text-slate-700 mb-1">Password Baru</label>
                    <input type="password" id="gpNewPassword" class="w-full border-2 border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold outline-none focus:border-amber-500" placeholder="Minimal 6 karakter">
                </div>
                <div>
                    <label class="block text-xs font-black text-slate-700 mb-1">Konfirmasi Password Baru</label>
                    <input type="password" id="gpConfirmPassword" class="w-full border-2 border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold outline-none focus:border-amber-500" placeholder="Ulangi password baru">
                </div>
                <div id="gpErrorBox" class="hidden bg-red-50 border border-red-200 text-red-700 text-xs font-bold px-3 py-2 rounded-xl"></div>
                <div class="flex gap-2 pt-2">
                    <button onclick="simpanGantiPassword()" id="gpBtnSave" class="w-1/2 bg-amber-600 hover:bg-amber-700 text-white font-black py-2.5 rounded-xl text-xs shadow flex items-center justify-center gap-1.5 cursor-pointer">
                        <i class="fa-solid fa-floppy-disk"></i> Simpan
                    </button>
                    <button onclick="tutupModalGantiPassword()" class="w-1/2 bg-slate-200 hover:bg-slate-300 text-slate-700 font-black py-2.5 rounded-xl text-xs cursor-pointer">Batal</button>
                </div>
            </div>
        `;
        document.body.appendChild(div);
    }

    window.bukaModalGantiPassword = function() {
        ensureModal();
        const user = (typeof getSessionUser === 'function') ? getSessionUser() : null;
        if (!user) { alert('Sesi tidak ditemukan.'); return; }
        document.getElementById('gpUsernameLabel').textContent = user.username || '-';
        document.getElementById('gpOldPassword').value = '';
        document.getElementById('gpNewPassword').value = '';
        document.getElementById('gpConfirmPassword').value = '';
        document.getElementById('gpErrorBox').classList.add('hidden');
        document.getElementById('modalGantiPasswordGlobal').classList.remove('hidden');
    };

    window.tutupModalGantiPassword = function() {
        const m = document.getElementById('modalGantiPasswordGlobal');
        if (m) m.classList.add('hidden');
    };

    window.simpanGantiPassword = async function() {
        const user = (typeof getSessionUser === 'function') ? getSessionUser() : null;
        if (!user) return;

        const oldPass = document.getElementById('gpOldPassword').value.trim();
        const newPass = document.getElementById('gpNewPassword').value.trim();
        const confirmPass = document.getElementById('gpConfirmPassword').value.trim();
        const errBox = document.getElementById('gpErrorBox');
        const btn = document.getElementById('gpBtnSave');

        errBox.classList.add('hidden');
        if (!oldPass || !newPass || !confirmPass) {
            errBox.textContent = 'Semua kolom wajib diisi.';
            errBox.classList.remove('hidden');
            return;
        }
        if (newPass.length < 6) {
            errBox.textContent = 'Password baru minimal 6 karakter.';
            errBox.classList.remove('hidden');
            return;
        }
        if (newPass !== confirmPass) {
            errBox.textContent = 'Konfirmasi password tidak cocok.';
            errBox.classList.remove('hidden');
            return;
        }
        if (oldPass === newPass) {
            errBox.textContent = 'Password baru harus berbeda dari password lama.';
            errBox.classList.remove('hidden');
            return;
        }

        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Menyimpan...';

        try {
            // Cek password lama di tabel users
            const rows = await queryTurso(
                'SELECT id, password FROM users WHERE LOWER(username) = LOWER(?) LIMIT 1',
                [user.username]
            );
            if (!rows || rows.length === 0) throw new Error('User tidak ditemukan.');
            const currentDbPass = String(rows[0].password || '').trim();
            if (currentDbPass !== oldPass) throw new Error('Password lama salah.');

            await queryTurso(
                'UPDATE users SET password = ? WHERE LOWER(username) = LOWER(?)',
                [newPass, user.username]
            );

            alert('Password berhasil diubah! Silakan login ulang.');
            tutupModalGantiPassword();
            localStorage.removeItem('smada_user');
            localStorage.removeItem('smada_token');
            window.location.replace('login.html');
        } catch (err) {
            errBox.textContent = err.message || 'Gagal ganti password.';
            errBox.classList.remove('hidden');
        } finally {
            btn.disabled = false;
            btn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Simpan';
        }
    };
})();
