# quote-view

Shows an MIB insurance estimate from a quote link: the QR code on the quoter's results and on the kiosk receipt.

The whole quote (prices and coverages; no personal details, no insurer names) is in the link after `#c=` (compact
code, ~26 characters), `#z=` (compressed) or `#q=` (older plain links), so it never
reaches the server: no logs, no analytics, nothing stored. Plain HTML, CSS and JavaScript, no build step: host the
folder as is (GitHub Pages).

The link format and checks mirror `src/quoter/quoteLink.ts` in NewAutoQuoter2026 (`readQuoteLink`). Keep them in step.

The quoter points its QR codes here with `VITE_QUOTE_LINK_BASE` (its `.env.local` / kiosk build).

The compact code's format and the rules for changing it are in NewAutoQuoter2026 `docs/quote-code.md`. Released
versions never change. `node test/run.mjs` checks every golden code (`test/quote-codes.json`, copied from the quoter's
`tests/fixtures/quote-codes.json`) still opens to exactly its quote.
