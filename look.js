/* 選んでいる道具の白い印を、伸びながら移す。設定の板が開いている間は、印と板を1枚の白い面につなぐ */
// 白いピルが動く速さは全部ここで決める（12-27：道具の帯の前の速さ 340/190 より少し速く、どのピルも同じ）。MOVE＝着くまで、HEAD＝先に進む側が着くまで（ミリ秒）
const LOOK_MOVE=280, LOOK_HEAD=155;
(function(){
  const box=document.getElementById('floating-tools-container'), sw=box.querySelector('.tool-switch'), props=document.getElementById('floating-properties');
  const calm=matchMedia('(prefers-reduced-motion: reduce)');
  const blob=document.createElement('div'); blob.className='look-blob'; sw.prepend(blob);
  // 選んだ印と設定の板を、1枚の白い形として毎コマ描く（12-27 ラヤンさん「自然にくっつくように」）。印が右へ伸び、上下にふくらんで板になる。閉じる時は同じ道で戻る
  const drop=document.createElement('div'); drop.id='look-drop'; drop.innerHTML='<b></b><svg width="1" height="1"><path style="fill:var(--w);stroke:var(--line)" stroke-width="1"/></svg>'; blob.after(drop);
  const shade=drop.firstChild, skin=drop.querySelector('path'); let goal=null, real=null, gFrom=null, gT=1, swapAt=-1e9, rows=new Map(), slip=new Map(), cols=new Map(), xslip=new Map();
  const labels=[...sw.querySelectorAll('label[for^="tool-"]')];
  let cur=null, raf=0, open=false, target='', openX=0, openY=0;
  const penIcon=document.querySelector('label[for=tool-pen] .material-symbols-outlined'), modeIcon=document.querySelector('label[for=pen-mode-draw] .material-symbols-outlined');
  if(modeIcon){modeIcon.textContent='brush';modeIcon.classList.remove('icon-filled')}   // ペンの絵は、左の一覧と設定の中で同じにする
  function paintPen(){
    const era=(document.querySelector('input[name="penMode"]:checked')||{}).value==='eraser';
    const pi=era?'ink_eraser':'brush'; if(penIcon&&penIcon.textContent!==pi)penIcon.textContent=pi;   // 選んでいる方（ペン・消しゴム）を左の一覧にも出す
  }
  ['pointerup','change','input','keyup'].forEach(e=>document.addEventListener(e,()=>setTimeout(paintPen,0),true));
  
  const outQ=t=>1-Math.pow(1-t,3), inOut=t=>t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2;
  const calmGo=t=>(1-(1+7*t)*Math.exp(-7*t))/(1-8*Math.exp(-7));   // 弾まないばね。静かに出て、すっと止まる
  const lab=()=>{const r=sw.querySelector('input[name="currentTool"]:checked');return r&&sw.querySelector('label[for="'+r.id+'"]')};
  const rect=l=>({l:l.offsetLeft,t:l.offsetTop,r:l.offsetLeft+l.offsetWidth,b:l.offsetTop+l.offsetHeight});
  function draw(){
    if(!cur)return;
    blob.style.transform='translate('+cur.l+'px,'+cur.t+'px)'; blob.style.width=(cur.r-cur.l)+'px'; blob.style.height=(cur.b-cur.t)+'px';
    for(const l of labels){const r=rect(l),x=(r.l+r.r)/2,y=(r.t+r.b)/2; l.classList.toggle('on-blob',x>cur.l&&x<cur.r&&y>cur.t&&y<cur.b);}
    paintDrop();
  }
  const mixN=(a,b,t)=>a+(b-a)*t;
  function paintDrop(){
    const wide=!document.body.classList.contains('compact-ui');
    if(open&&wide&&props.offsetHeight){
      const cy=parseFloat(getComputedStyle(props).top)||0, h=props.offsetHeight, l=props.offsetLeft-sw.offsetLeft, t=cy-h/2-sw.offsetTop;
      real={l,r:l+props.offsetWidth,t,b:t+h};
      // 開いたまま道具を替えた時は、前の設定の形から次の設定の形へ白い面を移す
      goal=gT<1&&gFrom?{l:mixN(gFrom.l,real.l,gT),r:mixN(gFrom.r,real.r,gT),t:mixN(gFrom.t,real.t,gT),b:mixN(gFrom.b,real.b,gT)}:real;
    }
    props.style.setProperty('--ride',open&&goal&&real&&gT<1?(goal.t-real.t).toFixed(1)+'px':'0px');   // 中身も白い面に乗せて運ぶ
    for(const [g,d] of slip)g.style.setProperty('--slip',gT<1?(d*(1-gT)).toFixed(1)+'px':'0px');
    for(const [e,d] of xslip)e.style.translate=gT<1?(d*(1-gT)).toFixed(1)+'px 0':'';
    const show=wide&&goal&&(open||openX>.002); drop.style.display=show?'block':'none'; box.classList.toggle('look-drop-on',!!show);
    if(!show){props.style.clipPath='';return}
    const L=cur.l, T=cur.t, B=cur.b, r=Math.min(22,(B-T)/2), x1=mixN(cur.r,goal.r,openX), y0=Math.min(T,mixN(T,goal.t,openY)), y1=Math.max(B,mixN(B,goal.b,openY));
    const R=Math.min(mixN(r,18,openY),(y1-y0)/2), x0=Math.max(L+r,Math.min(goal.l,x1-R*2));
    // 上下のくびれ：ふくらんだ分だけ、付け根の丸みと板の角の丸みを育てる
    const side=d=>{const k=Math.min(1,d/34);return[16*k,18*k]}, [fa,ra]=side(T-y0), [fb,rb]=side(y1-B), q=.45, w=Math.min(1,openY*5), hr=18*w;
    const fx=Math.min(16*w,x0-L-r);
    skin.setAttribute('d',`M${L+r} ${T}H${x0-fx}C${x0-fx*q} ${T} ${x0} ${T-fa*q} ${x0} ${T-fa}V${y0+ra}C${x0} ${y0+ra*q} ${x0+hr*q} ${y0} ${x0+hr} ${y0}H${x1-R}A${R} ${R} 0 0 1 ${x1} ${y0+R}V${y1-R}A${R} ${R} 0 0 1 ${x1-R} ${y1}H${x0+hr}C${x0+hr*q} ${y1} ${x0} ${y1-rb*q} ${x0} ${y1-rb}V${B+fb}C${x0} ${B+fb*q} ${x0-fx*q} ${B} ${x0-fx} ${B}H${L+r}A${r} ${r} 0 0 1 ${L} ${B-r}V${T+r}A${r} ${r} 0 0 1 ${L+r} ${T}Z`);
    shade.style.cssText=`transform:translate(${x0}px,${y0}px);width:${x1-x0}px;height:${y1-y0}px;border-radius:${R}px;opacity:${openY}`;
    if(open)props.style.clipPath=openX>=1&&openY>=1&&gT>=1?'':`inset(${y0-real.t}px ${real.r-x1}px ${real.b-y1}px 0 round 18px)`;
  }
  // 動きは3つを別々に持つ：丸の位置（pos）・開き具合（gate）・板の大きさ（gT）。途中で何が来ても、来た物だけを今の値から向け直し、残りは最後まで進む（12-27：選んですぐ閉じると丸が途中で固まっていた）
  let pos=null, gate=null, gT0=0;
  const kick=()=>{if(!raf)raf=requestAnimationFrame(step)};
  const span=(now,t0,d,len)=>calm.matches?1:Math.max(0,Math.min(1,(now-t0-d)/len));
  function step(now){
    raf=0;
    if(pos){
      const {from,to,soft,t0}=pos, s=span(now,t0,0,LOOK_MOVE), f=span(now,t0,0,LOOK_HEAD), mix=(k,t)=>from[k]+(to[k]-from[k])*t, dn=to.t>=from.t, rt=to.l>=from.l, one=calmGo(s);
      // 設定が開く時は、丸を伸ばさず、設定の面と同じ動きで一緒に移す（12-27 太郎さん「うるさい」）
      cur=s>=1?{...to}:soft?{t:mix('t',one),b:mix('b',one),l:mix('l',one),r:mix('r',one)}:{t:mix('t',dn?inOut(s):outQ(f)),b:mix('b',dn?outQ(f):inOut(s)),l:mix('l',rt?inOut(s):outQ(f)),r:mix('r',rt?outQ(f):inOut(s))};
      if(s>=1)pos=null;
    }
    if(gate){
      const {x,y,to,t0,wait}=gate;
      if(to){openX=mixN(x,1,outQ(span(now,t0,wait,240)));openY=mixN(y,1,outQ(span(now,t0,wait+35,285)));if(span(now,t0,wait+35,285)>=1)gate=null}
      else{openY=mixN(y,0,outQ(span(now,t0,0,150)));openX=mixN(x,0,inOut(span(now,t0,20,190)));if(span(now,t0,20,190)>=1)gate=null}
    }
    if(gT<1){const s=span(now,gT0,0,LOOK_MOVE);gT=s>=1?1:calmGo(s)}
    draw(); if(pos||gate||gT<1)kick();
  }
  const slideTo=to=>{pos={from:{...cur},to,soft:open,t0:performance.now()};kick()};
  const setGate=(to,wait)=>{gate={x:openX,y:openY,to,wait,t0:performance.now()};kick()};
  const reshape=()=>{gFrom={...goal};gT=0;gT0=performance.now();kick()};
  const showIn=()=>{props.classList.remove('look-in');void props.offsetWidth;props.classList.add('look-in')};
  function sync(){
    const l=lab(); if(!l||!l.offsetWidth)return;
    const to=rect(l), key=[l.htmlFor,to.l,to.t,to.r,to.b].join(), now=props.style.display!=='none'&&getComputedStyle(props).display!=='none';
    const grow=now&&!open, shut=!now&&open, moved=key!==target, tool=moved&&target.split(',')[0]!==l.htmlFor, swap=now&&open&&tool;
    if(!cur){open=now;box.classList.toggle('look-open',open);if(now)openX=openY=1;cur=to;target=key;draw();paintPen();return}
    if(swap||grow){swapAt=performance.now();slip.forEach((d,g)=>g.style.removeProperty('--slip'));slip.clear();xslip.forEach((d,e)=>e.style.translate='');xslip.clear();showIn()}
    if(!now)props.classList.remove('look-in');
    open=now; box.classList.toggle('look-open',open); target=key;
    if(tool){
      slideTo(to);
    }else if(moved){if(pos)pos.to=to;else cur=to}
    if(swap){if(goal)reshape();else gT=1}
    else if(grow){gT=1;setGate(1,tool?60:0)}
    else if(shut)setGate(0,0);
    if(tool||moved||swap||grow||shut){if(!shut)draw();paintPen()}
    else if(open)resized();
  }
  const mo=new MutationObserver(sync);
  mo.observe(document.getElementById('workspace-container'),{attributes:true,attributeFilter:['class']});
  mo.observe(document.body,{attributes:true,attributeFilter:['class']});
  mo.observe(props,{attributes:true,attributeFilter:['style']});
  labels.forEach(l=>mo.observe(l,{attributes:true,attributeFilter:['class']}));
  sw.addEventListener('change',sync); new ResizeObserver(sync).observe(sw); new ResizeObserver(resized).observe(props);
  // 同じ道具のまま板の中身が増えた・減った時（四角と手書きの切り替えなど）は、板の大きさも行の位置も、今の見た目から滑らせて移す（12-27 太郎さん「ガクッて変わる」）
  function resized(){
    if(!open||!cur)return;
    const now=new Map([...props.children].filter(g=>g.offsetHeight).map(g=>[g,g.offsetTop])), xs=new Map([...now.keys()].flatMap(g=>[...g.children]).filter(e=>e.offsetWidth).map(e=>[e,e.offsetLeft])), old=rows, oldX=cols, same=now.size===old.size&&[...now].every(([g,y])=>old.get(g)===y)&&[...xs].every(([e,x])=>oldX.get(e)===x)&&real&&Math.abs(real.b-real.t-props.offsetHeight)<1; rows=now; cols=xs; if(same){draw();return}
    if(goal&&real&&old.size&&performance.now()-swapAt>80&&!document.body.classList.contains('compact-ui')){
      const next=new Map(); for(const [g,y] of now){if(old.has(g))next.set(g,old.get(g)+(slip.get(g)||0)*(gT<1?1-gT:0)-y); else if(!calm.matches)g.animate([{opacity:0},{opacity:0,offset:.45},{opacity:1}],{duration:LOOK_MOVE,easing:'ease-out'})}
      slip.forEach((d,g)=>g.style.removeProperty('--slip')); slip=next;
      // 真ん中にそろえてある物は、板の幅が変わると横にも動く。横も同じように滑らせる
      const nx=new Map(); for(const [e,x] of xs)if(oldX.has(e)){const d=oldX.get(e)+(xslip.get(e)||0)*(gT<1?1-gT:0)-x; if(Math.abs(d)>.4)nx.set(e,d)}
      xslip.forEach((d,e)=>e.style.translate=''); xslip=nx; reshape();
    }
    draw();
  }
  sync();
})();
/* 横に並んだ切り替え（保存先・ドライブの保存画面・設定の中の小さい切り替え）の白いピルも、道具の帯と同じ動きと速さで移す */
(function(){
  const calm=matchMedia('(prefers-reduced-motion: reduce)'), outQ=t=>1-Math.pow(1-t,3), inOut=t=>t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2;
  function attach(seg){
    const pill=document.createElement('i'); pill.className='look-pill'; pill.setAttribute('aria-hidden','true'); seg.prepend(pill); seg.classList.add('look-seg');
    let cur=null, raf=0, goal='';
    const on=()=>{const r=seg.querySelector('input[type=radio]:checked');return r?seg.querySelector('label[for="'+r.id+'"]'):seg.querySelector('button.is-on')};
    const draw=()=>{pill.style.cssText='opacity:1;transform:translate('+cur.l+'px,'+cur.t+'px);width:'+(cur.r-cur.l)+'px;height:'+cur.h+'px'};
    const sync=jump=>{
      const b=on(); if(!b||!b.offsetWidth){cancelAnimationFrame(raf);cur=null;goal='';pill.style.opacity=0;return}
      const to={l:b.offsetLeft,r:b.offsetLeft+b.offsetWidth,t:b.offsetTop,h:b.offsetHeight}, key=Object.values(to).join();
      if(key===goal&&!jump)return; goal=key; cancelAnimationFrame(raf);
      if(jump||!cur||calm.matches){cur=to;draw();return}
      const from={...cur}, t0=performance.now(), right=to.l>=from.l;
      const step=now=>{
        const e=Math.max(0,now-t0), f=outQ(Math.min(1,e/LOOK_HEAD)), s=inOut(Math.min(1,e/LOOK_MOVE));
        cur={l:from.l+(to.l-from.l)*(right?s:f),r:from.r+(to.r-from.r)*(right?f:s),t:to.t,h:to.h}; draw(); if(e<LOOK_MOVE)raf=requestAnimationFrame(step);
      };
      raf=requestAnimationFrame(step);
    };
    seg.addEventListener('change',()=>sync());
    const mo=new MutationObserver(()=>sync()); seg.querySelectorAll('button').forEach(b=>mo.observe(b,{attributes:true,attributeFilter:['class']}));
    new ResizeObserver(()=>sync(true)).observe(seg); sync(true);   // 開いた瞬間は動かさず、選んである側に置く
  }
  const scan=()=>document.querySelectorAll('.save-place:not(.look-seg),.drive-seg:not(.look-seg),.mini-switch:not(.look-seg)').forEach(attach);
  scan(); ['pointerdown','click'].forEach(e=>document.addEventListener(e,()=>{scan();setTimeout(scan,0)},true));   // ドライブの保存画面は後から作られる
})();
/* 説明の吹き出し：画面全体で1種類（12-27 静かな灰）。最初は少し待ち、続けて隣へ移った時はすぐ出す。切れない向きを場所ごとに決める */
(function(){
  const tag=document.createElement('div'); tag.id='look-tag'; tag.setAttribute('aria-hidden','true'); document.body.append(tag);
  const mouse=matchMedia('(hover:hover) and (pointer:fine)'); let cur=null, timer=0, last=-1e9;
  const hide=()=>{clearTimeout(timer); if(tag.classList.contains('is-on'))last=performance.now(); tag.classList.remove('is-on'); cur=null};
  function place(t){
    const r=t.getBoundingClientRect(), w=tag.offsetWidth, h=tag.offsetHeight, W=innerWidth, H=innerHeight, G=10, cx=r.left+r.width/2-w/2, cy=r.top+r.height/2-h/2;
    const panel=t.closest('#floating-properties'), rail=t.closest('#floating-tools-container .tool-switch, #btn-focus-mode');
    let x=cx, y;
    if(panel&&!document.body.classList.contains('compact-ui')){x=panel.getBoundingClientRect().right+G;y=cy}
    else if(rail&&!document.body.classList.contains('compact-ui')){const e=t.closest('.tool-switch');x=(e||t).getBoundingClientRect().right+G;y=cy}
    else{const up=t.closest('#floating-bottom-right, #text-toolbar, #workspace'); y=up?r.top-h-G:r.bottom+G; if(y<8)y=r.bottom+G; if(y+h>H-8)y=r.top-h-G}
    if(x+w>W-8&&(panel||rail))x=r.left-w-G;
    tag.style.left=Math.round(Math.max(8,Math.min(W-w-8,x)))+'px'; tag.style.top=Math.round(Math.max(8,Math.min(H-h-8,y)))+'px';
  }
  document.addEventListener('mouseover',e=>{
    const t=e.target.closest&&e.target.closest('[data-tip]'); if(t===cur)return; const was=tag.classList.contains('is-on'); hide();
    if(!t||!t.dataset.tip||!mouse.matches||e.buttons||t.classList.contains('no-tip')||t.classList.contains('props-open')||(t.parentElement&&t.parentElement.querySelector('.dropdown-menu.show')))return;
    cur=t; const go=()=>{if(!t.isConnected||cur!==t)return; tag.textContent=t.dataset.tip; place(t); tag.classList.add('is-on')};
    if(was||performance.now()-last<300)go(); else timer=setTimeout(go,400);
  },true);
  ['pointerdown','wheel','keydown','scroll'].forEach(n=>document.addEventListener(n,hide,{capture:true,passive:true}));
  document.documentElement.addEventListener('mouseleave',hide); addEventListener('blur',hide);
})();

