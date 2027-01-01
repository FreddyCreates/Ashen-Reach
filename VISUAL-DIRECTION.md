# Ashen Reach — visual production standard

The owner-approved cinematic renders define the target, not proof of current rendering. Preserve the existing playable engine. Never substitute a static image for navigable geometry or fabricated telemetry for simulation.

## Nacre exterior
Hero silhouette: monumental ivory pylons and arch, basalt cliff terraces, wet ocean, amber runway lamps, orange cranes, freighters and blue exhaust. Build the landing corridor in the planetary tangent frame, a named physical pad, a visible approach beacon and persistent hull occupancy. A dock request must validate distance, speed, altitude and clearance. Fly to the pad and return to the same hull without a hidden relocation.

## Flight and cockpit
Reference: cockpit descent over Kestral Cliffs. Charcoal canopy ribs, layered instrument panels, restrained cyan/amber lines, live velocity, clearance, radial speed, target and hull. The first pass adds these instruments to continuous flight. Next: actual 3D cockpit mesh with PBR materials, canopy reflections, physical display textures, camera-relative geometry, atmospheric lighting, terrain shadows and clouds. Heading currently represents an absolute world-frame vector angle, not geographic compass north. Replace with local tangent heading before navigation certification.

## Freeport
Reference: Nacre departure market. Walkable hangar with parked vessel, refit desk, cargo bays, departures board, civilians and active freight. Signage follows actual locations, departures follow real manifests, repairs and trades mutate shared ledger. No decorative buttons or fake population.

## Graphics gates
Capture real renders at named coordinates in chase, cockpit and on-foot views. Compare composition, geometry, lighting, materials, visual density and readability against reference art; measure desktop/mobile frame pacing and memory. Preserve software fallback. Test both camera modes, touch and keyboard input, destination behind camera, pause and resize. No claim of cinematic parity until measured visual review. Use the [original reference archive and checksum manifest](game-design/references/README.md) for the comparison. The main README gallery uses existing game assets, not those targets.

## Orbital warfare reference pass — December 2026
Target: panoramic planetary horizon, dark twin-aperture capital hull, segmented armor, opposing wedge fleet, industrial carrier decks, blue engine halos, warm launch strips. Preserve server coordinates and room authority. Background ships must not be represented as participating pilots unless backed by simulation state. Hull-loss flashes derive from observed HP changes; no fabricated kills. Capital hulls are procedural and not yet destructible entities; their support fire is the existing relay mechanic. Verify on desktop and mobile against reference frames, measure actual frame pacing, and expand simulation-backed battle density before claiming parity. Current server sectors are 2D simulation with 3D presentation; true six-axis flight and 2,000 concurrent human clients are not certified.

Armada hosting selects 6, 12 or 24 simulation-backed ships per sector (24 by default in the browser). The server still sends a bounded neighborhood, and all ship kills and movement are server-owned. This is increased simulation density, not a concurrent-user performance certification.

### Armada flight engine
Browser hosts now default to opt-in 3D Armada, with classic relay preserved for compatibility. Six independently commanded axes, damped finite acceleration, altitude, swept projectile collisions, role-driven AI and destructible capital support are server state. Capital hit volumes are approximate spheres, not mesh-exact collision. The new mode is still bounded by sector edges and is not yet a unified interplanetary world. Chase camera follows the ship orientation. Do not claim visual parity or distributed capacity until measured.

Fleet command orders are host-authorized for the host's faction only and alter server bot roles. Completed match receipts are immutable single-host files when ASHEN_MULTIPLAYER=1, readable via /api/fleet/history; active rooms are still ephemeral. Planet shading now uses existing baked spherical terrain and weather rather than repeated tiles. Distributed room recovery, mesh-exact collision and visual certification remain open.

Browser smoke harness: node tools/verify-armada-browser.mjs (CHROME_BIN points to installed Chromium/Chrome). Uses real server rooms, keyboard flight, faction orders and desktop/mobile screenshots. A passing smoke test does not certify visual fidelity or physical device frame rates.

Mobile regression correction: universe remains the primary entry. Armada is an optional bridge mode. Full-viewport combat, independent analog move and steer sticks, touch cancellation, and tucked-away command panel replace the button grid. Verify portrait and landscape with real touch input; world and match remain separate simulation contexts.

Startup hardening: preserve the original universe and show a real startup/recovery screen with the existing hull artwork while modules initialize. A fresh Canvas2D surface handles WebGL constructor or render failure; explicit ?renderer=software is supported. Added direct launch into open space, existing touch controls and a full-world startup/boarding/free-flight test. This does not establish the exact iOS failure cause or cinematic parity.

The existing journey now uses a camera-relative Three.js orbital renderer with textured worlds, visible chase hull, simulation-backed local AI encounter and dual analog touchscreen controls. Terrain descent retains existing physics and renderer. Encounter state is session-local, not networked. Cinematic parity is not certified.

### Medina Games orbital material pass

Shared deterministic metal albedo/bump/roughness maps, tapered capital armor, perimeter windows and belly structure replace bare slab faces. A star-free spherical nebula plus separate sharp star points eliminate overstretched baked star sprites. World-orbit sun and planet rotation stay in the inertial frame while the pilot steers; the atmosphere responds to both limb angle and illumination. Orbital combat impact flashes are derived only from simulation HP loss. Armada reuses the same assets and retains the software-renderer resolution cap. These are real in-engine geometry and shader changes, not concept art. Physical device/GPU performance and high-end cinematic parity still require verification.

### December 31 rendering quality pass

The shared armor atlas is now 256² with a generated tangent-space normal field in addition to albedo, bump and roughness. Capital plating, carrier slabs and fighter hulls consume the normal field with a restrained scale so panel relief survives close orbital camera work without changing authoritative collision or ship state. Orbital and carrier projectile presentation uses instanced tapered cylinders with additive engine-colored halos instead of flat cubes; direction and impact accounting remain server/simulation-derived. Both orbital views use a common raster budget: software fallback is capped at 520k pixels, low-power devices at 1.05M, and the normal tier at 2.1M (with a 2,048px edge cap), preserving portrait/landscape aspect while avoiding an unbounded device-pixel-ratio cost. The budget and texture invariants are covered by `test/render-budget.mjs` and `test/celestial-render.mjs`; browser and physical-device visual parity remain separate gates.
