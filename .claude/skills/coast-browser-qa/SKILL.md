---
name: coast-browser-qa
description: Verify Coastline browser changes, performance and release quality with reproducible before/after evidence.
---

# coast-browser-qa

Use a small isolated worktree and exact baseline. Scope tests to touched code first; run full applicable QA before a release. Prefer actual browser entry point over synthetic fixtures for visible behavior; test real driving, 50/100 km/h calibration, cockpit/chase, pause/resume/reset, garage, quality transitions and no console/WebGL failures. Match before/after camera/lighting/frame; count actual screenshots, geometry/draw/performance measurements and differentiate hardware FPS from remote capture. Include mobile/Low compatibility or clearly state unverified. Keep source artifacts and logs outside published docs. Do not merge concurrent unfinished work or publish without validated candidate and user authorization.

