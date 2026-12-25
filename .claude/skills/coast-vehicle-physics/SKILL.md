---
name: coast-vehicle-physics
description: Work on Coastline vehicle physics, manual steering, free roam, traction, braking, drivetrain and chase/cockpit behavior.
---

# coast-vehicle-physics

Work in SI units and the fixed-step simulation. Inspect docs/driving.js, powertrain.js, road.js, world streaming, collision-response.js and camera-rig.js only as relevant. A visible yaw change alone is not free roam: verify actual signed world displacement, correct tile streaming, traffic/collisions, distance/HUD consistency, pause/reset and compatibility. Retain existing forward assisted/manual paths and 50/100 km/h calibration; add opt-in mode when behavior differs substantially. Never remove guardrail/cliff bounds just to permit turns. Use deterministic focused tests, then actual browser entry-point movement. Do not claim an untested mode as playable.

