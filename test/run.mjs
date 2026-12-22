// node test/run.mjs: every golden code (copied from NewAutoQuoter2026 tests/fixtures/quote-codes.json) must open to
// exactly its quote. Run it after any change to quote.js, and copy the fixture over whenever the quoter adds codes.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const here = new URL('.', import.meta.url);
let api;
const window = { __quoteViewTest: (x) => (api = x), addEventListener() {} };
const document = { getElementById: () => ({ textContent: '', appendChild() {} }), createElement: () => ({ appendChild() {}, addEventListener() {} }), createTextNode: () => ({}) };
vm.runInNewContext(readFileSync(new URL('../quote.js', here), 'utf8'), { window, document, location: { hash: '' }, Promise, atob, TextDecoder, Uint8Array, Blob, console, Math, Date, JSON, Array });
const { vectors } = JSON.parse(readFileSync(new URL('quote-codes.json', here), 'utf8'));
// The viewer keeps '' for "no limit / no deductible"; the quoter leaves the key out.
const norm = (q) => q && { ...q, packages: q.packages.map((p) => p && { annual: p.annual, lines: p.lines.map((l) => ({ label: l.label, limit: l.limit || '', deductible: l.deductible || '' })) }) };
let bad = 0;
for (const v of vectors) {
  const got = JSON.stringify(norm(api.decodeCode(v.code)));
  const want = JSON.stringify(norm(v.quote));
  if (got !== want) { bad++; console.log('FAIL', v.name, '\n  got ', got, '\n  want', want); } else console.log('ok  ', v.name, `(${v.code.length} chars)`);
}
if (api.decodeCode(vectors[0].code.slice(0, -2) + 'AA') !== null) { bad++; console.log('FAIL edited code was accepted'); } else console.log('ok   edited code refused');
process.exit(bad ? 1 : 0);
