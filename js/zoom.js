/* ============================================================
   zoom.js — the plate follows the open card.

   When a station opens, the camera on the anatomical plate flies to the
   organ. As it arrives, a professional illustration of THAT organ fades in
   on the plate itself, registered over the organ's own outline — the way a
   3-D viewer swaps in a higher-detail model as you get closer. When the reader
   opens a card of the Learn text, the illustration can give way to that card's
   own view (a real photograph of the teeth, say), fading out and in on the
   plate; closing the card brings the organ back (9 Nov 2026: every station's
   sentences are cards, and the plate no longer follows the scroll).

   Each step can carry its own labels (drawn by us, in plate coordinates, so
   the camera never cuts a word), a spotlight on the organ being read about,
   and an animation drawn on the illustration (plateanim.js). Nothing pops
   up over the page, and nothing shown here is repeated in the text on the
   right. "Whole body" pulls the camera back and the detail fades.

   The data — pictures, where their organs sit, labels, steps — is in
   js/data/zoom.js.
   ============================================================ */
(function (global) {
  'use strict';

  var VIEW = { x:-88, y:-12, w:530, h:848 };          /* the plate's home view */
  var ASPECT = VIEW.h / VIEW.w;

  var NS = 'http://www.w3.org/2000/svg', XL = 'http://www.w3.org/1999/xlink';
  /* camera frame per organ, in plate coordinates: centre and the width shown */
  /* Centred on the organ they frame. These used to sit tens of units off it — the stomach
     46 to its right, the gall bladder 52 to its left — which a tall desktop panel hides but
     a phone's short wide one does not: the body reads as pushed to one side, or as floating
     high with empty plate below it. Measured against each organ's own painted extent. */
  /* Centred on the organ each one frames — measured against its painted extent, because the
     stomach sat 46 units right of its own and the gall bladder 52 left, which a tall panel
     hides and a phone's does not. Only cx and cy: the widths are what they were, because the
     width sets the scale, and the scale decides whether an animation draws its full labels
     or its compact ones. */
  var CAM = {
    'mouth':          { cx:150, cy:150, w:172 },   /* room to the right of the pharynx for its label; closed in until the empty space below the jaw is gone */
    'salivary-glands': { cx:146, cy:146, w:160 },
    'epiglottis':     { cx:152, cy:190, w:190 },
    'oesophagus':     { cx:178, cy:318, w:250 },
    'stomach':        { cx:192, cy:508, w:200 },
    'liver':          { cx:161, cy:468, w:220 },
    'gall-bladder':   { cx:155, cy:492, w:200 },
    'pancreas':       { cx:170, cy:535, w:240 },
    'duodenum':       { cx:165, cy:548, w:190 },
    'ileum-villi':    { cx:190, cy:622, w:300 },
    'colon':          { cx:178, cy:652, w:280 },
    'rectum-anus':    { cx:177, cy:751, w:95 },
    /* not an organ: the practical is drawn on the plate's own grid, and framed like one */
    'visking':        { cx:170, cy:322, w:280 }    /* close in: the drawn canal is only ~30 units across */
  };
  /* the organ shapes inside the biliary plate, found by their fill colour */
  var SPOT_FILLS = { liver:['#967348', '#c58c55'], 'gall-bladder':['#d1e8c5'], pancreas:['#e89e55'],
                     duodenum:['#f69799', '#facccc', '#f7c5b5', '#f16668'] };
  var SPOT_SRC = 'assets/photos/biliary-system-plain2.svg';

  var svg = null, layer = null, maskRect = null, strip = null, backRect = null;
  var keyImg = null, keyImgFront = null, keyWrap = null, keyCache = {};
  var gImgs = null, gOver = null, dimRect = null, spotImg = null, spotClip = null, spotLine = null, gAnim = null, gLabels = null, gInsets = null, gKeys = null, softBlur = null;
  var defs = null, clipN = 0;                 /* for clipped paint copies, see applyStep */
  var cur = { x:VIEW.x, y:VIEW.y, w:VIEW.w, h:VIEW.h };
  var anim = null, station = null, detail = null, detailCam = null;
  var steps = [], stepIdx = -1, fade = 1, fadeTimer = null, want = 0;
  var SPOT = null, spotLoading = false, hidden = [], spotted = [], arriving = false;

  function frameFor(cam) {
    if (!cam) return { x:VIEW.x, y:VIEW.y, w:VIEW.w, h:VIEW.h };
    var w = cam.w, h = w * ASPECT;
    return { x:cam.cx - w / 2, y:cam.cy - h * 0.46, w:w, h:h };
  }
  function zoomOf(b) { return VIEW.w / b.w; }
  function setBox(b) {
    cur = b;
    if (!svg) return;
    svg.setAttribute('viewBox', b.x + ' ' + b.y + ' ' + b.w + ' ' + b.h);
    var z = zoomOf(b), zoomed = z > 1.25;
    svg.classList.toggle('is-zoomed', zoomed);
    var host = document.querySelector('.bodycol');
    if (host) host.classList.toggle('is-zoomed', zoomed);
    /* the detail fades in as the camera closes on the station's own frame:
       none at the whole-body view, fully on when it has arrived */
    var k = 0;
    if (detail && detailCam) {
      var span = VIEW.w - detailCam.w * 1.08;
      k = Math.max(0, Math.min(1, (VIEW.w - b.w) / span));
      k = k * k * (3 - 2 * k);
    }
    if (layer) layer.style.opacity = detail ? k * fade : 0;
    svg.classList.toggle('has-detail', !!detail && k > 0.05);
    if (strip) strip.classList.toggle('is-on', !!detail && k > 0.6 && fade > 0);
  }
  /* Tween the viewBox. A timer finishes the leg if requestAnimationFrame is
     starved (background tab), so the camera can never be left half way. */
  /* `then` runs when the camera has actually arrived — including when the flight is skipped
     for reduced motion — so callers never have to guess at a duration. */
  function flyTo(target, ms, then) {
    if (anim) { cancelAnimationFrame(anim.raf); clearTimeout(anim.timer); anim = null; }
    if (ms === 0 || prefersStill()) { setBox(target); if (then) then(); return; }
    var from = cur, t0 = null, done = false;
    anim = {};
    function finish() { if (done) return; done = true; if (anim) { cancelAnimationFrame(anim.raf); clearTimeout(anim.timer); } anim = null; setBox(target); if (then) then(); }
    function step(now) {
      if (done) return;
      if (t0 === null) t0 = now;
      var k = Math.min(1, (now - t0) / ms);
      var e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      setBox({ x:from.x + (target.x - from.x) * e, y:from.y + (target.y - from.y) * e,
               w:from.w + (target.w - from.w) * e, h:from.h + (target.h - from.h) * e });
      if (k < 1) anim.raf = requestAnimationFrame(step); else finish();
    }
    anim.raf = requestAnimationFrame(step);
    anim.timer = setTimeout(finish, ms + 120);
  }
  function prefersStill() {
    return global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
  /* Reduce motion (9 Nov 2026): a plate drawing stands still on the frame it shows `t` seconds in — the view's `still` in
     js/data/zoom.js, a moment when every part of it shows, else 2 s. Each of its SMIL animations is made to have run for
     exactly that long and to have ended just now, by the plate's own clock, and to stay there (fill freeze, its repeat
     cut there); one that has not begun by then is taken out, and one already over keeps its own ending. (An animation
     made to end before the clock's start is not drawn at all: the browser keeps no interval that ends before time 0,
     so the part falls back to its plain look — tried first, 9 Nov 2026: the saliva drops and the bolus were missing.)
     The picture is the frame a reader without Reduce motion sees at that moment. Only the drawing's own animations change: the plate's clock runs on, so the tour's droplets,
     which share it, are left alone. The Practicals bench has no animation of its own and stays fully pressable. */
  function holdStill(g, html, t) {
    var secs = function (v) { v = String(v || '').trim(); var n = parseFloat(v); return /ms$/.test(v) ? n / 1000 : /min$/.test(v) ? n * 60 : n; };
    var now = 0; try { now = svg.getCurrentTime(); } catch (e) {}
    var end = Math.max(0.001, now - 0.02);
    var tmp = document.createElementNS(NS, 'g');
    tmp.innerHTML = html;
    Array.prototype.forEach.call(tmp.querySelectorAll('animate, animateTransform, animateMotion, animateColor, set'), function (a) {
      var b = secs(a.getAttribute('begin') || '0'); if (isNaN(b)) b = 0;
      var d = secs(a.getAttribute('dur')), rc = a.getAttribute('repeatCount'), rd = a.getAttribute('repeatDur');
      var span = rc === 'indefinite' || rd === 'indefinite' || isNaN(d) ? Infinity
        : Math.min(rc ? parseFloat(rc) * d : Infinity, rd ? secs(rd) : Infinity, !rc && !rd ? d : Infinity);
      var run = t - b;
      if (run < 0) { a.parentNode.removeChild(a); return; }
      run = Math.max(run, 0.001);                     /* one that begins at that very moment shows its first frame */
      if (d > 0 && run >= d && Math.abs(run / d - Math.round(run / d)) < 1e-6) run += 0.001;   /* a loop just ending: its next start */
      if (run >= span) {
        if (a.getAttribute('fill') === 'freeze') a.setAttribute('begin', (end - span).toFixed(3) + 's'); else a.parentNode.removeChild(a);
        return;
      }
      a.removeAttribute('repeatCount'); a.removeAttribute('end');
      a.setAttribute('repeatDur', run.toFixed(3) + 's');
      a.setAttribute('begin', (end - run).toFixed(3) + 's');
      a.setAttribute('fill', 'freeze');
    });
    g.textContent = '';
    while (tmp.firstChild) g.appendChild(tmp.firstChild);
  }

  /* ---------- the detail layer, drawn inside the plate ---------- */
  function el(name, attrs, parent) {
    var n = document.createElementNS(NS, name);
    for (var k in attrs) if (attrs.hasOwnProperty(k)) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  }
  function build() {
    if (!svg) return;
    if (layer && layer.isConnected) return;
    layer = null;
    defs = svg.querySelector('defs') || svg.insertBefore(document.createElementNS(NS, 'defs'), svg.firstChild);
    var filt = el('filter', { id:'detailSoft', x:'-20%', y:'-20%', width:'140%', height:'140%' }, defs);
    softBlur = el('feGaussianBlur', { stdDeviation:'14' }, filt);
    /* Takes the printed paper out of an illustration: alpha is derived from how light each
       pixel is, so white becomes transparent and the ink stays. mix-blend-mode cannot do this
       here — the detail layer carries its own opacity, which isolates blending inside it, so
       the picture would only ever multiply against its own group. */
    var kw = el('filter', { id:'dropWhite', x:'0%', y:'0%', width:'100%', height:'100%',
                            'color-interpolation-filters':'sRGB' }, defs);
    el('feColorMatrix', { type:'luminanceToAlpha', in:'SourceGraphic', result:'lum' }, kw);
    var ct = el('feComponentTransfer', { in:'lum', result:'mask' }, kw);
    el('feFuncA', { type:'table', tableValues:'1 1 0.98 0.75 0' }, ct);
    el('feComposite', { in:'SourceGraphic', in2:'mask', operator:'in' }, kw);
    var sh = el('filter', { id:'insetShadow', x:'-20%', y:'-20%', width:'140%', height:'150%' }, defs);
    el('feDropShadow', { dx:'0', dy:'1.2', stdDeviation:'1.6', 'flood-color':'#3a2e1c', 'flood-opacity':'.35' }, sh);
    /* explicit region: the default is the current viewport +10%, which clips a zoomed camera at a hard edge */
    var mask = el('mask', { id:'detailMask', maskUnits:'userSpaceOnUse', x:'-4000', y:'-4000', width:'10000', height:'10000' }, defs);
    maskRect = el('rect', { fill:'#fff', rx:'22', filter:'url(#detailSoft)' }, mask);
    spotClip = el('clipPath', { id:'detailSpot', clipPathUnits:'userSpaceOnUse' }, defs);

    layer = el('g', { 'class':'detail' });
    layer.style.opacity = 0;
    backRect = el('rect', { fill:'#FFFDF9', mask:'url(#detailMask)' }, layer);
    gImgs = el('g', { 'class':'detail__imgs', mask:'url(#detailMask)' }, layer);
    dimRect = el('rect', { fill:'#FFFDF9', opacity:'.66', mask:'url(#detailMask)', width:'0', height:'0' }, layer);
    var km = el('mask', { id:'detailKey', maskUnits:'userSpaceOnUse', maskContentUnits:'userSpaceOnUse', x:'-4000', y:'-4000', width:'10000', height:'10000' }, defs);
    keyImg = el('image', { preserveAspectRatio:'none', width:'0', height:'0' }, km);
    var glow = el('filter', { id:'spotGlow', x:'-20%', y:'-20%', width:'140%', height:'140%' }, defs);
    el('feDropShadow', { dx:'0', dy:'0', stdDeviation:'1.6', 'flood-color':'#E8A33D', 'flood-opacity':'.95' }, glow);
    spotImg = el('image', { 'clip-path':'url(#detailSpot)', mask:'url(#detailMask)', preserveAspectRatio:'none', width:'0', height:'0' }, layer);
    keyWrap = el('g', { filter:'url(#spotGlow)' }, layer);
    keyImgFront = el('image', { mask:'url(#detailKey)', preserveAspectRatio:'none', width:'0', height:'0' }, keyWrap);
    spotLine = el('g', { 'class':'detail__spot', fill:'none', stroke:'#D9962B', 'stroke-linejoin':'round', opacity:'.9' }, layer);
    /* a cut-out photograph laid over the drawing sits here, under the animation, so the duct
       and the juice moving down it still read on top of it */
    gOver = el('g', { 'class':'detail__over' }, layer);
    gAnim = el('g', { 'class':'detail__anim' }, layer);
    /* A bench is worked, not watched: clicks inside the animation layer are handed to it,
       and the layer is redrawn from the state the click produced. */
    gAnim.addEventListener('click', onBench);
    gAnim.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onBench(e); }
    });
    /* a photograph drawn inside an animation can still be opened full size */
    gAnim.addEventListener('click', function (ev) {
      var t = ev.target.closest ? ev.target.closest('[data-lightbox]') : null;
      if (!t) return;
      ev.stopPropagation();
      if (typeof global.LabLightbox === 'function') global.LabLightbox(Assets.url(t.getAttribute('data-lightbox')), t.getAttribute('data-cap') || '', 'Photograph');
    });
    gLabels = el('g', { 'class':'detail__labels' }, layer);
    gInsets = el('g', { 'class':'detail__insets' }, layer);
    gKeys = el('g', { 'class':'detail__keys' }, layer);      /* last, so nothing can cover a key word */
    var hits = svg.querySelector('.hits');
    if (hits) svg.insertBefore(layer, hits.nextSibling); else svg.appendChild(layer);

    var wrap = svg.parentNode;
    if (!strip || !strip.isConnected) {
      strip = wrap.querySelector('.detailstrip') || document.createElement('div');
      strip.className = 'detailstrip';
      if (!strip.isConnected) wrap.appendChild(strip);
    }
  }

  /* where the organ sits on the plate, in plate coordinates */
  function organBox(organ) {
    var inv = svg.getScreenCTM().inverse();
    var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, n = 0;
    Array.prototype.forEach.call(svg.querySelectorAll('.op[data-organ="' + organ + '"]'), function (p) {
      if (p.style.display === 'none') return;
      var r = p.getBoundingClientRect(); if (!r.width && !r.height) return;
      var a = pt(inv, r.left, r.top), b = pt(inv, r.right, r.bottom);
      x0 = Math.min(x0, a.x); y0 = Math.min(y0, a.y); x1 = Math.max(x1, b.x); y1 = Math.max(y1, b.y); n++;
    });
    if (!n) return null;
    return { x:x0, y:y0, w:x1 - x0, h:y1 - y0 };
  }
  function pt(m, x, y) { return { x:m.a * x + m.c * y + m.e, y:m.b * x + m.d * y + m.f }; }
  /* the organ's own outline on the plate, sampled every `step` units along its longest path */
  function outlineFor(organ, step) {
    var root = svg.getScreenCTM().inverse(), best = null, bestLen = 0;
    Array.prototype.forEach.call(svg.querySelectorAll('.art .op[data-organ="' + organ + '"]'), function (p) {
      if (p.tagName !== 'path') return;
      var L = p.getTotalLength(); if (L > bestLen) { bestLen = L; best = p; }
    });
    if (!best) return [];
    var m = best.getScreenCTM(), out = [];
    for (var s = 0; s < bestLen; s += (step || 2)) {
      var q = best.getPointAtLength(s), sx = m.a * q.x + m.c * q.y + m.e, sy = m.b * q.x + m.d * q.y + m.f;
      out.push([root.a * sx + root.c * sy + root.e, root.b * sx + root.d * sy + root.f]);
    }
    return out;
  }
  /* outline points of every path of an organ whose box lies inside `box` [x0,y0,x1,y1] */
  function outlineIn(organ, box, step) {
    var root = svg.getScreenCTM().inverse(), out = [];
    Array.prototype.forEach.call(svg.querySelectorAll('.art .op[data-organ="' + organ + '"]'), function (p) {
      if (p.tagName !== 'path') return;
      /* a path the step has hidden has no layout box (its rect collapses to the screen origin), so it
         is shown for the measurement and hidden again — the outline is wanted precisely when the
         plate's own drawing is hidden and redrawn */
      var wasHidden = p.style.display === 'none';
      if (wasHidden) p.style.display = '';
      var r = p.getBoundingClientRect(), a = pt(root, r.left, r.top), b = pt(root, r.right, r.bottom);
      var inside = !(a.x < box[0] - 2 || a.y < box[1] - 2 || b.x > box[2] + 2 || b.y > box[3] + 2);
      if (inside) {
        var L = p.getTotalLength(), m = p.getScreenCTM();
        for (var s = 0; s < L; s += (step || 2)) { var q = p.getPointAtLength(s), sx = m.a * q.x + m.c * q.y + m.e, sy = m.b * q.x + m.d * q.y + m.f; out.push([root.a * sx + root.c * sy + root.e, root.b * sx + root.d * sy + root.f]); }
      }
      if (wasHidden) p.style.display = 'none';
    });
    return out;
  }
  /* is this plate point inside the organ's own artwork? (the plate's paths carry transforms, so
     the test goes plate -> screen -> each path's local space) */
  function inFillFor(organ) {
    var root = svg.getScreenCTM();
    var paths = Array.prototype.filter.call(svg.querySelectorAll('.art .op[data-organ="' + organ + '"]'), function (p) { return p.tagName === 'path' && p.style.display !== 'none'; });
    var inv = paths.map(function (p) { return p.getScreenCTM().inverse(); });
    var P = svg.createSVGPoint();
    return function (x, y) {
      var sx = root.a * x + root.c * y + root.e, sy = root.b * x + root.d * y + root.f;
      for (var i = 0; i < paths.length; i++) { P.x = sx; P.y = sy; if (paths[i].isPointInFill(P.matrixTransform(inv[i]))) return true; }
      return false;
    };
  }
  /* screen pixels per plate unit at a camera frame — so a label can be given
     a size in pixels and drawn in units */
  function ppu(frame) {
    var r = svg.getBoundingClientRect();
    return Math.min(r.width / frame.w, r.height / frame.h) || 1;
  }
  /* What the reader will actually see once the camera has arrived. The frame is fitted inside the
     plate column, so when the two aspects differ there is a margin of plate either side — empty
     paper, which is both the right place for a card and a perfectly good place for a label.
     Measured from the step's own frame, never from the camera mid-flight. */
  function seenOf(frame) {
    var r = svg.getBoundingClientRect();
    var k = Math.min(r.width / frame.w, r.height / frame.h) || 1;
    var w = r.width / k, h = r.height / k;
    return { x: frame.x - (w - frame.w) / 2, y: frame.y - (h - frame.h) / 2, w: w, h: h };
  }

  /* Register one picture: the organ inside it (roi, in fractions of the
     picture) is scaled and moved onto the organ's box on the plate. Options:
     cover — scale up until the picture fills its window; scale — plate
     units per pixel; fixed — an explicit placement [x, y, width] shared by
     several stations so the picture stays put while the camera moves. */
  function placeImage(d, target, frame) {
    var roi = d.roi || [0, 0, 1, 1];
    var rw = roi[2] * d.w, rh = roi[3] * d.h;
    var s = Math.max(target.w / rw, target.h / rh) * (d.grow || 1);
    if (d.window && d.cover) s = Math.max(s, d.window[2] / d.w, d.window[3] / d.h);
    if (d.scale) s = d.scale;
    var W = d.w * s, H = d.h * s;
    var x = target.x + target.w / 2 - (roi[0] * d.w + rw / 2) * s;
    var y = target.y + target.h / 2 - (roi[1] * d.h + rh / 2) * s;
    /* fit: the whole picture inside its window, centred — for a plate whose printed labels must all stay in frame */
    if (d.window && d.fit) { s = Math.min(d.window[2] / d.w, d.window[3] / d.h); W = d.w * s; H = d.h * s; x = d.window[0] + (d.window[2] - W) / 2; y = d.window[1] + (d.window[3] - H) / 2; }
    if (d.fixed) { s = d.fixed[2] / d.w; W = d.w * s; H = d.h * s; x = d.fixed[0]; y = d.fixed[1]; }
    return { x:x, y:y, W:W, H:H, s:s };
  }
  function probe(d, s) {
    if (d._probing) return;
    d._probing = true;
    var im = new Image();
    im.onload = function () { d.w = im.naturalWidth; d.h = im.naturalHeight; d._probing = false; if (steps[stepIdx] === s) applyStep(s); };
    im.src = Assets.url(d.img);
  }
  function f1(v) { return (+v).toFixed(1); }

  /* Which part of a drawn organ belongs to which stretch of gut.
     The small intestine is drawn as one coiled blob, far wider than the canal's own route
     through it, so a band drawn along that route colours only about half of it and leaves
     stripes. Instead every square of the shape is asked which stretch of the canal it lies
     nearest to, and joins that one. The boundary then follows the tube — it bends with the
     coils — and the whole organ is coloured, with no slice across the picture. */
  var CANAL_PTS = null;
  function canalPoints() {
    if (CANAL_PTS) return CANAL_PTS;
    var p = document.getElementById('canalPath');
    if (!p) return null;
    var L = p.getTotalLength(), N = 400, out = [];
    for (var i = 0; i <= N; i++) { var q = p.getPointAtLength((i / N) * L); out.push([q.x, q.y, i / N]); }
    CANAL_PTS = out;
    return out;
  }
  function canalPart(box, from, to, step) {
    var pts = canalPoints();
    if (!pts) return null;
    var g = step || 4, quads = [];
    for (var x = box.x; x < box.x1; x += g) {
      for (var y = box.y; y < box.y1; y += g) {
        var cx = x + g / 2, cy = y + g / 2, best = 0, bd = Infinity;
        for (var i = 0; i < pts.length; i++) {
          var dx = pts[i][0] - cx, dy = pts[i][1] - cy, d = dx * dx + dy * dy;
          if (d < bd) { bd = d; best = pts[i][2]; }
        }
        if (best >= from && best < to) quads.push([[x, y], [x + g, y], [x + g, y + g], [x, y + g]]);
      }
    }
    return quads;
  }

  /* a label: text with a halo, a leader line and a dot on the feature.
     `at` is the feature in fractions of the picture (or plate units with
     plate:true); `tx` the text position in the same terms; else dx/dy in
     ems from the feature. Labels the camera would cut are not drawn. */
  function drawLabel(L, pl, fs, frame) {
    var ax = null, ay = null, tx, ty, caption = !L.at;     /* no feature: a caption, text only */
    if (caption) { if (!L.plate && !pl) return; }
    else if (L.plate) { ax = L.at[0]; ay = L.at[1]; }
    else { if (!pl) return; ax = pl.x + L.at[0] * pl.W; ay = pl.y + L.at[1] * pl.H; }
    if (L.tx) { if (L.plate) { tx = L.tx[0]; ty = L.tx[1]; } else { tx = pl.x + L.tx[0] * pl.W; ty = pl.y + L.tx[1] * pl.H; } }
    else { tx = ax + (L.dx || 1.2) * fs; ty = ay + (L.dy || 0) * fs; }
    var anchor = L.anchor || (tx < ax ? 'end' : 'start');
    var lines = String(L.t).split('\n');

    /* Draw the words first and measure them. The leader used to start from a guess at the
       text's width — characters × font size × 0.52 — which is out by a unit or two, so the
       line began before the word ended or after it, and never quite touched. */
    if (L.fs) fs = fs * L.fs;                              /* a quieter note than the organ names */
    var t = el('text', { 'class':'dl__t', x:f1(tx), y:f1(ty), 'font-size':f1(fs), 'text-anchor':anchor }, gLabels);
    lines.forEach(function (l, i) {
      var ts = el('tspan', { x:f1(tx), dy:i ? '1.15em' : '0' }, t);
      ts.textContent = l;
    });
    var bb = t.getBBox();
    var view = frame ? seenOf(frame) : null;
    if (view && (bb.x < view.x - fs || bb.x + bb.width > view.x + view.w + fs ||
                 bb.y > view.y + view.h || bb.y + bb.height < view.y)) { gLabels.removeChild(t); return; }
    /* a label the view's edge would cut, or crowd, moves inside it, .75 of a font (about 10 px) from the edge; its line still
       ends on its feature ("gastric glands make gastric juice" ran 6 px past the stomach's window; tools/edge-names.mjs, 9 Dec 2026) */
    if (view) {
      var E = Math.max(fs * .75, 10 / ppu(frame)), mx = 0, my = 0;   /* 10 px on the screen at least (a phone's font is smaller) */
      if (bb.x + bb.width > view.x + view.w - E) mx = view.x + view.w - E - (bb.x + bb.width);
      if (bb.x + mx < view.x + E) mx = view.x + E - bb.x;
      if (bb.y + bb.height > view.y + view.h - E) my = view.y + view.h - E - (bb.y + bb.height);
      if (bb.y + my < view.y + E) my = view.y + E - bb.y;
      if (mx || my) {
        tx += mx; ty += my; t.setAttribute('x', f1(tx)); t.setAttribute('y', f1(ty));
        Array.prototype.forEach.call(t.childNodes, function (ts) { if (ts.setAttribute) ts.setAttribute('x', f1(tx)); });
        bb = t.getBBox();
      }
    }
    if (caption) return;

    /* Leave from the middle of the edge the feature lies beyond, not from a corner: a line
       from the corner of a word reads as pointing away from it. */
    var x0b = bb.x, x1b = bb.x + bb.width, y0b = bb.y, y1b = bb.y + bb.height;
    var pad = fs * 0.3, sx, sy;
    if (ax > x1b)      { sx = x1b + pad; sy = (y0b + y1b) / 2; }
    else if (ax < x0b) { sx = x0b - pad; sy = (y0b + y1b) / 2; }
    else if (ay < y0b) { sy = y0b - pad; sx = Math.max(x0b, Math.min(x1b, ax)); }
    else if (ay > y1b) { sy = y1b + pad; sx = Math.max(x0b, Math.min(x1b, ax)); }
    else               { sx = ax; sy = ay; }        /* the feature is under the words */

    var ln = el('line', { 'class':'dl__l', x1:f1(sx), y1:f1(sy), x2:f1(ax), y2:f1(ay), 'stroke-width':f1(fs * 0.09) });
    var dt = el('circle', { 'class':'dl__d', cx:f1(ax), cy:f1(ay), r:f1(fs * 0.22), 'stroke-width':f1(fs * 0.08) });
    gLabels.insertBefore(ln, t);                     /* behind the words, not over them */
    gLabels.insertBefore(dt, t);
  }

  /* The words that carry the marks, on the plate itself: what is being done to the food here, and
     what the food is called at this point. Deliberately NOT a coloured pill — the round coloured
     chips already mean the five processes, and a second set of coloured pills read as the same
     system. These are plain cards: square corners, an ink bar, the word in ink, and a line of
     small type saying which of the two kinds it is. */
  function drawKeys(keys, frame, fs) {
    /* cards stack by the height already used in that corner, not by how many there are:
       a card with a second line is taller, and counting would overlap it */
    var used = {};
    keys.forEach(function (K) {
      var corner = K.corner || 'tl', stack = used[corner] || 0;
      var word = String(K.t).toUpperCase();
      var cap = K.cap || (K.kind === 'food' ? 'the food is now' : 'what happens here');
      /* a second line, quieter than the word: for a station where more than one thing happens
         (the small intestine finishes digestion as well as absorbing) */
      var sub = K.sub || '';
      var h = fs * (sub ? 3.5 : 2.6);
      var w = Math.max(word.length * fs * 0.68, cap.length * fs * 0.44, sub.length * fs * 0.42) + fs * 1.6;
      var pad = fs * 0.9, gap = fs * 0.5, padBottom = fs * 3.4;
      var x = K.at ? K.at[0] : (corner.indexOf('r') >= 0 ? frame.x + frame.w - pad - w : frame.x + pad);
      var y = K.at ? K.at[1] + stack
                   : (corner.indexOf('b') >= 0 ? frame.y + frame.h - padBottom - h - stack
                                               : frame.y + pad + stack);
      used[corner] = stack + h + gap;
      var g = el('g', { 'class':'dl__key' }, gKeys);
      el('rect', { 'class':'dl__keycard', x:f1(x), y:f1(y), width:f1(w), height:f1(h), 'stroke-width':f1(fs * 0.075) }, g);
      el('rect', { 'class':'dl__keybar', x:f1(x), y:f1(y), width:f1(fs * 0.3), height:f1(h) }, g);
      var c = el('text', { 'class':'dl__keycap', x:f1(x + fs * 0.85), y:f1(y + fs * 0.95), 'font-size':f1(fs * 0.6) }, g);
      c.textContent = cap;
      var t = el('text', { 'class':'dl__keyword', x:f1(x + fs * 0.85), y:f1(y + fs * 2.1), 'font-size':f1(fs * 0.98) }, g);
      t.textContent = word;
      if (sub) {
        var u = el('text', { 'class':'dl__keysub', x:f1(x + fs * 0.85), y:f1(y + fs * 3.1), 'font-size':f1(fs * 0.56) }, g);
        u.textContent = sub;
      }
    });
  }

  /* ---------- the spotlight: the organ being read about, in full colour ---------- */
  function loadSpot(cb) {
    if (SPOT) { cb(); return; }
    if (spotLoading) return;
    spotLoading = true;
    fetch(SPOT_SRC).then(function (r) { return r.text(); }).then(function (txt) {
      var doc = new DOMParser().parseFromString(txt, 'image/svg+xml');
      var root = document.importNode(doc.documentElement, true);
      root.style.position = 'absolute'; root.style.left = '-9999px'; root.style.top = '0'; root.style.visibility = 'hidden';
      document.body.appendChild(root);
      var found = {};
      Object.keys(SPOT_FILLS).forEach(function (key) {
        found[key] = [];
        Array.prototype.forEach.call(root.querySelectorAll('path'), function (p) {
          var st = p.getAttribute('style') || '', fill = (st.match(/fill:([^;]+)/) || [])[1] || p.getAttribute('fill') || '';
          if (SPOT_FILLS[key].indexOf(fill.trim().toLowerCase()) < 0) return;
          var m = p.getCTM(); if (!m) return;
          found[key].push({ d:p.getAttribute('d'), m:[m.a, m.b, m.c, m.d, m.e, m.f] });
        });
      });
      root.remove();
      SPOT = found; spotLoading = false; cb();
    }).catch(function () { spotLoading = false; });
  }
  function spot(key, pl, win) {
    if (!SPOT) { loadSpot(function () { if (steps[stepIdx] && steps[stepIdx].spot === key) applyStep(steps[stepIdx]); }); return; }
    var shapes = SPOT[key] || [];
    if (!shapes.length) return;
    var s = pl.s;
    shapes.forEach(function (sh) {
      var m = sh.m, T = 'matrix(' + [s * m[0], s * m[1], s * m[2], s * m[3], s * m[4] + pl.x, s * m[5] + pl.y].map(function (v) { return v.toFixed(4); }).join(',') + ')';
      el('path', { d:sh.d, transform:T }, spotClip);
      el('path', { d:sh.d, transform:T, 'stroke-width':f1(5 / s), stroke:'#F3D9A0', opacity:'.7' }, spotLine);
      el('path', { d:sh.d, transform:T, 'stroke-width':f1(1.8 / s) }, spotLine);
    });
    dimRect.setAttribute('x', win[0]); dimRect.setAttribute('y', win[1]);
    dimRect.setAttribute('width', win[2]); dimRect.setAttribute('height', win[3]);
    spotImg.setAttribute('href', spotImg._href); spotImg.setAttributeNS(XL, 'xlink:href', spotImg._href);
    spotImg.setAttribute('x', pl.x); spotImg.setAttribute('y', pl.y);
    spotImg.setAttribute('width', pl.W); spotImg.setAttribute('height', pl.H);
  }

  /* The organ's pixels, picked out by colour (hue/saturation/value ranges in
     0..1), become a mask: the picture is dimmed and the organ shown again in
     full colour on top with a soft gold edge. Masks are cached per key. */
  function spotByColour(key, p, win, s) {
    var src = Assets.url(p.d.img), id = src + '|' + JSON.stringify(key);
    function apply(url) {
      keyImg.setAttribute('href', url); keyImg.setAttributeNS(XL, 'xlink:href', url);
      [keyImg, keyImgFront].forEach(function (im) { im.setAttribute('x', p.pl.x); im.setAttribute('y', p.pl.y); im.setAttribute('width', p.pl.W); im.setAttribute('height', p.pl.H); });
      keyImgFront.setAttribute('href', src); keyImgFront.setAttributeNS(XL, 'xlink:href', src);
      dimRect.setAttribute('x', win[0]); dimRect.setAttribute('y', win[1]); dimRect.setAttribute('width', win[2]); dimRect.setAttribute('height', win[3]);
    }
    if (keyCache[id]) { apply(keyCache[id]); return; }
    var im = new Image();
    im.onload = function () {
      var W = Math.min(480, im.naturalWidth), H = Math.round(im.naturalHeight * W / im.naturalWidth);
      var c = document.createElement('canvas'); c.width = W; c.height = H;
      var g = c.getContext('2d'); g.drawImage(im, 0, 0, W, H);
      var d = g.getImageData(0, 0, W, H), px = d.data, out = g.createImageData(W, H), o = out.data;
      for (var i = 0; i < px.length; i += 4) {
        var r = px[i] / 255, gg = px[i + 1] / 255, b = px[i + 2] / 255, mx = Math.max(r, gg, b), mn = Math.min(r, gg, b), v = mx, sat = mx ? (mx - mn) / mx : 0, h = 0;
        if (mx !== mn) { if (mx === r) h = ((gg - b) / (mx - mn) + 6) % 6; else if (mx === gg) h = (b - r) / (mx - mn) + 2; else h = (r - gg) / (mx - mn) + 4; h /= 6; }
        var hit = key.h.some(function (rng) { return h >= rng[0] && h <= rng[1]; }) && sat >= key.s[0] && sat <= key.s[1] && v >= key.v[0] && v <= key.v[1];
        var val = hit ? 255 : 0; o[i] = val; o[i + 1] = val; o[i + 2] = val; o[i + 3] = 255;
      }
      /* fill pinholes and soften: a blur pass, then a threshold */
      g.putImageData(out, 0, 0);
      var c2 = document.createElement('canvas'); c2.width = W; c2.height = H; var g2 = c2.getContext('2d');
      g2.filter = 'blur(2px)'; g2.drawImage(c, 0, 0); g2.filter = 'none';
      var d2 = g2.getImageData(0, 0, W, H), q = d2.data;
      for (var j = 0; j < q.length; j += 4) { var t = q[j] > 110 ? 255 : 0; q[j] = t; q[j + 1] = t; q[j + 2] = t; q[j + 3] = 255; }
      g2.putImageData(d2, 0, 0);
      var c3 = document.createElement('canvas'); c3.width = W; c3.height = H; var g3 = c3.getContext('2d'); g3.filter = 'blur(1px)'; g3.drawImage(c2, 0, 0);
      var url = c3.toDataURL('image/png'); keyCache[id] = url;
      if (steps[stepIdx] === s) apply(url);
    };
    im.src = src;
  }

  /* Empty every drawn layer. On its own this is how a station is left before the camera flies
     to the next one: the old drawing must not still be on screen over the new frame — the
     liver's green bile ducts sitting on the pancreas, for instance. */
  function onBench(e) {
    var t = e.target.closest ? e.target.closest('[data-bench]') : null;
    if (!t || !global.Bench) return;
    e.stopPropagation();
    if (global.Bench.hit(t.getAttribute('data-bench')) && steps[stepIdx]) applyStep(steps[stepIdx]);
  }

  function wipe() {
    if (!layer) return;
    gImgs.innerHTML = ''; gOver.innerHTML = ''; gAnim.innerHTML = ''; gLabels.innerHTML = ''; gInsets.innerHTML = ''; gKeys.innerHTML = ''; spotClip.innerHTML = ''; spotLine.innerHTML = '';
  }

  /* ---------- one step: pictures, window, labels, spotlight, animation ---------- */
  function applyStep(s) {
    if (!s || !layer) return;
    /* A lab step draws its own apparatus and nothing of the body belongs in the frame —
       not the organs, not their labels, not the canal. `hide` only reaches art paths. */
    svg.classList.toggle('is-lab', !!s.lab);
    /* The toggles above the plate — Follow the food, Labels, Beyond syllabus, Whole body —
       all act on the alimentary canal. A lab step has drawn its own apparatus in place of
       the body, so they have nothing to work on and are hidden with it. */
    var col = document.querySelector('.bodycol');
    if (col) col.classList.toggle('is-lab', !!s.lab);
    /* A lab step can offer the same apparatus two ways: the bench you work at, and the
       same thing drawn still and labelled. The toggle above the plate picks which. The
       step object itself is not copied — the callbacks further down compare it by
       identity — so the choice is carried in three locals. */
    var alt = !!(s.animAlt && global.PlateView === 'alt');
    var vAnim  = alt ? s.animAlt : s.anim;
    var vFocus = alt ? (s.focusAlt || s.focus) : s.focus;
    var vLabel = alt ? (s.labelAlt || s.label) : s.label;
    wipe();
    dimRect.setAttribute('width', 0); spotImg.setAttribute('width', 0); spotImg.removeAttribute('href');
    keyImgFront.setAttribute('width', 0); keyImgFront.removeAttribute('href'); keyImg.setAttribute('width', 0);
    /* organs the step covers with its own picture are hidden, so nothing shows twice */
    hidden.forEach(function (p) { p.style.display = ''; }); hidden = [];
    (s.hide || []).forEach(function (h) {
      var organ = typeof h === 'string' ? h : h.organ, keep = typeof h === 'string' ? null : h.except, within = typeof h === 'string' ? null : h.within, inv = svg.getScreenCTM().inverse();
      var sel = organ ? '.art .op[data-organ="' + organ + '"]' : '.art path';
      Array.prototype.forEach.call(svg.querySelectorAll(sel), function (p) {
        var r = p.getBoundingClientRect(), a = pt(inv, r.left, r.top), b = pt(inv, r.right, r.bottom);
        if (keep && a.x >= keep[0] - 2 && a.y >= keep[1] - 2 && b.x <= keep[2] + 2 && b.y <= keep[3] + 2) return;
        if (within && !(a.x >= within[0] - 1 && a.y >= within[1] - 1 && b.x <= within[2] + 1 && b.y <= within[3] + 1)) return;
        if (h.fill && getComputedStyle(p).fill.indexOf(h.fill) < 0) return;
        p.style.display = 'none'; hidden.push(p);
      });
    });
    /* a spotlit organ is lit on the plate itself, so only the part that is actually drawn lights
       up — an outline traced from its path would run on behind whatever overlaps it */
    spotted.forEach(function (p) { p.classList.remove('is-spot'); }); spotted = [];
    (s.spotlight || []).forEach(function (organ) {
      Array.prototype.forEach.call(svg.querySelectorAll('.art .op[data-organ="' + organ + '"]'), function (p) {
        p.classList.add('is-spot'); spotted.push(p);
      });
    });
    svg.classList.toggle('keep-organ', !!s.keep);
    var frame = frameFor(detailCam || CAM[detail.organ]);
    var fs = (s.px || 12.5) / ppu(frame);
    var target = s.box ? { x:s.box[0], y:s.box[1], w:s.box[2], h:s.box[3] } : organBox(detail.organ);
    if (!target) target = { x:frame.x + frame.w * 0.35, y:frame.y + frame.h * 0.4, w:frame.w * 0.3, h:frame.w * 0.3 };

    var specs = s.imgs || (s.img ? [s] : []);
    var placed = [], bounds = null, pending = false;
    specs.forEach(function (d) {
      if (!d.w) { probe(d, s); pending = true; return; }
      var pl = placeImage(d, target, frame);
      var im = el('image', { href:Assets.url(d.img), x:f1(pl.x), y:f1(pl.y), width:f1(pl.W), height:f1(pl.H), preserveAspectRatio:'none' }, gImgs);
      im.setAttributeNS(XL, 'xlink:href', Assets.url(d.img));
      /* An illustration printed on white paper, laid on the plate, brings its paper with it —
         a bright rectangle around the drawing. Multiplying it into the plate takes the white
         out (white times anything is that thing) and leaves the ink, so the drawing sits on
         the body rather than on a card stuck to it. */
      if (d.dropWhite || s.dropWhite) im.setAttribute('filter', 'url(#dropWhite)');
      placed.push({ d:d, pl:pl });
      bounds = bounds ? { x:Math.min(bounds.x, pl.x), y:Math.min(bounds.y, pl.y), x1:Math.max(bounds.x1, pl.x + pl.W), y1:Math.max(bounds.y1, pl.y + pl.H) }
                      : { x:pl.x, y:pl.y, x1:pl.x + pl.W, y1:pl.y + pl.H };
    });
    /* painted organs: the plate's own paths, cloned and recoloured */
    (s.paint || []).forEach(function (pp) {
      var list = Array.prototype.filter.call(svg.querySelectorAll('.art .op[data-organ="' + pp.organ + '"]'), function (path) { return path.tagName === 'path' && path.style.display !== 'none'; });
      if (pp.only) { var inv = svg.getScreenCTM().inverse(); list = list.filter(function (path) { var r = path.getBoundingClientRect(); var q1 = pt(inv, r.left, r.top), q2 = pt(inv, r.right, r.bottom); return q1.x >= pp.only[0] - 2 && q1.y >= pp.only[1] - 2 && q2.x <= pp.only[2] + 2 && q2.y <= pp.only[3] + 2; }); }
      if (pp.largest) { var best = null, ba = 0; list.forEach(function (path) { var r = path.getBoundingClientRect(), ar = r.width * r.height; if (ar > ba) { ba = ar; best = path; } }); list = best ? [best] : []; }
      list.forEach(function (path) {
        /* the path in plate units: screen matrix of the path, then back through the plate's own screen matrix
           (getCTM alone includes the viewport scaling in some browsers, so a clone drifts with the window size) */
        var m = svg.getScreenCTM().inverse().multiply(path.getScreenCTM()); if (!m) return;
        /* `clip` is a polygon in PLATE units, so one drawn shape can be coloured in parts — the
           small intestine is a single coiled path, but the jejunum and the ileum are halves of
           it. The clip goes on a wrapper with no transform, so its points stay in plate space. */
        var host = gImgs;
        var shapes = null;
        if (pp.clip && pp.clip.canal) {
          var r = path.getBoundingClientRect(), iv = svg.getScreenCTM().inverse();
          var q1 = pt(iv, r.left, r.top), q2 = pt(iv, r.right, r.bottom);
          shapes = canalPart({ x:q1.x - 2, y:q1.y - 2, x1:q2.x + 2, y1:q2.y + 2 },
                             pp.clip.canal[0], pp.clip.canal[1], pp.clip.step);
        } else if (pp.clip) { shapes = [pp.clip]; }
        if (shapes && shapes.length) {
          var id = 'clip' + (clipN++);
          var cp = el('clipPath', { id:id, clipPathUnits:'userSpaceOnUse' }, defs);
          shapes.forEach(function (sh) {
            el('polygon', { points:sh.map(function (q) { return f1(q[0]) + ',' + f1(q[1]); }).join(' ') }, cp);
          });
          host = el('g', { 'clip-path':'url(#' + id + ')' }, gImgs);
        }
        var g = el('g', { transform:'matrix(' + [m.a, m.b, m.c, m.d, m.e, m.f].map(function (v) { return v.toFixed(4); }).join(',') + ')' }, host);
        var c = el('path', { d:path.getAttribute('d'), fill:pp.fill || '#ccc', stroke:pp.stroke || 'none', 'stroke-width':pp.sw != null ? pp.sw : 1.2, 'stroke-linejoin':'round', opacity:pp.opacity != null ? pp.opacity : 1 }, g);
        if (pp.dash) c.setAttribute('stroke-dasharray', pp.dash);
      });
    });
    /* the soft window */
    var win;
    if (s.window) win = s.window;
    else if (s.crop && placed[0]) { var cp = placed[0].pl, cr = s.crop; win = [cp.x + cr[0] * cp.W, cp.y + cr[1] * cp.H, (cr[2] - cr[0]) * cp.W, (cr[3] - cr[1]) * cp.H]; }
    else if (s.full && bounds) win = [bounds.x - 18, bounds.y - 18, bounds.x1 - bounds.x + 36, bounds.y1 - bounds.y + 36];
    else { var g = s.pad != null ? s.pad : 0.45; win = [target.x - target.w * g, target.y - target.h * g, target.w * (1 + 2 * g), target.h * (1 + 2 * g)]; }
    /* a soft edge is for a cut-away; a whole plate with printed labels is shown crisp, the fade falling on its white margin */
    softBlur.setAttribute('stdDeviation', s.soft != null ? s.soft : (s.full ? 5 : 14));
    maskRect.setAttribute('x', win[0]); maskRect.setAttribute('y', win[1]); maskRect.setAttribute('width', win[2]); maskRect.setAttribute('height', win[3]);
    if (s.paint && !specs.length) win = [frame.x - 50, frame.y - 50, frame.w + 100, frame.h + 100];
    var back = s.noback || !specs.length ? [0, 0, 0, 0] : [win[0] - 30, win[1] - 30, win[2] + 60, win[3] + 60];
    backRect.setAttribute('x', back[0]); backRect.setAttribute('y', back[1]); backRect.setAttribute('width', back[2]); backRect.setAttribute('height', back[3]);

    /* labels: each picture's own, then the step's */
    placed.forEach(function (p) { (p.d.labels || []).forEach(function (L) { drawLabel(L, p.pl, fs, frame); }); });
    if (!s.img) (s.labels || []).forEach(function (L) { drawLabel(L, placed[0] ? placed[0].pl : null, fs, frame); }); /* a single-picture step already drew its own */
    drawKeys(s.keys || detail.keys || [], seenOf(frame), fs);

    if (s.spot && placed[0]) { spotImg._href = Assets.url(placed[0].d.img); spot(s.spot, placed[0].pl, win); }
    if (s.spotKey && placed[0]) spotByColour(s.spotKey, placed[0], win, s);
    /* insets: small crisp photographs in a frame, on top of the illustration, never faded */
    (s.insets || []).forEach(function (ins) {
      if (!ins.w) { probe(ins, s); pending = true; return; }
      /* On a phone the frame is a third of its desktop width, so an inset drawn at its
         desktop size lands small and its caption spills past both edges and under the
         key cards. There the picture is enlarged instead and the caption left to the
         lightbox — the ⤢ badge already says it opens. */
      var capw = 0;
      String(ins.cap || '').split('\n').forEach(function (l) { capw = Math.max(capw, l.length * fs * 0.88 * 0.52); });
      /* a photograph with names on it is enlarged too when it would stand under 180 px wide: at 1280 px the teeth's names lay on one
         another and ran off their photographs, 131 px wide (tools/edge-names.mjs, 9 Dec 2026) */
      var tight = !ins.link && (ppu(frame) < 1.6 || capw > frame.w * 0.95 || ins.nocap || ((ins.labels || []).length > 1 && ins.at[2] * ppu(frame) < 180));
      var x = ins.at[0], y = ins.at[1], w = ins.at[2] * (tight ? (ins.big == null ? 1.4 : ins.big) : 1), h = w * ins.h / ins.w;
      /* `bare` puts a cut-out over the drawing itself: no card, and under the animation */
      var g = el('g', { 'class':'inset' }, ins.bare ? gOver : gInsets);
      if (ins.bare) el('rect', { x:f1(x - 2), y:f1(y - 2), width:f1(w + 4), height:f1(h + 4), rx:'1.5',
                                 fill:'none', stroke:'#8C8271', 'stroke-width':'.7' }, g);
      if (!ins.bare) el('rect', { x:f1(x - 1.6), y:f1(y - 1.6), width:f1(w + 3.2), height:f1(h + 3.2), rx:'2.4', fill:'#FFFDF9', stroke:'#B9AE9B', 'stroke-width':'.5', filter:'url(#insetShadow)' }, g);
      var im = el('image', { href:Assets.url(ins.img), x:f1(x), y:f1(y), width:f1(w), height:f1(h), preserveAspectRatio:'none' }, g);
      im.setAttributeNS(XL, 'xlink:href', Assets.url(ins.img));
      var ipl = { x:x, y:y, W:w, H:h };
      var keep = gLabels; gLabels = g;
      (ins.labels || []).forEach(function (L) { drawLabel(L, ipl, fs * (ins.fs || 0.92), null); });
      gLabels = keep;
      if (ins.cap && (ins.bare || !tight)) {
        var capLines = String(ins.cap).split('\n').length;
        var cfs = fs * (ins.bare ? 0.7 : 0.88);
        var capTop = ins.capTop || ins.bare;
        var cy0 = capTop ? y - cfs * 0.7 - (capLines - 1) * cfs * 1.15 : y + h + fs * 1.15;   /* above the picture when asked */
        var t = el('text', { 'class':'dl__t', x:f1(x + w / 2), y:f1(cy0), 'font-size':f1(cfs), 'text-anchor':'middle' }, g);
        String(ins.cap).split('\n').forEach(function (l, i) { var ts = el('tspan', { x:f1(x + w / 2), dy:i ? '1.15em' : '0' }, t); ts.textContent = l; });
      }
      var capText = String(ins.cap || s.label || '').replace(/\n/g, ' ');
      g.setAttribute('role', 'button'); g.setAttribute('tabindex', '0');
      var badge = el('g', { 'class':'inset__zoom', transform:'translate(' + f1(x + w - fs * 0.9) + ',' + f1(y + fs * 0.9) + ')' }, g);
      el('circle', { r:f1(fs * 0.62), fill:'#FFFDF9', stroke:'#B9AE9B', 'stroke-width':'.4' }, badge);
      var bt = el('text', { 'class':'dl__t', 'font-size':f1(fs * 0.78), 'text-anchor':'middle', y:f1(fs * 0.28) }, badge); bt.textContent = '⤢';
      g.addEventListener('click', function (ev) { ev.stopPropagation(); if (typeof global.LabLightbox === 'function') global.LabLightbox(Assets.url(ins.img), capText, 'Photograph'); });
      g.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); g.dispatchEvent(new MouseEvent('click')); } });
      /* An inset carries no arrow to a feature unless it is linked, so one that would sit
         off the frame or under the key cards is simply slid back in. A linked one stays
         put: its cone is drawn to the big picture and moving it would point at nothing. */
      var idx = 0, idy = 0;
      if (!ins.link && !ins.bare) {
        var ib = g.getBBox(), im = frame.w * 0.025;
        var iL = frame.x + im, iR = frame.x + frame.w - im, iT = frame.y + im, iB = frame.y + frame.h * 0.80;
        idx = ib.x < iL ? iL - ib.x : (ib.x + ib.width > iR ? Math.max(iL - ib.x, iR - ib.x - ib.width) : 0);
        idy = ib.y < iT ? iT - ib.y : (ib.y + ib.height > iB ? Math.max(iT - ib.y, iB - ib.y - ib.height) : 0);
        if (idx || idy) g.setAttribute('transform', 'translate(' + f1(idx) + ',' + f1(idy) + ')');
      }
      if (ins.link) {
        var tgt = placed[0] ? placed[0].pl : (s.animBox ? { x:s.animBox[0], y:s.animBox[1], W:s.animBox[2], H:s.animBox[3] } : null);
        if (tgt) {
          /* A magnification, drawn as one: the piece being looked at is boxed on the big picture,
             the box's corners open out to the corners of the enlarged view, and the space between
             them is filled — so the eye reads "this bit, made bigger" rather than two pictures and
             a couple of lines. Everything is drawn twice, a pale halo under a dark line, so it
             holds up over a dark micrograph as well as over a pale illustration. */
          var lk = ins.link, bx = x + lk[0] * w, by = y + lk[1] * h, bw = (lk[2] - lk[0]) * w, bh = (lk[3] - lk[1]) * h;
          var zg = el('g', { 'class':'dl__zoom' }, g);
          var horizontal = Math.abs((x + w / 2) - (tgt.x + tgt.W / 2)) > Math.abs((y + h / 2) - (tgt.y + tgt.H / 2));
          var c1, c2, t1, t2, cl = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
          if (horizontal) {
            var ex = x + w / 2 < tgt.x + tgt.W / 2 ? tgt.x : tgt.x + tgt.W, sxx = ex === tgt.x ? bx + bw : bx;
            c1 = [sxx, by]; c2 = [sxx, by + bh]; t1 = [ex, cl(by, tgt.y, tgt.y + tgt.H)]; t2 = [ex, cl(by + bh, tgt.y, tgt.y + tgt.H)];
          } else {
            var ey = y + h / 2 < tgt.y + tgt.H / 2 ? tgt.y : tgt.y + tgt.H, syy = ey === tgt.y ? by + bh : by;
            c1 = [bx, syy]; c2 = [bx + bw, syy]; t1 = [cl(bx, tgt.x, tgt.x + tgt.W), ey]; t2 = [cl(bx + bw, tgt.x, tgt.x + tgt.W), ey];
          }
          el('path', { 'class':'dl__zoomcone', d:'M' + f1(c1[0]) + ',' + f1(c1[1]) + ' L' + f1(t1[0]) + ',' + f1(t1[1]) +
                        ' L' + f1(t2[0]) + ',' + f1(t2[1]) + ' L' + f1(c2[0]) + ',' + f1(c2[1]) + ' Z' }, zg);
          [[c1, t1], [c2, t2]].forEach(function (pair) {
            el('line', { 'class':'dl__zoomhalo', x1:f1(pair[0][0]), y1:f1(pair[0][1]), x2:f1(pair[1][0]), y2:f1(pair[1][1]), 'stroke-width':f1(fs * 0.3) }, zg);
            el('line', { 'class':'dl__zoomedge', x1:f1(pair[0][0]), y1:f1(pair[0][1]), x2:f1(pair[1][0]), y2:f1(pair[1][1]), 'stroke-width':f1(fs * 0.12) }, zg);
          });
          [['dl__zoomhalo', fs * 0.34], ['dl__zoombox', fs * 0.15]].forEach(function (kind) {
            el('rect', { 'class':kind[0], x:f1(bx), y:f1(by), width:f1(bw), height:f1(bh), 'stroke-width':f1(kind[1]) }, zg);
            el('rect', { 'class':kind[0], x:f1(tgt.x), y:f1(tgt.y), width:f1(tgt.W), height:f1(tgt.H), 'stroke-width':f1(kind[1]) }, zg);
          });
          /* corner ticks on the piece being magnified: the mark of a selection */
          var tick = Math.min(bw, bh) * 0.34;
          [[bx, by, 1, 1], [bx + bw, by, -1, 1], [bx, by + bh, 1, -1], [bx + bw, by + bh, -1, -1]].forEach(function (c) {
            el('path', { 'class':'dl__zoomtick', 'stroke-width':f1(fs * 0.22),
                         d:'M' + f1(c[0] + c[2] * tick) + ',' + f1(c[1]) + ' L' + f1(c[0]) + ',' + f1(c[1]) + ' L' + f1(c[0]) + ',' + f1(c[1] + c[3] * tick) }, zg);
          });
        }
      }
      if (ins.to && placed[0]) {
        var ax = placed[0].pl.x + ins.to[0] * placed[0].pl.W, ay = placed[0].pl.y + ins.to[1] * placed[0].pl.H;
        var sx = ax < x ? x - 2 : x + w + 2, sy = y + h / 2;
        el('line', { 'class':'dl__l', x1:f1(sx), y1:f1(sy), x2:f1(ax - idx), y2:f1(ay - idy), 'stroke-width':f1(fs * 0.09) }, g);
        el('circle', { 'class':'dl__d', cx:f1(ax - idx), cy:f1(ay - idy), r:f1(fs * 0.22), 'stroke-width':f1(fs * 0.08) }, g);
      }
    });
    /* The caption is written before the animation is drawn, so a figure that has to keep out
       from under it can be told how deep it really is at this width. */
    strip.innerHTML = '<b>' + (vLabel || '') + '</b>' + (s.credit ? '<span>' + s.credit + '</span>' : '');
    /* Every reader gets the drawing (Daniel, 9 Nov 2026, on Reduce motion: "Nothing should disappear. Everything was
       there for a reason."); with Reduce motion switched on it stands still instead of moving (holdStill). */
    if (vAnim && global.PlateAnim && global.PlateAnim[vAnim]) {
      var ab = s.animBox ? { x:s.animBox[0], y:s.animBox[1], w:s.animBox[2], h:s.animBox[3] } : target;
      var r = svg.getBoundingClientRect();
      /* The strip is still settling when this is read — it animates in, and a caption that
         wraps to another line grows it after the box has been measured — so take whichever
         of the two heights is larger and leave a margin on top of it. */
      var sDeep = Math.max(strip.getBoundingClientRect().height, strip.scrollHeight || 0);
      var stripDeep = Math.max(34, sDeep / ppu(frame) + 12);
      var drawn = global.PlateAnim[vAnim]({ box:ab, img:placed[0] ? placed[0].pl : null, fs:fs, u:frame.w / 200, frame:frame, seen:seenOf(frame), strip:stripDeep, /* a lab step hides the floating Whole body button, so labels in the top right
                 corner need not dodge it */
              compact:!s.lab && ppu(frame) < 1.6, inFill:inFillFor, outline:outlineFor, outlineIn:outlineIn, focus:vFocus || detail.organ });
      if (prefersStill()) holdStill(gAnim, drawn, s.still != null ? s.still : 2); else gAnim.innerHTML = drawn;
    }
    if (pending) return;
  }

  /* ---------- a view goes up ----------
     The camera steps through one view at a time rather than jumping, and the old view fades out before the new one
     fades up. `fade` lengthens a view's crossfade, so the folds, the villi and the microvilli each come up slowly
     enough to be looked at. */
  function goStep(j, now) {
    stepIdx = j;
    var s = steps[j];
    if (layer) layer.style.transitionDuration = ((s && s.fade) || 350) + 'ms';
    var cam = s.cam || CAM[detail.organ];
    if (cam !== detailCam) { detailCam = cam; if (!now) flyTo(frameFor(cam), 700); }
    if (fadeTimer) { clearTimeout(fadeTimer); fadeTimer = null; }
    if (now) { applyStep(s); fade = 1; setBox(cur); return; }
    fade = 0; setBox(cur);
    fadeTimer = setTimeout(function () { fadeTimer = null; applyStep(s); fade = 1; setBox(cur); }, Math.round(((s && s.fade) || 350) * 0.85));
  }

  /* ---------- a card shows its view (9 Nov 2026) ----------
     Every station's sentences are cards (docs/LAB-STRUCTURE-PLAN.md section 6), and the plate follows the open card,
     never the scroll: opening a card shows the view js/app.js chose for it (viewFor), closing it gives the station's
     first view back. The camera, the fade and the preloading are goStep's. A view asked for while the camera is still
     flying to the station goes up when it arrives. */
  function ats(id) {
    var d = (global.ZOOM_DETAIL || {})[id];
    return d ? (d.steps || [d]).map(function (s) { return s.at || 0; }) : [];
  }
  function show(j) {
    if (!detail || !steps.length) return;
    j = Math.max(0, Math.min(steps.length - 1, j | 0));
    want = j;
    if (arriving || j === stepIdx) return;
    goStep(j, stepIdx < 0);
  }

  /* Every picture the station's steps will use, fetched and decoded as soon as the station opens.
     Held in a list so the browser keeps them, which is what makes the next view appear at once
     rather than a beat after its card opens. */
  var warmed = {}, warm = [];
  /* requestIdleCallback's second argument is an options dictionary, NOT a number: passing
     one throws, and this runs inside setStation before stepIdx and the fade timers are set,
     so a throw here used to leave the previous station on screen with the camera stuck. */
  var idle = window.requestIdleCallback
    ? function (f) { window.requestIdleCallback(f, { timeout: 1500 }); }
    : function (f) { setTimeout(f, 1); };
  function warmOne(src) { var im = new Image(); im.src = Assets.url(src); warm.push(im); }
  function preload(id) {
    try {
      var d = (global.ZOOM_DETAIL || {})[id]; if (!d) return;
      var rest = [];
      (d.steps || [d]).forEach(function (s, i) {
        var srcs = (s.imgs || (s.img ? [s] : [])).map(function (x) { return x.img; })
          .concat((s.insets || []).map(function (x) { return x.img; }));
        srcs.forEach(function (src) {
          if (!src || warmed[src]) return;
          warmed[src] = 1;
          if (i === 0) warmOne(src);        /* the picture on screen now */
          else rest.push(src);              /* the rest of the walk-through */
        });
      });
      if (rest.length) idle(function () { rest.forEach(warmOne); });
    } catch (e) { console.error('preload', e); }   /* never take setStation down with it */
  }
  /* ---------- station ---------- */
  function setStation(id, opts) {
    var was = !!detail;
    arriving = false;
    station = id;
    var quiet = opts && opts.tour;
    detail = (!quiet && (global.ZOOM_DETAIL || {})[id]) || null;
    if (detail) preload(id);
    var cam = (!quiet && CAM[detail ? detail.organ : id]) || null;
    detailCam = detail ? cam : null;
    steps = detail ? (detail.steps || [detail]) : [];
    stepIdx = -1; want = 0;
    if (fadeTimer) { clearTimeout(fadeTimer); fadeTimer = null; }
    hidden.forEach(function (p) { p.style.display = ''; }); hidden = [];
    spotted.forEach(function (p) { p.classList.remove('is-spot'); }); spotted = [];
    /* Coming from another station, the new picture used to appear at once while the camera was
       still flying, which reads as a cut. It is dissolved instead: the old detail fades out, the
       new one is put in behind it, and it fades up as the camera arrives. Arriving from the whole
       body there is nothing to dissolve from, so that stays immediate. */
    if (detail) {
      if (!layer || !layer.isConnected) build();
      /* leaving a station: take its drawing down before the camera moves, then let the new
         one fade up as the camera arrives. Arriving from the whole body there is nothing to
         take down, so that stays immediate. */
      if (was) {
        /* Leaving a station: take its drawing down at once, and do not put the next one up
           until the camera has arrived. Drawn early it appears over the frame being left —
           the liver's green bile ducts sitting on the pancreas for a third of a second. */
        wipe(); hidden.forEach(function (p) { p.style.display = ''; }); hidden = [];
        fade = 0; setBox(cur);
        if (fadeTimer) { clearTimeout(fadeTimer); fadeTimer = null; }
        arriving = true;
      } else goStep(want, true);
    }
    else if (layer) { fade = 1; layer.style.opacity = 0; svg.classList.remove('keep-organ'); }
    flyTo(frameFor(detailCam || cam), 800, arriving ? function () { arriving = false; goStep(want, !want); } : null);   /* a card's own view flies to its own camera */
  }
  function reset() { arriving = false; if (svg) svg.classList.remove('keep-organ'); detail = null; detailCam = null; steps = []; stepIdx = -1; hidden.forEach(function (p) { p.style.display = ''; }); hidden = []; spotted.forEach(function (p) { p.classList.remove('is-spot'); }); spotted = []; if (layer) layer.style.opacity = 0; if (strip) strip.classList.remove('is-on'); flyTo(frameFor(null), 650); }
  function init(svgEl) {
    svg = svgEl; build(); setBox(frameFor(null));
    global.addEventListener('resize', function () { if (detail && steps[stepIdx]) applyStep(steps[stepIdx]); });
  }
  /* The plate is rebuilt from scratch by some controls (labels, beyond,
     reset). That wipes the detail layer, so it is put back here. */
  function refresh() { if (!svg) return; if (!layer || !layer.isConnected) build(); if (detail && steps[stepIdx]) applyStep(steps[stepIdx]); setBox(cur); }
  function setView(v) { global.PlateView = v; refresh(); }
  global.Zoom = { init:init, setStation:setStation, reset:reset, refresh:refresh, setView:setView, flyTo:flyTo, frameFor:frameFor, CAM:CAM,
                  outline:outlineFor, outlineIn:outlineIn, ppu:ppu,
                  ats:ats, show:show, _spot:function () { return SPOT; },
                  _state:function () { return { cur:cur, station:station, step:stepIdx, steps:steps.length, detail:detail && (steps[stepIdx] || {}).img }; } };
})(window);
