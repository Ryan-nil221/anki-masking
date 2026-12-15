// ===== 51-overwrite.js : 開いたファイルへの上書き保存（11-28 利用者の要望・Rayan様） =====
// Chrome・Edge（PC）は、ページから開いたファイルにそのまま書き戻せる。
// 「データを開く」で開いた時に元のファイルを覚えておき、同じ形（作業データ／PDF（編集用））で
// 保存する時はそこへ上書きする。覚えていない時（新規作成・落としたファイル・対応していない
// ブラウザ）は今まで通りダウンロードで出す。
(() => {
    const projectInput = document.getElementById('projectInput');
    const imageInput = document.getElementById('imageInput');
    const supported = typeof window.showOpenFilePicker === 'function' && window.isSecureContext;

    let openHandle = null;      // { handle, kind: 'amk' | 'pdf' }
    let candidate = null;       // 開いている途中のファイル（読み込めたら openHandle にする）
    let pending = null;         // ファイルを選ぶ画面で選ばれたもの（change で candidate に移す）
    let bypass = false;

    // 「データを開く」（ボタン・メニュー・空の紙の案内）は、どれもこの欄を押す。
    // 押された所で横取りして、ブラウザの「ファイルを開く」画面から選んでもらう（元のファイルを覚えられる）。
    if (supported && projectInput) {
        projectInput.addEventListener('click', async (e) => {
            if (bypass) return;
            e.preventDefault();
            let handle;
            try {
                [handle] = await window.showOpenFilePicker({
                    types: [{ description: '作業データ・PDF（編集用）', accept: { 'application/octet-stream': ['.amk'], 'application/pdf': ['.pdf'] } }],
                    excludeAcceptAllOption: false,
                    multiple: false,
                });
            } catch (err) {
                if (err && err.name === 'AbortError') return;   // 選ぶ画面でやめた
                console.error(err);
                bypass = true; try { projectInput.click(); } finally { bypass = false; }   // 開けない時は今までの画面
                return;
            }
            const file = await handle.getFile();
            pending = handle;
            const dt = new DataTransfer();
            dt.items.add(file);
            projectInput.files = dt.files;
            projectInput.dispatchEvent(new Event('change', { bubbles: true }));
        }, true);
    }
    if (projectInput) projectInput.addEventListener('change', () => { candidate = pending; pending = null; }, true);
    // 新しく画像・PDFを開いたら、前のファイルは忘れる
    if (imageInput) imageInput.addEventListener('change', () => { openHandle = null; candidate = null; needsPermission = false; refreshSaveAs(); rememberHandle(); }, true);

    // 読み込めた時に呼ぶ（50-pages.js）。kind は開いた形。覚えていなければ忘れる
    window.adoptOpenHandle = (kind) => {
        openHandle = candidate ? { handle: candidate, kind } : null;
        candidate = null;
        needsPermission = false;
        refreshSaveAs();
        rememberHandle();
    };
    window.adoptSavedHandle = (h, kind) => {
        openHandle = { handle: h, kind };
        candidate = null;
        needsPermission = false;
        rememberHandle();
        if (window.forgetDriveLink) window.forgetDriveLink();   // 保存先はパソコンになった。ドライブのファイルへは上書きしない
        window.setCurrentFileName(h.name.replace(/\.[^.]+$/, '').replace(/_編集用$/, ''));
        refreshSaveAs();
    };
    window.forgetOpenHandle = () => { openHandle = null; candidate = null; refreshSaveAs(); rememberHandle(); };

    // --- 前回の作業から再開した時も上書きできるように（11-28 Rayan様） ---
    // 上書きの相手は、前回の作業と同じ所（IndexedDB・30-history.js）に残しておき、「復元する」で戻す。
    // ブラウザを閉じると書き込みの許可は切れるので、戻した後の初めての保存で一度だけ訊き直す。
    let needsPermission = false;
    let permissionAsk = null;   // 保存を押した瞬間に始めた許可の問い（押した操作の中でないと訊けない）
    function rememberHandle() {
        const job = openHandle ? idbSet('openHandle', { handle: openHandle.handle, kind: openHandle.kind }) : idbDel('openHandle');
        job.catch(err => console.error('上書きの相手を残せませんでした', err));
    }
    window.restoreOpenHandle = async () => {
        try {
            const v = await idbGet('openHandle');
            if (!v || !v.handle || typeof v.handle.createWritable !== 'function') return;
            openHandle = { handle: v.handle, kind: v.kind };
            needsPermission = true;
            refreshSaveAs();
        } catch (err) { console.error(err); }
    };
    window.discardOpenHandle = () => idbDel('openHandle').catch(() => {});
    // 保存の操作（Ctrl+S もこのボタンを押す）を押した所で、まだ許可が無ければすぐ訊く。
    // 中身を作り終えてから訊くと、重い PDF では押した操作の扱いが切れて訊けず、ダウンロードになってしまう。
    if (supported) document.addEventListener('click', (e) => {
        // 代わりに押す項目（上の帯のメニュー）と上書き保存のボタンは、この2つを押し直すので、ここで1回だけ拾う
        // （上書き保存のボタンは PDF の時に直に書き出すので、許可を訊くためにだけ拾う）
        const t = e.target && e.target.closest && e.target.closest('#btn-save-project-menu, #btn-save-editable-pdf-menu, #btn-overwrite-save');
        if (!t || window.__saveToDownload) return;
        // ドライブのファイルを開いている時の上書き保存はドライブへ（52-drive.js）
        if (t.id === 'btn-overwrite-save' && window.driveLinked && window.driveLinked()) return;
        // ドライブの紙の作業データはドライブへ保存する。保存先を選ぶ画面は出さない（52-drive.js）
        if (t.id === 'btn-save-project-menu' && window.driveLinked && window.driveLinked() && !window.__saveToDownload) return;
        if (!openHandle) { if (t.id !== 'btn-overwrite-save') startFirstSave(t); return; }
        if (!needsPermission || permissionAsk || !openHandle.handle.requestPermission) return;
        try { permissionAsk = openHandle.handle.requestPermission({ mode: 'readwrite' }); }
        catch (err) { permissionAsk = null; }
    }, true);

    // --- 新しく作った紙の初めての保存（11-28 Rayan様） ---
    // 作業データか PDF（編集用）で初めて保存する時は、保存先と名前を選ぶ画面を出し、そこへ書いたファイルを
    // そのまま上書きの相手にする（Word などと同じ）。開き直さなくても、次からは Ctrl+S で上書きになる。
    // 画面は押した瞬間に出す（PDF は中身を作るのに時間が掛かり、作り終えてからでは押した操作の扱いが切れて出せない）。
    let firstSave = null;   // { kind, pick: Promise<handle|null> }
    function startFirstSave(t) {
        if (window.__saveToDownload || typeof window.showSaveFilePicker !== 'function' || !currentBackground) return;
        const kind = t.id === 'btn-save-editable-pdf-menu' ? 'pdf' : 'amk';
        const base = window.currentFileName;
        const type = kind === 'pdf'
            ? { description: 'PDF（編集用）', accept: { 'application/pdf': ['.pdf'] } }
            : { description: '作業データ', accept: { 'application/octet-stream': ['.amk'] } };
        let pick;
        try {
            pick = window.showSaveFilePicker({ suggestedName: kind === 'pdf' ? `${base}_編集用.pdf` : `${base}.amk`, types: [type] })
                .catch(err => { if (err && err.name !== 'AbortError') console.error(err); return err && err.name === 'AbortError' ? null : undefined; });
        } catch (err) { console.error(err); return; }
        firstSave = { kind, pick };
        // 保存の本体が使わなかった時（紙が無い等）に残らないよう、しばらくしたら片付ける
        setTimeout(() => { if (firstSave && firstSave.pick === pick) firstSave = null; }, 120000);
    }

    // --- 名前を付けて保存（11-28 Rayan様） ---
    // 上書きできるファイルを開いている時だけ、保存メニューに出す。それ以外は保存のたびに新しいファイルになるので要らない。
    // 保存先と名前を選んでもらい、開いているのと同じ形で書く。書いた後は新しいファイルが上書きの相手になる（Word などと同じ）。
    let saveAsHandle = null;
    window.canSaveAs = () => !!openHandle && typeof window.showSaveFilePicker === 'function';
    // 上書きできるファイルを開いているか（パソコンのファイルか、ドライブのファイル）
    window.hasOpenFile = () => window.canSaveAs() || !!(window.driveLinked && window.driveLinked());
    // 開いているファイルの欄（12-15 ラヤンさん：ドライブのファイルでも同じ欄を出す）
    function refreshSaveAs() {
        const drive = window.driveLinkInfo ? window.driveLinkInfo() : null;
        const local = window.canSaveAs() ? openHandle : null;
        const show = drive || local ? '' : 'none';
        document.querySelectorAll('.save-open-only, .save-as-proxy').forEach(el => { el.style.display = show; });
        const fileName = drive ? drive.name : local ? local.handle.name : '';
        const name = document.getElementById('save-open-name');
        if (name) name.textContent = fileName;
        const compact = document.getElementById('save-open-name-compact');
        if (compact) compact.textContent = fileName;
        const row = document.querySelector('#save-dropdown-menu .save-file-row');
        if (row) {
            const icon = row.querySelector('.material-symbols-outlined');
            if (icon) icon.textContent = drive ? 'cloud' : 'description';
            const sub = row.querySelector('small');
            if (sub) sub.textContent = drive ? 'Google ドライブで開いているファイル' : 'このパソコンで開いているファイル';
        }
        if (window.syncSavePlace) window.syncSavePlace(drive ? 'drive' : local ? 'pc' : null);   // 下の保存先を、開いているファイルのある側に（53-savemenu.js）
    }
    window.refreshOpenPanel = refreshSaveAs;
    // 上書き保存のボタン：開いているのと同じ形で保存する（その中で上書きになる）
    const overwriteBtn = document.getElementById('btn-overwrite-save');
    if (overwriteBtn) overwriteBtn.addEventListener('click', () => {
        const menu = document.getElementById('save-dropdown-menu');
        if (menu) menu.classList.remove('show');
        if (window.driveLinked && window.driveLinked()) { window.driveOverwrite(); return; }
        if (!openHandle) return;
        if (openHandle.kind === 'pdf') exportEditablePdf();
        else document.getElementById('btn-save-project-menu').click();
    });
    const saveAsItem = document.getElementById('btn-save-as-menu');
    if (saveAsItem) saveAsItem.addEventListener('click', async () => {
        const menu = document.getElementById('save-dropdown-menu');
        if (menu) menu.classList.remove('show');
        if (window.driveLinked && window.driveLinked()) { window.driveSaveAs(); return; }
        if (!window.canSaveAs()) return;
        // 名前と形と保存先を選ぶ窓（52-drive.js）。ドライブが使えない時だけ、パソコンの保存画面を直に出す
        if (window.openSaveAsWindow) { window.openSaveAsWindow(openHandle.kind, 'pc', openHandle.handle.name); return; }
        const kind = openHandle.kind;
        const base = openHandle.handle.name.replace(/\.[^.]+$/, '');
        const t = kind === 'pdf'
            ? { description: 'PDF（編集用）', accept: { 'application/pdf': ['.pdf'] } }
            : { description: '作業データ', accept: { 'application/octet-stream': ['.amk'] } };
        let h;
        try {
            h = await window.showSaveFilePicker({ suggestedName: `${base}のコピー${kind === 'pdf' ? '.pdf' : '.amk'}`, types: [t] });
        } catch (err) {
            if (err && err.name !== 'AbortError') console.error(err);
            return;   // 選ぶ画面でやめた
        }
        saveAsHandle = { handle: h, kind };
        try {
            if (kind === 'pdf') await exportEditablePdf();
            else document.getElementById('btn-save-project-menu').click();
        } finally {
            // 作業データの保存は押した後に裏で進むので、少し待ってから片付ける（使われていれば既に空）
            setTimeout(() => { saveAsHandle = null; }, 5000);
        }
    });

    // 上書きできる時は書いて true を返す。できない時は false（呼んだ側がダウンロードで出す）
    window.overwriteSave = async (kind, blob) => {
        if (window.__saveToDownload) return false;
        // 初めての保存で、保存先を選ぶ画面を出している時：選ばれたファイルへ書き、上書きの相手にする。
        // やめられたら何も出さない（'cancel'）。画面が出せなかった時は今まで通りダウンロード
        if (firstSave && firstSave.kind === kind && !openHandle) {
            const fs = firstSave; firstSave = null;
            const h = await fs.pick;
            if (h === null) return 'cancel';
            if (h) {
                try {
                    const w = await h.createWritable(); await w.write(blob); await w.close();
                } catch (err) { console.error(err); return false; }
                openHandle = { handle: h, kind };
                needsPermission = false;
                rememberHandle();
                window.setCurrentFileName(h.name.replace(/\.[^.]+$/, '').replace(/_編集用$/, ''));
                refreshSaveAs();
                toast(`「${h.name}」に保存しました`);
                return 'new';
            }
            return false;
        }
        firstSave = null;
        // 名前を付けて保存の途中なら、選んでもらった新しいファイルへ書き、以後はそれを上書きの相手にする
        const asNew = saveAsHandle && saveAsHandle.kind === kind ? saveAsHandle : null;
        if (!asNew && (!openHandle || openHandle.kind !== kind)) return false;
        const h = asNew ? asNew.handle : openHandle.handle;
        try {
            if (!asNew && permissionAsk) {
                const ask = permissionAsk; permissionAsk = null;
                if ((await ask.catch(() => 'denied')) === 'granted') needsPermission = false;
            }
            if (h.queryPermission && (await h.queryPermission({ mode: 'readwrite' })) !== 'granted') {
                if ((await h.requestPermission({ mode: 'readwrite' })) !== 'granted') return false;
            }
            const w = await h.createWritable();
            await w.write(blob);
            await w.close();
        } catch (err) {
            console.error(err);
            return false;   // 消された・動かされた等。ダウンロードで出す
        }
        if (asNew) {
            saveAsHandle = null;
            openHandle = { handle: h, kind };
            needsPermission = false;
            rememberHandle();
            window.setCurrentFileName(h.name.replace(/\.[^.]+$/, '').replace(/_編集用$/, ''));
            refreshSaveAs();   // 札の名前を新しいファイルに
            toast(`「${h.name}」に保存しました`);
        } else {
            toast(`「${h.name}」に上書き保存しました`);
        }
        return true;
    };

    let toastEl = null, toastTimer = null;
    function toast(msg) {
        if (!toastEl) {
            toastEl = document.createElement('div');
            toastEl.id = 'save-toast';
            toastEl.setAttribute('role', 'status');
            document.body.appendChild(toastEl);
        }
        toastEl.textContent = msg;
        toastEl.classList.add('show');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2600);
    }
    window.saveToast = toast;
})();
