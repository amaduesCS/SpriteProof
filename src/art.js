/* Original pixel art for SpriteProof. Integer scanlines keep the PNG edges hard
   at every zoom. Coordinates in the character rig are relative to a 96×76 box. */
window.FoxArt = (() => {
  'use strict';
  function paint(c) {
    const ctx=c.getContext('2d');
    const rect=(color,x,y,w,h)=>{
      ctx.fillStyle=color;
      ctx.fillRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h));
    };
    function line(color,x,y,X,Y,d=1) {
      const steps=Math.max(1,Math.abs(X-x),Math.abs(Y-y));
      for(let i=0;i<=steps;i++) rect(color,x+(X-x)*i/steps,y+(Y-y)*i/steps,d,d);
    }
    function poly(color,...p) {
      const ys=p.filter((_,i)=>i%2);
      for(let y=Math.floor(Math.min(...ys))+.5; y<Math.max(...ys); y++) {
        const hits=[];
        for(let i=0,j=p.length-2; i<p.length; j=i,i+=2) {
          if((p[j+1]>y)!==(p[i+1]>y))
            hits.push(p[i]+(y-p[i+1])*(p[j]-p[i])/(p[j+1]-p[i+1]));
        }
        hits.sort((a,b)=>a-b);
        for(let i=0;i<hits.length;i+=2) {
          const l=Math.round(hits[i]), r=Math.round(hits[i+1]);
          rect(color,l,Math.floor(y),r-l,1);
        }
      }
    }
    function oval(color,x,y,rx,ry) {
      for(let i=-ry;i<=ry;i++) {
        const a=Math.round(rx*Math.sqrt(1-i*i/(ry+.5)**2));
        rect(color,x-a,y+i,a*2+1,1);
      }
    }
    return {ctx,r:rect,l:line,p:poly,o:oval};
  }
  function canvas(w,h) {
    const c=document.createElement('canvas'); c.width=w; c.height=h;
    return c;
  }
  function fox(walk,i,variant=false) {
    const c=canvas(96,walk?92:104);
    const {ctx,p,r,l,o}=paint(c);
    const ink='#201831', plum='#512744', rust='#a83c31', red='#e5502c',
      fur='#fc852d', lit='#ffbb49', hot='#ffe291', snow='#fff3d6', shade='#edac78',
      blue='#284166', navy='#2b264c', sea='#188496', jade='#39c7be', sky='#96ffe1',
      cloth=variant?'#117b87':'#d62239', fold=variant?'#18405e':'#821637',
      light=variant?'#50dfc7':'#ff4b39', shine=variant?'#d2ffe7':'#ff9651';
    const air=walk && i===3;
    ctx.translate(0,c.height-6-76-(air?5:0));
    const phase=walk?i*Math.PI/4:i*Math.PI/2;
    const bob=walk?[1,2,0,-1,1,2,0,-1][i]:[0,1,1,0][i];
    const lean=walk?3:0, wave=Math.round(3*Math.sin(phase));
    // Bushy tail. The brush lags the hips.
    ctx.save(); ctx.translate(0,bob);
    const ty=walk?wave:Math.round(2*Math.cos(phase));
    p(ink,49,52,39,48,32,43+ty,21,41+ty,10,42+ty,3,39+ty,5,48+ty,9,55+ty,6,55+ty,14,62+ty,24,66,34,66,46,60);
    p(rust,46,53,32,45+ty,21,43+ty,6,43+ty,12,56+ty,21,62,31,64,43,59);
    p(red,42,53,29,44+ty,17,43+ty,13,55+ty,22,60,32,62,40,57);
    p(fur,37,50,28,44+ty,15,43+ty,18,54,30,58,37,58,32,54,40,55);
    p(lit,18,43+ty,28,44+ty,33,47+ty,26,46+ty,29,49+ty,19,48+ty);
    p(shade,6,43+ty,17,44+ty,24,44+ty,20,48+ty,24,48+ty,20,53+ty,22,54+ty,18,58+ty,20,61+ty,11,56+ty,14,56+ty,8,50+ty);
    p(snow,6,43+ty,16,44+ty,22,44+ty,16,48+ty,21,48+ty,16,52+ty,18,52+ty,14,55+ty,9,50+ty);
    ctx.restore();

    function leg(near) {
      // x offset from the hips, lift at the sole, forward bend at the knee
      const step=[[16,0,11],[9,0,11],[0,0,5],[-10,0,-2],[-15,0,-7],[-11,6,-3],[-5,9,6],[6,6,12]];
      const [sx,dy,bend]=walk?step[(i+(near?4:0))%8]:(near?[-9,0,-4]:[7,0,6]);
      const x=48+sx,y=76-dy,k=48+bend;
      const back=near?blue:navy, heel=near?'#803945':'#47243a', toe=near?'#c75935':'#823341';
      p(ink,40,51+bob,55,51+bob,k+6,60,x+5,y-5,x-5,y-5,k-6,62);
      p(back,43,53+bob,52,53+bob,k+4,60,x+3,y-7,x-3,y-7,k-4,61);
      if(near) {l('#496590',51,54+bob,k+2,60,2);l(navy,44,56,k-3,61,2);}
      p(ink,x-6,y-12,x+5,y-12,x+6,y-6,x+10,y-4,x+11,y,x-6,y);
      r(heel,x-4,y-10,8,8); r(toe,x+1,y-9,3,6);
      r(toe,x+3,y-5,4,3); r(near?fur:rust,x+4,y-5,2,1);
      r(near?lit:toe,x-4,y-10,8,2); r(ink,x-6,y-8,2,6);
      r(near?shade:toe,x-3,y-2,12,1);
    }
    leg(false); leg(true);
    ctx.translate(lean,bob);
    function arm(near) {
      const d=walk?Math.round(Math.cos(phase)*(near?1:-1)*13):0;
      const x=(near?40:55)+d,y=52-Math.round(Math.abs(d)*.4);
      const shoulder=near?40:55;
      l(ink,shoulder-5,37,x-5,y-5,11);
      l(near?sea:blue,shoulder-3,39,x-3,y-3,7);
      if(near) l(jade,shoulder-2,40,x-2,y-3,3);
      o(ink,x,y,6,6); o(near?rust:plum,x,y,4,4);
      r(near?lit:fur,x-4,y-3,9,2);r(near?fur:rust,x+1,y+1,3,2);
      r(ink,x-4,y+3,4,1);
    }
    arm(false);
    // Coat, sash, satchel and brass buckle.
    p(ink,39,32,56,33,61,50,59,57,49,58,46,56,34,58,30,55,34,48);
    p(blue,39,35,55,36,58,54,50,56,46,53,33,55);
    p(sea,44,35,54,35,58,53,51,54,46,51,36,53);
    p(jade,51,36,54,36,57,49,51,49);
    r(sky,54,40,2,4); r(ink,35,47,24,5); r(rust,37,48,21,2);
    r(lit,51,47,6,5);r(ink,52,48,3,2);r(hot,51,47,5,1);
    l(ink,51,35,36,48,4);l('#c25d35',52,36,37,49,2);
    p(ink,28,35,38,35,41,47,37,53,26,52,24,45);
    r('#883b36',27,39,10,11);r('#cc6631',27,39,10,6);r(lit,28,40,7,2);r(ink,27,44,10,2);r(hot,30,44,3,3);
    arm(true);
    // Two free ends of the scarf.
    p(ink,40,32,23,29-wave,12,34-wave,3,32-wave,7,39-wave,3,43-wave,17,43-wave,28,38-wave,39,39);
    p(fold,39,33,23,31-wave,12,36-wave,5,35-wave,9,39-wave,7,41-wave,17,41-wave,29,36-wave,39,37);
    p(cloth,39,33,23,31-wave,12,36-wave,5,35-wave,10,39-wave,17,39-wave,29,35-wave,39,36);
    l(light,11,36-wave,23,31-wave,2);l(shine,10,36-wave,14,35-wave);
    p(ink,41,31,28,25+wave,17,25+wave,10,20+wave,11,27+wave,7,29+wave,19,33+wave,30,32+wave,37,37);
    p(light,39,33,28,27+wave,17,27+wave,12,24+wave,13,28+wave,11,29+wave,20,31+wave,29,30+wave,37,35);
    l(shine,15,26+wave,26,27+wave);l(cloth,20,30+wave,30,30+wave,2);
    // Ears and head silhouette.
    p(ink,35,20,32,8,30,2,36,2,47,9,52,7,50,4,57,6,67,0,70,0,70,14,74,21,75,25,82,26,81,31,74,36,63,39,44,38,31,33,34,30,29,29,34,25);
    p(rust,56,11,68,2,68,16);
    p(fur,58,10,68,2,64,12);
    p(plum,63,11,67,6,67,15);
    p(red,37,20,33,4,46,11,54,8,62,10,68,14,72,21,73,27,79,28,75,33,63,37,45,36,35,32,38,29,33,28,37,25);
    p(fur,39,23,34,5,47,12,56,8,64,11,69,16,72,23,71,29,56,32,46,28,36,30,40,26,35,27);
    p(lit,46,18,48,12,56,9,64,11,68,16,64,15,65,18,59,15,56,17,53,14);
    p(hot,52,11,58,9,64,11,59,11,60,13,56,12,53,14);
    p(ink,35,7,46,13,44,22,39,19);
    p(plum,37,10,44,14,43,19,40,17);
    p('#ff9073',40,14,44,16,43,20,41,18);
    l(lit,33,4,45,11,2);
    p(shade,36,27,45,26,42,23,52,26,56,29,63,27,71,26,79,28,78,31,73,34,62,37,46,35,36,31,41,31);
    p(snow,38,28,48,28,45,25,52,27,57,31,63,29,73,26,78,28,77,31,71,33,59,35,49,33,41,30,44,30);
    p(ink,73,25,82,25,81,29,77,30,74,28);r('#8a6572',76,26,3,1);
    r(ink,68,31,6,1);r(ink,67,30,2,1);
    if(!walk && i===2) {
      l(ink,56,22,62,23,2); r(ink,69,22,3,2);
    } else {
      r(ink,56,19,7,8);r(ink,57,18,5,10);r(ink,54,19,5,2);
      r('#19707a',58,24,4,3);r(sky,59,25,2,2);r('#fff',57,20,3,3);
      r(ink,69,19,3,6);r(snow,69,20,1,2);
    }
    r(rust,54,16,5,1);r(hot,54,15,4,1);
    r('#f28760',51,26,4,2);r('#ec7450',49,26,1,1);
    // Cowl sits over the chin.
    p(ink,34,31,46,34,60,35,66,34,63,41,49,45,36,41,32,37);
    p(cloth,35,33,46,36,63,36,61,40,49,43,37,40,34,37);
    p(light,35,33,46,36,63,36,61,38,48,40,38,37);
    l(shine,47,36,60,36);r(fold,43,41,8,1);
    r(ink,37,36,7,6);r(lit,38,36,5,5);r(hot,39,36,3,2);r(rust,39,39,3,1);
    return c;
  }

  function landscape(width,height) {
    const c=canvas(width,height), {ctx,r,p,l,o}=paint(c);
    let seed=47;
    const rand=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return Math.floor(n*seed/4294967296);};
    const W=width,G=Math.round(height*.735),sun=Math.round(W*.256), sy=G-52;
    const grad=ctx.createLinearGradient(0,0,0,G);
    [[0,'#292958'],[.26,'#5c5297'],[.52,'#bd77ab'],[.72,'#ffab92'],[.83,'#ffcd94'],[1,'#ae79ab']].forEach(([at,col])=>grad.addColorStop(at,col));
    ctx.fillStyle=grad;ctx.fillRect(0,0,W,G);
    for(let i=0;i<W*.35;i++) {
      const x=rand(W),y=rand(G*.55);
      r(['#bbb1f0','#fae3dc','#9588d7'][rand(3)],x,y,1,1);
      if(i%15===0) {r('#ffdccd',x-1,y,3,1);r('#ffdccd',x,y-1,1,3);}
    }
    for(let i=0;i<14;i++) {
      const x=rand(W),y=rand(72)+15,w=rand(42)+13;
      const rim=y>56?'#ffbc9f':'#cf8ebe',body=y>56?'#ed94a3':'#9666a9';
      for(let j=0;j<w;j++) {
        const depth=Math.round(Math.max(0,Math.sin(j*4/w)*4+Math.sin(j*.3)*1.8+rand(2)));
        r(body,x+j,y-depth,1,depth); r(rim,x+j,y,1,1);
      }
      r(rim,x-rand(10),y+2,w*.6,1);
    }
    o('#ffb190',sun,sy,20,20); o('#ffcf90',sun,sy,18,18);
    o('#fff0b7',sun,sy,16,16);
    r('#ffa48e',sun-29,sy+6,22,1);r('#ffb08d',sun+1,sy+11,28,2);
    r('#ffd9a3',sun-34,sy+12,24,1);
    // Distant hanging islands, winding ridges, and the watchtower.
    for(let layer=0;layer<3;layer++) {
      const col=['#aa6597','#794f8d','#4b3c77'][layer];
      const hi=['#d986a0','#976398','#6b4e8c'][layer];
      let y=G-43+layer*11;
      for(let x=0;x<W+18;) {
        const nx=x+12+rand(23),ny=G-55+layer*14+rand(23);
        p(col,x,y,nx,ny,nx,G,x,G);
        if(y>ny) p(hi,x,y,nx,ny,nx-6,ny+6,nx-5,ny+7,x,y+3);
        x=nx;y=ny;
      }
      if(layer===0) {
        const x=Math.round(W*.802),y=G-69;
        for(const [dx,dy,w] of [[-9,8,5],[6,10,7],[0,0,7]]) {
          r('#86558e',x+dx,y+dy,w,37);r('#a26395',x+dx,y+dy,2,35);
          p('#694981',x+dx-2,y+dy,x+dx+3,y+dy-10,x+dx+w+2,y+dy);
          r('#ffca96',x+dx+2,y+dy+3,1,3);
        }
        l('#724479',x+3,y-9,x+3,y-18);
        p('#d86485',x+4,y-18,x+13,y-17,x+4,y-14);
      }
    }
    function pine(x,y,h,col) {
      r(col,x-1,y-h,2,h);
      for(let j=3;j<h-1;j+=3+rand(3)) {
        const w=Math.round(1+j*.23);
        p(col,x,y-h+j-7,x-w-rand(2),y-h+j+2,x,y-h+j,x+w,y-h+j+2);
      }
    }
    for(let x=-2;x<W+10;x+=4+rand(5)) pine(x,G,9+rand(19)+Math.floor(17*Math.abs(2*x/W-1)),'#382e61');
    for(const side of [-1,1]) {
      for(let i=0;i<7;i++) {
        const x=(side===1?W:0)-side*(i*7-3);
        pine(x,G+2,Math.round((75+rand(36))*(1-i/8)),'#241f49');
      }
    }
    for(let x=0;x<W+9;x+=2) {
      const h=rand(7)+Math.floor(Math.abs(x-W/2)*11/W);
      r('#201c3b',x,G-h,3,h);r('#473569',x,G-h,2,1);
    }
    for(let j=0;j<W/7;j++) {
      const x=rand(W),y=G-rand(30)-1;
      r('#f9a477',x,y,1,1);
      if(j%6===0) r('#fff3a3',x,y,2,2);
    }
    // The upper edge is the exact registration plane.
    r('#141428',0,G,W,height-G);r('#47334f',0,G,W,5);
    for(let j=0;j<6;j++) {
      for(let x=-rand(17);x<W;) {
        const w=9+rand(25), y=G+4+j*9;
        r(['#382844','#302542','#27213d','#211e37','#1a1930','#19172d'][j],x,y,w-1,8);
        r('#151329',x,y,2,2);r('#1d172e',x+w-3,y+6,2,2);
        if(!j) r('#61445a',x+1,y,w-3,1);
        x+=w;
      }
    }
    for(let x=0;x<W;x+=2) {
      const n=rand(4);
      r(['#765367','#88545c','#68465d','#a06968'][n],x,G,3,n+1);
      r('#ffad75',x,G,2,1);
      if(rand(5)===0) r('#463352',x,G+3,rand(4)+1,3+rand(10));
    }
    return c;
  }
  return {canvas,fox,landscape};
})();
