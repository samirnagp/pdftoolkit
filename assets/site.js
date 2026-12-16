(function(){
var $=function(s,r){return (r||document).querySelector(s)},$$=function(s,r){return [].slice.call((r||document).querySelectorAll(s))};
// Mega menu
var dd=$('.dd'),btn=$('.dd-btn');
if(btn){btn.addEventListener('click',function(e){e.stopPropagation();var o=dd.classList.toggle('open');btn.setAttribute('aria-expanded',o)});
document.addEventListener('click',function(e){if(!dd.contains(e.target)){dd.classList.remove('open');btn.setAttribute('aria-expanded','false')}});
document.addEventListener('keydown',function(e){if(e.key==='Escape'){dd.classList.remove('open');btn.setAttribute('aria-expanded','false')}})}
// Mobile drawer
var mb=$('.menu-btn'),h=$('.hdr');
if(mb)mb.addEventListener('click',function(){var o=h.classList.toggle('open');mb.setAttribute('aria-expanded',o);mb.textContent=o?'✕':'☰'});
// Tool search + category filter (home page)
var q=$('#q'),cards=$$('.card'),cat='All';
function apply(){var t=(q&&q.value||'').trim().toLowerCase(),n=0;
cards.forEach(function(c){var ok=(cat==='All'||c.dataset.cat===cat)&&(!t||c.dataset.name.indexOf(t)>-1);c.hidden=!ok;if(ok)n++});
var none=$('#none');if(none)none.hidden=n>0}
if(q){q.addEventListener('input',apply);
q.addEventListener('keydown',function(e){if(e.key==='Enter'){var f=cards.filter(function(c){return !c.hidden})[0];if(f)location.href=f.href}})}
$$('.chip').forEach(function(b){b.addEventListener('click',function(){cat=b.dataset.cat;$$('.chip').forEach(function(x){x.classList.toggle('on',x===b)});apply()})});
// Central consent manager is shared by homepage and tool pages.
})();
