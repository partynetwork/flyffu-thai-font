chrome.storage.local.get(['size','layout']).then(({size,layout})=>{
 document.dispatchEvent(new CustomEvent('flyff-thai-config',{detail:{size,layout:layout==='safe'?'safe':'auto'}}));
});
