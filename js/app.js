/* ============================================================
   app.js — wiring: plate ⇄ panel ⇄ rail, progress, guided tour.
   ============================================================ */
(function () {
  'use strict';

  var ORDER = ['diet','overview','mouth','salivary-glands','epiglottis','oesophagus','stomach',
               'liver','pancreas','ileum-villi','colon',
               'rectum-anus','molecules-lab','practicals'];

  /* which drawn/animated figures each station shows in Learn, each under the sentence it illustrates */
  var FIGS = {
    diet:['sameBalance'], overview:[], mouth:['chewing'],
    'salivary-glands':['starchPath'], epiglottis:[], oesophagus:[],
    stomach:[], liver:['emulsify'], pancreas:[],
    'ileum-villi':['starchPath','villus'],
    colon:['waterColon'], 'rectum-anus':['egestVsExcrete'],
    'molecules-lab':['starchPath']
  };

  /* which sentence each drawn diagram illustrates */
  var FIG_AFTER = {
    'diet:sameBalance':6,
    'mouth:chewing':2,
    'salivary-glands:starchPath':2,
    'liver:emulsify':5,
    'ileum-villi:starchPath':10, 'ileum-villi:villus':11,
    'colon:waterColon':1, 'rectum-anus:egestVsExcrete':3,
    'molecules-lab:starchPath':0
  };

  /* On a phone a figure is wider than the screen and its labels are the part
     that ends up off-screen. When a figure has to scroll, its labels are also
     listed as plain text underneath, and the scroller starts where the drawing
     is (`focus` = fraction of the hidden width to start scrolled past). */
  var FIG_LEGEND = {
    villus:[['Microvilli','the brush border'],['Epithelium','one cell thick'],['Villus','a finger-like projection built from many cells'],['Capillaries','glucose + amino acids'],['Lacteal','fatty acids + glycerol'],['Blood vessel','on to the hepatic portal vein']],
    tooth:[['Enamel','hardest substance in the body'],['Dentine','softer, and it senses pain'],['Pulp cavity','blood vessels and nerves'],['Gum',''],['Cement','anchors the root'],['Jaw bone',''],['Blood vessel',''],['Nerve','']],
    emulsify:[['Bile','coats one large fat droplet and splits it into many small ones'],['Same mass of fat','far more surface for lipase to work on — physical, not chemical']],
    egestVsExcrete:[['Egestion','fibre, undigested food and dead gut cells — never entered a cell — passed out as faeces'],['Excretion','urea from the liver in urine; carbon dioxide from respiration in the breath — made inside cells']],
    waterColon:[['Blood vessel','the water is carried away'],['Contents','watery from the small intestine on the left; solid faeces to the rectum on the right']],
    chewing:[['One large piece','16 enzymes fit round it'],['Four smaller pieces','32 enzymes fit — same food, twice the edge']],
    starchPath:[['Amylase','starch → maltose, in the mouth and duodenum'],['Maltase','maltose → glucose, on the epithelium of the small intestine']],
    sameBalance:[['A 7-year-old','growing — most protein'],['An office worker','sitting most of the day'],['A builder','heavy work — most energy']]
  };
  FIG_LEGEND.toothCompact = FIG_LEGEND.tooth;
  var FIG_FOCUS = { villus:.35, toothCompact:.3, emulsify:.3,
                    egestVsExcrete:0, waterColon:.3, chewing:.2, starchPath:.2, sameBalance:.4 };

  var S = {};                       /* stations by id */

  var progress = load();
  var current = null;
  var tab = 'learn';

  /* ---------- progress ---------- */
  function load() {
    var d;
    try { d = JSON.parse(localStorage.getItem('digestion-lab.v2') || '{}'); } catch (e) { d = {}; }
    /* One record. Earlier versions kept one per mode; if that is what is in the browser,
       keep the Mastery one — it is the only mode there is now. */
    if (d.mastery && !d.stations) d = d.mastery;
    return d;
  }
  var saveBroken = false;
  function save() {
    if (typeof queueSave === 'function') queueSave();   /* the records get it a couple of minutes later */
    try { localStorage.setItem('digestion-lab.v2', JSON.stringify(progress)); }
    catch (e) {
      /* Private browsing, or a school profile with site data blocked. The work is still held
         in memory and the autosave still sends it — but a reload loses everything, and staying
         silent lets a student find that out an hour later. Said once per session. */
      if (!saveBroken) { saveBroken = true; toast('This browser cannot keep your work between visits — sign in, so it goes to Dr Mompel’s records as you work, and do not reload.'); }
    }
  }
  function p(id) {
    if (!progress[id]) progress[id] = { done:{}, tried:{}, sig:(S[id] ? stationSig(S[id]) : '') };
    return progress[id];
  }
  /* A saved answer is filed under the question's position in the station, and
     positions are not stable: if a question is removed, everything after it
     shifts up one, and a record would silently credit a reader for a question
     they never saw. So each station's record carries a fingerprint of the
     question set it was made against — the number of questions and their
     types. If that changes, the record for that station is dropped and the
     station is answered again. Losing one station's progress is a far smaller
     harm than handing in a perfect score that was never earned. */
  /* FNV-1a, base 36. Small, stable, and it only has to notice a change, not resist an attack. */
  function hash36(s) {
    var h = 0x811c9dc5;
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
    }
    return h.toString(36);
  }
  /* The fingerprint covers the number of questions AND everything a student reads in each one,
     in order — the prompt, the options, the items, the labels. Counting types alone was not
     enough: rewording a question, or reordering its options, left the fingerprint unchanged, so
     a student kept a tick against a question that had changed underneath them.

     Deliberately NOT the answer key `k`. It is salted afresh on every build, so hashing it
     would wipe every record on every deploy whether anything changed or not. Verified: across
     two rebuilds with no content change, every station's fingerprint is identical in both labs. */
  function stationSig(st) {
    var acts = st.activities || [];
    var body = acts.map(function (a) {
      var c = {};
      /* `k` holds the answer hashes and `anyOrder` is marking policy — neither is something a
         student reads, and both change when marking is made more generous. Leaving them out
         keeps a fixed question fingerprinted the same, so widening what an answer may say never
         wipes anybody's ticks, and snapshots already saved in the spreadsheet still restore. */
      Object.keys(a).sort().forEach(function (k) { if (k !== 'k' && k !== 'anyOrder') c[k] = a[k]; });
      return JSON.stringify(c);
    }).join('|');
    var sig = acts.length + ':' + hash36(body);
    /* `keep` (7 Oct 2026): a station reworded WITHOUT changing what it asks keeps the fingerprint its
       records were saved under, so nobody's ticks, scores, homework or practice move (Daniel: the
       multiple-choice options were rewritten so that the right answer is no longer the longest, and
       the work pupils had done was not to be lost). keep = { sig: the old fingerprint, now: the
       fingerprint of the wording it was declared for }. It holds only while the station reads
       exactly as declared: reword it again and `now` no longer matches, so the station resets as
       any changed station does. Written by tools/keep-records.mjs after it has checked that every
       question still asks the same thing; never by hand. Every copy of this function must agree
       (tools/syllabus-tags.mjs, the labs script's _labSig_). */
    var kp = st.keep;
    return kp && kp.now === sig && typeof kp.sig === 'string' ? kp.sig : sig;
  }
  function reconcile() {
    var dropped = 0;
    Object.keys(progress).forEach(function (id) {
      var st = S[id];
      if (!st) { delete progress[id]; dropped++; return; }   /* station itself is gone */
      var sig = stationSig(st);
      if (progress[id].sig && progress[id].sig !== sig) {
        progress[id] = { done:{}, tried:{}, sig:sig }; dropped++;
      } else progress[id].sig = sig;
    });
    if (dropped) save();
    return dropped;
  }

  /* A station's numbers: this go, and what the record keeps (js/sync.js counts both).
       done, tried        this go: the Practise tab and the ticks on its questions
       best, bestTried    best ever: the header, the rail's ✓, the teacher's Score
       firstRight         right first time on the FIRST go, so a redo cannot make it look better
       checks             every Check pressed, every go: this browser's own, with what the records hold
     Only positions that still exist count, so a stale record can never push a score above the
     number of questions actually asked. */
  function countsOf(rec, n) {
    if (window.LabSync) return window.LabSync.counts(rec, n);
    /* js/sync.js did not arrive: this go is all there is */
    var o = { go:1, done:0, tried:0, bestDone:0, bestTried:0, firstRight:0, firstTried:0, checks:0 };
    for (var i = 0; i < n; i++) {
      if (rec.done && rec.done[i]) { o.done++; if (rec.one && rec.one[i]) o.firstRight++; }
      if (rec.tried && rec.tried[i]) o.tried++;
    }
    Object.keys(rec.per || {}).forEach(function (k) { if (+k < n) o.checks += rec.per[k]; });
    o.bestDone = o.done; o.bestTried = o.tried; o.firstTried = o.tried;
    return o;
  }
  function stationScore(id) {
    var st = S[id];
    if (!st) return { done:0, total:0, tried:0, best:0, bestTried:0, go:1, firstRight:0, firstTried:0, checks:0 };
    var total = (st.activities || []).length, c = countsOf(p(id), total);
    return { done:c.done, total:total, tried:c.tried, best:c.bestDone, bestTried:c.bestTried, go:c.go,
             firstRight:c.firstRight, firstTried:c.firstTried, checks:c.checks };
  }
  /* The whole lab as the record keeps it: best ever, right first time on the first go, every check. */
  function totals() {
    var done = 0, total = 0, tried = 0, checks = 0, first1 = 0, from = 0;
    ORDER.forEach(function (id) {
      var s = stationScore(id), rec = p(id);
      done += s.best; total += s.total; tried += s.bestTried; checks += s.checks; first1 += s.firstRight;
      if (rec.first && (!from || rec.first < from)) from = rec.first;
    });
    return { done:done, total:total, tried:tried, checks:checks, first1:first1, from:from };
  }

  /* On a phone the "Whole body" button floats on the plate instead of sitting in the row of
     toggles above it. It cannot do that from inside the toggle row: the plate's <svg> paints
     above that row, so the button is drawn but every touch goes straight through it to the
     plate. So it moves house — into .bodywrap, after the svg — and back again on a wide
     screen, where it belongs in the row with the other toggles. */
  var mqPlate = window.matchMedia('(max-width:1000px)');
  function placeWholeBody() {
    var btn = document.getElementById('tBody');
    var wrap = document.querySelector('.bodywrap');
    var tools = document.querySelector('.bodycol__tools');
    if (!btn || !wrap || !tools) return;
    var home = mqPlate.matches ? wrap : tools;
    if (btn.parentElement !== home) home.appendChild(btn);
  }
  if (mqPlate.addEventListener) mqPlate.addEventListener('change', placeWholeBody);
  else if (mqPlate.addListener) mqPlate.addListener(placeWholeBody);
  placeWholeBody();

  /* ---------- header ---------- */
  function paintHeader() {
    var t = totals(), pct = t.total ? t.done / t.total : 0, C = 2 * Math.PI * 11;
    paintSaveChip();
    document.getElementById('ringFg').setAttribute('stroke-dasharray',
      (C * pct).toFixed(1) + ' ' + C.toFixed(1));
    document.getElementById('qDone').textContent = t.done;
    document.getElementById('qTotal').textContent = t.total;
    document.getElementById('stDone').textContent = ORDER.filter(function (id) {
      var s = stationScore(id); return s.total && s.best === s.total;
    }).length;
    document.getElementById('stTotal').textContent = ORDER.length;
  }

  /* ---------- journey rail ---------- */
  function paintRail() {
    var track = document.getElementById('railTrack');
    track.innerHTML = '';
    ORDER.forEach(function (id, i) {
      var st = S[id]; if (!st) return;
      var sc = stationScore(id), full = sc.total && sc.best === sc.total;
      var b = document.createElement('button');
      b.className = 'rstep' + (full ? ' done' : '');
      b.setAttribute('aria-current', id === current ? 'true' : 'false');
      b.title = st.name + ' — ' + (sc.go > 1 ? 'round ' + sc.go + ': ' + sc.done + ' of ' + sc.total + ' answered' + (full ? ' · done before ✓' : '') : sc.done + ' of ' + sc.total + ' questions answered');
      var n = document.createElement('span');
      n.className = 'rstep__n';
      n.textContent = full ? '✓' : (i + 1);
      var lab = document.createElement('span'); lab.textContent = st.name;
      var bar = document.createElement('span'); bar.className = 'rstep__bar';
      var fill = document.createElement('i');
      fill.style.width = (sc.total ? (sc.done / sc.total) * 100 : 0) + '%';
      bar.appendChild(fill);
      b.appendChild(n); b.appendChild(lab); b.appendChild(bar);
      b.addEventListener('click', function () { open(id); });
      /* homework set for this pupil: red not started, orange part done, green done (labs-shared/engine/homework.js) */
      if (window.LabHomework) window.LabHomework.mark(b, id, sc.best, sc.total);
      track.appendChild(b);
    });
    var cur = track.querySelector('[aria-current="true"]');
    if (cur) cur.scrollIntoView({ block:'nearest', inline:'center', behavior:'smooth' });
  }

  /* ---------- panel ---------- */
  /* the other number of a term, when the glossary gives one: stoma → stomata, microvilli → microvillus */
  function numberOf(w) { return w && w.plural ? ' <small class="num" title="The plural">plural: ' + esc(w.plural) + '</small>' : w && w.singular ? ' <small class="num" title="The singular">singular: ' + esc(w.singular) + '</small>' : ''; }
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  /* ---------- the old syllabus ----------
     What this lab teaches that the syllabus for 2026–2029 does not include, although an older 0610 syllabus did
     (peristalsis, until 2015). It stays, because past papers ask it, and its badge names the syllabus it
     belongs to. The words are Cambridge's own, from labs-shared/syllabus-past.json through the build. */
  var PAST = window.PAST_SYLLABUS || { statements: {}, terms: {} };
  function pastTerm(term) { return (PAST.terms || {})[String(term || '').toLowerCase()] || null; }
  function pastBadge(id, cls) {
    var x = (PAST.statements || {})[id && id.id ? id.id : id];
    if (!x) return '';
    /* the note says what the syllabus for 2026–2029 does instead, and whether recent papers still give marks for it */
    var tip = 'In the 0610 syllabus until ' + x.until + (x.tier ? ' (' + x.tier + ')' : '') + ': \u201c' + x.text + '\u201d. ' +
              (x.note || ('It is not in the syllabus for 2026\u20132029, but an exam question can still use it, and past papers up to ' + x.until + ' may ask it directly.'));
    return '<span class="' + (cls || 'sup sup--old') + ' tip" tabindex="0" data-tip="' + esc(tip).replace(/"/g, '&quot;') + '">old syllabus \u00b7 until ' + esc(x.until) + '</span>';
  }
  /* a sentence only part of which is old: the badge goes in front of that part (`from`, in past-syllabus.json) */
  function pastSplit(txt, pe, M) {
    var at = pe && pe.from ? String(txt).indexOf(pe.from) : -1;
    return at >= 0 ? (at ? M(txt.slice(0, at)) : '') + pastBadge(pe.id) + ' ' + M(txt.slice(at)) : null;
  }
  function icon() {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="#14572B" stroke-width="1.8" ' +
      'stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M12 3c-2.5 0-4 1.8-4 4 0 1.6.7 2.4 1.4 3.2.6.7 1.1 1.3 1.1 2.3v9"/>' +
      '<path d="M12 3c2.5 0 4 1.8 4 4 0 1.6-.7 2.4-1.4 3.2-.6.7-1.1 1.3-1.1 2.3"/>' +
      '<path d="M8.5 14.5c-2 .6-3.5 2-3.5 4"/><path d="M15.5 14.5c2 .6 3.5 2 3.5 4"/></svg>';
  }

  function paintPanel() {
    var st = S[current]; if (!st) return;
    notePractisePlace();                            /* where they were among the kept cards, before the panel empties */
    var host = document.getElementById('panelInner'), sc = stationScore(current);
    host.innerHTML = '';
    /* every card is drawn shut again: the strip and the plate go back to the station's own (a card held them) */
    if (window.PlateFold) { if (window.PlateFold.auto) window.PlateFold.auto(false); if (window.PlateFold.lend) window.PlateFold.lend(false); }
    if (window.Zoom && window.Zoom.show) window.Zoom.show(0);

    var head = document.createElement('div');
    head.className = 'st-head';
    head.innerHTML = '<div class="st-head__ic">' + icon() + '</div>' +
      '<div><h2 class="st-title">' + esc(st.name) + '</h2>' +
      '<div class="st-sub">' + esc(st.subtitle || '') + '</div></div>';
    host.appendChild(head);

    var chips = document.createElement('div');
    chips.className = 'chips';
    var STAGE_N = { ingestion:'1', digestion:'2', absorption:'3', assimilation:'4', egestion:'5' };
    (st.processes || []).forEach(function (pr) {
      var c = document.createElement('span');
      c.className = 'chip chip--' + pr;
      if (STAGE_N[pr]) {
        var n = document.createElement('i');
        n.className = 'chip__n'; n.style.fontStyle = 'normal'; n.textContent = STAGE_N[pr];
        c.appendChild(n);
      }
      c.appendChild(document.createTextNode(pr.charAt(0).toUpperCase() + pr.slice(1)));
      chips.appendChild(c);
    });
    if (st.beyond) {
      var bc = document.createElement('span');
      bc.className = 'chip chip--beyond';
      bc.textContent = 'Beyond the syllabus';
      bc.className += ' tip'; bc.tabIndex = 0;
      bc.setAttribute('data-tip', 'Not in the IGCSE 0610 syllabus — but useful to know: an exam question can still use it.');
      chips.appendChild(bc);
    }
    host.appendChild(chips);

    var tabs = document.createElement('div');
    tabs.className = 'tabs';
    tabs.setAttribute('role', 'tablist');
    [['learn','Learn',''],['do','Practise', sc.done + '/' + sc.total]]
      .forEach(function (t) {
        var b = document.createElement('button');
        b.className = 'tab';
        b.setAttribute('role', 'tab');
        b.setAttribute('aria-selected', tab === t[0] ? 'true' : 'false');
        b.appendChild(document.createTextNode(t[1]));
        if (t[2]) {
          var n = document.createElement('span');
          n.className = 'tab__n'; n.textContent = t[2];
          b.appendChild(n);
        }
        b.addEventListener('click', function () { tab = t[0]; paintPanel(); });
        tabs.appendChild(b);
      });
    host.appendChild(tabs);

    var pane = document.createElement('div');
    pane.className = 'tabpane';
    host.appendChild(pane);

    /* The colour key sits above the text, always visible. Hiding it behind a
       toggle meant nobody found it, and a code you cannot decode is noise. */
    if (tab === 'learn' && window.Terms) {
      var key = document.createElement('div');
      key.className = 'keybar';
      key.innerHTML = window.Terms.legend();
      pane.appendChild(key);
    }

    if (tab === 'learn') paintLearn(pane, st);
    else paintDo(pane, st);
    var sc0 = panelScroller();
    if (sc0) { var pb = sc0.style.scrollBehavior; sc0.style.scrollBehavior = 'auto'; sc0.scrollTop = practiseShown === current ? drawn[current].top || 0 : 0; sc0.style.scrollBehavior = pb || ''; }
  }

  function paintLearn(pane, st) {
    if (window.Terms) window.Terms.setStation(st.id);
    /* **word** is an IB or exam key term, in bold, in cards and Going further too (Daniel, 28 Nov 2026: "a bolding word or
       keywords guide with the reading"; the steps' own rule, w-common.js stepText); the rest is marked as before */
    var M0 = window.Terms ? window.Terms.mark : esc;
    var M = function (t) { return String(t == null ? '' : t).split(/\*\*([^*]+)\*\*/).map(function (seg, i) { return i % 2 ? '<b class="sp__kw">' + esc(seg) + '</b>' : M0(seg); }).join(''); };
    var media = (window.PHOTOS || {})[st.id] || [];
    var figs = FIGS[st.id] || [];

    /* The text and the pictures are one thing now: each image sits under the
       sentence it illustrates, instead of in a separate tab to hunt through. */
    var card = document.createElement('div');
    card.className = 'card';
    /* the exams this list is for: Cambridge's syllabus for 2029 is word for word the one for 2026–2028 (checked 28 Sep
       2026), so one list serves every student sitting the exams from 2026 to 2029 — the IGCSE 0610 badge says whose is whose */
    card.innerHTML = '<div class="card__h">What you need to know <span class="card__hsub">\u00b7 for exams in 2026\u20132029</span></div>';
    var list = document.createElement('ul');
    list.className = 'exam-list';
    card.appendChild(list);

    /* What you need to know holds the syllabus for 2026–2029 only (Daniel, 28 Sep 2026: "do not add these to the what
       you need to know sections but a separate one"). A sentence from an older 0610 syllabus (tagged in
       past-syllabus.json) or beyond the syllabus (`ext`) is drawn the same way, with its pictures and widgets,
       but in the card below: "Not in the syllabus for 2026–2029". Each li keeps its place in the master as data-i. */
    var off = { old: document.createElement('ul'), beyond: document.createElement('ul') }, offAt = { old: [], beyond: [] };
    off.old.className = off.beyond.className = 'exam-list exam-list--off';
    function offOf(b, i) {
      if (st.past && st.past.exam && st.past.exam[i] != null) return 'old';
      return typeof b === 'object' && b.ext ? 'beyond' : null;
    }

    /* An exam bullet is a string, or {text, sup:true} for Supplement-only
       content, or {text, ext:true} for what the decks teach but the 0610 syllabus
       does not list (it goes to the card below). The S badge marks the
       fence; every pupil learns both sides of it (all sit the Extended papers). */
    (st.learn.exam || []).forEach(function (b, i) {
      var offK = offOf(b, i);
      var li = document.createElement('li');
      var txt = typeof b === 'string' ? b : b.text;
      var badge = '';
      /* typeof check matters: a JS string has a built-in .sup() method, so
         'b.sup' is truthy for every plain bullet. */
      if (typeof b === 'object' && b.sup) badge = '<span class="sup tip" tabindex="0" data-tip="Supplement: examined on the Extended papers (2 and 4). Learn it too.">S</span>';
      /* in an older 0610 syllabus: its badge names that syllabus; beyond the syllabus: no badge, its heading says so */
      var pe = st.past && st.past.exam ? st.past.exam[i] : null;
      if (pe != null) badge = pastBadge(pe);
      else if (offK === 'beyond') badge = '';
      /* the sentences a student reads, not the card below: the only place a word goes down to its key-word card */
      var teachHere = !offK;
      if (window.Terms && Terms.teach) Terms.teach(teachHere);
      li.innerHTML = badge + M(txt);
      if (window.Terms && Terms.teach) Terms.teach(false);
      var headed = typeof b === 'object' && !!b.head;
      li.setAttribute('data-i', i);
      /* A sentence with a heading is a card: its heading always shows, its words open one card at a time, and the
         plate shows that card's view while it is open (Daniel, 8 Nov 2026, after the Inheritance Lab: "I would like to
         apply this system … just to standardize things … Particularly when you're supposed to be about something,
         seeing an image related to that"; docs/LAB-STRUCTURE-PLAN.md section 6). The Classification Lab's makeCard. */
      if (headed) makeCard(li, b.head, st, i);
      if (offK) offAt[offK].push({ k: typeof b === 'object' && b.near != null ? b.near + 0.5 : i, li: li });
      else list.appendChild(li);
      /* the photographs and drawings of a sentence sit under it: inside its card, so they show while the card is open */
      media.filter(function (x) { return !x.more && x.after === i; })
           .forEach(function (x) { (li.__body || li).appendChild(mediaBox(x)); });
      figs.filter(function (f) { return FIG_AFTER[st.id + ':' + f] === i; })
          .forEach(function (name) { var fb = figBox(name); if (fb) (li.__body || li).appendChild(fb); });
    });

    /* the card below reads in the station's order: a part moved out of sentence 3 comes after sentence 3 (`near`) */
    ['old', 'beyond'].forEach(function (k) {
      offAt[k].sort(function (x, y) { return x.k - y.k; }).forEach(function (x) { off[k].appendChild(x.li); });
    });

    if (st.id === 'overview') {
      var trace = document.createElement('button');
      trace.className = 'traceBtn';
      trace.innerHTML = '<span class="traceBtn__dot"></span>Trace it on the diagram — send a meal down the whole canal';
      trace.addEventListener('click', function () { startTour(); });
      card.appendChild(trace);
    }

    /* anything not anchored to a sentence follows the list */
    media.filter(function (x) { return !x.more && x.after == null; })
         .forEach(function (x) { card.appendChild(mediaBox(x)); });
    figs.filter(function (f) { return FIG_AFTER[st.id + ':' + f] == null; })
        .forEach(function (name) { var fb = figBox(name); if (fb) card.appendChild(fb); });

    /* The mistake to avoid comes AFTER the facts: a refutation only works
       once the reader has something to hold it against. */
    var goldOld = null;
    if (st.learn && st.learn.golden) {
      var g = document.createElement('div');
      g.className = 'golden';
      var gOld = !!(st.past && st.past.golden && !st.past.golden.from);
      g.innerHTML = '<div class="golden__h">⬤ Check yourself — the mistake students make here' + (gOld ? ' ' + pastBadge(st.past.golden) : '') + '</div><p>' + (pastSplit(st.learn.golden, st.past && st.past.golden, M) || M(st.learn.golden)) + '</p>';
      /* a mistake about something from an older syllabus goes with it, into the card below */
      if (gOld) goldOld = g; else card.appendChild(g);
    }

    /* What the examiner asks here: the words to write, Core and Supplement kept apart,
       and how the questions are phrased. Only stations with a real exam footprint carry one. */
    if ((st.learn.examFocus || []).length) {
      var ef = document.createElement('div');
      ef.className = 'examfocus';
      /* plain text here, no term chips: the box is about the words to write, not the colour code */
      ef.innerHTML = '<div class="examfocus__h">In the exam — what to write here</div><ul>' +
        st.learn.examFocus.map(function (b) {
          var tag = typeof b === 'object' && b.tag ? '<b class="examfocus__tag">' + esc(b.tag) + '</b> ' : '';
          if (typeof b === 'object' && b.qa) {
            return '<li>' + tag + '<dl class="examfocus__qa">' + b.qa.map(function (p) {
              return '<dt>' + esc(p[0]) + '</dt><dd>' + esc(p[1]) + '</dd>';
            }).join('') + '</dl></li>';
          }
          return '<li>' + tag + esc(typeof b === 'string' ? b : b.text) + '</li>';
        }).join('') + '</ul>';
      card.appendChild(ef);
    }
    pane.appendChild(card);

    /* the sentences that are not in the syllabus for 2026–2029, right below the ones that are */
    if (off.old.children.length || off.beyond.children.length || goldOld) {
      var oc = document.createElement('div');
      oc.className = 'card offsyl';
      oc.innerHTML = '<div class="card__h">Not in the syllabus for 2026\u20132029</div>' +
        /* Daniel, 28 Sep: not in the syllabus does not mean a question cannot lead there, and knowing it can be
           what earns the last marks — so the card says so, and nothing in it says "you will not be asked" */
        '<p class="offsyl__lead">Do not skip this card. The syllabus for 2026\u20132029 does not list these, but an exam question can still use them \u2014 and knowing them can be what earns you full marks.</p>';
      if (off.old.children.length || goldOld) {
        oc.insertAdjacentHTML('beforeend', '<div class="offsyl__h">In older syllabuses \u2014 you may see these in past papers</div>');
        oc.appendChild(off.old);
        if (goldOld) oc.appendChild(goldOld);
      }
      if (off.beyond.children.length) {
        oc.insertAdjacentHTML('beforeend', '<div class="offsyl__h">Beyond the syllabus \u2014 here to help you understand the rest</div>');
        oc.appendChild(off.beyond);
      }
      pane.appendChild(oc);
    }

    /* A recap of an earlier topic that this station rests on: a little always in view, the rest
       (graphs, the words that earn marks, how it is asked) behind one expandable section. */
    var rc = st.learn && st.learn.recap;
    if (rc) {
      /* Plain text with the mark-earning words in bold — no coloured term chips: on a page about
         enzymes, colouring every "enzyme" is noise, and the words to remember are the marking ones. */
      var rich = function (t) { return esc(t).replace(/&lt;(\/?)(b|i|br)&gt;/g, '<$1$2>'); };
      var R = document.createElement('div');
      R.className = 'card recap';
      var figs = (rc.figs || []).map(function (f) {
        var fw = Assets.size('photos/' + f.src);
        return '<figure><img src="' + esc(Assets.url('photos/' + f.src)) + '" alt="" loading="lazy" decoding="async"' +
               (fw ? ' width="' + fw[0] + '" height="' + fw[1] + '"' : '') + '><figcaption>' + rich(f.cap) + '</figcaption></figure>';
      }).join('');
      var body = (rc.more || []).map(function (sec) {
        return '<div class="recap__h">' + esc(sec.h) + '</div><ul>' + (sec.items || []).map(function (t) { return '<li>' + rich(t) + '</li>'; }).join('') + '</ul>';
      }).join('');
      var ex = (rc.exam || []).length ? '<div class="recap__exam"><div class="recap__h">In the exam — how it is asked</div><ul>' + rc.exam.map(function (t) { return '<li>' + rich(t) + '</li>'; }).join('') + '</ul></div>' : '';
      R.innerHTML = '<div class="card__h">' + esc(rc.title) + '</div><p class="recap__intro">' + rich(rc.intro) + '</p>' +
        '<details><summary>' + esc(rc.open || 'Open the recap') + '</summary><div class="recap__body">' +
        (figs ? '<div class="recap__figs">' + figs + '</div>' : '') + body + ex + '</div></details>';
      pane.appendChild(R);
    }

    var extras = media.filter(function (x) { return x.more; });
    if (extras.length) {
      var d = document.createElement('details');
      d.className = 'moremedia';
      d.innerHTML = '<summary>More from the lesson — ' + extras.length +
        (extras.length === 1 ? ' image' : ' images') + '</summary>';
      var wrap = document.createElement('div');
      wrap.className = 'moremedia__grid';
      extras.forEach(function (x) { wrap.appendChild(mediaBox(x)); });
      d.appendChild(wrap);
      pane.appendChild(d);
    }

    /* One section for everything past the examined content — the 0610 topics this links to, what
       IB adds, and the real science 0610 leaves out. Each item is tagged, and none of it repeats
       the list above (what is examined lives there, badged Core, S or extension). */
    var further = (st.learn && st.learn.further) || [];
    if (further.length) {
      var L = document.createElement('div');
      L.className = 'card later';
      L.innerHTML = '<div class="card__h">Going further — links to other topics, IB, and beyond the syllabus</div>' +
        '<ul class="later__list">' + further.map(function (x, j) {
          var pid = st.past && st.past.further ? st.past.further[j] : null;   /* in an older 0610 syllabus: say which */
          var kind = /^IB/.test(x.ref) ? ' later__ref--ib' : /^(Beyond|Not in)/.test(x.ref) ? ' later__ref--beyond' : '';
          return '<li>' + (pid != null && /^(Beyond|Not in)/.test(x.ref) ? pastBadge(pid, 'later__ref later__ref--old') : '<span class="later__ref' + kind + '">' + esc(x.ref) + '</span>' + (pid != null ? pastBadge(pid, 'later__ref later__ref--old') : '')) + M(x.text) + '</li>';
        }).join('') + '</ul>';
      pane.appendChild(L);
    }

    if ((st.keywords || []).length) {
      /* Key words is a glossary, not a place to send the reader off again. */
      if (window.Terms) window.Terms.setQuiet(true);
      var k = document.createElement('div');
      k.className = 'card';
      /* Reading a definition you have just read again teaches almost nothing. The card shows
         the word and asks for the definition first; the answer is one tap away, and stays
         open once turned. Recall, then check — not check, then assume. */
      k.innerHTML = '<div class="card__h">Key words</div>' +
        '<p class="kw-hint">Say the definition to yourself first, then turn the card.</p>' +
        '<dl class="kw-grid">' +
        st.keywords.map(function (w) {
          var g = (window.GLOSSARY || []).filter(function (e) { return e.term.toLowerCase() === w.term.toLowerCase(); })[0] || {};
          var tag = pastTerm(w.term) ? ' ' + pastBadge(pastTerm(w.term), 'tier tier--old') : g.ext ? ' <span class="tier tier--ext tip" tabindex="0" data-tip="The 0610 syllabus does not name it, but it is useful to know: an exam question can still use it.">beyond 0610</span>'
                  : g.sup ? ' <span class="tier tier--sup" title="Supplement — Extended papers (2 and 4) only">Supplement</span>' : '';
          return '<div class="kw kw--flip" role="button" tabindex="0" aria-expanded="false" data-kwcard="' + esc(w.term.toLowerCase()) + '">' +
                 '<dt>' + M(w.term) + numberOf(g) + tag + (window.Say ? window.Say.html(w.term) : '') + '</dt>' +
                 '<p class="kw__ask">Do you know it? Tap to check</p>' +
                 '<dd>' + M(w.def) + '</dd></div>';
        }).join('') + '</dl>';
      Array.prototype.forEach.call(k.querySelectorAll('.kw--flip'), function (c) {
        var turn = function () {
          var open = c.classList.toggle('is-open');
          c.setAttribute('aria-expanded', open ? 'true' : 'false');
        };
        c.addEventListener('click', function (e) {
          /* a glossary marker inside the word keeps its own job */
          if (e.target.closest('[data-peek],[data-jump],[data-kw],.tip')) return;   /* a badge opens its note, not the card */
          turn();
        });
        c.addEventListener('keydown', function (e) {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); turn(); }
        });
      });
      pane.appendChild(k);
      if (window.Terms) window.Terms.setQuiet(false);
    }
    hintScrollers(pane);
  }

  /* A figure wider than its column scrolls sideways, and a 7px scrollbar is
     not a cue anyone reads. So: start it centred on the drawing, and show a
     "swipe" pill until the reader has scrolled it once. */
  function hintScrollers(pane) {
    Array.prototype.forEach.call(pane.querySelectorAll('.figscroll'), function (fs) {
      if (fs.scrollWidth <= fs.clientWidth + 2) return;
      var owner = fs.closest('[data-fig]'), name = owner ? owner.getAttribute('data-fig') : '';
      var focus = FIG_FOCUS[name] != null ? FIG_FOCUS[name] : 0.35;
      fs.scrollLeft = Math.round((fs.scrollWidth - fs.clientWidth) * focus);
      var box = fs.closest('.media') || fs.parentNode;
      if (FIG_LEGEND[name] && !(fs.nextSibling && fs.nextSibling.className === 'figlegend')) {
        var ul = document.createElement('ul');
        ul.className = 'figlegend';
        ul.innerHTML = '<li class="figlegend__h">Labels on this diagram</li>' + FIG_LEGEND[name].map(function (l) {
          return '<li><b>' + esc(l[0]) + '</b>' + (l[1] ? ' — ' + esc(l[1]) : '') + '</li>';
        }).join('');
        fs.parentNode.insertBefore(ul, fs.nextSibling);
      }
      if (fs.parentNode.querySelector('.fighint')) return;
      var pill = document.createElement('span');
      pill.className = 'fighint';
      pill.textContent = '⇠ swipe the diagram ⇢';
      fs.parentNode.insertBefore(pill, fs);   /* the scroller's own parent — a pair half is not a direct child of .media */
      fs.addEventListener('scroll', function () { pill.classList.add('is-gone'); }, { once:true });
    });
  }

  /* A diagram carries its own labels, and those labels are drawn in the
     figure's own coordinates — so squeezing the figure into a phone column
     squeezes the type with it, down to about 5px, which is not readable by
     anybody. A figure therefore has a floor: it may not be drawn below the
     width its labels need, and if the column is narrower than that the
     figure scrolls sideways inside its own box. The page itself never
     scrolls sideways. */
  var FIG_MIN_SCALE = 0.92;          /* 12-unit label -> ~11px on screen */
  function keepFigureReadable(box) {
    Array.prototype.forEach.call(box.querySelectorAll('svg[viewBox]'), function (sv) {
      /* Only the figure's own outermost svg. A pie chart is a nested <svg>,
         and wrapping one in a <div> puts an HTML element inside SVG content,
         where it does not render — which silently deleted all three pie
         charts from the balanced-diet figure. */
      if (sv.parentNode && sv.parentNode.closest && sv.parentNode.closest('svg')) return;
      var w = parseFloat((sv.getAttribute('viewBox') || '').split(/\s+/)[2]);
      if (!w) return;
      /* The scroller has to be a box of its own. Marking up the existing
         parent does not work: a wide child then sizes its ancestors instead
         of scrolling inside them, and the whole panel grows past the phone
         screen — which is exactly what happened the first time. */
      var wrap = document.createElement('div');
      wrap.className = 'figscroll';
      sv.parentNode.insertBefore(wrap, sv);
      wrap.appendChild(sv);
      sv.style.minWidth = Math.round(w * FIG_MIN_SCALE) + 'px';
    });
  }

  /* ---------- the three drawings that arrive late ----------
     js/data/figure-art.js is 185 KB of traced path data — about a quarter of everything a
     student downloads — and only the tooth and the villus need it. It is no longer a script
     tag: the page paints without it and fetches it once, then fills in whatever is waiting.

     While it is on its way a box of the RIGHT SHAPE holds the place, so the paragraph under
     the figure does not jump when the drawing lands. The shape comes from the figure's own
     viewBox (Figures.needsArt), never a flat guess: toothCompact draws about 548 px tall, so
     a 220 px placeholder would leave exactly the jump it exists to prevent. */
  function figWaitBox(name, inPair) {
    var wh = ((window.Figures || {}).needsArt || {})[name];
    if (!wh) return null;
    var w = document.createElement('div');
    w.className = 'figwait';
    /* Two frames size a drawing differently, and guessing one for both leaves the jump the
       placeholder exists to prevent (measured: a paired tooth reserved 749 px for a drawing
       that lands at 548).
         · in a pair half nothing stretches the svg, so it settles at exactly the floor
           keepFigureReadable gives it: viewBox x FIG_MIN_SCALE, scrolling if the cell is narrower
         · on its own, .media--fig .figbox__stage is width:100%, so the height follows the
           column width through the aspect ratio, never smaller than that same floor */
    if (inPair) {
      w.style.width  = Math.round(FIG_MIN_SCALE * wh[0]) + 'px';
      w.style.maxWidth = '100%';
      w.style.height = Math.round(FIG_MIN_SCALE * wh[1]) + 'px';
    } else {
      w.style.aspectRatio = wh[0] + ' / ' + wh[1];
      w.style.minHeight = Math.round(FIG_MIN_SCALE * wh[1]) + 'px';
    }
    w.textContent = 'Drawing the diagram…';
    return w;
  }
  var figArt = null;
  function loadFigureArt() {
    if (figArt) return figArt;
    figArt = new Promise(function (done) {
      if (window.FIGURE_ART) return done(true);
      var sc = document.createElement('script');
      sc.src = 'js/data/figure-art.js' + (pageVersion ? '?v=' + pageVersion : '');
      sc.onload = function () { done(true); };
      /* null it again so a later station can try once more: one dropped fetch must not
         leave the placeholder stuck for the rest of the lesson. */
      sc.onerror = function () { figArt = null; done(false); };
      document.head.appendChild(sc);
    }).then(function (ok) { if (ok) fillWaitingFigures(); return ok; });
    return figArt;
  }
  function fillWaitingFigures() {
    var pane = document.getElementById('panelInner');
    Array.prototype.forEach.call(document.querySelectorAll('.is-waiting[data-fig]'), function (el) {
      var name = el.getAttribute('data-fig'), f = window.Figures.get(name);
      if (!f || !f.svg) return;
      /* a figure on its own is drawn again whole, as figBox draws it when the art is already here: its caption
         ("Diagram" and the words under it) and its animation held on its first frame come only from figBox, so a
         late drawing had neither until the station was opened again (seen 28 Nov 2026) */
      if (!el.classList.contains('pair__half')) { el.replaceWith(figBox(name)); return; }
      var wait = el.querySelector('.figwait');
      if (wait) wait.remove();
      el.classList.remove('is-waiting');
      /* NOT innerHTML: pairBox appends the "The same structures, drawn" label to this same
         cell after the figure, and innerHTML would delete it. */
      el.insertAdjacentHTML('afterbegin', f.svg);
      hidePlateParts(el);
      keepFigureReadable(el);          /* without this a 576-unit viewBox is squeezed into a
                                          340 px column and its labels shrink to ~5 px */
    });
    if (pane) hintScrollers(pane);     /* runs once per paint, so a late figure needs it again */
  }

  /* a drawn diagram, in the same frame as the photographs */
  function figBox(name) {
    var f = window.Figures.get(name);
    if (!f || !f.svg) {
      var hold = figWaitBox(name);
      if (!hold) return null;
      var wait = document.createElement('figure');
      wait.className = 'media media--fig is-waiting';
      wait.setAttribute('data-fig', name);
      wait.appendChild(hold);
      loadFigureArt();
      return wait;
    }
    var box = document.createElement('figure');
    box.className = 'media media--fig';
    box.setAttribute('data-fig', name);
    box.innerHTML = f.svg + '<figcaption class="media__cap">' +
      '<span class="kindtag kindtag--fig">Diagram</span> ' + (PAST.widgets && PAST.widgets['fig:' + name] ? pastBadge(PAST.widgets['fig:' + name]) : '') + f.cap + '</figcaption>';
    if (window.Terms && Terms.captionIn) Terms.captionIn(box.querySelector('figcaption'));   /* its key words marked afresh (9 Dec 2026) */
    hidePlateParts(box);
    keepFigureReadable(box);
    /* An animated figure starts when the page paints, so by the time it is scrolled into
       view it is half way through its cycle — the fat droplet already split. Hold it on its
       first frame and start it from the beginning the moment it comes into view. */
    var stage = box.querySelector('svg.figbox__stage');
    if (stage && stage.pauseAnimations) {
      try { stage.pauseAnimations(); stage.setCurrentTime(0); } catch (e) {}
      var started = false, watched = [];
      var check = function () {
        var sc = scrollerFor(box);
        if (started || !box.isConnected) { if (!box.isConnected) unwatch(); return; }
        var pr = sc === document.scrollingElement || sc === document.documentElement
          ? { top: 0, bottom: window.innerHeight, height: window.innerHeight } : sc.getBoundingClientRect();
        var r = box.getBoundingClientRect();
        if (!r.height) return;                 /* inside a shut card: it starts when its card opens (box.__shown) */
        var seen = Math.min(r.bottom, pr.bottom) - Math.max(r.top, pr.top);
        if (seen < Math.min(r.height, pr.height) * 0.4) return;
        started = true; unwatch();
        try { stage.setCurrentTime(0); stage.unpauseAnimations(); } catch (e) {}
      };
      function unwatch() { watched.forEach(function (n) { n.removeEventListener('scroll', check); }); watched = []; }
      /* watch every box that could be the scroller at this width, and the window with them */
      function watch() {
        [document.getElementById('panel'), document.querySelector('.stage'), window].forEach(function (n) {
          if (n) { n.addEventListener('scroll', check, { passive:true }); watched.push(n); }
        });
      }
      watch();
      setTimeout(check, 80);
      /* its card opened: from the beginning once it is in view; its card shut: back to its first frame, still */
      box.__shown = function (on) {
        unwatch(); started = false;
        try { stage.pauseAnimations(); stage.setCurrentTime(0); } catch (e) {}
        if (on) { watch(); setTimeout(check, 80); }
      };
    }
    return box;
  }

  /* A borrowed plate carries its own leader lines and brackets. They are hidden
     so ours are the only ones — a figure inside a pair used to skip this step,
     which left two sets of lines pointing at two sets of places on the tooth. */
  function hidePlateParts(root) {
    Array.prototype.forEach.call(root.querySelectorAll('svg[data-hide]'), function (sv) {
      var idx = sv.getAttribute('data-hide').split(',');
      var paths = sv.querySelectorAll('.plate path');
      idx.forEach(function (i) { if (paths[+i]) paths[+i].style.display = 'none'; });
    });
  }

  /* One media item — a photograph, a micrograph or an animation. */
  /* Two views of one thing, side by side. The point is that the reader sees
     the real tooth and the drawing of it without scrolling between them —
     the comparison only works when both are in the eye at once. */
  function pairBox(ph) {
    var box = document.createElement('figure');
    box.className = 'media media--pair';
    var row = document.createElement('div');
    row.className = 'pair' + (ph.stack ? ' pair--stack' : '');
    (ph.of || []).forEach(function (half) {
      var cell = document.createElement('div');
      cell.className = 'pair__half';
      if (half.w) cell.style.flex = half.w + ' 1 0';
      if (half.fig) {
        var f = window.Figures.get(half.fig);
        cell.setAttribute('data-fig', half.fig);
        if (f && f.svg) { cell.innerHTML = f.svg; hidePlateParts(cell); }
        else {
          var hold = figWaitBox(half.fig, true);
          if (hold) { cell.className += ' is-waiting'; cell.appendChild(hold); loadFigureArt(); }
        }
      } else {
        var img = new Image();
        img.className = 'media__el media__el--img';
        img.alt = half.label || String(ph.cap).replace(/<[^>]+>/g, '');
        img.loading = 'lazy';
        img.decoding = 'async';
        Assets.box(img, 'photos/' + half.photo);
        img.src = Assets.url('photos/' + half.photo);
        img.title = 'Click to see it full size';
        if (half.maxw) img.style.maxWidth = half.maxw + 'px';
        img.addEventListener('click', function () { lightbox(img.src, half.label || ph.cap, ph.kind, half.annot); });
        if (half.annot && half.annot.length) {
          var stage = document.createElement('div');
          stage.className = 'annot';
          stage.appendChild(img);
          stage.insertAdjacentHTML('beforeend', annotLayer(half.annot));
          cell.appendChild(stage);
        } else {
          cell.appendChild(img);
        }
      }
      if (half.label) {
        var lab = document.createElement('div');
        lab.className = 'pair__lab';
        lab.innerHTML = half.label;
        cell.appendChild(lab);
      }
      row.appendChild(cell);
    });
    box.appendChild(row);
    keepFigureReadable(box);
    var cap = document.createElement('figcaption');
    cap.className = 'media__cap';
    cap.innerHTML = '<span class="kindtag">' + esc(ph.kind) + '</span> ' + ph.cap;
    if (window.Terms && Terms.captionIn) Terms.captionIn(cap);   /* its key words marked afresh (9 Dec 2026) */
    box.appendChild(cap);
    return box;
  }

  function mediaBox(ph) {
    if (ph.t === 'pair') return pairBox(ph);
    var box = document.createElement('figure');
    box.className = 'media' + (ph.t === 'video' ? ' media--video' : '');
    var cap = document.createElement('figcaption');
    cap.className = 'media__cap';
    cap.innerHTML = '<span class="kindtag">' + esc(ph.kind) + '</span> ' + ph.cap;
    if (window.Terms && Terms.captionIn) Terms.captionIn(cap);   /* its key words marked afresh (9 Dec 2026) */

    if (ph.t === 'video') {
      var v = document.createElement('video');
      v.className = 'media__el';
      v.src = 'assets/video/' + ph.src + '.mp4';
      v.poster = 'assets/video/' + ph.src + '.jpg';
      v.controls = true; v.loop = true; v.muted = true; v.playsInline = true; v.preload = 'metadata';
      v.setAttribute('aria-label', ph.kind);
      box.appendChild(v);
    } else {
      var img = new Image();
      img.className = 'media__el media__el--img';
      img.alt = String(ph.cap).replace(/<[^>]+>/g, '');
      img.loading = 'lazy';
      img.decoding = 'async';
      Assets.box(img, 'photos/' + ph.src);
      img.src = Assets.url('photos/' + ph.src);
      img.title = 'Click to see it full size';
      /* never draw an image wider than its own pixels support */
      if (ph.maxw) { img.style.maxWidth = ph.maxw + 'px'; img.style.margin = '0 auto'; }
      img.addEventListener('click', function () { lightbox(img.src, ph.cap, ph.kind, ph.annot); });
      img.addEventListener('error', function () {
        var miss = document.createElement('div');
        miss.className = 'photo-missing';
        miss.textContent = 'Image not found: assets/photos/' + ph.src;
        if (img.parentNode) img.parentNode.replaceChild(miss, img);
      });
      if (ph.annot && ph.annot.length) {
        var stage = document.createElement('div');
        stage.className = 'annot';
        stage.appendChild(img);
        stage.insertAdjacentHTML('beforeend', annotLayer(ph.annot));
        box.appendChild(stage);
      } else {
        box.appendChild(img);
      }
    }
    box.appendChild(cap);
    return box;
  }

  /* Labels drawn ON the photograph, so the student does not have to work out
     which bit of the picture the caption is talking about. Positions are
     percentages, so they hold at any size. */
  function annotLayer(list) {
    var out = '<svg class="annot__svg" viewBox="0 0 100 100" preserveAspectRatio="none">';
    list.forEach(function (a) {
      if (!a.to) return;
      /* one label may point at several things — four cusps are four places on
         the same tooth, and they should not need four labels saying "cusp" */
      var pts = Array.isArray(a.to[0]) ? a.to : [a.to];
      pts.forEach(function (pt) {
        out += '<line x1="' + a.x + '" y1="' + a.y + '" x2="' + pt[0] + '" y2="' + pt[1] +
               '" vector-effect="non-scaling-stroke"/>' +
               '<circle cx="' + pt[0] + '" cy="' + pt[1] + '" r="0.9" vector-effect="non-scaling-stroke"/>';
      });
    });
    out += '</svg>';
    list.forEach(function (a) {
      out += '<span class="annot__lab' + (a.big ? ' annot__lab--big' : '') + '" style="left:' + a.x +
             '%;top:' + a.y + '%">' + a.t + '</span>';
    });
    return out;
  }

  /* click any image to see it full size — essential for the micrographs */
  window.LabLightbox = function (src, cap, kind, credit) { lightbox(src, cap + (credit ? ' <span class="lens__credit">' + credit + '</span>' : ''), kind, null); };
  function lightbox(src, cap, kind, annot) {
    var lb = document.getElementById('lightbox');
    var st = lb.querySelector('.lb__stage');
    st.innerHTML = '';
    var im = new Image(); im.alt = ''; im.decoding = 'async';
    Assets.box(im, Assets.relOf(src));
    im.src = src;
    st.appendChild(im);
    if (annot && annot.length) { st.classList.add('annot'); st.insertAdjacentHTML('beforeend', annotLayer(annot)); }
    else st.classList.remove('annot');
    lb.querySelector('.lb__cap').innerHTML =
      '<span class="kindtag">' + esc(kind) + '</span> ' + cap;
    lb.hidden = false;
  }

  /* The line at the top of a station's Practise tab. On a second go it says which go this is and
     how the first go went (the honest measure); Practise again empties the page for another go.
     The record keeps everything: the teacher's Score, homework and the hub read the best ever. */
  function paintGoLine(pane, st) {
    var sc = stationScore(st.id);
    if (!(sc.go > 1 || sc.tried)) return;                 /* nothing answered yet: nothing to say */
    var line = document.createElement('div');
    line.className = 'goline' + (sc.go > 1 ? '' : ' goline--bare');   /* go 1: just the button, no box */
    var txt = document.createElement('span');
    /* "round", said once and the same everywhere a student reads it (a round = one time through the questions);
       the first round is counted over the questions answered in it — never "0 of 12" for work not done */
    if (sc.go > 1) txt.innerHTML = 'Round ' + sc.go + '.' + (sc.firstTried
      ? ' In your first round you answered <b>' + sc.firstTried + '</b>; <b>' + sc.firstRight + '</b> ' + (sc.firstRight === 1 ? 'was' : 'were') + ' right at the first try.'
      : ' Your record keeps everything you did before.');
    line.appendChild(txt);
    if (sc.tried && window.LabSync) {
      var again = document.createElement('button');
      again.type = 'button'; again.className = 'btn btn--quiet'; again.textContent = '\u21ba Start this station again';
      again.addEventListener('click', function () {
        if (!confirm('Start this station again?\n\nYour answers will be cleared from this page, so you can try the questions again. Your record keeps everything you have already done.')) return;
        if (!window.LabSync.newGo(progress, st.id, S)) return;
        save(); queueSave(true);
        paintHeader(); paintRail(); paintPanel();
        var tb = document.querySelector('.tabs .tab[aria-selected="true"]');   /* the button is gone: keep the keyboard in place */
        if (tb) tb.focus();
        toast('Round ' + stationScore(st.id).go + ' of ' + st.name + ' has started. Your record keeps everything you did before.');
      });
      line.appendChild(again);
      /* homework under the rule of 4 Dec 2026: held while this round is not finished, or the next one is not open yet */
      if (window.LabHomework && window.LabHomework.guard) window.LabHomework.guard(again, st.id);
    }
    /* Redo the ones you missed (Daniel, 8 Oct 2026): this round's questions answered right, but not at the first try, again
       as practice (Engine.redo): nothing a redo does is recorded or sent */
    var miss = missedNow(st);
    if (miss.length && window.Engine && window.Engine.redo) {
      var rd = document.createElement('button');
      rd.type = 'button'; rd.className = 'btn btn--quiet'; rd.textContent = 'Redo the ' + miss.length + ' you missed';
      rd.addEventListener('click', function () { redoOf = { id: st.id, list: missedNow(st), who: redoWho(), go: stationScore(st.id).go }; paintPanel(); });
      line.appendChild(rd);
    }
    pane.appendChild(line);
  }
  var redoOf = null;          /* the redo on screen: { id, list, who, go } of one station, or null */
  function redoWho() { return signIn && signIn.email ? String(signIn.email).toLowerCase() : ''; }
  function missedNow(st) {
    var rec = progress[st.id] || {}, out = [];
    (st.activities || []).forEach(function (a, i) { if (rec.done && rec.done[i] && !(rec.one && rec.one[i])) out.push(i); });
    return out;
  }
  /* ---------- the Practise tab keeps what the pupil did (Daniel, 18 Nov 2026) ----------
     A pupil looked back at Learn in the middle of the questions and came back to every box empty ("everything has been
     blanked out"). paintPanel empties the panel on every repaint (the Learn and Practise tabs, another station, a
     glossary toggle, the records arriving at sign-in), and everything a pupil does in a question card (the words typed,
     the options picked and their letters, the pieces dragged or put in order, the hints opened, the Check verdict) lives
     only in that card. So each card is drawn once and shown again as the pupil left it, at the place they had scrolled
     to, until the round changes ("Start this station again", Reset, a newer round from the records) or the page holds
     other work (another pupil's sign-in, or a copy taken from another tab, gives `progress` a new object). A reload
     gives them back too, unchecked (below). Proof: labs-shared/practise-kept.mjs. */
  var drawn = {}, practiseShown = null;   /* station id -> { of: progress, go, cards, top }; the station whose kept cards are on screen */
  function drawnCards(id) {
    var go = stationScore(id).go, d = drawn[id];
    if (!d || d.of !== progress || d.go !== go) d = drawn[id] = { of: progress, go: go, cards: [], top: 0 };
    return d;
  }
  /* "answered correctly earlier" on a question this round already has right, unless its own card says Correct */
  function earlierTick(card, id, i) {
    var top = card.querySelector('.act__top');
    if (!top || !p(id).done[i] || card.classList.contains('is-right') || top.querySelector('.verdict--earlier')) return;
    var tick = document.createElement('span');
    tick.className = 'verdict ok verdict--earlier'; tick.textContent = '✓ answered correctly earlier'; tick.style.marginLeft = 'auto';
    top.appendChild(tick);
  }
  /* where the pupil had scrolled to among the kept cards, read before the panel is emptied */
  function notePractisePlace() {
    var d = practiseShown && drawn[practiseShown], sc = d && panelScroller();
    if (sc) d.top = sc.scrollTop;
    practiseShown = null;
  }
  /* ---------- ... and through a reload (Daniel, 18 Nov 2026, the same day: "Yes, build that") ----------
     What a pupil did in a station's questions is kept in this browser under <lab>.answers, with the round and the
     station's fingerprint it belongs to, and drawn back the first time the station's questions are drawn in a page
     (Engine.render's fourth argument; engine.js keepable): only the questions they touched, and never the verdict (a
     question comes back unchecked, to be checked again). It is written 0.4 s after their last move and when the page is
     left. A new round, a reworded station, or the browser cleared for another pupil (clearHere, or Reset without
     sync.js) forgets it. The record is never told anything from it. */
  function answersKey() { return LAB_ID + '.answers'; }
  function readAnswers() {
    try { var o = JSON.parse(localStorage.getItem(answersKey()) || '{}'); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; }
    catch (e) { return {}; }
  }
  function storeAnswers(all) {
    try { if (Object.keys(all).length) localStorage.setItem(answersKey(), JSON.stringify(all)); else localStorage.removeItem(answersKey()); } catch (e) {}
  }
  function answerFor(st, i) {
    var all = readAnswers(), a = all[st.id];
    if (!a) return null;
    if (a.go !== stationScore(st.id).go || a.sig !== stationSig(st) || !a.q) { delete all[st.id]; storeAnswers(all); return null; }   /* another round, or reworded */
    return a.q[i] || null;
  }
  var answersDue = {};
  function watchAnswers(card, id) {
    ['input', 'change', 'click', 'keydown', 'pointerup'].forEach(function (t) {
      card.addEventListener(t, function () {
        card.__touched = true;
        clearTimeout(answersDue[id]);
        answersDue[id] = setTimeout(function () { delete answersDue[id]; writeAnswers(id); }, 400);
      });
    });
  }
  function writeAnswers(id) {
    var d = drawn[id], st = S[id];
    if (!d || !st || d.of !== progress || d.go !== stationScore(id).go) return;   /* cards of another pupil's work, or of an older round */
    var q = {}, n = 0, all = readAnswers();
    d.cards.forEach(function (c, i) { var v = c && c.__touched && c.__draft ? c.__draft() : null; if (v) { q[i] = v; n++; } });
    if (n) all[id] = { go: d.go, sig: stationSig(st), q: q }; else delete all[id];
    storeAnswers(all);
  }
  function forgetAnswers() {
    Object.keys(answersDue).forEach(function (id) { clearTimeout(answersDue[id]); });
    answersDue = {};
    try { localStorage.removeItem(answersKey()); } catch (e) {}
  }
  window.addEventListener('pagehide', function () {
    Object.keys(answersDue).forEach(function (id) { clearTimeout(answersDue[id]); writeAnswers(id); });
    answersDue = {};
  });
  function paintDo(pane, st) {
    /* a redo belongs to one station, one pupil and one round: another station, another account (or none), Reset or a new
       round ends it (the audit, 8 Oct 2026: pupil B saw pupil A's missed question) */
    if (redoOf && (redoOf.id !== st.id || redoOf.who !== redoWho() || redoOf.go !== stationScore(st.id).go)) redoOf = null;
    if (redoOf && window.Engine && window.Engine.redo) {
      window.Engine.redo(pane, st, redoOf.list, function () { redoOf = null; paintPanel(); });
      return;
    }
    /* homework under the rule of 4 Dec 2026: its box at the top of the tab, above "Start this station again", which it
       names: the rule before they start, then where the station's rounds stand (homework.js summary; nothing for a
       station that is not such homework) */
    var hwSum = window.LabHomework && window.LabHomework.summary ? window.LabHomework.summary(st.id) : null;
    if (hwSum) pane.appendChild(hwSum);
    paintGoLine(pane, st);
    var kept = drawnCards(st.id); practiseShown = st.id;
    (st.activities || []).forEach(function (a, i) {
      if (kept.cards[i]) { earlierTick(kept.cards[i], st.id, i); pane.appendChild(kept.cards[i]); return; }   /* as the pupil left it */
      var was = answerFor(st, i);                                   /* what they had done here before a reload */
      var card = kept.cards[i] = window.Engine.render(a, i, st.id + ':' + i, was);
      if (was && card.__draft) card.__touched = true;
      watchAnswers(card, st.id);
      /* a question on something the syllabus for 2026–2029 does not include says which syllabus it comes from */
      var pq = st.past && st.past.q ? st.past.q[i] : null;
      if (pq != null) {
        var qtop = card.querySelector('.act__top'), qn = qtop && qtop.querySelector('.act__n'), qbox = document.createElement('span');
        qbox.innerHTML = pastBadge(pq, 'act__old');
        if (qtop && qbox.firstChild) { if (qn) qn.insertAdjacentElement('afterend', qbox.firstChild); else qtop.appendChild(qbox.firstChild); }
      }
      earlierTick(card, st.id, i);
      card.addEventListener('result', function (e) {
        if (!e.detail) return;
        var rec = p(st.id);
        /* Count the work, not just the outcome: how many times this question was checked,
           and whether it was right first time. A full score says nothing about the
           hour it took; "214 checks, 71 right first time" is the evidence of grinding. */
        rec.per = rec.per || {};
        rec.per[i] = (rec.per[i] || 0) + 1;
        if (!rec.first) rec.first = Date.now();
        rec.last = Date.now();
        if (e.detail.correct && !rec.done[i] && rec.per[i] === 1 && !rec.tried[i]) { rec.one = rec.one || {}; rec.one[i] = true; }
        rec.tried[i] = true;
        if (e.detail.correct) rec.done[i] = true;
        save(); paintHeader(); paintRail(); refreshTabCount();
        /* homework under the rule of 4 Dec 2026 (homework.js): its box and its button as they stand now; and when this Check
           ended a round, the round's result in a message of its own */
        if (window.LabHomework && window.LabHomework.refresh) window.LabHomework.refresh(st.id);
        var s = stationScore(st.id);
        if (e.detail.correct && s.done === s.total) {
          window.Anatomy.state.done[st.id] = true;
          window.Anatomy.render(document.getElementById('bodySvg'));
          if (!(window.LabHomework && window.LabHomework.quiet && window.LabHomework.quiet(st.id))) toast('Station complete: ' + st.name);   /* quiet for a homework station under the rule of 4 Dec 2026 that is not done: its box says where it stands */
        }
      });
      pane.appendChild(card);
    });

    var nav = document.createElement('div');
    nav.className = 'act__foot';
    nav.style.justifyContent = 'space-between';
    var i = ORDER.indexOf(st.id);
    if (i > 0) {
      var prev = document.createElement('button');
      prev.className = 'btn btn--ghost';
      prev.textContent = '← ' + S[ORDER[i - 1]].name;
      prev.addEventListener('click', function () { open(ORDER[i - 1]); });
      nav.appendChild(prev);
    }
    if (i < ORDER.length - 1) {
      var next = document.createElement('button');
      next.className = 'btn';
      next.textContent = 'Next: ' + S[ORDER[i + 1]].name + ' →';
      next.addEventListener('click', function () { open(ORDER[i + 1]); });
      nav.appendChild(next);
    }
    pane.appendChild(nav);
  }

  function refreshTabCount() {
    var sc = stationScore(current);
    var n = document.querySelector('.tabs .tab:last-child .tab__n');
    if (n) n.textContent = sc.done + '/' + sc.total;
  }

  /* ---------- open a station ---------- */
  function canon(id) {
    if (id === 'duodenum') return 'ileum-villi';         /* the duodenum is read at the small-intestine station */
    if (id === 'gall-bladder') return 'liver';           /* the gall bladder is read with the liver: one bile story */
    return id;
  }
  function open(id, fromTour, focusTerm, cameFrom) {
    id = canon(id);
    if (!S[id]) return;
    current = id;
    tab = 'learn';
    p(id).opened = true;
    save();
    window.Anatomy.state.active = id;
    window.Anatomy.highlight();
    if (window.Zoom) window.Zoom.setStation(id, { tour:!!fromTour });
    if (!fromTour) {
      stopTourUI();
      var t = window.Anatomy.stopFor(id);
      if (t != null) window.Anatomy.placeBolus(t); else window.Anatomy.stopJourney();
    }
    paintPanel(); paintRail();
    if (focusTerm) focusOnTerm(focusTerm, cameFrom);
    if (location.hash.slice(1) !== id) history.replaceState(null, '', '#' + id);
  }

  /* Which box actually scrolls. Below 1000px the panel is overflow:visible and .stage takes
     over the scrolling, so scrolling #panel there moves nothing at all — which is why
     following a word did nothing on an iPad held upright or on a phone. Never assume. */
  function scrollerFor(el) {
    for (var n = el.parentNode; n && n.nodeType === 1 && n !== document.body; n = n.parentNode) {
      var oy = window.getComputedStyle(n).overflowY;
      if ((oy === 'auto' || oy === 'scroll') && n.scrollHeight > n.clientHeight + 4) return n;
    }
    return document.scrollingElement || document.documentElement;
  }
  /* A key-word card the page goes down to comes wholly into view (Daniel, 25 Oct 2026, in the Cells Lab: "make sure that
     that section is completely visible"): a card already wholly in view stays where it is; one whose end is below the
     view scrolls up just enough to show its end, but never so far that its top goes out of view; one whose top is out
     of view, or that is taller than the view, comes to the top. Checked again a moment later (a picture above it may
     still be growing), unless the reader has scrolled by then. The Cells Lab's showWhole. */
  function showWhole(card, smooth, held) {
    /* how far the column must still move (+ down) for the card to stand as the rule says; 0: it does */
    function aim(sc) {
      var box = sc === document.scrollingElement || sc === document.documentElement;
      var top = topOf(sc) + stickyInset(sc) + 10, bottom = (box ? window.innerHeight : sc.getBoundingClientRect().bottom) - 10;
      var r = card.getBoundingClientRect();
      return r.top < top ? r.top - top : r.bottom > bottom ? Math.min(r.bottom - bottom, r.top - top) : 0;
    }
    if (smooth && !stillMotion()) { glide(card, aim, held); return; }   /* the column glides there (glide, below) */
    stopGlide(true);
    function place() {
      var sc = scrollerFor(card), dy = aim(sc);
      if (Math.abs(dy) < 1) return;
      var prev = sc.style.scrollBehavior;
      sc.style.scrollBehavior = 'auto';
      sc.scrollTop += dy;
      sc.style.scrollBehavior = prev || '';
    }
    place();
    var sc0 = scrollerFor(card), mine = null;
    setTimeout(function () {
      if (!card.isConnected) return;
      mine = sc0.scrollTop;
      setTimeout(function () { if (card.isConnected && Math.abs(sc0.scrollTop - mine) <= 2) place(); }, 260);
    }, 420);
  }

  /* ---------- the column glides (9 Dec 2026) ----------
     Daniel, 9 Dec 2026, in the Excretion Lab: Kidneys pressed on the picture, then Renal vessels, and the words on the right
     showed the renal arteries and veins at once: "there's no scrolling showing me that ... you have gone a little bit down
     ... I don't know if it scrolled down, it scrolled up ... I'm pretty sure the students also get confused"; and "make sure
     that you fix this everywhere in any other lab". The card that opened closed the one open above it in the same frame,
     and the smooth scroll that followed was overtaken by instant ones (landOn, showWhole). Now the column glides, about
     half a second and eased, from where the reader was to the card: the cards open before stay open on the way
     (glideOpen) and close when it arrives, with the card held still on the screen. Anything else that moves the card on
     the way (a picture above it loading) is undone in the same frame, so it never jumps; a place that moves (the card
     itself growing) is glided to again. A scroll by the reader stops the glide where it is. With Reduce motion the column
     moves at once, as before. Proof: tools/glide-check.mjs in the Biology Hub folder. */
  function stillMotion() { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }
  var gliding = null;                                     /* the glide under way: one at a time */
  function stopGlide(settle) { if (gliding) gliding.stop(settle); }
  /* opens a card that a glide (landOn, showWhole) then brings into view: the cards open now stay open, and are returned for
     the glide to close when it arrives (the third argument of a card's __open, makeCard). now (no glide follows: o.stay on a
     phone), or Reduce motion: they close at once, as before */
  function glideOpen(card, fromPicture, now) {
    stopGlide(false);                                     /* its open cards are among those kept here */
    if (now || stillMotion()) { card.__open(true, fromPicture); return []; }
    var held = Array.prototype.filter.call(document.querySelectorAll('#panelInner .xcard.is-open'), function (o) { return o !== card && o.__open; });
    card.__open(true, fromPicture, true);
    return held;
  }
  /* aim(scroller): how far the column must still move (+ down) to put the target in its place. Each frame the target is
     first put back where the last frame left it (a layout change above it is undone before it is drawn), then moved on
     along the curve by a share of what is left, never past the column's ends. */
  function glide(target, aim, held) {
    held = (held || []).concat(gliding ? gliding.held : []);   /* a glide taken over hands on the cards it was keeping */
    stopGlide(false);
    var sc = scrollerFor(target), T0 = performance.now(), raf = 0, landed = false, seg = null, gap = null;
    var g = gliding = { held: held.filter(function (o) { return !o.contains(target); }), stop: stop };
    function ease(p) { return (1 - Math.cos(Math.PI * p)) / 2; }   /* eased in and out, moving from the first frame */
    function move(dy) {
      if (Math.abs(dy) < 0.5) return;
      var prev = sc.style.scrollBehavior;
      sc.style.scrollBehavior = 'auto';
      sc.scrollTop += dy;
      sc.style.scrollBehavior = prev || '';
    }
    function left() {                                     /* what is left to move, as far as the column can scroll */
      var d = aim(sc), max = sc.scrollHeight - sc.clientHeight;
      return Math.max(-sc.scrollTop, Math.min(max - sc.scrollTop, d));
    }
    function from(now, d) { seg = Math.abs(d) < 1 ? null : { at: now, e: 0, d: 400 + Math.min(200, Math.abs(d) / 8), p: 0 }; }
    /* the time a frame moves on by: at most 50 ms, so a frame that comes late (the page busy drawing a picture) moves the
       column no further than a short one would; the glide waits for the page and never jumps to catch up */
    function tick(o, now) { o.e += Math.max(0, Math.min(now - o.at, 50)); o.at = now; return o.e; }
    function settle() {                                   /* the cards kept open close; the target stays where it is */
      var open = g.held.filter(function (o) { return o.classList.contains('is-open'); });   /* drawn again or not: ours to close */
      g.held = [];
      if (!open.length) return;
      var y = target.isConnected ? target.getBoundingClientRect().top : null;
      open.forEach(function (o) { o.__open(false, true, true); });
      if (y == null) return;
      move(target.getBoundingClientRect().top - y);
      /* the column reached its top (or its end) and could not take it all up: the rest of the room the closed card leaves
         stays for now, as an empty space in the closed card nearest the target on that side, and closes on the curve */
      var r = y - target.getBoundingClientRect().top, side = r > 0 ? 4 : 2;
      var by = open.filter(function (o) { return o.isConnected && (o.compareDocumentPosition(target) & side); });
      if (Math.abs(r) < 1 || !by.length) return;
      by.sort(function (a, b) { return a.compareDocumentPosition(b) & 4 ? -1 : 1; });
      var el = document.createElement('div');
      el.className = 'xcard__gap'; el.setAttribute('aria-hidden', 'true'); el.style.height = Math.abs(r) + 'px';
      (r > 0 ? by[by.length - 1] : by[0]).appendChild(el);
      if (r > 0) el.style.height = Math.max(0, Math.abs(r) + y - target.getBoundingClientRect().top) + 'px';
      else move(target.getBoundingClientRect().top - y);
      gap = { el: el, h: parseFloat(el.style.height), at: null, e: 0 };
    }
    /* the reader scrolls: a wheel or a touch on the column, a press on it or its scroll bar, a key */
    var src = sc === document.scrollingElement || sc === document.documentElement ? window : sc;
    var BY = [[src, 'wheel'], [src, 'touchstart'], [src, 'pointerdown'], [window, 'keydown']];
    function took() { stop(true); }
    BY.forEach(function (b) { b[0].addEventListener(b[1], took, { passive: true }); });
    function stop(settleNow) {
      if (gliding !== g) return;
      gliding = null;
      cancelAnimationFrame(raf);
      BY.forEach(function (b) { b[0].removeEventListener(b[1], took, { passive: true }); });
      if (settleNow) settle();
      if (gap) { gap.el.remove(); gap = null; }
    }
    var last = target.getBoundingClientRect().top;
    from(T0, left());
    function frame(now) {
      if (!target.isConnected) return stop(true);       /* the panel was drawn again: the cards kept open still close */
      move(target.getBoundingClientRect().top - last);
      if (seg) {
        var d = left(), p = Math.min(1, tick(seg, now) / seg.d);
        move(p >= 1 ? d : d * (1 - (1 - ease(p)) / (1 - ease(seg.p))));
        seg.p = p;
        if (p >= 1) seg = null;
      } else if (landed) from(now, left());               /* its place moved (the card grew): glide there too */
      if (!seg && !landed) { landed = true; settle(); }
      if (gap) {
        if (gap.at == null) gap.at = now;
        var q = Math.min(1, tick(gap, now) / 350);
        gap.el.style.height = gap.h * (1 - ease(q)) + 'px';
        if (q >= 1) { gap.el.remove(); gap = null; }
      }
      last = target.getBoundingClientRect().top;
      if (seg || gap || now - T0 < 1600) raf = requestAnimationFrame(frame); else stop(true);
    }
    raf = requestAnimationFrame(frame);
  }
  /* The panel drawn again because the records arrived (work from another computer), not because the pupil moved: the
     pupil stays where they were reading. Until 25 Nov 2026 the arrival threw them back to the top of the station (Daniel). */
  function keepPlace(paint) {
    var sc = panelScroller(), top = sc ? sc.scrollTop : 0, y = window.scrollY;
    paint();
    if (sc) { var prev = sc.style.scrollBehavior; sc.style.scrollBehavior = 'auto'; sc.scrollTop = top; sc.style.scrollBehavior = prev || ''; }
    window.scrollTo(0, y);
  }
  function panelScroller() {
    var inner = document.getElementById('panelInner');
    return inner ? scrollerFor(inner) : (document.scrollingElement || document.documentElement);
  }
  function topOf(sc) {
    return sc === document.scrollingElement || sc === document.documentElement
      ? 0 : sc.getBoundingClientRect().top;
  }
  /* The tab bar sticks to the top of that same box, so the first line a reader can actually
     read starts below it, not at the box's top edge. */
  function stickyInset(sc) {
    /* on a phone the plate is pinned above the notes, so the first readable line starts under it */
    var inset = 0, plate = document.querySelector('.bodycol');
    if (plate && sc.contains(plate) && window.getComputedStyle(plate).position === 'sticky') inset += Math.round(plate.getBoundingClientRect().height);
    var tabs = document.querySelector('#panelInner .tabs');
    if (!tabs || window.getComputedStyle(tabs).position !== 'sticky') return inset;
    var tr = tabs.getBoundingClientRect();
    return inset + (tr.height && tr.top <= topOf(sc) + tr.height + 2 ? Math.round(tr.height) : 0);
  }
  /* A word can send a reader into a section that is folded shut — the "optimum pH" line lives
     inside a closed <details>, and scrolling to something behind a shut disclosure scrolls to
     nothing the reader can see. Open the way in first. */
  function revealAncestors(target) {
    for (var n = target.parentNode; n && n.nodeType === 1; n = n.parentNode) {
      if (n.tagName === 'DETAILS' && !n.open) n.open = true;
    }
  }
  function placeBlock(target, smooth, gap) {
    revealAncestors(target);
    var sc = scrollerFor(target);
    var inset = stickyInset(sc) + (gap == null ? 14 : gap);
    var prev = sc.style.scrollBehavior;
    sc.style.scrollBehavior = smooth ? 'smooth' : 'auto';
    sc.scrollTop += (target.getBoundingClientRect().top - topOf(sc)) - inset;
    sc.style.scrollBehavior = prev || '';
  }
  /* Re-place on the next frame and again shortly after. This lab is full of figures, and one
     of them finishing its layout above the target pushes the paragraph down the page — on a
     laptop that left the word you followed more than two screens below the fold. */
  function landOn(target, smooth, held) {
    /* a reader's press (smooth), with no Reduce motion: the column glides there (glide, below); held: the cards it closes
       when it arrives (glideOpen) */
    if (smooth && !stillMotion()) {
      revealAncestors(target);
      glide(target, function (sc) { return target.getBoundingClientRect().top - (topOf(sc) + stickyInset(sc) + 14); }, held);
      return;
    }
    stopGlide(true);
    placeBlock(target, false);
    requestAnimationFrame(function () { placeBlock(target, false); });
    setTimeout(function () { placeBlock(target, false); }, 160);
    /* A widget or a photograph above the target keeps growing after the first scroll — a station
       whose animation is still building can push the sentence a page and a half down. So keep
       re-placing while the page above is still changing height, for up to a second and a half, and
       stop the moment the reader scrolls for themselves. */
    var h0 = -1, mine = -1, t0 = Date.now(), tries = 0;
    (function again() {
      setTimeout(function () {
        if (!target.isConnected) return;
        var sc = scrollerFor(target);                            /* re-asked each time: it can change */
        if (mine >= 0 && Math.abs(sc.scrollTop - mine) > 2) return;   /* the reader has taken over */
        if (sc.scrollHeight !== h0) { h0 = sc.scrollHeight; placeBlock(target, false); }
        mine = sc.scrollTop;
        if (++tries < 14 && Date.now() - t0 < 1600) again();
      }, 110);
    })();
  }
  function toStationTop() { var sc = panelScroller(); if (sc) sc.scrollTop = 0; }

  /* the card that holds an element (or the card itself), opened if it is shut; returns it, or null */
  function openCardOf(el) {
    var c = el ? (el.__open ? el : (el.closest ? el.closest('.xcard') : null)) : null;
    if (c && c.__open && !c.classList.contains('is-open')) c.__open(true);
    return c;
  }

  /* ---------- the view on the plate that a sentence's card shows ----------
     Each view in js/data/zoom.js is brought on at a sentence (`at`, its place in the master). A card shows the view
     brought on at its own sentence. A sentence of What you need to know with no view of its own shows the last view
     before it there: the one the plate showed while it was read, when the plate followed the scroll. A sentence in the
     card below ("Not in the syllabus for 2026–2029") with no view of its own shows the view of the sentence it was taken
     from (`near`), else the station's first view. Returns the view's place in the station's list (0: its first). */
  function offAt(st, i) {
    var b = ((st.learn || {}).exam || [])[i];
    return !!((st.past && st.past.exam && st.past.exam[i] != null) || (b && typeof b === 'object' && b.ext));
  }
  function viewFor(st, i, seen) {
    var ats = window.Zoom && window.Zoom.ats ? window.Zoom.ats(st.id) : [];
    if (!ats.length) return 0;
    var own = ats.lastIndexOf(i);
    if (own > -1) return own;
    var b = ((st.learn || {}).exam || [])[i];
    if (offAt(st, i)) {
      seen = seen || {}; seen[i] = 1;
      return b && typeof b === 'object' && b.near != null && !seen[b.near] ? viewFor(st, b.near, seen) : 0;
    }
    var j = 0;
    ats.forEach(function (a, k) { if (a <= i && !offAt(st, a)) j = k; });
    return j;
  }

  /* ---------- a sentence as a card ----------
     The heading is a button; the words under it open on a press, one card at a time in the station. Opening one shows
     its view on the plate (viewFor, Zoom.show: the camera, the fade and the preloading are the plate's own); closing it
     gives the station's first view back. On a phone the plate is a strip pinned above the notes: a card whose sentence
     brings its own view opens the strip for it, as the Plants Lab's drawings do (PlateFold.lend); a card holding its own
     photograph, drawing or film, and no view of its own, folds the strip away while it is open (PlateFold.auto, Daniel,
     9 Nov 2026: "Yes, fold it"). The Classification Lab's makeCard. */
  function makeCard(li, head, st, i) {
    var body = document.createElement('div');
    body.className = 'xcard__b';
    while (li.firstChild) body.appendChild(li.firstChild);
    var btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'xcard__h'; btn.setAttribute('aria-expanded', 'false');
    btn.innerHTML = '<span class="xcard__t">' + esc(head) + '</span><span class="xcard__a" aria-hidden="true"></span>';
    li.classList.add('xcard');
    li.appendChild(btn); li.appendChild(body);
    body.hidden = true;
    li.__body = body;
    /* later (9 Dec 2026): one half of a glide (glideOpen). Opening, the cards open now stay open until the column has
       glided here; closing when it has, the picture strip stays as the card that opened set it */
    li.__open = function (on, fromPicture, later) {
      if (on && !later) Array.prototype.forEach.call(document.querySelectorAll('#panelInner .xcard.is-open'), function (o) { if (o !== li && o.__open) o.__open(false, true); });
      li.classList.toggle('is-open', !!on);
      body.hidden = !on;
      btn.setAttribute('aria-expanded', on ? 'true' : 'false');
      var j = on ? viewFor(st, i) : 0, own = !!on && j > 0 && (window.Zoom && window.Zoom.ats ? window.Zoom.ats(st.id) : []).lastIndexOf(i) === j;
      if (window.PlateFold && (on || !later)) {
        if (window.PlateFold.lend) window.PlateFold.lend(own);
        if (window.PlateFold.auto && (!on || !fromPicture)) window.PlateFold.auto(!!on && !own && !!body.querySelector('.media, figure, video'));
      }
      /* an animated drawing starts from its beginning when its card opens, and stands still on its first frame when shut */
      Array.prototype.forEach.call(body.querySelectorAll('[data-fig]'), function (f) { if (f.__shown) f.__shown(!!on); });
      if (!on) Array.prototype.forEach.call(body.querySelectorAll('video'), function (v) { try { v.pause(); } catch (e) {} });
      if (on) hintScrollers(body);       /* a drawing wider than a phone: centred, its labels listed (measurable only now) */
      if (fromPicture) return;
      if (window.Zoom && window.Zoom.show) window.Zoom.show(j);
    };
    btn.addEventListener('click', function () {
      if (li.classList.contains('is-open')) { li.__open(false); return; }
      showWhole(li, true, glideOpen(li));                 /* the card open above stays open until the column has glided here */
    });
  }

  /* Plurals and forms English refuses to make regularly, and which this lab uses constantly. */
  var SAME_WORD = { villi: 'villus', microvilli: 'villus', lacteals: 'lacteal', enzymes: 'enzyme',
    catalysts: 'catalyst', capillaries: 'capillary', enterocytes: 'enterocyte', proteases: 'protease',
    carbohydrases: 'carbohydrase', nutrients: 'nutrient', faeces: 'faecal', denatures: 'denatured',
    denature: 'denatured', emulsifies: 'emulsification', emulsify: 'emulsification',
    emulsifying: 'emulsification', churns: 'churning', egested: 'egestion', undigested: 'digested',
    incisors: 'incisor', canines: 'canine', premolars: 'premolar', molars: 'molar',
    peristaltic: 'peristalsis', assimilated: 'assimilation', goblet: 'goblet cell' };

  /* An element's words, with a space at every child boundary. Read straight off textContent,
     the letter a chip prints in its own <i> glues itself to the first word — "Cchyme" — and a
     whole-word search then fails on a word that is plainly there. */
  function wordsOf(el) {
    var out = '', w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null, false), n;
    /* a card's heading is not its sentence: a word followed here lands where it did before the cards (9 Nov 2026) */
    while ((n = w.nextNode())) if (!(n.parentNode && n.parentNode.closest && n.parentNode.closest('.xcard__h'))) out += ' ' + n.nodeValue;
    return out.replace(/\s+/g, ' ').trim();
  }

  /* Landing at the top of a long station and being told to go and find the
     word yourself is no better than not linking at all. Find where the term
     is actually explained, put it at the top of the screen, and flash it. */
  function focusOnTerm(term, cameFrom) {
    var low = String(term).toLowerCase().trim();
    var esc2 = function (t) { return t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); };
    var whole = function (t) { return new RegExp('(?<![A-Za-z0-9-])' + esc2(t) + '(?![A-Za-z0-9-])', 'i'); };
    var starts = function (t) { return new RegExp('(?<![A-Za-z0-9-])' + esc2(t), 'i'); };

    /* Tried in order, most exact first. The word a reader clicks is often not the form the
       destination uses: they click "denatures" and the station says "denatured",
       "carbohydrases" and it says "carbohydrase", "nutrients" and it says "nutrient". */
    var tries = [whole(low)];
    if (SAME_WORD[low]) tries.push(whole(SAME_WORD[low]));
    var trimmed = low.replace(/(ies|es|ing|ed|al|ic|um|s|y)$/, '');
    if (trimmed.length >= 4 && trimmed !== low) tries.push(starts(trimmed));
    if (low.length >= 7) tries.push(starts(low.slice(0, 6)));
    if (/ /.test(low)) tries.push(whole(low.split(' ')[0]));

    /* Where to look, best first: the keyword card that defines it, then the lines a student
       reads, then a caption, then anything else on the station that names it. */
    var ORDER = [
      ['#panelInner .kw', function (el) { return el.querySelector('dt') || el; }],
      ['#panelInner .exam-list > li', null],
      ['#panelInner .media__cap, #panelInner .later__list li', null],
      ['#panelInner li', null],
      ['#panelInner .st-sub, #panelInner .card p, #panelInner .fineprint, #panelInner p', null],
      ['#panelInner td, #panelInner th', null]
    ];
    function firstIn(sel, re, pick) {
      var els = document.querySelectorAll(sel);
      for (var i = 0; i < els.length; i++) {
        var probe = pick ? pick(els[i]) : els[i];
        if (probe && re.test(wordsOf(probe))) return els[i];
      }
      return null;
    }
    var target = null, t, k;
    for (t = 0; t < tries.length && !target; t++)
      for (k = 0; k < ORDER.length && !target; k++) target = firstIn(ORDER[k][0], tries[t], ORDER[k][1]);
    /* a table cell is not a paragraph: take the whole table, so the headings come with it */
    if (target && /^(TD|TH)$/.test(target.tagName)) target = target.closest('table') || target;

    if (!target) {
      /* nothing on this station names it. Start the reader at the beginning rather than
         leaving them wherever the previous scroll happened to be. */
      toStationTop();
      if (cameFrom && S[cameFrom]) showBackChip(cameFrom, term);
      return;
    }
    /* the line found may be inside a sentence's card: open it, or the page would land on words nobody can see
       (the Circulation Lab's audit, 8 Nov 2026) */
    openCardOf(target);
    /* arriving from another station: there is nothing to animate from, so land instantly */
    landOn(target, cameFrom == null);

    target.classList.add('flash');
    setTimeout(function () { target.classList.remove('flash'); }, 2800);

    if (cameFrom && S[cameFrom]) showBackChip(cameFrom, term);
  }

  /* a way back, so following a link is not a one-way trip */
  var backChip = null;
  /* Following a word takes the reader somewhere else in a long page. Coming back to the top
     of the station they left is not coming back — the sentence they were reading is gone.
     The exact place is noted before the jump and restored with it. */
  var whereWeWere = null;
  /* Put a scroller exactly where it was, with no animation: coming back is not a journey. */
  function jumpTo(el, top) {
    var prev = el.style.scrollBehavior;
    el.style.scrollBehavior = 'auto';
    el.scrollTop = top;
    el.style.scrollBehavior = prev || '';
  }
  /* and which card they had open (its place among the station's cards, which a repaint keeps): the way back opens it
     again, or "← back" would return to a page of closed cards (the Circulation Lab's audit) */
  function markWhereWeAre() {
    var sc = panelScroller(), cards = document.querySelectorAll('#panelInner .xcard'), was = document.querySelector('#panelInner .xcard.is-open');
    whereWeWere = { id: current, top: sc ? sc.scrollTop : 0, tab: tab, card: was ? Array.prototype.indexOf.call(cards, was) : -1 };
  }
  function goBackToMark(id) {
    var w = whereWeWere && whereWeWere.id === id ? whereWeWere : null;
    open(id);
    if (!w) return;
    if (w.card > -1) openCardOf(document.querySelectorAll('#panelInner .xcard')[w.card]);
    /* after paintPanel has laid the station out again */
    requestAnimationFrame(function () {
      requestAnimationFrame(function () { var sc = panelScroller(); if (sc) jumpTo(sc, w.top); });
    });
  }

  function showBackChip(id, term) {
    if (backChip) backChip.remove();
    var b = document.createElement('button');
    b.className = 'backchip';
    b.innerHTML = '← back to ' + esc(S[id].name);
    b.title = 'You followed "' + term + '" from here';
    b.addEventListener('click', function () { b.remove(); backChip = null; goBackToMark(id); });
    document.getElementById('panel').appendChild(b);
    backChip = b;
    setTimeout(function () { if (backChip === b) { b.classList.add('is-fading'); } }, 9000);
    setTimeout(function () { if (backChip === b) { b.remove(); backChip = null; } }, 11000);
  }

  /* ---------- guided tour ---------- */
  function tourBtn() { return document.getElementById('tJourney'); }
  function tourLabel() { return tourBtn().querySelector('.tool__txt'); }
  /* The tour is the five processes of nutrition, as five animated scenes on the plate
     (js/tour.js). The food stays inside the canal; the liver is only ever reached by
     absorbed nutrients in the blood. */
  function tourOff() {
    var b = tourBtn(); if (!b) return;
    b.dataset.running = '';
    b.setAttribute('aria-pressed', 'false');
    tourLabel().textContent = 'Follow the food';
  }
  function stopTourUI(land) {
    var b = tourBtn();
    if (!b || b.dataset.running !== '1') return;
    tourOff();
    if (window.Tour) window.Tour.stop(land ? { reopen:true } : null);
  }
  function startTour() {
    var b = tourBtn();
    b.dataset.running = '1';
    b.setAttribute('aria-pressed', 'true');
    tourLabel().textContent = 'Stop the tour';
    if (window.Tour) window.Tour.start(open, tourOff);
  }



  /* ---------- whose work this is, and saving it ----------
     The lab is public and stays public: anyone may work through it. Signing in with the school
     Google account is what lets the work be recorded, so Dr Mompel's spreadsheet holds his own
     students and nobody else's. There is nothing to hand in: signed in, the work is sent to the
     records on its own — two minutes after the last check, and at once when the lab is finished
     or the page is left. Work done signed out stays in this browser and goes the moment they
     sign in. The records only ever grow: a save can never take a right answer away.

     One sign-in for the whole site, kept by js/signin.js (shared, from labs-shared/): a student
     who signed in on the Biology Hub or in another lab is already known here, and signing in
     here signs them in there. It is remembered after Google's hour is up — `signIn` is who, and
     haveToken() says whether their token is still good — and renewed without a click when
     Google allows, so a student is not asked again every hour. */
  var SI = window.SignIn || null;
  var CID = (window.LAB_CONFIG || {}).googleClientId || '';
  var signIn = SI ? SI.who() : null;
  var LAB_ID = 'digestion-lab';
  /* ---------- a shared computer ----------
     This browser's work belongs to the account it was last saved for. Another account signing in must not have
     it pushed into THEIR record — it is safe in its owner's already — so it leaves this browser first. Work done
     signed out, before anybody signed in here, has no owner yet and goes to the first account that signs in
     (as ever). "Clear this computer", in the save window, empties the browser by hand. (Review, 27 Sep 2026:
     Reset used to be the only way to clear a shared computer, and Reset now keeps the record.)
     It is safe in its owner's record only if every answer reached it. UNSENT_KEY says whether some has not:
     every change sets it (queueSave), and a save the records took, with nothing left waiting, clears it
     (flushSave), so the message the next account sees is true either way. And signing out sends what is still
     waiting first, while that account's sign-in still works (onSignIn). The same as the Bio English Lab (30 Sep 2026). */
  var OWNER_KEY = LAB_ID + '.owner', UNSENT_KEY = LAB_ID + '.unsent';
  function markUnsent(on) { try { if (on) localStorage.setItem(UNSENT_KEY, '1'); else localStorage.removeItem(UNSENT_KEY); } catch (e) {} }
  function unsentHere() { try { return !!localStorage.getItem(UNSENT_KEY); } catch (e) { return true; } }
  function clearHere() {
    progress = {}; markUnsent(false); forgetAnswers();
    /* their whole-lab resets go with their work; and "Saved ✓ hh:mm" was theirs, not the next pupil's (7 Oct 2026) */
    if (window.LabSync && window.LabSync.clearResets) window.LabSync.clearResets(LAB_ID);
    else { try { localStorage.removeItem(LAB_ID + '.resets'); } catch (e) {} }
    savedAt = null;
    try { localStorage.removeItem('digestion-lab.v2'); } catch (e) {}
    if (window.Anatomy) { window.Anatomy.state.done = {}; var bsvg = document.getElementById('bodySvg');
      if (bsvg) window.Anatomy.render(bsvg); if (window.Zoom) window.Zoom.refresh(); }
    paintHeader(); paintRail(); paintPanel();
  }
  /* the page drawn again for the work it now holds (the body diagram too) */
  function repaintAfterClaim() {
    if (window.Anatomy) { window.Anatomy.state.done = {};
      ORDER.forEach(function (id) { var sc = stationScore(id); if (sc.total && sc.best === sc.total) window.Anatomy.state.done[id] = true; });
      var bsvg = document.getElementById('bodySvg'); if (bsvg) window.Anatomy.render(bsvg); if (window.Zoom) window.Zoom.refresh(); }
    paintHeader(); paintRail(); paintPanel();
  }
  /* Whose work THIS page holds in memory: the stored owner it was loaded with, then each pupil it is claimed for; a
     sign-out never clears it. Two tabs of a lab share the stored owner, so another tab that had already claimed this
     browser for the next pupil hid the last pupil's work still in this page's memory, and it went to the next pupil's
     record (the sign-in audit, 7 Oct 2026). */
  var pageOwner = '';
  try { pageOwner = localStorage.getItem(OWNER_KEY) || ''; } catch (e) {}
  function claimFor(email) {
    var was = '';
    try { was = localStorage.getItem(OWNER_KEY) || ''; } catch (e) {}
    if (email && pageOwner && pageOwner !== email && was === email) {
      /* another tab has claimed this browser for them already, and keeps their copy here: this page takes that copy and
         lets the last pupil's go (it is in their record, or waits in their own tab) */
      progress = load(); reconcile(); savedAt = null; savePending = false; markUnsent(false); pageOwner = email;
      repaintAfterClaim();
      return;
    }
    if (email) pageOwner = email;
    if (was && email && was !== email) {
      var unsent = unsentHere() || !!savePending || !!saving;
      clearHere();
      if (unsent) toast('This computer had another student\u2019s work, and some of it may not have been saved to their record. It has been removed from this computer, and none of it was added to yours.', 10000);
      else toast('This computer had another student\u2019s work. It stays in their record; it was not added to yours.');
    }
    try { if (email) localStorage.setItem(OWNER_KEY, email); } catch (e) {}
  }
  function mountSignIn(el) {
    return !!(CID && SI && SI.button(el, CID, { theme:'outline', size:'large', text:'signin_with', width: 260, locale:'en-GB' }));
  }
  /* "not you?" signs out everywhere on the site: the hub, every lab (an expired sign-in is renewed in place: fillSaveDialog) */
  function signOut() {
    if (savePending && !saving && canSend()) flushSave();   /* what waits goes first, while its sign-in or pass still works */
    if (SI) SI.out(); else { signIn = null; paintSaveChip(); fillSaveDialog(); }
  }
  /* The sign-in changed — in this page, or in another tab of the site. A sign-in that was not
     there before brings their records back, then sends what was done here. */
  function onSignIn(v) {
    var was = signIn && signIn.email;
    /* signed out (here, or in another tab of the site), or another account signed in: what is still waiting
       goes first, with the sign-in it belongs to, while that still works. Once it is gone it cannot be sent. */
    if (was && (!v || v.email !== was) && savePending && !saving && haveToken()) flushSave();
    /* the same pupil with a new sign-in (Google's button pressed again, a renewal, the hub in another tab): what could not
       be sent while the old one had expired goes now, the records first (6 Oct 2026; before, only another account did) */
    var again = !!v && v.email === was && SI.fresh(v) && (saveWhy === 'stale' || savePending || unsentHere());
    signIn = v;
    if (v && SI.fresh(v) && saveWhy === 'stale') saveWhy = '';
    paintSaveChip();
    var dlg = document.getElementById('subDlg');
    if (dlg && !dlg.hidden) fillSaveDialog();
    if (v && SI.fresh(v) && v.email !== was) { claimFor(v.email); pullThenPush(); }
    else if (again) pullThenPush();
  }
  if (SI) SI.on(onSignIn);

  function snapshotNow() {
    return (window.LabSync && window.LabSync.snapshot)
      ? window.LabSync.snapshot(progress, S, ORDER, stationSig) : '';
  }
  function syncEnabled() { return !!((window.LAB_CONFIG || {}).submitUrl && window.LabSync); }
  function haveToken() { return !!(SI && SI.fresh(signIn)); }
  /* The labs script's own pass (6 Oct 2026; js/signin.js): after Google's hour it still carries this pupil's saves and their
     own records. Only ever the pass made for the account signed in HERE, so another account's never goes with this work. */
  function passFor(v) { var p = SI && SI.pass ? SI.pass() : null; return (p && v && p.email === v.email) ? p.pass : ''; }
  function canSend() { return haveToken() || !!passFor(signIn); }

  /* ---------- bringing work back ----------
     What the records hold for this lab, folded in. js/sync.js only ever adds: a question right
     on either machine stays right. */
  function applySnap(mine, quiet) {
    if (!mine) return;
    var L = window.LabSync;
    /* this go first (it may move a station on to a newer go), then the first go and the best */
    var here = mine.here != null ? mine.here : mine.snap;      /* `here`: this go, from a script that knows goes */
    var res = here ? L.merge(progress, here, S, stationSig) : { added: 0, stations: 0, skipped: [], newer: 0 };
    var more = (mine.first && L.mergeFirst ? L.mergeFirst(progress, mine.first, S, stationSig) : 0) +
               (mine.best && L.mergeBest ? L.mergeBest(progress, mine.best, S, stationSig) : 0) +
               /* every round and its checks (7 Oct 2026): after merge(), which moves a station on to the records' round */
               (mine.rounds && L.mergeRounds ? L.mergeRounds(progress, mine.rounds, S, stationSig) : 0);
    if (mine.resets && L.resets) L.resets(LAB_ID, false, mine.resets);
    if (res.added || res.newer || more) { save(); reconcile(); paintHeader(); paintRail(); keepPlace(paintPanel); refreshTabCount(); }
    if (!quiet || res.added || res.newer) toast(L.say(res));
  }
  function pull(then) {
    if (!syncEnabled() || !canSend()) { if (then) then(); return; }
    /* an answer for a pupil who is no longer the one signed in here is dropped, and nothing goes on from it: another account
       signing in while it was on its way must never have the first one's records (audit, 6 Oct 2026) */
    var asked = signIn.email, still = function () { return !!signIn && signIn.email === asked; };
    fetch((window.LAB_CONFIG || {}).submitUrl, {
      method:'POST', mode:'cors', headers:{ 'Content-Type':'text/plain;charset=utf-8' },
      body: JSON.stringify({ action:'progress', token: signIn.token, pass: passFor(signIn) })
    })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        if (!still()) return;
        var mine = j && j.ok && j.labs && j.labs[LAB_ID]; applySnap(mine, true);
        /* and their homework here, which the same answer carries (a script from before sends none) */
        if (window.LabHomework) window.LabHomework.take(j && j.ok ? j.homework : null, signIn && signIn.email);
        /* the teacher's accommodation for this pupil (8 Oct 2026): help after a second wrong try (engine.js LabHelp) */
        if (window.LabHelp) window.LabHelp.set(!!(j && j.ok && j.acc), signIn && signIn.email);
      })
      .catch(function () {})
      .then(function () { if (then && still()) then(); });
  }
  /* Signed in: their records first, so nothing here is older than what is there; then whatever
     this browser has that the records do not. */
  function pullThenPush() { pull(function () { queueSave(true); }); }
  /* Homework set for this pupil in this lab (Daniel, 29 Sep 2026): its stations coloured on the row, and a note once a
     day with what is still to do. Scored by the teacher's rule; the shared code is labs-shared/engine/homework.js. */
  if (window.LabHomework) window.LabHomework.init({ lab: LAB_ID,
    score: function (id) { var s = stationScore(id); return { done: s.best, total: s.total }; },
    name: function (id) { return S[id] ? S[id].name : ''; },
    open: function (id) { open(id); },
    repaint: function () { paintRail(); },
    /* the rule of 4 Dec 2026 (homework.js: a station is done at 80% right at the first try of a round): the round on the
       page of a station, its number and its letters; and "send the work now", asked the moment a round's last question
       is answered, so the labs script's clock notes the end of the round at once */
    round: function (id) { var st = S[id], rec = progress[id];
      if (!st || !rec || !window.LabSync) return null;
      return { go: window.LabSync.goOf(rec), l: window.LabSync.records(rec, (st.activities || []).length).here }; },
    save: function () { queueSave(true); } });
  if (SI && SI.passFrom && syncEnabled()) SI.passFrom((window.LAB_CONFIG || {}).submitUrl);   /* the script's pass, when it is due */
  if (signIn && syncEnabled()) {
    claimFor(signIn.email);
    if (canSend()) pullThenPush();
    /* opened on an expired sign-in that Google will not renew without a click: the chip says "Sign in again" at once, never
       "Saves as you go", because nothing can be sent until the pupil does (6 Oct 2026) */
    else if (SI && CID) SI.renew(CID, function (v) {
      /* only ever the same pupil's renewal (audit, 6 Oct 2026), and "Sign in again" only when nothing can be sent */
      if (v && (!signIn || v.email === signIn.email)) { signIn = v; pullThenPush(); }
      else if (signIn && !canSend()) { saveWhy = 'stale'; paintSaveChip(); }
    });
  }

  /* ---------- saving on its own ----------
     Two minutes after the last check, one save carries everything since. Forty students on one
     script is comfortable at that pace; a save that finds the records busy simply goes again a
     minute later, and nothing is lost meanwhile because this browser keeps its own copy. */
  var SAVE_AFTER = 120000, RETRY_AFTER = 60000;
  var saveTimer = null, savePending = false, saving = false, savedAt = null, saveWhy = '', lastSent = '', lastScore = -1, askedAgain = false;
  function queueSave(now) {
    markUnsent(true);                        /* until a save the records take: see flushSave */
    if (!syncEnabled()) return;
    savePending = true;
    paintSaveChip();
    if (now) { clearTimeout(saveTimer); saveTimer = null; flushSave(); return; }
    if (!saveTimer) saveTimer = setTimeout(function () { saveTimer = null; flushSave(); }, SAVE_AFTER);
  }
  function retryLater() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () { saveTimer = null; flushSave(); }, RETRY_AFTER);
  }
  function payloadNow() {
    var t = totals(), perStation = {};
    /* each station as the record keeps it: best ever, and every check of every go (this browser's and the records') */
    ORDER.forEach(function (id) {
      var s = stationScore(id);
      perStation[id] = s.best + '/' + s.total + (s.checks ? ' in ' + s.checks : '');
    });
    var name = signIn ? signIn.name : '';
    return { app: LAB_ID, token: signIn ? signIn.token : '', pass: passFor(signIn), name: name, form: '',
             score: t.done, total: t.total, complete: t.done === t.total,
             checks: t.checks, firstTime: t.first1, tried: t.tried,
             from: t.from ? new Date(t.from).toISOString() : '', stations: perStation,
             snap: snapshotNow(),
             first: window.LabSync && window.LabSync.firstSnapshot ? window.LabSync.firstSnapshot(progress, S, ORDER, stationSig) : '',
             best: window.LabSync && window.LabSync.bestSnapshot ? window.LabSync.bestSnapshot(progress, S, ORDER, stationSig) : '',
             /* every round of every station, small, with its checks at each question; and how often the whole lab was reset */
             rounds: window.LabSync && window.LabSync.roundsSnapshot ? window.LabSync.roundsSnapshot(progress, S, ORDER, stationSig) : '',
             resets: window.LabSync && window.LabSync.resets ? window.LabSync.resets(LAB_ID) : 0,
             at: new Date().toISOString() };
  }
  /* What a save says, for telling whether the records have it already: a check changes the rounds even when no letter moves
     (up to 35 checks at one question in a round: one character holds no more, and the count past it travels with the
     station's total) */
  function sentKey(p) { return p.snap + '|' + (p.rounds || '') + '|' + (p.resets || 0); }
  /* What the records said when they would not keep it, as a state the chip can show. */
  function whyNot(reply) {
    var r = String(reply || '').trim();
    if (/^not recorded: sign-in is not set up/.test(r)) return 'setup';
    if (/^not recorded: not signed in/.test(r)) return 'stale';
    if (/^not recorded: not on this class list/.test(r)) return 'list';
    if (/^busy/.test(r)) return 'busy';
    if (/^rejected/.test(r)) return 'rejected';
    return 'other';
  }
  function renewThenSave() {
    if (askedAgain) { paintSaveChip(); return; }
    askedAgain = true; setTimeout(function () { askedAgain = false; }, 60000);
    SI.renew(CID, function (v) { if (v && (!signIn || v.email === signIn.email)) { signIn = v; saveWhy = ''; flushSave(); } else paintSaveChip(); });   /* the same pupil only */
  }
  function flushSave(leaving) {
    if (!savePending || !syncEnabled() || saving) return;
    if (!signIn) { saveWhy = 'signin'; paintSaveChip(); return; }          /* kept here until they sign in */
    if (!canSend()) { saveWhy = 'stale'; if (!leaving) renewThenSave(); else paintSaveChip(); return; }
    var payload = payloadNow();
    if (!payload.snap && !payload.score && !payload.checks) { savePending = false; saveWhy = ''; markUnsent(false); paintSaveChip(); return; }   /* nothing done yet: nothing to send */
    if (sentKey(payload) === lastSent && payload.score <= lastScore) { savePending = false; saveWhy = ''; markUnsent(false); paintSaveChip(); return; }   /* the records have it already */
    saving = true; savePending = false; saveWhy = ''; paintSaveChip();
    var opts = { method:'POST', mode:'cors', headers:{ 'Content-Type':'text/plain;charset=utf-8' }, body: JSON.stringify(payload) };
    if (leaving) opts.keepalive = true;
    fetch((window.LAB_CONFIG || {}).submitUrl, opts)
      .then(function (r) { return r.text(); })
      .then(function (reply) {
        saving = false;
        var r = String(reply || '').trim();
        if (/^recorded/.test(r)) {
          savedAt = new Date(); lastSent = sentKey(payload); lastScore = payload.score; saveWhy = '';
          try { localStorage.setItem(LAB_ID + '.submitted', JSON.stringify({ at: payload.at, sent: true, name: payload.name })); } catch (e) {}
          if (savePending) queueSave();          /* something changed while it was on its way */
          else markUnsent(false);                /* everything done here is in the records */
        } else {
          saveWhy = whyNot(r); savePending = true;
          if (saveWhy === 'stale' && payload.pass && SI && SI.dropPass) SI.dropPass(payload.pass);   /* the script refused that pass (🔑): sign in again */
          if (saveWhy === 'busy' || saveWhy === 'other') retryLater();
          else if (saveWhy === 'stale' && signIn) renewThenSave();   /* signed out since it left: nobody to renew */
        }
        paintSaveChip();
      })
      .catch(function () { saving = false; savePending = true; saveWhy = 'offline'; paintSaveChip(); retryLater(); });
  }
  addEventListener('pagehide', function () { if (savePending && !saving) flushSave(true); });
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden' && savePending && !saving) flushSave(true);
  });

  /* ---------- the chip in the header, and what opens from it ---------- */
  function hhmm(d) { return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2); }
  function paintSaveChip() {
    var b = document.getElementById('btnSubmit'); if (!b) return;
    if (!syncEnabled()) { b.hidden = true; return; }
    b.hidden = false;
    var cls = 'hbtn hbtn--save tip tip--right', text, tip;
    if (!signIn) { cls += ' is-off'; text = 'Sign in to save'; tip = 'Your work stays in this browser until you sign in with your school account. Sign in and it goes to Dr Mompel’s records — what you have done already, too.'; }
    else if (saving) { cls += ' is-busy'; text = 'Saving…'; tip = 'Sending your work to Dr Mompel’s records.'; }
    else if (saveWhy === 'list') { cls += ' is-no'; text = 'Not on the class list'; tip = 'The account you signed in with is not on Dr Mompel’s class list, so nothing is recorded for it. Your work stays in this browser.'; }
    else if (saveWhy === 'setup') { cls += ' is-no'; text = 'Not being collected'; tip = 'The records do not accept sign-ins yet. Your work stays in this browser.'; }
    else if (saveWhy === 'stale') { cls += ' is-no'; text = 'Sign in again'; tip = 'Your Google sign-in has expired (it lasts about an hour). Press here to sign in again. Nothing is lost: your work is sent after you sign in.'; }
    else if (saveWhy === 'offline') { cls += ' is-no'; text = 'Offline · will retry'; tip = 'Could not reach the records. Your work is kept here and sent again in a minute.'; }
    else if (saveWhy === 'rejected') { cls += ' is-no'; text = 'Not saved'; tip = 'The records would not accept this. Show your teacher.'; }
    else if (savePending) { cls += ' is-busy'; text = 'Saving…'; tip = 'Sent to Dr Mompel’s records within two minutes, and immediately when you finish or leave.'; }
    else if (savedAt) { cls += ' is-ok'; text = 'Saved ✓ ' + hhmm(savedAt); tip = 'In Dr Mompel’s records. Every check is sent automatically — you do not need to submit anything.'; }
    else { cls += ' is-ok'; text = 'Saves as you go'; tip = 'Signed in: every check is sent to Dr Mompel’s records automatically — you do not need to submit anything.'; }
    b.className = cls; b.textContent = text; b.setAttribute('data-tip', tip);
  }
  function openSaveDialog() {
    var dlg = document.getElementById('subDlg'); if (!dlg) return;
    fillSaveDialog();
    dlg.hidden = false;
    if (signIn && !canSend() && SI && CID) SI.renew(CID, function () {});
    document.getElementById('subClose').onclick = function () { dlg.hidden = true; };
    dlg.onclick = function (e) { if (e.target === dlg) dlg.hidden = true; };
  }
  function saveLine() {
    if (saving) return 'Saving…';
    if (saveWhy === 'list') return 'The account you signed in with (' + esc(signIn.email) + ') is not on the class list, so nothing is recorded for it. The list is matched on email address, not on name.';
    if (saveWhy === 'setup') return 'The records do not accept sign-ins yet, so nothing is recorded. Show your teacher this message.';
    if (saveWhy === 'offline') return 'Could not reach the records just now. Your work is kept here and sent again in a minute.';
    if (saveWhy === 'stale') return 'Your sign-in has expired. Sign in again and your work is sent.';
    if (saveWhy === 'rejected') return 'The records would not accept this. Show your teacher.';
    if (savePending) return 'What you have done since the last save is sent within two minutes.';
    if (savedAt) return 'Saved at ' + hhmm(savedAt) + '. Everything you have done here is in the records.';
    return 'Saves as you go.';
  }
  function fillSaveDialog() {
    var body = document.getElementById('subBody'), go = document.getElementById('subGo');
    if (!body || !go) return;
    var cfg = window.LAB_CONFIG || {}, t = totals();
    var sofar = '<p class="st-sub"><b>' + t.done + '</b> of <b>' + t.total + '</b> right so far, in <b>' + t.checks + '</b> check' + (t.checks === 1 ? '' : 's') + '.</p>';
    if (!cfg.googleClientId || !syncEnabled()) {
      body.innerHTML = sofar + '<p class="fineprint">This copy of the lab is not connected to a teacher’s records, so your work stays in this browser.</p>';
      go.style.display = 'none'; return;
    }
    if (signIn) {
      var stale = !canSend();
      /* an expired sign-in: Google's own button, here, for one press; the same pupil carries on and onSignIn sends what waits.
         Until 6 Oct 2026 "sign in again" signed the pupil out first, so it took two presses and a second look */
      body.innerHTML = sofar +
        '<div class="who">Saving as <b>' + esc(signIn.name) + '</b><button type="button" class="tourcard__link" id="subOut">not you?</button></div>' +
        (stale ? '<p class="submsg no">Your Google sign-in has expired: it lasts about an hour, and a lab takes longer than that. Sign in again below. Nothing is lost: your work is sent after you sign in.</p><div id="subWho" class="signinbox"></div>'
               : '<p class="submsg' + (saveWhy && saveWhy !== 'signin' ? ' no' : ' ok') + '">' + saveLine() + '</p>') +
        '<p class="fineprint">Every check is sent to Dr&nbsp;Mompel’s records automatically — within two minutes, and immediately when you finish or leave. You do not need to submit anything. If you are on his class list it is added to his records; if you are not — anyone in the world is welcome here — nothing is recorded anywhere.</p>';
      go.style.display = (savePending || saveWhy) && !stale ? '' : 'none'; go.textContent = 'Save now';
      go.onclick = function () { queueSave(true); fillSaveDialog(); };
      document.getElementById('subOut').onclick = signOut;
      if (stale && !mountSignIn(document.getElementById('subWho'))) {
        document.getElementById('subWho').innerHTML = '<p class="fineprint">Google sign-in could not load here — offline, or a school filter has blocked accounts.google.com. Your work stays in this browser; sign in later and it is sent then.</p>';
      }
      return;
    }
    body.innerHTML = sofar +
      '<p class="fineprint">Sign in with your school Google account and your work is sent to Dr&nbsp;Mompel’s records while you work — what you have done here already is sent too. The lab is open to everyone; signing in is only how a result reaches his records.</p>' +
      '<div id="subWho" class="signinbox"></div>' +
      (t.tried ? '<p class="fineprint">Not your work? <button type="button" class="tourcard__link" id="subClear">Clear this computer</button> \u2014 the answers kept in this browser are removed; nothing in anybody\u2019s record changes.</p>' : '');
    go.style.display = 'none';
    var clr = document.getElementById('subClear');
    if (clr) clr.onclick = function () {
      if (!confirm('Clear this computer?\n\nThe answers kept in this browser are removed. Nothing in anybody\u2019s record changes.')) return;
      clearHere();
      try { localStorage.removeItem(OWNER_KEY); } catch (e) {}
      fillSaveDialog();
      toast('Cleared. This computer keeps no answers now.');
    };
    if (!mountSignIn(document.getElementById('subWho'))) {
      document.getElementById('subWho').innerHTML = '<p class="fineprint">Google sign-in could not load here — offline, or a school filter has blocked accounts.google.com. Your work stays in this browser; sign in later and it is sent then.</p>';
    }
  }

  /* ---------- clicking a highlighted word ----------
     Some words open a small picture where you clicked; others take you to
     the station that explains them. Both are marked so you can tell which
     is which before you click. */
  var peekEl = null;
  function closePeek() { if (peekEl) { peekEl.remove(); peekEl = null; } }

  /* The card lives inside the scrolling panel and is positioned against it,
     so it stays put beside its word while the student scrolls. */
  function openPeek(el) {
    closePeek();
    var host = document.getElementById('panelInner');
    var src = el.getAttribute('data-peek'), note = el.getAttribute('data-note');
    var credit = el.getAttribute('data-credit');
    var p = document.createElement('div');
    p.className = 'peek';
    var art = '';
    if (src.slice(0, 4) === 'fig:') {
      /* Drawn rather than borrowed: a deficiency is a difference, and one
         photograph has nothing to be different from. */
      var f = window.Figures.get(src.slice(4));
      if (f) { art = '<div class="peek__fig">' + f.svg + '</div>'; p.className += ' has-fig'; }
    } else if (src) {
      var pw = Assets.size('photos/' + src);
      art = '<img src="' + Assets.url('photos/' + src) + '" alt=""' +
            (pw ? ' width="' + pw[0] + '" height="' + pw[1] + '"' : '') + '>';
    }
    p.innerHTML = art +
                  '<div class="peek__note">' + note +
                  (credit ? '<span class="peek__credit">' + credit + '</span>' : '') + '</div>' +
                  '<button class="peek__x" aria-label="Close">\u00D7</button>';
    host.appendChild(p);

    /* On a phone there is no room beside or above the word for a tall card:
       measured, it landed on top of the word it was opened from. So it becomes
       a sheet pinned to the bottom of the screen, and the word stays visible. */
    var sheet = window.innerWidth < 600;
    if (sheet) p.className += ' peek--sheet';

    /* Placing has to happen again once the picture has loaded: until then the
       card has no height, so "is there room below?" is answered against the
       wrong number and a tall card can end up hanging out of the panel. */
    function place() {
      var hr = host.getBoundingClientRect(), r = el.getBoundingClientRect();
      var w = p.offsetWidth, h = p.offsetHeight, pad = 8, gap = 8;
      var left = Math.min(Math.max(pad, (r.left - hr.left) + r.width / 2 - w / 2), host.clientWidth - w - pad);
      /* Room is measured against the window. The page is what scrolls, not
         #panel, so #panel's box says nothing about what the reader can see —
         measuring against it sent every card above its word and often off
         the top of the screen. */
      var below = window.innerHeight - r.bottom - gap - pad,
          above = r.top - gap - pad,
          room = Math.max(above, below), top;
      /* On a short window a tall card fits neither above nor below. Sliding it
         back on screen would then park it on top of the word the reader just
         clicked, so cap its height instead and let the card scroll: the word
         stays readable, which is the whole point of showing the card. */
      if (h > room) { p.style.maxHeight = room + 'px'; p.style.overflowY = 'auto'; h = p.offsetHeight; }
      else          { p.style.maxHeight = ''; p.style.overflowY = ''; }
      if (below >= h) top = (r.bottom - hr.top) + gap;                     /* under the word */
      else            top = (r.top - hr.top) - h - gap;                    /* over it instead */
      var vTop = hr.top + top;
      if (vTop + h > window.innerHeight - pad) { top -= (vTop + h) - (window.innerHeight - pad); vTop = hr.top + top; }
      if (vTop < pad) top += pad - vTop;
      p.style.left = left + 'px';
      p.style.top = top + 'px';
    }
    if (!sheet) place();
    var im = p.querySelector('img');
    if (im && !sheet) im.addEventListener('load', function () {
      /* and never draw a picture bigger than it actually is */
      if (im.naturalWidth && im.naturalWidth < im.clientWidth) {
        im.style.width = im.naturalWidth + 'px';
        im.style.margin = '0 auto';
      }
      place();
    });
    p.querySelector('.peek__x').addEventListener('click', closePeek);
    peekEl = p;
  }

  /* the word itself, never the category letter the chip prints beside it */
  function termOf(el) { return (el.getAttribute('data-word') || el.textContent).trim(); }

  /* down to this station's key-word card for a word (Daniel, 25 Oct 2026: the word "should then link to the flashcard at
     the bottom of it"): the card comes wholly into view and rings once; it stays unturned, so the reader says the
     definition first, as the card asks (the Cells Lab's toKeyCard) */
  function toKeyCard(term) {
    var c = document.querySelector('#panelInner [data-kwcard="' + String(term).replace(/"/g, '') + '"]');
    if (!c) return;
    showWhole(c, true);
    c.classList.remove('flash'); void c.offsetWidth; c.classList.add('flash');
    setTimeout(function () { c.classList.remove('flash'); }, 2800);
    try { c.focus({ preventScroll: true }); } catch (e) {}
  }

  function wireTermClicks(root) {
    root.addEventListener('click', function (e) {
      var t = e.target.closest('[data-peek],[data-jump],[data-gloss],[data-kw]');
      if (t) markWhereWeAre();
      if (!t) { closePeek(); return; }
      e.preventDefault();
      if (t.hasAttribute('data-peek')) openPeek(t);
      else if (t.hasAttribute('data-gloss')) { closePeek(); window.LabGlossary(t.getAttribute('data-gloss')); }
      else if (t.hasAttribute('data-kw')) { closePeek(); toKeyCard(t.getAttribute('data-kw')); }
      else { closePeek(); open(t.getAttribute('data-jump'), false, termOf(t), current); }
    });
    root.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      var t = e.target.closest('[data-peek],[data-jump],[data-gloss],[data-kw]');
      if (t) markWhereWeAre();
      if (!t) return;
      e.preventDefault();
      if (t.hasAttribute('data-peek')) openPeek(t);
      else if (t.hasAttribute('data-gloss')) window.LabGlossary(t.getAttribute('data-gloss'));
      else if (t.hasAttribute('data-kw')) toKeyCard(t.getAttribute('data-kw'));
      else open(t.getAttribute('data-jump'), false, termOf(t), current);
    });
  }

  /* ---------- toast ---------- */
  var toastT = null;
  function toast(msg, ms) {
    var t = document.getElementById('toast');
    t.style.pointerEvents = '';
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastT);
    toastT = setTimeout(function () { t.classList.remove('show'); }, ms || 2800);
  }

  /* Instant tooltips for the badges. A native title takes about a second to appear and never
     appears on a touch screen; these show on hover at once, on keyboard focus, and on a tap. */
  /* A magnifying lens drawn on a figure opens its close-up (one enterocyte on the villus). */
  document.addEventListener('click', function (e) {
    var lens = e.target.closest ? e.target.closest('.fig-lens, .fig-cell__close') : null;
    if (lens) {
      var stage = lens.closest('svg'), view = lens.getAttribute('data-view');
      if (view) {
        var cur = stage.getAttribute('data-view');
        if (cur === view) stage.removeAttribute('data-view'); else stage.setAttribute('data-view', view);
        Array.prototype.forEach.call(stage.querySelectorAll('.fig-lens[data-view]'), function (b) { b.setAttribute('aria-expanded', stage.getAttribute('data-view') === b.getAttribute('data-view') ? 'true' : 'false'); });
      } else {
        var open = stage.classList.toggle('is-cell');
        var btn = stage.querySelector('.fig-lens');
        if (btn) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      }
      e.preventDefault(); return;
    }
    var tip = e.target.closest ? e.target.closest('.tip') : null;
    Array.prototype.forEach.call(document.querySelectorAll('.tip.is-open'), function (el) { if (el !== tip) el.classList.remove('is-open'); });
    if (tip) { e.preventDefault(); if (tip.classList.toggle('is-open')) showWholeNote(tip); }
  });
  /* a long level-tag note can reach past the foot of a short glossary entry on a phone (23 Nov 2026): the box moves up just
     enough to show all of it */
  function showWholeNote(tip) {
    var dt = tip.closest('#glossList dt'), box = dt && dt.closest('.modal__box');
    if (!box) return;
    var note = getComputedStyle(tip, '::after'), foot = Math.min(box.getBoundingClientRect().bottom, window.innerHeight);
    var past = dt.getBoundingClientRect().top + parseFloat(note.top) + parseFloat(note.height) - foot;
    if (past > 0) box.scrollTop += Math.ceil(past);
  }
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      Array.prototype.forEach.call(document.querySelectorAll('.tip.is-open'), function (el) { el.classList.remove('is-open'); });
      Array.prototype.forEach.call(document.querySelectorAll('svg.figbox__stage[data-view]'), function (st) {
        st.removeAttribute('data-view');
        Array.prototype.forEach.call(st.querySelectorAll('.fig-lens[data-view]'), function (b) { b.setAttribute('aria-expanded', 'false'); });
      });
    }
    if ((e.key === 'Enter' || e.key === ' ') && e.target.classList && e.target.classList.contains('fig-lens')) { e.preventDefault(); e.target.dispatchEvent(new MouseEvent('click', { bubbles:true })); }
  });

  /* ---------- boot ---------- */
  function boot() {
    (window.STATIONS || []).forEach(function (s) { S[s.id] = s; });
    ORDER = ORDER.filter(function (id) { return S[id]; });
    /* must run before anything reads a score: a record made against an older
       set of questions is cleared here rather than silently miscounted */
    var stale = reconcile();
    if (stale) console.info('Digestion Lab: ' + stale + ' station record(s) reset — the questions there have changed since they were answered.');

    var svg = document.getElementById('bodySvg');
    window.Anatomy.state.onPick = function (id) { open(id); };
    var tb = document.getElementById('tBody');
    if (tb) tb.addEventListener('click', function () { if (window.Zoom) window.Zoom.reset(); });
    ORDER.forEach(function (id) {
      var s = stationScore(id);
      if (s.total && s.best === s.total) window.Anatomy.state.done[id] = true;
    });
    window.Anatomy.render(svg);
    if (window.Zoom) window.Zoom.init(svg);

    document.getElementById('tLabels').addEventListener('click', function () {
      var on = this.getAttribute('aria-pressed') !== 'true';
      this.setAttribute('aria-pressed', on);
      window.Anatomy.state.showLabels = on;
      window.Anatomy.render(svg);
      if (window.Zoom) window.Zoom.refresh();
    });
    document.getElementById('tBeyond').addEventListener('click', function () {
      var on = this.getAttribute('aria-pressed') !== 'true';
      this.setAttribute('aria-pressed', on);
      window.Anatomy.state.showBeyond = on;
      window.Anatomy.render(svg);
      if (window.Zoom) window.Zoom.refresh();
    });
    /* The practical has two views of one apparatus: the bench a student works at, and the
       same glassware drawn still and labelled, captioned with what each part stands for in
       the body. Students could not always tell what they were looking at. */
    var tDia = document.getElementById('tDiagram');
    if (tDia) tDia.addEventListener('click', function () {
      var on = this.getAttribute('aria-pressed') !== 'true';
      this.setAttribute('aria-pressed', on);
      this.textContent = on ? 'The bench' : 'Labelled diagram';
      if (window.Zoom) window.Zoom.setView(on ? 'alt' : null);
    });
    tourBtn().addEventListener('click', function () {
      if (this.dataset.running === '1') stopTourUI(true); else startTour();
    });

    document.getElementById('btnSubmit').addEventListener('click', openSaveDialog);


    wireTermClicks(document.getElementById('panel'));
    window.addEventListener('resize', closePeek);

    var lb = document.getElementById('lightbox');
    lb.addEventListener('click', function () { lb.hidden = true; });
    /* ---------- Key words, in one place ----------
       Definitions come from labs-shared/glossary.master.js (window.GLOSSARY, written by
       tools/build.mjs), so there is one wording to keep right; each is filed under the
       station that introduces it, the order a reader met the words in, the rest under
       their own heading. */
    (function () {
      var dlg = document.getElementById('glossDlg'), list = document.getElementById('glossList');
      var find = document.getElementById('glossFind'), count = document.getElementById('glossCount');
      var built = false;

      var pinTerm = null;
      function build() {
        if (built) return; built = true;
        /* The glossary is the shared list, not this lab's stations: it holds words the labs
           use in common that no single station introduces — "net movement", "soluble" — as
           well as every term a station does introduce. Each is filed under the station that
           introduces it, and the rest under a heading of their own. */
        var all = (window.GLOSSARY || []).slice();
        var where = {};
        ORDER.forEach(function (id) {
          var st = S[id]; if (!st) return;
          (st.keywords || []).forEach(function (w) { where[w.term.toLowerCase()] = id; });
        });
        var groups = [], byId = {};
        ORDER.forEach(function (id) {
          if (!S[id]) return;
          byId[id] = { name: S[id].name, rows: [] }; groups.push(byId[id]);
        });
        var general = { name: 'Words used across the labs', rows: [] };
        /* A tapped word goes to the top under its own heading. Without this it sinks below
           every entry whose definition merely mentions it, which is the opposite of what the
           reader asked for: they tapped a word, so that word is the answer. */
        var pinned = null;
        all.forEach(function (e) {
          if (pinTerm && e.term.toLowerCase() === pinTerm && !pinned) { pinned = e; return; }
          var g = byId[where[e.term.toLowerCase()]] || general;
          g.rows.push(e);
        });
        if (general.rows.length) groups.push(general);
        if (pinned) groups.unshift({ name: 'The word you tapped', rows: [pinned] });
        list.innerHTML = groups.filter(function (g) { return g.rows.length; }).map(function (g) {
          return '<section class="gloss__grp"><h3 class="gloss__h">' + esc(g.name) + '</h3><dl class="gloss__dl">' +
                 g.rows.map(function (w) {
                   /* the neighbours: a word is easier to hold on to next to the ones it belongs
                      with, and each is a way into its own entry */
                   var known = window.Terms && window.Terms.isKnown(w.term);
                   var got = '<button type="button" class="gloss__got' + (known ? ' is-known' : '') +
                             '" data-got="' + esc(w.term) + '">' +
                             (known ? '\u2713 you know this — show it again' : 'I know this one — stop marking it') + '</button>';
                   var also = (w.also || []).length
                     ? '<p class="gloss__also">See also: ' + w.also.map(function (t) {
                         return '<button type="button" class="gloss__see" data-see="' + esc(t) + '">' + esc(t) + '</button>';
                       }).join(' ') + '</p>' : '';
                   return '<div class="gloss__row" data-term="' + esc((w.term + ' ' + (w.plural || '') + ' ' + (w.singular || '') + ' ' + w.def).toLowerCase()) + '">' +
                          '<dt>' + esc(w.term) + numberOf(w) + tierTag(w) + (window.Say ? window.Say.html(w.term) : '') + '</dt><dd>' + esc(w.def) + also + got + '</dd></div>';
                 }).join('') + '</dl></section>';
        }).join('');
      }

      function filter() {
        var q = (find.value || '').trim().toLowerCase();
        var rows = list.querySelectorAll('.gloss__row'), shown = 0;
        Array.prototype.forEach.call(rows, function (r) {
          var hit = !q || r.getAttribute('data-term').indexOf(q) >= 0;
          r.hidden = !hit; if (hit) shown++;
        });
        Array.prototype.forEach.call(list.querySelectorAll('.gloss__grp'), function (g) {
          g.hidden = !g.querySelector('.gloss__row:not([hidden])');
        });
        count.textContent = q ? (shown ? shown + (shown === 1 ? ' word' : ' words') + ' match “' + find.value.trim() + '”'
                                       : 'Nothing matches “' + find.value.trim() + '”')
                              : rows.length + ' key words across ' + list.querySelectorAll('.gloss__grp').length + ' stations';
      }

      /* A word can be on the syllabus, on the Extended tier of it, or not on it at all. Saying
         which is not decoration: a Core candidate reading 'periodontal fibres' needs to know
         they are not expected to learn it, not to wonder why they have never seen it. */
      function tierTag(w) {
        var pid = pastTerm(w.term); if (pid) return ' ' + pastBadge(pid, 'tier tier--old');
        if (w.ext) return ' <span class="tier tier--ext tip" tabindex="0" data-tip="The 0610 syllabus does not name it, but it is useful to know: an exam question can still use it.">beyond 0610</span>';
        if (w.sup) return ' <span class="tier tier--sup" title="Supplement — examined on the Extended papers (2 and 4) only">Supplement</span>';
        return '';
      }

      var atOpen = null;
      /* the page is redrawn so a word that has just been accepted goes quiet at once */
      function repaintText() { if (typeof paintPanel === 'function') paintPanel(); }
      function countKnown() {
        var n = window.Terms ? window.Terms.knownCount() : 0;
        var el = document.getElementById('glossKnown');
        if (!el) return;
        el.hidden = !n;
        el.innerHTML = n + (n === 1 ? ' word is' : ' words are') + ' marked as known. ' +
                       '<button type="button" id="glossForget">Mark them all as new again</button>';
        var f = document.getElementById('glossForget');
        if (f) f.addEventListener('click', function () {
          window.Terms.forgetAll(); build2(); filter(); countKnown(); repaintText();
        });
      }
      function build2() { built = false; build(); }

      function open(term) {
        var scg = panelScroller();
        atOpen = scg ? scg.scrollTop : null;          /* put the reader back where they were */
        pinTerm = term ? String(term).trim().toLowerCase() : null;
        build2(); find.value = term || ''; filter(); countKnown(); dlg.hidden = false;
        var box = dlg.querySelector('.modal__box');
        if (box) box.scrollTop = 0;
        /* Focus the box only when the reader came here to search. Arriving from a word they
           tapped, the answer is already on screen — and focusing an input on a phone raises
           the keyboard over half of it, hiding the definition they asked for. */
        var touch = false;
        try { touch = matchMedia('(pointer: coarse)').matches; } catch (e) {}
        if (!term && !touch) {
          setTimeout(function () { try { find.focus({ preventScroll: true }); } catch (e) { find.focus(); }
                                   if (box) box.scrollTop = 0; }, 30);
        }
      }
      window.LabGlossary = open;

      document.getElementById('btnGloss').addEventListener('click', function () { open(''); });
      function close() {
        dlg.hidden = true;
        var scc = panelScroller();
        if (scc && atOpen != null) jumpTo(scc, atOpen);
      }
      document.getElementById('glossClose').addEventListener('click', close);
      dlg.addEventListener('click', function (e) { if (e.target === this) close(); });
      find.addEventListener('input', filter);
      /* following a see-also is a search, so the reader can always get back with the box */
      list.addEventListener('click', function (e) {
        var got = e.target.closest('.gloss__got');
        if (got) {
          var term = got.getAttribute('data-got');
          var now = !(window.Terms && window.Terms.isKnown(term));
          window.Terms.setKnown(term, now);
          got.classList.toggle('is-known', now);
          got.textContent = now ? '\u2713 you know this — show it again' : 'I know this one — stop marking it';
          countKnown();
          repaintText();
          return;
        }
        var b = e.target.closest('.gloss__see'); if (!b) return;
        find.value = b.getAttribute('data-see'); filter();
        var box2 = dlg.querySelector('.modal__box'); if (box2) box2.scrollTop = 0;
      });
    })();

    (function () {
      var dlg = document.getElementById('limitsDlg'), open = document.getElementById('tLimits');
      if (!dlg || !open) return;
      open.addEventListener('click', function () { dlg.hidden = false; });
      document.getElementById('limitsClose').addEventListener('click', function () { dlg.hidden = true; });
      dlg.addEventListener('click', function (e) { if (e.target === this) this.hidden = true; });
    })();
    document.getElementById('btnHelp').addEventListener('click', function () {
      document.getElementById('modal').hidden = false;
    });
    document.getElementById('modalClose').addEventListener('click', function () {
      document.getElementById('modal').hidden = true;
    });
    document.getElementById('modal').addEventListener('click', function (e) {
      if (e.target === this) this.hidden = true;
    });
    /* Escape closes whatever is open. It used to name a dialog that no longer exists in the
       page, which threw on the way past and left the hand-in dialog and the lightbox open;
       closing by id, and skipping what is not there, cannot fail that way again. */
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      closePeek();
      ['modal', 'glossDlg', 'subDlg', 'limitsDlg'].forEach(function (id) {
        var el = document.getElementById(id);
        if (el) el.hidden = true;
      });
      lb.hidden = true;
    });
    /* the questions count in the header opens this station's questions: students click it expecting them */
    var qStat = document.querySelector('.hdr .stat[title="Questions answered correctly"]');
    if (qStat) {
      qStat.setAttribute('role', 'button'); qStat.tabIndex = 0; qStat.title = 'Open the questions for this station'; qStat.classList.add('stat--go');
      var goQuestions = function () {
        if (current == null) return;
        tab = 'do'; paintPanel();
        var tabs = document.querySelector('#panelInner .tabs'); if (tabs) landOn(tabs, true);   /* lands below the pinned plate on a phone */
      };
      qStat.addEventListener('click', goQuestions);
      /* on a phone the plate is pinned above the notes; this folds it to a strip for a reader who wants the notes alone */
      var plate = document.querySelector('.bodycol'), fold = document.getElementById('plateFold');
      if (plate && fold) {
        var FOLD_KEY = 'labs.plateFolded', foldedNow = false;
        try { foldedNow = localStorage.getItem(FOLD_KEY) === '1'; } catch (e) {}
        /* Three things decide whether the strip is folded: the reader's own choice (remembered), a card that holds its own
           picture (autoTo: folded while it is open, on a phone), and a card whose sentence brings its own view on the
           plate (lentTo: opened for it, whatever the other two say). The Classification Lab's PlateFold. */
        var lentTo = false, autoTo = false;
        var isFolded = function () { return (foldedNow || autoTo) && !lentTo; };
        var paintFold = function () { var f = isFolded(); plate.classList.toggle('is-folded', f); fold.setAttribute('aria-expanded', f ? 'false' : 'true'); fold.textContent = (f ? '\u25BC Show ' : '\u25B2 Hide ') + fold.getAttribute('data-what'); };
        paintFold();
        /* the button does what it says on it (Hide folds, Show opens), and that choice is the one remembered */
        fold.addEventListener('click', function () { foldedNow = !isFolded(); lentTo = false; autoTo = false; try { localStorage.setItem(FOLD_KEY, foldedNow ? '1' : '0'); } catch (e) {} paintFold(); });
        window.PlateFold = {
          /* a view arriving on the plate while the strip is folded away would be invisible: it opens itself, and folds
             again afterwards, unless the reader has since made the choice themselves */
          lend: function (on) {
            if (on) { if (isFolded()) { lentTo = true; paintFold(); } }
            else if (lentTo) { lentTo = false; paintFold(); }
          },
          /* Daniel, 9 Nov 2026 ("Yes, fold it", after the press audit): on a phone the strip covers about 40 % of the screen,
             so a card's own picture was hidden under it. While a card that holds one is open, the strip folds away; when the
             card closes, it comes back, unless the reader has pressed Hide or Show meanwhile. Only where the strip is a strip
             (its fold button can be seen). */
          auto: function (on) {
            on = !!on && fold.getClientRects().length > 0;
            if (on === autoTo) return;
            autoTo = on; paintFold();
          }
        };
      }
      qStat.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); goQuestions(); } });
    }
    /* Reset: every station with answers starts a new go (js/sync.js). The page empties so the
       questions can be practised again; the record (the teacher's Score, homework, the hub) keeps
       everything, and the first go stays as it was. */
    document.getElementById('btnReset').addEventListener('click', function () {
      var ids = ORDER.filter(function (id) { return stationScore(id).tried > 0; });
      /* homework under the rule of 4 Dec 2026: a station whose round is not finished, or whose next round is not open yet,
         is not started again (homework.js hold); every other station is */
      var hwHeld = [];
      if (window.LabHomework && window.LabHomework.hold) ids = ids.filter(function (id) { if (window.LabHomework.hold(id)) { hwHeld.push(id); return false; } return true; });
      /* only held homework stations have answers: nothing starts again, and a message names each one and says why */
      if (!ids.length && hwHeld.length) { window.LabHomework.told(hwHeld, 0); return; }
      if (!ids.length) {
        toast(ORDER.some(function (id) { return stationScore(id).bestTried > 0; })
          ? 'Every station is already empty.' : 'Nothing to start again yet: answer some questions first.');
        return;
      }
      if (!window.LabSync) {                             /* js/sync.js did not arrive: all this page can do is clear itself */
        if (!confirm('Clear all your answers in this browser?\n\nThis cannot be undone here.')) return;
        progress = {}; forgetAnswers(); try { localStorage.removeItem('digestion-lab.v2'); } catch (e) {}
      } else {
        if (!confirm('Start every station again?\n\nYour answers will be cleared from this page, so you can practise the questions again. Your record keeps everything you have already done.')) return;
        ids.forEach(function (id) { window.LabSync.newGo(progress, id, S); });
        if (window.LabSync.resets) window.LabSync.resets(LAB_ID, true);   /* the whole lab, started again: counted (7 Oct 2026) */
      }
      save(); if (typeof queueSave === 'function') queueSave(true);
      paintHeader(); paintRail(); paintPanel();
      toast('Started again: ' + ids.length + ' station' + (ids.length === 1 ? '' : 's') + '. Your record keeps everything you did before.');
      if (hwHeld.length) window.LabHomework.told(hwHeld, ids.length);   /* the homework stations left alone, each with its reason */
    });

    /* §practise-link (22 Oct 2026, My assessments' Revise tab): "?tab=practise" (or "#<station>/practise") opens that
       station on its Practise tab, and the address keeps only "#<station>" after. A link without it opens Learn, as before. */
    var wantDo = /[?&]tab=practise(&|$)/.test(location.search) || /\/practise$/.test(location.hash);
    function practiseTab(id) {
      if (/[?&]tab=practise(&|$)/.test(location.search) || /\/practise$/.test(location.hash)) history.replaceState(null, '', location.pathname + '#' + id);
      if (wantDo && S[id] && current === id) { tab = 'do'; paintPanel(); }
      wantDo = false;
    }
    var start = canon((location.hash || '').slice(1).replace(/\/practise$/, ''));
    open(S[start] ? start : ORDER[0]);
    if (S[start]) practiseTab(start); else { wantDo = false; practiseTab(ORDER[0]); }   // no such station: the first one, on Learn, the address tidied
    paintHeader();
    /* The drawings arrive only once the browser has nothing better to do. A fixed timer was
       wrong: on a slow link it fired while the critical scripts were still arriving and 185 KB
       of path data competed with them for the wire. A figure that is actually on screen does
       not wait for this — figBox asks for the file itself the moment it needs it.
       Wrapped, or setTimeout would hand loadFigureArt the timer id as its first argument. */
    var warmArt = function () { loadFigureArt(); };
    if (window.requestIdleCallback) window.requestIdleCallback(warmArt, { timeout: 15000 });
    else setTimeout(warmArt, 6000);
    window.addEventListener('hashchange', function () {
      var raw = location.hash.slice(1), id = canon(raw.replace(/\/practise$/, ''));
      if (S[id] && (id !== current || /\/practise$/.test(raw))) { if (id !== current) open(id); if (/\/practise$/.test(raw)) { wantDo = true; practiseTab(id); } }
    });
  }

  /* GitHub Pages caches the HTML for ten minutes, so a student can sit on an old copy
     without knowing. The page's own stamp is read from its script tags — the deploy bumps
     those — never from a constant here (a constant went stale and the banner never left).
     And the stamp file and the page are cached separately, so the banner only shows once
     the server's index.html itself carries a newer stamp: then a reload really helps. */
  var pageVersion = (function () {
    var sc = document.querySelector('script[src*="stations.js"]');
    var m = sc && (sc.getAttribute('src') || '').match(/[?&]v=(\d+)/);
    return m ? m[1] : null;
  })();
  var updateShown = false;
  function checkForUpdate() {
    if (!pageVersion || updateShown || document.hidden) return;
    fetch('version.txt', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.text() : null; })
      .then(function (v) {
        v = v && v.trim();
        if (!v || v === pageVersion) return;
        return fetch(location.pathname, { cache: 'reload' })
          .then(function (r) { return r.ok ? r.text() : ''; })
          .then(function (html) {
            var m = html.match(/stations\.js\?v=(\d+)/);
            if (!m || m[1] === pageVersion) return;
            updateShown = true;
            var t = document.getElementById('updBar') || document.getElementById('toast');
            t.innerHTML = 'A newer version of this page is available. ' +
              '<button class="btn btn--ghost" style="margin-left:8px;padding:3px 12px;font-size:13px" ' +
              'onclick="location.reload()">Reload</button>';
            t.style.pointerEvents = 'auto';
            t.classList.add('show');
          });
      }).catch(function () {});
  }
  setTimeout(checkForUpdate, 4000);
  setInterval(checkForUpdate, 10 * 60 * 1000);
  window.LabUpdateCheck = checkForUpdate;                 /* for testing the banner logic */
  document.addEventListener('visibilitychange', function () { if (!document.hidden) setTimeout(checkForUpdate, 800); });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
