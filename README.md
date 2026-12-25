# Coastline
A browser-native coastal free-driving game: authentic perspective 3D geometry via Three.js, smooth arcade handling, dynamic day/night, NPC lane following and safe lane changes, four selectable cars, cockpit/chase views, distance and close-pass stats.

## Run
Serve docs on a static HTTP server. No build step, network dependency or server-side data store. The bundled Three.js library is MIT-licensed; see docs/vendor/THREE-LICENSE.txt. The procedural road, AI traffic, vehicle fallback meshes and interface are original local code. High-detail cars include original Coastline models, licensed CC0 3DAssets.dev alternatives, and the credited CC BY 4.0 Car Concept derivative; asphalt, rock and ground textures are CC0 by Poly Haven. Exact provenance and SHA-256 or original source checksums are shipped in docs/assets/cars/ATTRIBUTION.txt and docs/assets/environment/ATTRIBUTION.txt. All assets are local, with no runtime hotlinks.

## Controls
- Laptop: W/A/S/D or arrows, Space brake (or handbrake in Sport/Drift), C close/wide/cockpit, R reset, Escape pause.
- Phone: left/right steering, gas and brake touch buttons; optional tilt in Pause > Drive settings, with permission and calibration.
- Garage: choose from four vehicles.
- Settings: adaptive/high/performance 3D or compatibility 2D graphics, cinematic speed effects, light/normal/busy traffic, dynamic or fixed lighting.

The default Free roam handling lets you drive either direction along the coast road: slow down and hold full lock to turn around, or hold brake while stopped to reverse. Choose Assisted in settings for curve-following arcade handling, Manual for steering-controlled yaw and shoulder penalties, or Sport / Drift for grip-limited dynamics and handbrake. Capture an actual road snapshot from the pause menu, then use the download link. This is not a validated motorsport physics simulator. WebGL2-capable devices render actual 3D meshes; browsers without WebGL2 use an explicitly labelled compatibility renderer. Optimized for mobile, but physical iPhone frame rates require device testing.

## QA
Run node qa-test.mjs from this directory for deterministic CPU integration checks. See QA.md for detail and limitations. No user telemetry leaves the browser.

High visuals add original detailed coastal districts, clear-coated hero paint, a locally bundled CC0 sky reflection and player-tracked sunlight shadows. The cinematic chase camera responds to speed, lateral movement and impacts, with a reduced-motion override.

## Full HD and calibrated speed
Desktop defaults to a 1080p internal render target, fitted within a 1920×1080 or portrait 1080×1920 bounding box without stretching. Settings also offer 720p and Adaptive resolution (recommended on mobile). The graphics-quality and resolution controls are independent.

This release uses local CC0 photographic foliage cutouts and a real high-only asphalt normal atlas; low-quality rendering retains its cheap material path. Driving distances are integrated in world metres from m/s, not from a visual scroll multiplier. The fictional garage classes have individually calibrated launch/brake behavior; the chase camera's optical flow reflects physical speed rather than exaggerated zoom. All model, foliage and road texture provenance is included in docs/assets.

## Cockpit, countryside and traffic
The driver-eye view uses original, locally bundled high- and low-detail cockpit meshes with a slim windshield frame, steering wheel, dashboard trim, console and decorative mirrors. Each fictional car has a distinct instrument face and trim. Speed is based on simulation metres per second; gear and RPM come from the game’s simulated automatic powertrain, not a certified mechanical model. The steering wheel follows steering input. The cabin loads only when cockpit view is active, with an immediate procedural fallback and safe quality switching. The compatibility renderer has its own lightweight cockpit and does not fetch the 3D cabin.

High-detail coastal districts now include photographed CC0 masonry along cliff-cut roadside walls and more varied native-style vegetation and rocks. Traffic classes have distinct cruise profiles, visible turn indicators and smoother, checked lane changes. Night driving uses improved forward lighting. See QA.md for regression results and real-browser verification limits.

