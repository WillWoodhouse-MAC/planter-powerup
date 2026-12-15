/* Shared code for the Planter Design Sheet Power-Up */
(function () {
  'use strict';
  var CFG = window.PLANTER_CONFIG;
  var KEY = 'design';        // card/shared key holding the sheet
  var BOARD_MATS = 'mats';   // board/shared key holding remembered materials
  var LIMIT = 4000;          // Trello allows 4096 characters per scope

  var P = {};

  P.SEASONS = ['Spring', 'Summer', 'Fall', 'Winter'];

  P.newMat = function () { return { q: '', u: '', d: '' }; };

  /* Older sheets used short units (bu, pcs). Map them to the dropdown words. */
  P.normUnit = function (u) {
    var k = (u || '').trim().toLowerCase().replace(/\.$/, '');
    if (!k) return '';
    if (/^(pc|pcs|piece|pieces|ea|each)$/.test(k)) return 'Pieces';
    if (/^(bu|bdl|bndl|bundle|bundles)$/.test(k)) return 'Bundles';
    if (/^(bn|bch|bunch|bunches)$/.test(k)) return 'Bunches';
    return u.trim();
  };
  P.seasonMaterials = function (season) {
    var m = window.PLANTER_CONFIG.materials || {};
    if (Array.isArray(m)) return m;
    return (season && m[season]) || [];
  };
  P.newLoc = function () { return { name: '', qty: 1, sun: '', notes: '', mats: [P.newMat()] }; };
  P.emptyDesign = function () {
    return { v: 1, customer: '', address: '', city: '', job: '', season: '', year: '',
             soil: '', notes: '', locs: [P.newLoc()] };
  };

  /* "Daul, Jim | 15796 | Winter Planters" -> {customer:'Daul, Jim', job:'15796', season:'Winter'} */
  P.parseCardName = function (name, listName) {
    name = name || '';
    var parts = name.split('|').map(function (s) { return s.trim(); });
    var customer = (parts[0] || '').replace(/\(.*?\)/g, '').replace(/\s+/g, ' ').replace(/\s+,/g, ',').trim();
    var job = '';
    for (var i = 1; i < parts.length; i++) {
      var m = parts[i].match(/^\d{3,7}$/);
      if (m) { job = m[0]; break; }
    }
    if (!job) { var mm = name.match(/\b\d{5}\b/); if (mm) job = mm[0]; }
    var hay = name + ' ' + (listName || '');
    var s = hay.match(/\b(spring|summer|fall|autumn|winter)\b/i);
    var season = '';
    if (s) { season = s[1].toLowerCase() === 'autumn' ? 'Fall' : s[1].charAt(0).toUpperCase() + s[1].slice(1).toLowerCase(); }
    var y = hay.match(/\b20\d\d\b/);
    return { customer: customer, job: job, season: season, year: y ? y[0] : '' };
  };

  P.encode = function (obj) { return LZString.compressToEncodedURIComponent(JSON.stringify(obj)); };
  P.decode = function (str) {
    if (!str) return null;
    try { return JSON.parse(LZString.decompressFromEncodedURIComponent(str)); } catch (e) { return null; }
  };

  P.load = function (t) {
    return t.get('card', 'shared', KEY).then(P.decode);
  };

  P.save = function (t, design) {
    var enc = P.encode(design);
    if (enc.length > LIMIT) {
      return Promise.reject(new Error('This sheet is too large for Trello to store (' + enc.length +
        ' of ' + LIMIT + ' characters). Shorten some notes, or split it across two cards.'));
    }
    return t.set('card', 'shared', KEY, enc).then(function () { return enc.length; });
  };

  P.loadBoardMaterials = function (t) {
    return t.get('board', 'shared', BOARD_MATS).then(function (s) { return P.decode(s) || []; });
  };

  /* Remember material names for the whole board so spelling stays consistent for billing */
  P.rememberMaterials = function (t, design, existing) {
    var seen = {}, list = [];
    function add(d) {
      d = (d || '').trim(); var k = d.toLowerCase();
      if (d && !seen[k]) { seen[k] = 1; list.push(d); }
    }
    design.locs.forEach(function (l) { l.mats.forEach(function (m) { add(m.d); }); });
    (existing || []).forEach(add);
    var enc = P.encode(list);
    while (enc.length > LIMIT && list.length) { list.pop(); enc = P.encode(list); }
    return t.set('board', 'shared', BOARD_MATS, enc).catch(function () {});
  };

  P.num = function (v) {
    if (v === null || v === undefined || v === '') return NaN;
    var s = String(v).trim();
    var frac = s.match(/^(\d+)\s*\/\s*(\d+)$/);
    if (frac) return Number(frac[1]) / Number(frac[2]);
    return Number(s);
  };
  P.fmt = function (n) {
    if (isNaN(n)) return '';
    return String(Math.round(n * 100) / 100);
  };

  P.cleanMats = function (loc) {
    return (loc.mats || []).filter(function (m) { return (m.d || '').trim() || String(m.q || '').trim(); });
  };

  P.totals = function (design) {
    var planters = 0, groups = {}, order = [];
    design.locs.forEach(function (l) {
      var q = P.num(l.qty); if (!isNaN(q)) planters += q;
      P.cleanMats(l).forEach(function (m) {
        var k = (m.u || '').trim().toLowerCase() + '|' + (m.d || '').trim().toLowerCase();
        if (!groups[k]) { groups[k] = { q: 0, u: (m.u || '').trim(), d: (m.d || '').trim(), bad: false }; order.push(k); }
        var n = P.num(m.q);
        if (isNaN(n)) groups[k].bad = true; else groups[k].q += n;
      });
    });
    return {
      planters: planters,
      materials: order.map(function (k) { return groups[k]; })
        .sort(function (a, b) { return a.d.toLowerCase() < b.d.toLowerCase() ? -1 : 1; })
    };
  };

  /* "Daul, Jim" -> "Daul" (the PDF title uses the last name, like the template) */
  P.lastName = function (name) { return (name || '').split(',')[0].trim(); };

  P.title = function (d) {
    return [P.lastName(d.customer), d.season, 'Planter Design'].filter(Boolean).join(' ');
  };

  P.fileName = function (d) {
    var bits = [P.lastName(d.customer) || 'Customer', d.job, (d.season || '') + ' Planter Design'];
    return bits.filter(Boolean).join(' - ').replace(/[^A-Za-z0-9 ._-]/g, '').replace(/\s+/g, ' ').trim() + '.pdf';
  };

  /* ---------- PDF ---------- */
  P.buildPdf = function (d, meta) {
    var jsPDF = window.jspdf.jsPDF;
    var doc = new jsPDF({ unit: 'pt', format: 'letter' });
    var W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
    var M = 54, y = M, bottom = H - 54;
    var t = P.totals(d);

    function need(h) { if (y + h > bottom) { doc.addPage(); y = M; } }
    function text(str, x, opts) { doc.text(String(str), x, y, opts || {}); }
    function wrap(str, width) { return doc.splitTextToSize(String(str || ''), width); }
    function labelLine(label, value, size) {
      size = size || 12;
      doc.setFontSize(size);
      var lines = wrap(value, W - M * 2 - 160);
      need(lines.length * (size + 4) + 4);
      doc.setFont('helvetica', 'bold'); text(label + ':', M);
      var lw = doc.getTextWidth(label + ':') + 6;
      doc.setFont('helvetica', 'normal');
      lines = wrap(value, W - M * 2 - lw);
      lines.forEach(function (ln, i) { doc.text(ln, M + lw, y + i * (size + 4)); });
      y += Math.max(1, lines.length) * (size + 4) + 4;
    }

    // Title
    doc.setFont('helvetica', 'bold'); doc.setFontSize(20);
    wrap(P.title(d), W - M * 2).forEach(function (ln) { text(ln, W / 2, { align: 'center' }); y += 24; });

    // Address block, right aligned like the template
    doc.setFont('helvetica', 'normal'); doc.setFontSize(12);
    [d.customer && d.customer !== P.lastName(d.customer) ? d.customer : '', d.address, d.city, d.job ? 'Job #' + d.job : ''].filter(Boolean).forEach(function (ln) {
      text(ln, W - M, { align: 'right' }); y += 16;
    });
    y += 10;

    labelLine('Season', [d.season, d.year].filter(Boolean).join(' '));
    labelLine('Total Quantity Planters', P.fmt(t.planters));
    labelLine('Total Soil Quantity (Bag)', d.soil || '0');
    if ((d.notes || '').trim()) labelLine('Notes', d.notes);
    y += 6;

    // Locations
    d.locs.forEach(function (l, i) {
      need(70);
      doc.setDrawColor(200); doc.line(M, y - 4, W - M, y - 4); y += 14;
      doc.setFontSize(14); doc.setFont('helvetica', 'bold');
      text((i + 1) + '. Location:', M);
      var lw = doc.getTextWidth((i + 1) + '. Location:  ');
      text(l.name || '(unnamed)', M + lw); y += 20;
      var ind = M + 18;
      var save = M; M = ind;
      labelLine('Quantity', String(l.qty || ''), 12);
      if (l.sun) labelLine('Sun or Shade', l.sun, 12);
      if ((l.notes || '').trim()) labelLine('Planter Notes', l.notes, 12);
      var mats = P.cleanMats(l);
      if (mats.length) {
        need(18); doc.setFont('helvetica', 'bold'); doc.setFontSize(12); text('Material:', M); y += 17;
        doc.setFont('helvetica', 'normal');
        mats.forEach(function (m) {
          var desc = ((m.u || '') + ' ' + (m.d || '')).trim();
          var lines = wrap(desc, W - save - (M + 50));
          need(lines.length * 16);
          text('(' + (m.q === '' ? ' ' : m.q) + ')', M + 6);
          lines.forEach(function (ln, k) { doc.text(ln, M + 50, y + k * 16); });
          y += lines.length * 16;
        });
      }
      M = save;
      y += 12;
    });

    // Material totals for the office
    if (t.materials.length) {
      need(60);
      doc.setDrawColor(120); doc.line(M, y, W - M, y); y += 20;
      doc.setFont('helvetica', 'bold'); doc.setFontSize(14); text('Material Totals (all locations)', M); y += 18;
      doc.setFontSize(10); doc.setTextColor(100);
      text('QTY', M); text('UNIT', M + 60); text('MATERIAL', M + 110); y += 14;
      doc.setTextColor(0); doc.setFont('helvetica', 'normal'); doc.setFontSize(11);
      t.materials.forEach(function (m, i) {
        var lines = wrap(m.d, W - M * 2 - 110);
        need(lines.length * 15 + 2);
        if (i % 2 === 0) { doc.setFillColor(242, 242, 242); doc.rect(M - 4, y - 11, W - M * 2 + 8, lines.length * 15 + 1, 'F'); }
        text(P.fmt(m.q) + (m.bad ? '+?' : ''), M); text(m.u, M + 60);
        lines.forEach(function (ln, k) { doc.text(ln, M + 110, y + k * 15); });
        y += lines.length * 15;
      });
    }

    // Footer on every page
    var pages = doc.getNumberOfPages();
    for (var p = 1; p <= pages; p++) {
      doc.setPage(p); doc.setFontSize(8); doc.setTextColor(120); doc.setFont('helvetica', 'normal');
      var foot = 'Updated ' + (meta && meta.when ? meta.when : new Date().toLocaleString()) +
                 (meta && meta.by ? ' by ' + meta.by : '');
      doc.text(foot, M, H - 30);
      doc.text('Page ' + p + ' of ' + pages, W - M, H - 30, { align: 'right' });
      doc.setTextColor(0);
    }
    return doc;
  };

  /* ---------- Attach the PDF to the card (replacing the previous one) ---------- */
  P.isAuthorized = function (t) {
    return t.getRestApi().isAuthorized().catch(function () { return false; });
  };
  P.authorize = function (t) {
    return t.getRestApi().authorize({ scope: 'read,write', expiration: 'never' });
  };

  P.attachPdf = function (t, blob, filename, oldId) {
    var api = t.getRestApi();
    return Promise.all([api.getToken(), t.card('id')]).then(function (r) {
      var token = r[0], cardId = r[1].id;
      if (!token) { var e = new Error('NOT_AUTHORIZED'); e.code = 'NOT_AUTHORIZED'; throw e; }
      var fd = new FormData();
      fd.append('key', CFG.appKey);
      fd.append('token', token);
      fd.append('name', filename);
      fd.append('mimeType', 'application/pdf');
      fd.append('setCover', 'false');
      fd.append('file', blob, filename);
      return fetch('https://api.trello.com/1/cards/' + cardId + '/attachments', { method: 'POST', body: fd })
        .then(function (res) {
          if (res.status === 401) { var e2 = new Error('NOT_AUTHORIZED'); e2.code = 'NOT_AUTHORIZED'; throw e2; }
          if (!res.ok) return res.text().then(function (m) { throw new Error('Trello refused the PDF: ' + m); });
          return res.json();
        })
        .then(function (att) {
          if (oldId && oldId !== att.id) {
            return fetch('https://api.trello.com/1/cards/' + cardId + '/attachments/' + oldId +
              '?key=' + encodeURIComponent(CFG.appKey) + '&token=' + encodeURIComponent(token), { method: 'DELETE' })
              .catch(function () {}).then(function () { return att; });
          }
          return att;
        });
    });
  };

  /* tiny DOM helper: el('div', {class:'x'}, [children or strings]) – always uses textContent */
  P.el = function (tag, attrs, kids) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = v;
      else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), v);
      else if (k === 'value') n.value = v;
      else if (v !== false && v !== null && v !== undefined) n.setAttribute(k, v === true ? '' : v);
    });
    (kids || []).forEach(function (c) {
      if (c === null || c === undefined || c === false) return;
      n.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
    });
    return n;
  };

  P.iconUrl = function () {
    return new URL('./icon.svg', window.location.href).href;
  };

  window.Planter = P;
})();
