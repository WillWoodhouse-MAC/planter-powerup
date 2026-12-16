/* Shared code for the Planter Design Sheet Power-Up */
(function () {
  'use strict';
  var CFG = window.PLANTER_CONFIG;
  var KEY = 'design';        // card/shared key holding the sheet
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
             notes: '', locs: [P.newLoc()] };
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

  /* Phone link in the description carries a compact copy: sheet.html?card=ID#d=DATA */
  P.phoneUrl = function (cardId, enc) {
    var base = new URL('./sheet.html', window.location.href);
    return base.origin + base.pathname + '?card=' + encodeURIComponent(cardId) + (enc ? '#d=' + enc : '');
  };
  P.parseDescData = function (desc) {
    var re = /sheet\.html\?card=[^#\s)]*#d=([A-Za-z0-9+\-$]+)/g, m, last = null;
    while ((m = re.exec(desc || ''))) last = m[1];
    return last ? P.decode(last) : null;
  };
  /* Load whichever copy was saved most recently (desktop storage or the phone link) */
  P.loadBest = function (t) {
    return Promise.all([
      P.load(t).catch(function () { return null; }),
      t.card('desc').then(function (c) { return P.parseDescData(c && c.desc); }).catch(function () { return null; })
    ]).then(function (r) {
      var a = r[0], b = r[1];
      if (a && b) return (b.ts || 0) > (a.ts || 0) ? b : a;
      return a || b;
    });
  };

  /* Does this card belong to the planter program? (Cost Code custom field) */
  var DEFAULT_CODES = ['10911', '10913', '10915', '10917'];
  P.isPlanterCard = function (t) {
    var codes = (CFG.costCodes || DEFAULT_CODES).map(function (c) { return String(c).trim(); });
    if (!codes.length) return Promise.resolve(true);
    var fieldName = String(CFG.costCodeField || 'Cost Code').trim().toLowerCase();
    return Promise.all([t.board('customFields'), t.card('customFieldItems')]).then(function (r) {
      var defs = (r[0] && r[0].customFields) || [], items = (r[1] && r[1].customFieldItems) || [];
      var def = defs.filter(function (f) { return String(f.name || '').trim().toLowerCase() === fieldName; })[0];
      if (!def) return false;
      var item = items.filter(function (i) { return i.idCustomField === def.id; })[0];
      if (!item || !item.value) return false;
      var v = item.value.text != null ? item.value.text : item.value.number;
      if (v == null && item.idValue && def.options) {   // dropdown-type field
        var opt = def.options.filter(function (o) { return o.id === item.idValue; })[0];
        v = opt && opt.value && opt.value.text;
      }
      return codes.indexOf(String(v == null ? '' : v).trim()) >= 0;
    }).catch(function () { return true; });   // if Trello can't be read, don't hide anything
  };

  P.save = function (t, design) {
    var enc = P.encode(design);
    if (enc.length > LIMIT) {
      return Promise.reject(new Error('This sheet is too large for Trello to store (' + enc.length +
        ' of ' + LIMIT + ' characters). Shorten some notes, or split it across two cards.'));
    }
    return t.set('card', 'shared', KEY, enc).then(function () { return enc.length; });
  };

  /* ---------- Shared bank of custom materials and units ----------
     Custom materials (by season) and custom units saved on any sheet are added here, so
     they show up as choices on every sheet afterwards. Stored once for the whole Trello
     workspace (falls back to the board if the workspace can't be used). */
  var BANK_KEY = 'bank';
  function emptyBank() { return { mats: {}, units: [] }; }
  P.loadBank = function (t) {
    return t.get('organization', 'shared', BANK_KEY)
      .catch(function () { return t.get('board', 'shared', BANK_KEY); })
      .then(function (s) { var b = P.decode(s) || emptyBank(); b.mats = b.mats || {}; b.units = b.units || []; return b; })
      .catch(function () { return emptyBank(); });
  };
  P.bankMaterials = function (bank, season) {
    return ((bank && bank.mats && bank.mats[season || 'Other']) || []);
  };
  P.allUnits = function (bank) {
    var seen = {}, out = [];
    (CFG.units || []).concat((bank && bank.units) || []).forEach(function (u) {
      var k = String(u).trim().toLowerCase(); if (k && !seen[k]) { seen[k] = 1; out.push(String(u).trim()); }
    });
    return out;
  };
  /* Add anything on this sheet that isn't already a choice. Returns a promise. */
  P.rememberCustom = function (t, design, bank) {
    bank = JSON.parse(JSON.stringify(bank || emptyBank()));
    var season = design.season || 'Other', changed = false;
    function has(list, v) { v = v.toLowerCase(); return list.some(function (x) { return String(x).toLowerCase() === v; }); }
    var known = P.seasonMaterials(design.season).concat(P.bankMaterials(bank, season));
    var units = P.allUnits(bank);
    design.locs.forEach(function (l) {
      P.cleanMats(l).forEach(function (m) {
        var d = (m.d || '').trim(), u = (m.u || '').trim();
        if (d && !has(known, d)) { (bank.mats[season] = bank.mats[season] || []).push(d); known.push(d); changed = true; }
        if (u && !has(units, u)) { bank.units.push(u); units.push(u); changed = true; }
      });
    });
    if (!changed) return Promise.resolve(bank);
    Object.keys(bank.mats).forEach(function (k) { bank.mats[k].sort(function (a, b) { return a.toLowerCase() < b.toLowerCase() ? -1 : 1; }); });
    var enc = P.encode(bank);
    if (enc.length > LIMIT) return Promise.resolve(bank);   // bank full: skip rather than lose anything
    return t.set('organization', 'shared', BANK_KEY, enc)
      .catch(function () { return t.set('board', 'shared', BANK_KEY, enc); })
      .then(function () { return bank; }, function () { return bank; });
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

  /* Name shown in Trello: "Allen, Kirk - 19667 - Spring Planter Design.pdf" */
  P.fileName = function (d) {
    var bits = [(d.customer || 'Customer').trim(), d.job, (d.season || '') + ' Planter Design'];
    return bits.filter(Boolean).join(' - ').replace(/[^A-Za-z0-9 ,._-]/g, '').replace(/\s+/g, ' ').trim() + '.pdf';
  };
  /* Stored file name: same, without the comma (commas get encoded as %2C in Trello file links) */
  P.storedFileName = function (d) {
    return P.fileName(d).replace(/,/g, '').replace(/\s+/g, ' ');
  };

  /* ---------- PDF ---------- */
  P.buildPdf = function (d, meta) {
    var jsPDF = window.jspdf.jsPDF;
    var doc = new jsPDF({ unit: 'pt', format: 'letter' });
    var W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
    var M = 48, R = W - M, CW = W - 2 * M, TOP = 48, BOTTOM = H - 58;
    var GREEN = [46, 74, 47], INK = [31, 42, 31], MUTED = [107, 111, 102], LINE = [226, 223, 213], SOFT = [244, 242, 236], BAND = [234, 240, 232];
    var t = P.totals(d), y = TOP;

    function color(c) { doc.setTextColor(c[0], c[1], c[2]); }
    function font(style, size) { doc.setFont('helvetica', style); doc.setFontSize(size); }
    function fill(c) { doc.setFillColor(c[0], c[1], c[2]); }
    function stroke(c) { doc.setDrawColor(c[0], c[1], c[2]); }
    function wrap(str, width) { return doc.splitTextToSize(String(str || ''), width); }
    function newPage() { doc.addPage(); y = TOP; }
    function need(h) { if (y + h > BOTTOM) { newPage(); return true; } return false; }

    /* ---- header: job info on the left, quick stats on the right ---- */
    var stats = [[P.fmt(t.planters) || '0', 'PLANTERS'], [String(d.locs.length), 'LOCATIONS'], [String(t.materials.length), 'MATERIALS']];
    var bw = 66, bh = 46, gap = 8, statsW = stats.length * bw + (stats.length - 1) * gap;
    var leftW = CW - statsW - 24;

    font('bold', 9); color(GREEN);
    doc.text([[d.season, d.year].filter(Boolean).join(' '), 'Planter Design'].filter(Boolean).join('  ·  ').toUpperCase(), M, y + 8, { charSpace: 0.8 });
    font('bold', 22); color(INK);
    var nameLines = wrap(d.customer || 'Customer', leftW);
    nameLines.forEach(function (ln, i) { doc.text(ln, M, y + 32 + i * 25); });
    var ly = y + 32 + (nameLines.length - 1) * 25 + 20;
    font('normal', 11); color(INK);
    [d.address, d.city].filter(Boolean).forEach(function (ln) { doc.text(wrap(ln, leftW)[0], M, ly); ly += 15; });
    if (d.job) { color(MUTED); doc.text('Job #' + d.job, M, ly); ly += 15; }

    stats.forEach(function (st, i) {
      var x = R - statsW + i * (bw + gap);
      fill(SOFT); doc.roundedRect(x, y, bw, bh, 5, 5, 'F');
      font('bold', 18); color(INK); doc.text(st[0], x + bw / 2, y + 24, { align: 'center' });
      font('bold', 6.5); color(MUTED); doc.text(st[1], x + bw / 2, y + 37, { align: 'center', charSpace: 0.5 });
    });

    y = Math.max(ly, y + bh) + 8;
    fill(GREEN); doc.rect(M, y, CW, 2, 'F');
    y += 20;

    /* ---- notes ---- */
    if ((d.notes || '').trim()) {
      font('normal', 10.5);
      var nl = wrap(d.notes.trim(), CW - 24);
      var nh = 24 + nl.length * 14;
      need(nh + 10);
      fill(SOFT); doc.roundedRect(M, y, CW, nh, 5, 5, 'F');
      font('bold', 7.5); color(MUTED); doc.text('NOTES', M + 12, y + 15, { charSpace: 0.6 });
      font('normal', 10.5); color(INK);
      nl.forEach(function (ln, i) { doc.text(ln, M + 12, y + 30 + i * 14); });
      y += nh + 18;
    }

    /* ---- material table helpers ---- */
    var QX = M + 34, UX = M + 52, DX = M + 132, DW = R - DX - 6, ROW = 19;
    function tableHead() {
      font('bold', 7.5); color(MUTED);
      doc.text('QTY', QX, y + 10, { align: 'right', charSpace: 0.6 });
      doc.text('UNIT', UX, y + 10, { charSpace: 0.6 });
      doc.text('MATERIAL', DX, y + 10, { charSpace: 0.6 });
      stroke(LINE); doc.setLineWidth(0.8); doc.line(M, y + 15, R, y + 15);
      y += 15;
    }
    function locHeading(l, i, cont) {
      fill(BAND); doc.roundedRect(M, y, CW, 28, 5, 5, 'F');
      fill(GREEN); doc.circle(M + 16, y + 14, 9, 'F');
      font('bold', 10); doc.setTextColor(255, 255, 255); doc.text(String(i + 1), M + 16, y + 17.5, { align: 'center' });
      var right = [(l.qty || '?') + ' planter' + (String(l.qty) === '1' ? '' : 's'), l.sun].filter(Boolean).join('   ·   ');
      font('normal', 9.5); color(MUTED);
      var rw = doc.getTextWidth(right);
      doc.text(right, R - 12, y + 18, { align: 'right' });
      font('bold', 13); color(INK);
      var title = (l.name || 'Location ' + (i + 1)) + (cont ? '  (continued)' : '');
      doc.text(wrap(title, CW - rw - 70)[0], M + 34, y + 18.5);
      y += 28;
    }

    /* ---- locations ---- */
    d.locs.forEach(function (l, i) {
      var mats = P.cleanMats(l);
      if (!(l.name || '').trim() && !mats.length) return;
      var notes = (l.notes || '').trim();
      // keep a location together on one page when it fits on a fresh page
      font('normal', 11);
      var full = 28 + (notes ? 6 + wrap(notes, CW - 110).length * 13 : 0) + 8 + 15 +
        mats.reduce(function (h, m) { return h + Math.max(ROW, 7 + wrap(m.d || '', DW).length * 13); }, 0);
      if (y + full > BOTTOM && full <= BOTTOM - TOP) newPage();
      else need(28 + (notes ? 20 : 0) + 15 + ROW * Math.min(3, Math.max(1, mats.length)) + 6);
      locHeading(l, i, false);
      if (notes) {
        y += 6;
        font('bold', 8); color(MUTED); doc.text('PLANTER NOTES', M + 12, y + 9, { charSpace: 0.5 });
        font('normal', 10); color(INK);
        var nlines = wrap(notes, CW - 110);
        nlines.forEach(function (ln, k) { doc.text(ln, M + 100, y + 9 + k * 13); });
        y += 6 + nlines.length * 13;
      }
      y += 8;
      if (!mats.length) { font('italic', 10); color(MUTED); doc.text('No materials listed.', M + 12, y + 10); y += 26; return; }
      tableHead();
      mats.forEach(function (m) {
        var dl = wrap(m.d || '', DW);
        var rh = Math.max(ROW, 7 + dl.length * 13);
        if (y + rh > BOTTOM) { newPage(); locHeading(l, i, true); y += 6; tableHead(); }
        font('bold', 11); color(INK); doc.text(String(m.q || ''), QX, y + 13, { align: 'right' });
        font('normal', 10.5); color(MUTED); doc.text(wrap(m.u || '', DX - UX - 8)[0] || '', UX, y + 13);
        font('normal', 11); color(INK); dl.forEach(function (ln, k) { doc.text(ln, DX, y + 13 + k * 13); });
        y += rh;
        stroke(LINE); doc.setLineWidth(0.5); doc.line(M, y, R, y);
      });
      y += 22;
    });

    /* ---- material totals ---- */
    if (t.materials.length) {
      var TQ = R - 8, TU = R - 120;
      function totalsHead(cont) {
        font('bold', 10); color(GREEN);
        doc.text('MATERIAL TOTALS' + (cont ? '  (CONTINUED)' : ''), M, y + 10, { charSpace: 0.8 });
        font('normal', 9); color(MUTED); doc.text('All locations combined', R, y + 10, { align: 'right' });
        y += 16; fill(GREEN); doc.rect(M, y, CW, 1.5, 'F'); y += 4;
        font('bold', 7.5); color(MUTED);
        doc.text('MATERIAL', M + 8, y + 11, { charSpace: 0.6 });
        doc.text('UNIT', TU, y + 11, { charSpace: 0.6 });
        doc.text('QTY', TQ, y + 11, { align: 'right', charSpace: 0.6 });
        y += 16;
      }
      need(16 + 20 + ROW * 3);
      y += 4; totalsHead(false);
      t.materials.forEach(function (m, k) {
        var dl = wrap(m.d || '(no name)', TU - M - 20);
        var rh = Math.max(ROW, 7 + dl.length * 13);
        if (y + rh > BOTTOM) { newPage(); totalsHead(true); }
        if (k % 2 === 0) { fill(SOFT); doc.rect(M, y, CW, rh, 'F'); }
        font('normal', 11); color(INK); dl.forEach(function (ln, j) { doc.text(ln, M + 8, y + 13 + j * 13); });
        font('normal', 10.5); color(MUTED); doc.text(m.u || '', TU, y + 13);
        font('bold', 11); color(INK); doc.text(P.fmt(m.q) + (m.bad ? '+?' : ''), TQ, y + 13, { align: 'right' });
        y += rh;
      });
    }

    /* ---- footer on every page ---- */
    var pages = doc.getNumberOfPages();
    var footLeft = [d.customer, d.job ? 'Job #' + d.job : '', [d.season, d.year].filter(Boolean).join(' ')].filter(Boolean).join('   ·   ');
    var when = 'Updated ' + (meta && meta.when ? meta.when : new Date().toLocaleString()) + (meta && meta.by ? ' by ' + meta.by : '');
    for (var p = 1; p <= pages; p++) {
      doc.setPage(p);
      stroke(LINE); doc.setLineWidth(0.6); doc.line(M, H - 40, R, H - 40);
      font('normal', 8); color(MUTED);
      doc.text(footLeft, M, H - 28);
      doc.text(when + '   ·   Page ' + p + ' of ' + pages, R, H - 28, { align: 'right' });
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

  /* ---------- Copy of the design in the card description (shows in the Trello phone app) ---------- */
  var DESC_START = '―――――― PLANTER DESIGN ――――――';
  var DESC_END = '―――――― END PLANTER DESIGN ――――――';

  /* The description holds just one link: [Planter Design Sheet](…sheet.html?card=ID#d=DATA).
     The link opens the sheet on a phone and carries a copy of the latest design. */
  P.summaryMarkdown = function (d, cardId, withData) {
    return '[' + (CFG.phoneLinkText || 'Planter Design Sheet') + '](' + P.phoneUrl(cardId, withData ? P.encode(d) : '') + ')';
  };

  var LINK_RE = /\[[^\]\n]*\]\((?:https?:\/\/[^)\s]*sheet\.html\?card=[^)\s]*)(?:\s+"[^"]*")?\)/g;
  var BARE_RE = /https?:\/\/\S*sheet\.html\?card=\S*/g;

  /* Put our link in the description, replacing an older one (or the old long summary). Everything else stays. */
  P.mergeDescription = function (desc, block) {
    desc = desc || '';
    var a = desc.indexOf(DESC_START), b = desc.indexOf(DESC_END);
    if (a >= 0 && b > a) desc = desc.slice(0, a) + '\u0000' + desc.slice(b + DESC_END.length);
    var placed = desc.indexOf('\u0000') >= 0;
    desc = desc.replace(LINK_RE, function () { if (placed) return ''; placed = true; return '\u0000'; });
    desc = desc.replace(BARE_RE, function () { if (placed) return ''; placed = true; return '\u0000'; });
    if (placed) {
      var parts = desc.split('\u0000');
      desc = parts.shift() + block + parts.join('');
      return desc.replace(/\n{3,}/g, '\n\n').replace(/\s+$/, '');
    }
    return desc.replace(/\s+$/, '') + (desc.trim() ? '\n\n' : '') + block;
  };

  P.updateDescription = function (t, d) {
    if (CFG.writeSummaryToDescription === false) return Promise.resolve();
    var api = t.getRestApi();
    return Promise.all([api.getToken(), t.card('id')]).then(function (r) {
      var token = r[0], cardId = r[1].id;
      if (!token) { var e = new Error('NOT_AUTHORIZED'); e.code = 'NOT_AUTHORIZED'; throw e; }
      var auth = 'key=' + encodeURIComponent(CFG.appKey) + '&token=' + encodeURIComponent(token);
      return fetch('https://api.trello.com/1/cards/' + cardId + '?fields=desc&' + auth)
        .then(function (res) { if (!res.ok) throw new Error('Could not read the card description'); return res.json(); })
        .then(function (card) {
          var next = P.mergeDescription(card.desc, P.summaryMarkdown(d, cardId, true));
          // Trello allows 16,384 characters; drop the phone copy rather than fail if a sheet is huge
          if (next.length > 16000) next = P.mergeDescription(card.desc, P.summaryMarkdown(d, cardId, false));
          if (next === card.desc) return;
          var body = new URLSearchParams(); body.append('desc', next);
          return fetch('https://api.trello.com/1/cards/' + cardId + '?' + auth, { method: 'PUT', body: body })
            .then(function (res) { if (!res.ok) throw new Error('Could not update the card description'); });
        });
    });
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
      fd.append('file', blob, filename.replace(/,/g, '').replace(/\s+/g, ' '));
      return fetch('https://api.trello.com/1/cards/' + cardId + '/attachments', { method: 'POST', body: fd })
        .then(function (res) {
          if (res.status === 401) { var e2 = new Error('NOT_AUTHORIZED'); e2.code = 'NOT_AUTHORIZED'; throw e2; }
          if (!res.ok) return res.text().then(function (m) { throw new Error('Trello refused the PDF: ' + m); });
          return res.json();
        })
        .then(function (att) {
          return P.removeOldPdfs(cardId, token, att.id, oldId).then(function () { return att; });
        });
    });
  };

  /* After attaching the new PDF, delete every older design PDF on the card: the one we remember
     (oldId) plus any other attachment named like "… - 12345 - Spring Planter Design.pdf".
     Other files (contracts, photos, PDFs named differently) are never touched. */
  var OUR_PDF = /^.+ - .*Planter Design\.pdf$/i;
  P.removeOldPdfs = function (cardId, token, keepId, oldId) {
    var auth = 'key=' + encodeURIComponent(CFG.appKey) + '&token=' + encodeURIComponent(token);
    function del(id) {
      return fetch('https://api.trello.com/1/cards/' + cardId + '/attachments/' + id + '?' + auth, { method: 'DELETE' })
        .catch(function () {});
    }
    return fetch('https://api.trello.com/1/cards/' + cardId + '/attachments?fields=id,name&' + auth)
      .then(function (r) { return r.ok ? r.json() : []; })
      .catch(function () { return []; })
      .then(function (list) {
        var ids = {};
        if (oldId && oldId !== keepId) ids[oldId] = 1;
        (list || []).forEach(function (a) { if (a.id !== keepId && OUR_PDF.test(a.name || '')) ids[a.id] = 1; });
        return Promise.all(Object.keys(ids).map(del));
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
