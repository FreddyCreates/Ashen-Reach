# Play Ashen Reach locally

1. Extract the complete ZIP into a permanent folder such as Games/AshenReach.
2. Double-click **Play Ashen Reach.html** at the top of the extracted folder. It opens directly in a modern desktop browser on Windows, macOS, or Linux. All game modules, textures, and ship models are included. Hardware acceleration enables the WebGL renderer.
3. Select a hull, board your ship, and visit the bridge to choose a destination.

The standalone edition needs a browser with native JavaScript module and import-map support. Use a regular browser window for persistent progress. Local-file storage behavior varies by browser. Keep the file in the same location and browser profile. Clearing browser data removes this device's save.

## Local web-app mode

For a stable origin with browser-managed saves, use Node.js 20 or later. In the extracted folder run:

```sh
npm start
```

Open **http://127.0.0.1:4178/** and leave the terminal running. Close it or press Ctrl+C to stop. This launch path needs no downloaded npm dependencies. The offline file and localhost URL have separate saves.

With Python 3 installed, `python3 -m http.server 4178 --bind 127.0.0.1 --directory dist` also serves the game from the same origin. On Windows use `py -3` in place of `python3`.

## Hosting and development

Upload the contents of `dist/` to a static HTTPS host, retaining names and directories. The hosted browser UI accesses assets using relative paths. For GitHub Pages, enable **Settings → Pages → Source → GitHub Actions**, then manually run the optional **Deploy game to Pages** workflow. Only run that workflow when you are ready to publish.

Run `npm test` for simulation and mesh checks. To produce a fresh standalone file and source ZIP, run `python3 release/build.py` (Windows: `py -3 release/build.py`). Output goes in `release-output/`. Run `python3 release/smoke.py release-output/AshenReach-0.7.0.zip` to extract, inspect, and exercise the release. Node.js 20+ and Python 3.9+ are used by these development checks.

The package includes an optional, separate observatory service in `server/observatory.mjs`. The playable campaign runs independently and stores its player records in the browser. See README.md for engine and art-pipeline details.

### Continuous flight in 0.6

Board a ship and open Bridge → Free flight, or walk to the helm. Hold the stick forward or W to approach the selected world. The ship levels out near terrain and enters surface drive at three metres of clearance. Keep moving to cross the ground. Climb lifts away. Bearing selects another planet in the same four-body system. Manual steering releases the approach guidance. Turn with A/D, pitch with I/K and lift with U/J. Cruise assist compresses travel time. Toggle Newtonian to coast with gravity and apply thrust directly. Switching drives retains velocity.

## First session in 0.7

After boarding, open **Bridge → The Choir Line** to start the convoy story. For an assisted flight, use **Crew station → Command a landing**. Astra records completed approaches in the Landing atlas. On Aurelia, collect four ferrite below 30 metres. At a clearance of five metres or less, open **Bridge → Field station** to build a service station, or keep the ore for the Nacre repeater. Construction and the repeater each consume four ferrite.

To run freight, keep mined ore aboard, plot Nacre from **Bridge → Hearth harbor**, fly the assisted N-04 approach and secure the landing gear. Open the mineral exchange, load one manifest, then deliver it. Hearth receiving, the reduced ship hold and the exact fleet credit payment persist across reloads.

## Host a Relay War match

Extract the release and run `npm start` in the AshenReach folder. Open
`http://localhost:4178/`, board a ship, and choose **Bridge → Armada · Fleet warfare**. The lobby inherits your selected hull and current founding world. Use Practice or solo with `npm start`; run `npm run multiplayer` with a persistent STATE_DIR for strategic theater battles. A completed strategic result displays confirmation after the server settles it. Return to universe releases the room seat and restores your saved hangar and hull.
Choose a hull and callsign. Quick Play joins a live public 24-ship practice match with automatic faction balance or launches one immediately with AI. It never joins custom/strategic friend rooms automatically. Pick Custom battle for manual faction, sector, front and campaign settings. Your hull applies immediately for a new match and at respawn or rematch after a live takeover. At round end, the debrief shows shared score, vessel eliminations, losses, accuracy and uncontested relay time. Next match releases your old public seat and enters a new live match.
Choose your hull, callsign and online faction (Automatic, Lantern or Ember).
Host a room and share the link or six-character code displayed in the ready room.
Friends can open the invitation or enter the code in Relay War on the **same
server**. Choose the same faction for co-op against AI, or opposite factions
for head-to-head combat. A full selected faction/sector rejects the request
rather than silently placing the pilot on another team. The ready room shows
your actual faction and the total occupied seats per fleet, including reserved
AI-relief seats. Only the host launches. AI fills vacant positions. Each additional
group of six opens another sector of the same battle, up to a room limit of
2,000 seats. This limit is experimental. Local stress tests exceeded the
100 ms input interval at 2,000 seats. Size hosted sessions by measured latency.

