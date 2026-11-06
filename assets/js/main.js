/* =====================================================================
   GEOTEC Ingeniería · JS del sitio (Inicio, Servicios, Proyectos, Novedades y eventos, Contacto)
   Cada módulo se activa solo si su sección existe en la página.
   JavaScript propio, sin librerías. Principios:
   - El contenido nunca depende del JS: sin él, todo se ve completo.
   - Solo se anima opacidad y posición; con "reducir movimiento" nada se mueve.
   - Las animaciones ligadas al scroll usan CSS (animation-timeline) cuando el
     navegador lo soporta; si no, este archivo escribe la variable --p.
   ===================================================================== */
(function () {
  'use strict';
  window.GEOTEC_JS = true;   // avisa al seguro del <head> que el JS sí corrió

  var root = document.documentElement;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  var desktop = window.matchMedia('(min-width: 960px)');
  var wide = window.matchMedia('(min-width: 900px)');
  var hasIO = 'IntersectionObserver' in window;
  var supportsSD = !!(window.CSS && CSS.supports && CSS.supports('animation-timeline: scroll()'));

  function $(s, c) { return (c || document).querySelector(s); }
  function $$(s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); }
  function clamp(v, a, b) { return Math.min(Math.max(v, a), b); }
  function fmt(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }

  /* ---------- Aviso breve (páginas o documentos aún pendientes) ---------- */
  var toastEl = $('[data-toast]');
  var toastTimer;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('is-visible'); }, 3200);
  }
  // data-soon sin valor: página en construcción; con valor: ese mensaje
  $$('[data-soon]').forEach(function (a) {
    a.addEventListener('click', function (e) {
      e.preventDefault();
      toast(a.getAttribute('data-soon') || 'Esta página se está construyendo. Por ahora puede recorrer el Inicio.');
    });
  });
  $$('[data-whatsapp]').forEach(function (a) {
    a.addEventListener('click', function (e) {
      e.preventDefault();
      toast('El número de WhatsApp está por confirmar. Escríbanos a comercial@geotecingenieria.com');
    });
  });

  /* ---------- Copiar al portapapeles (correos y dirección; sin JS estos botones no se muestran) ---------- */
  function copiarViejo(texto) {   // respaldo para navegadores sin la API del portapapeles
    var antes = document.activeElement;
    var t = document.createElement('textarea');
    t.value = texto;
    t.setAttribute('readonly', '');
    t.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
    document.body.appendChild(t);
    t.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) {}
    t.remove();
    if (antes && antes.focus) antes.focus();
    return ok;
  }
  function copiar(texto, aviso) {
    var listo = function () { toast(aviso || 'Copiado'); };
    var respaldo = function () {
      if (copiarViejo(texto)) listo();
      else toast('No se pudo copiar. Seleccione el texto y cópielo.');
    };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(texto).then(listo, respaldo);
    else respaldo();
  }
  $$('[data-copy]').forEach(function (b) {
    b.addEventListener('click', function () { copiar(b.getAttribute('data-copy'), b.getAttribute('data-copy-ok')); });
  });

  /* =====================================================================
     Hero: carrusel de cinco capítulos (foto o video + texto que cambia)
     ===================================================================== */
  var hero = $('[data-hero]');
  var Hero = !hero ? { start: function () {}, setHidden: function () {}, setCovered: function () {} } : (function () {
    var DUR = 6500;
    var slides = $$('[data-slide]', hero);
    var caps = $$('[data-cap]', hero);
    var pauseBtn = $('[data-pause]', hero);
    var prevBtn = $('[data-prev]', hero);
    var nextBtn = $('[data-next]', hero);
    var index = 0, timer = null, started = false;
    var userPaused = reduce, hidden = false, covered = false;
    var startAt = 0, remaining = DUR;
    var slideLeave = [], capLeave = [];         // limpian .is-leaving; se cancelan si esa imagen o texto vuelve a entrar o a salir

    hero.classList.add('is-paused');            // quieto hasta que termine el preámbulo
    syncPauseButton();

    function hydrate(i) {
      var s = slides[i];
      if (!s || s.dataset.ready) return;
      s.dataset.ready = '1';
      $$('source[data-srcset]', s).forEach(function (src) { src.srcset = src.dataset.srcset; });
      var img = $('img[data-src]', s);
      if (img) {
        if (img.dataset.srcset) img.srcset = img.dataset.srcset;
        img.src = img.dataset.src;
      }
      var v = $('video[data-src]', s);
      if (v && !v.getAttribute('src')) { v.src = v.dataset.src; v.preload = 'auto'; }
    }
    function videoOf(i) { return $('video', slides[i]); }
    function playVideo(i) {
      var v = videoOf(i);
      if (!v || reduce) return;
      hydrate(i);
      var p = v.play();
      if (p && p.catch) p.catch(function () {});
    }
    function stopVideo(i) { var v = videoOf(i); if (v) v.pause(); }

    function isPaused() { return userPaused || hidden || covered || !started; }
    function syncPauseButton() {
      pauseBtn.setAttribute('aria-pressed', String(userPaused));
      pauseBtn.setAttribute('aria-label', userPaused ? 'Reanudar el carrusel' : 'Pausar el carrusel');
    }
    function applyPause() {
      var paused = isPaused();
      if (paused) {
        if (timer) { clearTimeout(timer); timer = null; remaining = Math.max(400, remaining - (performance.now() - startAt)); }
        hero.classList.add('is-paused');
        stopVideo(index);
      } else {
        hero.classList.remove('is-paused');
        startAt = performance.now();
        clearTimeout(timer);
        timer = setTimeout(next, remaining);
        playVideo(index);
      }
    }
    function restartTimer() {
      clearTimeout(timer); timer = null;
      remaining = DUR;
      startAt = performance.now();
      if (!isPaused()) timer = setTimeout(next, DUR);
    }
    function go(i) {
      i = (i + slides.length) % slides.length;
      if (i === index) { restartTimer(); return; }
      var prev = index;
      index = i;
      hydrate(index);
      hydrate((index + 1) % slides.length);

      clearTimeout(slideLeave[prev]); clearTimeout(slideLeave[index]);
      slides[prev].classList.remove('is-active');
      slides[prev].classList.add('is-leaving');
      slides[index].classList.remove('is-leaving');
      slides[index].classList.add('is-active');
      slideLeave[prev] = setTimeout(function () { slides[prev].classList.remove('is-leaving'); stopVideo(prev); }, 1300);
      if (!isPaused()) playVideo(index);

      clearTimeout(capLeave[prev]); clearTimeout(capLeave[index]);
      caps[prev].classList.remove('is-active');
      caps[prev].classList.add('is-leaving');
      caps[prev].setAttribute('aria-hidden', 'true');
      caps[index].classList.remove('is-leaving');
      caps[index].classList.add('is-active');
      caps[index].removeAttribute('aria-hidden');
      capLeave[prev] = setTimeout(function () { caps[prev].classList.remove('is-leaving'); }, 700);
      restartTimer();
    }
    function next() { go(index + 1); }

    prevBtn.addEventListener('click', function () { go(index - 1); });
    nextBtn.addEventListener('click', function () { go(index + 1); });
    pauseBtn.addEventListener('click', function () {
      userPaused = !userPaused;
      syncPauseButton();
      applyPause();
    });

    return {
      start: function () {
        if (started) return;
        started = true;
        hydrate(1);
        restartTimer();
        applyPause();
      },
      setHidden: function (v) { if (hidden !== v) { hidden = v; applyPause(); } },
      setCovered: function (v) {
        if (covered === v) return;
        covered = v;
        hero.style.visibility = v ? 'hidden' : '';   // tapado por la cortina: no se pinta
        applyPause();
      }
    };
  })();
  document.addEventListener('visibilitychange', function () { Hero.setHidden(document.hidden); });

  /* =====================================================================
     Preámbulo: isotipo girando (como la web actual) mientras carga la página.
     Solo la primera vez por sesión. Los tiempos cuentan desde que empezó a
     cargar la página (performance.now()): se ve al menos 1 s (lo que tarda el
     isotipo en terminar de girar), se retira cuando la primera imagen del hero
     está lista (lo que el preámbulo tapa; no se espera a toda la página), y
     nunca la tapa más de 3,5 s. Tecla Esc para saltarlo.
     (El video MotionGraphic que se reproducía aquí se quitó el 2026-10-20.)
     ===================================================================== */
  (function intro() {
    var el = $('[data-intro]');
    if (!el || root.classList.contains('sin-intro')) {
      if (el) el.remove();
      Hero.start();
      return;
    }
    root.classList.add('is-intro-lock');
    var done = false;

    function finish() {
      if (done) return;
      done = true;
      clearTimeout(hardStop);
      try { sessionStorage.setItem('geotec-intro', '1'); } catch (e) {}
      el.classList.add('is-leaving');
      root.classList.remove('is-intro-lock');
      document.removeEventListener('keydown', onKey);
      Hero.start();
      setTimeout(function () {
        el.remove();
        document.dispatchEvent(new Event('geotec:intro-end'));
      }, 750);
    }
    function onKey(e) { if (e.key === 'Escape') finish(); }
    function whenReady() {
      setTimeout(finish, Math.max(0, 1000 - performance.now()));
    }

    var hardStop = setTimeout(finish, Math.max(0, 3500 - performance.now()));   // tope
    document.addEventListener('keydown', onKey);
    var first = $('.slide img', hero);
    (first && first.decode ? first.decode().catch(function () {}) : Promise.resolve()).then(whenReady);
  })();

  /* =====================================================================
     Navegación: píldora flotante, se oculta al bajar y aparece al subir
     ===================================================================== */
  var shell = $('[data-nav]');
  var nav = $('.nav', shell);
  var menuBtn = $('.nav__menu', shell);
  var navLinks = $$('[data-nav-link]', shell);
  function closeMenu() { nav.classList.remove('is-open'); menuBtn.setAttribute('aria-expanded', 'false'); }
  menuBtn.addEventListener('click', function () {
    var open = nav.classList.toggle('is-open');
    menuBtn.setAttribute('aria-expanded', String(open));
  });
  navLinks.forEach(function (a) { a.addEventListener('click', closeMenu); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeMenu(); });

  var lastY = window.scrollY;
  function updateNav(y, vh) {
    shell.classList.toggle('is-floating', y > 24);
    var open = nav.classList.contains('is-open');
    if (y > vh * 0.9 && y > lastY + 4 && !open && !shell.contains(document.activeElement)) shell.classList.add('is-hidden');
    else if (y < lastY - 4 || y < vh * 0.9) shell.classList.remove('is-hidden');
    lastY = y;
  }
  // El menú enlaza páginas (Nosotros = Inicio, Servicios, Proyectos, Novedades y eventos):
  // la página actual viene marcada en el HTML con aria-current="page".

  /* =====================================================================
     Aparición al entrar en pantalla (textos e imágenes con cortina)
     ===================================================================== */
  var pendingReveal = [];
  if (hasIO && !reduce) {
    root.classList.add('reveal-ready');
    pendingReveal = $$('[data-reveal], [data-curtain]');
    var revealIO = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add('is-in'); revealIO.unobserve(e.target); }
      });
    }, { rootMargin: '0px 0px -8% 0px' });
    pendingReveal.forEach(function (el) { revealIO.observe(el); });
    window.addEventListener('beforeprint', function () {
      pendingReveal.forEach(function (el) { el.classList.add('is-in'); });
    });
  }
  // Segundo seguro (la web actual quedaba con bloques vacíos): todo lo que ya está
  // en pantalla o quedó arriba se muestra aunque el observador no haya avisado.
  function revealCheck(vh) {
    if (!pendingReveal.length) return;
    pendingReveal = pendingReveal.filter(function (el) {
      if (el.classList.contains('is-in')) return false;
      if (el.getBoundingClientRect().top < vh * 0.95) { el.classList.add('is-in'); return false; }
      return true;
    });
  }

  /* ---------- Contadores (el número final ya está en el HTML) ---------- */
  if (hasIO && !reduce) {
    var countIO = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        countIO.unobserve(e.target);
        var el = e.target, target = +el.dataset.count, prefix = el.dataset.prefix || '', t0 = null;
        (function tick(t) {
          if (!t0) t0 = t;
          var p = Math.min((t - t0) / 1500, 1);
          el.textContent = prefix + fmt(Math.round(target * (1 - Math.pow(1 - p, 3))));
          if (p < 1) requestAnimationFrame(tick);
        })(performance.now());
      });
    }, { threshold: 0.6 });
    $$('[data-count]').forEach(function (el) { countIO.observe(el); });
  }

  /* =====================================================================
     Nosotros: el párrafo se "enciende" palabra por palabra con el scroll
     ===================================================================== */
  var hl = $('[data-highlight]');
  var hlWords = [], hlLit = -1;
  if (hl && !reduce) {
    var frag = document.createDocumentFragment();
    hl.textContent.trim().split(/(\s+)/).forEach(function (part) {
      if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(' ')); return; }
      var s = document.createElement('span');
      s.className = 'hl-word';
      s.textContent = part;
      frag.appendChild(s);
      hlWords.push(s);
    });
    hl.textContent = '';
    hl.appendChild(frag);
    hl.classList.add('is-hl');
  }
  function updateHighlight(vh) {
    if (!hlWords.length) return;
    var r = hl.getBoundingClientRect();
    var p = clamp((vh * 0.82 - r.top) / (r.height + vh * 0.32), 0, 1);
    var lit = Math.round(p * hlWords.length);
    if (lit === hlLit) return;
    var from = Math.min(lit, Math.max(hlLit, 0)), to = Math.max(lit, Math.max(hlLit, 0));
    for (var i = from; i < to; i++) hlWords[i].classList.toggle('is-lit', i < lit);
    if (hlLit < 0) for (var k = 0; k < lit; k++) hlWords[k].classList.add('is-lit');
    hlLit = lit;
  }

  /* =====================================================================
     Experiencia y trayectoria: fila activa, foto que cambia y línea de avance
     ===================================================================== */
  var tray = $('[data-tray]');
  var trayRows = $$('[data-tray-row]');
  var trayMedia = $$('.tray__media');
  var trayCaption = $('[data-tray-caption]');
  var trayList = $('[data-tray-list]');
  var trayActive = 0;
  function setTrayActive(i) {
    if (i === trayActive) return;
    trayRows[trayActive].classList.remove('is-active');
    trayRows[i].classList.add('is-active');
    trayMedia.forEach(function (m, j) {
      m.classList.toggle('is-active', j === i);
      if (m.tagName === 'VIDEO') {
        if (j === i && desktop.matches && !reduce) {
          if (!m.getAttribute('src')) m.src = m.dataset.src;
          var p = m.play(); if (p && p.catch) p.catch(function () {});
        } else { m.pause(); }
      }
    });
    if (trayCaption) {
      trayCaption.style.opacity = '0';
      setTimeout(function () { trayCaption.textContent = trayRows[i].dataset.caption; trayCaption.style.opacity = '1'; }, 220);
    }
    trayActive = i;
  }
  function updateTray(vh) {
    if (!tray) return;
    var lr = trayList.getBoundingClientRect();
    if (lr.bottom < -vh || lr.top > vh * 2) return;
    tray.style.setProperty('--tp', clamp((vh * 0.5 - lr.top) / lr.height, 0, 1).toFixed(3));
    var best = 0, bestDist = Infinity;
    trayRows.forEach(function (row, i) {
      var r = row.getBoundingClientRect();
      var d = Math.abs(r.top + r.height / 2 - vh * 0.5);
      if (d < bestDist) { bestDist = d; best = i; }
    });
    setTrayActive(best);
  }

  /* =====================================================================
     Líneas de negocio: el panel bajo el cursor (o con foco) se expande
     ===================================================================== */
  var lineas = $$('.linea');
  function openLinea(p) { lineas.forEach(function (x) { x.classList.toggle('is-open', x === p); }); }
  lineas.forEach(function (p) {
    p.addEventListener('mouseenter', function () { if (wide.matches && finePointer) openLinea(p); });
    p.addEventListener('focusin', function () { openLinea(p); });
    p.addEventListener('click', function (e) { if (!e.target.closest('a')) openLinea(p); });
    p.addEventListener('keydown', function (e) {
      if ((e.key === 'Enter' || e.key === ' ') && e.target === p) { e.preventDefault(); openLinea(p); }
    });
  });

  /* =====================================================================
     Video institucional: arranca solo y sin sonido cuando entra en pantalla
     y se detiene al salir. Controles del navegador: adelantar, atrasar,
     sonido y pantalla completa. Si la persona lo pausa, no vuelve a arrancar
     solo. Con "reducir movimiento" o ahorro de datos no arranca ni se descarga solo.
     ===================================================================== */
  var player = $('[data-player]');
  if (player) {
    var pv = $('video', player);
    var pvSource = $('source', pv);
    var saveData = !!(navigator.connection && navigator.connection.saveData);
    var autoOK = !reduce && !saveData;
    var vUserPaused = !autoOK, vInView = false, vByCode = false;

    if (!autoOK && pv.dataset.posterQuieto) pv.poster = pv.dataset.posterQuieto;
    // En teléfonos, la versión de 720 px (4 MB en vez de 10). Con preload="none" esto aún no descarga nada.
    if (pvSource.dataset.srcMovil && window.matchMedia('(max-width: 719px)').matches) {
      pvSource.src = pvSource.dataset.srcMovil;
      pv.load();
    }

    function vUpdate() {
      if (vInView && !vUserPaused && !document.hidden) {
        if (pv.paused) {
          pv.preload = 'auto';
          var p = pv.play();
          if (p && p.catch) p.catch(function () {});
        }
      } else if (!pv.paused) {
        vByCode = true;                          // pausa automática (salió de pantalla), no de la persona
        pv.pause();
      }
    }
    // Pausa o reproducción hecha por la persona con los controles del navegador
    pv.addEventListener('pause', function () {
      if (vByCode) { vByCode = false; return; }
      if (!pv.ended) vUserPaused = true;
    });
    pv.addEventListener('play', function () { vUserPaused = false; });
    // Con sonido se ve una vez; al terminar vuelve al bucle silencioso
    pv.addEventListener('volumechange', function () { pv.loop = pv.muted; });
    pv.addEventListener('ended', function () { pv.muted = true; pv.loop = true; vUpdate(); });
    if (hasIO) {
      new IntersectionObserver(function (entries) {
        vInView = entries[0].isIntersecting; vUpdate();
      }, { threshold: 0.25 }).observe(player);
      if (autoOK) {                              // empieza a descargar un poco antes de llegar
        var vNear = new IntersectionObserver(function (entries) {
          if (entries[0].isIntersecting) { pv.preload = 'auto'; vNear.disconnect(); }
        }, { rootMargin: '0px 0px 50% 0px' });
        vNear.observe(player);
      }
    } else { vInView = true; vUpdate(); }
    document.addEventListener('visibilitychange', vUpdate);
  }

  /* =====================================================================
     Molino de Nosotros: las fotos de las aspas se cargan al acercarse
     ===================================================================== */
  var molino = $('[data-molino]');
  if (molino) {
    var cargarAspas = function () {
      $$('image[data-href]', molino).forEach(function (im) {
        im.setAttribute('href', im.getAttribute('data-href'));
        im.removeAttribute('data-href');
      });
    };
    if (hasIO) {
      var molinoIO = new IntersectionObserver(function (entries) {
        if (entries[0].isIntersecting) { cargarAspas(); molinoIO.disconnect(); }
      }, { rootMargin: '600px 0px' });
      molinoIO.observe(molino);
    } else { cargarAspas(); }
    window.addEventListener('beforeprint', cargarAspas);
  }

  /* =====================================================================
     Mapa: el iframe de Google Maps solo se carga cuando se acerca a la pantalla
     ===================================================================== */
  var map = $('[data-map]');
  function loadMap() {
    if (!map || map.dataset.loaded) return;
    map.dataset.loaded = '1';
    var f = document.createElement('iframe');
    f.title = 'Mapa de la sede de GEOTEC en Bogotá';
    f.src = map.dataset.src;
    f.loading = 'lazy';
    f.referrerPolicy = 'no-referrer-when-downgrade';
    f.allowFullscreen = true;
    f.addEventListener('load', function () { var w = $('.ubi__map-wait', map); if (w) w.remove(); });
    map.appendChild(f);
  }
  if (map) {
    if (hasIO) {
      var mapIO = new IntersectionObserver(function (entries) {
        if (entries[0].isIntersecting) { loadMap(); mapIO.disconnect(); }
      }, { rootMargin: '600px 0px' });
      mapIO.observe(map);
    } else { loadMap(); }
  }

  /* =====================================================================
     Contacto flotante (WhatsApp / correo)
     ===================================================================== */
  var fab = $('[data-fab]');
  if (fab) {
    var fabBtn = $('.fab__btn', fab);
    var fabMenu = $('#fab-menu');
    var setFab = function (open) {
      fab.classList.toggle('is-open', open);
      fabMenu.hidden = !open;
      fabBtn.setAttribute('aria-expanded', String(open));
    };
    fabBtn.addEventListener('click', function () { setFab(fabMenu.hidden); });
    document.addEventListener('click', function (e) { if (!fab.contains(e.target)) setFab(false); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') setFab(false); });
  }

  /* =====================================================================
     Servicios: "¿Qué necesita resolver?". Cada situación es un botón que
     abre su respuesta (una abierta a la vez). En escritorio se ven como
     pestañas con la respuesta al lado; en móvil, la respuesta queda debajo
     del botón. Sin JS se ven todas las respuestas.
     ===================================================================== */
  var sit = $('[data-situaciones]');
  if (sit) {
    var sitBtns = $$('.sit__tab', sit);
    var sitOpen = function (i, focus) {
      sitBtns.forEach(function (b, j) {
        var on = j === i;
        b.setAttribute('aria-expanded', String(on));
        $('#' + b.getAttribute('aria-controls')).hidden = !on;
      });
      if (focus) sitBtns[i].focus();
    };
    sitBtns.forEach(function (b, i) {
      b.addEventListener('click', function () { sitOpen(i, false); });
      b.addEventListener('keydown', function (e) {   // flechas para recorrer las situaciones
        var n = sitBtns.length, j = null;
        if (e.key === 'ArrowDown' || e.key === 'ArrowRight') j = (i + 1) % n;
        else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') j = (i - 1 + n) % n;
        if (j !== null) { e.preventDefault(); sitOpen(j, true); }
      });
    });
    sitOpen(0, false);
  }

  /* =====================================================================
     Servicios: barra fija de líneas que marca la que se está leyendo
     ===================================================================== */
  var svcNav = $('[data-svc-nav]');
  var svcLinks = svcNav ? $$('a[href^="#"]', svcNav) : [];
  var svcSecs = svcLinks.map(function (a) { return $(a.getAttribute('href')); });
  var svcCur = -2;
  function updateSvcNav(vh) {
    if (!svcNav) return;
    var cur = -1;
    svcSecs.forEach(function (s, i) { if (s && s.getBoundingClientRect().top <= vh * 0.4) cur = i; });
    if (cur === svcCur) return;
    svcCur = cur;
    svcLinks.forEach(function (a, i) {
      if (i === cur) a.setAttribute('aria-current', 'true');
      else a.removeAttribute('aria-current');
    });
    if (cur >= 0) {   // en móvil la barra se desplaza para que el enlace activo quede a la vista
      var a = svcLinks[cur], bar = a.closest('ul');
      if (bar.scrollWidth > bar.clientWidth) bar.scrollTo({ left: a.offsetLeft - 16, behavior: reduce ? 'auto' : 'smooth' });
    }
  }

  /* =====================================================================
     Contacto: el formulario arma el correo para el responsable de la línea
     elegida, con copia a comercial@. El sitio aún no tiene un servicio de
     envío, así que se abre el programa de correo de la persona con todo
     escrito. Sin JS, el navegador envía lo mismo a comercial@ (mailto nativo).
     ===================================================================== */
  var form = $('[data-form-contacto]');
  if (form) {
    var COPIA = 'comercial@geotecingenieria.com';
    form.noValidate = true;   // la validación es la de este bloque: mensajes en español junto a cada campo
    var temas = $$('input[name="linea"]', form);
    var destino = $('[data-destino]', form);
    var destinoBase = destino.textContent;
    var okBox = $('[data-form-ok]', form);
    var responsables = $$('[data-responsable]');
    var ultimo = null;   // último correo armado: para "Copiar mensaje" y "Abrir de nuevo"

    var elegido = function () { return temas.filter(function (i) { return i.checked; })[0] || null; };
    // muestra a quién llega el mensaje y resalta su tarjeta en "Contacto directo"
    var pintarDestino = function () {
      var r = elegido();
      destino.textContent = r ? r.getAttribute('data-quien') : destinoBase;
      responsables.forEach(function (el) {
        el.classList.toggle('is-destino', !!r && el.getAttribute('data-responsable') === r.getAttribute('data-para'));
      });
    };
    temas.forEach(function (i) { i.addEventListener('change', pintarDestino); });
    // se puede llegar con el tema ya elegido y el comienzo del mensaje escrito (lo usan los botones de Servicios):
    // contacto.html?linea=estudios&mensaje=Necesito%20licenciar%20un%20proyecto.#escribanos
    // temas: estudios, seguimiento, sostenibilidad, abandono, otro
    var params = new URLSearchParams(location.search);
    var pedido = params.get('linea');
    temas.forEach(function (i) { if (i.value === pedido) i.checked = true; });
    var inicioMensaje = params.get('mensaje');
    if (inicioMensaje && !form.elements.mensaje.value) form.elements.mensaje.value = inicioMensaje.slice(0, 300) + '\n';
    pintarDestino();

    // cada bloque con data-err es obligatorio; el error se escribe debajo y queda enlazado con aria-describedby
    var cajas = $$('[data-err]', form);
    var revisar = function (caja) {
      var c = $('input, textarea', caja), msg = '';
      if (c.type === 'radio') msg = $('input:checked', caja) ? '' : caja.getAttribute('data-err');
      else if (c.type === 'checkbox') msg = c.checked ? '' : caja.getAttribute('data-err');
      else if (!c.value.trim()) msg = caja.getAttribute('data-err');
      else if (c.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.value.trim())) msg = 'Revise el correo: parece incompleto.';
      var err = $('.campo__error', caja);
      err.textContent = msg;
      err.hidden = !msg;
      caja.classList.toggle('is-error', !!msg);
      $$('input, textarea', caja).forEach(function (x) {
        if (msg) x.setAttribute('aria-invalid', 'true'); else x.removeAttribute('aria-invalid');
      });
      return !msg;
    };
    cajas.forEach(function (caja, n) {
      var err = document.createElement('p');
      err.className = 'campo__error';
      err.id = 'error-' + n;
      err.hidden = true;
      caja.appendChild(err);
      $$('input, textarea', caja).forEach(function (x) {
        x.setAttribute('aria-describedby', ((x.getAttribute('aria-describedby') || '') + ' ' + err.id).trim());
        // después del primer intento, el error se borra en cuanto el campo queda bien
        x.addEventListener(x.type === 'radio' || x.type === 'checkbox' ? 'change' : 'input', function () {
          if (caja.classList.contains('is-error')) revisar(caja);
        });
      });
    });

    var armar = function () {
      var r = elegido();
      var v = function (n) { return form.elements[n].value.trim(); };
      var tema = $('span', r.parentNode).textContent;
      var asunto = 'Solicitud de contacto · ' + tema + ' · ' + v('empresa');
      var texto = ['Tema: ' + tema, 'Nombre: ' + v('nombre'), 'Empresa o entidad: ' + v('empresa'), 'Correo: ' + v('correo')];
      if (v('telefono')) texto.push('Teléfono: ' + v('telefono'));
      texto.push('', v('mensaje').replace(/\r?\n/g, '\r\n'), '', '—',
        'Enviado desde el formulario de contacto de geotecingenieria.com.',
        'La persona autorizó el tratamiento de sus datos personales (Ley 1581 de 2012).');
      var para = r.getAttribute('data-to');
      var cuerpo = texto.join('\r\n');
      return {
        para: para, asunto: asunto, cuerpo: cuerpo,
        url: 'mailto:' + para + '?' + (para === COPIA ? '' : 'cc=' + COPIA + '&') +
             'subject=' + encodeURIComponent(asunto) + '&body=' + encodeURIComponent(cuerpo)
      };
    };
    var abrirCorreo = function () {
      var a = document.createElement('a');
      a.href = ultimo.url;
      a.click();
    };
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var malos = cajas.filter(function (c) { return !revisar(c); });   // revisa todos para mostrar todos los errores
      if (malos.length) { $('input, textarea', malos[0]).focus(); return; }
      ultimo = armar();
      abrirCorreo();
      $('[data-ok-para]', okBox).textContent = ultimo.para;
      okBox.hidden = false;
      $('[data-ok-t]', okBox).focus();
    });
    $('[data-ok-abrir]', okBox).addEventListener('click', abrirCorreo);
    $('[data-ok-copiar]', okBox).addEventListener('click', function () {
      copiar('Para: ' + ultimo.para + (ultimo.para === COPIA ? '' : '\nCC: ' + COPIA) +
             '\nAsunto: ' + ultimo.asunto + '\n\n' + ultimo.cuerpo.replace(/\r\n/g, '\n'), 'Mensaje copiado');
    });
    // si la persona cambia algo después de preparar el correo, el aviso deja de valer
    form.addEventListener('input', function () { okBox.hidden = true; });
  }

  /* =====================================================================
     Novedades y eventos: el estado de cada evento se calcula con la fecha
     de hoy (faltan n días, en curso o realizado), así la página no queda
     desactualizada; "Agregar al calendario" descarga un .ics hecho aquí
     mismo. Sin JS se ven las fechas fijas del HTML.
     ===================================================================== */
  var eventos = $$('[data-evento]');
  if (eventos.length) {
    var DIA = 864e5;
    var hoy = new Date();
    hoy.setHours(0, 0, 0, 0);
    var aFecha = function (s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); };
    var dos = function (n) { return ('0' + n).slice(-2); };
    var icsFecha = function (d) { return d.getFullYear() + dos(d.getMonth() + 1) + dos(d.getDate()); };
    var icsTexto = function (s) { return s.replace(/\\/g, '\\\\').replace(/[,;]/g, '\\$&').replace(/\n/g, '\\n'); };
    eventos.forEach(function (ev) {
      var ini = aFecha(ev.getAttribute('data-inicio'));
      var fin = aFecha(ev.getAttribute('data-fin'));
      var est = hoy > fin ? 'realizado' : (hoy >= ini ? 'en-curso' : 'proximo');
      var faltan = Math.round((ini - hoy) / DIA);
      ev.setAttribute('data-momento', est);
      var etiqueta = $('[data-estado]', ev);
      if (etiqueta) {
        etiqueta.textContent = est === 'realizado' ? 'Realizado' : est === 'en-curso' ? 'En curso'
          : faltan === 1 ? 'Empieza mañana' : 'Faltan ' + faltan + ' días';
      }
      var boton = $('[data-ics]', ev);
      if (!boton) return;
      if (est === 'realizado') { boton.hidden = true; return; }
      boton.addEventListener('click', function () {
        var finSig = new Date(fin.getFullYear(), fin.getMonth(), fin.getDate() + 1);   // en .ics el fin de un evento de días completos es exclusivo
        var txt = [
          'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//GEOTEC Ingenieria//Novedades y eventos//ES', 'CALSCALE:GREGORIAN',
          'BEGIN:VEVENT',
          'UID:' + ev.id + '@geotecingenieria.com',
          'DTSTAMP:' + new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z',
          'DTSTART;VALUE=DATE:' + icsFecha(ini),
          'DTEND;VALUE=DATE:' + icsFecha(finSig),
          'SUMMARY:' + icsTexto(ev.getAttribute('data-nombre')),
          'LOCATION:' + icsTexto(ev.getAttribute('data-lugar')),
          'URL:' + ev.getAttribute('data-url'),
          'DESCRIPTION:' + icsTexto('Más información: ' + ev.getAttribute('data-url')),
          'END:VEVENT', 'END:VCALENDAR'
        ].join('\r\n');
        var a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([txt], { type: 'text/calendar;charset=utf-8' }));
        a.download = ev.id + '.ics';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
        toast('Evento descargado: ábralo para agregarlo a su calendario.');
      });
    });
  }

  /* =====================================================================
     Carruseles (Novedades y eventos; casos de éxito de Proyectos).
     Pista con desplazamiento nativo e imán (scroll-snap) para deslizar con el
     dedo; flechas, contador "01 / 08", pausa (WCAG 2.2.2), barra de avance y,
     si existe, filtro por tipo (data-filtro / data-tipo). Avanza solo cada
     data-intervalo ms AUNQUE el cursor esté encima (pedido del usuario: antes
     se detenía con el cursor y parecía quieto); se detiene con la pausa, con
     el foco de teclado dentro, fuera de pantalla, con la pestaña oculta y con
     "reducir movimiento" (arranca en pausa). Si la persona desliza la pista,
     la cuenta vuelve a empezar. Va después del bloque de eventos porque usa su
     data-momento para mandar los eventos realizados al final.
     ===================================================================== */
  $$('[data-carrusel]').forEach(function (carrusel) {
    var pista = $('[data-carrusel-pista]', carrusel);
    var items = $$('[data-carrusel-item]', pista);
    items.filter(function (t) { return t.getAttribute('data-momento') === 'realizado'; })
      .forEach(function (t) { pista.appendChild(t); });
    items = $$('[data-carrusel-item]', pista);
    var contador = $('[data-carrusel-n]', carrusel);
    var pausaBtn = $('[data-carrusel-pausa]', carrusel);
    var barra = $('[data-carrusel-barra]', carrusel);
    var intervalo = +carrusel.getAttribute('data-intervalo') || 5000;
    if (barra) barra.style.setProperty('--t', intervalo + 'ms');
    var dos2 = function (n) { return (n < 10 ? '0' : '') + n; };
    var visibles = function () { return items.filter(function (t) { return !t.hidden; }); };
    var posicion = function (v, i) { return v[i].offsetLeft - v[0].offsetLeft; };
    // índice de la primera tarjeta a la vista y última posición posible (cuando ya se ve la última tarjeta)
    var indice = function () {
      var v = visibles(), x = pista.scrollLeft, mejor = 0;
      v.forEach(function (t, i) { if (Math.abs(posicion(v, i) - x) < Math.abs(posicion(v, mejor) - x)) mejor = i; });
      return mejor;
    };
    var ultimo = function () {
      var v = visibles(), max = pista.scrollWidth - pista.clientWidth;
      for (var i = 0; i < v.length; i++) if (posicion(v, i) >= max - 2) return i;
      return Math.max(0, v.length - 1);
    };
    var pintar = function () {
      if (contador) contador.innerHTML = '<b>' + dos2(Math.min(indice(), ultimo()) + 1) + '</b> / ' + dos2(visibles().length);
    };
    var porCodigo = false, porCodigoT = null;   // distingue el movimiento del carrusel del de la persona
    var mover = function (x, deGolpe) {
      porCodigo = true;
      clearTimeout(porCodigoT);
      porCodigoT = setTimeout(function () { porCodigo = false; }, 1000);
      pista.scrollTo({ left: x, behavior: reduce || deGolpe ? 'auto' : 'smooth' });
    };
    var ir = function (i) {
      var v = visibles();
      if (!v.length) return;
      var u = ultimo();
      if (i > u) i = 0;
      else if (i < 0) i = u;
      mover(posicion(v, i));
    };

    var autoOn = !reduce, teclado = false, enPantalla = true, autoTimer = null;
    var programar = function () {
      clearTimeout(autoTimer);
      var corre = autoOn && !teclado && enPantalla && !document.hidden && ultimo() > 0;
      if (barra) {
        barra.classList.remove('is-run');
        if (corre) { void barra.offsetWidth; barra.classList.add('is-run'); }   // reinicia la animación de la barra
      }
      if (corre) autoTimer = setTimeout(function () { ir(indice() + 1); programar(); }, intervalo);
    };
    var ponerPausa = function (pausado) {
      autoOn = !pausado;
      if (pausaBtn) {
        pausaBtn.setAttribute('aria-pressed', String(pausado));
        pausaBtn.setAttribute('aria-label', pausado ? 'Reanudar el carrusel' : 'Pausar el carrusel');
      }
      programar();
    };
    if (pausaBtn) pausaBtn.addEventListener('click', function () { ponerPausa(autoOn); });
    var prevBtn = $('[data-carrusel-prev]', carrusel), nextBtn = $('[data-carrusel-next]', carrusel);
    if (prevBtn) prevBtn.addEventListener('click', function () { ir(indice() - 1); programar(); });
    if (nextBtn) nextBtn.addEventListener('click', function () { ir(indice() + 1); programar(); });
    $$('[data-filtro]', carrusel).forEach(function (b) {
      b.addEventListener('click', function () {
        var f = b.getAttribute('data-filtro');
        $$('[data-filtro]', carrusel).forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
        items.forEach(function (t) { t.hidden = f !== 'todos' && t.getAttribute('data-tipo') !== f; });
        mover(0, true);
        pintar();
        programar();
      });
    });
    // solo el foco de teclado detiene el avance (un clic con el ratón en una flecha no)
    carrusel.addEventListener('focusin', function (e) {
      var deTeclado = true;
      try { deTeclado = e.target.matches(':focus-visible'); } catch (err) {}
      if (deTeclado) { teclado = true; programar(); }
    });
    carrusel.addEventListener('focusout', function (e) {
      if (!carrusel.contains(e.relatedTarget)) { teclado = false; programar(); }
    });
    if (hasIO) {
      new IntersectionObserver(function (entries) { enPantalla = entries[0].isIntersecting; programar(); }, { threshold: 0.3 }).observe(pista);
    }
    document.addEventListener('visibilitychange', programar);
    var pintando = false;
    pista.addEventListener('scroll', function () {
      if (!porCodigo) programar();   // la persona deslizó: la cuenta vuelve a empezar
      if (pintando) return;
      pintando = true;
      requestAnimationFrame(function () { pintar(); pintando = false; });
    }, { passive: true });
    window.addEventListener('resize', pintar);
    pintar();
    ponerPausa(reduce);
  });

  /* =====================================================================
     Respaldo de las animaciones ligadas al scroll (navegadores sin animation-timeline)
     ===================================================================== */
  var sdHero = $$('[data-sd^="hero-"]');
  var sdView = $$('[data-sd="parallax"], [data-sd="video"], [data-sd="molino"]');
  function updateSD(y, vh) {
    var hp = clamp(y / vh, 0, 1).toFixed(3);
    sdHero.forEach(function (el) { el.style.setProperty('--p', hp); });
    sdView.forEach(function (el) {
      var r = el.getBoundingClientRect();
      if (r.bottom < 0 || r.top > vh) return;
      var p = el.dataset.sd === 'video'
        ? clamp((vh - r.top) / r.height, 0, 1)
        : clamp((vh - r.top) / (vh + r.height), 0, 1);
      el.style.setProperty('--p', p.toFixed(3));
    });
  }

  /* =====================================================================
     Un solo ciclo de scroll para todo (requestAnimationFrame)
     ===================================================================== */
  var ticking = false;
  function onScroll() {
    var y = window.scrollY, vh = window.innerHeight;
    updateNav(y, vh);
    if (fab) fab.classList.toggle('is-visible', y > vh * 0.6);
    Hero.setCovered(y > vh * 1.02);
    revealCheck(vh);
    updateHighlight(vh);
    updateTray(vh);
    updateSvcNav(vh);
    if (!supportsSD && !reduce) updateSD(y, vh);
  }
  window.addEventListener('scroll', function () {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(function () { onScroll(); ticking = false; });
  }, { passive: true });
  window.addEventListener('resize', onScroll);
  window.addEventListener('load', onScroll);
  document.addEventListener('geotec:intro-end', onScroll);
  onScroll();
})();
