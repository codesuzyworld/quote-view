// Shows an MIB insurance estimate from a quote link (the QR on the quoter's results and the kiosk slip).
// The whole quote is in the URL hash (#q=…), so it never reaches the server: no logs, no analytics, nothing stored.
// Format and checks mirror NewAutoQuoter2026 src/quoter/quoteLink.ts (readQuoteLink); keep the two in step.
(function () {
  'use strict';
  var PACKAGES = ['Basic', 'Premium'];
  var MONTHS = ['Jan.', 'Feb.', 'March', 'April', 'May', 'June', 'July', 'Aug.', 'Sept.', 'Oct.', 'Nov.', 'Dec.'];
  var app = document.getElementById('app');

  function text(x) { return typeof x === 'string' && x.length <= 80; }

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
      var bad = /^#[qz]=/.test(location.hash);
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
      var m = /#([qz])=([\w-]{1,4000})/.exec(textRead || '');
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

  function show() { readQuote(location.hash).then(render); }
  show();
  window.addEventListener('hashchange', show);
})();
