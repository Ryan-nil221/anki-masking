// ===== 90-markflag.js : 間違えた所の印（12-06 利用者の要望・ラヤンさん） =====
// 学習モードでめくった時と、編集中に黒塗りを選んだ時に、上の辺の真ん中の少し上へ旗（フラグ）のボタンを出し、
// 押すと枠が黄色のフラグを付け外しする。パソコンは右クリック、指は学習モードの長押しでも付け外しできる。
(function () {
    const flag = document.createElement('button');
    flag.id = 'mask-flag';
    flag.type = 'button';
    flag.title = 'フラグを付ける';
    flag.setAttribute('aria-label', 'フラグを付ける');
    flag.innerHTML = '<span class="material-symbols-outlined icon-filled">flag</span>';
    workspace.appendChild(flag);

    let current = null;      // 旗が指している黒塗り
    let hideTimer = 0;
    const inFocus = () => document.body.classList.contains('focus-mode');
    const isMarked = (m) => m && m.dataset.marked === '1';

    function setHold(m, on) {
        if (!m) return;
        window.groupOf(m).forEach(x => x.classList.toggle('flag-hold', on));
    }
    function place(m) {
        // 上の辺の真ん中の少し上に出す（12-06 ラヤンさん。右上は角の丸と回すカーソルに被るため）。
        // 結合した黒塗りは仲間全体の上に、回した黒塗りは見た目の箱で測る
        const ws = workspace.getBoundingClientRect();
        let left = Infinity, right = -Infinity, top = Infinity;
        window.groupOf(m).forEach(x => { const r = x.getBoundingClientRect(); left = Math.min(left, r.left); right = Math.max(right, r.right); top = Math.min(top, r.top); });
        const z = zoomLevel || 1;
        const size = flag.offsetWidth || 30;
        // 見えている範囲からはみ出す時は内側へ寄せる
        const view = workspaceContainer.getBoundingClientRect();
        let sx = (left + right) / 2 - size / 2, sy = top - size - 12;
        sx = Math.max(view.left + 4, Math.min(sx, view.right - size - 4)); sy = Math.max(sy, view.top + 4);
        flag.style.left = ((sx - ws.left) / z) + 'px';
        flag.style.top = ((sy - ws.top) / z) + 'px';
    }
    function refresh() {
        const on = isMarked(current);
        flag.classList.toggle('on', on);
        const label = on ? 'フラグを外す' : 'フラグを付ける';
        flag.title = label; flag.setAttribute('aria-label', label);
    }
    function show(m) {
        clearTimeout(hideTimer);
        if (current && current !== m) setHold(current, false);
        current = m;
        flag.classList.add('show');
        refresh();
        place(m);
    }
    function hide() {
        clearTimeout(hideTimer);
        if (current) setHold(current, false);
        current = null;
        flag.classList.remove('show');
    }
    function toggleMark(m) {
        const on = !isMarked(m);
        window.groupOf(m).forEach(x => { if (on) x.dataset.marked = '1'; else delete x.dataset.marked; });
        if (m === current) refresh();
        window.saveState();
    }

    // パソコン：めくる（乗せる）と旗が出る。旗へ移る間は少し待ち、旗の上にいる間はめくったままにする
    // 指のタップでもブラウザは mouseover を出すので、マウスの時だけ拾う（指は下の afterTapReveal）
    workspace.addEventListener('pointerover', (e) => {
        if (e.pointerType !== 'mouse' || !inFocus() || window.isMasksHidden) return;
        const m = e.target.closest && e.target.closest('.mask');
        if (m) show(m);
    });
    workspace.addEventListener('pointerout', (e) => {
        if (e.pointerType !== 'mouse' || !inFocus() || !current) return;
        const to = e.relatedTarget;
        if (to && (to === flag || flag.contains(to))) return;
        if (to && to.closest && to.closest('.mask') && window.groupOf(current).includes(to.closest('.mask'))) return;
        // 旗と黒塗りの間は旗の当たりでつないであるので（style.css）、旗へ向かう時は旗に入る。
        // それ以外へ離れた時は、待たずに消す（12-06 ラヤンさん「消えるのが遅れる」）
        clearTimeout(hideTimer);
        hideTimer = setTimeout(() => { if (!flag.matches(':hover')) hide(); }, 40);
    });
    // 乗せて出し、離して消すのは学習モードだけ。編集中は選んでいる間ずっと出しておく（12-06 ラヤンさん「旗から上へ外すと消える」）
    flag.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'mouse' || !inFocus()) return; clearTimeout(hideTimer); setHold(current, true); });
    flag.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'mouse' || !inFocus()) return; hideTimer = setTimeout(() => { if (!current || !current.matches(':hover')) hide(); }, 40); });

    flag.addEventListener('pointerdown', (e) => { e.stopPropagation(); });
    flag.addEventListener('click', (e) => {
        e.preventDefault(); e.stopPropagation();
        if (current) toggleMark(current);
    });

    // パソコン：黒塗りを右クリックでも付け外し（学習モードでも編集中でも・12-06 ラヤンさん）
    workspace.addEventListener('contextmenu', (e) => {
        const m = e.target.closest && e.target.closest('.mask');
        if (!m) return;
        e.preventDefault();
        toggleMark(m);
        if (inFocus() || (typeof selectedElements !== 'undefined' && selectedElements.includes(m))) show(m);
    });

    // 指：長押し（0.5秒・ほとんど動かさない）で付け外し。長押しの後は、離してもめくらない
    let lp = null;
    function startLongPress(m, e) {
        cancelLongPress();
        lp = { m, x: e.clientX, y: e.clientY, id: e.pointerId,
            t: setTimeout(() => {
                if (!lp) return;
                toggleMark(lp.m);
                // 60-input.js の「離したらめくる」を止める
                if (typeof focusTapMask !== 'undefined') { focusTapMask = null; focusTapStart = null; }
                if (navigator.vibrate) try { navigator.vibrate(15); } catch (_) {}
                show(lp.m);
                lp = null;
            }, 500) };
    }
    function cancelLongPress() { if (lp) { clearTimeout(lp.t); lp = null; } }
    document.addEventListener('pointermove', (e) => {
        if (lp && e.pointerId === lp.id && Math.hypot(e.clientX - lp.x, e.clientY - lp.y) > 8) cancelLongPress();
    }, true);
    document.addEventListener('pointerup', cancelLongPress, true);
    document.addEventListener('pointercancel', cancelLongPress, true);

    // 指：タップでめくったら旗を出し、伏せ直したらしまう
    function afterTapReveal(m) {
        if (m.classList.contains('revealed')) show(m);
        else if (current && window.groupOf(current).includes(m)) hide();
    }

    // 編集中：黒塗り（結合したものは仲間ごと）を選んだら、学習モードと同じ旗を出す（12-06 ラヤンさん）
    function selectedMask() {
        if (inFocus() || typeof selectedElements === 'undefined' || !selectedElements.length) return null;
        const first = selectedElements[0];
        if (!first.classList || !first.classList.contains('mask')) return null;
        const grp = window.groupOf(first);
        return selectedElements.every(x => grp.includes(x)) ? first : null;
    }
    function syncSelection() {
        if (inFocus()) return;
        const m = selectedMask();
        if (m) { if (current !== m || !flag.classList.contains('show')) show(m); else place(m); }
        else if (current) hide();
    }
    const origUpdateToolbar = window.updateToolbar;
    if (typeof origUpdateToolbar === 'function') {
        window.updateToolbar = function () { const r = origUpdateToolbar.apply(this, arguments); syncSelection(); return r; };
    }
    // 動かす・大きさを変える・回す間も、旗が黒塗りに付いていくように毎コマ測り直す
    (function follow() {
        if (current && flag.classList.contains('show') && !inFocus()) {
            if (!current.isConnected || !selectedMask()) hide(); else place(current);
        }
        requestAnimationFrame(follow);
    })();

    window.maskFlag = { show, hide, afterTapReveal, startLongPress };
})();
