# Fixed rendering bounds

Fixed 720p/1080p choices cap the physical buffer at the requested landscape or portrait bounds even on large CSS viewports. The normal auto density and the 3x upper ratio limit remain unchanged. `docs/render-resolution.js` matches the deployed preimage and is edited directly. The historical `docs/fallback.js` does not match the deployed file: apply `fallback.patch` solely to the exact SHA-256 preimage in verification.json, not to historical source. No hardware FPS claim.
