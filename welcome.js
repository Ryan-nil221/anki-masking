// 最初の案内（12-27 ラヤンさん「最初の数秒が大事。動きは黒塗りが外れる所だけ。実際の画面に合わせる」）
// 本物の画面の写真に黒塗りを重ね、触れる→答えが見える だけを繰り返す（目のボタンの動きと始めるボタンは、12-27 ラヤンさんの指示で外した）。出す・閉じる・二度と出さない は 75-welcome.js のまま。
(()=>{
  const ov=document.getElementById('welcome-overlay'),d=document.getElementById('wl-demo'); if(!ov||!d)return;
  const cur=d.querySelector('.wl-cur'),calm=matchMedia('(prefers-reduced-motion:reduce)'),touch=matchMedia('(hover:none)'),dark=matchMedia('(prefers-color-scheme:dark)');   // 端末がダークの時は暗い画面の写真を出す（12-27）
  const phone=()=>document.documentElement.classList.contains('phone-desktop')||innerWidth<=600, scr=()=>d.querySelector(phone()?'.wl-ph':'.wl-pc');
  let T=[],on=false,own=false,shown=null;
  const at=(ms,f)=>T.push(setTimeout(f,ms)), clear=()=>{T.forEach(clearTimeout);T=[]};
  const load=()=>{const s=scr();if(s!==shown){shown=s;s.querySelectorAll('img[data-src]').forEach(i=>{i.src=(window.ankiTheme?ankiTheme.isDark():dark.matches)&&i.dataset.dark||i.dataset.src;i.removeAttribute('data-src')})}return Promise.all([...s.querySelectorAll('img')].map(i=>i.decode().catch(()=>{})))};
  // カーソルは縦の1本の線の上だけを、上から下へ短く動く（12-27 ラヤンさん「シュシュってもっとシンプルに」）。横の位置は4つの黒塗りが全部かかる所
  const go=(m,x,fy,ms)=>{const a=d.getBoundingClientRect(),r=m.getBoundingClientRect();cur.style.transitionDuration=ms+'ms,150ms';cur.style.transform=`translate(${x}px,${r.top-a.top+r.height*fy}px)`};
  const close=()=>d.querySelectorAll('.wl-m.open').forEach(m=>m.classList.remove('open'));
  function play(){
    clear();own=false;close();const s=scr(),M=[...s.querySelectorAll('.wl-m')].slice(0,4);
    if(calm.matches){M[0].classList.add('open');return}
    const x=Math.min(...M.map(m=>m.getBoundingClientRect().right))-d.getBoundingClientRect().left-M[0].offsetHeight*.3,fy=touch.matches?1.12:.75;
    go(M[0],x,-1,0);cur.classList.add('show');
    let t=300;M.forEach(m=>{at(t,()=>go(m,x,fy,500));at(t+330,()=>{close();m.classList.add('open')});t+=1500});
    at(t+150,()=>{close();cur.classList.remove('show')});at(t+900,play);
  }
  // 自分で触ったら動きを止めて、そのまま試せるようにする。マウスは乗せている間だけ、指は押すたびに
  const take=()=>{if(own)return;own=true;clear();close();cur.classList.remove('show')};
  d.addEventListener('pointerover',e=>{const m=e.target.closest('.wl-m');if(e.pointerType==='mouse'&&m){take();close();m.classList.add('open')}});
  d.addEventListener('pointerout',e=>{const m=e.target.closest('.wl-m');if(e.pointerType==='mouse'&&m&&own)m.classList.remove('open')});
  let byMouse=false;d.addEventListener('pointerdown',e=>{byMouse=e.pointerType==='mouse'});
  d.addEventListener('click',e=>{const m=e.target.closest('.wl-m');if(!m||byMouse)return;const o=own&&m.classList.contains('open');if(!own)take();m.classList.toggle('open',!o)});
  const run=()=>{clear();load().then(()=>{if(on)play()})};
  const watch=()=>{const v=ov.style.display==='flex';if(v&&!on){on=true;run()}else if(!v&&on){on=false;clear()}};
  let seen=false;try{seen=!!localStorage.getItem('ankimasking.welcomeSeen')}catch(_){}
  if(!seen)load();   // 案内が出る前に写真を読み始める
  addEventListener('resize',()=>{if(on&&scr()!==shown)run()});
  new MutationObserver(watch).observe(ov,{attributes:true,attributeFilter:['style']});watch();
})();
