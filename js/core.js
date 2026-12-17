/* core.js — движок деки «печатный цех». Без reveal.js.
   Клавиши: →/Space/PgDn/Enter вперёд, ←/PgUp назад, Home/End,
   O или Esc — обзор, P — пауза, F — полный экран, S — заметки. */
(function(){
'use strict';
var REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
var FLOWMQ  = window.matchMedia('(max-width: 900px), (orientation: portrait)');
var KEY='lk3-deck-pos';

var stage=document.getElementById('stage');
var viewport=document.getElementById('viewport');
var slides=[].slice.call(stage.querySelectorAll('section.slide, section.s-section'));
var N=slides.length, cur=0;

/* ---------- без тихих отказов ---------- */
var warned={};
function toast(msg){
  var t=document.getElementById('toast');
  if(!t){t=document.createElement('div');t.id='toast';
    t.style.cssText='position:fixed;left:50%;bottom:26px;transform:translateX(-50%);z-index:99;'+
      'background:#FFFDF5;border:3px solid #16140F;box-shadow:6px 6px 0 rgba(22,20,15,.14);'+
      'padding:12px 18px;font:700 14px/1.3 "JetBrains Mono",monospace;color:#16140F;max-width:80vw;';
    document.body.appendChild(t);}
  t.textContent=msg;t.style.display='block';
  clearTimeout(t._h);t._h=setTimeout(function(){t.style.display='none';},3200);
}
function warnOnce(k,msg){if(!warned[k]){warned[k]=1;toast(msg);}}
function store(v){try{localStorage.setItem(KEY,v);}catch(e){warnOnce('ls','localStorage недоступен: позиция слайда не сохранится');}}
function load(){try{return localStorage.getItem(KEY);}catch(e){return null;}}

/* ---------- битые картинки ---------- */
document.addEventListener('error',function(ev){
  var el=ev.target;
  if(el && el.tagName==='IMG'){
    var d=document.createElement('div');d.className='imgmiss';
    d.textContent='Файл не найден: '+ (el.getAttribute('src')||'').split('/').pop();
    el.parentNode.replaceChild(d,el);
  }
},true);

/* ---------- рама: акт, точки, номер ---------- */
var acts=['Введение'], actOf=[];
slides.forEach(function(s){
  if(s.classList.contains('s-section')) acts.push(s.getAttribute('data-title')||('Акт '+acts.length));
  actOf.push(acts.length-1);
});
slides.forEach(function(s,i){
  var f=document.createElement('div');f.className='frame';
  var dots='';for(var d=0;d<acts.length;d++)dots+='<span class="dot'+(d===actOf[i]?' on':'')+'"></span>';
  f.innerHTML='<span class="act">'+acts[actOf[i]]+'</span><span class="dots">'+dots+'</span>'+
              '<span class="num"><b>'+String(i+1).padStart(2,'0')+'</b> / '+N+'</span>';
  s.appendChild(f);
});

/* ---------- обзор ---------- */
var ov=document.createElement('div');ov.id='overview';
ov.innerHTML='<div class="ovhead">Обзор лекции</div><div class="ovgrid"></div>';
var grid=ov.querySelector('.ovgrid');
slides.forEach(function(s,i){
  var b=document.createElement('button');
  b.innerHTML='<span class="n">'+String(i+1).padStart(2,'0')+'</span>'+
    (s.classList.contains('s-section')?'<b>':'')+ (s.getAttribute('data-title')||'')+ (s.classList.contains('s-section')?'</b>':'');
  b.addEventListener('click',function(){closeOverview();go(i);});
  grid.appendChild(b);
});
document.body.appendChild(ov);
function openOverview(){document.body.classList.add('overview');markCur();}
function closeOverview(){document.body.classList.remove('overview');}
function markCur(){[].forEach.call(grid.children,function(b,i){b.classList.toggle('cur',i===cur);});}

/* ---------- пауза, заметки ---------- */
var notesPanel=document.createElement('div');notesPanel.id='notesPanel';
document.body.appendChild(notesPanel);
var pauseOv=document.createElement('div');pauseOv.id='pause';pauseOv.textContent='Пауза — нажмите P';
document.body.appendChild(pauseOv);
function updateNotes(){
  var n=slides[cur].querySelector('aside.notes');
  notesPanel.innerHTML='<h5>Заметки · слайд '+String(cur+1).padStart(2,'0')+'</h5>'+
    (n?n.innerHTML:'<p>Заметок к этому слайду нет.</p>');
}

/* ---------- счётчики и графики ---------- */
function animateCounters(sec){
  [].forEach.call(sec.querySelectorAll('.stat[data-count]'),function(el){
    var target=parseFloat(el.getAttribute('data-count')),suf=el.getAttribute('data-suffix')||'';
    if(REDUCED){el.textContent=target+suf;return;}
    var t0=performance.now();
    (function tick(t){
      var p=Math.min(1,(t-t0)/900);
      el.textContent=Math.round(target*(1-Math.pow(1-p,3)))+suf;
      if(p<1)requestAnimationFrame(tick);
    })(t0);
  });
}
function initCharts(sec){
  var cs=sec.querySelectorAll('canvas[data-chart]');
  if(!cs.length)return;
  if(window.Charts && window.Charts.init){window.Charts.init(sec);return;}
  [].forEach.call(cs,function(c){
    var d=document.createElement('div');d.className='imgmiss';
    d.textContent='График недоступен: не подключён js/charts.js';
    c.parentNode.replaceChild(d,c);
  });
}

/* ---------- навигация ---------- */
function isFlow(){return document.documentElement.classList.contains('mobile-flow');}
function fragments(sec){return [].slice.call(sec.querySelectorAll('.fragment'));}
function go(n,keepFrag){
  n=Math.max(0,Math.min(N-1,n));
  if(n===cur && slides[cur].classList.contains('is-active') && !isFlow())return;
  slides.forEach(function(s){s.classList.remove('is-active');});
  cur=n;
  var sec=slides[cur];sec.classList.add('is-active');
  if(!keepFrag)fragments(sec).forEach(function(f){f.classList.remove('visible');});
  if(isFlow()){sec.scrollIntoView({behavior:REDUCED?'auto':'smooth',block:'start'});}
  animateCounters(sec);initCharts(sec);updateNotes();markCur();
  store(String(cur));
  try{history.replaceState(null,'','#'+(cur+1));}catch(e){}
}
function next(){
  var fr=fragments(slides[cur]).filter(function(f){return !f.classList.contains('visible');});
  if(fr.length && !isFlow()){fr[0].classList.add('visible');return;}
  go(cur+1);
}
function prev(){
  var vis=fragments(slides[cur]).filter(function(f){return f.classList.contains('visible');});
  if(vis.length && !isFlow()){vis[vis.length-1].classList.remove('visible');return;}
  go(cur-1);
}

/* ---------- масштаб холста ---------- */
function fit(){
  if(isFlow()){stage.style.transform='none';return;}
  var s=Math.min(window.innerWidth/1280,window.innerHeight/720);
  s=Math.max(.1,Math.min(2,s));
  stage.style.transform='scale('+s+')';
}

/* ---------- мобильная лента ---------- */
function applyFlow(){
  var on=FLOWMQ.matches;
  document.documentElement.classList.toggle('mobile-flow',on);
  fit();
  if(on){slides.forEach(function(s){s.classList.add('is-active');});observeFlow();}
  else{slides.forEach(function(s,i){s.classList.toggle('is-active',i===cur);});}
}
var io=null;
function observeFlow(){
  if(io||!('IntersectionObserver' in window))return;
  io=new IntersectionObserver(function(es){
    es.forEach(function(e){
      if(e.isIntersecting){cur=slides.indexOf(e.target);store(String(cur));
        try{history.replaceState(null,'','#'+(cur+1));}catch(err){}}
    });
  },{threshold:.5});
  slides.forEach(function(s){io.observe(s);});
}

/* ---------- клик по терминам и flip-карточкам ---------- */
document.addEventListener('click',function(e){
  var t=e.target.closest('.term');
  if(t){t.classList.toggle('open');}
  var f=e.target.closest('.flip');
  if(f){f.classList.toggle('open');}
});

/* ---------- клавиатура ---------- */
document.addEventListener('keydown',function(e){
  if(e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName))return;
  var k=e.key;
  if(document.body.classList.contains('paused')){
    if(k==='p'||k==='P'||k==='з'||k==='З'||k==='Escape')document.body.classList.remove('paused');
    return;
  }
  if(document.body.classList.contains('overview')){
    if(k==='Escape'||k==='o'||k==='O'||k==='щ'||k==='Щ')closeOverview();
    return;
  }
  switch(k){
    case 'ArrowRight':case ' ':case 'PageDown':case 'Enter':e.preventDefault();next();break;
    case 'ArrowLeft':case 'PageUp':case 'Backspace':e.preventDefault();prev();break;
    case 'Home':e.preventDefault();go(0);break;
    case 'End':e.preventDefault();go(N-1);break;
    case 'o':case 'O':case 'щ':case 'Щ':openOverview();break;
    case 'Escape':closeOverview();break;
    case 'p':case 'P':case 'з':case 'З':document.body.classList.add('paused');break;
    case 'f':case 'F':case 'а':case 'А':
      if(document.fullscreenElement){document.exitFullscreen().catch(function(){});}
      else{document.documentElement.requestFullscreen().catch(function(){warnOnce('fs','Полный экран недоступен в этом окружении');});}
      break;
    case 's':case 'S':case 'ы':case 'Ы':
      document.body.classList.toggle('notes-on');updateNotes();break;
  }
});

/* ---------- свайпы (только холст) ---------- */
var tx=0,ty=0;
viewport.addEventListener('touchstart',function(e){tx=e.touches[0].clientX;ty=e.touches[0].clientY;},{passive:true});
viewport.addEventListener('touchend',function(e){
  if(isFlow())return;
  var dx=e.changedTouches[0].clientX-tx,dy=e.changedTouches[0].clientY-ty;
  if(Math.abs(dx)>60 && Math.abs(dx)>Math.abs(dy)){dx<0?next():prev();}
},{passive:true});

/* ---------- старт ---------- */
window.addEventListener('resize',fit);
if(FLOWMQ.addEventListener)FLOWMQ.addEventListener('change',applyFlow);
applyFlow();fit();
var start=0;
var h=parseInt((location.hash||'').replace('#',''),10);
if(h>=1&&h<=N)start=h-1;else{var p=parseInt(load(),10);if(p>=0&&p<N)start=p;}
go(start,true);
updateNotes();
})();