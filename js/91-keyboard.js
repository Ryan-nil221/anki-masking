/* 指の端末で紙の文字を打つ間：画面ごとずれるのを戻し（上の帯と道具の帯を動かさない）、
   代わりに、打っている所がキーボードに隠れない位置へ紙を送る（12-26 ラヤンさん）。
   紙の下には見えない詰め物を足して送れる余地だけを作る。入れ物を縮めると、その分の資料が消えて見える */
(function(){
  const vv=window.visualViewport;
  if(!vv||!matchMedia('(pointer: coarse)').matches)return;
  const outer=document.getElementById('workspace-outer'), box=document.getElementById('workspace-container'), head=document.getElementById('app-header'), bar=document.getElementById('text-toolbar');
  const room=document.createElement('div');room.style.cssText='width:1px;height:0;pointer-events:none';box.appendChild(room);
  let on=null, last=0, kb=0, settled=false, raf=0, endT=0, settleT=0;
  const editing=()=>{const a=document.activeElement;return a&&a.classList&&a.classList.contains('text-content')?a:null};
  const pin=()=>{if(window.scrollY||window.scrollX||vv.offsetTop>1)window.scrollTo(0,0)};
  const covered=()=>{const h=outer.getBoundingClientRect().bottom-vv.height;return h>120?h:0};
  function caretRect(tc){
    const s=getSelection();
    if(s&&s.rangeCount&&tc.contains(s.focusNode)){const g=document.createRange();g.setStart(s.focusNode,s.focusOffset);g.collapse(true);const r=g.getClientRects()[0];if(r&&r.height)return r;}
    const r=tc.getBoundingClientRect();return {top:r.top,bottom:Math.min(r.bottom,r.top+60)};
  }
  function lift(h){h=Math.round(h);if(h!==kb){kb=h;room.style.height=h+'px'}}
  function reveal(){
    const tc=editing();if(!tc)return;
    const c=caretRect(tc), b=box.getBoundingClientRect(), hb=head.offsetHeight?head.getBoundingClientRect().bottom:0;
    const top=Math.max(b.top,hb)+(bar&&bar.offsetHeight||48)+20, bottom=b.bottom-kb-24;
    let d=0; if(c.bottom>bottom)d=c.bottom-bottom; else if(c.top<top)d=c.top-top;
    if(Math.abs(d)>1){box.scrollTop+=d;if(window.placeTextToolbar)window.placeTextToolbar();}
  }
  function tick(){raf=0;if(!on)return;pin();const h=covered();if(h){last=h;lift(h);}else if(settled)lift(0);reveal();}
  const soon=()=>{if(!raf)raf=requestAnimationFrame(tick)};
  function finish(){if(editing())return;on=null;lift(0);pin();if(window.placeTextToolbar)window.placeTextToolbar();}
  document.addEventListener('focusin',()=>{
    const tc=editing();if(!tc)return;
    clearTimeout(endT);clearTimeout(settleT);on=tc;settled=false;
    // キーボードが出る前に、隠れない所まで紙を送っておく。先に送らないと端末が画面ごとずらす
    lift(covered()||last||outer.getBoundingClientRect().height*.5);reveal();
    // 外付けのキーボードなら画面は狭くならないので、元の広さに戻す
    settleT=setTimeout(()=>{settled=true;if(on&&!covered()){last=0;lift(0);}},900);
  });
  document.addEventListener('focusout',()=>{clearTimeout(endT);endT=setTimeout(()=>{if(on)finish();else if(!document.activeElement||document.activeElement===document.body)pin();},250)});
  document.addEventListener('input',e=>{if(on&&on.contains(e.target))soon()});
  vv.addEventListener('resize',()=>{if(on)soon()}); vv.addEventListener('scroll',()=>{if(on)soon()});
  window.addEventListener('scroll',()=>{if(on)soon()});
})();
