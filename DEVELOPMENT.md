# Development grid

The next playable milestone is a captain landing at a named berth, watching a carrier unload and selling locally mined cargo. Development agents work from the linked GitHub issues. The issue and its linked PR hold the current status.

| Workstream | Task | Dependency | Acceptance |
| --- | --- | --- | --- |
| World & flight | [Anchor the first freeport to a planetary coordinate](https://github.com/FreddyCreates/Ashen-Reach/issues/1) | None | Add a named berth on the ferric world. Navigate to its marker from orbit, land inside the berth envelope, leave and return to that same coordinate. Verify reload and touch controls. |
| Economy | [Carry one cargo manifest from ship to market](https://github.com/FreddyCreates/Ashen-Reach/issues/2) | First geographic berth | Deliver harvested ore at the berth. Credit the fleet wallet exactly once across retries and reloads. Both the hold and the receiving station must reflect the transfer. |
| Crew & simulation | [Give one independent carrier a persistent route](https://github.com/FreddyCreates/Ashen-Reach/issues/3) | First geographic berth | One named NPC owns a hull, claims a berth, loads actual station stock, flies and unloads. Save mid-leg and resume with the same identity, manifest and destination. Bound offline catch-up. |
| Narrative & spirits | [Make the campaign ending change the next contract](https://github.com/FreddyCreates/Ashen-Reach/issues/4) | Playable opening chapter | Offer a follow-up job determined by the player's first chapter resolution. Give each outcome a distinct material cost and a visible change in a named port. Test both branches and old saves. |
| Real play & release | [Playtest a complete freight run on mobile](https://github.com/FreddyCreates/Ashen-Reach/issues/5) | Berth and cargo transfer | Record device/browser, frame-time percentiles, input issues, touch layout, and a reproducible takeoff-to-sale run. Record desktop or emulated results separately from physical hardware. |
| Embodiment & memory | [Transfer a crew passport between two local saves](https://github.com/FreddyCreates/Ashen-Reach/issues/6) | Persistent crew orders | Version a portable identity and memory format. Import with conflict handling. Verify stable identity, sequence continuity and bounded memory. Demonstrate offline recovery before claiming device federation. |

## One development cycle

1. Read the game plan and current main branch. Inspect open issues and PRs for an existing implementation. Pick the earliest ready issue. A dependency is ready when its acceptance test works on main.
2. Use a branch named `build/issue-N`. A worker finding that branch should resume the existing work or select an independent issue. Put the issue number in the PR body.
3. Implement a complete player path, including entry from the bridge or helm, persistence and recovery. Keep the simulation independently testable.
4. Run `npm test`, `python3 release/build.py` and the release smoke check for the generated ZIP. Exercise the path through the user interface. Record the device, browser, inputs, observed outcome, commit, and anything still unverified.
5. Open or update the PR and link the evidence. Use the GitHub verification workflow to catch packaging regressions. Resolve review feedback on the same branch. Close the issue when its acceptance criteria are demonstrated on the merged build.

## Replaying the mobile freight check (issue #5)

Serve `dist/` locally with `npm start`. Run `node tools/play-mobile-freight.mjs` with `CHROME_BIN` pointing to Chromium and Puppeteer Core 26 available to Node (set `NODE_PATH` to a separate QA installation's `node_modules` if needed). Set `PORT` on both commands to use another port. This optional check uses a fresh browser profile. Set `QA_ORIENTATION=landscape` for an 844 × 390 touch replay. It swipes upward starting on the Warfront button and checks that the Board button is reachable before boarding. The remaining route hit-tests each control after scrolling it into view.

For a handset run, serve the build at a URL reachable from the phone and open `/?freightQA=1` in a fresh browser profile. After the sale, tap **Save freight playtest report** in the exchange. The JSON records frame intervals from the uninterrupted Hearth wormhole descent, the browser and viewport, and the settled manifest, credits, hold and receiving stock. Pausing the descent or hiding the page invalidates that sample. Record the physical device model, orientation and observed input problems alongside the JSON. The game keeps the report in memory until downloaded or the page closes.

To repeat by hand, board the Peregrine and open **Bridge → Hearth harbor → Plot Nacre → Jump to orbit**. Open **Harbor**, use the Hearth Exchange wormhole, and wait for landing clearance. Tap **Extract**, secure gear at N-04, then depart carrying the four brine ice. Hold **Climb** until the HUD reads at least 50 m. Request another N-04 approach, secure gear, enter the mineral exchange, manifest the ice and deliver it. Expect 76 credits, an empty hold and four ice in Hearth receiving.

In the December 3 desktop Chromium 158 touch-emulation run (390 × 844 CSS pixels, DPR 1), every tapped control had a reachable center after scrolling into view. The approach sample contained 911 animation-frame intervals: p50 16.7 ms, p95 33.4 ms and p99 83.3 ms. The sample covers the first assisted descent. Physical iOS/Android input, native scrolling, sustained GPU performance and thermal behavior still need a handset run.

## Replaying the hosted Armada check (issue #39)

Run `node tools/verify-hosted-armada-browser.mjs` with `CHROME_BIN` pointing to Chromium. The replay launches two isolated browser profiles against one temporary authoritative server, joins both captains to the same room, launches the battle, transfers independent Lantern and Ember fleet orders, flies the guest vessel, interrupts its HTTP transport, observes AI relief while the seat is reserved, restores transport and verifies reclaim of the same seat before explicit exit. The first active pilot on each faction commands its AI wing; authority transfers to the next active same-faction pilot when that commander leaves or their inputs lapse. After 750 ms without an input heartbeat, the existing vessel is flown by server AI in either combat mode; reconnect with its current token before the 45-second inactivity lease expires. An explicit menu command carries a neutral reclaim heartbeat atomically with the order, while plain commands do not; faction priority still applies. Reclaim does not reset combat state. Expired tokens cannot retake a seat. The same replay now also kills the hosted Node process after a committed checkpoint, restarts it with the same state directory and port, then checks both still-open browser pages reclaim their original seats and round with retained orders and clock. Captures are written to `qa-output/armada-hosted-host.png` and `qa-output/armada-hosted-guest.png`.

The host and solo lobby can now start an AI-filled 1-, 4- or 12-sector front at 6/12/24 ships per sector. A hosted grand front pre-seeds exactly 2,000 vessels; solo is deliberately capped at 12 sectors. A single server reserves at most 2,000 combatants across rooms by default (allocation, not connected-player certification). Online captains may choose an entry sector and occupy an existing AI vessel physically present there (or leave it blank for automatic assignment). Joiners cannot change the host's selected front; expansion remains possible when every existing ship is occupied and the host has capacity. In the flight menu, track any relay to see actual control and living faction counts, a map track and direction/distance; pilots still fly manually. The hosted browser replay now hosts four sectors/96 combatants, rejoins a guest directly in sector 4, selects relay 2 and navigates across the seam with tactical-map controls. The front is a bounded battle simulation, not a seamless planetary multiplayer universe.

### Single-host crash recovery

`npm run multiplayer` (or `ASHEN_MULTIPLAYER=1 npm start`) keeps authoritative room checkpoints in `STATE_DIR/fleet-rooms` alongside completed battle history. Use a private, persistent writable volume and exactly one server process per directory. The normal `npm start` path remains ephemeral unless that flag is set. Each room saves after creation, join, launch, faction order, leave and lease expiry, plus roughly once per second during play. Files are checksummed, flushed and atomically replaced; credentials are stored only as SHA-256 digests of high-entropy random bearer tokens. Restores rebind simulation references, preserve round, clock, fleet and positions, clear all cached input, and grant AI relief until each existing pilot resumes. The 45-second lease still counts real elapsed time, including downtime. A disconnected host does not simulate while stopped; recovery starts at the last committed tick (normally up to about one second of rollback, longer if storage or the event loop stalls). A storage write failure pauses the room and returns a retryable 503 for structural commands; an unacknowledged operation may or may not have been committed. Corrupt checkpoints or over-budget restored rooms fail startup rather than silently reset. Acknowledged exits remain revoked. Completed receipts retain their original ID and timestamp and can be appended idempotently.

`node --test test/fleet-checkpoints.mjs` kills and restarts the actual Node host, verifies both pilots recover the same advancing round, faction orders, AI relief and seat IDs, kills it again after a guest exits, and checks that the old credential cannot retake the ship. It also covers corruption, budget, classic relay identity, receipt replay and expired leases. This is process-crash recovery, not power-loss proof, replication, distributed failover or continuous simulation during downtime. Synchronous checkpoint I/O needs benchmarking on the target storage before scaling hosting.

Run `node tools/measure-armada-capacity.mjs` to measure deterministic simulation cost separately from HTTP command throughput. The default receipt simulates 2,000 combatants and drives 64 authenticated clients through the HTTP authority. `SIM_COMBATANTS`, `SIM_STEPS`, `HTTP_CLIENTS` and `HTTP_ROUNDS` and `HTTP_FRONT` (1, 4, 12 or max) can be changed for a named host. The receipt is a single-host engineering measurement, not evidence that 2,000 internet players or a particular physical GPU have been certified.

## In-world agents

A playtest agent and an in-world pilot have different jobs. A playtest agent records an observed trip from the user interface. Astra operates on the current flight simulation with game commands, local resources and persistent crew memory. Only accepted simulator events can change possessions, occupancy, mission rewards or ownership.

## Review of the proposed device and memory architecture

| Proposal | Game integration and proof required |
| --- | --- |
| Identity and spatial memory | Keep one crew ID across assignments. Save vessel, order, frame of reference, position, velocity and recent events. Restore mid-trip and verify a single arrival. |
| MEDINA 5D memory | Prototype a versioned adapter for longitude, latitude, radial distance, narrative or relational ring, and simulation beat. Preserve Cartesian coordinates for physics. Compare recall and storage against the existing chronological log on identical missions. |
| Validation and lineage | Define canonical event bytes, sequence, previous digest and authority. Verify tamper detection, duplication, forks and import conflicts before describing receipts as verifiable. Compensation events must handle spent cargo. |
| Capsule, phone or workstation | Keep a portable game passport distinct from device credentials. A future adapter imports a scoped mission and returns signed events. It must prove authenticated handoff and revocation between two real runtimes. |
| Offline continuity | Test restart, device clock changes, repeated replay and 72-hour disconnection with the same initial state. Record catch-up time, divergence and resource use. |
| External services | Device accounts, telecom access and external spending require separate service adapters and budgets. The local game loop uses only in-game assets. |

## Persistent orbital campaign

Hosted 3D Armada rooms may now select Aurelia, Nacre, Veyra or Orison as a strategic theater. A completed immutable battle receipt records the theater, winner, fighter losses and only capital ships that were actually deployed. The shared campaign applies each receipt once. The latest decisive receipt controls that world's orbit; a draw records its losses without flipping ownership. Ordering is deterministic by completion time and receipt ID, so replay after a crash reaches the same strategic state.

Destroyed capitals enter a replacement queue. The next hosted Armada battle at that world starts without those ships; their server simulation entities are marked undeployed and cannot provide support fire or be counted as newly destroyed. The campaign API is read-only at `/api/campaign`. Client POSTs cannot forge ownership. Practice battles and local solo play do not change shared territory.

Run `node --test test/war-campaign.mjs`. The tests complete the actual Armada simulation, settle its authoritative receipt, restart the campaign service, read the HTTP campaign view, reject a forged write, and start the next hosted room with the missing capital. They then advance the real civilian traffic loop until Tavi Chen carries conserved parts from a supplier to the damaged shipyard. Two delivered parts rebuild one capital on a traffic tick, and the following hosted battle deploys that capital at full health. The tests also verify inventory conservation and migration from the older separate campaign checkpoint. `npm test` and the release smoke check cover the complete regression set.

Civilian stock, cargo, shipyard inventory, replacement queues and completed rebuilds now share one atomically replaced universe checkpoint. This prevents a crash between delivery and campaign settlement from duplicating or losing parts. Rebuilding is deterministic and limited to one capital per world per 30-second traffic tick after the required parts arrive.

Current limit: this is single-host persistence, not a distributed galaxy. Parts use the existing neutral freight economy rather than faction-owned supply networks, and shipyards are not yet vulnerable to blockade or raids. A physical browser playthrough and headset/GPU validation remain separate gates.




## Captain-to-campaign sortie (issue #39)

The hangar and bridge Armada action saves the captain's selected hull and current world, then opens the fleet lobby with that hull and founding-world theater selected. The briefing reads the shared campaign. Classic, frontier worlds and solo play remain practice; strategic hosting requires both the round ledger and campaign service. A finished strategic result is confirmed only after settlement succeeds. Return to universe releases the seat before navigation and restores the saved hangar, not the exact flight pose. The match remains a distinct simulation; it does not transfer local combat stats or inventory.

Run `node --test test/campaign-sortie.mjs test/war-campaign.mjs`, plus `node tools/verify-world-browser.mjs` on Chromium. The browser smoke follows the normal bridge entry, launches a Bastion at Aurelia, flies, waits for the real authoritative result, checks the campaign and exits to the original saved hull with the old seat invalidated.

## Shared ground combat and mobile inputs (issue #39)

Local planetary expeditions and hosted Relay Crown use the same fictional pulse/carbine weapon profiles, finite charge and recharge, yaw-ray collision circles, terrain line-of-sight and bounded movement. The offline-only Spirit disruptor is still an owned armory upgrade. Sentinels patrol, seek firing range, strafe and back away or recharge rather than damaging by proximity. They have a 950 ms reacquisition interval between shots, giving the opening expedition a playable difficulty while faction infantry uses the normal weapon cadence. Hosted faction NPCs use those tactics through the normal sequenced, authoritative input and reload commands. The old internal target-ID attack and absolute movement bypasses are removed; online commands cannot choose a victim or submit damage. Both modes have held weapons, short-lived shot tracers, confirmed-hit reticles and firing/damage feedback. On touch, left stick moves/ strafes, right stick aims horizontally and a dedicated fire button retains brief taps. Aim is currently horizontal (no vertical targeting or projectile simulation); models, cover, hit registration, animation and WAN latency still need further physical-device playtests.

Run `node --test test/ground-combat.mjs test/assault-combat.mjs test/war-http.mjs`. The fixed-step control-only expedition replay starts in orbit, takes Relay Crown's wormhole and landing approach, disembarks, fights both moving sentinels, gathers all three samples, walks back to the ship and settles exactly once. Run `node tools/verify-ground-browser.mjs` with Chromium for the mobile-emulated normal path through orbital landing, offline fire/reload and hosted faction enlistment/fire/reload/exit. Screenshots go in qa-output.


## Armada fire control (issue #39)

The shared 3D bolt profile (520 simulation metres/s, 1.15-second lifetime,
0.55-second cooldown) now supplies a read-only constant-velocity intercept
solver in the browser. It uses only nearby snapshot contacts, includes
altitude and velocity, and projects the actual contact, intercept and
firing-axis points through the same flight camera. Target/T cycles live
hostile fighters and deployed capitals; offscreen/out-of-range contacts have
steering text, never clamped or fabricated projected aim points. Alignment
is advisory; the simulation still integrates manual controls and determines
every collision. Vessel emission/hit counters update only at authoritative
discharge and swept contact, survive respawn/checkpoints, and reset on a new
round. The HUD adopts existing counts on join/reconnect without a fake hit.
Target selection is never sent as an authoritative attack command.

Run `node --test test/armada-fire-control.mjs test/fleet-rooms.mjs` for
intercept geometry, filtering, cooldown, observed collision and HTTP
authority. `tools/verify-armada-browser.mjs` uses keyboard and actual emulated
touch targeting/fire in desktop, landscape and portrait; the two-client
hosted check also verifies a real shot after normal hangar entry. This is
fictional manual flight feedback, not real-device, WAN or VR certification.

### Armada spacecraft protection

Peregrine (30 charge, 4 s quiet time, 10 charge/s), Bastion (50, 5 s,
9/s), and Vesper (42, 3 s, 12/s) now have separate rechargeable shields.
The same swept impact that credits a hit first consumes shield and then
applies residual damage to hull. Every hostile hit interrupts recharge;
spirits still repair hull only. Fighter shields refill on respawn/refit
and rematch. Capital durability and Classic combat are unchanged.
Live room checkpoints preserve shield charge, recharge delay and absorption
counter; older Armada saves migrate to empty shields and a normal recharge
delay, rather than granting mid-battle protection. The cockpit exposes
charge, delay and recharge, shows shield separately on hostile fighter
contacts, and flashes blue for confirmed shield-only contact in 3D.
Server inputs cannot assign any of these values. The balance is provisional
until human playtests; no physical-device or WAN capacity claim.

Run `node --test test/armada-shields.mjs test/armada-fire-control.mjs test/fleet-checkpoints.mjs test/fleet-rooms.mjs`,
then both Armada browser smoke scripts and the release smoke. The test
suite checks actual shield-only and overflow impacts, delay boundaries,
recovery/refit, persistence, solo/hosted rules and ignored client telemetry.


## Public Quick Play, objective feedback and round debrief (issue #39)

From the regular hangar or bridge choose Armada, then Quick Play. The Node
server allocates a 24-vessel one-sector practice battle, or atomically
assigns a living vacant AI vessel in an active quick room with more than 25
seconds and less than 24 leading score. Human factions are balanced where
living seats permit. Public quick rooms do not expand or match into custom
or strategic rooms; manual room codes retain explicit faction choice.
A finished quick round offers Next match as a seat release followed by
fresh matchmaking. Manual hosts retain rematch control. This is one
authoritative room host, not global distributed matchmaking.

The local relay's living faction counts, contested/secured status and
distance come from snapshots. Exclusive occupancy earns that vessel
relay hold seconds; real hostile destruction increments losses.
Debrief labels round vessel totals including AI and relief time; it is
not an account rank or reward ledger. No input can supply these results.
The regular solo rounds retain the same simulation and debrief.

Run `node --test test/quick-play.mjs` and `node tools/verify-quick-browser.mjs`.
The Chromium replay traverses the shipped hangar, taps Quick Play in two
isolated touch-emulated browsers, uses the fire control, waits for an actual
finished round, compares final scores, and taps Next match.
Container launch now defaults to persistent online mode with a named
`/data` volume, budget 288, and `/api/health` and `/play` routes.
Docker image build and public HTTPS/physical iOS/Android are separate gates.

## Mobile connected flight and carrier deck (issue #39)

The normal **Launch into open space** path now selects assisted Transit instead of the local 240 m/s combat drive. Left touch stick drives/ strafes, right stick steers and controls lift near the surface. Holding forward ramps the velocity target over 2.5 seconds; releasing ramps back to zero. Brake is a direct hold control (B on keyboard). Combat drive remains a deliberate low-speed mode, and the existing Newtonian mode remains separate. Transit is an explicitly game-compressed drive, not relativistic/orbital realism; motion updates the canonical metre coordinates in small substeps, and the existing terrain contact/arrival logic remains. NAV selects a planetary bearing or local fleet/tender target; LAND opens real assisted descent or the existing berth route. No scene-skip or teleport is used in the new approach.

Each found world's current orbit has a moored friendly fleet tender. Choose Lantern or Ember from the hangar. Faction identity changes AI targeting and projectile allegiance in the local encounter; engine glows identify the sides. Tap CARRIER near the tender and request landing from within 15 km. The approach climbs above the deck, flies through its entry gate, aligns overhead, and descends to the central lane. Boarding requires low relative speed, proximity, height and heading. The actual 3D deck is traversable along its central lane with the same sticks; the parked vessel stays at the landing coordinates and returning within nine metres permits reboarding. This is an open deck, not a ship-wide interior: it is stationary and local/session-only, with a bounded walking corridor and no full hull collision model. Boarding requires the WebGL renderer. A lost or abandoned session does not persist the new carrier berth. Space dust parallax derives from the actual vessel position/velocity; local model haze is intentionally subtle, not fog over distant planets.

Run `node --test test/mobile-universe-flight.mjs test/deep-flight.mjs test/flight-input.mjs` and `node tools/verify-mobile-universe-browser.mjs` using a named Chrome executable. The new tests exercise held thrust across planetary distances, steering/strafe/braking, same-pose landing/boarding/walking/reboarding and faction projectile allegiance. Physical device tests and online shared carrier/station authority are still separate release gates.

### Mobile movement recovery (issue #39)

Following an iPhone/in-app report of no movement, both sticks and the direct THRUST / BRAKE holds now consume native touch identifiers independently of PointerEvent capture. Pointer capture is optional; releases and cancellations are observed outside the control, and native touch supersedes its matching pointer. The visible thrust state reflects current input; short orbital inputs travel immediately, lateral cruise has the same bounded ramp, and combat/near-surface speeds remain bounded. Physics runs on a 25 ms timer rather than waiting for the graphics frame; mobile 3D uses a reduced raster and mesh budget, and rendering/audio failures no longer silently end the animation loop. The compatibility URL is `/?renderer=software`. Existing saves and continuous coordinates are preserved (no position jumps). The mobile Chromium playthrough checks ordinary touch, direct held thrust and native-only touch with pointer capture deliberately disabled, then real carrier deck arrival and return. Physical iOS/WKWebView verification remains required; desktop mobile emulation and synthetic missing-capture coverage are not an iPhone certification.

### Carrier interior transition (issue #39 follow-up)

The carrier deck now has a range-gated aft hatch that enters an enclosed, walkable bridge corridor. The corridor has bounded wall movement, a physical bridge console with collision, and a return hatch that preserves the exact parked flight-deck pose. The bridge-console interaction is a real state transition and receipt, not a scene swap. Run `node --test test/carrier-interior.mjs` and the updated `node tools/verify-mobile-universe-browser.mjs` path to exercise deck → hatch → bridge console → hatch → deck. This remains local/session-only and requires WebGL; multi-deck ship persistence and shared carrier authority remain separate gates.
