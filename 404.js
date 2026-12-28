/* GitHub Pages serves this file for every unknown URL, including unknown
   /project/<slug> paths. Keep the project-specific message for those, and a
   generic page-not-found message for everything else. */
(function(){
  const parts = window.location.pathname.split('/').filter(Boolean);
  const at = parts.indexOf('project');
  const unknownProject = at >= 0 && !!parts[at + 1];

  if(unknownProject){
    document.title = 'Project not found — STUD AI';
    document.getElementById('notFoundTitle').textContent = 'Project not found';
    document.getElementById('notFoundText').textContent =
      "This project doesn't exist or may have been removed.";
    const home = document.getElementById('notFoundHome');
    home.href = 'projects';
    home.textContent = 'All projects →';
  }

  fetch('site-data.json').then(r => r.json()).then(data => {
    document.getElementById('footerText').textContent = data.footer || '';
  }).catch(() => {});
})();
