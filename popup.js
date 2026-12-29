const $=id=>document.getElementById(id);
let active;
function show(){
 $('sample').style.fontSize=16*Number($('size').value)/100+'px';
 $('note').textContent=active && active.layout===$('layout').value && active.size===Number($('size').value)
 ? 'กำลังใช้ค่านี้ในหน้าเกม' : 'รีโหลดหน้าเกมเมื่อพร้อมเพื่อใช้ค่าที่เลือก';
}
async function save(){
 await chrome.storage.local.set({size:Number($('size').value),layout:$('layout').value});
 show();
}
(async()=>{
 const {size=120,layout='auto'}=await chrome.storage.local.get(['size','layout']);
 $('size').value=String(size);$('layout').value=layout==='safe'?'safe':'auto';
 $('size').onchange=$('layout').onchange=save;
 show();
 const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
 if(!/^https:\/\/universe\.flyff\.com\/play\/?([?#]|$)/.test(tab?.url))return;
 const [{result:s}]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:()=>{
   const data=document.documentElement.dataset;
   document.dispatchEvent(new Event('flyff-thai-report'));
   const report=data.flyffThaiReport;
   delete data.flyffThaiReport;
   return report?JSON.parse(report):null;
 }});
 if(!s)return;
 active=s;show();
 $('report').textContent=[
 'ภาพอักษรไทย  '+s.known+'   •   ขนาดที่จับคู่  '+(s.side||'–'),
 'กลุ่มสระที่จับคู่ได้  '+s.matched,
 'วาดกลุ่มอักษรผ่าน WebGL  '+s.groups,
 'ชุดที่รวมการวาด  '+s.frames,
 'อ่านภาพฟอนต์จาก GPU  '+s.snapshots,
 'ข้อผิดพลาด  '+s.errors
 ].join('\n');
})();
