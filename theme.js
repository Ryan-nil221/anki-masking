// ライトモードとダークモードの切り替え（12-29 太郎さん）。見た目の指定（CSS）のすぐ後に読む。
// 暗い色は、CSS の「端末がダークの時だけ」の段（prefers-color-scheme）に全部書いてある。ここでは、その段を効かせるかどうかだけを替える。
// 何も選んでいない間は端末の設定に合わせる。端末と同じ方に戻したら、選んだことを忘れて、また端末に合わせる。
(function () {
    const KEY = 'ankimasking.theme', device = matchMedia('(prefers-color-scheme: dark)'), found = [];
    const collect = (rules) => { for (const r of rules) { if (r.media && /prefers-color-scheme/.test(r.media.mediaText)) found.push([r, r.media.mediaText]); if (r.cssRules) collect(r.cssRules); } };
    for (const s of document.styleSheets) { try { collect(s.cssRules); } catch (_) {} }   // よそのサイトの CSS は読めない（暗い色も持っていない）

    let picked = null;
    const read = () => { try { const v = localStorage.getItem(KEY); picked = v === 'dark' || v === 'light' ? v : null; } catch (_) {} };
    const isDark = () => picked ? picked === 'dark' : device.matches;
    function apply() {
        for (const [r, text] of found) r.media.mediaText = !picked ? text
            : text.replace(/\(\s*prefers-color-scheme\s*:\s*(dark|light)\s*\)/g, (_, v) => v === picked ? '(min-width: 0px)' : '(max-width: 0px)');
        document.documentElement.style.colorScheme = picked || '';
        label();
    }
    function label() {
        const text = isDark() ? 'ライトモードにする' : 'ダークモードにする', icon = isDark() ? 'light_mode' : 'dark_mode';
        const b = document.getElementById('btn-theme'), li = document.getElementById('menu-theme');
        if (b) { b.title = text; b.setAttribute('aria-label', text); b.firstElementChild.textContent = icon; }
        if (li) { li.firstElementChild.textContent = icon; li.lastElementChild.textContent = text; }
    }
    function toggle() {
        const next = isDark() ? 'light' : 'dark';
        picked = (next === 'dark') === device.matches ? null : next;
        try { picked ? localStorage.setItem(KEY, picked) : localStorage.removeItem(KEY); } catch (_) {}
        apply();
        if (window.track) window.track('theme', { state: next });
    }
    read(); apply();
    device.addEventListener('change', apply);
    addEventListener('storage', (e) => { if (e.key === KEY || e.key === null) { read(); apply(); } });   // ほかのタブで替えた時もそろえる
    document.addEventListener('DOMContentLoaded', () => { label(); const b = document.getElementById('btn-theme'); if (b) b.addEventListener('click', toggle); });
    window.ankiTheme = { isDark };
})();
