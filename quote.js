// Shows an MIB insurance estimate from a quote link (the QR on the quoter's results and the kiosk slip).
// The whole quote is in the URL hash (#q=…), so it never reaches the server: no logs, no analytics, nothing stored.
// Format and checks mirror NewAutoQuoter2026 src/quoter/quoteLink.ts (readQuoteLink); keep the two in step.
(function () {
  'use strict';
  var PACKAGES = ['Basic', 'Premium'];
  var MONTHS = ['Jan.', 'Feb.', 'March', 'April', 'May', 'June', 'July', 'Aug.', 'Sept.', 'Oct.', 'Nov.', 'Dec.'];
  var app = document.getElementById('app');

  function text(x) { return typeof x === 'string' && x.length <= 80; }

  // ---- Compact code (#c=): same tables and decoders as NewAutoQuoter2026 src/quoter/quoteCode.ts. Released versions
  // never change (version 1 is frozen); a new version adds a decoder here. Spec: NewAutoQuoter2026 docs/quote-code.md.
  var EPOCH = Date.UTC(2026, 0, 1);
  var LIABILITY_V1 = ['$1M', '$2M', '$500,000', '$3M', '$5M', '$1.5M', '$300,000', '$200,000'];
  var DEDUCTIBLES_V1 = [undefined, '$0', '$100', '$200', '$250', '$300', '$400', '$500', '$600', '$750', '$1,000', '$1,500', '$2,000', '$2,500', '$5,000', '$1,200'];
  var AUTO_V1 = {
    lines: [
      { label: 'Third party liability', limits: LIABILITY_V1, ded: false },
      { label: 'Accident benefits', limits: ['Standard'], ded: false },
      { label: 'Uninsured automobile', limits: ['Included'], ded: false },
      { label: 'Direct compensation', limits: [undefined], ded: true },
      { label: 'All perils', limits: [undefined], ded: true },
      { label: 'Collision', limits: [undefined], ded: true },
      { label: 'Comprehensive', limits: [undefined], ded: true },
      { label: 'Family protection (OPCF 44R)', limits: LIABILITY_V1, ded: false },
      { label: 'Loss of use (OPCF 20)', limits: ['$1,200', '$1,500', '$2,000', '$1,000', '$900', '$2,500', '$3,000', '$800'], ded: false },
      { label: 'Non-owned auto (OPCF 27)', limits: ['$50,000', '$75,000', '$100,000', '$40,000'], ded: true },
      { label: 'Accident forgiveness', limits: ['Included'], ded: false },
    ],
    deductibles: DEDUCTIBLES_V1,
  };
  var HOME_V2 = {
    lines: [
      { label: 'Dwelling', limits: [], ded: true },
      { label: 'Detached structures', limits: [], ded: true },
      { label: 'Contents', limits: [], ded: true },
      { label: 'Living expenses', limits: [], ded: false },
      { label: 'Liability', limits: ['$1M', '$2M', '$500,000', '$3M'], ded: false },
      { label: 'Medical payments', limits: ['$5,000', '$2,500', '$10,000', '$1,000'], ded: false },
      { label: 'Property damage', limits: ['$1,000', '$500', '$2,500', '$5,000'], ded: false },
      { label: 'Sewer backup', limits: ['Included'], ded: true },
      { label: 'Ground water', limits: ['Included'], ded: true },
      { label: 'Overland water', limits: ['Included'], ded: true },
      { label: 'Water damage', limits: ['Included'], ded: true },
      { label: 'Identity theft', limits: ['Included'], ded: true },
    ],
    deductibles: DEDUCTIBLES_V1,
  };
  var B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  function bitsFor(n) { return n <= 1 ? 0 : Math.ceil(Math.log2(n)); }
  function money(n) { return n >= 1e6 ? '$' + n / 1e6 + 'M' : '$' + n.toLocaleString('en-CA'); }
  function crc8(bits) {
    var crc = 0;
    for (var i = 0; i < bits.length; i++) {
      var top = ((crc >> 7) & 1) ^ bits[i];
      crc = (crc << 1) & 0xff;
      if (top) crc ^= 0x07;
    }
    return crc;
  }

  function decodeCode(code) {
    try {
      if (!/^[\w-]{4,400}$/.test(code)) return null;
      var bits = [];
      for (var c = 0; c < code.length; c++) { var v = B64.indexOf(code[c]); for (var b = 5; b >= 0; b--) bits.push((v >> b) & 1); }
      var at = 0;
      function get(n) {
        if (at + n > bits.length) throw new Error('too short');
        var x = 0;
        for (var i = 0; i < n; i++) x = x * 2 + bits[at++];
        return x;
      }
      function value(table, esc) {
        var i = get(bitsFor(esc ? table.length + 1 : table.length));
        if (i < table.length) return table[i];
        if (!esc || i !== table.length) throw new Error('index out of range');
        if (get(1) === 0) return money(get(24));
        var len = get(6), bytes = new Uint8Array(len);
        for (var k = 0; k < len; k++) bytes[k] = get(8);
        return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      }
      function line(label, limit, deductible) { return { label: label, limit: limit || '', deductible: deductible || '' }; }

      var version = get(4), out;
      if (version === 1 || version === 2) {
        var lineKind = get(1);
        if (version === 1 && lineKind !== 0) return null;
        var t = lineKind === 1 ? HOME_V2 : AUTO_V1;
        var priced = [get(1), get(1)];
        var quoteId = 'Q_' + get(32).toString(16).padStart(8, '0');
        var when = EPOCH + get(24) * 60000;
        var esc = version === 2 && get(1) === 1;
        var priceBits = version === 1 ? 16 : 20;
        var basicPresent = null;
        var packages = priced.map(function (on, i) {
          if (!on) return null;
          var annual = get(priceBits);
          if (!annual) throw new Error('no price');
          var same = i === 1 && basicPresent !== null && get(1) === 1;
          var present = same ? basicPresent : t.lines.map(function () { return get(1) === 1; });
          if (i === 0) basicPresent = present;
          var lines = [];
          t.lines.forEach(function (s, k) {
            if (!present[k]) return;
            var limit = value(s.limits, esc);
            var deductible = s.ded || esc ? value(t.deductibles, esc) : undefined;
            lines.push(line(s.label, limit, deductible));
          });
          if (esc) {
            var n = get(3);
            for (var e = 0; e < n; e++) {
              var label = value([], true);
              if (!label) throw new Error('no label');
              var lim = value([undefined], true);
              lines.push(line(label, lim, value(t.deductibles, true)));
            }
          }
          return { annual: annual, lines: lines };
        });
        out = { line: lineKind === 1 ? 'property' : 'auto', quoteId: quoteId, at: when, packages: packages };
      } else {
        return null; // a newer version than this page knows
      }
      var want = crc8(bits.slice(0, at));
      if (get(8) !== want) return null;
      if (bits.length - at >= 6 || bits.slice(at).some(function (x) { return x !== 0; })) return null;
      return out;
    } catch (e) {
      return null;
    }
  }

  function fromB64url(x) { return Uint8Array.from(atob(x.replace(/-/g, '+').replace(/_/g, '/')), function (c) { return c.charCodeAt(0); }); }

  // #z= links are the wire JSON raw-deflated (the quoter compresses them so the QR stays small); #q= links are plain.
  // Unpacked with the browser's own DecompressionStream, capped so a hand-made link can't unpack to something huge.
  function inflate(bytes) {
    var stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    var reader = stream.getReader(), chunks = [], total = 0;
    return (function pump() {
      return reader.read().then(function (r) {
        if (r.done) {
          var out = new Uint8Array(total), at = 0;
          chunks.forEach(function (c) { out.set(c, at); at += c.length; });
          return out;
        }
        total += r.value.length;
        if (total > 16384) { reader.cancel(); throw new Error('too big'); }
        chunks.push(r.value);
        return pump();
      });
    })();
  }

  // The quote in the hash (a promise), or null if there is none or it doesn't check out (the URL is anyone's to edit).
  function readQuote(hash) {
    var c = /^#c=([\w-]{1,400})$/.exec(hash);
    if (c) return Promise.resolve(decodeCode(c[1]));
    var m = /^#([qz])=([\w-]{1,4000})$/.exec(hash);
    if (!m) return Promise.resolve(null);
    var raw;
    try { raw = fromB64url(m[2]); } catch (e) { return Promise.resolve(null); }
    var bytesP = m[1] === 'z' ? (typeof DecompressionStream === 'function' ? inflate(raw) : Promise.reject(new Error('old browser'))) : Promise.resolve(raw);
    return bytesP.then(check, function () { return null; });
  }

  function check(bytes) {
    try {
      var w = JSON.parse(new TextDecoder().decode(bytes));
      var v = w[0], line = w[1], quoteId = w[2], at = w[3], packages = w[4];
      if (v !== 1 || (line !== 'auto' && line !== 'property') || !/^Q_\w{1,32}$/.test(quoteId) || !isFinite(at)) return null;
      if (!Array.isArray(packages) || packages.length !== PACKAGES.length) return null;
      return {
        line: line, quoteId: quoteId, at: at,
        packages: packages.map(function (p) {
          if (p === null) return null;
          var annual = p[0], lines = p[1];
          if (!(typeof annual === 'number' && annual > 0 && annual < 1e6) || !Array.isArray(lines) || lines.length > 40) throw new Error('bad package');
          return {
            annual: annual,
            lines: lines.map(function (l) {
              if (!Array.isArray(l) || l.length !== 3 || !l.every(text)) throw new Error('bad line');
              return { label: l[0], limit: l[1], deductible: l[2] };
            }),
          };
        }),
      };
    } catch (e) {
      return null;
    }
  }

  function cad(n) { return n.toLocaleString('en-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: 0 }); }
  // Monthly = yearly ÷ 12, rounded up so it never understates (as the quoter shows it).
  function perMonth(annual) { return cad(Math.ceil(annual / 12)); }
  function when(ms) {
    var d = new Date(ms), h = d.getHours();
    return MONTHS[d.getMonth()] + ' ' + d.getDate() + ', ' + d.getFullYear() + ' · ' + (h % 12 || 12) + ':' + String(d.getMinutes()).padStart(2, '0') + ' ' + (h < 12 ? 'a.m.' : 'p.m.');
  }

  // Everything below is built with textContent: values from the link are never treated as HTML.
  function el(tag, cls, txt) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (txt != null) e.textContent = txt;
    return e;
  }

  function render(q) {
    app.textContent = '';
    if (!q) {
      var empty = el('div', 'empty');
      var bad = /^#[cqz]=/.test(location.hash);
      empty.appendChild(el('h1', null, bad ? 'This link doesn’t contain a valid quote' : 'See your insurance estimate'));
      empty.appendChild(el('p', 'meta', 'Scan the QR code on your quote summary (the kiosk receipt or the results screen).'));
      var scan = el('button', 'scan', 'Scan your quote’s QR code');
      scan.type = 'button';
      scan.addEventListener('click', openScanner);
      empty.appendChild(scan);
      app.appendChild(empty);
      return;
    }
    var head = el('header');
    head.appendChild(el('h1', null, 'Your ' + (q.line === 'property' ? 'home' : 'auto') + ' insurance estimate'));
    var meta = el('p', 'meta');
    meta.appendChild(document.createTextNode('Quote ID '));
    meta.appendChild(el('code', null, q.quoteId));
    meta.appendChild(document.createTextNode(' · Quoted ' + when(q.at) + ' · Prices may have changed since.'));
    head.appendChild(meta);
    app.appendChild(head);

    var cards = el('div', 'cards');
    q.packages.forEach(function (p, i) {
      var card = el('section', 'card' + (i === 1 ? ' premium' : ''));
      var h = el('h2', null, PACKAGES[i]);
      if (i === 1) h.appendChild(el('span', 'pill', 'More protection'));
      card.appendChild(h);
      if (!p) {
        card.appendChild(el('p', 'ask', 'Ask a broker for this price.'));
      } else {
        var price = el('div', 'price');
        price.appendChild(el('span', 'month', perMonth(p.annual)));
        price.appendChild(el('span', 'per', '/month'));
        card.appendChild(price);
        card.appendChild(el('div', 'year', cad(p.annual) + ' a year'));
        if (p.lines.length) {
          var t = el('table');
          var hr = el('tr');
          ['Coverage', 'Limit', 'Deductible'].forEach(function (c) { hr.appendChild(el('th', null, c)); });
          t.appendChild(hr);
          p.lines.forEach(function (l) {
            var r = el('tr');
            r.appendChild(el('td', null, l.label));
            r.appendChild(el('td', null, l.limit || '—'));
            r.appendChild(el('td', null, l.deductible || '—'));
            t.appendChild(r);
          });
          card.appendChild(t);
        }
      }
      cards.appendChild(card);
    });
    app.appendChild(cards);
    app.appendChild(el('p', 'note', 'ESTIMATE ONLY · NOT BINDING. Coverage is only in place once a licensed broker confirms it with the insurer. Monthly prices are the yearly price divided by 12, before any instalment fees.'));
  }

  // ---- QR scanner: the phone camera reads the quote's QR code. Only the #q=… part of what's read is used, and it's
  // shown here: a code is never followed to another web address.
  var JSQR = 'https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js';
  function loadJsQR() {
    return new Promise(function (ok, fail) {
      if (window.jsQR) return ok(window.jsQR);
      var sc = document.createElement('script');
      sc.src = JSQR; sc.crossOrigin = 'anonymous';
      sc.onload = function () { ok(window.jsQR); };
      sc.onerror = function () { fail(new Error('QR reader failed to load')); };
      document.head.appendChild(sc);
    });
  }

  function openScanner() {
    var shade = el('div', 'scanner');
    var box = el('div', 'scanner-box');
    var video = el('video'); video.setAttribute('playsinline', ''); video.muted = true;
    var status = el('p', 'scanner-status', 'Point your camera at the QR code.');
    var close = el('button', 'scanner-close', 'Close'); close.type = 'button';
    box.appendChild(video); box.appendChild(status); box.appendChild(close);
    shade.appendChild(box); document.body.appendChild(shade);
    var stream = null, stopped = false, canvas = document.createElement('canvas'), ctx = canvas.getContext('2d', { willReadFrequently: true });
    function stop() {
      stopped = true;
      if (stream) stream.getTracks().forEach(function (t) { t.stop(); });
      shade.remove();
    }
    close.addEventListener('click', stop);
    function found(textRead) {
      var m = /#([cqz])=([\w-]{1,4000})/.exec(textRead || '');
      if (!m) { status.textContent = 'That code isn’t an MIB quote. Try the code on your quote summary.'; return false; }
      stop();
      location.hash = m[1] + '=' + m[2];
      return true;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { status.textContent = 'This browser can’t use the camera. Use your phone’s camera app to scan the code instead.'; return; }
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }).then(function (s) {
      stream = s;
      if (stopped) return stop();
      video.srcObject = s;
      return video.play().then(function () {
        var detector = 'BarcodeDetector' in window ? new window.BarcodeDetector({ formats: ['qr_code'] }) : null;
        var reader = detector ? Promise.resolve(null) : loadJsQR();
        return reader.then(function (jsQR) {
          (function tick() {
            if (stopped) return;
            if (video.readyState < 2) return requestAnimationFrame(tick);
            if (detector) {
              detector.detect(video).then(function (codes) {
                if (!(codes.length && found(codes[0].rawValue))) setTimeout(tick, 150);
              }, function () { setTimeout(tick, 300); });
            } else {
              var w = video.videoWidth, h = video.videoHeight;
              canvas.width = w; canvas.height = h;
              ctx.drawImage(video, 0, 0, w, h);
              var code = jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' });
              if (!(code && found(code.data))) setTimeout(tick, 150);
            }
          })();
        });
      });
    }).catch(function (e) {
      status.textContent = e && e.name === 'NotAllowedError' ? 'Camera access was blocked. Allow the camera, or use your phone’s camera app to scan the code.' : 'The camera couldn’t start. Use your phone’s camera app to scan the code instead.';
    });
  }

  if (typeof window.__quoteViewTest === 'function') window.__quoteViewTest({ decodeCode: decodeCode });
  function show() { readQuote(location.hash).then(render); }
  show();
  window.addEventListener('hashchange', show);
})();
