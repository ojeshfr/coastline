# Snapshot failure handling

The deployed main.js is newer than the historical docs/main.js. The same scoped change is applied to both; main.patch applies only to the exact deployed preimage below.

- Baseline SHA-256: `98f7916f4d65f39754ec0fb569dde652ee7ab7d8b55acfe52e68fbb98640753e`
- Candidate SHA-256: `78176c3b26ed921172a4db68038578b4414869c576b2109e9ae56811af6b4392`
- Baseline: synthetic Node and Chromium tests reproduced invalid `data:,` success and stale prior snapshot after an exception.
- Candidate: 48 Chromium scenarios (two viewport sizes, both renderer call paths using synthetic canvas input) verify valid PNG, empty URL, wrong MIME, blank payload, renderer throw, zero-size canvas, null context, and recovery. Rendering internals are unchanged.

Run `node test.cjs <extracted-captureRoad-function.js>`; `browser-test.cjs` accepts the same input with playwright-core installed and CHROME_PATH set to an available Chromium executable.
