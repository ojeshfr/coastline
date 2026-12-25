---
name: coast-traffic-geometry
description: Refine generic traffic car silhouettes and near/far LOD in Coastline while protecting driving performance.
---

# coast-traffic-geometry

Inspect docs/cars.js nearTrafficGeometry and distantTrafficGeometry, setTrafficVisualDistance and docs/traffic.js. Preserve class footprints, lane logic, braking/indicators, LOD hysteresis and player vehicles. Improve silhouettes via roofline, windshield/pillars, tapered hood, wheel arches, recessed lights, cabin separation and original unbadged details. Limit new draws and triangles; share materials and geometry. Run qa-traffic-near.mjs, qa-traffic-lod.mjs and qa-garage-traffic.mjs where applicable. Compare actual matched chase/cockpit view at near and far distances; report draw/triangle counts and distinguish render preview from gameplay.

