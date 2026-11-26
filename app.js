(() => {
  'use strict';
  const $ = s => document.querySelector(s);
  const film = $('#method-film');
  let pendingSeek = null;
  let bufferedURL = null;
  let usingBuffer = false;
  let swappingSource = false;
  let bufferUnavailable = false;
  function useBufferedFilm() {
    if (!bufferedURL || usingBuffer || swappingSource) return;
    const position = film.currentTime;
    const wasPlaying = !film.paused;
    swappingSource = true;
    const restore = () => {
      film.removeEventListener('loadedmetadata', restore);
      usingBuffer = true;
      swappingSource = false;
      film.currentTime = pendingSeek === null ? position : pendingSeek;
      pendingSeek = null;
      if (wasPlaying && !document.hidden) film.play().catch(() => {});
    };
    film.addEventListener('loadedmetadata', restore);
    film.src = bufferedURL;
    film.load();
  }
  film.addEventListener('seeking', () => {
    if (usingBuffer || swappingSource || bufferUnavailable) return;
    pendingSeek = film.currentTime;
    useBufferedFilm();
  });
  film.addEventListener('pause', () => {
    if (!swappingSource) useBufferedFilm();
  });
  // A local object URL makes seeking independent of server byte-range support.
  fetch(film.querySelector('source').getAttribute('src'), {cache: 'force-cache'})
    .then(response => {
      if (!response.ok) throw new Error('Video fetch failed');
      return response.blob();
    })
    .then(blob => {
      bufferedURL = URL.createObjectURL(blob);
      if (film.paused || pendingSeek !== null) useBufferedFilm();
    })
    .catch(() => {
      bufferUnavailable = true;
      pendingSeek = null;
    });
  const allVideos = [...document.querySelectorAll('video')];
  const demoVideos = [...document.querySelectorAll('.demo video')];
  const primaryVideos = allVideos.filter(v => !demoVideos.includes(v));
  const visibleDemos = new Set();
  const manuallyPaused = new WeakSet();
  const automaticPauses = new WeakSet();
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  function pauseVideo(video) {
    if (video.paused) return;
    automaticPauses.add(video);
    video.pause();
  }
  function resumeDemos() {
    if (document.hidden || reducedMotion.matches || primaryVideos.some(v => !v.paused)) return;
    for (const video of visibleDemos) {
      if (video.paused && !manuallyPaused.has(video)) video.play().catch(() => {});
    }
  }
  demoVideos.forEach(video => {
    video.muted = true;
    video.loop = true;
    video.addEventListener('pause', () => {
      if (!automaticPauses.delete(video)) manuallyPaused.add(video);
    });
  });
  allVideos.forEach(video => video.addEventListener('play', () => {
    manuallyPaused.delete(video);
    const others = demoVideos.includes(video) ? primaryVideos : allVideos;
    for (const other of others) if (other !== video) pauseVideo(other);
  }));
  primaryVideos.forEach(video => video.addEventListener('pause', resumeDemos));
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(entries => {
      for (const e of entries) {
        const v = e.target;
        const visible = e.isIntersecting && e.intersectionRatio >= .25;
        if (demoVideos.includes(v)) {
          if (visible) visibleDemos.add(v); else visibleDemos.delete(v);
        }
        if (!visible) pauseVideo(v);
      }
      resumeDemos();
    }, {threshold: .25});
    allVideos.forEach(v => observer.observe(v));
  } else {
    demoVideos.forEach(v => visibleDemos.add(v));
    resumeDemos();
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) allVideos.forEach(pauseVideo); else resumeDemos();
  });
  reducedMotion.addEventListener('change', () => {
    if (reducedMotion.matches) demoVideos.forEach(pauseVideo); else resumeDemos();
  });
  const tabs = [...document.querySelectorAll('[role=tab]')];
  function activateTab(tab, focus = false) {
    tabs.forEach(t => {
      const active = t === tab; t.setAttribute('aria-selected', String(active)); t.tabIndex = active ? 0 : -1;
      document.getElementById(t.getAttribute('aria-controls')).hidden = !active;
    });
    if (focus) tab.focus();
  }
  tabs.forEach((tab,index) => {
    tab.addEventListener('click', () => activateTab(tab));
    tab.addEventListener('keydown', event => {
      let next;
      if (event.key === 'ArrowRight') next = (index+1)%tabs.length;
      if (event.key === 'ArrowLeft') next = (index+tabs.length-1)%tabs.length;
      if (event.key === 'Home') next = 0;
      if (event.key === 'End') next = tabs.length-1;
      if (next !== undefined) {event.preventDefault();activateTab(tabs[next],true);}
    });
  });
  const resultData = JSON.parse($('#results-data').textContent);
  const trackButtons = [...document.querySelectorAll('[data-track]')];
  function showTrack(index) {
    trackButtons.forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.track) === index)));
    const name = resultData.tracks[index];
    $('#chart-title').textContent = name;
    const container = $('#result-bars'); container.replaceChildren();
    container.setAttribute('aria-label', `${name} score chart`);
    const [low,high] = resultData.axis;
    let below = false;
    [...resultData.models].sort((a,b) => b.scores[index]-a.scores[index]).forEach(model => {
      const value = model.scores[index];
      const row = document.createElement('div'); row.className = 'bar-row' + (model.name === 'Dianjing' ? ' is-ours' : '');
      const label = document.createElement('span'); label.className = 'bar-name'; label.textContent = model.name;
      const track = document.createElement('div'); track.className = 'bar-track'; track.setAttribute('aria-hidden','true');
      const fill = document.createElement('span'); fill.className = 'bar-fill';
      if (value >= low) { fill.style.width = `${(value-low)/(high-low)*100}%`; track.append(fill); }
      else {below = true;track.className += ' below-axis';}
      const score = document.createElement('span'); score.className = 'bar-value';
      score.textContent = value.toFixed(2) + (value < low ? ' (<30)' : '');
      row.append(label,track,score);container.append(row);
    });
    $('#chart-note').textContent = 'Axis starts at 30 · displayed range 30–80.' + (below ? ' Values below 30 are listed without bars.' : '');
  }
  trackButtons.forEach(b => b.addEventListener('click', () => showTrack(Number(b.dataset.track))));
  $('#copy-citation').addEventListener('click', async () => {
    try {await navigator.clipboard.writeText($('#citation-text').textContent);$('#copy-status').textContent = 'BibTeX copied.';}
    catch {const range = document.createRange();range.selectNodeContents($('#citation-text'));const selection = window.getSelection();selection.removeAllRanges();selection.addRange(range);$('#copy-status').textContent = 'Citation selected. Use your device’s copy command.';}
  });
})();
