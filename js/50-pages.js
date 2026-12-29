// ===== 50-pages.js : ページの組み立て・PDF描画・背景の読み込み・データの復元 =====
// app.js を分割したもの。素のスクリプトなので変数は全ファイルで共有される。
// index.html の読み込み順を変えると壊れる。

        function initWorkspace(isPdf = false) {
            // 探す機能の索引を作り直す（文字の情報が無ければ虫眼鏡ごと消える）
            if (typeof window.resetFind === 'function') window.resetFind(isPdf);
            // 資料が入ったので、空の時の案内を引っ込める
            document.body.classList.add('has-doc');
            workspace.querySelectorAll('.canvas-element').forEach(e => e.remove());
            window.deselectCurrent(); window.historyArray = []; window.historyIndex = -1; window.canvasDrawings = [];
            
            setTimeout(() => {
                if (!isPdf) {
                    let drawSvg = workspace.querySelector('.drawing-svg');
                    if (!drawSvg) {
                        drawSvg = createDrawSVG(workspace.offsetWidth, workspace.offsetHeight);
                        workspace.appendChild(drawSvg);
                    } else {
                        drawSvg.setAttribute('viewBox', `0 0 ${workspace.offsetWidth} ${workspace.offsetHeight}`);
                    }
                }

                workspace.querySelectorAll('.drawing-svg').forEach((c, i) => {
                    c.dataset.canvasIndex = i;
                    window.canvasDrawings[i] = [];
                    renderStrokesToSVG(c, []);
                });
                
                setZoom(1.0);
                window.applyDefaultTextSize();   // 紙の大きさに合わせた既定の文字サイズ（09-24）
                window.centerWorkspace();   // 読み込み直後は紙を画面の中央に置く
                // 空の初期状態を履歴の起点(index 0)として必ず積む（undoで全消去される不具合の防止）
                window.historyArray = []; window.historyIndex = -1;
                window.saveState();
            }, 50);
        }

        // いま表示しているページ。表示を書き換えるのは変わった時だけにする
        // （毎フレーム書き換えると、一覧が滑り続けて操作を奪う）。
        let shownPage = 1;
        function markActivePage(p, scrollThumb) {
            if (p === shownPage) return;
            shownPage = p;
            // 打ちかけの数字だけは横から書き換えない（ただ触っているだけなら追随する）
            if (!(document.activeElement === pageInput && pageInputDirty)) pageInput.value = p;
            document.querySelectorAll('.pdf-thumb').forEach(t => t.classList.toggle('active', parseInt(t.dataset.page) === p));
            if (!scrollThumb) return;
            const activeThumb = document.querySelector(`.pdf-thumb[data-page="${p}"]`);
            // 一覧の中だけを動かす。`scrollIntoView` は親（本文側）まで動かしてしまう。
            if (activeThumb) {
                const top = activeThumb.offsetTop - (pdfSidebar.clientHeight - activeThumb.offsetHeight) / 2;
                pdfSidebar.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
            }
        }

        // 「いま飛んでいる先」。決まっている間は、通過するページで番号や印を書き換えない。
        // これが無いと、飛んでいる途中のページ番号が入力欄に入り、次の1回がその数字から
        // 始まる＝矢印を押しているのに戻っていく（Rayan様の報告・08-03）。
        // 以前は「1200ms のあいだ」という時間で抑えていたが、抑えていたのは一覧の追従だけで
        // 番号は素通りしていた。目的地そのものを持たせて、着くまで一切触らせない。
        let jumpTarget = null;
        let jumpIdleTimer = 0;
        let jumpScrollTimer = 0;

        // スクロールが止まってから少し待って「着いた」とみなす（時間の決め打ちをやめる）
        // 着いた時点で必ず実際の位置から番号を引き直す。飛んでいる途中に人が手で
        // スクロールして割り込むと、番号が飛び先のまま古く残るため。
        function endJumpWhenSettled() {
            clearTimeout(jumpIdleTimer);
            jumpIdleTimer = setTimeout(() => {
                jumpTarget = null;
                syncPageFromScroll();
            }, 220);
        }

        function goToPage(p) {
            if (!Number.isFinite(p)) { pageInput.value = shownPage; return; }
            p = Math.min(Math.max(Math.round(p), 1), totalPdfPages || 1);
            if (!document.getElementById(`pdf-page-${p}`)) return;

            jumpTarget = p;
            pageInput.value = p;
            markActivePage(p, true);
            endJumpWhenSettled();

            // 連打の途中で毎回スクロールをやり直すとガタつく。押し終わってから1回だけ飛ぶ。
            clearTimeout(jumpScrollTimer);
            jumpScrollTimer = setTimeout(() => {
                const targetPage = document.getElementById(`pdf-page-${jumpTarget}`);
                if (!targetPage) return;
                const currentMarginTop = parseFloat(workspaceWrapper.style.marginTop) || 0;
                workspaceContainer.scrollTo({
                    top: (targetPage.offsetTop * zoomLevel) + currentMarginTop,
                    behavior: 'smooth'
                });
                endJumpWhenSettled();
            }, 160);
        }

        // 矢印は紙の動く向きに合わせる：↑＝前のページ、↓＝次のページ。
        // 入力欄でのキーボードの上下も同じ向きに揃える（ボタンと食い違わないように）。
        // 押しっぱなしにすると続けて進む（09-08 Rayan様）。goToPage は連打を
        // まとめて最後に1回だけ飛ぶ作りなので、押している間は番号だけが進み、
        // 指を離した所へ紙が飛ぶ。
        function holdToRepeat(btn, run) {
            let waitId = 0, repeatId = 0;
            const stop = (e) => {
                if (!waitId && !repeatId) return;
                clearTimeout(waitId); clearInterval(repeatId);
                waitId = repeatId = 0;
                if (e) { try { btn.releasePointerCapture(e.pointerId); } catch (_) {} }
            };
            btn.addEventListener('pointerdown', (e) => {
                e.preventDefault(); e.stopPropagation();
                run();
                try { btn.setPointerCapture(e.pointerId); } catch (_) {}
                waitId = setTimeout(() => { repeatId = setInterval(run, 90); }, 400);
            });
            ['pointerup', 'pointercancel'].forEach(ev => btn.addEventListener(ev, stop));
            // 押している間に窓の外へ出ても止める
            window.addEventListener('blur', () => stop());
        }
        holdToRepeat(document.getElementById('btn-page-prev'), () => goToPage((jumpTarget ?? shownPage) - 1));
        holdToRepeat(document.getElementById('btn-page-next'), () => goToPage((jumpTarget ?? shownPage) + 1));

        let pageInputDirty = false;
        pageInput.addEventListener('keydown', (e) => {
            if (e.key === 'ArrowUp') { e.preventDefault(); goToPage((jumpTarget ?? shownPage) - 1); }
            else if (e.key === 'ArrowDown') { e.preventDefault(); goToPage((jumpTarget ?? shownPage) + 1); }
        });
        pageInput.addEventListener('input', () => { pageInputDirty = true; });
        pageInput.addEventListener('blur', () => { pageInputDirty = false; });
        pageInput.addEventListener('change', () => { pageInputDirty = false; goToPage(parseInt(pageInput.value)); });

        // いまのスクロール位置から現在ページを割り出して表示に反映する
        function syncPageFromScroll() {
            if (pdfContainer.style.display !== 'block') return;
            const currentMarginTop = parseFloat(workspaceWrapper.style.marginTop) || 0;
            const containerCenter = (workspaceContainer.scrollTop - currentMarginTop + workspaceContainer.clientHeight / 2) / zoomLevel;
            // 画面の真ん中にいちばん近いページを今のページとする。
            // 「真ん中を含むページ」だけを見ると、ページの隙間に来た時に
            // 1ページ目へ跳ね返っていた。
            let currentP = shownPage, best = Infinity;
            document.querySelectorAll('.pdf-page').forEach(p => {
                const top = p.offsetTop, bottom = top + p.offsetHeight;
                const d = containerCenter < top ? top - containerCenter
                        : containerCenter > bottom ? containerCenter - bottom : 0;
                if (d < best) { best = d; currentP = parseInt(p.dataset.page); }
            });
            markActivePage(currentP, true);
        }

        let scrollRafPending = false;
        workspaceContainer.addEventListener('scroll', () => {
            if (pdfContainer.style.display !== 'block') return;
            if (scrollRafPending) return; // 1フレームに1回だけ処理（大量ページでのジャンク防止）
            scrollRafPending = true;
            requestAnimationFrame(() => {
                scrollRafPending = false;
                // 指定ページへ飛んでいる最中は、通過するページで番号も一覧も動かさない
                if (jumpTarget !== null) { endJumpWhenSettled(); return; }
                syncPageFromScroll();
            });
        });

        let isSidebarOpen = false;
        btnToggleSidebar.addEventListener('click', () => {
            isSidebarOpen = !isSidebarOpen;
            pdfSidebar.style.display = isSidebarOpen ? 'flex' : 'none';
        });

        // 遠いページの絵と文字を捨てる。次に近づいた時に描き直す
        function releasePdfPage(div) {
            if (!div._far || div.dataset.rendered !== "true" || div.dataset.rendering === "true") return;
            const canvas = div.querySelector('canvas:not(.drawing-canvas)');
            if (canvas) { canvas.width = 0; canvas.height = 0; }
            const layer = div.querySelector('.textLayer');
            if (layer) layer.textContent = '';
            // 手描き（SVG）は軽いので残す。消すと描き直しの手間だけ増える
            div.dataset.rendered = "false";
        }

        async function renderPdfPageAsync(pageDiv, targetZoom = 1.0) {
            pageDiv.dataset.rendering = "true";
            let off = null;
            const askedFar = !!pageDiv._far;   // 探す機能が、飛ぶ前に遠いページを描かせた
            const pageNum = parseInt(pageDiv.dataset.page);
            try {
                const page = await window.currentPdfDoc.getPage(pageNum);
                const viewport = page.getViewport({ scale: window.pdfBaseScale });

                // ページの大きさが確定するのはここ。それまでは1ページ目の大きさで仮に置いてあるので、
                // 大きさの揃っていない資料では紙全体の高さがここで変わる。
                // 変わったらスクロールの器も測り直す（放っておくと余白だけが残る）。
                const heightChanged = pageDiv.style.height !== viewport.height + 'px';
                pageDiv.style.width = viewport.width + 'px'; 
                pageDiv.style.height = viewport.height + 'px';
                if (heightChanged && typeof window.refreshWorkspaceBounds === 'function') {
                    window.refreshWorkspaceBounds();
                }
                
                // 上限は4倍。ただし画面が小さくて紙の絵も小さい時（スマホ）は、面積が 800万画素に収まる所まで細かくしてよい。
                // 4倍で止めると、スマホで大きく拡大した時に字がぼやける（12-26 ラヤンさん「画質悪くね」）
                const scaleCap = Math.max(4.0, Math.min(10, Math.sqrt(8e6 / (viewport.width * viewport.height))));
                const dynamicScale = Math.min(RENDER_SCALE * targetZoom, scaleCap);
                // iPhone は GPU で描いた canvas を別の層にし、その上の文字まで等倍の絵を引き伸ばして出すのでぼやける。
                // 指の端末では GPU を使わせず、紙と文字を1枚の層に描かせる
                const ctxOpt = matchMedia('(pointer: coarse)').matches ? { willReadFrequently: true } : undefined;

                // 拡大縮小の後の描き直しは、裏の canvas に描き終えてから表へ一度に写す（10-11 Taro様）。
                // 表の canvas の大きさを先に変えると、描き終わるまで中身が消えて白く抜け、
                // 古い細かさの絵から新しい絵へガクッと切り替わって見えていた。
                // 続けて拡大縮小した時は、後から頼んだ描き直しだけを表に出す（古い方が遅れて上書きしないように）。
                const seq = (pageDiv._renderSeq || 0) + 1;
                pageDiv._renderSeq = seq;

                const canvas = pageDiv.querySelector('canvas:not(.drawing-canvas)');
                off = document.createElement('canvas');
                off.width = viewport.width * dynamicScale;
                off.height = viewport.height * dynamicScale;

                const scaledViewport = page.getViewport({ scale: window.pdfBaseScale * dynamicScale });
                await page.render({ canvasContext: off.getContext('2d', ctxOpt), viewport: scaledViewport }).promise;

                // 文字の層も裏で組んでから入れ替える（組んでいる間に選べる文字が消えないように）
                const textLayerDiv = pageDiv.querySelector('.textLayer');
                // 文字の層は倍率によらず同じなので、拡大縮小の後の描き直しでは組み直さない（12-27）
                const keepText = pageDiv.dataset.rendered === "true" && !heightChanged && textLayerDiv.childNodes.length > 0;
                const nextLayer = document.createElement('div');
                if (!keepText) {
                    const textContent = await page.getTextContent();
                    await pdfjsLib.renderTextLayer({ textContentSource: textContent, container: nextLayer, viewport: viewport, textDivs: [] }).promise;
                }
                if (pageDiv._renderSeq !== seq) return;

                // 既に絵がある時（拡大縮小の後）は、新しい絵を上に重ねて短くフェードさせてから写す。
                // ぼやけた絵からくっきりした絵へパッと変わるのを和らげる。初めて描く時はそのまま写す。
                if (canvas.width && canvas.height) {
                    off.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;opacity:0;transition:opacity .18s ease-out;pointer-events:none;';
                    canvas.after(off);
                    off.getBoundingClientRect();
                    off.style.opacity = '1';
                    await new Promise(r => setTimeout(r, 200));
                    off.remove();
                    if (pageDiv._renderSeq !== seq) return;
                }
                canvas.width = off.width;
                canvas.height = off.height;
                canvas.getContext('2d', ctxOpt).drawImage(off, 0, 0);

                textLayerDiv.style.width = viewport.width + 'px';
                textLayerDiv.style.height = viewport.height + 'px';
                textLayerDiv.style.setProperty('--scale-factor', viewport.scale);
                if (!keepText) textLayerDiv.replaceChildren(...nextLayer.childNodes);

                // 手描きレイヤー（SVG）はベクターなのでズームで再描画不要。viewBoxだけ保証し、内容を再構築。
                const drawSvg = pageDiv.querySelector('.drawing-svg');
                if (drawSvg) {
                    drawSvg.setAttribute('viewBox', `0 0 ${viewport.width} ${viewport.height}`);
                    const canvasIndex = parseInt(drawSvg.dataset.canvasIndex);
                    renderStrokesToSVG(drawSvg, window.canvasDrawings[canvasIndex] || []);
                }
                pageDiv.dataset.rendered = "true";
            } catch(e) {
                console.error("Page rendering failed", e);
                // 失敗したページは未描画に戻し、次に視界へ入った時に描き直せるようにする
                pageDiv.dataset.rendered = "false";
            } finally {
                pageDiv.dataset.rendering = "false";
                if (off) { off.width = 0; off.height = 0; }   // 裏の絵をすぐ手放す
                // 描いている間に遠ざかったページは、見張りがもう知らせてこない。ここで捨てないと、
                // 速く送った時に通り過ぎた全ページの絵が残り、メモリが足りなくなって読み直される（12-29 利用者の声）。
                // 探す機能は遠いページを描いてから飛ぶので、その分だけ少し待ってから捨てる
                if (pageDiv._far) setTimeout(() => releasePdfPage(pageDiv), askedFar ? 3000 : 0);
            }
        }

        async function renderPdfThumbAsync(thumbDiv) {
            thumbDiv.dataset.rendering = "true";
            const pageNum = parseInt(thumbDiv.dataset.page);
            try {
                const page = await window.currentPdfDoc.getPage(pageNum);
                const thumbScale = 150 / window.pdfViewport1.width; 
                const thumbViewport = page.getViewport({ scale: thumbScale });
                
                const thumbCanvas = thumbDiv.querySelector('canvas');
                thumbCanvas.width = thumbViewport.width; 
                thumbCanvas.height = thumbViewport.height;
                await page.render({ canvasContext: thumbCanvas.getContext('2d'), viewport: thumbViewport }).promise;
                thumbDiv.dataset.rendered = "true";
            } catch(e) {
                console.error("Thumb rendering failed", e);
                thumbDiv.dataset.rendered = "false";
            } finally {
                thumbDiv.dataset.rendering = "false";
            }
        }

        // 紙の基準にする画面の幅。読み込んだ直後はまだ場所が決まっていないことがあり、
        // そのまま測ると 0 や極端に小さい値が返る。基準はここで一度決めたら後から
        // 測り直さないので、小さいまま決まると紙がずっと小さく描かれる
        // （画面を開き直すまで直らない・09-11 Rayan様の報告）。
        // 怪しい値なら、場所が決まるのを1コマ待ってから測り直す。
        async function measureContainerWidth() {
            let w = workspaceContainer.clientWidth;
            if (!w || w < 240) {
                await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
                w = workspaceContainer.clientWidth || Math.round(workspaceContainer.getBoundingClientRect().width);
            }
            if (!w || w < 240) w = Math.max(320, Math.round(window.innerWidth * 0.7));
            return w;
        }

        async function loadBackground(bgData) {
            pdfSidebar.innerHTML = ''; document.getElementById('floating-top-left').style.display = 'none';
            isSidebarOpen = false; pdfSidebar.style.display = 'none';
            workspace.querySelectorAll('.drawing-canvas, .drawing-svg').forEach(c => c.remove());
            
            return new Promise(async (resolve, reject) => {
                if (bgData.type === 'pdf') {
                    if (typeof pdfjsLib === 'undefined') {
                        alert('PDF機能の読み込みに失敗しました。通信環境を確認して再読み込みしてください。');
                        return reject(new Error('pdfjsLib unavailable'));
                    }
                    uploadedImage.style.display = 'none'; pdfContainer.style.display = 'block';
                    const loadingOverlay = document.getElementById('loading-overlay');
                    loadingOverlay.style.display = 'flex';
                    setLoadingDetail('PDFを読み込み中...');
                    
                    try {
                        // 旧 PDF を破棄してから新しいものを読む（destroy しないとワーカ/バッファが積み上がる・08-02 修正）
                        if (window.currentPdfDoc) { try { await window.currentPdfDoc.destroy(); } catch (_) {} window.currentPdfDoc = null; }
                        const arrayBuffer = await dataUrlToBuffer(bgData.dataURL);
                        // 字形を埋め込んでいない日本語のPDF（Word などで作った試験問題に多い）は、文字の対応表が無いと
                        // 文字だけが全部消える（10-21 Rayan様・簿記の模擬試験）。対応表と標準の書体は、同じ版の pdf.js から読む。
                        const PDFJS_BASE = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/';   // cdnjs には対応表が無い
                        const pdf = await pdfjsLib.getDocument({ data: arrayBuffer, cMapUrl: PDFJS_BASE + 'cmaps/', cMapPacked: true, standardFontDataUrl: PDFJS_BASE + 'standard_fonts/' }).promise;
                        pdfContainer.innerHTML = ''; 
                        
                        totalPdfPages = pdf.numPages; pageTotal.innerText = totalPdfPages; pageInput.max = totalPdfPages; pageInput.value = 1;
                        document.getElementById('floating-top-left').style.display = 'flex';

                        const page1 = await pdf.getPage(1); 
                        const viewport1 = page1.getViewport({ scale: 1.0 });
                        const containerW = await measureContainerWidth();
                        const baseScale = (containerW * 0.9) / viewport1.width;
                        // 紙の向きや大きさがおかしい時の手がかり。まれに逆さま・小さく出るという
                        // 報告があり、起きた時にここの数字を見れば当たりが付く（09-11）。
                        console.log('[PDF] 画面の幅', containerW, '/ 基準', baseScale.toFixed(4),
                            '/ 1ページ目', Math.round(viewport1.width) + 'x' + Math.round(viewport1.height),
                            '/ 回転', page1.rotate, '/ ページ数', pdf.numPages);
                        // 全ページの本当の大きさを先に調べて並べる。1ページ目の大きさで仮に置くと、大きさの混ざった資料では
                        // ページを描くたびに後ろのページが動き、黒塗りが紙からずれる（開いてすぐの書き出しでは外れたまま出る。12-27）
                        const pageSizes = await Promise.all(Array.from({ length: pdf.numPages }, (_, i) =>
                            pdf.getPage(i + 1).then(p => { const v = p.getViewport({ scale: 1.0 }); return { width: v.width, height: v.height }; })
                                .catch(() => ({ width: viewport1.width, height: viewport1.height }))));
                        
                        window.currentPdfDoc = pdf;
                        window.pdfBaseScale = baseScale;
                        window.pdfViewport1 = viewport1;
                        window.pdfPageSizes = pageSizes;
                        shownPage = 1; jumpTarget = null; // 新しいPDFなので現在ページを1に戻す
                        
                        if (window.pageObserver) window.pageObserver.disconnect();
                        if (window.thumbObserver) window.thumbObserver.disconnect();
                        
                        window.pageObserver = new IntersectionObserver((entries) => {
                            entries.forEach(entry => {
                                if (entry.isIntersecting && entry.target.dataset.rendered !== "true" && entry.target.dataset.rendering !== "true") {
                                    renderPdfPageAsync(entry.target, zoomLevel);
                                }
                            });
                        }, { root: workspaceContainer, rootMargin: '800px 0px' });

                        // 遠ざかったページは絵と文字を捨てて、次に近づいた時に描き直す。
                        // ページ数の多い資料で、見ていないページの絵を抱えたままにしないため。
                        // 描くのは 800px 圏内、捨てるのは 2400px 圏外。間に幅を持たせて、
                        // 少し戻しただけで「捨てる→描く」を繰り返さないようにする。
                        if (window.pageReleaseObserver) window.pageReleaseObserver.disconnect();
                        window.pageReleaseObserver = new IntersectionObserver((entries) => {
                            entries.forEach(entry => {
                                const div = entry.target;
                                // 遠いページは描かせない。白い紙だけでも、ページの多い資料では指の拡大縮小のたびに
                                // 全ページを描き直すことになり、iPhone で重い（12-27 ラヤンさん）。大きさと場所はそのまま残る
                                div.style.visibility = entry.isIntersecting ? '' : 'hidden';
                                div._far = !entry.isIntersecting;
                                if (entry.isIntersecting) return;
                                // 描いている途中の分は、描き終わった所（renderPdfPageAsync）で捨てる。途中でやめさせると、
                                // 戻った時に読み直しが重なってかえって遅くなる（12-29 に測った）
                                releasePdfPage(div);
                            });
                        }, { root: workspaceContainer, rootMargin: '2400px 0px' });

                        window.thumbObserver = new IntersectionObserver((entries) => {
                            entries.forEach(entry => {
                                if (entry.isIntersecting && entry.target.dataset.rendered !== "true" && entry.target.dataset.rendering !== "true") {
                                    renderPdfThumbAsync(entry.target);
                                }
                            });
                        }, { root: pdfSidebar, rootMargin: '300px 0px' });

                        for (let i = 1; i <= pdf.numPages; i++) {
                            const pageW = pageSizes[i - 1].width * baseScale, pageH = pageSizes[i - 1].height * baseScale;
                            const pageDiv = document.createElement('div'); 
                            pageDiv.className = 'pdf-page'; 
                            pageDiv.id = `pdf-page-${i}`; 
                            pageDiv.dataset.page = i;
                            pageDiv.dataset.rendered = "false";
                            pageDiv.style.width = pageW + 'px'; 
                            pageDiv.style.height = pageH + 'px';
                            
                            const canvas = document.createElement('canvas'); 
                            canvas.style.display = 'block'; 
                            canvas.style.width = '100%'; 
                            canvas.style.height = '100%';
                            pageDiv.appendChild(canvas);
                            
                            const textLayerDiv = document.createElement('div'); 
                            textLayerDiv.className = 'textLayer'; 
                            textLayerDiv.style.width = pageW + 'px'; 
                            textLayerDiv.style.height = pageH + 'px';
                            pageDiv.appendChild(textLayerDiv);
                            
                            const drawSvg = createDrawSVG(pageW, pageH);
                            pageDiv.appendChild(drawSvg);
                            
                            pdfContainer.appendChild(pageDiv);
                            window.pageObserver.observe(pageDiv);
                            window.pageReleaseObserver.observe(pageDiv);

                            const thumbDiv = document.createElement('div'); 
                            thumbDiv.className = 'pdf-thumb'; 
                            if (i === 1) thumbDiv.classList.add('active');
                            thumbDiv.dataset.page = i; 
                            thumbDiv.dataset.rendered = "false";
                            
                            const thumbCanvas = document.createElement('canvas'); 
                            const thumbScale = 150 / viewport1.width; 
                            thumbCanvas.width = viewport1.width * thumbScale; 
                            thumbCanvas.height = viewport1.height * thumbScale;
                            thumbDiv.appendChild(thumbCanvas);
                            
                            const thumbSpan = document.createElement('span');
                            thumbSpan.innerText = `Page ${i}`;
                            thumbDiv.appendChild(thumbSpan);
                            
                            pdfSidebar.appendChild(thumbDiv);
                            window.thumbObserver.observe(thumbDiv);
                            
                            thumbDiv.addEventListener('click', () => goToPage(i));
                        }
                        
                        loadingOverlay.style.display = 'none'; 
                        initWorkspace(true);
                        setTimeout(resolve, 100);
                    } catch (error) {
                        // 知らせるのは呼んだ側の仕事。ここで alert すると二重に出る
                        console.error("PDFの読み込みに失敗:", error); loadingOverlay.style.display = 'none';
                        reject(error);
                    }
                } else {
                    pdfContainer.style.display = 'none';
                    const tempImg = new Image();
                    tempImg.onload = async function() {
                        const containerW = await measureContainerWidth();
                        const finalScale = (containerW * 0.72) / tempImg.naturalWidth;
                        uploadedImage.style.width = (tempImg.naturalWidth * finalScale) + 'px'; uploadedImage.style.height = (tempImg.naturalHeight * finalScale) + 'px';
                        uploadedImage.src = tempImg.src; uploadedImage.style.display = 'block';
                        initWorkspace(false);
                        setTimeout(resolve, 100);
                    };
                    tempImg.onerror = reject;
                    tempImg.src = bgData.dataURL;
                }
            });
        }

        imageInput.addEventListener('change', function(e) {
            const file = e.target.files[0];
            if (!file) return;

            const lastDotIndex = file.name.lastIndexOf('.');
            window.setCurrentFileName(lastDotIndex > 0 ? file.name.substring(0, lastDotIndex) : file.name);

            const isPdfFile = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
            const reader = new FileReader();
            reader.onload = async function(event) {
                const loadingOverlay = document.getElementById('loading-overlay');
                try {
                    currentBackground = {
                        type: isPdfFile ? 'pdf' : 'image',
                        dataURL: event.target.result
                    };
                    await loadBackground(currentBackground);
                    await persistBackground(); // 新しい背景を自動保存に反映
                    scheduleAutosave();
                    // 開けた時だけ数える（失敗した回を混ぜない）
                    window.track('create_document', { file_type: isPdfFile ? 'pdf' : 'image' });
                } catch (error) {
                    console.error(error);
                    currentBackground = null;
                    loadingOverlay.style.display = 'none';
                    alert(isPdfFile
                        ? 'このPDFを開けませんでした。\nファイルが壊れているか、パスワードで保護されている可能性があります。'
                        : 'この画像を開けませんでした。\n対応していない形式か、ファイルが壊れている可能性があります。');
                } finally {
                    // 失敗した時こそ空にする。空にしないと同じファイルを選び直しても反応しない
                    e.target.value = '';
                }
            };
            reader.onerror = () => {
                console.error(reader.error);
                e.target.value = '';
                alert('ファイルを読み取れませんでした。もう一度選び直してください。');
            };
            reader.readAsDataURL(file);
        });

        document.getElementById('btn-save-project-menu').addEventListener('click', async () => {
            const saveSource = window.takeSource();   // 保存の処理が重いと印の時間切れになるので先に読む
            saveDropdownMenu.classList.remove('show');
            if (!currentBackground) {
                alert("まずは画像かPDFを新規作成で開いてください。");
                return;
            }
            
            const loadingOverlay = document.getElementById('loading-overlay');
            setLoadingDetail('プロジェクトを保存中...');
            loadingOverlay.style.display = 'flex';
            
            try {
                const projectData = buildProjectData();
                const jsonStr = JSON.stringify(projectData);
                const blob = new Blob([jsonStr], { type: 'application/json' });
                // Google ドライブから開いた（ドライブに保存した）紙なら、ドライブへ保存する（52-drive.js）
                // ドライブの紙でない時は await しない（新規作成の前の確認は、押した直後の保存の済みを見ているため・89-newdoc.js）
                const dr = window.driveLinked && window.driveLinked() && !window.__saveToDownload ? await window.driveSaveIfLinked(blob) : false;
                if (dr) {
                    if (dr !== 'cancel') window.track('save_document', { method: 'amk', source: saveSource, drive: 1, overwrite: dr === 'overwrite' ? 1 : 0 });
                    return;
                }
                // 「データを開く」で開いたファイルなら、そこへ上書きする（11-28 利用者の要望）
                const ow = await window.overwriteSave('amk', blob);
                if (ow) {
                    if (ow !== 'cancel') window.track('save_document', { method: 'amk', source: saveSource, overwrite: ow === true ? 1 : 0 });
                    return;
                }
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                
                a.download = `${window.currentFileName}.amk`;
                a.href = url;
                a.click();
                // すぐ捨てると保存が途中で切られることがある。他の書き出しと同じく遅らせる
                setTimeout(() => URL.revokeObjectURL(url), 1000);
                window.track('save_document', { method: 'amk', source: saveSource });
            } catch (e) {
                console.error(e);
                alert("保存エラーが発生しました。");
            } finally {
                loadingOverlay.style.display = 'none';
            }
        });

        function loadDataToWorkspace(projectData) {
            workspace.querySelectorAll('.canvas-element').forEach(el => el.remove());
            window.deselectCurrent();

            if (projectData.elements && projectData.elements.length > 0) {
                projectData.elements.forEach(data => {
                    let el;
                    if (data.type === 'mask') el = window.createMaskElement(data.left, data.top, data.width, data.height, data.color);
                    else if (data.type === 'shape') el = window.createShapeElement(data.left, data.top, data.width, data.height, data.shapeType, data.color, data.strokeWidth, data.lineDir, data.filled);
                    else if (data.type === 'freehand-mask') el = window.createFreehandMaskElement(data.left, data.top, data.width, data.height, data.pathD, data.strokeWidth, data.color);
                    else if (data.type === 'freehand-highlight') el = window.createFreehandHighlightElement(data.left, data.top, data.width, data.height, data.pathD, data.strokeWidth, data.color);
                    else if (data.type === 'highlight') el = window.createHighlightElement(data.left, data.top, data.width, data.height, data.backgroundColor);
                    else if (data.type === 'image') el = window.createImageElement(data.left, data.top, data.width, data.height, data.dataUrl);
                    else el = window.createTextElement(data.left, data.top, data.width, data.height, data.content, data.fontSize, data.color, data.textAlign, data.writingMode, data.letterSpacing, data.lineSpacing); 
                    
                    if (data.group) el.dataset.group = data.group;
                    if (data.rotation && window.canRotate(el)) window.setRotation(el, data.rotation);
                    if (data.marked) el.dataset.marked = '1';
                // 写真は保存された重なり順を使わない（いつも一番下・09-11 Rayan様）
                    if (data.zIndex && data.type !== 'image') {
                        window.applySavedZ(el, data.zIndex);
                    }
                });
            }

            if (projectData.canvasCommandsArray) {
                window.canvasDrawings = projectData.canvasCommandsArray;
            } else if (projectData.canvasDataArray) {
                window.canvasDrawings = projectData.canvasDataArray.map(data => 
                    data ? [{ tool: 'legacy_base64', dataURL: data }] : []
                );
            }

            const svgs = Array.from(workspace.querySelectorAll('.drawing-svg'));
            svgs.forEach((svg, i) => {
                if (projectData.canvasZIndexes && projectData.canvasZIndexes[i]) {
                    svg.style.zIndex = projectData.canvasZIndexes[i];
                }
                renderStrokesToSVG(svg, window.canvasDrawings[i] || []);
            });

            window.historyArray = [];
            window.historyIndex = -1;
            window.saveState();
        }

        document.getElementById('projectInput').addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (!file) return;

            const lastDotIndex = file.name.lastIndexOf('.');
            window.setCurrentFileName(lastDotIndex > 0 ? file.name.substring(0, lastDotIndex) : file.name);

            // 「編集用」として書き出したPDFなら、中の作業データを取り出して続きから開く
            const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
            if (isPdf) {
                const r = new FileReader();
                r.onload = async (ev) => {
                    const loadingOverlay = document.getElementById('loading-overlay');
                    try {
                        setLoadingDetail('データを復元中...');
                        loadingOverlay.style.display = 'flex';
                        await new Promise(res => setTimeout(res, 50));

                        const buf = ev.target.result;
                        const embedded = await readEmbeddedProject(buf);
                        const dataURL = 'data:application/pdf;base64,' + bytesToBase64(new Uint8Array(buf));

                        if (embedded) {
                            await applyProjectData({ ...embedded, background: { type: 'pdf', dataURL } });
                            window.adoptOpenHandle('pdf');   // このファイルに上書き保存できる（51-overwrite.js）
                        } else {
                            // 作業データが入っていないPDF＝ただのPDF。新規として開く
                            currentBackground = { type: 'pdf', dataURL };
                            await loadBackground(currentBackground);
                            window.forgetOpenHandle();   // 元のPDFには上書きしない
                            alert('このPDFには作業データが入っていません。新しいPDFとして開きました。\n（続きから編集するには「PDF（編集用）」で保存したファイルを選んでください）');
                        }
                        await persistBackground();
                        scheduleAutosave();
                    } catch (error) {
                        console.error(error);
                        alert('このPDFを開けませんでした。\nファイルが壊れているか、パスワードで保護されている可能性があります。');
                    } finally {
                        loadingOverlay.style.display = 'none';
                        // 失敗した時こそ空にする。空にしないと同じファイルを選び直しても反応しない
                        e.target.value = '';
                    }
                };
                r.onerror = () => {
                    console.error(r.error);
                    e.target.value = '';
                    alert('ファイルを読み取れませんでした。もう一度選び直してください。');
                };
                r.readAsArrayBuffer(file);
                return;
            }

            const reader = new FileReader();
            reader.onload = async (event) => {
                const loadingOverlay = document.getElementById('loading-overlay');
                try {
                    loadingOverlay.style.display = 'flex';
                    setLoadingDetail('データを復元中...');

                    let projectData = JSON.parse(event.target.result);
                    await applyProjectData(projectData);
                    window.adoptOpenHandle('amk');   // このファイルに上書き保存できる（51-overwrite.js）
                } catch (error) {
                    console.error(error);
                    alert("ファイルの読み込みに失敗しました。正しいデータを選択してください。");
                } finally {
                    loadingOverlay.style.display = 'none';
                    // 失敗した時こそ空にする。空にしないと同じファイルを選び直しても反応しない
                    e.target.value = '';
                }
            };
            reader.onerror = () => {
                console.error(reader.error);
                e.target.value = '';
                alert('ファイルを読み取れませんでした。もう一度選び直してください。');
            };
            reader.readAsText(file);
        });

        // .amk読込・自動保存復元で共通のプロジェクト適用処理（背景ロード＋スケール補正＋要素復元）
        async function applyProjectData(projectData) {
            if (!projectData || !projectData.background) throw new Error("無効なデータです");

            currentBackground = projectData.background;
            await loadBackground(currentBackground);

            const bgScale = currentBgScale();
            const savedScale = projectData.bgScale || bgScale;
            const scaleRatio = bgScale / savedScale;

            // 各ページの上端（保存した時の画面・今の画面）。ページの間のすき間は画面の大きさによらず 20px なので、
            // 「どのページの、上から何px か」に直してから倍率を掛ける。ページごとの高さを使う（12-27）
            const GAP = 20;
            const pageTops = (scale) => {
                let y = 0;
                return (window.pdfPageSizes || []).map(s => { const top = y; y += s.height * scale + GAP; return top; });
            };
            const isPdf = currentBackground.type === 'pdf';
            const oldTops = isPdf ? pageTops(savedScale) : [], newTops = isPdf ? pageTops(bgScale) : [];

            if (projectData.elements) {
                projectData.elements = projectData.elements.map(el => {
                    if (el.left) el.left = (parseFloat(el.left) * scaleRatio) + 'px';
                    if (el.top) {
                        let oldTop = parseFloat(el.top);
                        if (oldTops.length) {
                            // ページの境目にまたがる物は、真ん中がある方のページに付ける
                            const mid = oldTop + (parseFloat(el.height) || parseFloat(el.boxHeight) || 0) / 2;
                            let k = 0;
                            while (k + 1 < oldTops.length && oldTops[k + 1] <= mid) k++;
                            el.top = (newTops[k] + (oldTop - oldTops[k]) * scaleRatio) + 'px';
                        } else {
                            el.top = (oldTop * scaleRatio) + 'px';
                        }
                    }
                    // 幅・高さは 'max-content'（中身なり）のこともある。数でない時は倍率を掛けず
                    // そのまま残す（09-24 Rayan様。掛けると NaNpx になって指定が消え、1行の文が
                    // 開き直すと3行に折り返して見えていた）。
                    const scaleLen = (v) => {
                        const n = parseFloat(v);
                        return isNaN(n) ? v : (n * scaleRatio) + 'px';
                    };
                    if (el.width) el.width = scaleLen(el.width);
                    if (el.height) el.height = scaleLen(el.height);
                    if (el.fontSize) el.fontSize = (parseFloat(el.fontSize) * scaleRatio) + 'px';
                    if (el.strokeWidth) el.strokeWidth = parseFloat(el.strokeWidth) * scaleRatio;
                    if (el.pathD) {
                        el.pathD = el.pathD.replace(/([\d.-]+)/g, match => (parseFloat(match) * scaleRatio).toFixed(2));
                    }
                    return el;
                });
            }

            if (projectData.canvasCommandsArray) {
                projectData.canvasCommandsArray = projectData.canvasCommandsArray.map(cmds => {
                    return cmds.map(cmd => {
                        if (cmd.tool === 'legacy_base64') return cmd;
                        return {
                            ...cmd,
                            width: cmd.width * scaleRatio,
                            points: cmd.points.map(p => ({ x: p.x * scaleRatio, y: p.y * scaleRatio })),
                            ...(cmd.cuts ? { cuts: cmd.cuts.map(c => ({ width: c.width * scaleRatio, points: c.points.map(p => ({ x: p.x * scaleRatio, y: p.y * scaleRatio })) })) } : {})
                        };
                    });
                });
            }

            await new Promise(r => setTimeout(r, 500));
            loadDataToWorkspace(projectData);
            await persistBackground(); // 復元後、以降の自動保存のため背景を確実に保存
        }

        /* =========================================================
           指での操作（スマホ・タブレット）
           - #workspace-container は touch-action:none（1本指で描くために必須）なので、
             拡大・縮小・スクロールはブラウザ任せにできない。ここで自前で実装する。
           - 2本目の指が触れた時点で、描きかけの操作を畳んでピンチへ移る。
           - リスナーは document の capture（捕捉）側に置く。document は常に祖先なので、
             要素側の pointerdown/move/up より必ず先に走り、割り込める。
           ========================================================= */
        const activeTouches = new Map();   // pointerId -> {x, y}
        let touchGesture = null;           // {startDist, startZoom, prevMidX, prevMidY}
        let touchGestureActive = false;    // 2本指中は要素側の処理を止める
        // 指のタップは数px ぶれる。マウスより広い許容量を使う
        const TAP_SLOP = (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches) ? 12 : 5;
        let focusTapMask = null;           // 学習モードでタップした暗記マーカー
        let focusTapStart = null;

