// ===== 00-base.js : 起動時の変数・ヘッダーのメニュー・狭い画面(compact-ui) =====
// app.js を分割したもの。素のスクリプトなので変数は全ファイルで共有される。
// index.html の読み込み順を変えると壊れる。

        // --- 変数定義・初期設定 ---
        const btnSaveMenu = document.getElementById('btn-save-menu');
        const saveDropdownMenu = document.getElementById('save-dropdown-menu');
        
        window.currentFileName = "暗記マスキング";
        window.isMasksHidden = false;

        // Google アナリティクスへ印を送る。gtag が読み込めていない環境（広告ブロック等）でも
        // 本体の動きを止めないよう、必ず握り潰す。ここ以外から gtag を直接呼ばないこと。
        window.track = function(name, params) {
            try { if (typeof gtag === 'function') gtag('event', name, params || {}); }
            catch (_) { /* 計測の失敗で操作を止めない */ }
        };

        // ボタン経路とキー経路を計測で分けるための印。キーのハンドラは
        // ボタンを click() で押しているので、ボタン側だけでは区別が付かない。
        // click() の直前に markKeySource() を呼び、ボタン側で takeSource() を読む。
        let keySourceAt = 0;
        const nowMs = () => (window.performance && performance.now ? performance.now() : Date.now());
        window.markKeySource = function() { keySourceAt = nowMs(); };
        window.takeSource = function() {
            const t = keySourceAt;
            keySourceAt = 0;
            return (nowMs() - t < 300) ? 'keyboard' : 'button';
        };

        // 続けて起きる操作（矢印キーで動かす・拡大縮小）は、押すたびではなく
        // 止まってから1回だけ送る。中身（params）が同じものを1まとまりとする。
        const bursts = {};
        window.trackBurst = function(name, params, ms) {
            const key = name + ':' + JSON.stringify(params || {});
            clearTimeout(bursts[key]);
            bursts[key] = setTimeout(() => { delete bursts[key]; window.track(name, params); }, ms || 600);
        };

        // 編集中のファイル名。名前を変えたらヘッダーの表示も一緒に直す
        // （読み込み・復元の経路が3つあるので、代入は必ずここを通す）。
        window.setCurrentFileName = function(name) {
            window.currentFileName = name || window.currentFileName;
            const el = document.getElementById('current-file-name-text');
            if (el) el.innerText = window.currentFileName;
            const box = document.getElementById('current-file-name');
            if (box) box.title = `編集中: ${window.currentFileName}`;
        };
        
        let currentTextDirection = 'horizontal-tb'; 
        
        btnSaveMenu.addEventListener('click', (e) => {
            e.stopPropagation();
            saveDropdownMenu.classList.toggle('show');
            // 画面の左の外へはみ出す時は、はみ出す分だけ右へ寄せる（12-15 iPhone の縦で頭が切れていた・Rayan様）
            saveDropdownMenu.style.right = '';
            if (saveDropdownMenu.classList.contains('show')) {
                const over = 8 - saveDropdownMenu.getBoundingClientRect().left;
                if (over > 0) saveDropdownMenu.style.right = (-over) + 'px';
            }
        });
        
        document.addEventListener('click', () => {
            saveDropdownMenu.classList.remove('show');
        });

        // --- 狭い画面（compact-ui）のUI集約 ---------------------------------
        // 画面が狭い時だけ body に compact-ui を付ける。CSS側の畳み込みと、
        // 「プロパティ行は設定ボタンで開く」挙動の両方がこのフラグを見る。
        const compactMQRaw = window.matchMedia('(max-width: 640px), (orientation: landscape) and (max-height: 500px)');
        // スマホで PC と同じ並びを縮めて出す時（index.html の頭で phone-desktop を付ける・11-15 Rayan様）は、
        // 幅が 640 を切っても狭い画面用に畳まない
        const compactMQ = {
            get matches() { return !document.documentElement.classList.contains('phone-desktop') && compactMQRaw.matches; },
            addEventListener(t, f) {
                compactMQRaw.addEventListener ? compactMQRaw.addEventListener(t, f) : compactMQRaw.addListener(f);
                window.addEventListener('phonedesktopchange', f);   // 縦横を変えた時
            },
        };
        window.isCompactUI = () => compactMQ.matches;
        // プロパティ行（色・太さ・大きさ）はツールを選んだ時点で開き、
        // 同じツールをもう一度クリックすると閉じる（Rayan様の指示・08-07）。
        // 専用の設定ボタンは廃止（08-06）。起動直後だけは閉じておく。
        let propsOpen = false;
        const applyCompactUI = () => {
            document.body.classList.toggle('compact-ui', compactMQ.matches);
            if (window.__toolbarReady) updateToolbar();
            if (window.updateToolsHeightVar) window.updateToolsHeightVar();
        };
        if (typeof compactMQ.addEventListener === 'function') compactMQ.addEventListener('change', applyCompactUI);
        else compactMQ.addListener(applyCompactUI);
        applyCompactUI();

        // まとめたメニューの項目は、隠した本体のボタン/入力を代理で押す（挙動を二重に書かない）
        const headerMenu = document.getElementById('header-dropdown-menu');
        const toolMoreMenu = document.getElementById('tool-more-menu');
        [headerMenu, toolMoreMenu].forEach(menu => {
            if (!menu) return;
            menu.addEventListener('click', (e) => {
                const li = e.target.closest('li[data-proxy]');
                if (!li || li.classList.contains('is-disabled')) return;
                const target = document.getElementById(li.dataset.proxy);
                menu.classList.remove('show');
                if (target && !target.disabled) target.click();
            });
        });
        const wireMenuButton = (btnId, menu) => {
            const btn = document.getElementById(btnId);
            if (!btn || !menu) return;
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const wasOpen = menu.classList.contains('show');
                document.querySelectorAll('.dropdown-menu.show').forEach(m => m.classList.remove('show'));
                if (!wasOpen) menu.classList.add('show');
            });
            document.addEventListener('click', () => menu.classList.remove('show'));
        };
        wireMenuButton('btn-header-menu', headerMenu);
        wireMenuButton('btn-tool-more', toolMoreMenu);

        const setPropsOpen = (open) => {
            if (propsOpen === open) return;
            propsOpen = open;
            if (window.__toolbarReady) updateToolbar();
            if (window.updateToolsHeightVar) window.updateToolsHeightVar();
        };
        window.isPropsOpen = () => propsOpen;
        window.closeProps = () => setPropsOpen(false);
        window.openProps = () => setPropsOpen(true);
        window.toggleProps = () => setPropsOpen(!propsOpen);

        // 紙の上を触ったら設定行を閉じる（Rayan様の指示・09-08）。
        // 浮かぶUI（テキストの帯・色の一覧・探す窓・ページ送り・拡大縮小）の中は対象外。
        // capture で拾うのは、途中で stopPropagation する処理が幾つかあるため。
        // **押した時点で閉じる**（09-08 Rayan様）。元は離した時に見ていたが、線を引くような
        // 長押しの間ずっと開いたままで、手を離してから閉じるのが遅く見えた。
        // 置いてある物を掴んだ時だけは、その物の設定行を出したままにする。押した先で分かる。
        // 閉じるために押しただけ（動かさずに離した）なら、暗記マーカー・ペン・蛍光ペンは何も置かない
        // （11-15 Rayan様。閉じるつもりのクリックでマーカーが置かれ、すぐ取り消されていた）。
        // ドラッグして描いた時は今まで通り置く。テキストはクリックで箱を置くのが本来の操作なので外す。
        // 印だけここで付け、離した時（60-input.js）に動いた量を見て決める。
        window.propsCloseTap = null;
        document.addEventListener('pointerdown', (e) => {
            window.propsCloseTap = null;
            const t = e.target;
            if (!propsOpen || !(t instanceof Element)) return;
            if (!t.closest('#workspace-container') || t.closest('.floating-ui')) return;
            if (t.closest('.canvas-element') || t.closest('.drawing-svg') || t.id === 'multi-sel-box') return;
            setPropsOpen(false);
            if (['mask', 'pen', 'highlight'].includes(currentTool)) window.propsCloseTap = { x: e.clientX, y: e.clientY };
        }, true);

        // CDN(pdf.js)が読み込めなくても他機能（画像モード等）は動くようガード
        if (typeof pdfjsLib !== 'undefined') {
            pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
        } else {
            console.error('pdf.js の読み込みに失敗しました（PDF機能は利用できません）');
        }

        // 解像度のベーススケール。遅延再描画の最大倍率を考慮し、上限を設けます。
        const RENDER_SCALE = Math.min(window.devicePixelRatio || 2, 2.0); 
        
        window.globalZIndex = 10;
        // 写真はいつも一番下に敷く（紙より上・手描きより下）。
        // 上からペンでも文字でも書けるように（09-11 Rayan様）。
        window.IMAGE_Z_INDEX = 1;
        // 黒塗りはいつも一番上（12-15 ラヤンさん「常に黒が上」）。黒塗りだけ重なりの番号に大きな下駄を履かせ、
        // 後から置いた文字・ペン・図形が上に来ないようにする。黒塗りどうしの順はそのまま
        window.MASK_Z_BASE = 100000;
        window.bringToFront = function(element) {
            if (!element) return;
            if (element.classList && element.classList.contains('image-element')) {
                element.style.zIndex = '';   // 重なりは style.css の .image-element に任せる
                return;
            }
            window.globalZIndex++;
            const isMask = element.classList && element.classList.contains('mask');
            element.style.zIndex = isMask ? window.MASK_Z_BASE + window.globalZIndex : window.globalZIndex;
        };
        // 保存した重なりの番号を戻す。前に保存した黒塗りは下駄が無いので足す
        window.applySavedZ = function(el, z) {
            let n = parseInt(z); if (isNaN(n)) return;
            const isMask = el.classList && el.classList.contains('mask');
            const raw = n >= window.MASK_Z_BASE ? n - window.MASK_Z_BASE : n;
            el.style.zIndex = isMask ? window.MASK_Z_BASE + raw : raw;
            if (raw > window.globalZIndex) window.globalZIndex = raw;
        };
        // 書き出しで描く順：黒塗りを最後に（画面と同じく一番上に来るように）
        window.masksLast = function(els) {
            const isM = d => d.type === 'mask' || d.type === 'freehand-mask';
            return els.filter(d => !isM(d)).concat(els.filter(isM));
        };

        const imageInput = document.getElementById('imageInput');
        const projectInput = document.getElementById('projectInput');
        // iPhone・iPad は知らない拡張子（.amk）を受け付ける種類に書くと、そのファイルを
        // 灰色にして選ばせない（10-27 Rayan様。PCで保存した作業データが iPad で開けなかった）。
        // 選ぶ所では絞らず、読む所で .amk と PDF を見分ける。iPad は Mac と名乗るので触れる指の数でも見る。
        if (/iP(hone|ad|od)/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)) {
            projectInput.removeAttribute('accept');
        }
        const uploadedImage = document.getElementById('uploaded-image');
        const pdfContainer = document.getElementById('pdf-container');
        const workspaceContainer = document.getElementById('workspace-container');
        const workspaceWrapper = document.getElementById('workspace-wrapper');
        const workspace = document.getElementById('workspace');
        const drawingBox = document.getElementById('drawing-box');
        const selectionBox = document.getElementById('selection-box');
        const zoomText = document.getElementById('zoom-text');
        const brushCursor = document.getElementById('brush-cursor');
        const textCursor = document.getElementById('text-cursor');
        const loadingOverlay = document.getElementById('loading-overlay');
        // 読み込み中オーバーレイの補足行。要素の並び順ではなくidで指す
        function setLoadingDetail(text) {
            const el = document.getElementById('loading-detail');
            if (el) el.innerText = text;
        }

        const pdfSidebar = document.getElementById('pdf-sidebar');
        const btnToggleSidebar = document.getElementById('btn-toggle-sidebar');
        const pageNavigation = document.getElementById('page-navigation');
        const pageInput = document.getElementById('page-input');
        const pageTotal = document.getElementById('page-total');
        
        const toolRadios = document.querySelectorAll('input[name="currentTool"]');
        const maskTypeRadios = document.querySelectorAll('input[name="maskType"]');
        const shapeTypeRadios = document.querySelectorAll('input[name="shapeType"]');
        const penModeRadios = document.querySelectorAll('input[name="penMode"]'); 

        const textSizeInput = document.getElementById('text-size-input'); 
        const textSpacingInput = document.getElementById('text-spacing-input');   // 文字と文字のすき間（px）
        const lineSpacingInput = document.getElementById('line-spacing-input');   // 行と行のすき間（px・縦書きでは列と列）
        const penWidthSlider = document.getElementById('pen-width-slider'); 
        const penWidthInput = document.getElementById('pen-width-input'); 
        const penOpacityInput = document.getElementById('pen-opacity');

        // 直前のポインターダウンが「選択解除」を伴ったか（マスキングの空きクリック判定に使う）
        let clearedSelectionOnDown = false;
        let pressWasSelectedText = false; // 選択済みテキストの再クリック（離した時に編集へ入る）
        let pressWasUnselected = false;   // 選ばれていない箱を掴んだ（動かして離したら選び直さない）
        // 移動のために掴んだ要素（動かさず離した時に、その1つだけの選択へ絞るのに使う）
        let movePressTarget = null;
        // 手書き線の端をドラッグして拡大・縮小するときの情報
        let freehandScale = null;
        let rotateDrag = null;   // 回すつまみを掴んでいる間（60-input.js）
        let strokeScale = null;

        // マスキング矩形をワンクリックで置いたときの既定サイズ（ワークスペース座標＝ズーム非依存）
        const DEFAULT_MASK_W = 120;
        const DEFAULT_MASK_H = 28;

        const customSwatch = document.getElementById('custom-color-swatch');
        const nativeColorPicker = document.getElementById('native-color-picker');
        const maskRevealToggle = document.getElementById('mask-reveal-toggle');
        const maskRevealIcon = document.getElementById('mask-reveal-icon');

        let currentTool = 'mask'; 
        let action = null; 
        let selectedElements = []; 
        let startRects = []; 
        let currentHandle = null; 
        let startX = 0, startY = 0;
        let startRect = {}; 
        let zoomLevel = 1.0; 
        let zoomTimeout = null; 
        
        window.historyArray = [];
        window.historyIndex = -1;
        let savedSelectionRange = null; 
        
        let penPoints = [];
        let rawPenPoints = []; 
        let totalPdfPages = 0;

        let activeCanvasIndex = null;
        let activeDrawSvg = null;   // 現在描画中のSVGレイヤー
        let liveStrokePath = null;  // ドラッグ中のプレビュー用path
        let selectedStroke = null;  // 選択中のペン線 { svg, index }
        let selectedStrokes = [];   // 範囲選択で選んだペン線の集合 [{ svg, index }]
        let strokesDrag = null;     // 一括移動の最中に控える元の点
        let strokeMoveStart = null; // ペン線ドラッグ開始情報
        
        let tempMaskSvg = null;
        let tempMaskPath = null;
        let tempPathD = "";
        
        let currentDrawingShape = null; 

        window.canvasDrawings = []; 
        let currentBackground = null;

        const toolColors = { text: '#ef4444', highlight: '#ffff00', pen: '#ef4444', shape: '#ef4444' };
        // これから置くテキストの設定（12-27 太郎さん）。左のテキストの設定で変えた時だけ変わり、置いた箱を直しても変わらない。
        // spacing・line は欄に出す数字。size は、自分で決めるまでは紙の大きさから決まる（null）。
        const TEXT_DEF_KEY = 'ankimasking.textDefaults';
        const textDef = { size: null, autoSize: 20, spacing: 5, line: 5, align: 'left', dir: 'horizontal-tb', bold: false, underline: false, strikeThrough: false };
        try {
            const d = JSON.parse(localStorage.getItem(TEXT_DEF_KEY) || '{}'), num = (v, a, b) => typeof v === 'number' && v >= a && v <= b;
            if (num(d.size, 10, 999)) textDef.size = d.size;
            if (num(d.spacing, 0, 35)) textDef.spacing = d.spacing;
            if (num(d.line, 0, 20)) textDef.line = d.line;
            if (['left', 'center', 'right'].includes(d.align)) textDef.align = d.align;
            if (['horizontal-tb', 'vertical-rl'].includes(d.dir)) textDef.dir = d.dir;
            ['bold', 'underline', 'strikeThrough'].forEach(k => { textDef[k] = d[k] === true; });
            if (/^#[0-9a-f]{6}$/i.test(d.color || '')) toolColors.text = d.color;
        } catch (_) {}
        const textDefSize = () => textDef.size || textDef.autoSize;
        const saveTextDef = () => { try { const { autoSize, ...d } = textDef; localStorage.setItem(TEXT_DEF_KEY, JSON.stringify({ ...d, color: toolColors.text })); } catch (_) {} };
        // テキストの道具を選んでいる間、左の設定は「これから置く箱」のもの。置いてある箱には触らない
        const editingTextDef = () => currentTool === 'text';
        
        // 【改修】図形のデフォルトの太さを2pxに変更
        const toolWidths = { pen: 15, eraser: 30, mask: 15, shape: 2, highlight: 20 };

        // ハイライトの形状モード（四角形 / 手書き）
        function currentHighlightType() {
            const r = document.querySelector('input[name="highlightType"]:checked');
            return r ? r.value : 'rect';
        }

        // 下部ツールバーの実際の高さを CSS 変数に流す。
        // 狭い画面では学習モードボタンとズームUIをこの高さのぶん上へ逃がし、重なりを防ぐ。
        (function trackToolsHeight() {
            const tools = document.getElementById('floating-tools-container');
            const bottomRight = document.getElementById('floating-bottom-right');
            const apply = () => {
                if (tools) {
                    const h = Math.round(tools.getBoundingClientRect().height);
                    if (h > 0) document.documentElement.style.setProperty('--tools-h', h + 'px');
                }
                if (bottomRight) {
                    const h = Math.round(bottomRight.getBoundingClientRect().height);
                    if (h > 0) document.documentElement.style.setProperty('--br-h', h + 'px');
                }
                // ツールバーとズームUIが横方向で重なるなら段積みにする。
                // 横位置は段積みしても変わらないので、この判定は行ったり来たりしない。
                const sw = document.querySelector('.tool-switch');
                if (sw && bottomRight) {
                    const t = sw.getBoundingClientRect();
                    const b = bottomRight.getBoundingClientRect();
                    if (t.width > 0 && b.width > 0) {
                        document.body.classList.toggle('bottom-stacked', t.right + 12 > b.left);
                    }
                }

                // --- ここから下は「ツールバーが左に縦置き」の時だけの位置合わせ ---
                const wide = !document.body.classList.contains('compact-ui');
                const outer = document.getElementById('workspace-outer');
                const props = document.getElementById('floating-properties');
                const eye = document.getElementById('btn-focus-mode');

                // 設定行の縦中央を、今選んでいるツールのアイコンに合わせる（Rayan様の指示・08-06）。
                // 画面の上下からはみ出す時は、はみ出さない位置まで寄せて止める。
                if (props) {
                    const active = document.querySelector('.tool-switch input[name="currentTool"]:checked');
                    const label = active ? document.querySelector('.tool-switch label[for="' + active.id + '"]') : null;
                    const open = wide && props.style.display !== 'none' && label && outer && tools;
                    if (open) {
                        const lr = label.getBoundingClientRect();
                        const half = props.getBoundingClientRect().height / 2;
                        const or = outer.getBoundingClientRect();
                        const cr = tools.getBoundingClientRect();
                        let cy = lr.top + lr.height / 2;
                        const lo = or.top + 12 + half, hi = or.bottom - 12 - half;
                        if (hi >= lo) cy = Math.min(Math.max(cy, lo), hi);
                        props.style.setProperty('--props-top', Math.round(cy - cr.top) + 'px');
                    } else {
                        props.style.removeProperty('--props-top');
                    }
                }

                // 学習モード（目玉）は、ページ一覧ボタン・ツールバーと同じ縦の軸に乗せる。
                // ただし画面が低いと縦バーの下端が目玉の高さまで下りてきて重なる。
                // その時だけ、縦バーの右隣へ逃がす（重なって押せなくなるよりはまし）。
                if (eye) {
                    if (wide && sw && outer) {
                        const t = sw.getBoundingClientRect();
                        const o = outer.getBoundingClientRect();
                        if (t.width > 0) {
                            const gap = (o.bottom - t.bottom) - 30 - eye.offsetHeight; // 縦バーの下端と目玉の隙間
                            const cx = gap >= 10
                                ? t.left - o.left + t.width / 2        // 同じ軸に乗せる（既定）
                                : t.right - o.left + 12 + eye.offsetWidth / 2; // 右へ逃がす（低い画面）
                            eye.style.setProperty('--rail-cx', Math.round(cx) + 'px');
                        }
                    } else {
                        eye.style.removeProperty('--rail-cx');
                    }
                }
            };
            apply();
            if (typeof ResizeObserver === 'function') {
                const ro = new ResizeObserver(apply);
                if (tools) ro.observe(tools);
                if (bottomRight) ro.observe(bottomRight);
                // 設定行そのものも見る。選択の中身でどの項目が出るかが変わり、
                // 高さが変わると「アイコンの真横」がずれる（位置を動かすだけなので堂々巡りはしない）
                const propsEl = document.getElementById('floating-properties');
                if (propsEl) ro.observe(propsEl);
                // 作業領域そのものも見る。ページ一覧を開くと幅が縮んでツールバーと
                // ズームUIが重なるが、UI自身の大きさは変わらないので気づけなかった。
                const outer = document.getElementById('workspace-outer');
                if (outer) ro.observe(outer);
            }
            window.addEventListener('resize', apply);
            window.updateToolsHeightVar = apply;
        })();

        // タップでめくった暗記マーカーを全て元に戻す（モードや一括表示を切り替える時に呼ぶ）
        function clearRevealedMasks() {
            document.querySelectorAll('.mask.revealed').forEach(el => el.classList.remove('revealed'));
            if (window.maskFlag) window.maskFlag.hide();
        }
        window.clearRevealedMasks = clearRevealedMasks;

        document.getElementById('btn-focus-mode').addEventListener('click', function() {
            clearRevealedMasks(); // めくった状態を持ち越さない
            // 学習モードの出入りで上の帯がたたまれても、紙が画面の上で動かないようにする（12-15 ラヤンさん）。
            // 入る時：紙が上へずれた分だけ送りを戻し、戻しきれない分（一番上にいる時）は紙の上に余白を足す。
            // 出る時：足した余白を外し、紙が下へずれた分だけ送りを進める
            const wsWrap = document.getElementById('workspace-wrapper');
            const wsEl = document.getElementById('workspace');
            const topBefore = wsEl.getBoundingClientRect().top;
            const entering = !document.body.classList.contains('focus-mode');
            // 足した余白は紙のまわりの余白（marginTop）に上乗せしてあるので、出る時はその分だけ引く
            if (!entering && wsWrap.dataset.focusPad) {
                wsWrap.style.marginTop = Math.max(0, (parseFloat(wsWrap.style.marginTop) || 0) - parseFloat(wsWrap.dataset.focusPad)) + 'px';
                delete wsWrap.dataset.focusPad;
            }
            document.body.classList.toggle('focus-mode');
            {
                const d = wsEl.getBoundingClientRect().top - topBefore;   // 入る時は負（上へずれた）、出る時は正
                if (entering && d < 0) {
                    const need = -d, canScroll = Math.min(need, workspaceContainer.scrollTop);
                    workspaceContainer.scrollTop -= canScroll;
                    const pad = need - canScroll;
                    if (pad > 0.5) {
                        wsWrap.style.marginTop = ((parseFloat(wsWrap.style.marginTop) || 0) + pad) + 'px';
                        wsWrap.dataset.focusPad = pad;
                    }
                } else if (!entering && d !== 0) {
                    workspaceContainer.scrollTop += d;
                }
            }
            const icon = this.querySelector('.material-symbols-outlined');
            window.track('focus_mode', { state: document.body.classList.contains('focus-mode') ? 'on' : 'off' });
            if (document.body.classList.contains('focus-mode')) {
                icon.innerText = 'visibility_off';
                this.title = '学習モードを終了';
                window.deselectCurrent(); // 選択を解除して閲覧専用に
            } else {
                icon.innerText = 'visibility';
                this.title = '学習モード（閲覧のみ）';
            }
        });
        
        // 「使い方」を開いた回数。ヘッダーのボタンと、狭い画面のメニューの両方。
        // どちらも素のリンクなので、計測のためだけにここで拾う。
        document.querySelectorAll('a[href="/guide/"]').forEach(a => {
            a.addEventListener('click', () => {
                window.track('open_guide', { source: a.id === 'btn-guide' ? 'header' : 'menu' });
            });
        });

        function setMasksHidden(hidden) {
            window.isMasksHidden = hidden;
            clearRevealedMasks(); // 一括表示に戻した時、めくった分だけ消えたままにしない
            workspaceContainer.classList.toggle('masks-hidden', hidden);
            // 書き出しなど別の場所から切り替わった時も、スイッチの見た目を合わせる
            if (maskRevealToggle) maskRevealToggle.checked = !hidden;
            if (maskRevealIcon) maskRevealIcon.innerText = hidden ? 'toggle_off' : 'toggle_on';
        }
        if (maskRevealToggle) {
            maskRevealToggle.addEventListener('change', () => {
                window.track('toggle_masks', { state: maskRevealToggle.checked ? 'shown' : 'hidden' });
                setMasksHidden(!maskRevealToggle.checked);
            });
        }

        function hexToRgba(hex, alpha) {
            const r = parseInt(hex.slice(1, 3), 16); const g = parseInt(hex.slice(3, 5), 16); const b = parseInt(hex.slice(5, 7), 16);
            return `rgba(${r}, ${g}, ${b}, ${alpha})`;
        }
        // 既存の色（#hex / rgb / rgba）の色相を保ったまま不透明度(alpha)だけ差し替える
        function setAlpha(color, alpha) {
            if (!color) return `rgba(0, 0, 0, ${alpha})`;
            color = color.trim();
            if (/^#[0-9a-f]{6}$/i.test(color)) return hexToRgba(color, alpha);
            if (/^#[0-9a-f]{3}$/i.test(color)) { const h = color.slice(1); return hexToRgba('#' + h[0]+h[0] + h[1]+h[1] + h[2]+h[2], alpha); }
            const m = color.match(/rgba?\(([^)]+)\)/i);
            if (m) { const p = m[1].split(',').map(s => s.trim()); return `rgba(${p[0]}, ${p[1]}, ${p[2]}, ${alpha})`; }
            return color;
        }
        // 履歴の残量に応じて undo/redo ボタンの有効・無効を切り替える
        function updateHistoryButtons() {
            const u = document.getElementById('btn-undo');
            const r = document.getElementById('btn-redo');
            if (u) u.disabled = !(window.historyIndex > 0);
            if (r) r.disabled = !(window.historyIndex < window.historyArray.length - 1);
        }
        window.updateHistoryButtons = updateHistoryButtons;

        document.addEventListener('contextmenu', function(e) {
            if (!e.target.closest('#workspace-container')) return;
            if (e.target.tagName.toLowerCase() === 'span' || e.target.closest('.textLayer')) return;
            // 背景の文字を選んでいる間は、コピーなどの既定のメニューを出す。
            // シフトを離すと文字の層が当たり判定を失い、押した先が紙になるため、
            // 選んだ状態そのもので判断する。
            if (pdfTextSelected) return;
            e.preventDefault();
        });

        // 進行中の操作(action)を安全に畳む。pointercancel と、ウィンドウの
        // フォーカス喪失(blur)の両方から呼ぶ。blur を拾わないと、ブラウザ窓の外で
        // ポインタを離した時に pointerup が届かず、状態機械が固まっていた（08-02 修正）。
        // discard＝描きかけのペンの線を残さずに捨てる（2本指の操作に移る時）
        function abortCurrentAction(discard) {
            if (!action) return;
            clearLiveErase();
            if (action === 'draw_pen' && activeDrawSvg && discard === true) {
                if (liveStrokePath && liveStrokePath.parentNode) liveStrokePath.parentNode.removeChild(liveStrokePath);
            } else if (action === 'draw_pen' && activeDrawSvg) {
                if (liveStrokePath && liveStrokePath.parentNode) liveStrokePath.parentNode.removeChild(liveStrokePath);
                if (activeCanvasIndex != null) {
                    const idx = parseInt(activeCanvasIndex);
                    const actualTool = document.querySelector('input[name="penMode"]:checked').value;
                    commitPenStroke(idx, actualTool);
                    renderStrokesToSVG(activeDrawSvg, window.canvasDrawings[idx]);
                }
                window.saveState();
            } else if ((action === 'draw_freehand_mask' || action === 'draw_freehand_highlight') && tempMaskSvg) {
                tempMaskSvg.remove();
            } else if (action === 'draw_shape' && currentDrawingShape) {
                currentDrawingShape.remove();
            } else if (action === 'pan') {
                workspaceContainer.classList.remove('panning');
            }
            // どの action でも共通で転がっている一時状態を確実に戻す
            if (liveStrokePath && liveStrokePath.parentNode) liveStrokePath.parentNode.removeChild(liveStrokePath);
            drawingBox.style.display = 'none'; drawingBox.style.backgroundColor = '';
            if (typeof selectionBox !== 'undefined' && selectionBox) selectionBox.style.display = 'none';
            action = null; penPoints = []; rawPenPoints = []; startRects = []; strokesDrag = null;
            movePressTarget = null; pressWasSelectedText = false; pressWasUnselected = false;
            freehandScale = null; strokeScale = null; strokeMoveStart = null;
            activeCanvasIndex = null; activeDrawSvg = null;
            liveStrokePath = null; tempMaskSvg = null; tempMaskPath = null; currentDrawingShape = null;
        }
        // ウィンドウのフォーカスが外れたら、触っている指の記録も捨てる（固着防止）
        window.addEventListener('blur', function () {
            if (typeof activeTouches !== 'undefined') {
                activeTouches.clear(); touchGesture = null; touchGestureActive = false;
                focusTapMask = null; focusTapStart = null;
            }
        });
        document.addEventListener('pointercancel', abortCurrentAction);
        window.addEventListener('blur', abortCurrentAction);

        document.addEventListener('selectionchange', () => {
            const sel = window.getSelection(); 
            const singleSelected = selectedElements[0];
            if (sel.rangeCount > 0 && singleSelected && singleSelected.contains(sel.anchorNode)) {
                savedSelectionRange = sel.getRangeAt(0).cloneRange(); 
            }
        });

        document.addEventListener('keydown', function(e) {
            if ((e.key === 'Delete' || e.key === 'Backspace') && (selectedElements.length > 0 || selectedStroke || selectedStrokes.length)) {
                if (!e.target.classList.contains('text-content') && e.target.tagName.toLowerCase() !== 'input') {
                    window.track('delete', { source: 'keyboard' });
                    if (selectedStroke) { deleteSelectedStroke(); }
                    else {
                        let changed = false;
                        if (selectedElements.length) { selectedElements.forEach(el => el.remove()); changed = true; }
                        if (selectedStrokes.length) { deleteMultiStrokes(); changed = true; }
                        window.deselectCurrent();
                        if (changed) window.saveState();
                    }
                    e.preventDefault();
                }
            }
            const isTyping = e.target.tagName.toLowerCase() === 'input' || e.target.tagName.toLowerCase() === 'textarea' || e.target.isContentEditable || e.target.classList.contains('text-content');
            if (!isTyping) {
                const cmdOrCtrl = e.metaKey || e.ctrlKey;
                if (cmdOrCtrl) {
                    if (e.key.toLowerCase() === 'z') {
                        e.preventDefault();
                        window.markKeySource();
                        if (e.shiftKey) { document.getElementById('btn-redo').click(); } 
                        else { document.getElementById('btn-undo').click(); }
                    } else if (e.key.toLowerCase() === 'y') {
                        e.preventDefault(); window.markKeySource(); document.getElementById('btn-redo').click();
                    }
                }
            }
        });

