// Shows an MIB insurance estimate from a quote link (the QR on the quoter's results and the kiosk slip).
// The whole quote is in the URL hash (#q=…), so it never reaches the server: no logs, no analytics, nothing stored.
// Format and checks mirror NewAutoQuoter2026 src/quoter/quoteLink.ts (readQuoteLink); keep the two in step.
(function () {
  'use strict';
  var PACKAGES = ['Basic', 'Premium'];
  var MONTHS = ['Jan.', 'Feb.', 'March', 'April', 'May', 'June', 'July', 'Aug.', 'Sept.', 'Oct.', 'Nov.', 'Dec.'];
  var app = document.getElementById('app');

  function text(x) { return typeof x === 'string' && x.length <= 80; }

  // The quote in the hash, or null if there is none or it doesn't check out (the URL is anyone's to edit).
  function readQuote(hash) {
    var m = /^#q=([\w-]{1,4000})$/.exec(hash);
    if (!m) return null;
    try {
      var bin = atob(m[1].replace(/-/g, '+').replace(/_/g, '/'));
      var bytes = Uint8Array.from(bin, function (c) { return c.charCodeAt(0); });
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
      empty.appendChild(el('h1', null, 'No quote in this link'));
      empty.appendChild(el('p', 'meta', 'Scan the code on your quote again, or call us and a broker will help.'));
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

  render(readQuote(location.hash));
  window.addEventListener('hashchange', function () { render(readQuote(location.hash)); });
})();
