# Ashen Reach Desktop
Native Godot 4.5 renderer; not a web wrapper. The first native gameplay lane is Aurelia Relay Crown, using the same authoritative warfront API and canonical terrain as the browser. No separate native universe or duplicated combat rules. Native session credentials are saved locally under the Godot user directory; remote servers require HTTPS.

From repository root:
```sh
node desktop/tools/export-terrain.mjs
npm run multiplayer
```
In another terminal, with Godot 4.5 installed:
```sh
godot --path desktop
```
Choose a faction. W/S move, A/D or mouse aim, left-click fire, F loot, C capture, R respawn, Escape releases mouse. To use a shared server, set ASHEN_SERVER to its HTTPS origin. The current native build covers the ground warfront only; it does not yet port orbital flight, ship interiors, the full armory or campaign. Geometry uses a sampled 2m canonical grid; server height and hit decisions remain authoritative. The native project defaults to Forward+; use --rendering-method gl_compatibility for lower-end hardware.

Windows/Linux exports require matching Godot export templates. CI compiles terrain, runs a headless scene smoke check and exports both desktop builds. No claim of cinematic quality or hardware performance before visual testing.