## Real terrain elevation
The highway now follows a continuous analytic elevation profile, bounded to a gentle 4.375% grade, with true three-dimensional travel and traffic orientation. Scenic overlooks, viaducts, retaining walls, vegetation and road markings align to the graded surface; ocean level stays fixed. Both driving cameras and the Canvas compatibility projection follow the actual terrain. Vehicle speed and braking calibration are unchanged; the grade changes spatial motion and alignment, not the underlying engine's force curve.

## High-detail exterior, horizon and transmission
High graphics/garage can now load the adapted CC-BY-4.0 Car Concept GT exterior or Coastline's original sculpted Alta SUV, each with separately animated wheel pivots and material treatment. Exact source provenance, license and changes are in the accompanying car asset attribution files. On low quality or a failed load, the earlier optimized models remain available. A high-only across-bay mountain silhouette adds distance and marine haze, with one streamed mesh and no additional network requests.

The automatic powertrain now uses fictional six-/seven-speed ratios, wheel-coupled RPM and smooth gear shifts with a small actual accelerator torque dip. It is deliberately simplified rather than a full engine simulation. The cockpit and HUD share the engaged gear and real sim speed. Run `node qa-test.mjs` and `node qa-hero.mjs` for the release and focused exterior regressions.

## Sport drift, close/wide cameras and changing weather
Choose Sport / Drift in Steering for grip-limited vehicle dynamics, throttle-driven rear slip on the performance cars and a real handbrake (Space or the touch handbrake). Countersteer and release throttle to recover; steering is not locked to the centerline. Assisted and Manual remain available. The automatic transmission and true spatial speed remain shared. The hill-aware camera cycles Close chase, Wide chase and Cockpit with C, and drift-aware chase can be disabled in Settings.

Weather changes continuously across clear, partly cloudy, overcast, rain and clearing conditions, or can be selected independently of time of day. Procedural cloud layers, coherent sunlight, horizon haze, bounded rain, and weather-related fog change together. The four HUD modes keep physical cockpit gauges visible, and the desktop route strip depicts the actual local highway geometry. The 2D compatibility path supports both chase styles and weather tint/limited rain without requiring 3D assets. Run `node qa-test.mjs`, `node qa-hero.mjs`, and `node qa-v9-added.mjs` to check the combined release.

## V10 desktop detail and driving feedback
High quality uses a water-coated asphalt material, locally irregular puddle masks, grade-aware drainage, and actual weather wetness. This is environment-reflected PBR water coat, not a screen-space mirror of roadside objects. Dry drifts leave short-lived tire scrub marks and smoke; wet surfaces emit spray instead. These use actual rear-wheel state and a bounded two-draw pool, not score or speed exaggeration.

The original Alta Trail SUV has refined lamps and panel seams; the original Vela R exterior has a lower sports-car silhouette, detailed lamps, vents, body seams and wheels. The exact model bytes are validated before use in High or the garage, with previous model and procedural fallbacks. Low and traffic retain their cheaper representations.

On wide desktop chase view, the RPM sweep and redline follow the automatic powertrain. In Display settings, the optional local Performance inspector reports active-frame cadence and latency, CPU callback/submit time and GPU timing only when the browser provides the required extension. It sends nothing. Pause/Resume and pointer camera controls return focus to the road so Space works for driving; keyboard menu activation remains accessible.

