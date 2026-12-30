# V286 manual transmission keyboard fallback

The repository branch does not yet contain the exact V286 runtime. This release patch therefore targets the verified V286 source rather than replacing its older incompatible controls module. Apply only to bytes with the recorded baseline SHA-256. `git apply controls.patch` repairs key events whose code is empty while retaining physical Q/E, controller and focus behavior. The patch was applied to V286 and matched the tested candidate byte-for-byte. See verification.json and controls-regression.mjs. No assets or unrelated source files are included.
