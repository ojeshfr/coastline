# Coastline
A browser-native coastal free-driving game: authentic perspective 3D geometry via Three.js, smooth arcade handling, dynamic day/night, NPC lane following and safe lane changes, four selectable cars, cockpit/chase views, distance and close-pass stats.

## Run
Serve docs on a static HTTP server. No build step, network dependency or server-side data store. The bundled Three.js library is MIT-licensed; see docs/vendor/THREE-LICENSE.txt. The procedural road, AI traffic, vehicle fallback meshes and interface are original local code. High-detail imported cars are CC0 models by 3DAssets.dev; asphalt, rock and ground textures are CC0 by Poly Haven. Exact provenance and SHA-256 or original source checksums are shipped in docs/assets/cars/ATTRIBUTION.txt and docs/assets/environment/ATTRIBUTION.txt. All assets are local, with no runtime hotlinks.

## Controls
- Laptop: W/A/S/D or arrows, Space brake, C camera, R reset, Escape pause.
- Phone: left/right steering, gas and brake touch buttons; optional tilt in Pause > Drive settings, with permission and calibration.
- Garage: choose from four vehicles.
- Settings: adaptive/high/performance 3D or compatibility 2D graphics, cinematic speed effects, light/normal/busy traffic, dynamic or fixed lighting.

The default assisted arcade handling follows road curves while the player controls acceleration, braking, lateral steering and overtaking. Choose Manual in settings for steering-controlled yaw and shoulder penalties. Capture an actual road snapshot from the pause menu, then use the download link. This is not a validated motorsport physics simulator. WebGL2-capable devices render actual 3D meshes; browsers without WebGL2 use an explicitly labelled compatibility renderer. Optimized for mobile, but physical iPhone frame rates require device testing.

## QA
Run node qa-test.mjs from this directory for deterministic CPU integration checks. See QA.md for detail and limitations. No user telemetry leaves the browser.

High visuals add original detailed coastal districts, clear-coated hero paint, a locally bundled CC0 sky reflection and player-tracked sunlight shadows. The cinematic chase camera responds to speed, lateral movement and impacts, with a reduced-motion override.
