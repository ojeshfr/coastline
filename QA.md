# Coastline — acceptance and verification

Scope: a zero-install, 3D coastal highway **free drive**, not racing. Four original vehicles, assisted or manual arcade controls, believable traffic, cockpit/chase camera, keyboard, multi-touch and optional tilt. The root's live browser and the user's physical iPhone are separate test environments; do not treat a DOM mock or simulated viewport as a hardware test.

## Reproduce the non-rendering checks

From the project directory: `node qa-test.mjs` (Node 24, no install). The script imports the actual vendored Three.js and release modules. It does not fetch dependencies, send sensor data or modify the build. Its gzip sum is an estimate, not measured download time; mesh counts include out-of-frustum assets and are not actual WebGL draw calls.

| Slice | Exercise | Pass condition |
|---|---|---|
| Entry point | Resolve HTML assets, static ES imports and CSS | No missing/bare runtime module, duplicate ID or JS parse failure |
| Game loop and UI | Instrument drawing; run actual entry, fixed steps, garage and modal inputs. Repeat with WebGL denied and the actual Canvas2D compatibility renderer | No duplicated/missing control actions, selection persists, scene source switches deliberately, density and graphics independently work, modal focus preserved, no background catch-up |
| Pure speed and steering | 360 s of full throttle per car, coasting/braking, same bend with neutral input in assisted and manual modes | Each advertised maximum reached within 1%; brake never reverses; assisted follows bend, manual drifts and slows at shoulder |
| Road geometry | Compare analytic tangent to finite differences every ~100 m over 200 km | All heights, slopes and coordinates finite; no road/camera tangent mismatch |
| Garage/vehicle geometry | Build every high and traffic model, inspect geometry/index buffers and bounds, build cockpit | Distinct metre-scale meshes, wheel references, positive triangle count, no NaN/index out of range |
| Traffic | Integrate 10,800 fixed ticks (180 s), vary player speed/lane, reset and change quality | Finite counters, pool stable, new-hit events—not a hit every tick |
| Traffic, known encounters | Present a blocked lane, then clear it; simulate same-lane contact, a 2.45 m centreline pass, and a roomy pass | Blocked lane rejected, free lane accepted and completed, following gap stays positive, exactly one appropriate event per encounter |
| Streaming | Cross both sides of a 192 m boundary, skip forward 50 km, return to origin | Visible road/terrain meshes throughout sample, finite buffers, no growing geometry pool |
| Touch/keyboard | Hold two pointers, release one, cancel, lose pointer capture, background/blur and pause | Both axes work independently and no sticky pedal/turn after lifecycle changes |
| Tilt | Reject permission, then grant in mock; rotate, calibrate and age the reading | Touch always usable; neutral after rotation, bounded calibrated steering, stale values decay |
| Controls accessibility | Inspect markup and native buttons | Touch hit zones, instrument labels and menus available in all views; verify focus visually below |

## Browser acceptance (do not imply passed without observing)

1. **Cold launch and error path.** Navigate via the shipped link, not a local development entry. Verify a real 3D view replaces “Preparing the coast,” then settings/garage work. Force WebGL2 creation to fail: the compatibility Canvas2D renderer should use a fresh canvas and remain playable, with an explicit mode indicator. If both backends fail, show a readable explanation. Check there are no missing assets/import errors.
2. **One-minute desktop drive.** Hold gas/W to accelerate; steer with A/D or arrows, brake to zero; outbound/inbound traffic should face/move in opposite directions. Observe curves, lane markings, ocean, cliffs and increasing trip distance. Confirm no repeated false contact notification from one impact. Observe at least one vehicle following/slowing or changing lanes; lack of one in an arbitrary short sample is not proof of a bug.
3. **Interruption.** Open garage/settings/pause while holding throttle; nothing advances behind a blocking panel. Return with no key down; no stuck throttle. Background 5 s, foreground; no giant jump. Reset on verge/in collision; resume on safe pavement with stable camera and no immediate spawn inside another vehicle.
4. **Vehicle/camera.** Select every car, preview before confirming if implemented and test drive; silhouettes/handling should differ. Toggle chase→cockpit→chase. Cockpit dashboard must not obscure the horizon, show remaining player body, or clip against the near plane. Open garage from cockpit: check that vehicle appears in the framed showroom and returning restores the original cockpit projection. Confirm selected car and camera remain sensible across pause, reset, resize, reload as designed.
5. **iPhone 16 Plus or comparable Safari.** Use actual Safari on the phone at landscape and portrait. Test two thumbs (accelerate+steer, brake+steer), slide off a held pedal, interrupt, and rotate both landscape directions. No page scroll, cut-off modal/footer, overlapped notch/home indicator or irrecoverable zoom. A tap should not steer after the finger lifts; switch between assisted and manual and confirm saved steering mode survives reload. Landscape/portrait simulated by desktop is a **layout** test only.
6. **Motion.** Click tilt from explicit user gesture. Grant, calibrate in neutral, tilt both ways in both landscape orientations; change orientation, recenter, then block/deny permissions and confirm touch remains fully usable. Repeated toggles must not multiply event listeners. Embedding can block this feature; prefer the standalone HTTPS Site if needed.
7. **Performance and recovery.** In 3–5 minutes of real use with adaptive graphics and normal traffic, note actual measured FPS, longest visible stutter and device/browser details, not an unlabelled “60 FPS”. Compare low graphics if needed. Repeat changing traffic/time and crossing chunk boundaries. If the display/GPU context is interrupted, show or offer a predictable recovery path. A software renderer's FPS is not a proxy for iPhone or RTX performance.

