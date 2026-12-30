# V286 assisted stationary heading guard

Apply only to the recorded exact current V286 driving.js source. This release patch prevents assisted steering from rotating the car at zero speed while preserving approach, terminal braking and manual mode. The older repository runtime is not substituted. All 12 native A/B cases and 4,466 CPU traffic ticks passed; baseline yaw reproduced, candidate zero yaw. No assets changed. See regression.cjs and verification.json.