Settings > Sound & local radio accepts audio files you are authorized to play. The native local playlist stays in memory and is not uploaded or saved. No songs or streams are packaged. V27 packages one recorded effect, rain on a car windshield ([Rain on car windshield #2](https://bigsoundbank.com/rain-on-car-windshield-2-s1297.html) by Joseph SARDIN, BigSoundBank, [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)), heard after Enable sound while driving in rain. No engine, tyre, or wind recordings are packaged.

Additional QA: `node qa-hero.mjs`, `node qa-v9-added.mjs`, `node qa-render-perf.mjs`, `node qa-audio.mjs`, `node qa-chase-instrument.mjs`. GPU-specific and owner-device audio playback still require browser testing.

## V11 driving surfaces and scenic detail

Grip now responds to actual grade and weather. Combined longitudinal/lateral tyre demand, load transfer and surface wetness affect braking, acceleration and Sport drift. The same fixed simulation ticks drive weather transitions, grip and traffic. AI traffic uses more cautious cruise speeds and headways on wet roads. This remains an arcade driving model with calibrated physical behavior, not an OEM-certified simulation.

Desktop High adds licensed CC0 real cliff photogrammetry and terrain relief, textured plaster and roof tiles, lit village windows, and bounded near-grass/wildflower detail. The wet road retains its dielectric coating and receives a restrained night-only brightness/retroreflective marking treatment. A new licensed CC BY 4.0 sedan joins the original High GT/Vela/Alta variants. A revised original High cockpit includes a sculpted live gauge hood, recessed vents and steering-wheel centering band. All four cars keep actual automatic powertrain readouts. Low and Compatibility retain lower-cost geometry and materials.

A small FPS badge shows measured active drive rendering cadence; it starts blank until a real interval is observed and resets across pause/hidden gaps. Turn it off in Display settings or choose Immersive HUD. The garage identifies whether a detailed model is loading or a standard/basic preview is active. No telemetry leaves the browser.

Additional targeted tests: `node qa-surface.mjs`, `node qa-relief-loader.mjs`, `node qa-night.mjs`, `node qa-garage-preview.mjs`.

## Coastline V12 visual and driving polish
High desktop scenery now uses additional CC0 coastal rock scans, layered erosion-shaped mountains, and weather-coherent analytic ocean shading. Paint and glass reflect the current sky palette rather than a fixed daytime HDR alone; this is PBR environment shading, not hardware ray tracing or reflections of nearby objects. Tyre shadows follow actual wheel positions and body pitch/roll reflects fixed-step tyre loading. Sport gear holding and relative-speed traffic impacts preserve metre-based travel and more natural lift-off. Close traffic retains detail while distant cars use a bounded geometry budget. The High cockpit adds sculpted unbranded steering-wheel geometry, wrapped grips and finer stitch detail, with selectively illuminated night readouts. Low and compatibility paths remain supported. See QA.md for measured scope; hardware frame rates depend on the device.

## V13 — regional coastal journey
Five connected original coastal regions now vary exposure, moisture, woodland, terrace planting and path/ground materials along the existing metre-calibrated road. High adds original district wayfinding, layered marine clouds and directional sunset haze, a texture-finished Sculta cottage with a terrain-fitted foundation, terraced slopes and weather-coherent foliage light. The garage hides frozen NPC meshes, shadow patches and lamps while preserving all traffic state. New source-based exterior and cockpit work remains separate until it passes visual and geometry acceptance. Current visuals use procedural noise, local PBR normal/roughness textures, approximate ambient/contact occlusion, PCF soft directional shadows, Fresnel/environment reflections and ACES filmic tone mapping. Additional true planar reflection, caustics, screen-space AO and HDR glow are isolated experiments, not enabled in this release; atmospheric scattering and fog are bounded approximations, not hardware RTX.

## V14 — deeper woodland and coastal landmark detail
Desktop High opens a sheltered woodland valley, adds original contour-following foliage stands, and uses four real CC0 forest/mineral ground color and normal maps in the existing terrain draw. The new detailed first lighthouse and attached keeper's house are adapted from a CC0 asset, grounded on the actual coastal shelf and loaded only near its landmark. The previous models remain the automatic fallback. Directional shadows use a stable light-space texel target to reduce crawl, and a shallow-shelf sunlight caustic approximation follows actual terrain depth.

Display > Scenic reflections is an optional actual reflection capture of the nearby coastal scene. It is off by default, limited to High desktop chase, capped resolution and refresh rate, and only active in eligible views when frame budget permits. It is not hardware ray tracing. Screen-space AO and emissive glow remain experimental, gated off in the public build; no extra postprocessing render targets are active by default. Existing Low and Compatibility paths stay available. See QA.md for verified checks and distinctions between software diagnostics and real hardware.

## V15 - coastal woodland and harbour detail

High quality now uses six individually sourced CC0 tree and shrub species, each baked from its actual 3D source into three angular views. Additional site-specific woodland and sheltered stands retain the same foliage draw pools. The coast includes terrain-founded pitched cabins, formed W-profile guardrails, chamfered timber pier decking, a tiled lookout pavilion and a detailed CC0 yacht at the first harbour. Original procedural models remain available as fallbacks, and native model requests bind the browser fetch receiver to prevent a silent fallback.

Shallow ocean colour, foam and the distant horizon follow actual coastal geometry and sunlight; the optional default-off reflection uses perturbed surface directions rather than a flat mirror. Exact terrain surface search and omission of provably zero-weight distant noise reduce CPU construction work while preserving the same geometry. This remains a stylized Three.js browser game, not hardware ray tracing or a full physical water simulation. Low/Compatibility stay available and original logo-free car prototypes remain separate pending visual acceptance.
## V16 - richer groundcover, coastal material and weather detail

The High setting adds deterministic near-ground fern, mixed grass, juniper, lavender, heather and oat-grass clusters from six photographed CC0 models, using one bounded instanced draw. Two surveyed valley cuts receive original founded dry-stone retaining structures. Coastal scanned rock edges feather into their host terrain, and small crossed ocean-wave spectra replace broad directional reflection bands while preserving shore geometry and the same texture sample count.

Rain trails now follow real vehicle-relative velocity and, in the High rainy night cockpit, softly scatter the existing headlamp beam without pretending there is a windshield surface. Directional warm twilight, rising anti-solar shadow and progressively visible stars use the same sky atlas and no extra passes. The terrain cache reuses exact per-row geographic calculations; fixed-step driving and supported Low and Compatibility paths remain unchanged. No new vehicle body prototypes are enabled until actual visual and cabin geometry acceptance.
## V17 - shaped coastal landing, inland sward and marine haze

Desktop High adds actual seaward limestone material variation and bounded terrain-face relief, relocates coarse shoreline stacks away from the existing harbour landing and berth, and replaces flat placeholder launches with formed open wooden hulls, thwarts and working moorings. The existing detailed yacht, pier, original road, protected shore profile and Low geometry are retained.

Landward gentle slopes use original sourced grass/soil colour and normal maps blended into the current terrain shader. Three small authored shrubs-and-tree compositions frame actual existing mature tree anchors rather than blanket scattering. The existing High rainy/overcast atmosphere gains a bounded altitude-aware coastal haze treatment with weather-coherent land and water visibility. Clear and Low retain the previous path; no extra volumetric pass or actual hardware ray tracing is claimed. New individual car prototypes remain staged until visual and physical acceptance.
## V18 - grounded near-tree detail, road wear and village landmark

High quality adds one true source-model olive at a specific grove anchor, with rooted trunk, branches and textured leaf clusters. The original foliage card remains the far or missing-asset fallback and continues to cast its existing shadow. Source model material response is calibrated against the existing dynamic canopy lighting rather than adding a light or a second texture sample. High card foliage receives bounded leaf-only backlighting and neutral-night behavior; original atlas, alpha threshold and Low are unchanged.

A restrained dry asphalt treatment adds traffic-polished tracks, subtle surface patches and dusty edge variation without changing lane geometry, paint positions, road normals or wet-road shading. An original terrain-founded stone chapel and bell tower replace one ordinary village house; no new material pass is added. The current physics and garage options are retained. New individual car and private reflection prototypes remain offline until their own visual and mechanical acceptance.
## V19 - physical cliff shelves and woodland-edge succession

The High seaward escarpment uses graded existing terrain cross-sections to form broken resistant rock shelves and a lower erosion bench, rather than adding new triangles or a texture-only illusion. Protected shore/toe/road/harbour geometry, existing boat placements, Low and current collision behavior are unchanged. The exposed shelf material is still a stylized approximation.

Seven small, contour-following undergrowth pockets frame existing mature tree and shrub anchors. New bracken, grass and dry edge clusters use the existing sourced groundcover pool, with bounded active instances, no extra shadow caster or draw. Existing trees, original cover plants, sightlines, and the deliberately open stretch remain preserved. No new cars or private graphics experiments are enabled.
## V20 - layered remote headlands and natural tree contact

High distant terrain uses two authored coastal headlands, distinct asymmetric crests and three existing depth layers with the same remote mesh budget and haze shader. Open near-water gaps and protected offshore islets are retained. Mature foliage roots remain grounded; obsolete above-terrain hexagonal color patches are removed from existing prop geometry, allowing the actual terrain texture and original tree shadows to supply contact naturally. The same local road, plants, olive, coastal shore and Low path remain unchanged. Distant geology is still intentionally stylized; no new prototype cars are activated.
## V21 - limestone continuity and woodland substrate

High seaward erosion benches retain their physical terrain geometry and now blend into the surrounding limestone through bounded surface tags rather than a continuous brown ribbon. Existing shoreline, harbour, road and Low geometry remain exact. High inland meadow and mature tree crowns use a bounded canopy-aligned soil and grass field with the existing texture samples and vegetation pool: under-canopy earth gives way to open sward without replacing the real foliage shadows. No new draw or texture is introduced. The visuals remain stylized; no new cars or held graphics experiments are enabled.
## V22 - coastal cloud relief and distant limestone

High sky cloud banks retain the existing atlas and sampling budget with a bounded directional light/shade response. Distant headlands use their existing terrain and material noise to distinguish exposed limestone from sheltered woodland. Original weather, haze, sky colors, horizon and Low remain intact. These are modest native-tested visual refinements, not new volumetric clouds or hardware ray tracing. Current cars and driving physics remain unchanged.
## V23 - a founded village forecourt and real nearby woodland shrubs

The first village now has a connected stone pedestrian forecourt clipped into its actual terrain, and three original grounded dry-stone terrace walls around the existing orchard. The chapel, houses, vegetation, road and coastline remain intact. High quality replaces at most the three nearest existing hazel cards with real, rooted CC0 wood and leaf geometry; the original cards remain the fallback and distant vegetation. Low is unchanged. No new car prototype or private reflection experiment is enabled.
## V24 - original second village olive-press farmstead

One generic house at the second village has been replaced with a grounded original olive-press farmstead, combining a lower hall with real deep stone arches and a hipped keeper residence. The existing road, orchard, neighboring cottages, shoreline, terrain and material batches remain intact. The experimental grass overlay is intentionally excluded because its actual driving-view improvement did not justify added geometry. Existing grass, cars and Low remain unchanged.
## V25 - open-sided coastal rockfall gallery

A 48-metre original rockfall gallery on the first headland gives the route an overhead shelter with six open sea-facing bays and seven grounded columns. Existing road, rails, collision, cliff scans and shoreline are unchanged. The High rain effect uses the actual solid roof sections to intercept physically blocked falling drops, while allowing open-side and portal ingress. Road wetness and driving physics are unchanged; original Low and exterior rain paths are retained. Private experimental lamp reflections and vehicle prototypes are not enabled.
## V26 - clearer wayfinding and coherent driving instruments

The first harbour approach sign is placed on the nearest safe visible seaward shoulder, behind the existing rail, using its original size and atlas. Existing road, shoreline, cliff scans, vegetation and Low geometry remain unchanged. Chase speed, gear and tachometer now share one fast telemetry snapshot; the WebGL cockpit duplicate HUD mirrors the actual painted physical LCD, preserving its original High/Low paint budget. Compatibility cockpit uses the current drawn frame. Physics, acceleration, camera, and slow route/statistics refresh are unchanged.