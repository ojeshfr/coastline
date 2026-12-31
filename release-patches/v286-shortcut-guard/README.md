# V286 camera/reset keyboard shortcut guard

Apply `main.patch` only to the exact deployed `main.js` identified in `verification.json`. The repository's historical docs runtime must not be substituted for the live build. The guard follows the existing I/H modifier, composing, repeat, and editable-target checks. Browser copy/reload shortcuts no longer trigger the vehicle camera/reset actions; ordinary C/R and the camera button remain available. No simulation, asset, audio, or map changes.

The exact patch was applied against a temporary copy of the verified production file and the resulting SHA-256 matched the candidate. Browser A/B used the actual public game and the proposed handler; a separate uninstrumented candidate check exercised desktop and mobile camera flows. Mobile here means browser emulation, not a physical iPhone.
