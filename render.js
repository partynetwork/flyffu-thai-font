(()=>{
 if(!/^\/play\/?$/.test(location.pathname))return;
function installThaiGL(){
 const C=OffscreenCanvasRenderingContext2D.prototype;
 const measure=C.measureText,paint=C.fillText,read=C.getImageData;
 const shaped=new Map();
 const ctx=new OffscreenCanvas(96,96).getContext('2d',{willReadFrequently:true});
 const dict=new Map();
 const stats={known:0,matched:0,groups:0,errors:0,frames:0,reused:0,snapshots:0};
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
   const key=((x*side+y)*64+w)*64+h;
   const map=pix.matches;
   if(map.has(key))return map.get(key);
   const glyph=dict.get(signature(pix,w,h,x,y,side));
   if(map.size>=8192)map.clear();
   map.set(key,glyph);
   return glyph;
 }
 function plan(bytes,pix){
   const side=pix.side;
   const f=new Float32Array(bytes.buffer,bytes.byteOffset,bytes.byteLength/4);
   const list=[];
   let shift=0,prevX=-1e6,prevY=-1e6;
   let out;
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
     if(!out){list.adjusted=bytes.slice();out=new Float32Array(list.adjusted.buffer)}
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
     const pix=new Uint8Array(side*side*4);pix.side=side;pix.matches=new Map();stats.snapshots++;
     gl.readPixels(0,0,side,side,gl.RGBA,gl.UNSIGNED_BYTE,pix);
     return pix;
   }finally{gl.bindFramebuffer(gl.FRAMEBUFFER,old);gl.deleteFramebuffer(fb)}
 }
 const proto=WebGLRenderingContext.prototype;
 const image=proto.texImage2D,patch=proto.texSubImage2D;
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
     if(a[0]===3553&&a[1]===0&&dict.size){
       const tex=this.getParameter(32873);
       const entry=tex&&textures.get(tex);
       if(entry){
         // Reuse a CPU copy when the game uploads an untransformed RGBA patch.
         const [, ,x,y,w,h,fmt,type,bytes]=a;
         if(k==='texSubImage2D'&&entry.pix&&fmt===6408&&type===5121&&
           bytes instanceof Uint8Array&&w>0&&h>0&&bytes.length===w*h*4&&
           x>=0&&y>=0&&x+w<=entry.side&&y+h<=entry.side&&
           !this.getParameter(this.UNPACK_FLIP_Y_WEBGL)&&
           !this.getParameter(this.UNPACK_PREMULTIPLY_ALPHA_WEBGL)&&
           this.getParameter(this.UNPACK_ALIGNMENT)<=4){
           const pitch=w*4;
           for(let row=0;row<h;row++){
             entry.pix.set(bytes.subarray(row*pitch,(row+1)*pitch),((y+row)*entry.side+x)*4);
           }
           entry.pix.matches.clear();
           entry.version++;
           if(entry.unit){
             this.bindTexture(3553,entry.unit);
             try{patch.apply(this,a)}finally{this.bindTexture(3553,tex)}
           }
         }else{
           if(entry.unit)this.deleteTexture(entry.unit);
           entry.pix=null;
           textures.delete(tex);
         }
       }
     }
     return result;
   }
 }
 const upload=proto.bufferData,sub=proto.bufferSubData,draw=proto.drawElements;
 const buffers=new WeakMap(),textures=new WeakMap();
 function remember(gl,target,b){
   if(target!==34962||!dict.size)return;
   if(!(b instanceof Uint8Array)||b.length<160||b.length>1048576||b.length%4||b.byteOffset%4){
     buffers.delete(gl.getParameter(34964));
     return;
   }
   const f=new Float32Array(b.buffer,b.byteOffset,20);
   if(f[0]!==f[5]||f[1]!==f[11]||f[2]!==f[7]||f[10]!==f[15]||f[3]!==f[13]){
     buffers.delete(gl.getParameter(34964));return;
   }
   const buf=gl.getParameter(gl.ARRAY_BUFFER_BINDING);
   if(!buf)return;
   const prior=buffers.get(buf);
   if(prior&&prior.bytes.length===b.length){
     const prev=prior.words;
     if(b.byteOffset%4===0){
       const next=new Uint32Array(b.buffer,b.byteOffset,prev.length);
       let i=0;
       while(i<prev.length&&prev[i]===next[i])i++;
       if(i===prev.length){stats.reused++;return}
     }
   }
   const bytes=b.slice();
   buffers.set(buf,{bytes,words:new Uint32Array(bytes.buffer),cache:new WeakMap()});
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
 // Preserve the game's atlas in the upper half. Store shaped clusters below it.
 // This keeps the original index buffer, colors, blending and clipping intact.
 function position(entry,groups){
   const n=entry.side;
   const out=new Float32Array(groups.adjusted.buffer);
   for(let i=3;i<out.length;i+=5)out[i]*=.5;
   for(const {first,end,a,x,y,scale} of groups){
     const slot=entry.slots.get(a.id);
     for(let v=0;v<4;v++){
       const j=first*20+v*5,r=v>=2?a.w:0,b=v%2?a.h:0;
       out[j]=x+r*scale;out[j+1]=y+b*scale;
       out[j+2]=(slot.u+r)/n;out[j+3]=(slot.v+b)/(2*n);
     }
     // The remaining quads in a shaped cluster become zero-area triangles.
     out.fill(0,(first+1)*20,end*20);
   }
 }
 function batch(gl,entry,groups,source){
   const n=entry.side;
   if(!entry.unit&&n*2>gl.getParameter(gl.MAX_TEXTURE_SIZE))return false;
   if(entry.slots && groups.every(g=>entry.slots.has(g.a.id))){
     position(entry,groups);return true;
   }
   if(entry.slots&&entry.y+entry.line+48>=2*n){
     gl.deleteTexture(entry.unit);entry.unit=null;entry.slots=null;entry.version++;
   }
   const flip=gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL);
   const align=gl.getParameter(gl.UNPACK_ALIGNMENT);
   const premul=gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL);
   try{
     if(flip)gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
     if(premul)gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);
     if(align!==4)gl.pixelStorei(gl.UNPACK_ALIGNMENT,4);
     if(!entry.unit){
       const filter=gl.getTexParameter(3553,10240);
       entry.unit=gl.createTexture();
       gl.bindTexture(3553,entry.unit);
       gl.texParameteri(3553,10241,filter);gl.texParameteri(3553,10240,filter);
       gl.texParameteri(3553,10242,33071);gl.texParameteri(3553,10243,33071);
       image.call(gl,3553,0,6408,n,n*2,0,6408,5121,null);
       patch.call(gl,3553,0,0,0,n,n,6408,5121,entry.pix);
       entry.slots=new Map();entry.x=1;entry.y=n+1;entry.line=0;
     }else gl.bindTexture(3553,entry.unit);
     for(const {a} of groups){
       let slot=entry.slots.get(a.id);
       if(!slot){
         if(entry.x+a.w>=n){entry.x=1;entry.y+=entry.line+2;entry.line=0}
         if(entry.y+a.h>=2*n)return false;
         slot={u:entry.x,v:entry.y};
         patch.call(gl,3553,0,slot.u,slot.v,a.w,a.h,6408,5121,new Uint8Array(a.im.data.buffer));
         entry.slots.set(a.id,slot);entry.x+=a.w+2;entry.line=Math.max(entry.line,a.h);
       }
     }
     position(entry,groups);
     return true;
   }finally{
     gl.bindTexture(3553,source);
     if(flip)gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);
     if(premul)gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
     if(align!==4)gl.pixelStorei(gl.UNPACK_ALIGNMENT,align);
   }
 }
 function render(gl,args,buf,cache,tex){
   const prev=gl.getParameter(34964);
   if(prev!==buf)gl.bindBuffer(34962,buf);
   try{
     gl.bindTexture(3553,cache.entry.unit);
     sub.call(gl,34962,0,cache.groups.adjusted);
     draw.apply(gl,args);
     stats.groups+=cache.groups.length;
   }finally{
     sub.call(gl,34962,0,cache.original);
     if(prev!==buf)gl.bindBuffer(34962,prev);
     gl.bindTexture(3553,tex);
   }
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
   if(!entry||entry.side!==side){
     if(entry?.unit)gl.deleteTexture(entry.unit);
     entry={version:0,rev:stats.known,side,pix:snapshot(gl,tex,side)};textures.set(tex,entry);
   }
   if(!entry.pix)return false;
   if(entry.rev!==stats.known){entry.rev=stats.known;entry.pix.matches.clear()}
   let cache=rec.cache.get(tex);
   if(!cache||cache.entry!==entry||cache.version!==entry.version||cache.rev!==entry.rev||cache.count!==a[1]){
     const original=rec.bytes.subarray(0,a[1]/6*80);
     const groups=plan(original,entry.pix);
     if(groups.length&&!batch(gl,entry,groups,tex))groups.length=0;
     cache={entry,version:entry.version,rev:entry.rev,groups,original,count:a[1]};rec.cache.set(tex,cache);
     stats.matched+=groups.length;
   }
   if(!cache.groups.length)return false;
   stats.side=side;render(gl,a,buf,cache,tex);stats.frames++;return true;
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


