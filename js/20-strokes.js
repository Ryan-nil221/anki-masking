// ===== 20-strokes.js : 手描きレイヤー(SVG)・消しゴム・ペン線の選択と範囲選択 =====
// app.js を分割したもの。素のスクリプトなので変数は全ファイルで共有される。
// index.html の読み込み順を変えると壊れる。

        // ===== 手描きレイヤー（ベクターSVG） =====
        const SVGNS = 'http://www.w3.org/2000/svg';
        let drawSvgUid = 0;

        // 座標配列から、canvas描画と同じ曲線ロジックでSVGパス文字列を生成
        function strokePathD(pts) {
            if (!pts || pts.length === 0) return '';
            if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y} L ${pts[0].x + 0.01} ${pts[0].y + 0.01}`;
            let d = `M ${pts[0].x} ${pts[0].y}`;
            if (pts.length < 3) {
                d += ` L ${pts[1].x} ${pts[1].y}`;
            } else {
                for (let i = 1; i < pts.length - 1; i++) {
                    const midX = (pts[i].x + pts[i + 1].x) / 2;
                    const midY = (pts[i].y + pts[i + 1].y) / 2;
                    d += ` Q ${pts[i].x} ${pts[i].y} ${midX} ${midY}`;
                }
                d += ` L ${pts[pts.length - 1].x} ${pts[pts.length - 1].y}`;
            }
            return d;
        }

        // ドラッグ中は点が増えるたびに全点からパスを作り直すと点の数の2乗で重くなる。
        // 末尾の "L 最後の点" を除いた部分を持ち回り、増えたぶんだけ継ぎ足す。
        let livePathPrefix = '';
        function livePathStart(p) {
            livePathPrefix = `M ${p.x} ${p.y}`;
            return strokePathD([p]);
        }
        // pts は追加後の配列（末尾が新しい点）
        function livePathAppend(pts) {
            const n = pts.length;
            const p = pts[n - 1];
            if (n >= 3) {
                const q = pts[n - 2];
                livePathPrefix += ` Q ${q.x} ${q.y} ${(q.x + p.x) / 2} ${(q.y + p.y) / 2}`;
            }
            return `${livePathPrefix} L ${p.x} ${p.y}`;
        }

        // 消した跡の形。判定（distToPolyline）と同じく、点を直線でつなぐ
        function cutPathD(pts) {
            if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y} L ${pts[0].x + 0.01} ${pts[0].y}`;
            return pts.map((p, i) => `${i ? 'L' : 'M'} ${p.x} ${p.y}`).join(' ');
        }

        // 手描きSVGレイヤーを生成（viewBoxはページのCSS座標系）
        function createDrawSVG(vw, vh) {
            const svg = document.createElementNS(SVGNS, 'svg');
            svg.setAttribute('class', 'drawing-svg');
            svg.setAttribute('viewBox', `0 0 ${vw} ${vh}`);
            svg.setAttribute('preserveAspectRatio', 'none');
            svg.dataset.uid = (drawSvgUid++);
            return svg;
        }

        // コマンド列からSVGを再構築。消しゴムは時系列マスクで扱い、
        // 「消した後に引いた線は消えない」というラスターと同じ挙動を保つ。
        function renderStrokesToSVG(svg, cmds) {
            if (!svg) return;
            while (svg.firstChild) svg.removeChild(svg.firstChild);
            const vb = svg.viewBox.baseVal;
            const vw = vb.width, vh = vb.height;
            const defs = document.createElementNS(SVGNS, 'defs');
            svg.appendChild(defs);
            const uid = svg.dataset.uid;

            const layers = [];
            let layerCount = 0, cutCount = 0;
            // ページ全体の抜き型が要るのは、古い作業データの消しゴム命令がある時だけ。無いのに付けると、
            // 書き込みの無いページまで描くたびに重くなる（12-27 スマホ）
            const needMask = (cmds || []).some(c => c.tool !== 'pen' && c.tool !== 'legacy_base64');
            function addLayer() {
                if (!needMask) {
                    const g = document.createElementNS(SVGNS, 'g');
                    svg.appendChild(g);
                    return { g };
                }
                const maskId = `dm-${uid}-${layerCount++}`;
                const mask = document.createElementNS(SVGNS, 'mask');
                mask.setAttribute('id', maskId);
                mask.setAttribute('maskUnits', 'userSpaceOnUse');
                mask.setAttribute('x', 0); mask.setAttribute('y', 0);
                mask.setAttribute('width', vw); mask.setAttribute('height', vh);
                const base = document.createElementNS(SVGNS, 'rect');
                base.setAttribute('x', 0); base.setAttribute('y', 0);
                base.setAttribute('width', vw); base.setAttribute('height', vh);
                base.setAttribute('fill', 'white');
                mask.appendChild(base);
                defs.appendChild(mask);
                const g = document.createElementNS(SVGNS, 'g');
                g.setAttribute('mask', `url(#${maskId})`);
                svg.appendChild(g);
                const layer = { g, mask };
                layers.push(layer);
                return layer;
            }
            let current = addLayer();

            function makePath(d, w, stroke, opacity) {
                const p = document.createElementNS(SVGNS, 'path');
                p.setAttribute('d', d);
                p.setAttribute('fill', 'none');
                p.setAttribute('stroke-linecap', 'round');
                p.setAttribute('stroke-linejoin', 'round');
                p.setAttribute('stroke-width', w);
                p.setAttribute('stroke', stroke);
                if (opacity != null) p.setAttribute('stroke-opacity', opacity);
                return p;
            }

            (cmds || []).forEach(cmd => {
                if (cmd.tool === 'legacy_base64') {
                    const img = document.createElementNS(SVGNS, 'image');
                    img.setAttribute('href', cmd.dataURL);
                    img.setAttributeNS('http://www.w3.org/1999/xlink', 'href', cmd.dataURL);
                    img.setAttribute('x', 0); img.setAttribute('y', 0);
                    img.setAttribute('width', vw); img.setAttribute('height', vh);
                    img.setAttribute('preserveAspectRatio', 'none');
                    current.g.appendChild(img);
                    return;
                }
                if (!cmd.points || cmd.points.length === 0) return;
                const d = strokePathD(cmd.points);
                if (cmd.tool === 'pen') {
                    const path = makePath(d, cmd.width, cmd.color, cmd.opacity);
                    path._box = pointsBBox(cmd.points, (parseFloat(cmd.width) || 1) / 2 + 1);
                    // この線だけに効く抜き型。範囲は線のまわりだけにして軽くする。なぞっている間（liveErase）も同じ物を使う
                    path._cutMask = () => {
                        if (path._mask) return path._mask;
                        const b = path._box, id = `dc-${uid}-${cutCount++}`;
                        const m = document.createElementNS(SVGNS, 'mask');
                        m.setAttribute('id', id);
                        m.setAttribute('maskUnits', 'userSpaceOnUse');
                        const box = document.createElementNS(SVGNS, 'rect');
                        [m, box].forEach(n => {
                            n.setAttribute('x', b.left); n.setAttribute('y', b.top);
                            n.setAttribute('width', b.right - b.left); n.setAttribute('height', b.bottom - b.top);
                        });
                        box.setAttribute('fill', 'white');
                        m.appendChild(box);
                        defs.appendChild(m);
                        path.setAttribute('mask', `url(#${id})`);
                        return (path._mask = m);
                    };
                    if (cmd.cuts && cmd.cuts.length) cmd.cuts.forEach(c => path._cutMask().appendChild(makePath(cutPathD(c.points), c.width, 'black', 1)));
                    current.g.appendChild(path);
                } else {
                    // 消しゴム：既存の全レイヤーを黒で削り、以後の描画は新レイヤーへ
                    layers.forEach(layer => layer.mask.appendChild(makePath(d, cmd.width, 'black', 1)));
                    current = addLayer();
                }
            });
        }

        // なぞっている間の消しゴム。触れた線の抜き型にだけ通り道を足す（ページ全体を描き直させない）
        let liveEraseNodes = [];
        function canLiveErase(svg) { return !svg.querySelector('mask[id^="dm-"], image'); }
        function liveErase(svg, live) {
            const w = parseFloat(live.getAttribute('stroke-width')), n = rawPenPoints.length;
            const near = pointsBBox(rawPenPoints.slice(Math.max(0, n - 2)), w / 2);
            svg.querySelectorAll('g > path').forEach(path => {
                if (!path._box || path._live || !bboxOverlap(path._box, near)) return;
                path._live = live.cloneNode();
                path._cutMask().appendChild(path._live);
                liveEraseNodes.push(path);
            });
            const d = live.getAttribute('d');
            liveEraseNodes.forEach(path => path._live.setAttribute('d', d));
        }
        // 途中でやめた時は、足した通り道を取り除いて元の見た目に戻す
        function clearLiveErase() {
            liveEraseNodes.forEach(path => { path._live.remove(); path._live = null; });
            liveEraseNodes = [];
        }

        // ===== 消しゴム：通った形のとおりに、そこだけ消す（12-27 ラヤンさん） =====
        // 線はベクターのまま、線ごとに「消した跡」（cuts：通り道と太さ）を持たせ、描く時にその形だけ抜く。
        // 消しゴムを紙の側に残すと、①線を動かすと消した所が復活する ②後から引いた線まで切れる
        // ③見えない消しゴムの線を選べてしまう、の3つが起きる。跡を線に持たせれば、線と一緒に動き、
        // 後から引いた線には効かず、選ばれることも無い。線の幅いっぱいに消えた所では線を分け、
        // 残った側を別々に動かせるようにする。全部消えた線は無くす。
        // （古い .amk に入っている eraser 命令は renderStrokesToSVG 側で従来どおり描ける）
        function distToPolyline(p, pts) {
            if (!pts || !pts.length) return Infinity;
            if (pts.length === 1) return Math.hypot(p.x - pts[0].x, p.y - pts[0].y);
            let m = Infinity;
            for (let i = 0; i < pts.length - 1; i++) {
                m = Math.min(m, distToSeg(p.x, p.y, pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y));
            }
            return m;
        }
        function pointsBBox(pts, pad) {
            let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
            pts.forEach(p => { l = Math.min(l, p.x); t = Math.min(t, p.y); r = Math.max(r, p.x); b = Math.max(b, p.y); });
            return { left: l - pad, top: t - pad, right: r + pad, bottom: b + pad };
        }
        function bboxOverlap(a, b) {
            return a.left <= b.right && a.right >= b.left && a.top <= b.bottom && a.bottom >= b.top;
        }
        // 指やマウスの細かい点を、形を変えない範囲で間引く（消した跡は直線でつないで描くので、角も変わらない）
        function simplifyPoints(pts, eps) {
            if (pts.length < 3) return pts;
            let maxD = -1, maxI = 0;
            const a = pts[0], b = pts[pts.length - 1];
            for (let i = 1; i < pts.length - 1; i++) {
                const d = distToSeg(pts[i].x, pts[i].y, a.x, a.y, b.x, b.y);
                if (d > maxD) { maxD = d; maxI = i; }
            }
            if (maxD <= eps) return [a, b];
            const left = simplifyPoints(pts.slice(0, maxI + 1), eps);
            const right = simplifyPoints(pts.slice(maxI), eps);
            return left.slice(0, -1).concat(right);
        }
        // 画面に描かれる曲線（strokePathD と同じ形）を、gap より細かい点の並びにする
        function flattenStroke(pts, gap) {
            if (pts.length < 2) return pts.map(p => ({ x: p.x, y: p.y }));
            const out = [{ x: pts[0].x, y: pts[0].y }];
            const line = (b) => {
                const a = out[out.length - 1], n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / gap);
                for (let k = 1; k <= n; k++) out.push({ x: a.x + (b.x - a.x) * k / n, y: a.y + (b.y - a.y) * k / n });
            };
            if (pts.length === 2) { line(pts[1]); return out; }
            for (let i = 1; i < pts.length - 1; i++) {
                const a = out[out.length - 1], q = pts[i];
                const b = { x: (q.x + pts[i + 1].x) / 2, y: (q.y + pts[i + 1].y) / 2 };
                const n = Math.ceil((Math.hypot(q.x - a.x, q.y - a.y) + Math.hypot(b.x - q.x, b.y - q.y)) / gap);
                for (let k = 1; k <= n; k++) {
                    const t = k / n, u = 1 - t;
                    out.push({ x: u * u * a.x + 2 * u * t * q.x + t * t * b.x, y: u * u * a.y + 2 * u * t * q.y + t * t * b.y });
                }
            }
            line(pts[pts.length - 1]);
            return out;
        }
        // その点が、消した跡のどれかに入っているか。slack は消し残りの細い糸を拾わないための余裕
        function insideCuts(p, cuts, slack) {
            return cuts.some(c => {
                const r = c.width / 2 + (slack || 0);
                const b = c._b || pointsBBox(c.points, 0);
                if (p.x < b.left - r || p.x > b.right + r || p.y < b.top - r || p.y > b.bottom + r) return false;
                return distToPolyline(p, c.points) <= r;
            });
        }
        // 1本のペン線から消しゴムの通った形を抜き、残った線の命令を返す
        function eraseFromStroke(cmd, cut) {
            const w = parseFloat(cmd.width) || 1, hw = w / 2;
            const F = flattenStroke(cmd.points, 2);
            const touch = (pts, c) => pts.some(p => insideCuts(p, [c], hw));
            if (!touch(F, cut)) return [cmd];
            const cuts = (cmd.cuts || []).concat(cut).map(c => ({ ...c, _b: pointsBBox(c.points, 0) }));
            const near = (p) => cuts.filter(c => insideCuts(p, [c], hw));
            const SL = 0.3, steps = Math.max(4, Math.ceil(w / 1.5));
            const dirAt = (i) => {
                const a = F[Math.max(0, i - 1)], b = F[Math.min(F.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
                return { x: (b.x - a.x) / l, y: (b.y - a.y) / l };
            };
            // 線を横に切った所が全部消えているか
            const acrossGone = (i) => {
                const n = near(F[i]); if (!n.length) return false;
                const d = dirAt(i);
                for (let k = 0; k <= steps; k++) {
                    const o = -hw + w * k / steps;
                    if (!insideCuts({ x: F[i].x - d.y * o, y: F[i].y + d.x * o }, n, SL)) return false;
                }
                return true;
            };
            // 点のまわりの丸が全部消えているか（線の端の丸み）
            const discGone = (i) => {
                const n = near(F[i]); if (!n.length) return false;
                for (let r = 0; r <= 4; r++) for (let k = 0; k < 24; k++) {
                    const a = k * Math.PI / 12, x = Math.cos(a) * hw * r / 4, y = Math.sin(a) * hw * r / 4;
                    if (!insideCuts({ x: F[i].x + x, y: F[i].y + y }, n, SL)) return false;
                }
                return true;
            };
            const last = F.length - 1;
            const gone = F.map((p, i) => (i === 0 || i === last) ? discGone(i) : acrossGone(i));
            // 細い消しゴムで太い線を切った時など、切れ目が線の端の丸みより狭い所は分けない
            // （分けると、丸みが切れ目の向こうへはみ出す）。見た目は跡で抜くので同じ
            for (let i = 1; i < last; i++) {
                if (!gone[i] || gone[i - 1]) continue;
                let e = i; while (e < last && gone[e + 1]) e++;
                if (e < last && Math.hypot(F[e + 1].x - F[i - 1].x, F[e + 1].y - F[i - 1].y) < hw) {
                    for (let k = i; k <= e; k++) gone[k] = false;
                }
                i = e;
            }
            const clean = (pts, points) => {
                const own = cuts.filter(c => touch(pts, c)).map(c => ({ points: c.points, width: c.width }));
                const out = Object.assign({}, cmd, { points });
                if (own.length) out.cuts = own; else delete out.cuts;
                return out;
            };
            if (!gone.includes(true)) return [clean(F, cmd.points)];
            const runs = []; let run = [];
            F.forEach((p, i) => { if (!gone[i]) run.push(p); else { if (run.length) runs.push(run); run = []; } });
            if (run.length) runs.push(run);
            return runs.map(r => clean(r, r));
        }
        // 線の点と、線に付いた消した跡を、同じ動かし方で置き直す（from は動かす前の points と cuts）
        function placeStroke(cmd, from, f, scale) {
            cmd.points = from.points.map(f);
            if (from.cuts) cmd.cuts = from.cuts.map(c => ({ width: c.width * (scale || 1), points: c.points.map(f) }));
        }
        function applyEraser(idx, eraserPts, radius) {
            const cmds = window.canvasDrawings[idx] || [];
            // 画像として取り込んだ古い手描きが混じっている時だけ、従来のマスク方式へ退避する
            // （画像は幾何的に切れないため）
            if (cmds.some(c => c.tool === 'legacy_base64')) {
                cmds.push({ tool: 'eraser', points: eraserPts, width: radius * 2 });
                window.canvasDrawings[idx] = cmds;
                return;
            }
            const cut = { points: simplifyPoints(eraserPts, 0.25), width: radius * 2 };
            const eb = pointsBBox(eraserPts, radius);
            const next = [];
            cmds.forEach(cmd => {
                if (cmd.tool !== 'pen' || !cmd.points || !cmd.points.length) { next.push(cmd); return; }
                const cb = pointsBBox(cmd.points, (parseFloat(cmd.width) || 1) / 2);
                if (!bboxOverlap(cb, eb)) { next.push(cmd); return; }
                next.push(...eraseFromStroke(cmd, cut));
            });
            window.canvasDrawings[idx] = next;
        }
        // 引き終わった1本を確定する（ペンは足す、消しゴムは切る）
        function commitPenStroke(idx, actualTool) {
            if (!window.canvasDrawings[idx]) window.canvasDrawings[idx] = [];
            if (actualTool === 'eraser') {
                if (rawPenPoints.length) applyEraser(idx, rawPenPoints, parseFloat(penWidthInput.value) / 2);
                // 番号がずれるので、線の選択は畳んでおく
                if (typeof deselectStroke === 'function') deselectStroke();
                if (typeof clearMultiStrokeSelection === 'function') clearMultiStrokeSelection();
            } else {
                window.canvasDrawings[idx].push({
                    tool: actualTool,
                    points: rawPenPoints,
                    width: parseFloat(penWidthInput.value),
                    color: toolColors['pen'],
                    opacity: penOpacityInput.value
                });
            }
        }

        // ===== ペン線の選択（JSによる距離判定。消しゴムの部分削りは不変） =====
        function eventToSvgLocal(svg, e) {
            const rect = svg.getBoundingClientRect();
            const vb = svg.viewBox.baseVal;
            const sx = rect.width ? vb.width / rect.width : 1;
            const sy = rect.height ? vb.height / rect.height : 1;
            return { x: (e.clientX - rect.left) * sx, y: (e.clientY - rect.top) * sy };
        }
        function distToSeg(px, py, ax, ay, bx, by) {
            const dx = bx - ax, dy = by - ay;
            const len2 = dx * dx + dy * dy;
            let t = len2 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
            t = Math.max(0, Math.min(1, t));
            const cx = ax + t * dx, cy = ay + t * dy;
            return Math.hypot(px - cx, py - cy);
        }
        // クリック位置にあるペン線を探す（上に描いた線を優先）
        function findStrokeAt(e) {
            const page = e.target.closest('.pdf-page');
            const svg = page ? page.querySelector('.drawing-svg') : workspace.querySelector('.drawing-svg');
            if (!svg) return null;
            const loc = eventToSvgLocal(svg, e);
            const idx = parseInt(svg.dataset.canvasIndex);
            const cmds = window.canvasDrawings[idx] || [];
            for (let i = cmds.length - 1; i >= 0; i--) {
                const cmd = cmds[i];
                if (cmd.tool !== 'pen' || !cmd.points || !cmd.points.length) continue;
                const thresh = (parseFloat(cmd.width) || 4) / 2 + 6;
                let hit = false;
                if (cmd.points.length === 1) {
                    const p = cmd.points[0];
                    if (Math.hypot(loc.x - p.x, loc.y - p.y) <= thresh) hit = true;
                } else {
                    for (let j = 0; j < cmd.points.length - 1; j++) {
                        if (distToSeg(loc.x, loc.y, cmd.points[j].x, cmd.points[j].y, cmd.points[j + 1].x, cmd.points[j + 1].y) <= thresh) { hit = true; break; }
                    }
                }
                if (hit && cmd.cuts && insideCuts(loc, cmd.cuts)) hit = false;   // 消した所を押しても掴まない
                if (hit) return { svg, index: i };
            }
            return null;
        }
        function currentStrokeCmd() {
            if (!selectedStroke) return null;
            const idx = parseInt(selectedStroke.svg.dataset.canvasIndex);
            return (window.canvasDrawings[idx] || [])[selectedStroke.index] || null;
        }
        function clearStrokeHighlight() {
            document.querySelectorAll('.stroke-sel-box, .stroke-center, .stroke-handle').forEach(n => n.remove());
        }
        // 選択中のペン線には、中心線と両端のつまみを出す（外接四角形は出さない）
        function showStrokeHighlight() {
            clearStrokeHighlight();
            const cmd = currentStrokeCmd();
            if (!cmd || !cmd.points || !cmd.points.length) return;
            const svg = selectedStroke.svg;

            const center = document.createElementNS(SVGNS, 'path');
            center.setAttribute('class', 'stroke-center');
            center.setAttribute('d', cmd.points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' '));
            center.setAttribute('fill', 'none');
            center.setAttribute('stroke', centerLineColorFor(hexToRgba(cmd.color || '#000000', cmd.opacity === undefined ? 1 : cmd.opacity)));
            center.setAttribute('stroke-width', '1');
            center.setAttribute('vector-effect', 'non-scaling-stroke');
            center.setAttribute('pointer-events', 'none');
            svg.appendChild(center);

            // つまみの見た目の大きさを画面上で一定に保つ
            const rect = svg.getBoundingClientRect();
            const vb = svg.viewBox.baseVal;
            const unit = rect.width ? vb.width / rect.width : 1;
            const ends = [{ pos: 'start', p: cmd.points[0] }, { pos: 'end', p: cmd.points[cmd.points.length - 1] }];
            ends.forEach(({ pos, p }) => {
                const c = document.createElementNS(SVGNS, 'circle');
                c.setAttribute('class', 'stroke-handle');
                c.dataset.end = pos;
                c.setAttribute('cx', p.x); c.setAttribute('cy', p.y);
                c.setAttribute('r', 2.5 * unit);
                c.setAttribute('fill', '#ffffff');
                c.setAttribute('stroke', '#3b82f6');
                c.setAttribute('stroke-width', '1');
                c.setAttribute('vector-effect', 'non-scaling-stroke');
                c.style.pointerEvents = 'auto';
                c.style.cursor = 'crosshair';
                svg.appendChild(c);
            });
        }
        function selectStroke(hit) {
            window.deselectCurrent();
            selectedStroke = hit;
            showStrokeHighlight();
            updateToolbar();
        }
        function deselectStroke() {
            selectedStroke = null;
            clearStrokeHighlight();
        }
        function reRenderStrokeSvg() {
            if (!selectedStroke) return;
            const idx = parseInt(selectedStroke.svg.dataset.canvasIndex);
            renderStrokesToSVG(selectedStroke.svg, window.canvasDrawings[idx] || []);
            showStrokeHighlight();
        }
        function deleteSelectedStroke() {
            if (!selectedStroke) return false;
            const idx = parseInt(selectedStroke.svg.dataset.canvasIndex);
            const cmds = window.canvasDrawings[idx];
            if (cmds && selectedStroke.index < cmds.length) cmds.splice(selectedStroke.index, 1);
            const svg = selectedStroke.svg;
            deselectStroke();
            renderStrokesToSVG(svg, window.canvasDrawings[idx] || []);
            window.saveState();
            return true;
        }
        // ===== ペン線の範囲選択（box_select で複数のストロークをまとめて選ぶ） =====
        // 1本のストロークの外接矩形を workspace 座標（ズーム前）で返す
        function strokeWorkspaceBBox(sel) {
            const idx = parseInt(sel.svg.dataset.canvasIndex);
            const cmd = (window.canvasDrawings[idx] || [])[sel.index];
            if (!cmd || !cmd.points || !cmd.points.length) return null;
            const xs = cmd.points.map(p => p.x), ys = cmd.points.map(p => p.y);
            const pad = (cmd.width || 2) / 2 + 3;
            const wsRect = workspace.getBoundingClientRect();
            const sRect = sel.svg.getBoundingClientRect();
            const z = zoomLevel || 1;
            const offX = (sRect.left - wsRect.left) / z;
            const offY = (sRect.top - wsRect.top) / z;
            const minX = Math.min(...xs), maxX = Math.max(...xs);
            const minY = Math.min(...ys), maxY = Math.max(...ys);
            return { left: minX + offX - pad, top: minY + offY - pad, right: maxX + offX + pad, bottom: maxY + offY + pad };
        }
        function clearMultiStrokeSelection() {
            document.querySelectorAll('.stroke-multi-sel').forEach(n => n.remove());
            selectedStrokes = [];
        }
        function renderMultiStrokeSelection() {
            document.querySelectorAll('.stroke-multi-sel').forEach(n => n.remove());
            selectedStrokes.forEach(sel => {
                const bb = strokeWorkspaceBBox(sel);
                if (!bb) return;
                const box = document.createElement('div');
                box.className = 'stroke-multi-sel';
                box.style.left = bb.left + 'px';
                box.style.top = bb.top + 'px';
                box.style.width = (bb.right - bb.left) + 'px';
                box.style.height = (bb.bottom - bb.top) + 'px';
                workspace.appendChild(box);
            });
        }
        // 範囲選択した線をまとめて動かすための下ごしらえ。
        // 今の点を控えておき、ドラッグ中は「控え＋ずれ」で置き直す。
        function beginStrokesDrag() {
            if (!selectedStrokes.length) return null;
            const items = [];
            selectedStrokes.forEach(s => {
                const idx = parseInt(s.svg.dataset.canvasIndex);
                const cmd = (window.canvasDrawings[idx] || [])[s.index];
                if (cmd && cmd.points) items.push({ svg: s.svg, cmd, orig: { points: cmd.points, cuts: cmd.cuts } });
            });
            return items.length ? items : null;
        }
        function applyStrokesDrag(items, dx, dy) {
            const svgs = new Set();
            items.forEach(it => {
                placeStroke(it.cmd, it.orig, p => ({ x: p.x + dx, y: p.y + dy }));
                svgs.add(it.svg);
            });
            svgs.forEach(svg => {
                const idx = parseInt(svg.dataset.canvasIndex);
                renderStrokesToSVG(svg, window.canvasDrawings[idx] || []);
            });
            renderMultiStrokeSelection();
        }
        // 押した場所が、範囲選択した線の囲みの中か
        function insideSelectedStrokes(x, y) {
            return selectedStrokes.some(s => {
                const bb = strokeWorkspaceBBox(s);
                return bb && x >= bb.left && x <= bb.right && y >= bb.top && y <= bb.bottom;
            });
        }
        function deleteMultiStrokes() {
            if (!selectedStrokes.length) return false;
            const bySvg = new Map();
            selectedStrokes.forEach(s => { const a = bySvg.get(s.svg) || []; a.push(s.index); bySvg.set(s.svg, a); });
            bySvg.forEach((indices, svg) => {
                const idx = parseInt(svg.dataset.canvasIndex);
                const cmds = window.canvasDrawings[idx];
                if (!cmds) return;
                indices.sort((a, b) => b - a).forEach(i => { if (i < cmds.length) cmds.splice(i, 1); });
                renderStrokesToSVG(svg, window.canvasDrawings[idx] || []);
            });
            clearMultiStrokeSelection();
            return true;
        }
        function nudgeSelectedStroke(dx, dy) {
            const cmd = currentStrokeCmd();
            if (!cmd) return;
            placeStroke(cmd, cmd, p => ({ x: p.x + dx, y: p.y + dy }));
            reRenderStrokeSvg();
            clearTimeout(nudgeSaveTimer);
            nudgeSaveTimer = setTimeout(() => window.saveState(), 400);
        }
        function duplicateSelectedStroke() {
            const cmd = currentStrokeCmd();
            if (!cmd) return;
            const idx = parseInt(selectedStroke.svg.dataset.canvasIndex);
            const copy = JSON.parse(JSON.stringify(cmd));
            // 貼り付けと同じく、線の左上をカーソル位置に合わせる
            let dx = 12, dy = 12;
            if (lastMouseWs && copy.points.length) {
                dx = lastMouseWs.x - Math.min(...copy.points.map(p => p.x));
                dy = lastMouseWs.y - Math.min(...copy.points.map(p => p.y));
            }
            placeStroke(copy, copy, p => ({ x: p.x + dx, y: p.y + dy }));
            window.canvasDrawings[idx].push(copy);
            const svg = selectedStroke.svg;
            selectedStroke = { svg, index: window.canvasDrawings[idx].length - 1 };
            renderStrokesToSVG(svg, window.canvasDrawings[idx]);
            showStrokeHighlight();
            window.saveState();
        }

        /* 古い .amk の手描きは1枚の画像として入っている。画像は読み込みを待たないと描けないので、
           この場合だけ Promise を返す。呼ぶ側は executeCanvasCommands で待つこと
           （待たずに合成すると、書き出しに手描きが1本も写らない）。 */
        function executeCanvasCommand(ctx, cmd) {
            if (cmd.tool === 'legacy_base64') {
                return new Promise(resolve => {
                    const img = new Image();
                    const draw = () => {
                        ctx.save();
                        ctx.setTransform(1, 0, 0, 1, 0, 0);
                        ctx.globalCompositeOperation = 'source-over';
                        // 画面と同じく、描く面いっぱいに引き伸ばす（元は当時の表示サイズで撮った画像）
                        ctx.drawImage(img, 0, 0, ctx.canvas.width, ctx.canvas.height);
                        ctx.restore();
                        resolve();
                    };
                    img.onload = draw;
                    img.onerror = () => { console.error('古い手描き画像を読めませんでした'); resolve(); };
                    img.src = cmd.dataURL;
                });
            }

            const pts = cmd.points;
            if (!pts || pts.length === 0) return;

            // 消した跡のある線は、別の面で線を描いて跡を抜いてから重ねる（下にある他の線まで抜かないように）
            if (cmd.tool === 'pen' && cmd.cuts && cmd.cuts.length) {
                const m = ctx.getTransform(), b = pointsBBox(pts, (parseFloat(cmd.width) || 1) / 2 + 1);
                const x0 = Math.max(0, Math.floor(b.left * m.a + m.e)), y0 = Math.max(0, Math.floor(b.top * m.d + m.f));
                const x1 = Math.min(ctx.canvas.width, Math.ceil(b.right * m.a + m.e)), y1 = Math.min(ctx.canvas.height, Math.ceil(b.bottom * m.d + m.f));
                if (x1 <= x0 || y1 <= y0) return;
                const cv = document.createElement('canvas'); cv.width = x1 - x0; cv.height = y1 - y0;
                const c2 = cv.getContext('2d');
                c2.setTransform(m.a, 0, 0, m.d, m.e - x0, m.f - y0);
                executeCanvasCommand(c2, { ...cmd, cuts: null });
                c2.globalCompositeOperation = 'destination-out';
                c2.strokeStyle = '#000'; c2.lineCap = c2.lineJoin = 'round';
                cmd.cuts.forEach(c => { c2.lineWidth = c.width; c2.stroke(new Path2D(cutPathD(c.points))); });
                ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'source-over';
                ctx.drawImage(cv, x0, y0); ctx.restore();
                cv.width = 0;
                return;
            }

            ctx.beginPath();
            ctx.lineWidth = cmd.width;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            if (cmd.tool === 'pen') {
                ctx.globalCompositeOperation = 'source-over';
                ctx.strokeStyle = hexToRgba(cmd.color, cmd.opacity);
            } else { 
                ctx.globalCompositeOperation = 'destination-out';
                ctx.strokeStyle = 'rgba(0,0,0,1)';
            }

            ctx.moveTo(pts[0].x, pts[0].y);
            if (pts.length < 3) {
                ctx.lineTo((pts[1] || pts[0]).x + 0.01, (pts[1] || pts[0]).y + 0.01);
            } else {
                for (let i = 1; i < pts.length - 1; i++) {
                    const midX = (pts[i].x + pts[i + 1].x) / 2;
                    const midY = (pts[i].y + pts[i + 1].y) / 2;
                    ctx.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY);
                }
                ctx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
            }
            ctx.stroke();
        }

        // 手描きを順に描く。画像（古い .amk）が混じっていれば、その読み込みを待ってから次へ進む
        async function executeCanvasCommands(ctx, cmds) {
            for (const cmd of (cmds || [])) {
                const pending = executeCanvasCommand(ctx, cmd);
                if (pending && typeof pending.then === 'function') await pending;
            }
        }

