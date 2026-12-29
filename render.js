(()=>{
 if(!/^\/play\/?$/.test(location.pathname))return;
function installThaiGL(){
 const C=OffscreenCanvasRenderingContext2D.prototype;
 const measure=C.measureText,paint=C.fillText,read=C.getImageData;
 const shaped=new Map();
 const ctx=new OffscreenCanvas(96,96).getContext('2d',{willReadFrequently:true});
 const dict=new Map(), states=new WeakMap();
 const stats={known:0,matched:0,groups:0,errors:0,frames:0};
 const mark=/^[ัิ-ฺ็-๎ำ]$/;
 function signature(bytes,w,h,x=0,y=0,stride=w){
   let code=17;
   for(let j=0;j<h;j++)for(let i=0;i<w;i++)code=(Math.imul(code,31)+bytes[((y+j)*stride+x+i)*4+3])|0;
   return w+','+h+','+code;
 }
 function crop(im){
   const {width:w,height:h,data:b}=im;
   let l=w,t=h,r=-1,d=-1;
   for(let i=0;i<b.length;i+=4)if(b[i+3]){
     const x=(i>>2)%w,y=Math.floor((i>>2)/w);
     if(x<l)l=x;if(x>r)r=x;if(y<t)t=y;if(y>d)d=y;
   }
   return r>=l?{l,t,w:r-l+1,h:d-t+1}:null;
 }
 function register(im,g,x,y){
   if(!g||!im||im.width*im.height>65536||!/[ก-ฮัิ-ฺ็-๎ำ]/.test(g.ch))return;
   const c=crop(im);if(!c)return;
   const tag=signature(im.data,c.w,c.h,c.l,c.t,im.width);
   if(dict.has(tag)&&dict.get(tag).ch!==g.ch)return;
   dict.set(tag,{ch:g.ch,font:g.font,em:g.em,left:c.l+x-g.x,base:g.y-c.t-y});
   stats.known=dict.size;
 }
 function shape(font,str){
   if(shaped.has(font+str))return shaped.get(font+str);
   if(shaped.size>=512)shaped.clear();
   ctx.clearRect(0,0,96,96);ctx.fillStyle='white';ctx.font=font;
   paint.call(ctx,str,16,62);
   const c=crop(read.call(ctx,0,0,96,96));if(!c)return null;
   const glyph={...c,id:font+str,base:62-c.t,left:c.l-16,im:read.call(ctx,c.l,c.t,c.w,c.h)};
   shaped.set(font+str,glyph);return glyph;
 }
 function match(pix,f,j){
   const side=pix.side;
   const x=Math.round(f[j+2]*side),y=Math.round(f[j+3]*side);
   const w=Math.round((f[j+12]-f[j+2])*side),h=Math.round((f[j+8]-f[j+3])*side);
   if(w<1||w>52||h<1||h>55||x<0||y<0||x+w>side||y+h>side)return;
   return dict.get(signature(pix,w,h,x,y,side));
 }
 function plan(bytes,pix){
   const side=pix.side;
   const f=new Float32Array(bytes.buffer,bytes.byteOffset,bytes.byteLength/4);
   const list=[];
   let shift=0,prevX=-1e6,prevY=-1e6;
   const adjusted=bytes.slice(),out=new Float32Array(adjusted.buffer);
   list.adjusted=adjusted;
   for(let j=0;j+19<f.length;j+=20){
     if(f[j]!==f[j+5]||f[j+1]!==f[j+11]||f[j+10]<=f[j]||f[j+6]<=f[j+1])continue;
     const g=match(pix,f,j);
     if(!g||!/[ก-ฮ]/.test(g.ch)){
       if(shift && Math.abs(f[j+1]-prevY)<=8 && f[j]>=prevX-2 && f[j]<=prevX+15){
         for(let v=0;v<4;v++)out[j+v*5]-=shift;
         prevX=f[j+10];prevY=f[j+1];
       }else shift=0;
       continue;
     }
     if(f[j]<prevX-2||f[j]>prevX+15||Math.abs(prevY-f[j+1])>g.em*.45)shift=0;
     if(shift)for(let v=0;v<4;v++)out[j+v*5]-=shift;
     prevX=f[j+10];prevY=f[j+1];
     let k=j+20,str=g.ch;
     const scale=(f[j+6]-f[j+1])/Math.round((f[j+8]-f[j+3])*side);
     if(!(scale>=.45&&scale<4))continue;
     while(k+19<f.length&&k<=j+60){
       const m=match(pix,f,k);
       if(!m||!mark.test(m.ch)||Math.abs(f[k+1]-f[j+1])>g.em*scale*1.5||
         f[k]<f[j]-2||f[k]>f[j]+g.em*scale*2.1)break;
       str+=m.ch;k+=20;if(m.ch==='ำ')break;
     }
     if(k===j+20)continue;
     const a=shape(g.font,str);if(!a)continue;
     const x=f[j]-shift+Math.round((a.left-g.left)*scale),y=f[j+1]+Math.round((g.base-a.base)*scale);
     list.push({first:j/20,end:k/20,a,x,y,scale});
     prevX=f[k-10];
     const extra=prevX-f[j+10]-(str.endsWith('ำ')?Math.max(0,a.w-(f[j+10]-f[j])):0);
     shift+=Math.max(0,Math.min(extra,g.em));
     j=k-20;
   }
   return list;
 }
 function snapshot(gl,tex,side){
   const old=gl.getParameter(gl.FRAMEBUFFER_BINDING),fb=gl.createFramebuffer();
   try{
     gl.bindFramebuffer(gl.FRAMEBUFFER,fb);
     gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,tex,0);
     if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)return null;
     const pix=new Uint8Array(side*side*4);pix.side=side;
     gl.readPixels(0,0,side,side,gl.RGBA,gl.UNSIGNED_BYTE,pix);
     return pix;
   }finally{gl.bindFramebuffer(gl.FRAMEBUFFER,old);gl.deleteFramebuffer(fb)}
 }
 const proto=WebGLRenderingContext.prototype;
 const recent=new WeakMap();
 const vertex=proto.vertexAttribPointer;
 proto.vertexAttribPointer=function(...a){
   if(a[0]===0)recent.set(this,a[4]===20&&a[1]===2&&a[2]===5126&&a[5]===0);
   return vertex.apply(this,a);
 };
 for(const k of ['texSubImage2D','texImage2D']){
   const old=proto[k];
   proto[k]=function(...a){
     const result=old.apply(this,a);
     if(a[0]===3553&&a[1]===0&&a.length>=9&&dict.size){
       const tex=this.getParameter(32873);
       if(tex&&textures.has(tex))textures.delete(tex);
     }
     return result;
   }
 }
 const upload=proto.bufferData,sub=proto.bufferSubData,draw=proto.drawElements;
 const buffers=new WeakMap(),textures=new WeakMap();
 function remember(gl,target,b){
   if(target!==34962||!dict.size)return;
   if(!(b instanceof Uint8Array)||b.length<160||b.length>1048576||b.length%4){
     if(typeof b==='number')buffers.delete(gl.getParameter(34964));
     return;
   }
   const f=new Float32Array(b.buffer,b.byteOffset,20);
   if(f[0]!==f[5]||f[1]!==f[11]||f[2]!==f[7]||f[10]!==f[15]||f[3]!==f[13]){
     buffers.delete(gl.getParameter(34964));return;
   }
   const buf=gl.getParameter(gl.ARRAY_BUFFER_BINDING);
   if(buf)buffers.set(buf,{bytes:b.slice(),cache:new WeakMap()});
 }
 proto.bufferData=function(...args){
   const result=upload.apply(this,args);
   try{remember(this,args[0],args[1])}catch{stats.errors++}
   return result;
 };
 proto.bufferSubData=function(...args){
   const result=sub.apply(this,args);
   if(args[0]===34962)buffers.delete(this.getParameter(34964));
   return result;
 };
 function render(gl,args,buf,bytes,groups,tex){
   const prev=gl.getParameter(34964),flip=gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL),alignment=gl.getParameter(gl.UNPACK_ALIGNMENT);
   let pool=states.get(gl);
   if(!pool){pool=new Map();states.set(gl,pool)}
   let cursor=0;
   const segment=(start,end)=>{if(end>start)draw.call(gl,4,(end-start)*6,5123,start*12)};
   gl.bindBuffer(34962,buf);
   try{
     gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);if(flip)gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
     for(const {first,end,a,x,y,scale} of groups){
       const j=first*80,q=new Float32Array(groups.adjusted.buffer,j,20);
       for(let v=0;v<4;v++){
         q[v*5]=x+(v>=2?a.w*scale:0);q[v*5+1]=y+(v%2?a.h*scale:0);
         q[v*5+2]=v>=2?1:0;q[v*5+3]=v%2;
       }
     }
     sub.call(gl,34962,0,groups.adjusted);
     for(const {first,end,a} of groups){
       segment(cursor,first);
       let unit=pool.get(a.id);
       if(!unit){
         if(pool.size>=512){
           const firstKey=pool.keys().next().value;
           gl.deleteTexture(pool.get(firstKey));pool.delete(firstKey);
         }
         unit=gl.createTexture();pool.set(a.id,unit);gl.bindTexture(3553,unit);
         gl.texParameteri(3553,10241,9729);gl.texParameteri(3553,10240,9729);
         gl.texParameteri(3553,10242,33071);gl.texParameteri(3553,10243,33071);
         gl.texImage2D(3553,0,6408,a.w,a.h,0,6408,5121,new Uint8Array(a.im.data.buffer));
       }else gl.bindTexture(3553,unit);

       try{segment(first,first+1)}finally{
         gl.bindTexture(3553,tex);
       }
       cursor=end;stats.groups++;
     }
     segment(cursor,args[1]/6);
   }finally{sub.call(gl,34962,0,bytes.subarray(0,groups.adjusted.length));gl.bindBuffer(34962,prev);gl.bindTexture(3553,tex);gl.pixelStorei(gl.UNPACK_ALIGNMENT,alignment);if(flip)gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true)}
 }
 let enabled=true;
 function handle(gl,a){
   if(!enabled||!recent.get(gl)||!dict.size||a[0]!==4||a[2]!==5123||a[3]!==0||a[1]<12||a[1]%6)return false;
   if(gl.getVertexAttrib(0,34340)!==20||gl.getVertexAttribOffset(0,34373)!==0)return false;
   const buf=gl.getVertexAttrib(0,34975),rec=buffers.get(buf);
   if(!rec||a[1]/6*80>rec.bytes.length||gl.getParameter(34016)!==33984)return false;
   const tex=gl.getParameter(32873);if(!tex)return false;
   const f=new Float32Array(rec.bytes.buffer);
   // Line breaks and spaces may occupy empty quads. Infer atlas dimensions
   // from the first non-empty, unscaled UI glyphs, not the first vertex.
   let side=rec.side;
   if(!side){
     for(let j=0;j+19<a[1]/6*20;j+=20){
       const w=f[j+10]-f[j],h=f[j+6]-f[j+1];
       if(w<=0||h<=0||w>64||h>64)continue;
       const du=f[j+12]-f[j+2],dv=f[j+8]-f[j+3];
       side=[512,1024,256,2048].find(n=>Math.abs(du*n-w)<.1&&Math.abs(dv*n-h)<.1);
       if(side)break;
     }
     if(!side)return false;
     rec.side=side;
   }
   let entry=textures.get(tex);
   if(!entry||entry.rev!==stats.known||entry.side!==side){
     entry={rev:stats.known,side,pix:snapshot(gl,tex,side)};textures.set(tex,entry);
   }
   if(!entry.pix)return false;
   let cache=rec.cache.get(tex);
   if(!cache||cache.entry!==entry||cache.count!==a[1]){
     const groups=plan(rec.bytes.subarray(0,a[1]/6*80),entry.pix);
     cache={entry,groups,count:a[1]};rec.cache.set(tex,cache);
     stats.matched+=groups.length;
   }
   if(!cache.groups.length)return false;
   stats.side=side;render(gl,a,buf,rec.bytes,cache.groups,tex);stats.frames++;return true;
 }
 proto.drawElements=function(...a){
   try{if(handle(this,a))return}catch{stats.errors++;enabled=false}
   return draw.apply(this,a);
 };
 return {register,stats,plan,shape,setEnabled:on=>enabled=on};
}

 const gpu=installThaiGL();
 const stats={multi:0,single:0,marks:0,changed:0,adjusted:0,measured:0,zero:0,shifted:0,limited:0};
 const thai=/[\u0e01-\u0e5b]/,mark=/[\u0e31\u0e33-\u0e3a\u0e47-\u0e4e]/;
 let layout='auto',size=120;
 document.addEventListener('flyff-thai-config',({detail})=>{
   if([100,110,120,130,140].includes(detail?.size))size=detail.size;
   if(['auto','safe','overlap'].includes(detail?.layout))layout=detail.layout;
   gpu.setEnabled(layout!=='safe');fonts.clear();
 });
 const fonts=new Map();
 function fontFor(old){
   if(fonts.has(old))return fonts.get(old);
   const font=old.replace(/^(.*?)([\d.]+)px\s+(.+)$/,(_,style,px,family)=>
     style+(Number(px)*size/100).toFixed(2)+'px Tahoma, "Leelawadee UI", '+family);
   if(fonts.size>=100)fonts.clear();
   fonts.set(old,font);
   return font;
 }
 // Remember glyph geometry on source surfaces, never chat lines.
 const sources=new WeakMap(), runs=new WeakMap();
 Object.assign(stats,{copies:0,joined:0,uploads:0,reads:0,webgl:0,atlas:0});
 function remember(ctx,ch,x,y,m){
   const t=ctx.getTransform();
   if(t.b||t.c||t.a<=0||t.d<=0||!Number.isFinite(x+y))return;
   const em=parseFloat(ctx.font.match(/([\d.]+)px/)?.[1])||16;
   const g={ch,x:x*t.a+t.e,y:(y-m.alphabeticBaseline)*t.d+t.f,
     width:m.width*t.a,em:em*t.d,font:ctx.font,sx:t.a,sy:t.d,
     color:ctx.fillStyle,align:ctx.textAlign};
   let list=sources.get(ctx.canvas);
   if(!list)sources.set(ctx.canvas,list=[]);
   const n=list.findIndex(a=>a.x===g.x&&a.y===g.y);
   if(n>=0)list[n]=g;
   else{if(list.length>=512)list.shift();list.push(g)}
   stats.atlas=Math.max(stats.atlas,list.length);
 }
 function track(ctx,original,args,paint){
   const src=args[0],list=sources.get(src);
   if(!list||!list.length||layout==='safe')return original.apply(ctx,args);
   stats.copies++;
   const crop=args.length===9;
   const [sx,sy,sw,sh]=crop?args.slice(1,5):[0,0,src.width,src.height];
   const i=crop?5:1;
   const [dx,dy,dw=sw,dh=sh]=args.slice(i);
   if(!(sw>0&&sh>0&&dw>0&&dh>0))return original.apply(ctx,args);
   const hits=list.filter(g=>g.x>=sx&&g.x<sx+sw&&g.y>=sy&&g.y<=sy+sh);
   if(hits.length!==1)return original.apply(ctx,args);
   const g=hits[0],scale=dw/sw,em=g.em*dh/sh;
   if(sw*scale>em*1.8||dh>em*2.6||!['left','start'].includes(g.align))return original.apply(ctx,args);
   const x=dx+(g.x-sx)*scale,y=dy+(g.y-sy)*dh/sh;
   const last=runs.get(ctx);
   const close=last && Math.abs(last.y-y)<1.1 && Math.abs(last.em-em)<1 &&
     x>=last.next-1.1 && x<=last.next+Math.max(2,em*.15);
   const shift=close?last.shift:0;
   const isMark=mark.test(g.ch);
   if(isMark&&close&&last.base&&typeof g.color==='string'&&ctx.globalCompositeOperation==='source-over'){
     ctx.save();
     try{
       ctx.translate(last.end,y);
       ctx.scale(g.sx*scale,g.sy*dh/sh);
       ctx.font=g.font;ctx.textAlign='left';ctx.textBaseline='alphabetic';
       ctx.fillStyle=g.color;
       const tone=/[่-๋]/.test(g.ch);
       const high=tone&&last.upper;
       paint.call(ctx,g.ch,0,tone?-Math.round(g.em/g.sy*(high?.22:.13)):0);
       if(/[ัิ-ื็]/.test(g.ch))last.upper=true;
       if(g.ch==='ำ')last.base=false;
       else last.shift+=(sx===0?dw-g.x*scale:dw);
       last.next=x+(sx===0?dw-g.x*scale:dw);
       stats.joined++;
       return;
     }finally{ctx.restore()}
   }
   if(!isMark){
     const end=x-shift+g.width*scale;
     runs.set(ctx,{end,next:x+g.width*scale,shift,y,em,base:/[ก-ฮ]/.test(g.ch),upper:false});
     args[i]-=shift;
   }else runs.delete(ctx);
   return original.apply(ctx,args);
 }
 for(const GL of [window.WebGLRenderingContext,window.WebGL2RenderingContext]){
   if(!GL)continue;
   for(const name of ['texImage2D','texSubImage2D']){
     const orig=GL.prototype[name];
     GL.prototype[name]=function(...args){
       stats.webgl++;
       if(sources.has(args[args.length-1]))stats.uploads++;
       return orig.apply(this,args);
     };
   }
 }

 for(const cls of [window.CanvasRenderingContext2D,window.OffscreenCanvasRenderingContext2D]){
   if(!cls)continue;
   const proto=cls.prototype;
   const image=proto.drawImage,paint=proto.fillText,read=proto.getImageData,clear=proto.clearRect;
   proto.drawImage=function(...args){
     if(!sources.has(args[0])){runs.delete(this);return image.apply(this,args)}
     return track(this,image,args,paint);
   };
   proto.clearRect=function(...args){
     runs.delete(this);
     if(sources.has(this.canvas)&&args[0]===0&&args[1]===0&&args[2]>=this.canvas.width&&args[3]>=this.canvas.height)sources.delete(this.canvas);
     return clear.apply(this,args);
   };
   proto.getImageData=function(...args){
     if(sources.has(this.canvas))stats.reads++;
     const im=read.apply(this,args);
     const list=sources.get(this.canvas);
     if(list?.length===1)gpu.register(im,list[0],args[0],args[1]);
     return im;
   };

   const measure=cls.prototype.measureText;
   // Atlas cells can discard all ink to the left of x=0.
   function drawCell(ctx,key,original,args){
     const ch=args[0], m=measure.call(ctx,ch);
     const am=ch==='ำ';
     const em=parseFloat(ctx.font.match(/([\d.]+)px/)?.[1])||16;
     const ink=Math.max(1,m.actualBoundingBoxLeft+m.actualBoundingBoxRight);
     const tone=/[่-๋]/.test(ch);
     const ratio=tone?(ch==='่'?.12:.21):/[ฺุูํ]/.test(ch)?.21:.29;
     const narrow=Math.max(2,Math.round(em*ratio));
     const compact=Math.min(Math.ceil(ink),narrow);
     const width=am?Math.max(m.width,Math.ceil(em*.52)):
       layout==='overlap'?1:layout==='safe'?compact:Math.max(2,Math.round(compact*.76));
     const align=ctx.textAlign;
     const right=align==='right'||(align==='end'&&ctx.direction!=='rtl')||(align==='start'&&ctx.direction==='rtl');
     const offset=align==='center'?width/2:right?width:0;
     if(key==='measureText'){
       stats.measured++;
       if(!m.width)stats.zero++;
       Object.defineProperties(m,{width:{value:width},actualBoundingBoxLeft:{value:offset},actualBoundingBoxRight:{value:width-offset}});
       return m;
     }
     stats.adjusted++;
     const w=args[3]===undefined||args[3]===0?width:Math.min(width,Number(args[3]));
     if(!(w>0))return original.apply(ctx,args);
     ctx.save();
     try{
       ctx.textAlign='left';
       ctx.translate(Number(args[1])-offset*w/width,Number(args[2]));
       ctx.scale(w/width,1);
       function fit(symbol,x,space){
         const box=measure.call(ctx,symbol);
         const size=Math.max(1,box.actualBoundingBoxLeft+box.actualBoundingBoxRight);
         const factor=Math.min(1,space/size);
         ctx.save();
         try{
           ctx.translate(x+(space-size*factor)/2,0);
           ctx.scale(factor,1);
           original.call(ctx,symbol,box.actualBoundingBoxLeft,0);
         }finally{ctx.restore()}
       }
       // Only borrow left padding when drawing into a small, single-glyph surface.
       const t=ctx.getTransform();
       const room=t.a>0 && !t.b && !t.c && t.e/t.a<=em*.6 ? Math.max(0,t.e/t.a-0.5):0;
       const extra=layout==='safe'?0:layout==='overlap'?em*.48:Math.min(room,em*.42);
       if(extra>0)stats.shifted++;
       if(am){
         fit('า',0,width);
         fit('ํ',-Math.min(extra,em*.27),width*.64);
       }else{
         if(tone)ctx.translate(0,-Math.round(em*.055));
         fit(ch,-extra,width+extra);
       }
     }finally{ctx.restore()}
   }
   for(const key of ['fillText','strokeText','measureText']){
     const original=cls.prototype[key];
     cls.prototype[key]=function(...args){
       const value=args[0];
       if(typeof value!=='string'||!thai.test(value))return original.apply(this,args);
       const draw=key!=='measureText';
       if(draw){
         if(value.length===1)stats.single++;else stats.multi++;
         if(mark.test(value))stats.marks++;
       }
       const old=this.font,spacing=this.letterSpacing;
       try{
         const baseline=draw && size!==100?measure.call(this,'ก').alphabeticBaseline:0;
         this.font=fontFor(old);
         if(spacing!==undefined)this.letterSpacing='0px';
         if(draw&&this.font!==old)stats.changed++;
         if(draw && size!==100){
           const box=measure.call(this,value);
           let y=Number(args[2])+box.alphabeticBaseline-baseline;
           const tr=this.getTransform();
           if(tr.d>0 && !tr.b && !tr.c){
             const top=box.actualBoundingBoxAscent-tr.f/tr.d+
               (/^[่-๋]$/.test(value)?Math.round(parseFloat(this.font.match(/([\d.]+)px/)?.[1]||16)*.055):0);
             const bottom=(this.canvas.height-tr.f)/tr.d-box.actualBoundingBoxDescent;
             if(top<=bottom){
               const fitted=Math.min(bottom,Math.max(top,y));
               if(fitted!==y)stats.limited++;
               y=fitted;
             }
           }
           if(Number.isFinite(y))args[2]=y;
         }
         if(key==='fillText' && value.length===1){
           remember(this,value,Number(args[1]),Number(args[2]),measure.call(this,value));
         }
         if(value.length===1 && mark.test(value))return drawCell(this,key,original,args);
         return original.apply(this,args);
       }finally{
         this.font=old;
         if(spacing!==undefined)this.letterSpacing=spacing;
       }
     };
   }
 }
 document.addEventListener('flyff-thai-report',()=>{
   document.documentElement.dataset.flyffThaiReport=JSON.stringify({...stats,...gpu.stats,layout,size});
 });
})();


