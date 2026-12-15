// ===== 52-drive.js : Google ドライブへの保存と、ドライブから開く（12-14 利用者の声・Rayan様） =====
// 端末をまたいで同じ作業を開けるようにする。使う人自身の Google ドライブの「暗記マスキング」フォルダに
// 作業データ（.amk）を置き、別の端末で同じアカウントでログインすると一覧から開ける。
// このサイトのサーバーには何も預からない（ブラウザから直接ドライブへ読み書きする）。
// 権限は drive.file だけ（このサイトが作ったファイルしか見えない・触れない）。
// クライアントIDが無い間は、入口を出さない（出しても動かないため）。
(() => {
    const CLIENT_ID = window.__driveClientId || '';
    const SCOPE = 'https://www.googleapis.com/auth/drive.file';
    // 保存する場所を選ぶ Google の画面（Picker）に要る。API キーが無い間は「変える」を出さない
    const API_KEY = window.__driveApiKey || '';
    const APP_ID = CLIENT_ID.split('-')[0];   // Google Cloud のプロジェクト番号。選んだフォルダへ書けるようにする
    const FOLDER_NAME = '暗記マスキング';
    const LS_ACCOUNT = 'ankimasking.driveAccount';   // { email, name }：次からアカウントを選ばずに済むように
    const LS_LINK = 'ankimasking.driveFile';         // { id, name, modifiedTime }：今の紙を保存する先のドライブのファイル
    const SS_TOKEN = 'ankimasking.driveToken';       // { token, exp }：読み込み直しのたびにログインの窓を出さない

    const entries = document.querySelectorAll('.drive-only');
    if (!CLIENT_ID) { entries.forEach(el => el.remove()); return; }
    entries.forEach(el => { el.style.display = ''; });

    // Google のログインの部品。押した瞬間に窓を開くので、ページを開いた時に読んでおく
    const gis = document.createElement('script');
    gis.src = 'https://accounts.google.com/gsi/client';
    gis.async = true;
    document.head.appendChild(gis);

    const readJSON = (store, key) => { try { return JSON.parse(store.getItem(key) || 'null'); } catch (_) { return null; } };
    const writeJSON = (store, key, v) => { try { v ? store.setItem(key, JSON.stringify(v)) : store.removeItem(key); } catch (_) {} };

    let account = readJSON(localStorage, LS_ACCOUNT);
    let link = readJSON(localStorage, LS_LINK);
    let tok = readJSON(sessionStorage, SS_TOKEN);
    let pendingToken = null;

    // --- ログイン ---------------------------------------------------------------
    const tokenValid = () => tok && tok.exp - 60000 > Date.now();
    // 押した操作の中で呼ぶこと（後から呼ぶと、ブラウザがログインの窓を止める）
    function requestToken() {
        if (tokenValid()) return Promise.resolve(tok.token);
        if (pendingToken) return pendingToken;
        const oauth = window.google && window.google.accounts && window.google.accounts.oauth2;
        if (!oauth) return Promise.reject(Object.assign(new Error('Google のログインの部品が読めていません'), { code: 'gis' }));
        pendingToken = new Promise((resolve, reject) => {
            const client = oauth.initTokenClient({
                client_id: CLIENT_ID,
                scope: SCOPE,
                prompt: '',
                login_hint: account && account.email ? account.email : undefined,
                callback: (r) => {
                    if (r.error) { reject(Object.assign(new Error(r.error), { code: 'denied' })); return; }
                    if (!oauth.hasGrantedAllScopes(r, SCOPE)) { reject(Object.assign(new Error('scope'), { code: 'scope' })); return; }
                    tok = { token: r.access_token, exp: Date.now() + (Number(r.expires_in) || 3600) * 1000 };
                    writeJSON(sessionStorage, SS_TOKEN, tok);
                    resolve(tok.token);
                },
                error_callback: (e) => reject(Object.assign(new Error((e && e.type) || 'popup'), { code: 'popup' })),
            });
            client.requestAccessToken();
        }).finally(() => { pendingToken = null; });
        return pendingToken;
    }
    function forgetToken() { tok = null; writeJSON(sessionStorage, SS_TOKEN, null); }

    function explain(err) {
        console.error(err);
        const code = err && err.code;
        if (code === 'popup' || code === 'denied') return;   // ログインの窓を閉じた。何も言わない
        if (code === 'scope') { alert('Google ドライブへの保存を許可してください。\nログインの画面で「暗記マスキング」がドライブを使うことにチェックを入れてから、もう一度お試しください。'); return; }
        if (code === 'gis') { alert('Google に繋がりませんでした。通信を確かめて、もう一度お試しください。'); return; }
        if (code === 'gone') { alert('このファイルはドライブで見つかりませんでした（消されたか、ゴミ箱に入っています）。'); return; }
        alert('Google ドライブとのやりとりに失敗しました。もう一度お試しください。');
    }

    // --- ドライブとのやりとり -------------------------------------------------------
    async function api(url, opts = {}) {
        const token = await requestToken();
        const r = await fetch(url.startsWith('http') ? url : 'https://www.googleapis.com/' + url, {
            ...opts,
            headers: { Authorization: 'Bearer ' + token, ...(opts.headers || {}) },
        });
        if (r.status === 401) { forgetToken(); throw Object.assign(new Error('401'), { code: 'auth' }); }
        if (r.status === 404) throw Object.assign(new Error('404'), { code: 'gone' });
        if (!r.ok) throw new Error(`${r.status} ${await r.text().catch(() => '')}`);
        return r;
    }
    const q = (s) => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'");

    async function whoAmI() {
        const r = await api('drive/v3/about?fields=user(emailAddress,displayName)');
        const u = (await r.json()).user || {};
        account = { email: u.emailAddress || '', name: u.displayName || '' };
        writeJSON(localStorage, LS_ACCOUNT, account);
        return account;
    }

    let folderCache = null;
    async function folderId() {
        if (folderCache) return folderCache;
        return (folderCache = await findOrMakeFolder());
    }
    async function findOrMakeFolder() {
        const r = await api('drive/v3/files?' + new URLSearchParams({
            q: `mimeType='application/vnd.google-apps.folder' and name='${q(FOLDER_NAME)}' and trashed=false`,
            fields: 'files(id)', spaces: 'drive', pageSize: '1',
        }));
        const found = (await r.json()).files || [];
        if (found.length) return found[0].id;
        const c = await api('drive/v3/files?fields=id', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: FOLDER_NAME, mimeType: 'application/vnd.google-apps.folder' }),
        });
        return (await c.json()).id;
    }

    // このサイトが作った作業データの一覧（新しい順）。フォルダから動かされていても出す
    async function listFiles() {
        const r = await api('drive/v3/files?' + new URLSearchParams({
            q: "trashed=false and mimeType!='application/vnd.google-apps.folder'",
            fields: 'files(id,name,modifiedTime)', orderBy: 'modifiedTime desc', spaces: 'drive', pageSize: '200',
        }));
        return ((await r.json()).files || []).filter(f => /\.amk$/i.test(f.name));
    }

    async function meta(id) {
        const r = await api(`drive/v3/files/${encodeURIComponent(id)}?fields=id,name,modifiedTime,trashed,size`);
        const m = await r.json();
        if (m.trashed) throw Object.assign(new Error('trashed'), { code: 'gone' });
        return m;
    }

    // 中身が大きい（PDF を丸ごと含む）ので、分けて送れる形（resumable）で送る
    async function upload(blob, { id, name, parent }) {
        const params = 'uploadType=resumable&fields=id,name,modifiedTime';
        const body = id ? {} : { name, parents: parent ? [parent] : undefined, mimeType: 'application/octet-stream' };
        const start = await api(id
            ? `upload/drive/v3/files/${encodeURIComponent(id)}?${params}`
            : `upload/drive/v3/files?${params}`, {
            method: id ? 'PATCH' : 'POST',
            headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': 'application/octet-stream' },
            body: JSON.stringify(body),
        });
        const where = start.headers.get('Location');
        if (!where) throw new Error('送り先が返ってきませんでした');
        // fetch では送った量が分からないので、XMLHttpRequest で送る
        return new Promise((resolve, reject) => {
            const x = new XMLHttpRequest();
            x.open('PUT', where);
            x.setRequestHeader('Content-Type', 'application/octet-stream');
            // 送り終えても、ドライブが受け取って返事をするまで少し掛かる（12-15 Rayan様「100% なのに終わらん」）。
            // 送るのを棒の9割に当て、送り終えたら「仕上げ中」にして残りを待つ
            x.upload.onprogress = (e) => {
                if (!e.lengthComputable) return;
                if (e.loaded >= e.total) showProgress('Google ドライブで仕上げ中', 0.92, true);
                else showProgress('Google ドライブに保存中', 0.15 + 0.75 * e.loaded / e.total);
            };
            x.onload = () => {
                if (x.status >= 200 && x.status < 300) { try { resolve(JSON.parse(x.responseText)); } catch (err) { reject(err); } }
                else reject(new Error(`${x.status} ${x.responseText}`));
            };
            x.onerror = () => reject(new Error('network'));
            x.send(blob);
        });
    }

    // --- 進み具合（読み込み中の画面に、％と横棒を出す・12-15 Rayan様） ---
    let barEl = null;
    function showProgress(label, frac, waiting) {
        const loading = document.getElementById('loading-overlay');
        if (!loading) return;
        if (!barEl) {
            barEl = document.createElement('div');
            barEl.id = 'drive-progress';
            barEl.innerHTML = '<div></div>';
            loading.appendChild(barEl);
        }
        if (frac == null) { barEl.style.display = 'none'; setLoadingDetail(label + '...'); return; }
        stopCreep();
        progLabel = label;
        progFrac = Math.max(progFrac, frac);
        drawProgress(waiting);
    }
    let progFrac = 0, progLabel = '', creepTimer = 0;
    function drawProgress(waiting) {
        const pct = Math.max(0, Math.min(100, Math.round(progFrac * 100)));
        barEl.style.display = 'block';
        barEl.firstChild.style.width = pct + '%';
        barEl.classList.toggle('is-waiting', !!waiting);
        setLoadingDetail(waiting ? `${progLabel}...` : `${progLabel}... ${pct}%`);
    }
    // Google とのやりとりを待つ間も止まって見えないように、limit へ向けて少しずつ進める（12-15 Rayan様「0% の時間が長い」）
    function creep(limit) {
        stopCreep();
        creepTimer = setInterval(() => {
            if (!barEl || progFrac >= limit) return;
            progFrac += Math.max(0.002, (limit - progFrac) * 0.06);
            progFrac = Math.min(progFrac, limit);
            drawProgress(false);
        }, 150);
    }
    function stopCreep() { if (creepTimer) { clearInterval(creepTimer); creepTimer = 0; } }
    function hideProgress() { stopCreep(); progFrac = 0; if (barEl) barEl.style.display = 'none'; }

    // 中身を受け取りながら、進み具合を出す（大きさはドライブに訊いた値）
    async function download(id, size) {
        const r = await api(`drive/v3/files/${encodeURIComponent(id)}?alt=media`);
        const total = Number(size) || Number(r.headers.get('Content-Length')) || 0;
        if (!r.body || !total) return r.text();
        const reader = r.body.getReader();
        const parts = []; let got = 0;
        showProgress('Google ドライブから読み込み中', 0.05);
        for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            parts.push(value); got += value.length;
            showProgress('Google ドライブから読み込み中', 0.05 + 0.95 * got / total);
        }
        return new TextDecoder().decode(await new Blob(parts).arrayBuffer());
    }

    // --- 今の紙とドライブのファイルの結び付き ---------------------------------------
    function setLink(v) {
        link = v;
        writeJSON(localStorage, LS_LINK, v);
        const sub = document.getElementById('drive-save-sub');
        if (sub) sub.textContent = v ? `「${v.name}」に上書き保存します` : '別の端末でも、同じアカウントで続きを開けます';
        const icon = document.querySelector('#current-file-name .material-symbols-outlined');
        if (icon) icon.textContent = v ? 'cloud' : 'description';
    }
    setLink(link);
    window.driveLinked = () => !!link;
    // 別のファイルを開いた・新しく作った時は、ドライブのファイルとの結び付きを切る
    ['imageInput', 'projectInput'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.addEventListener('change', () => { if (el.files && el.files.length) setLink(null); }, true);
    });
    window.forgetDriveLink = () => setLink(null);

    // --- 保存 ---------------------------------------------------------------------
    let toastEl = null, toastTimer = null;
    function toast(msg) {
        toastEl = toastEl || document.getElementById('save-toast');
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

    let busy = false;
    // mode：'overwrite' は今の紙のドライブのファイルへ上書き、'new' は name で新しく保存
    async function saveBlob(blob, { mode, name, folder } = {}) {
        if (busy) return 'cancel';
        busy = true;
        const loading = document.getElementById('loading-overlay');
        try {
            // 最初から 0% を出す（12-15 Rayan様「最初の処理中に何パーか出ん」）。確認の間は 0〜15% を少しずつ、送るのが 15〜90%
            if (loading) { showProgress('Google ドライブに保存中', 0); creep(0.14); loading.style.display = 'flex'; }
            let target = mode === 'new' ? null : link;
            if (target) {
                // 別の端末で、開いた後に保存されていたら、上書きしてよいか訊く
                let m = null;
                try { m = await meta(target.id); }
                catch (err) { if (err.code !== 'gone') throw err; }
                if (!m) {
                    if (!confirm(`「${target.name}」はドライブで見つかりませんでした（消されたか、ゴミ箱に入っています）。\n新しいファイルとして保存しますか？`)) return 'cancel';
                    target = null;
                } else if (target.modifiedTime && m.modifiedTime && m.modifiedTime > target.modifiedTime) {
                    if (!confirm(`「${m.name}」は、開いた後に別の端末で保存されています。\nこの端末の内容で上書きしますか？`)) return 'cancel';
                }
            }
            showProgress('Google ドライブに保存中', 0.05); creep(0.14);
            let saved;
            if (target) {
                showProgress('Google ドライブに保存中', 0.1); creep(0.14);
                saved = await upload(blob, { id: target.id });
            } else {
                name = `${(name || window.currentFileName).trim().replace(/\.amk$/i, '')}.amk`;
                // フォルダを探すのと、同じ名前のファイルを探すのを同時にして、待ちを1回にする（12-15 Rayan様「0% の時間が長い」）
                const [parent, sames] = await Promise.all([
                    folder ? folder.id : folderId(),
                    api('drive/v3/files?' + new URLSearchParams({
                        q: `name='${q(name)}' and trashed=false`, fields: 'files(id,parents)', pageSize: '50',
                    })).then(r => r.json()).then(j => j.files || []),
                ]);
                // 同じ名前のファイルが同じフォルダにあれば、上書きするか訊く
                const same = sames.find(f => (f.parents || []).includes(parent));
                showProgress('Google ドライブに保存中', 0.1); creep(0.14);
                if (same && !confirm(`ドライブに同じ名前の「${name}」があります。上書きしますか？`)) return 'cancel';
                try {
                    saved = await upload(blob, same ? { id: same.id } : { name, parent });
                } catch (err) {
                    // 覚えていた「暗記マスキング」フォルダが消されていたら、探し直して（無ければ作って）もう一度
                    if (err.code !== 'gone' || folder || same) throw err;
                    folderCache = null;
                    saved = await upload(blob, { name, parent: await folderId() });
                }
                if (same) target = same;
            }
            setLink({ id: saved.id, name: saved.name, modifiedTime: saved.modifiedTime });
            window.setCurrentFileName(saved.name.replace(/\.amk$/i, ''));   // 新しい名前で保存した時は札も変える
            if (window.forgetOpenHandle) window.forgetOpenHandle();   // 保存先はドライブになった。パソコンのファイルへは上書きしない
            if (!account) whoAmI().catch(() => {});
            toast(target ? `ドライブの「${saved.name}」に上書き保存しました` : `ドライブに「${saved.name}」を保存しました`);
            return target ? 'overwrite' : 'new';
        } finally {
            busy = false;
            hideProgress();
            if (loading) loading.style.display = 'none';
        }
    }

    // 保存の本体（50-pages.js）から呼ぶ。ドライブのファイルを開いている時だけドライブへ保存する。
    // 押した時の印（Ctrl+S・保存のメニュー）で先にログインを始めておく（下の click の横取り）
    // 開く前の「保存する」から呼ぶ（89-newdoc.js）。ドライブのファイルへ上書きし、できたら true
    window.driveOverwriteNow = async () => {
        try {
            const blob = new Blob([JSON.stringify(buildProjectData())], { type: 'application/json' });
            const r = await saveBlob(blob, { mode: 'overwrite' });
            if (r === 'cancel') return false;
            window.track('save_document', { method: 'amk', drive: 1, overwrite: 1 });
            return true;
        } catch (err) { explain(err); return false; }
    };
    window.driveSaveIfLinked = async (blob) => {
        if (!link || window.__saveToDownload) return false;
        try { return await saveBlob(blob, { mode: 'overwrite' }); }
        catch (err) { explain(err); return 'cancel'; }
    };
    document.addEventListener('click', (e) => {
        const t = e.target && e.target.closest && e.target.closest('#btn-save-project-menu, #btn-save-drive-menu');
        if (!t) return;
        if (t.id === 'btn-save-project-menu' && (!link || window.__saveToDownload)) return;
        if (!tokenValid()) requestToken().catch(() => {});   // 失敗は保存の側で拾う
    }, true);

    // 保存メニューの「Google ドライブ」：名前を決めて保存する窓を出す（12-15 Rayan様「名前とか、上書きかとか決められん」）
    const saveItem = document.getElementById('btn-save-drive-menu');
    if (saveItem) saveItem.addEventListener('click', () => {
        const menu = document.getElementById('save-dropdown-menu');
        if (menu) menu.classList.remove('show');
        if (!currentBackground) { alert('まずは画像かPDFを新規作成で開いてください。'); return; }
        openSave(window.takeSource ? window.takeSource() : undefined);
    });
    async function runSave(mode) {
        const name = nameInput.value.trim();
        if (mode === 'new' && !name) { nameInput.focus(); return; }
        const source = saveSource;
        close();
        if (!tokenValid()) requestToken().catch(() => {});   // 押した操作の中で始める（後では窓を出せない）
        const loading = document.getElementById('loading-overlay');
        if (loading) { showProgress('Google ドライブに保存中', 0); creep(0.05); loading.style.display = 'flex'; }
        await new Promise(r => setTimeout(r, 30));   // 画面を出してから重い処理に入る
        try {
            const blob = new Blob([JSON.stringify(buildProjectData())], { type: 'application/json' });
            const r = await saveBlob(blob, { mode, name, folder: mode === 'new' ? saveFolder : null });
            if (r !== 'cancel') window.track('save_document', { method: 'amk', source, drive: 1, overwrite: r === 'overwrite' ? 1 : 0 });
        } catch (err) { explain(err); }
        finally { hideProgress(); if (loading) loading.style.display = 'none'; }
    }

    // --- ドライブから開く（窓） ---------------------------------------------------------
    const overlay = document.createElement('div');
    overlay.id = 'drive-overlay';
    overlay.className = 'overlay';
    overlay.innerHTML =
        '<div id="drive-card" role="dialog" aria-modal="true" aria-labelledby="drive-title">' +
          '<button class="btn btn-icon btn-ghost" id="drive-close" title="閉じる" aria-label="閉じる"><span class="material-symbols-outlined">close</span></button>' +
          '<h2 id="drive-title">Google ドライブ</h2>' +
          '<div class="drive-step" data-step="save">' +
            '<div class="drive-label">名前</div>' +
            '<div class="drive-name-row"><input type="text" id="drive-name" autocomplete="off" spellcheck="false"><span>.amk</span></div>' +
            '<div class="drive-label">保存先</div>' +
            '<div class="drive-folder-row"><span class="material-symbols-outlined">folder</span><span id="drive-folder"></span>' +
              '<button type="button" id="drive-folder-change">変更</button></div>' +
            '<div class="drive-foot">' +
              '<button type="button" class="btn" id="drive-cancel">キャンセル</button>' +
              '<button type="button" class="btn" id="drive-save-new">新しく保存</button>' +
              '<button type="button" class="btn btn-primary" id="drive-save-ow">上書き保存</button>' +
            '</div>' +
          '</div>' +
          '<p class="drive-lead">同じ Google アカウントなら、別の端末でも続きを開けます。</p>' +
          '<div class="drive-step" data-step="out">' +
            '<button type="button" class="drive-login" id="drive-login"><span class="drive-g" aria-hidden="true"></span>Google でログイン</button>' +
          '</div>' +
          '<div class="drive-step" data-step="in">' +
            '<div class="drive-who"><span class="material-symbols-outlined">account_circle</span><span id="drive-email"></span>' +
              '<button type="button" class="link-quiet" id="drive-logout">ログアウト</button></div>' +
            '<div class="drive-label">保存したデータ</div>' +
            '<ul id="drive-list"></ul>' +
            '<p id="drive-empty">まだありません。保存メニューの「Google ドライブ」から保存できます。</p>' +
          '</div>' +
          '<p class="drive-note">このサイトのサーバーには保存しません。<a href="/privacy/" target="_blank" rel="noopener">プライバシーポリシー</a></p>' +
        '</div>';
    document.body.appendChild(overlay);
    const listEl = overlay.querySelector('#drive-list');
    const nameInput = overlay.querySelector('#drive-name');
    const btnNew = overlay.querySelector('#drive-save-new');
    const btnOw = overlay.querySelector('#drive-save-ow');
    const titleEl = overlay.querySelector('#drive-title');
    const leadEl = overlay.querySelector('.drive-lead');
    let saveSource;
    let saveFolder = null;   // 選んだ保存先 { id, name }。null は「暗記マスキング」フォルダ（既定）
    const folderLabel = overlay.querySelector('#drive-folder');
    const folderBtn = overlay.querySelector('#drive-folder-change');
    function showFolder() {
        folderLabel.textContent = saveFolder ? saveFolder.name : FOLDER_NAME;
    }
    if (!API_KEY) folderBtn.remove();

    // --- 保存する場所を選ぶ（Google の Picker）。選んだフォルダには drive.file のままで書ける ---
    let pickerReady = null;
    function loadPicker() {
        if (pickerReady) return pickerReady;
        pickerReady = new Promise((resolve, reject) => {
            const sc = document.createElement('script');
            sc.src = 'https://apis.google.com/js/api.js';
            sc.onload = () => window.gapi.load('picker', { callback: resolve, onerror: reject });
            sc.onerror = reject;
            document.head.appendChild(sc);
        }).catch(err => { pickerReady = null; throw Object.assign(err instanceof Error ? err : new Error('picker'), { code: 'gis' }); });
        return pickerReady;
    }
    if (API_KEY) folderBtn.addEventListener('click', async () => {
        try {
            const token = await requestToken();
            await loadPicker();
            const P = window.google.picker;
            const view = new P.DocsView(P.ViewId.FOLDERS)
                .setIncludeFolders(true)
                .setSelectFolderEnabled(true)
                .setMimeTypes('application/vnd.google-apps.folder')
                .setParent('root');
            overlay.style.display = 'none';   // Google の画面を前に出す（この窓の方が上に重なるため）
            const picker = new P.PickerBuilder()
                .setAppId(APP_ID)
                .setDeveloperKey(API_KEY)
                .setOAuthToken(token)
                .setLocale('ja')
                .setTitle('保存する場所を選ぶ')
                .addView(view)
                .setCallback((d) => {
                    const act = d[P.Response.ACTION];
                    if (act === P.Action.PICKED) {
                        const f = d[P.Response.DOCUMENTS][0];
                        saveFolder = { id: f[P.Document.ID], name: f[P.Document.NAME] };
                        showFolder();
                    }
                    if (act === P.Action.PICKED || act === P.Action.CANCEL) {
                        overlay.style.display = 'flex';
                        nameInput.focus();
                    }
                })
                .build();
            picker.setVisible(true);
        } catch (err) { overlay.style.display = 'flex'; explain(err); }
    });
    const emptyEl = overlay.querySelector('#drive-empty');

    const showStep = (step) => overlay.querySelectorAll('.drive-step').forEach(s => { s.style.display = s.dataset.step === step ? 'block' : 'none'; });
    const fmt = (iso) => {
        const d = new Date(iso);
        const now = new Date();
        const hm = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
        if (d.toDateString() === now.toDateString()) return `今日 ${hm}`;
        return (d.getFullYear() === now.getFullYear() ? '' : `${d.getFullYear()}/`) + `${d.getMonth() + 1}/${d.getDate()} ${hm}`;
    };

    async function refresh() {
        showStep('in');
        overlay.querySelector('#drive-email').textContent = account && account.email ? account.email : '';
        listEl.innerHTML = '<li class="drive-wait">読み込み中...</li>';
        emptyEl.style.display = 'none';
        try {
            const [files] = await Promise.all([listFiles(), account && account.email ? null : whoAmI()]);
            overlay.querySelector('#drive-email').textContent = account ? account.email : '';
            listEl.innerHTML = '';
            emptyEl.style.display = files.length ? 'none' : 'block';
            files.forEach(f => {
                const li = document.createElement('li');
                li.dataset.id = f.id;
                li.innerHTML = '<span class="material-symbols-outlined">data_object</span><span class="drive-name"></span><span class="drive-time"></span>';
                li.querySelector('.drive-name').textContent = f.name.replace(/\.amk$/i, '');
                li.querySelector('.drive-time').textContent = fmt(f.modifiedTime);
                if (link && link.id === f.id) li.classList.add('is-current');
                li.tabIndex = 0;
                listEl.appendChild(li);
            });
        } catch (err) {
            listEl.innerHTML = '';
            if (err.code === 'auth' || err.code === 'popup' || err.code === 'denied' || err.code === 'scope') { showStep('out'); if (err.code === 'scope') explain(err); return; }
            explain(err);
            close();
        }
    }

    // 保存の窓。今の紙がドライブのファイルなら「上書き保存」と「新しく保存」、そうでなければ「保存」だけ
    function openSave(source) {
        saveSource = source;
        titleEl.textContent = 'Google ドライブに保存';
        leadEl.style.display = 'none';
        showStep('save');
        nameInput.value = link ? link.name.replace(/\.amk$/i, '') : window.currentFileName;
        saveFolder = null;   // 新しく保存する場所は、毎回「暗記マスキング」フォルダから
        showFolder();
        btnOw.style.display = link ? '' : 'none';
        btnOw.textContent = '上書き';
        btnOw.title = link ? `「${link.name}」に上書きします（保存先と名前は変わりません）` : '';
        btnNew.textContent = link ? '新規保存' : '保存';
        btnNew.classList.toggle('btn-primary', !link);
        overlay.style.display = 'flex';
        // 上書きの時は名前を変えないので、名前を触ったら新しく保存の方を目立たせる
        if (link) btnOw.focus(); else { nameInput.focus(); nameInput.select(); }
        // ログインがまだならここで始める（押した操作の中なので窓を出せる）
        if (!tokenValid()) requestToken().catch(() => {});
    }
    btnNew.addEventListener('click', () => runSave('new'));
    btnOw.addEventListener('click', () => runSave('overwrite'));
    overlay.querySelector('#drive-cancel').addEventListener('click', () => close());
    nameInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); runSave(link && nameInput.value.trim() === link.name.replace(/\.amk$/i, '') ? 'overwrite' : 'new'); }
    });

    function open() {
        titleEl.textContent = 'Google ドライブ';
        leadEl.style.display = '';
        overlay.style.display = 'flex';
        if (tokenValid()) { refresh(); return; }
        if (!account) { showStep('out'); return; }
        // 前にログインしたことがあれば、そのままログインを始める（押した操作の中なので窓を出せる）
        showStep('in');
        listEl.innerHTML = '<li class="drive-wait">ログイン中...</li>';
        emptyEl.style.display = 'none';
        requestToken().then(refresh, (err) => { showStep('out'); if (err.code === 'scope' || err.code === 'gis') explain(err); });
    }
    function close() { overlay.style.display = 'none'; }

    const btn = document.getElementById('btn-drive');
    if (btn) btn.addEventListener('click', open);
    overlay.querySelector('#drive-close').addEventListener('click', close);
    overlay.addEventListener('pointerdown', (e) => { if (e.target === overlay) close(); });
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && overlay.style.display === 'flex') { e.stopPropagation(); close(); }
    }, true);
    overlay.querySelector('#drive-login').addEventListener('click', () => {
        requestToken().then(refresh, explain);
    });
    overlay.querySelector('#drive-logout').addEventListener('click', () => {
        const t = tok && tok.token;
        forgetToken();
        account = null; writeJSON(localStorage, LS_ACCOUNT, null);
        folderCache = null;
        setLink(null);
        // このサイトへの許可も取り消す（共用のパソコンで、次の人が開けないように）
        try { if (t && window.google) window.google.accounts.oauth2.revoke(t, () => {}); } catch (_) {}
        showStep('out');
    });

    async function openFile(id) {
        const loading = document.getElementById('loading-overlay');
        close();
        try {
            if (loading) { showProgress('Google ドライブから読み込み中', 0); creep(0.04); loading.style.display = 'flex'; }
            const m = await meta(id);
            const text = await download(id, m.size);
            hideProgress();
            setLoadingDetail('データを復元中...');
            const data = JSON.parse(text);
            window.setCurrentFileName(m.name.replace(/\.amk$/i, ''));
            await applyProjectData(data);
            if (window.forgetOpenHandle) window.forgetOpenHandle();   // パソコンのファイルへは上書きしない
            setLink({ id: m.id, name: m.name, modifiedTime: m.modifiedTime });
            if (window.markDocClean) window.markDocClean();
            await persistBackground();
            scheduleAutosave();
            window.track('open_document', { method: 'drive' });
        } catch (err) {
            if (err instanceof SyntaxError) alert('このファイルを読み込めませんでした。壊れている可能性があります。');
            else explain(err);
        } finally {
            hideProgress();
            if (loading) loading.style.display = 'none';
        }
    }
    // 今の作業に保存していない所があれば、開く前に訊く（新規作成と同じ窓・89-newdoc.js）
    function pick(id) {
        close();
        if (window.askBeforeLeaving && currentBackground) window.askBeforeLeaving(() => openFile(id), '別の作業を開く前に、今の作業を保存しますか？');
        else openFile(id);
    }
    listEl.addEventListener('click', (e) => {
        const li = e.target.closest('li[data-id]');
        if (li) pick(li.dataset.id);
    });
    listEl.addEventListener('keydown', (e) => {
        const li = e.target.closest('li[data-id]');
        if (li && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); pick(li.dataset.id); }
    });
})();