In 3D flight, use **Target** (or T) to cycle bounded hostile contacts. The
target panel gives hull, range, left/right yaw and up/down pitch guidance.
The dashed box marks contact position, the diamond predicts where the
projectile must meet it, and the white circle shows the actual firing axis
at that distance. Align circle with diamond, then Fire. The diamond disappears
outside projected view or projectile range; steering is manual. The weapon
readiness and vessel shot/hit counts come from the simulation, not button taps.
HIT flashes only on confirmed impact; moving targets can evade predicted lead.
Counts belong to the current ship in this round, including AI relief; rematch
resets them. No target-dependent auto-aim is applied.

In flight view, hold W to fly off the deck and use A/D to cross sectors.
The tactical map uses absolute directions. The relay moves every 40 seconds.
Holding it for three uninterrupted seconds calls supporting fire. Each sector
contributes an equal share to the fleet score. The first team to reach 30
points wins, or the highest score after two minutes. Clients receive up to
48 ships and 96 shots near their sector, including their own ship.
 The same host can launch a rematch after the result.

For two devices on a LAN, start with `HOST=0.0.0.0 npm run multiplayer` and visit the
host computer's LAN address on port 4178 before copying the invitation.
For hosted play, run exactly one instance of the included Node container with HTTPS
in front of its HTTP port. It defaults to the **persistent multiplayer** entry
point, binds all interfaces, and uses `/data` for durable state. Mount a
named persistent volume at that path. The service accepts the hosting
provider's PORT variable (4178 if unset). Use `/api/health` to verify
`mode: persistent` and `campaign: true`; `/play` opens the fleet lobby directly.
It includes the entire main game, not just a multiplayer API. Example:

```sh
docker build -t ashen-reach .
docker run --rm -p 4178:4178 -v ashen-state:/data ashen-reach
```

Container default `FLEET_COMBATANT_BUDGET=288` is a conservative
aggregate allocation limit, configurable up to 2,000 only after measuring
a particular service. It is not a certified concurrent-player target.
Public HTTPS, persistent volume, instance sizing, operational monitoring,
and account/abuse controls must be verified before commercial launch.
The Vercel and GitHub Pages deployments are static solo-capable clients,
not the authoritative public game server.
For restart recovery, run `npm run multiplayer` and mount a private persistent
volume at `STATE_DIR` (defaults to `./state`). Keep exactly one process writing
that directory. Live room checkpoints preserve the last saved battle, faction
orders and reserved vessels; a browser can reclaim its seat using its current
token within 45 seconds, including server downtime. Battle time does not advance
while the process is stopped. Normal `npm start` without `ASHEN_MULTIPLAYER=1`
keeps rooms in memory. Static hosting and standalone HTML support solo play.
Fleet battles require the running Node server. See DEVELOPMENT.md for
checkpoint limits, recovery behavior and verification.

For a persistent campaign, use the same `npm run multiplayer` launch, choose a
named campaign theater in Relay War, and finish the match. `/api/campaign`
reports orbital ownership, casualties, replacement queues, parts held at each
shipyard and completed rebuilds. Practice battles and solo play do not mutate
shared territory. When a strategic capital is destroyed, the Tavi Chen AI
freighter routes actual parts stock to the damaged world. The shipyard consumes
two delivered parts and rebuilds one capital per 30-second traffic tick; that
capital returns in the next hosted battle. The hosted server persists freight
and campaign changes together. This remains a shared single-host campaign, not
a distributed server cluster.