/* 画面の真ん中に出るカードと保存メニュー：中身が増えた・減った・次の段階へ進んだ時に、大きさと行の位置を滑らせる（12-27 太郎さん「他にこういう場所があったらやっといて」） */
(function(){
  const calm=matchMedia('(prefers-reduced-motion: reduce)'), EASE='cubic-bezier(.3,.5,.15,1)';
  function attach(root,card){
    let last=null, run=null, anims=[];
    const listRows=()=>[...card.children].flatMap(e=>e.matches('.drive-step,.nd-step,.fb-step')?[...e.children]:[e]).filter(e=>e.offsetHeight&&getComputedStyle(e).position!=='absolute');
    const top=(e)=>{let y=0;for(let n=e;n&&n!==card;n=n.offsetParent)y+=n.offsetTop;return y};
    const read=()=>new Map(listRows().map(e=>[e,[top(e),e.offsetHeight]]));
    const stop=()=>{anims.forEach(a=>a.cancel());anims=[];run=null;card.style.overflow=''};
    function check(){
      if(!card.offsetHeight||getComputedStyle(root).visibility==='hidden'){if(run)stop();last=null;return}
      const rows=read();
      if(!last){last={h:card.offsetHeight,rows};return}
      if(rows.size===last.rows.size&&[...rows].every(([e,v])=>{const o=last.rows.get(e);return o&&o[0]===v[0]&&o[1]===v[1]}))return;
      // いま見えている大きさと位置（動いている途中なら、その途中の値）から始める
      const left=run?1-(run.anim.effect.getComputedTiming().progress??1):0, h0=card.offsetHeight&&run?card.getBoundingClientRect().height:last.h, seen=new Map([...last.rows].map(([e,v])=>[e,v[0]+(run&&run.dy.get(e)||0)*left]));
      stop(); const h1=card.offsetHeight; last={h:h1,rows}; if(calm.matches)return;
      const s=getComputedStyle(card), pad=s.boxSizing==='border-box'?0:['paddingTop','paddingBottom','borderTopWidth','borderBottomWidth'].reduce((a,k)=>a+parseFloat(s[k]),0), opt={duration:LOOK_MOVE,easing:EASE}, dy=new Map();
      if(h0!==h1)card.style.overflow='hidden';
      const main=card.animate([{height:h0-pad+'px'},{height:h1-pad+'px'}],opt); anims.push(main);
      for(const [e,v] of rows){
        if(!seen.has(e)){anims.push(e.animate([{opacity:0},{opacity:0,offset:.35},{opacity:1}],{duration:LOOK_MOVE}));continue}
        const d=seen.get(e)-v[0]; if(Math.abs(d)>.4){dy.set(e,d);anims.push(e.animate([{translate:'0 '+d+'px'},{translate:'0 0'}],opt))}
      }
      run={anim:main,dy}; main.onfinish=()=>{if(run&&run.anim===main)stop()};
    }
    new MutationObserver(l=>{if(l.some(m=>m.target.tagName==='TEXTAREA')){stop();last=null;check();return}   /* 書く欄を手で広げている時は、手に合わせてすぐ変える */ if(l.some(m=>!(m.target.classList&&m.target.classList.contains('look-pill'))))check()}).observe(root,{attributes:true,attributeFilter:['style','class'],childList:true,characterData:true,subtree:true});
    addEventListener('resize',()=>{stop();last=null;check()}); check();
  }
  const done=new WeakSet(), scan=()=>[['drive-overlay','drive-card'],['newdoc-overlay','newdoc-card'],['feedback-overlay','feedback-card'],['save-dropdown-menu','save-dropdown-menu']].forEach(([a,b])=>{const r=document.getElementById(a),c=document.getElementById(b);if(r&&c&&!done.has(c)){done.add(c);attach(r,c)}});
  scan(); addEventListener('load',scan); document.addEventListener('pointerdown',scan,true);
})();
// 復元の知らせをヘッダーのすぐ下に置くため、ヘッダーの下端を測って渡す（12-27）
(()=>{const h=document.getElementById('app-header');if(!h)return;const f=()=>{const b=h.getBoundingClientRect().bottom;document.documentElement.style.setProperty('--hdr-b',Math.round(b)+'px');if(b>0)document.documentElement.style.setProperty('--hdr-h',b+'px')};   // --hdr-h は、集中モードでヘッダーが消えている間も元の高さを覚えておく
new ResizeObserver(f).observe(h);addEventListener('resize',f);f()})();
