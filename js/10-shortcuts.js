// ===== 10-shortcuts.js : 一時パン・シフトでの文字選択・キーボードショートカット・ツールバー =====
// app.js を分割したもの。素のスクリプトなので変数は全ファイルで共有される。
// index.html の読み込み順を変えると壊れる。

        // --- スペース押しでの一時パン（全ツール共通） ---
        let spaceHeld = false;
        function setSpaceHeld(on) {
            if (spaceHeld === on) return;
            spaceHeld = on;
            workspaceContainer.classList.toggle('pan-ready', on);
            if (on) { brushCursor.style.display = 'none'; textCursor.style.display = 'none'; }
        }
        document.addEventListener('keydown', function(e) {
            if (e.code !== 'Space' || e.repeat) return;
            const t = e.target;
            const tag = (t && t.tagName || '').toLowerCase();
            // 入力欄やボタン等にフォーカスがある間は、スペース本来の動作を邪魔しない
            if (tag === 'input' || tag === 'textarea' || tag === 'button' || tag === 'select' || t.isContentEditable) return;
            e.preventDefault(); // スペースでのページスクロールを抑止
            setSpaceHeld(true);
        });
        document.addEventListener('keyup', function(e) {
            if (e.code === 'Space') setSpaceHeld(false);
        });
        // フォーカスが外れたらキーアップを取り逃すので解除しておく
        window.addEventListener('blur', () => setSpaceHeld(false));

        // --- シフト押しで背景（PDF）の文字選択を一時的に有効化（マウスツール時）。
        //     複数選択の修飾キーは Ctrl（⌘）（08-02 Rayan様の指示で元に戻した）。 ---
        let shiftHeld = false;
        // 背景PDFの文字を選んだ状態が生きているか。Shift を離した瞬間に
        // user-select:none へ戻すとブラウザが選択を捨てるので、選択がある間は保つ。
        let pdfTextSelected = false;
        function setShiftHeld(on) {
            if (shiftHeld === on) return;
            shiftHeld = on;
            workspaceContainer.classList.toggle('text-select-on', on);
        }
        function updatePdfTextSelected() {
            const sel = window.getSelection();
            let live = false;
            if (sel && !sel.isCollapsed && sel.rangeCount) {
                const node = sel.anchorNode;
                const el = node && (node.nodeType === 1 ? node : node.parentElement);
                live = !!(el && el.closest && el.closest('.textLayer'));
            }
            if (live === pdfTextSelected) return;
            pdfTextSelected = live;
            workspaceContainer.classList.toggle('pdf-text-selected', live);
        }
        document.addEventListener('selectionchange', updatePdfTextSelected);

        // --- 文字の外から押し始めた時の文字選択 ---
        // ブラウザは押した点に文字が無いと選択を始めない。そのため行の左右の余白や
        // 行と行の間から押し始めると、押下が下の紙（canvas）に落ちて何も選べなかった。
        // その場合だけ、一番近い文字の位置を自分で求めて選択を始め、引いた先まで伸ばす。
        let bgTextDrag = null;   // { spans, node, offset }

        // その span の中で、指定の x に一番近い文字の境目を返す
        function caretOffsetInSpan(span, x) {
            const node = span.firstChild;
            const len = node.length;
            const probe = document.createRange();
            let best = 0, bestD = Infinity;
            for (let i = 0; i <= len; i++) {
                probe.setStart(node, i); probe.setEnd(node, i);
                const r = probe.getBoundingClientRect();
                const d = Math.abs(r.left - x);
                if (d < bestD) { bestD = d; best = i; }
            }
            return { node, offset: best };
        }
        // 画面座標に一番近い文字の位置。縦のずれは重く見る（隣の行へ飛ばないように）
        function nearestCaret(spans, x, y) {
            let best = null, bestD = Infinity;
            for (const s of spans) {
                const r = s.getBoundingClientRect();
                if (!r.width || !r.height) continue;
                const dx = x < r.left ? r.left - x : (x > r.right ? x - r.right : 0);
                const dy = y < r.top ? r.top - y : (y > r.bottom ? y - r.bottom : 0);
                const d = dx + dy * 4;
                if (d < bestD) { bestD = d; best = s; }
            }
            return best ? caretOffsetInSpan(best, x) : null;
        }
        // 文字の上から押した時は今まで通りブラウザに任せる。外から押した時だけ引き受ける
        function beginBgTextSelect(e) {
            // 押すたびに選び直す。畳んでおかないと、シフトを押しながらの押下が
            // 前の選択の「拡張」と受け取られ、離れた所を押した時に間が全部選ばれてしまう。
            const prev = window.getSelection();
            if (prev && prev.rangeCount) prev.removeAllRanges();
            if (e.target.closest && e.target.closest('.textLayer')) return false;
            const page = e.target.closest && e.target.closest('.pdf-page');
            const layer = page && page.querySelector('.textLayer');
            if (!layer) return false;
            const spans = Array.from(layer.querySelectorAll('span'))
                .filter(s => s.firstChild && s.firstChild.nodeType === 3 && s.firstChild.length);
            if (!spans.length) return false;
            const c = nearestCaret(spans, e.clientX, e.clientY);
            if (!c) return false;
            const sel = window.getSelection();
            sel.removeAllRanges();
            const r = document.createRange();
            r.setStart(c.node, c.offset); r.setEnd(c.node, c.offset);
            sel.addRange(r);
            bgTextDrag = { spans, node: c.node, offset: c.offset };
            e.preventDefault();   // ブラウザ既定の選択に任せず、こちらで伸ばす
            return true;
        }
        function moveBgTextSelect(e) {
            if (!bgTextDrag) return false;
            const c = nearestCaret(bgTextDrag.spans, e.clientX, e.clientY);
            if (c) {
                const sel = window.getSelection();
                sel.setBaseAndExtent(bgTextDrag.node, bgTextDrag.offset, c.node, c.offset);
            }
            e.preventDefault();
            return true;
        }
        function endBgTextSelect() {
            if (!bgTextDrag) return false;
            bgTextDrag = null;
            updatePdfTextSelected();
            return true;
        }

        document.addEventListener('keydown', (e) => { if (e.key === 'Shift') setShiftHeld(true); });
        document.addEventListener('keyup', (e) => { if (e.key === 'Shift') setShiftHeld(false); });
        window.addEventListener('blur', () => setShiftHeld(false));

        // 説明は黒い吹き出しだけで出す（10-22 Rayan様）。title のままだとブラウザも白い枠で同じ文を出し、
        // 2つ重なる。黒い吹き出しが出るものだけ、title を data-tip へ移す（読み上げ用に aria-label も付ける）。
        // 後から title を書き換える所（学習モードの切り替え等）も、見張って同じように移す。
        const TIP_SEL = '[title]:not(iframe)';   // 説明は全部 look.js の吹き出し1種類で出す（12-27）
        const moveTip = (el) => {
            const t = el.getAttribute('title');
            if (t === null) return;
            el.dataset.tip = t;
            if (!el.hasAttribute('aria-label') || el.dataset.tipAria) { el.setAttribute('aria-label', t); el.dataset.tipAria = '1'; }
            el.removeAttribute('title');
        };
        document.querySelectorAll(TIP_SEL).forEach(moveTip);
        new MutationObserver((list) => {
            for (const m of list) {
                if (m.type === 'attributes') { if (m.target.matches && m.target.matches(TIP_SEL)) moveTip(m.target); }
                else m.addedNodes.forEach(n => {
                    if (n.nodeType !== 1) return;
                    if (n.matches(TIP_SEL)) moveTip(n);
                    n.querySelectorAll && n.querySelectorAll(TIP_SEL).forEach(moveTip);
                });
            }
        }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['title'] });

        // 説明（黒い吹き出し）の消し忘れ対策。押した拍子に画面が動くと、カーソルが離れても
        // :hover が外れず吹き出しが残ることがある。押した時点で消し、実際に離れた時に戻す。
        document.addEventListener('pointerdown', (e) => {
            const t = e.target.closest && e.target.closest('[data-tip]');
            if (t) t.classList.add('no-tip');
        }, true);
        document.addEventListener('pointerout', (e) => {
            const t = e.target.closest && e.target.closest('.no-tip');
            if (!t) return;
            if (e.relatedTarget && t.contains(e.relatedTarget)) return; // 中の要素へ移っただけ
            t.classList.remove('no-tip');
        }, true);
        window.addEventListener('blur', () => {
            document.querySelectorAll('.no-tip').forEach(el => el.classList.remove('no-tip'));
        });

        // ワークスペースを触ったら、ツールバーの入力欄からフォーカスを外す
        // （入力欄にフォーカスが残っていると Delete や Ctrl+C が効かないため）
        workspaceContainer.addEventListener('pointerdown', () => {
            const a = document.activeElement;
            if (a && ['input', 'select', 'button'].includes(a.tagName.toLowerCase())) a.blur();
        }, true);

        // 中ボタンのオートスクロール（丸いスクロールアイコン）を抑止
        workspaceContainer.addEventListener('mousedown', (e) => { if (e.button === 1) e.preventDefault(); });
        workspaceContainer.addEventListener('auxclick', (e) => { if (e.button === 1) e.preventDefault(); });

        // --- ツール切替・Esc・複製・微調整・保存のショートカット ---
        function selectToolByName(name) {
            const radio = document.getElementById('tool-' + name);
            if (radio) { radio.checked = true; radio.dispatchEvent(new Event('change')); }
        }
        // 道具の切り替えは数字だけ（10-22 Rayan様。文字のキーは外した）
        const TOOL_HOTKEYS = { '1':'select','2':'mask','3':'highlight','4':'text','5':'shape','6':'pen' };

        function duplicateSelection() {
            const source = window.takeSource();
            if (selectedStroke || selectedElements.length) window.track('duplicate', { source });
            if (selectedStroke) { duplicateSelectedStroke(); return; }
            if (!selectedElements.length) return;
            // 貼り付けと同じく、複製もカーソル位置に置く（選択範囲の左上をカーソルに合わせる）
            let dx = 12, dy = 12;
            if (lastMouseWs) {
                const minX = Math.min(...selectedElements.map(el => parseFloat(el.style.left || 0)));
                const minY = Math.min(...selectedElements.map(el => parseFloat(el.style.top || 0)));
                dx = lastMouseWs.x - minX;
                dy = lastMouseWs.y - minY;
            }
            const clones = [];
            selectedElements.forEach(el => {
                const clone = el.cloneNode(true);
                clone.classList.remove('selected');
                clone.style.left = (parseFloat(el.style.left || 0) + dx) + 'px';
                clone.style.top = (parseFloat(el.style.top || 0) + dy) + 'px';
                workspace.appendChild(clone);
                window.bringToFront(clone);
                clones.push(clone);
            });
            window.remapGroups(clones);
            alignPastedToCursor(clones);
            window.deselectCurrent();
            selectedElements = clones;
            clones.forEach(c => c.classList.add('selected'));
            updateToolbar();   // 写しを選んだ状態をゴミ箱などのボタンに映す
            window.saveState();
        }

        // 内部クリップボード（Ctrl+C / Ctrl+V）
        let internalClipboard = [];
        let pasteCount = 0;
        let clipboardStroke = null; // コピーしたペン線 { svg, cmd }
        // カーソルの現在位置（ワークスペース座標）。ペースト先に使う。
        let lastMouseWs = null;
        workspaceContainer.addEventListener('pointermove', (e) => {
            const rect = workspace.getBoundingClientRect();
            lastMouseWs = {
                x: (e.clientX - rect.left) / zoomLevel,
                y: (e.clientY - rect.top) / zoomLevel
            };
        });
        function copySelection() {
            // ペン線が選ばれている場合はその線をコピー
            if (selectedStroke) {
                const cmd = currentStrokeCmd();
                if (!cmd) return;
                clipboardStroke = { svg: selectedStroke.svg, cmd: JSON.parse(JSON.stringify(cmd)) };
                internalClipboard = [];
                pasteCount = 0;
                return;
            }
            if (!selectedElements.length) return;
            internalClipboard = selectedElements.map(el => el.cloneNode(true));
            internalClipboard.forEach(c => c.classList.remove('selected'));
            clipboardStroke = null;
            pasteCount = 0;
        }
        function hasClipboard() {
            return internalClipboard.length > 0 || !!clipboardStroke;
        }
        function cutSelection() {
            if (!selectedStroke && !selectedElements.length) return;
            copySelection();
            if (selectedStroke) { deleteSelectedStroke(); return; }
            selectedElements.forEach(el => el.remove());
            window.deselectCurrent();
            window.saveState();
        }
        function pasteStroke() {
            const svg = (clipboardStroke.svg && clipboardStroke.svg.isConnected)
                ? clipboardStroke.svg
                : workspace.querySelector('.drawing-svg');
            if (!svg) return;
            const idx = parseInt(svg.dataset.canvasIndex);
            if (!window.canvasDrawings[idx]) window.canvasDrawings[idx] = [];
            const copy = JSON.parse(JSON.stringify(clipboardStroke.cmd));
            let dx, dy;
            if (lastMouseWs && copy.points.length) {
                // 線の左上をカーソル位置に合わせる
                const minX = Math.min(...copy.points.map(p => p.x));
                const minY = Math.min(...copy.points.map(p => p.y));
                dx = lastMouseWs.x - minX;
                dy = lastMouseWs.y - minY;
            } else {
                pasteCount++;
                dx = dy = 12 * pasteCount;
            }
            placeStroke(copy, copy, p => ({ x: p.x + dx, y: p.y + dy }));
            window.canvasDrawings[idx].push(copy);
            window.deselectCurrent();
            selectedStroke = { svg, index: window.canvasDrawings[idx].length - 1 };
            renderStrokesToSVG(svg, window.canvasDrawings[idx]);
            showStrokeHighlight();
            updateToolbar();
            window.saveState();
        }
        function pasteClipboard() {
            if (clipboardStroke || internalClipboard.length) window.track('paste_items', { source: 'keyboard' });
            if (clipboardStroke) { pasteStroke(); return; }
            if (!internalClipboard.length) return;
            let dx, dy;
            if (lastMouseWs) {
                // 選択範囲の左上をカーソル位置に合わせ、相対配置を保つ
                const minX = Math.min(...internalClipboard.map(t => parseFloat(t.style.left || 0)));
                const minY = Math.min(...internalClipboard.map(t => parseFloat(t.style.top || 0)));
                dx = lastMouseWs.x - minX;
                dy = lastMouseWs.y - minY;
            } else {
                pasteCount++;
                dx = dy = 12 * pasteCount;
            }
            const clones = [];
            internalClipboard.forEach(tpl => {
                const clone = tpl.cloneNode(true);
                clone.classList.remove('selected');
                clone.style.left = (parseFloat(tpl.style.left || 0) + dx) + 'px';
                clone.style.top = (parseFloat(tpl.style.top || 0) + dy) + 'px';
                workspace.appendChild(clone);
                window.bringToFront(clone);
                clones.push(clone);
            });
            window.remapGroups(clones);
            alignPastedToCursor(clones);
            window.deselectCurrent();
            selectedElements = clones;
            clones.forEach(c => c.classList.add('selected'));
            updateToolbar();
            window.saveState();
        }
        // テキスト箱が含まれていれば、テキストツールでの新規作成と同じく
        // 「文字の左下（キャレット）」をカーソルに合わせる。DOM に入れてからでないと測れない。
        // 複数の時は、一番下にあるテキスト箱を基準にし、他は相対のまま一緒に動かす
        // （Rayan様の指示・08-15。カーソルがまとまりの左下に来て、貼ったものは上に出る）。
        // テキストが1つも無い時は、まとまりの左上のままにする。
        function alignPastedToCursor(els) {
            if (!lastMouseWs || !els.length) return;
            const texts = els.filter(e => e.classList.contains('text-wrapper'));
            if (!texts.length) return;
            // 下にあるものを優先し、同じくらいの高さなら左のものを選ぶ
            const anchor = texts.reduce((a, b) => {
                const ay = parseFloat(a.style.top || 0), by = parseFloat(b.style.top || 0);
                if (Math.abs(ay - by) > 1) return ay > by ? a : b;
                return parseFloat(a.style.left || 0) <= parseFloat(b.style.left || 0) ? a : b;
            });
            const cur = measureTextBottomLeftWs(anchor);
            const dx = lastMouseWs.x - cur.x, dy = lastMouseWs.y - cur.y;
            els.forEach(el => {
                el.style.left = (parseFloat(el.style.left || 0) + dx) + 'px';
                el.style.top = (parseFloat(el.style.top || 0) + dy) + 'px';
            });
        }

        // アプリ内でコピーした印。OS クリップボードにこの型を書き込んでおき、
        // 貼り付け時に「直前のコピーはアプリ内だった」と判別する。
        // text/plain は空にする（文字入力中に貼っても何も入らないようにするため）。
        const CLIP_TYPE = 'text/x-ankimasking';
        function markClipboard(dt) {
            try { dt.setData(CLIP_TYPE, '1'); } catch (_) {}
            dt.setData('text/plain', '');
        }
        function isOwnClipboard(dt) {
            const types = Array.from(dt.types || []);
            if (types.includes(CLIP_TYPE)) return true;
            // 独自の型が残らないブラウザ向けの保険：
            // 画像が無く、text/plain も空なら、直前のコピーはこのアプリのものとみなす
            return !types.includes('Files') && !dt.getData('text/plain');
        }
        function isTypingTarget(t) {
            if (!t || !t.tagName) return false;
            const n = t.tagName.toLowerCase();
            return n === 'input' || n === 'textarea' || t.isContentEditable ||
                   (t.classList && t.classList.contains('text-content'));
        }
        document.addEventListener('copy', (e) => {
            if (isTypingTarget(e.target)) return;
            if (!selectedElements.length && !selectedStroke) return;
            window.track('copy', { source: 'keyboard' });
            copySelection();
            markClipboard(e.clipboardData);
            e.preventDefault();
        });
        document.addEventListener('cut', (e) => {
            if (isTypingTarget(e.target)) return;
            if (!selectedElements.length && !selectedStroke) return;
            window.track('cut', { source: 'keyboard' });
            cutSelection();
            markClipboard(e.clipboardData);
            e.preventDefault();
        });

        let nudgeSaveTimer = null;
        function nudgeSelection(dx, dy) {
            if (!selectedElements.length) return;
            selectedElements.forEach(el => {
                el.style.left = (parseFloat(el.style.left || 0) + dx) + 'px';
                el.style.top = (parseFloat(el.style.top || 0) + dy) + 'px';
            });
            clearTimeout(nudgeSaveTimer);
            nudgeSaveTimer = setTimeout(() => window.saveState(), 400);
        }

        document.addEventListener('keydown', function(e) {
            const isTyping = e.target.tagName.toLowerCase() === 'input' || e.target.tagName.toLowerCase() === 'textarea' || e.target.isContentEditable || e.target.classList.contains('text-content');
            const cmdOrCtrl = e.metaKey || e.ctrlKey;

            // Ctrl+Shift+S = 名前を付けて保存（ファイルを開いている時だけ。パソコンでもドライブでも・51-overwrite.js）
            if (cmdOrCtrl && e.shiftKey && e.key.toLowerCase() === 's' && window.hasOpenFile && window.hasOpenFile()) {
                e.preventDefault();
                document.getElementById('btn-save-as-menu').click();
                return;
            }
            // Ctrl+S = 開いているファイルがあれば上書き保存、無ければ保存メニューの「作業データ」と同じ（ブラウザのページ保存を抑止）
            if (cmdOrCtrl && e.key.toLowerCase() === 's') {
                e.preventDefault();
                window.markKeySource();
                const open = window.hasOpenFile && window.hasOpenFile();
                document.getElementById(open ? 'btn-overwrite-save' : 'btn-save-kind-amk').click();
                return;
            }
            // 文字入力中の Esc は「編集を終えて箱を選んだ状態」に戻す（一般的なテキストボックスと同じ）
            // ただし IME 変換中（未確定）の Esc は変換の取り消しに使うので、箱は閉じない（e.isComposing / keyCode 229）
            if (e.key === 'Escape' && !e.isComposing && e.keyCode !== 229 && e.target.classList && e.target.classList.contains('text-content')) {
                e.preventDefault();
                const wrapper = e.target.closest('.text-wrapper');
                e.target.blur(); // 空なら blur 側で箱ごと消える
                if (wrapper && wrapper.isConnected) {
                    window.deselectCurrent();
                    selectedElements = [wrapper];
                    wrapper.classList.add('selected');
                    updateToolbar();
                }
                return;
            }

            if (isTyping) return;

            if (cmdOrCtrl && e.key.toLowerCase() === 'd') { e.preventDefault(); window.markKeySource(); duplicateSelection(); return; }
            // Ctrl+C / Ctrl+X / Ctrl+V はいずれも preventDefault せず、既定の copy/cut/paste
            // イベントに委ねる。ここで潰すと OS クリップボードが書き換わらず、前にコピーした
            // 画像が残り続けて貼り付け時にそちらが優先されてしまう。
            if (cmdOrCtrl && (e.key.toLowerCase() === 'c' || e.key.toLowerCase() === 'x')) return;
            if (cmdOrCtrl) return; // 他のCtrl系(Z/Y)は既存ハンドラに委譲

            if (e.key === 'Escape') {
                // 何か選択中なら、まず選択を解除するだけ。
                // 選択が無い状態でもう一度押すとマウスツールへ戻る。
                const hadSelection = selectedElements.length > 0 || !!selectedStroke;
                window.deselectCurrent();
                drawingBox.style.display = 'none'; drawingBox.style.backgroundColor = ''; selectionBox.style.display = 'none';
                clearLiveErase();
                if (liveStrokePath && liveStrokePath.parentNode) liveStrokePath.parentNode.removeChild(liveStrokePath);
                action = null; liveStrokePath = null; freehandScale = null; strokeScale = null;
                window.track('escape', { source: 'keyboard', state: hadSelection ? 'deselect' : (currentTool === 'select' ? 'none' : 'to_select_tool') });
                if (!hadSelection) window.returnToSelectTool();
                return;
            }

            if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key) && (selectedElements.length || selectedStroke)) {
                e.preventDefault();
                const step = e.shiftKey ? 10 : 1;
                let dx = 0, dy = 0;
                if (e.key === 'ArrowUp') dy = -step; else if (e.key === 'ArrowDown') dy = step;
                else if (e.key === 'ArrowLeft') dx = -step; else dx = step;
                if (selectedStroke) nudgeSelectedStroke(dx, dy); else nudgeSelection(dx, dy);
                window.trackBurst('nudge', { source: 'keyboard', state: e.shiftKey ? 'big' : 'small' });
                return;
            }

            const t = TOOL_HOTKEYS[e.key.toLowerCase()];
            if (t) selectToolByName(t);
        });

        // 自分の外枠を掴んで編集を抜けた時だけ、空でも箱を残す（移動できるように）
        let preserveEmptyWrapper = null;
        // テキスト編集の確定を委譲で一括処理（複製・貼り付けで作った箱にも効く）
        workspace.addEventListener('focusout', (e) => {
            const tc = e.target.closest && e.target.closest('.text-content');
            if (!tc) return;
            const wrapper = tc.closest('.text-wrapper');
            // 帯や設定の小窓へ移った時も消さない（09-08 Rayan様の報告）。
            // 置いてすぐ大きさを決めようとすると、空のまま箱が消えていた。
            const toFloating = !!(e.relatedTarget && e.relatedTarget.closest
                && e.relatedTarget.closest('.floating-ui'));
            if (tc.innerText.trim() === '') {
                // 外枠を掴んだ時は消さない。それ以外（空きクリック等）の空箱は消す。
                if (wrapper && wrapper !== preserveEmptyWrapper && !toFloating) wrapper.remove();
            }
            else window.saveState();
            // 編集を抜けた後の後始末は、選択の付け替えが済んでから見る。
            setTimeout(() => {
                const a = document.activeElement;
                if (a && a.classList && a.classList.contains('text-content')) return; // 別の箱の編集へ移った
                // 別の要素を選び直していたら、それは残す（クリックした箱への選択移動）。
                // 何も選んでいない時だけ、ツールに関わらず後始末する。
                if (selectedElements.length === 0 && !selectedStroke) { window.deselectCurrent(); updateToolbar(); }
            }, 0);
        });

        // 押した場所にいちばん近い位置へ文字カーソルを置く。取れなければ末尾。
        function placeCaretFromPoint(tc, clientX, clientY) {
            const sel = window.getSelection();
            let range = null;
            if (document.caretRangeFromPoint) {
                range = document.caretRangeFromPoint(clientX, clientY);
            } else if (document.caretPositionFromPoint) {
                const pos = document.caretPositionFromPoint(clientX, clientY);
                if (pos) { range = document.createRange(); range.setStart(pos.offsetNode, pos.offset); }
            }
            if (!range || !tc.contains(range.startContainer)) {
                range = document.createRange();
                range.selectNodeContents(tc);
                range.collapse(false); // 末尾
            } else {
                range.collapse(true);
            }
            sel.removeAllRanges(); sel.addRange(range);
            tc.focus();
        }

        // ダブルクリックでテキスト編集に入る
        workspace.addEventListener('dblclick', (e) => {
            if (document.body.classList.contains('focus-mode')) return;
            if (currentTool !== 'select' && currentTool !== 'text') return; // 選択・テキストツールで編集に入れる
            const wrapper = e.target.closest('.text-wrapper');
            if (wrapper) {
                const tc = wrapper.querySelector('.text-content');
                if (tc) {
                    window.deselectCurrent();
                    selectedElements = [wrapper]; wrapper.classList.add('selected');
                    // 押した場所にカーソルを置く（従来は必ず先頭に飛んでいた）
                    placeCaretFromPoint(tc, e.clientX, e.clientY);
                }
            }
        });

        // マスキングは暗記マーカー専用なので色の対象外
        function colorEditableElements() {
            return selectedElements.filter(el =>
                !el.classList.contains('mask-rect') && !el.classList.contains('mask-freehand-wrapper'));
        }
        function selectionHasColor() {
            return !!selectedStroke || colorEditableElements().length > 0;
        }

        // 色は「今のツール」ではなく「選択中の要素の種類」に対して適用する
        function applyColorToSelection(color) {
            let saved = false;
            // ペン線が選択されていれば、その線の色を変更
            if (selectedStroke) {
                const cmd = currentStrokeCmd();
                if (cmd) { cmd.color = color; reRenderStrokeSvg(); window.saveState(); }
                return;
            }
            selectedElements.forEach(selectedElement => {
                if (selectedElement.classList.contains('text-wrapper')) {
                    if (savedSelectionRange && selectedElement.contains(savedSelectionRange.commonAncestorContainer)) {
                        const textContent = selectedElement.querySelector('.text-content');
                        if (textContent) textContent.focus();
                        const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(savedSelectionRange); document.execCommand('foreColor', false, color);
                    } else {
                        selectedElement.style.color = color;
                        const tc = selectedElement.querySelector('.text-content'); if (tc) tc.style.color = color;
                    }
                    saved = true;
                } else if (selectedElement.classList.contains('highlight-freehand-wrapper')) {
                    const p = selectedElement.querySelector('.fh-stroke');
                    if (p) { p.style.stroke = hexToRgba(color, penOpacityInput.value); updateFreehandUI(selectedElement); saved = true; }
                } else if (selectedElement.classList.contains('highlight-box')) {
                    selectedElement.style.backgroundColor = hexToRgba(color, penOpacityInput.value);
                    saved = true;
                } else if (selectedElement.classList.contains('shape-element')) {
                    const shapeNode = selectedElement.querySelector('svg > *');
                    if (shapeNode) {
                        shapeNode.setAttribute('stroke', color);
                        if (selectedElement.dataset.filled === '1') shapeNode.setAttribute('fill', color);
                        saved = true;
                    }
                }
                // マスキング（暗記マーカー）は色を変えない
            });
            if (saved) window.saveState();
        }

        // 太さも「今のツール」ではなく「選択中のもの」に適用する
        // 太さを変えられる選択物か（ペン線・手書きマスク・手書きハイライト・図形）
        function widthEditableElements() {
            return selectedElements.filter(el =>
                el.classList.contains('mask-freehand-wrapper') ||
                el.classList.contains('highlight-freehand-wrapper') ||
                el.classList.contains('shape-element'));
        }
        function selectionHasWidth() {
            return !!selectedStroke || widthEditableElements().length > 0;
        }
        // 選択中のものの今の太さ（複数あれば最初のもの）
        function selectionWidthValue() {
            if (selectedStroke) {
                const cmd = currentStrokeCmd();
                return cmd ? parseFloat(cmd.width) : null;
            }
            const el = widthEditableElements()[0];
            if (!el) return null;
            const node = el.classList.contains('shape-element') ? el.querySelector('svg > *') : el.querySelector('.fh-stroke');
            return node ? parseFloat(node.getAttribute('stroke-width')) : null;
        }
        let widthSaveTimer = null;
        function applyWidthToSelection(width) {
            const w = parseFloat(width);
            if (!isFinite(w)) return;
            // ペン・消しゴムの太さは、これから書く分だけに効かせる（ペンのまま貼り付けた線が選ばれている時も）
            if (currentTool === 'pen') {
                if (selectedElements.length > 0 || selectedStroke || selectedStrokes.length) window.deselectCurrent();
                return;
            }
            let changed = false;
            if (selectedStroke) {
                const cmd = currentStrokeCmd();
                if (cmd) { cmd.width = w; reRenderStrokeSvg(); changed = true; }
            } else {
                widthEditableElements().forEach(el => {
                    if (el.classList.contains('shape-element')) {
                        const node = el.querySelector('svg > *');
                        if (node) { node.setAttribute('stroke-width', w); changed = true; }
                        const hit = el.querySelector('.shape-hit');
                        if (hit) hit.setAttribute('stroke-width', shapeHitWidth(w));
                    } else {
                        const p = el.querySelector('.fh-stroke');
                        if (p) { p.setAttribute('stroke-width', w); updateFreehandUI(el); changed = true; }
                    }
                });
            }
            if (!changed) return;
            clearTimeout(widthSaveTimer);
            widthSaveTimer = setTimeout(() => window.saveState(), 400);
        }

        // テキストの書式は「今のツール」ではなく「選択中のテキスト」に対して適用する
        function textEditableElements() {
            return selectedElements.filter(el => el.classList.contains('text-wrapper'));
        }
        function selectionHasText() {
            return textEditableElements().length > 0;
        }

        function applyTextCommand(command) {
            let saved = false;
            selectedElements.forEach(selectedElement => {
                if (selectedElement.classList.contains('text-wrapper')) {
                    const textContent = selectedElement.querySelector('.text-content');
                    const hasRange = savedSelectionRange && !savedSelectionRange.collapsed
                        && selectedElement.contains(savedSelectionRange.commonAncestorContainer);
                    let wholeBox = false;
                    if (hasRange) {
                        // ★修正2: 太字や下線も確実に保存させる
                        if (textContent) textContent.focus(); 

                        const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(savedSelectionRange);
                    } else if (textContent) {
                        // 文字を選んでいない（箱を選んだだけ・カーソルを置いただけ）時は、
                        // 箱の中身すべてにかける（09-08 Rayan様）。
                        // 以前はここで何も起きず、太字・下線・取り消し線が使えなかった。
                        wholeBox = true;
                        textContent.focus();
                        const r = document.createRange();
                        r.selectNodeContents(textContent);
                        const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);
                    }
                    document.execCommand(command, false, null); 
                    if (wholeBox) {
                        // 選び直したのはかけるためだけ。元の「箱を選んだだけ」に戻す。
                        const sel = window.getSelection(); sel.removeAllRanges();
                        savedSelectionRange = null;
                    }
                    saved = true;
                }
            });
            if (saved) window.saveState();
        }

        function updatePaletteUI() {
            if (!['text', 'highlight', 'pen', 'shape'].includes(currentTool)) return;
            const currentColor = toolColors[currentTool];
            let matchedNormal = false;
            document.querySelectorAll('.swatch:not(.custom-swatch)').forEach(swatch => {
                if (swatch.dataset.color === currentColor) { swatch.classList.add('active'); matchedNormal = true; } 
                else { swatch.classList.remove('active'); }
            });
            if (!matchedNormal) { customSwatch.classList.add('active'); customSwatch.style.background = currentColor; } 
            else { customSwatch.classList.remove('active'); customSwatch.style.background = ''; }
        }

        // 色パレットは、対応ツール使用中か、要素が選択されている時に機能する
        function colorPaletteActive() {
            return ['text', 'highlight', 'pen', 'shape'].includes(currentTool) || selectionHasColor();
        }
        document.querySelectorAll('.swatch:not(.custom-swatch)').forEach(swatch => {
            swatch.addEventListener('pointerdown', (e) => {
                e.preventDefault(); if (!colorPaletteActive()) return;
                const newColor = e.target.dataset.color;
                if (['text', 'highlight', 'pen', 'shape'].includes(currentTool)) toolColors[currentTool] = newColor;
                updatePaletteUI();
                if (editingTextDef()) saveTextDef(); else applyColorToSelection(newColor);
            });
        });

        let colorForBox = false;
        customSwatch.addEventListener('click', () => {
            // 箱の上の帯から開いた時は、その箱の色だけを変える
            colorForBox = !!window.__barColor; window.__barColor = false;
            if (!colorPaletteActive()) return;
            nativeColorPicker.value = toolColors[currentTool] || '#ef4444'; nativeColorPicker.click();
        });

        nativeColorPicker.addEventListener('input', (e) => {
            const newColor = e.target.value;
            if (colorForBox) { applyColorToSelection(newColor); return; }
            if (['text', 'highlight', 'pen', 'shape'].includes(currentTool)) toolColors[currentTool] = newColor;
            updatePaletteUI();
            if (editingTextDef()) saveTextDef(); else applyColorToSelection(newColor);
        });

        // 左の設定のボタン。テキストの道具の間は、これから置く箱の設定を変える（12-27）
        const setTextDef = (o) => { Object.assign(textDef, o); saveTextDef(); updateToolbar(); };
        const textCommandFromPanel = (c) => { if (editingTextDef()) setTextDef({ [c]: !textDef[c] }); else applyTextCommand(c); };
        const textAlignFromPanel = (a) => { if (editingTextDef()) setTextDef({ align: a }); else { setTextAlign(a); updateToolbar(); } };
        const textDirFromPanel = (d) => { if (editingTextDef()) setTextDef({ dir: d }); else { setTextDirection(d); updateToolbar(); } };
        document.getElementById('btn-text-bold').addEventListener('pointerdown', (e) => { e.preventDefault(); textCommandFromPanel('bold'); });
        document.getElementById('btn-text-underline').addEventListener('pointerdown', (e) => { e.preventDefault(); textCommandFromPanel('underline'); });
        document.getElementById('btn-text-strike').addEventListener('pointerdown', (e) => { e.preventDefault(); textCommandFromPanel('strikeThrough'); });

        function setTextAlign(align) {
            let saved = false;
            selectedElements.forEach(selectedElement => {
                if (selectedElement.classList.contains('text-wrapper')) {
                    selectedElement.style.textAlign = align;
                    selectedElement.querySelector('.text-content').style.textAlign = align;
                    saved = true;
                }
            });
            if(saved) window.saveState();
        }
        document.getElementById('btn-align-left').addEventListener('pointerdown', (e) => { e.preventDefault(); textAlignFromPanel('left'); });
        document.getElementById('btn-align-center').addEventListener('pointerdown', (e) => { e.preventDefault(); textAlignFromPanel('center'); });
        document.getElementById('btn-align-right').addEventListener('pointerdown', (e) => { e.preventDefault(); textAlignFromPanel('right'); });

        function setTextDirection(dir) {
            let saved = false;
            selectedElements.forEach(selectedElement => {
                if (selectedElement.classList.contains('text-wrapper')) {
                    selectedElement.style.writingMode = dir;
                    selectedElement.querySelector('.text-content').style.writingMode = dir;
                    saved = true;
                }
            });
            if (saved) window.saveState();
        }
        document.getElementById('btn-dir-horiz').addEventListener('pointerdown', (e) => { e.preventDefault(); textDirFromPanel('horizontal-tb'); });
        document.getElementById('btn-dir-vert-rl').addEventListener('pointerdown', (e) => { e.preventDefault(); textDirFromPanel('vertical-rl'); });

        function updateToolbar() {
            const maskType = document.querySelector('input[name="maskType"]:checked') ? document.querySelector('input[name="maskType"]:checked').value : 'rect';
            
            const highlightType = currentHighlightType();

            document.getElementById('prop-mask-type').style.display = (currentTool === 'mask') ? 'flex' : 'none';
            document.getElementById('prop-mask-reveal').style.display = (currentTool === 'mask') ? 'flex' : 'none';
            document.getElementById('prop-highlight-type').style.display = (currentTool === 'highlight') ? 'flex' : 'none';
            document.getElementById('prop-shape-type').style.display = (currentTool === 'shape') ? 'flex' : 'none';
            // 塗りつぶし／線だけ。直線を選んでいる間は塗る所が無いので出さない（11-07 Rayan様）
            const shapeKind = (document.querySelector('input[name="shapeType"]:checked') || {}).value;
            const shapeFilled = (document.querySelector('input[name="shapeFill"]:checked') || {}).value === 'fill';
            document.getElementById('prop-shape-fill').style.display = (currentTool === 'shape' && shapeKind !== 'line') ? 'flex' : 'none';
            const penModeNow = document.querySelector('input[name="penMode"]:checked') ? document.querySelector('input[name="penMode"]:checked').value : 'pen';
            const isErasing = (currentTool === 'pen' && penModeNow === 'eraser');
            const hasSel = selectedElements.length > 0 || !!selectedStroke || selectedStrokes.length > 0;
            document.getElementById('prop-color').style.display = ((['text', 'highlight', 'pen', 'shape'].includes(currentTool) && !isErasing) || selectionHasColor()) ? 'flex' : 'none';
            // テキストの書式は、テキストツール中か、テキストを選んでいる時に出す
            const showTextProps = (currentTool === 'text') || selectionHasText();
            document.getElementById('prop-text-style').style.display = showTextProps ? 'flex' : 'none';
            document.getElementById('prop-text-align').style.display = showTextProps ? 'flex' : 'none';
            document.getElementById('prop-text-direction').style.display = showTextProps ? 'flex' : 'none';
            document.getElementById('prop-text-size').style.display = showTextProps ? 'flex' : 'none';
            document.getElementById('prop-text-spacing').style.display = showTextProps ? 'flex' : 'none';
            document.getElementById('prop-line-spacing').style.display = showTextProps ? 'flex' : 'none';
            // 選択中のテキストの文字サイズと字間を入力欄に映す
            // テキストの道具の間は、選んでいる箱ではなく「これから置く箱」の設定を映す（12-27）
            const selText = editingTextDef() ? null : textEditableElements()[0];
            const textLook = editingTextDef() ? textDef : selText ? { align: selText.style.textAlign || 'left', dir: (selText.style.writingMode || '').startsWith('vertical') ? 'vertical-rl' : 'horizontal-tb' } : {};
            [['btn-text-bold', textLook.bold], ['btn-text-underline', textLook.underline], ['btn-text-strike', textLook.strikeThrough],
             ['btn-align-left', textLook.align === 'left'], ['btn-align-center', textLook.align === 'center'], ['btn-align-right', textLook.align === 'right'],
             ['btn-dir-horiz', textLook.dir === 'horizontal-tb'], ['btn-dir-vert-rl', textLook.dir === 'vertical-rl']].forEach(([id, on]) => {
                const b = document.getElementById(id); b.classList.toggle('is-on', !!on); b.setAttribute('aria-pressed', on ? 'true' : 'false');
            });
            if (editingTextDef()) {
                [[textSizeInput, textDefSize()], [textSpacingInput, textDef.spacing], [lineSpacingInput, textDef.line]].forEach(([i, v]) => { if (document.activeElement !== i) i.value = v; });
            }
            if (selText) {
                const sz = parseInt(selText.style.fontSize);
                if (sz) textSizeInput.value = sz;
                const ls = parseFloat(selText.style.letterSpacing);   // 'normal' なら NaN → 0
                textSpacingInput.value = window.spacingToShown(isNaN(ls) ? 0 : ls);
                lineSpacingInput.value = Math.round(
                    window.lineToShown(parseFloat(selText.dataset.lineSpacing) || 0, window.fontSizeOf(selText)));
            }

            document.getElementById('prop-pen-mode').style.display = (currentTool === 'pen') ? 'flex' : 'none';
            
            const hasWidthSel = selectionHasWidth();
            // 塗りつぶしの図形を置く時は線の太さが要らない
            const shapeNeedsWidth = currentTool === 'shape' && !(shapeFilled && shapeKind !== 'line');
            document.getElementById('prop-pen-width').style.display = (currentTool === 'pen' || shapeNeedsWidth || (currentTool === 'mask' && maskType === 'free') || (currentTool === 'highlight' && highlightType === 'free') || hasWidthSel) ? 'flex' : 'none';
            
            // 濃さスライダーは、ハイライト/ペンツール中に加えて、ハイライト要素を選択中も出す
            const opacitySelectable = selectedElements.some(el => el.classList.contains('highlight-box') || el.classList.contains('highlight-freehand-wrapper'));
            document.getElementById('prop-opacity').style.display = (['highlight', 'pen'].includes(currentTool) || opacitySelectable) ? 'flex' : 'none';
            
            if (['pen', 'mask', 'shape', 'highlight'].includes(currentTool)) {
                if (currentTool === 'pen') {
                    const mode = document.querySelector('input[name="penMode"]:checked').value;
                    penWidthSlider.value = toolWidths[mode];
                    penWidthInput.value = toolWidths[mode];
                } else {
                    penWidthSlider.value = toolWidths[currentTool];
                    penWidthInput.value = toolWidths[currentTool];
                }
            }
            // 選択中のものがあれば、その太さをスライダーに映す
            if (hasWidthSel) {
                const selW = selectionWidthValue();
                if (selW !== null && isFinite(selW)) {
                    penWidthSlider.value = selW;
                    penWidthInput.value = selW;
                }
            }

            const floatingProps = document.getElementById('floating-properties');
            const hasProps = ['text', 'highlight', 'pen', 'mask', 'shape'].includes(currentTool) || hasSel;
            // 常時は出さず、今のツールをもう一度クリックした時だけ出す（作業の邪魔にならないように）
            const showProps = hasProps && !!(window.isPropsOpen && window.isPropsOpen()) && [...document.querySelectorAll('#floating-properties .prop-group')].some(g => g.style.display !== 'none');   // 出す中身が無い時（黒塗りを選んだ時）は空の板を出さない（12-27）
            if(floatingProps) {
                floatingProps.style.display = showProps ? 'flex' : 'none';
            }
            // 区切り線は「実際に見えている先頭」には要らない。
            // 隠れている項目があるので :first-child だけでは足りない。
            if (floatingProps) {
                let first = true;
                floatingProps.querySelectorAll('.prop-group').forEach(g => {
                    const shown = getComputedStyle(g).display !== 'none';
                    g.classList.toggle('is-first', shown && first);
                    if (shown) first = false;
                });
            }
            // 設定行が開いている間は、今のツールのボタンに「開いている」印を付ける
            document.querySelectorAll('.tool-switch label[for^="tool-"]').forEach(l => {
                l.classList.toggle('props-open', showProps && l.htmlFor === 'tool-' + currentTool);
            });

            // 選択が無ければ「複製」「削除」を押せなくする
            const delBtn = document.getElementById('btn-delete'); if (delBtn) delBtn.disabled = !hasSel;
            const dupBtn = document.getElementById('btn-duplicate'); if (dupBtn) dupBtn.disabled = !hasSel;
            // 「…」メニューは隠した本体を代理で押すので、無効状態も写す
            document.querySelectorAll('#tool-more-menu li[data-proxy]').forEach(li => {
                const src = document.getElementById(li.dataset.proxy);
                li.classList.toggle('is-disabled', !!(src && src.disabled));
            });

            updatePaletteUI(); updateBrushCursor();
            // 複数選んだ時に出る枠を、選んだ中身に合わせる（09-08 Rayan様）
            if (window.updateMultiSelBox) window.updateMultiSelBox();
        }

        toolRadios.forEach(radio => {
            radio.addEventListener('change', (e) => {
                if (currentTool !== e.target.value) {
                    window.track('select_tool', { tool: e.target.value, source: e.isTrusted ? 'button' : 'keyboard' });
                }
                currentTool = e.target.value;
                // ツールを選んだら設定行を開く（もう一度そのツールを押すと閉じる・08-07 Rayan様の指示）
                if (window.openProps) window.openProps();
                updateToolbar();
                applyToolClasses();
                // ペンの線の選択も外す。残っていると、太さや色を変えた時にその線まで変わる（12-27 ラヤンさん）
                if (selectedElements.length > 0 || selectedStroke || selectedStrokes.length) window.deselectCurrent();
                if (window.updateToolsHeightVar) window.updateToolsHeightVar();
            });
        });

        // 今選ばれているツールをもう一度クリックしたら、設定行（色・太さ・大きさ）を開閉する。
        // label の click は、ラジオが切り替わる前に来るので currentTool はまだ古い値。
        document.querySelectorAll('.tool-switch label[for]').forEach(label => {
            const radio = document.getElementById(label.htmlFor);
            if (!radio || radio.name !== 'currentTool') return;
            label.addEventListener('click', () => {
                if (radio.value === currentTool && window.toggleProps) window.toggleProps();
            });
        });

        // ツール由来のクラスを貼り直す（スペース押し・シフト押しの一時状態も維持する）
        function applyToolClasses() {
            workspaceContainer.className = '';
            workspaceContainer.classList.add('tool-' + currentTool);
            if (window.isMasksHidden) workspaceContainer.classList.add('masks-hidden');
            if (spaceHeld) workspaceContainer.classList.add('pan-ready');
            if (shiftHeld) workspaceContainer.classList.add('text-select-on');
            if (pdfTextSelected) workspaceContainer.classList.add('pdf-text-selected');
        }

        // 図形を置いた直後にマウスツールへ戻す。直前の要素は選択したままにする
        window.returnToSelectTool = function() {
            if (currentTool === 'select') return;
            const radio = document.getElementById('tool-select');
            if (radio) radio.checked = true;
            currentTool = 'select';
            applyToolClasses();
            updateToolbar();
        };
        maskTypeRadios.forEach(radio => { radio.addEventListener('change', () => { updateToolbar(); }); });
        document.querySelectorAll('input[name="highlightType"]').forEach(radio => { radio.addEventListener('change', () => { updateToolbar(); }); });
        shapeTypeRadios.forEach(radio => { radio.addEventListener('change', () => { updateToolbar(); }); });
        document.querySelectorAll('input[name="shapeFill"]').forEach(radio => { radio.addEventListener('change', () => { updateToolbar(); }); });
        penModeRadios.forEach(radio => { radio.addEventListener('change', (e) => {
            window.track('select_tool', { tool: (e.target.value === 'eraser' ? 'eraser' : 'pen'), source: 'button' });
            if (selectedElements.length > 0 || selectedStroke || selectedStrokes.length) window.deselectCurrent();
            updateToolbar();
        }); });
        
        window.__toolbarReady = true;
        updateToolbar();

        // 太さ変更中に、画面中央へ太さのプレビュー（丸＋数値）を出す
        const widthPreview = document.getElementById('width-preview');
        const widthPreviewDot = document.getElementById('width-preview-dot');
        const widthPreviewLabel = document.getElementById('width-preview-label');
        let widthPreviewTimer = null;
        function showWidthPreview() {
            const w = parseFloat(penWidthInput.value);
            if (!isFinite(w)) return;
            const visualSize = Math.max(2, w * zoomLevel);
            widthPreviewDot.style.width = visualSize + 'px';
            widthPreviewDot.style.height = visualSize + 'px';
            widthPreviewLabel.textContent = (Math.round(w * 10) / 10) + ' px';
            widthPreview.classList.add('visible');
            clearTimeout(widthPreviewTimer);
            widthPreviewTimer = setTimeout(() => { widthPreview.classList.remove('visible'); }, 800);
        }
        function hideWidthPreview() {
            clearTimeout(widthPreviewTimer);
            widthPreview.classList.remove('visible');
        }
        [penWidthSlider, penWidthInput].forEach(el => {
            el.addEventListener('pointerleave', hideWidthPreview);
            el.addEventListener('blur', hideWidthPreview);
        });

        penWidthSlider.addEventListener('input', (e) => {
            penWidthInput.value = e.target.value;
            const activeType = (currentTool === 'pen') ? document.querySelector('input[name="penMode"]:checked').value : currentTool;
            toolWidths[activeType] = parseFloat(e.target.value);
            updateBrushCursor();
            showWidthPreview();
            applyWidthToSelection(e.target.value);
        });
        penWidthInput.addEventListener('input', (e) => {
            let val = parseFloat(e.target.value);
            // 空欄や不正値の途中入力では NaN 幅の線・マスクを作らない。有効な数値を打つまで何も適用しない。
            if (!isFinite(val)) return;
            if (val < 0.5) val = 0.5; if (val > 100) val = 100;
            penWidthSlider.value = val;
            const activeType = (currentTool === 'pen') ? document.querySelector('input[name="penMode"]:checked').value : currentTool;
            toolWidths[activeType] = val;
            updateBrushCursor();
            showWidthPreview();
            applyWidthToSelection(val);
        });
        // フォーカスを外した／確定した時に空欄・不正値を有効値へ戻す（描画時に NaN を読ませない）
        function normalizePenWidthInput() {
            let val = parseFloat(penWidthInput.value);
            if (!isFinite(val)) {
                const activeType = (currentTool === 'pen') ? (document.querySelector('input[name="penMode"]:checked')||{}).value : currentTool;
                val = parseFloat(penWidthSlider.value);
                if (!isFinite(val)) val = (activeType && isFinite(toolWidths[activeType])) ? toolWidths[activeType] : 4;
            }
            if (val < 0.5) val = 0.5; if (val > 100) val = 100;
            penWidthInput.value = val; penWidthSlider.value = val;
        }
        penWidthInput.addEventListener('change', normalizePenWidthInput);
        penWidthInput.addEventListener('blur', normalizePenWidthInput);

        // 今のツールで選択できる要素の種類
        function currentPickSelector() {
            if (currentTool === 'mask') return '.mask';
            if (currentTool === 'highlight') return '.highlight-box';
            if (currentTool === 'text') return '.text-wrapper';
            // 図形ツールは図形だけ。ここに .mask を混ぜると暗記マーカーまで掴めてしまう
            if (currentTool === 'shape') return '.shape-element';
            return '.mask, .text-wrapper, .highlight-box, .shape-element, .image-element';
        }
        // カーソルの下に「選択できるもの」があるか（つまみを含む）
        function isPickableAt(target) {
            if (!target || !target.closest) return false;
            if (target.classList && (target.classList.contains('fh-handle') || target.classList.contains('stroke-handle') || target.classList.contains('resize-handle'))) return true;
            if (!['select', 'mask', 'highlight', 'text'].includes(currentTool)) return false;
            return !!target.closest(currentPickSelector());
        }

        // 丸いブラシカーソルを出す＝手書きで描くツールを使っているとき
        function isFreehandDrawing() {
            const maskType = document.querySelector('input[name="maskType"]:checked') ? document.querySelector('input[name="maskType"]:checked').value : 'rect';
            return currentTool === 'pen'
                || (currentTool === 'mask' && maskType === 'free')
                || (currentTool === 'highlight' && currentHighlightType() === 'free');
        }

        function updateBrushCursor() {
            if (isFreehandDrawing()) {
                const visualSize = parseFloat(penWidthInput.value) * zoomLevel;
                brushCursor.style.width = visualSize + 'px'; brushCursor.style.height = visualSize + 'px';
            } else {
                brushCursor.style.width = '0px'; brushCursor.style.height = '0px';
            }
        }

        // スクロールの器（紙の周りの余白を含めた大きさ）を、今の紙の大きさから測り直す。
        // 拡大・縮小の時だけでなく**紙の高さが変わった時にも呼ぶ**。
        // PDFはページの大きさが確定するのが描画の時で、それまでは1ページ目の高さで仮に置いている。
        // 大きさの揃っていない資料だと、描画が進むにつれ紙が縮み、器だけが読み込み時の大きさで
        // residual として残る＝一番下まで送っても紙が終わっていて余白だけ、という状態になっていた
        // （136ページの資料・Rayan様の報告）。
        const CLIP_MARGIN_OK = !!(window.CSS && CSS.supports && CSS.supports('overflow', 'clip')
            && CSS.supports('overflow-clip-margin', '1px'));
        // 紙の周りに置く余白。拡大縮小の途中（pinchZoomMove）でも同じ式を使う
        function workspaceSlack(containerW, containerH, scaledW, scaledH) {
            // コンテンツが大きくても四方にパンの余地を残す。
            // 固定値のままだとスマホでは余白だけで画面が埋まり、紙が画面外へ出るので幅に応じて縮める。
            const PAD_X = Math.min(250, containerW * 0.25);
            const PAD_Y = Math.min(140, containerH * 0.25);
            // 余白は**左右・上下の両方**に置く。以前は marginLeft/marginTop だけで、
            // 右と上に余地が無かった＝紙を左（や上）へ動かせなかった（Rayan様の報告・08-03）。
            // 紙が画面より小さい時は、はみ出す分の半分を両側に足して中央に置けるようにする。
            return {
                slackX: PAD_X + Math.max(0, (containerW - scaledW) / 2),
                slackY: PAD_Y + Math.max(0, (containerH - scaledH) / 2),
                bottom: 200   // 最下部がツールバーに隠れないよう下へスクロールできる余地
            };
        }
        function refreshWorkspaceBounds() {
            const containerW = workspaceContainer.clientWidth;
            const containerH = workspaceContainer.clientHeight;
            const newScaledW = workspace.offsetWidth * zoomLevel;
            const newScaledH = workspace.offsetHeight * zoomLevel;

            const { slackX, slackY, bottom: BOTTOM_SLACK } = workspaceSlack(containerW, containerH, newScaledW, newScaledH);

            const fullW = newScaledW + slackX;
            const fullH = newScaledH + slackY + BOTTOM_SLACK;
            // 紙の左と上へはみ出した写真も見せる（10-19 Rayan様）。切る線を左の余白の幅だけ外へ広げ、
            // 右と下はその分だけ入れ物を縮めて、切る線とスクロールの範囲を今までと同じに保つ（style.css）。
            const clipM = CLIP_MARGIN_OK ? slackX : 0;
            workspaceWrapper.classList.toggle('clip-margin', CLIP_MARGIN_OK);
            workspaceWrapper.style.setProperty('--wrap-m', clipM + 'px');
            workspaceWrapper.style.setProperty('--wrap-w', fullW + 'px');
            workspaceWrapper.style.setProperty('--wrap-h', fullH + 'px');
            workspaceWrapper.style.width = Math.max(0, fullW - clipM) + 'px';
            workspaceWrapper.style.height = Math.max(0, fullH - clipM) + 'px';
            workspaceWrapper.style.marginLeft = slackX + 'px';
            workspaceWrapper.style.marginTop = slackY + 'px';

            return { slackX, slackY, newMarginLeft: slackX, newMarginTop: slackY };
        }
        window.refreshWorkspaceBounds = refreshWorkspaceBounds;

        function setZoom(newZoom, focalX, focalY) {
            if (newZoom < 0.2) newZoom = 0.2; if (newZoom > 5.0) newZoom = 5.0;

            const containerW = workspaceContainer.clientWidth;
            const containerH = workspaceContainer.clientHeight;

            // 焦点（コンテナ左上からのビューポート座標）。未指定なら中央。
            const fx = (focalX === undefined) ? containerW / 2 : focalX;
            const fy = (focalY === undefined) ? containerH / 2 : focalY;

            const oldZoom = zoomLevel;
            const oldMarginLeft = parseFloat(workspaceWrapper.style.marginLeft) || 0;
            const oldMarginTop = parseFloat(workspaceWrapper.style.marginTop) || 0;

            const centerX = (workspaceContainer.scrollLeft + fx - oldMarginLeft) / oldZoom;
            const centerY = (workspaceContainer.scrollTop + fy - oldMarginTop) / oldZoom;

            zoomLevel = newZoom; 
            // 拡大縮小の間だけ紙を1枚の絵として伸び縮みさせて軽くし、止まったら細かく描き直させる（指の端末）
            if (matchMedia('(pointer: coarse)').matches) workspace.style.willChange = 'transform';
            workspace.style.transform = `scale(${zoomLevel})`;
            // 掴みしろと取っ手は画面上の太さを一定にする（09-24 Rayan様）。
            // 紙と一緒に伸び縮みすると、縮小時は細すぎて掴めず、拡大時は遠くから掴めてしまう。
            window.refreshHandleScale();   // 中で紙の幅を測るので、--uz より先（後にすると計算し直しが1回増える）
            workspace.style.setProperty('--uz', String(1 / (zoomLevel || 1)));
            zoomText.innerText = Math.round(zoomLevel * 100) + '%';
            
            const { newMarginLeft, newMarginTop } = refreshWorkspaceBounds();

            workspaceContainer.scrollLeft = (centerX * zoomLevel) + newMarginLeft - fx;
            workspaceContainer.scrollTop = (centerY * zoomLevel) + newMarginTop - fy;
            
            updateBrushCursor(); 

            scheduleZoomRedraw();
        }

        // 拡大縮小が止まったら、見ているページと前後を今の倍率で細かく描き直す。
        // 見ているページから1枚ずつ描く。途中でまた拡大縮小が始まったら、残りはやめる（12-27）
        let zoomRedrawSeq = 0;
        function cancelZoomRedraw() { clearTimeout(zoomTimeout); zoomRedrawSeq++; }
        function scheduleZoomRedraw() {
            cancelZoomRedraw();
            const seq = zoomRedrawSeq;
            zoomTimeout = setTimeout(async () => {
                workspace.style.willChange = '';
                // 画像モードの手描きはSVGベクターのため、ズームでの再描画は不要
                if (!(currentBackground && currentBackground.type === 'pdf' && typeof renderPdfPageAsync === 'function')) return;
                const currentP = parseInt(pageInput.value);
                for (const i of [currentP, currentP + 1, currentP - 1]) {
                    if (seq !== zoomRedrawSeq) return;
                    const pDiv = document.getElementById(`pdf-page-${i}`);
                    if (pDiv && !pDiv._far) await renderPdfPageAsync(pDiv, zoomLevel);   // 遠いページは近づいた時に描く
                }
            }, 200);   // 裏で描いてから差し替えるので、待ちを詰めても白く抜けない（10-11）
        }

        // 指2本の拡大縮小（12-27 ラヤンさん「ズームする時重い」）。
        // setZoom を1コマごとに呼ぶと、全ページの見た目と置き場所を毎回計算し直すので、ページの多い資料で固まる。
        // 指が動いている間は紙を1枚の絵として伸び縮みさせるだけにし、倍率とスクロールは指を離した時に1回だけ決める。
        function pinchZoomStart(fx, fy) {
            const mL = parseFloat(workspaceWrapper.style.marginLeft) || 0, mT = parseFloat(workspaceWrapper.style.marginTop) || 0;
            const sL = workspaceContainer.scrollLeft, sT = workspaceContainer.scrollTop;
            const g = {
                cw: workspaceContainer.clientWidth, ch: workspaceContainer.clientHeight,
                w: workspace.offsetWidth, h: workspace.offsetHeight,
                left: mL - sL, top: mT - sT,                                   // 今の紙の左上（画面の上で）
                x: (sL + fx - mL) / zoomLevel, y: (sT + fy - mT) / zoomLevel,  // 指の間にある紙の点
                zoom: zoomLevel, sL, sT
            };
            workspace.style.willChange = 'transform';
            workspaceWrapper.style.overflow = 'visible';   // 入れ物は元の大きさのままなので、伸びた紙を切らせない
            return g;
        }
        function pinchZoomMove(g, zoom, fx, fy) {
            const z = Math.max(0.2, Math.min(5, zoom));
            // 指を離した後と同じ余白とスクロールの端で止める（離した時に紙が跳ばないように）
            const { slackX, slackY, bottom } = workspaceSlack(g.cw, g.ch, g.w * z, g.h * z);
            const maxL = g.w * z + slackX * 2 - g.cw, maxT = g.h * z + slackY * 2 + bottom - g.ch;
            g.zoom = z;
            g.sL = Math.max(0, Math.min(maxL, g.x * z + slackX - fx));
            g.sT = Math.max(0, Math.min(maxT, g.y * z + slackY - fy));
            workspace.style.transform = `translate(${slackX - g.sL - g.left}px, ${slackY - g.sT - g.top}px) scale(${z})`;
            const label = Math.round(z * 100) + '%';
            if (zoomText.textContent !== label) zoomText.textContent = label;
        }
        function pinchZoomEnd(g) {
            workspaceWrapper.style.overflow = '';
            setZoom(g.zoom);
            workspaceContainer.scrollLeft = g.sL;
            workspaceContainer.scrollTop = g.sT;
        }

        // 紙を見やすい位置へ置く。読み込み直後とズームリセットで使う。
        // setZoom は「いま見ている点」を保つ作りなので、位置を決め直すのは別仕事にする。
        // 横は中央。縦は、紙が画面に収まるなら中央、収まらないなら**上端**を出す
        // （教科書やプリントは上から読むので、真ん中から始まると迷う）。
        window.centerWorkspace = function centerWorkspace() {
            const marginLeft = parseFloat(workspaceWrapper.style.marginLeft) || 0;
            const marginTop = parseFloat(workspaceWrapper.style.marginTop) || 0;
            const scaledW = workspace.offsetWidth * zoomLevel;
            const scaledH = workspace.offsetHeight * zoomLevel;
            const viewW = workspaceContainer.clientWidth;
            const viewH = workspaceContainer.clientHeight;
            // 横は1ページ目の真ん中に合わせる。幅の広いページが混ざっていても、1ページ目の左が切れないように（12-27）
            const first = document.getElementById('pdf-page-1');
            const midX = (first && first.offsetWidth) ? (first.offsetLeft + first.offsetWidth / 2) * zoomLevel : scaledW / 2;
            workspaceContainer.scrollLeft = marginLeft + midX - viewW / 2;
            workspaceContainer.scrollTop = (scaledH <= viewH)
                ? marginTop + scaledH / 2 - viewH / 2
                : Math.max(0, marginTop - 20);
        };

        window.addEventListener('resize', () => { if(uploadedImage.src || totalPdfPages > 0) setZoom(zoomLevel); });

        document.getElementById('btn-zoom-in').addEventListener('click', () => { window.trackBurst('zoom', { source: 'button', state: 'in' }); setZoom(zoomLevel + 0.1); });
        document.getElementById('btn-zoom-out').addEventListener('click', () => { window.trackBurst('zoom', { source: 'button', state: 'out' }); setZoom(zoomLevel - 0.1); });
        document.getElementById('btn-zoom-reset').addEventListener('click', () => { window.track('zoom', { source: 'button', state: 'reset' }); setZoom(1.0); window.centerWorkspace(); });

        // 倍率の数字はそのまま打ち替えられる（10-25 Rayan様「欄は出なくていい」）。
        // 入力欄に替えず、文字の上で直接打つ。Enter か外を押すと決まり、Esc で元に戻す。
        zoomText.contentEditable = 'true';
        zoomText.spellcheck = false;
        zoomText.title = '倍率を打ち込む';
        zoomText.addEventListener('focus', () => {
            // 数字だけを選んでおき、打てばすぐ置き換わるようにする
            zoomText.innerText = String(Math.round(zoomLevel * 100));
            const r = document.createRange(); r.selectNodeContents(zoomText);
            const s = getSelection(); s.removeAllRanges(); s.addRange(r);
        });
        zoomText.addEventListener('keydown', (e) => {
            e.stopPropagation();   // 数字キーで道具が切り替わらないように
            if (e.key === 'Enter') { e.preventDefault(); zoomText.blur(); }
            else if (e.key === 'Escape') { e.preventDefault(); zoomText.dataset.cancel = '1'; zoomText.blur(); }
            else if (e.key.length === 1 && !/[0-9]/.test(e.key) && !e.ctrlKey && !e.metaKey) e.preventDefault();
        });
        zoomText.addEventListener('blur', () => {
            const n = parseInt(zoomText.innerText.replace(/[^0-9]/g, ''), 10);
            const cancel = zoomText.dataset.cancel === '1'; delete zoomText.dataset.cancel;
            if (!cancel && n > 0) { window.track('zoom', { source: 'type', state: 'set' }); setZoom(n / 100); }
            zoomText.innerText = Math.round(zoomLevel * 100) + '%';   // 範囲の外（20〜500%）は端に寄せて出し直す
        });

        // Ctrl + マウスホイールでカーソル位置を中心にズーム（トラックパッドのピンチも同扱い）
        workspaceContainer.addEventListener('wheel', (e) => {
            if (!e.ctrlKey) return;
            e.preventDefault(); // ブラウザのページズームを抑止
            const rect = workspaceContainer.getBoundingClientRect();
            const fx = e.clientX - rect.left;
            const fy = e.clientY - rect.top;
            const step = e.deltaY < 0 ? 0.1 : -0.1;
            window.trackBurst('zoom', { source: 'wheel', state: step > 0 ? 'in' : 'out' });
            setZoom(zoomLevel + step, fx, fy);
        }, { passive: false });

        window.deselectCurrent = function() {
            // 空のまま置き去りにされたテキスト箱は、選択が外れる時に消す。
            // 編集中（フォーカス中）のものは focusout 側に任せて触らない。
            selectedElements.forEach(el => {
                if (el.classList && el.classList.contains('text-wrapper')) {
                    const tc = el.querySelector('.text-content');
                    if (tc && tc.innerText.trim() === '' && document.activeElement !== tc) el.remove();
                }
            });
            selectedElements.forEach(el => el.classList.remove('selected'));
            selectedElements = [];
            savedSelectionRange = null;
            // 箱の選択を外す時は、箱の中で選んでいた文字も一緒に外す（08-16 Rayan様）。
            // 紙そのものの文字（PDF側）を選んでいる時は触らない。
            const sel = window.getSelection();
            if (sel && sel.rangeCount) {
                const node = sel.getRangeAt(0).commonAncestorContainer;
                const host = (node.nodeType === 1 ? node : node.parentElement);
                if (host && host.closest && host.closest('.text-content')) sel.removeAllRanges();
            }
            if (typeof deselectStroke === 'function') deselectStroke();
            if (typeof clearMultiStrokeSelection === 'function') clearMultiStrokeSelection();
            if (window.__toolbarReady) updateToolbar();
        }
        
