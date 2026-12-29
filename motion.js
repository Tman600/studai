/* Page motion for STUD AI. Anime.js does the tweening; this file decides what
   moves. Content stays visible when the library is missing, when motion is
   reduced, or when an animation throws. Transforms and opacity only.
   Entrance targets are hidden before they paint, so a scroll reveal never
   flashes the element on and then off. */
(function(){
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const narrow = window.matchMedia('(max-width: 700px)').matches;
  const lib = window.anime;
  const canMove = !reduce && lib && typeof lib.animate === 'function';
  const root = document.documentElement;

  function clear(nodes){
    nodes.forEach(node => {
      node.style.opacity = '';
      node.style.transform = '';
    });
  }

  function showAll(){
    root.classList.remove('motion-pending');
    clear(document.querySelectorAll('[data-motion], [data-motion-now]'));
  }

  function prepare(node){
    if(!node || node.dataset.motionDone === '1' || node.dataset.motionPrepared === '1') return;
    const distance = narrow ? 8 : 16;
    node.dataset.motionPrepared = '1';
    node.style.opacity = '0';
    node.style.transform = 'translateY(' + distance + 'px)';
  }

  function rise(nodes){
    const list = [...nodes].filter(node => node && node.dataset.motionDone !== '1');
    if(!canMove || list.length === 0) return;
    const distance = narrow ? 8 : 16;
    list.forEach(node => {
      prepare(node);
      node.dataset.motionDone = '1';
    });
    try{
      lib.animate(list, {
        opacity: [0, 1],
        y: [distance, 0],
        duration: narrow ? 380 : 620,
        delay: typeof lib.stagger === 'function' ? lib.stagger(narrow ? 36 : 64) : 0,
        ease: 'outCubic',
        onComplete: function(){ clear(list); }
      });
    }catch(err){
      clear(list);
    }
  }

  function watch(nodes){
    const list = [...nodes].filter(node => node && node.dataset.motionWatch !== '1');
    if(list.length === 0) return;
    if(!canMove || !('IntersectionObserver' in window)){
      if(canMove) rise(list);
      return;
    }
    const observer = new IntersectionObserver(entries => {
      const seen = [];
      entries.forEach(entry => {
        if(!entry.isIntersecting) return;
        observer.unobserve(entry.target);
        seen.push(entry.target);
      });
      if(seen.length) rise(seen);
    }, { threshold: 0.01, rootMargin: '0px 0px 12% 0px' });
    list.forEach(node => {
      node.dataset.motionWatch = '1';
      // Hide while the node is still off-screen, or before it has painted.
      prepare(node);
      observer.observe(node);
    });
  }

  window.STUD = window.STUD || {};
  window.STUD.reveal = function(scopeRoot){
    const scope = scopeRoot && scopeRoot.querySelectorAll ? scopeRoot : document;
    if(!canMove){
      showAll();
      return;
    }
    rise(scope.querySelectorAll('[data-motion-now]'));
    watch(scope.querySelectorAll('[data-motion]'));
    root.setAttribute('data-motion-armed', '1');
    root.classList.remove('motion-pending');
  };

  function boot(){
    if(!canMove){
      showAll();
      return;
    }
    window.STUD.reveal(document);
  }

  if(document.readyState === 'loading'){
    document.addEventListener('DOMContentLoaded', boot);
  }else{
    boot();
  }
})();
