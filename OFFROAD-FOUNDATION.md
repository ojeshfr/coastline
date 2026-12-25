# First coastal pull-off

Free roam can leave the highway at the first scenic pull-off, between z = -152 and -40 metres. The existing guardrail, cliffs and pavement remain intact. Terrain height, grip and drag use a shared continuous surface model. Collisions with the existing pavilion, benches and other fixtures are rejected; contact movement is bounded by physical travel, including terrain height.

## Verify

Run `node qa-offroad.mjs` and `node qa-v27-free-roam.mjs` from the checkout. The focused suite covers slope and grip continuity, collision recovery, reverse and highway re-entry, High/Low and compatible camera behavior. Existing free-roam regression tests cover ordinary road boundaries, high-speed pull-off contact, steering, reversing, traffic and streaming.

## Limitations

This unlocks the first designated pull-off only, not unrestricted off-road travel or a city street network. Compatibility rendering retains simplified geometry. Additional regions must share the same terrain, drivability and obstacle model and pass their own collision tests before activation.
