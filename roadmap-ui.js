/* Standalone adaptation of the production sun/moon theme switch. */
(function(){'use strict';
function init(){
 const chart=document.getElementById('interactive');if(!chart)return;
 const personal=chart.dataset.personalBuilder==='true',custom=chart.classList.contains('pb-builder');
 const root=personal?document.getElementById('personal-roadmap'):chart;if(!root)return;
 const key='pj-roadmap-color-theme';let pref=null;try{pref=localStorage.getItem(key)}catch(e){}
 let btn=custom?document.getElementById('pb-theme'):null;
 if(!btn){const toolbar=personal?root.querySelector('[aria-label="Personal roadmap tools"]'):root.querySelector('.scr-toolbar-end');if(!toolbar)return;btn=document.createElement('button');btn.type='button';btn.id='pj-roadmap-theme';toolbar.insertBefore(btn,toolbar.querySelector('details')||null)}
 function apply(dark,save){document.body.classList.toggle('pj-roadmap-dark',dark);btn.setAttribute('aria-pressed',String(dark));btn.setAttribute('aria-label',dark?'Switch to light mode':'Switch to dark mode');btn.title=dark?'Switch to light mode':'Switch to dark mode';if(!custom)btn.textContent=btn.title;if(save)try{localStorage.setItem(key,dark?'dark':'light')}catch(e){}}
 if(custom){if(pref!==null&&(pref==='dark')!==(btn.getAttribute('aria-pressed')==='true'))btn.click();apply(btn.getAttribute('aria-pressed')==='true',false);btn.addEventListener('click',()=>apply(btn.getAttribute('aria-pressed')==='true',true));}
 else{apply(pref==='dark',false);btn.addEventListener('click',()=>apply(btn.getAttribute('aria-pressed')!=='true',true));}
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
