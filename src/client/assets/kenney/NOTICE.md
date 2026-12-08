# Selected Kenney assets

These seven original asset files were selectively extracted from the project's supplied `assets/3d_models.zip`. The adjacent manifest records exact archive paths, SHA-256 hashes, byte counts and model measurements. The archive itself is not served to browsers.

- Car Kit: `car-kit/race.glb` and `car-kit/Textures/colormap.png` — [Kenney Car Kit](https://kenney.nl/assets/car-kit).
- Racing Kit: `racing-kit/treeSmall.glb`, `barrierRed.glb`, `barrierWhite.glb`, `pylon.glb` and `flagCheckersSmall.glb` — [Kenney Racing Kit](https://kenney.nl/assets/racing-kit).

Kenney distributes these packs under [Creative Commons CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/). See [Kenney licensing support](https://kenney.nl/support). Attribution is optional; this notice preserves provenance. No Kenney logo is included. The project's own source-code licence does not replace the assets' CC0 status.

Payloads are unmodified. Runtime scale, origin normalization and visual rigging do not affect authoritative racing geometry or physics. The Car Kit model uses its own local palette; the Racing checker texture is embedded in its GLB. All selected model materials are lit PBR materials; the Racing files' unused top-level unlit declaration is not a material binding.

The in-game race-lite model is derived from the same Kenney Car Kit under
CC0. Its wheel meshes are simplified and palette colors are baked into
vertices. To rebuild (Blender 5.2):
`blender -b -P scripts/bake-race-car.py -- src/client/assets/kenney/car-kit/race.glb src/client/assets/kenney/car-kit/race-lite.glb`.
