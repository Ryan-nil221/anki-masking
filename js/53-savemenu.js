// ===== 53-savemenu.js : 保存メニューの下の段（保存先の切り替えと、形を選んで新しく保存）（12-15 ラヤンさん） =====
// 上の段（開いているファイル・上書き保存・名前を付けて保存）は 51-overwrite.js。
// 下の段は、保存先（このパソコン／Google ドライブ）と形（作業データ・PDF（編集用）・PDF／画像）を選んで、
// いつも新しいファイルに保存する。パソコンなら保存先を選ぶ画面、ドライブなら名前とフォルダの窓（52-drive.js）。
// 作業データと PDF（編集用）は、保存したファイルがそのまま上書きの相手（開いているファイル）になる。
(() => {
    const LS_PLACE = 'ankimasking.savePlace';
    const placeRows = () => document.querySelectorAll('.save-place');
    const driveReady = () => typeof window.driveSaveNew === 'function' && placeRows().length > 0;

    let place = 'pc';
    try { place = localStorage.getItem(LS_PLACE) === 'drive' ? 'drive' : 'pc'; } catch (_) {}
    if (window.driveLinked && window.driveLinked()) place = 'drive';
    else if (window.canSaveAs && window.canSaveAs()) place = 'pc';

    // 保存先を選ぶ画面が無い端末（スマホなど）は「この端末」と書く
    if (typeof window.showSaveFilePicker !== 'function') {
        placeRows().forEach(row => { const b = row.querySelector('button[data-place="pc"]'); if (b) b.lastChild.textContent = 'この端末'; });
    }
    function setPlace(p, remember) {
        place = p === 'drive' && driveReady() ? 'drive' : 'pc';
        if (remember) { try { localStorage.setItem(LS_PLACE, place); } catch (_) {} }
        placeRows().forEach(row => row.querySelectorAll('button[data-place]').forEach(b => {
            const on = b.dataset.place === place;
            b.classList.toggle('is-on', on);
            b.setAttribute('aria-pressed', on ? 'true' : 'false');
        }));
        document.querySelectorAll('small[data-pc][data-drive]').forEach(el => { el.textContent = el.dataset[place]; });
    }
    // 開いているファイルが変わったら、そのファイルのある側に合わせる（51-overwrite.js から呼ぶ）
    window.syncSavePlace = (p) => { if (p) setPlace(p, false); };
    setPlace(place, false);

    placeRows().forEach(row => row.addEventListener('click', (e) => {
        e.stopPropagation();   // メニューを閉じない
        const b = e.target.closest('button[data-place]');
        if (b) setPlace(b.dataset.place, true);
    }));

    // --- 形ごとの中身を作る ---------------------------------------------------------
    // PDF（編集用）と PDF／画像は、保存の本体（30-history.js・70-export.js）がダウンロードのリンクを押して出すので、
    // その時だけリンクを横取りして中身を受け取る（89-newdoc.js と同じやり方）
    async function captureDownload(fn) {
        let got = null, gotName = null;
        const grab = (a) => { if (!got) { gotName = a.download; got = fetch(a.href).then(r => r.blob()); } };
        const A = HTMLAnchorElement.prototype;
        const origClick = A.click, hadOwnDispatch = Object.prototype.hasOwnProperty.call(A, 'dispatchEvent'), origDispatch = A.dispatchEvent;
        A.click = function () { if (this.download && this.href) { grab(this); return; } return origClick.apply(this, arguments); };
        A.dispatchEvent = function (ev) { if (ev && ev.type === 'click' && this.download && this.href) { grab(this); return false; } return origDispatch.apply(this, arguments); };
        window.__saveToDownload = true;   // 開いているファイルへの上書きやドライブへの保存はしない（51・52）
        try { await fn(); }
        finally { window.__saveToDownload = false; A.click = origClick; if (hadOwnDispatch) A.dispatchEvent = origDispatch; else delete A.dispatchEvent; }
        return got ? { blob: await got, name: gotName } : null;
    }
    async function produce(kind) {
        if (kind === 'amk') {
            const loading = document.getElementById('loading-overlay');
            setLoadingDetail('プロジェクトを保存中...');
            if (loading) loading.style.display = 'flex';
            await new Promise(r => setTimeout(r, 30));   // 画面を出してから重い処理に入る
            try { return { blob: new Blob([JSON.stringify(buildProjectData())], { type: 'application/json' }), name: `${window.currentFileName}.amk` }; }
            finally { if (loading) loading.style.display = 'none'; }
        }
        return captureDownload(kind === 'pdf' ? () => exportEditablePdf() : () => runNativeExport());
    }
    // ドライブへの保存（52-drive.js）が使う
    window.produceSaveBlob = async (kind) => { const r = await produce(kind); return r && r.blob; };

    // --- パソコンに新しく保存する ---------------------------------------------------
    const pickerType = (kind) => {
        if (kind === 'amk') return { description: '作業データ', accept: { 'application/octet-stream': ['.amk'] } };
        if (kind === 'pdf' || currentBackground.type === 'pdf') return { description: 'PDF', accept: { 'application/pdf': ['.pdf'] } };
        return { description: '画像', accept: { 'image/png': ['.png'] } };
    };
    const suggested = (kind) => {
        const base = window.currentFileName;
        if (kind === 'amk') return `${base}.amk`;
        if (kind === 'pdf') return `${base}_編集用.pdf`;
        return currentBackground.type === 'pdf' ? `${base}_マスキング.pdf` : `${base}_マスキング.png`;
    };
    const methodOf = (kind) => kind === 'amk' ? 'amk' : kind === 'pdf' ? 'editable_pdf' : 'export';
    async function saveToPc(kind, name) {
        // 保存先を選ぶ画面は、押した瞬間に出す（中身を作り終えてからでは、押した操作の扱いが切れて出せない）
        if (typeof window.showSaveFilePicker === 'function' && window.isSecureContext) {
            let pick;
            try { pick = window.showSaveFilePicker({ suggestedName: name || suggested(kind), types: [pickerType(kind)] }); }
            catch (err) { console.error(err); pick = null; }
            if (pick) {
                let h;
                try { h = await pick; }
                catch (err) { if (err && err.name === 'AbortError') return; console.error(err); h = null; }
                if (h) {
                    const r = await produce(kind);
                    if (!r) return;
                    try { const w = await h.createWritable(); await w.write(r.blob); await w.close(); }
                    catch (err) { console.error(err); alert('保存できませんでした。別の場所を選んで、もう一度お試しください。'); return; }
                    if (kind !== 'export') window.adoptSavedHandle(h, kind);   // 次からはこのファイルへ上書き保存
                    if (window.saveToast) window.saveToast(`「${h.name}」に保存しました`);
                    window.track('save_document', { method: methodOf(kind), source: 'menu' });
                    return;
                }
            }
        }
        // 保存先を選ぶ画面が無いブラウザ（iPhone・Firefox など）はダウンロードで出す。上書きの相手は変えない
        window.__saveToDownload = true;
        try {
            if (kind === 'amk') {
                const r = await produce('amk');
                const url = URL.createObjectURL(r.blob);
                const a = document.createElement('a');
                a.download = name || r.name; a.href = url; a.click();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
                window.track('save_document', { method: 'amk', source: 'menu' });
            } else if (name) {
                const r = await produce(kind);
                if (!r) return;
                const url = URL.createObjectURL(r.blob);
                const a = document.createElement('a');
                a.download = name; a.href = url; a.click();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
            } else if (kind === 'pdf') await exportEditablePdf();
            else await runNativeExport();
        } finally { window.__saveToDownload = false; }
    }
    // 名前を付けて保存の窓で「このパソコン」を選んだ時（52-drive.js）。押した操作の中で呼ぶこと
    window.saveToPcNamed = (kind, name) => { saveToPc(kind, name).catch(err => { console.error(err); alert('保存エラーが発生しました。'); }); };

    // --- 形の行 ---------------------------------------------------------------------
    const KINDS = { 'btn-save-kind-amk': 'amk', 'btn-save-kind-pdf': 'pdf', 'btn-save-kind-export': 'export' };
    Object.keys(KINDS).forEach(id => {
        const el = document.getElementById(id);
        if (!el) return;
        el.addEventListener('click', () => {
            const menu = document.getElementById('save-dropdown-menu');
            if (menu) menu.classList.remove('show');
            if (!currentBackground) { alert('まずは画像かPDFを新規作成で開いてください。'); return; }
            const kind = KINDS[id];
            if (place === 'drive' && driveReady()) window.driveSaveNew(kind);
            else saveToPc(kind).catch(err => { console.error(err); alert('保存エラーが発生しました。'); });
        });
    });
})();