## Explicit evidence boundaries

- Inputs are event-model tests, not validation of Safari permission UI, physical motion, iOS standalone shell or keyboard accessibility by assistive tech.
- Node mesh buffers are proof of original 3D geometry and a bounded CPU-side scene, not a substitute for screenshot/lighting or GPU frame-time checks.
- A missing permission is never a reason to disable the ordinary touch game. Real-device verification remains a follow-up unless performed.
- Resource choices: cap render pixel ratio, keep traffic/land instances pooled, and avoid per-frame settings/layout work. See [MDN WebGL best practices](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices) and [W3C Device Orientation](https://www.w3.org/TR/orientation-event/).

## Pre-render simulation results

- In a 180 s deterministic traffic run at 60 simulation steps/s, the full 18-vehicle pool stayed at 55 meshes (54 vehicle batches, plus one pooled instanced contact-shadow mesh). Active shadows were checked to equal the traffic count, including after reducing density. Each vehicle has three draw groups at traffic quality. Artificially targeting vehicles produced one collision for continuous contact, exactly one score for a near pass, and no score for a wide pass. A trailing driver rejected the occupied passing lane, changed lanes when clear, and kept a minimum 3.22 m bumper gap in the test queue.
- Original model bounds range from 4.6–4.7 m long and 1.2–1.8 m tall. Each player model has four wheel groups and a distinct silhouette, and can switch to a separately built cockpit.
- In a non-rendering Node sample over 250 consecutive 192 m chunk transitions, generation time was ~4.0 ms median / 8.8 ms p95 at high detail, and ~3.5 / 5.6 ms at low. **Not a game-frame or phone benchmark:** device, image creation, GPU, shader compilation and drawing are not represented.

## iPhone platform evidence

- Apple’s [Safari 15 WebKit release notes](https://webkit.org/blog/11989/new-webkit-features-in-safari-15/) document WebGL 2 on iOS, and [Safari 15.5](https://webkit.org/blog/12669/new-webkit-features-in-safari-15-5/) added native `inert` support. Current iPhone Safari is a suitable target; a supported API is not proof of performance on a particular phone.
- Tilt is requested only after a deliberate tap. The app waits for a real event, so a denied or blocked sensor leaves touch controls available. [Device orientation specification](https://www.w3.org/TR/orientation-event/) and [MDN requestPermission](https://developer.mozilla.org/en-US/docs/Web/API/DeviceOrientationEvent/requestPermission_static) describe the secure-context and gesture requirements.

- Integration regression: low-detail Light/Normal/Busy independently yield **6 / 8 / 12** active vehicles. Mocked drawing checks verify that the shipping simulation pauses under settings, releases held inputs, wakes safely after 60 seconds, changes to cockpit/chase, preserves the selected car and resets it without throwing away trip distance. Keyboard focus wraps inside the garage and remains on its chosen car.

## Integrated acceptance result

At the revised skill-informed release candidate, `node qa-test.mjs` passed **13/13** suites. The two instrumented full-entry runs cover normal WebGL rendering orchestration and forced WebGL creation failure with the actual Canvas2D projection. The latter issued finite, nonempty drawing commands, identified itself as compatibility mode, and passed the same controls, scenario and modal-focus checks. The framerate readout tracked an injected 6.25 Hz wall clock rather than reporting the capped physics rate; WebGL adaptive resolution reduced the actual renderer pixel-ratio argument under sustained slow synthetic frames. Reachable JS/CSS/icon total: approximately 830 KiB raw or 226 KiB gzipped; HTML and server/transport overhead are additional. These checks do not observe physical-device presentation, real GPU frame times, real permission dialogs, or user-specific browser settings.

### Skill-informed follow-up regressions

- All four advertised top speeds (244, 302, 216, 183 km/h) were reached in 360 seconds of uninterrupted full-throttle pure simulation without traffic. Real play includes NPCs and road edges, not this idealised fixture. Coasting and braking lower speed appropriately; braking never produces reverse.
- Starting at -145 m with 22 m/s, hands-off for five seconds: assisted remains on its offset (0.00 m); optional manual steering drifts to -6.62 m, reaches the outer road-edge cushion and slows to 41 km/h. Left/right steering direction and finite state also tested. Both modes are deliberately arcade rather than rigid-body motorsport physics.
- Both instrumented rendering branches retain steering settings, including the saved-manual boot case. Holding acceleration through a modal does not move the car or cause stuck acceleration on resume. A 90-RAF pause fixture renders no more than 24 times (roughly 10 Hz desired maximum over a simulated 60 Hz input sequence).
- Opening the WebGL garage from cockpit switches to the exterior preview projection and hides the cabin. Closing restores cockpit and clears the showroom view offset. The fallback preserves the selected camera. No actual GPU screenshots or hardware tilt are implied by these assertions.

- Latest quality presets in the streamed scenery test (environment only, before visibility culling): Performance 7,922 triangles / 115 instances / 26 mesh batches; High detail 60,460 / 1,689 / 48. The low visual path materially reduces submitted geometry; device frame rates remain unmeasured.
