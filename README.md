# Voxel GP (working title)

A voxel-style F1 racer for mobile and desktop browsers, built with Three.js and hosted on GitHub Pages.

**Play:** https://achallakiran.github.io/F1/

## Status: Phase 9.6 village polish (build 0.18): Phase 9 complete

- Sonpur Village Run: compound walls with gate pillars and wooden gates around many house yards (one leaf swung open).
- Chulhas (clay stoves with a pot and firewood) in yards and in front of hamlet huts, with pale cooking-smoke wisps drifting in the breeze (not built in Performance scenery).
- Villagers on the flat roofs along the road jump and cheer when cars pass (also in replays).
- Hand-painted braking boards: limewash with a terracotta border, blue numbers and Devanagari numerals (१०० / २०० / ३००).
- All inside `bonus/village/`; the only core change is a generic `def.look.boards` hook. Removal test repeated: the game runs without the folder.

## Phase 9.5 replays and photo mode (build 0.17)

- REPLAY on the results screen: the whole race, every car, with TV trackside, chase, high chase and cockpit cameras. Play/pause, 1× / 2× / 0.5×, a timeline to scrub, LAP › to jump to the next lap, and ‹ › to follow any car.
- Photo mode from the pause menu or the replay: drag to orbit the car, pinch or scroll (or − / +) to move closer, filters Normal / Warm / Black & White / Vivid, HIDE for a clean screen (tap to bring the buttons back), SAVE shares the picture on phones or downloads it on desktop.
- Replays stay in memory only (about 0.2 MB per lap) and are gone when the next race starts.

## Phase 9.4 rival personalities (build 0.16)

- Every rival has a racing style: Aggressive (Marsh, Okoye), Defender (Varenne, Duarte), Smooth (Reiter, Holmström), Rookie (Tanabe, Raman), Veteran (Quintero, Ekdahl). The style changes how they pass, defend, make mistakes, start and pick tyres, inside the chosen difficulty.
- Defenders (and sometimes others) move across once per straight to cover the inside of the next corner when you are right behind them.
- Team radio about rivals: who is closing and how they race, who is defending, who has pitted around you.
- Season nemesis (from round 2): the rival closest to you on points gets a pre-race briefing, radio when places change on track, a NEMESIS tag in the standings and a head-to-head line on the results.
- Tap a name in the timing tower to see that driver's card; the garage team card shows each driver's style.

## Phase 9.3 championship season (build 0.15)

- New **Season** mode on the title screen: Kestrel Bay → Porto Lumen → Pinecrest Ring → Halo Speedbowl under lights, with the Sonpur village run as an optional 5th bonus round.
- Choose laps (3/5/7) and rival level once; all ten drivers score real points (25-18-15-12-10-8-6-4-2-1, none for a retirement) and the drivers' standings show who moved up or down after each round.
- The season is saved, so you can stop and continue later; Abandon asks for a second tap. After the last round the championship top three go on the podium and your best season is remembered.
- Upgrade points are still earned in every season race.
- Phase 9.2 (build 0.14): walls and fences now cost speed when you scrape them, and a hard hit can break the front wing.

## Phase 8.4 balance (build 0.13)

- ADA Studios intro: the tap now starts the thunder and zap sounds on phones too (it listens for a click, like Voxel Bikes; a touch press alone does not unlock audio on iPhone).
- Rivals overtake properly: a car that pulls out to pass now commits to the move instead of drifting back behind.
- Rivals develop their cars as you upgrade (Medium up to +1.2%, Hard up to +2.5%), so Hard stays a fight with a full car. Difficulty also sets rival engine strength, so Easy/Medium/Hard differ on the oval too.
- Upgrades are cheaper: 15 / 30 / 55 points (a full car is 500 points, about 11-20 races on Medium).

## Phase 8.2 forest hill circuit (build 0.12)

- New track: Pinecrest Ring (3.65 km, 17 corners, 24 m climb): start straight, climb through the esses to a blind crest, downhill esses, a steep 18° banked hairpin, back up, a long fast sweep, the dunes and a 15° banked last corner onto the straight.
- The land rises and falls with the track (terraced voxel hills), pine forest with clearings, sand dunes, spectators standing on the slopes, four grandstands. Morning brings a close dawn mist.
- Race setup lists five tracks; in portrait the track buttons are in two columns.

## Phase 8.5 phone performance (build 0.11)

- Graphics setting now AUTO (default) / QUALITY / PERFORMANCE. AUTO watches the frame rate in races and steps down (85% resolution → no shadows → 70% resolution) or back up; if a device settles low, the next race also uses lighter scenery.
- PERFORMANCE: 70% resolution, no shadows, lighter scenery (fewer trees, simpler town and village props, lighter fields) and a smaller crowd.
- Crowd figures rebuilt from solid blocks: same look, about 2 million fewer triangles. Triangles drawn per frame dropped from 2.3-3.4 M to about 1.1-1.2 M (Quality) and 0.7-1.0 M (Performance).

## Bonus stage (build 0.10)

- Bonus track: Sonpur Village Run (3.14 km) through a big Indian village: earth-coloured road, terracotta-and-white kerbs, wooden picket fences, round mud huts with white motifs and thatch, tile-roof cottages, flat-roof houses with a cot on the roof, tin sheds, a temple by its pond, the great banyan at the hairpin, the bazaar and fair ground, fields to the hills, a canal, a mango orchard, the well and hand pump, cows, buffaloes and goats (decoration), villagers, and a mechanic's-yard pit lane. Birds, temple bells and a dhol at the finish.
- It is a separate module in `bonus/village/`. To remove it: delete that folder and the import line in `src/main.js`.

## Phase 8, part 1 (build 0.9)

- New track: Porto Lumen Street Circuit (2.4 km harbour street circuit): walls close to the road, harbour with yachts, pastel town climbing the hill, the square at the top, downhill hairpin, a tunnel (darker, engine echo), harbour chicane, pool section and the last hairpin.
- Best lap and best race time per track, saved; shown on the race setup screen. NEW BEST LAP banner.
- Live delta to your best lap from lap 2 (green ahead, red behind).
- Ghost car: a see-through replay of your best lap (Race setup → GHOST ON).
- Fixes: portrait upgrades panel no longer hides the car; podium cars stand on a riser behind the steps.

## Phase 7 (build 0.8)

- Upgrades: earn points in races (championship points + 5 for finishing, ×1 / ×1.5 / ×2 for Easy / Medium / Hard rivals) and spend them on engine, aero, brakes, tyres and cooling (3 levels each). The car rises on a lift in the garage while you shop.
- Race setup screen: the circuit as a turning tabletop diorama (banked sections glow orange, pit lane in green) with lap length, corners, max bank and climb, plus track, laps, rivals, assists, tyre, sky and time.
- Podium after each race: top three cars and drivers on the steps, trophy, confetti, with the results beside it.
- Flow: intro → title → garage (upgrades) → race setup → race → podium.

## Phase 6.5 + Phase 7 start (build 0.7)

- Game opens with the ADA Studios intro, then a title screen: your car cruising down the pit straight past a waving crowd. Menu: Quick Race, Garage & race setup, Settings.
- The ADA Studios intro is a separate reusable module in `modules/ada-intro/` (see its README); other games can load it from this site.
- Assists presets (Easy / Standard / Pro): braking assist, a painted racing line (red = brake), smoother touch steering. The AI picker is now called RIVALS.
- Braking boards (300 / 200 / 100 m) before the big corners.
- Friendlier edges: more grip on grass, wider kerbs, walls you slide along. Warm tyres from the start; the tow fades in braking zones; rivals give more room on lap 1.
- Pit stops: never forced (puncture gives a flashing PIT icon; optional auto-pit setting), BOX THIS LAP ✕ to cancel, gentler takeover, limiter only in the lane, 120 km/h limit, shorter lane, quicker repairs. About 9.5 s lost per stop (was 12–13 s).

## Phase 6 (crowd, sound, weather, lighting)
- Crowd: ~3,000-4,000 instanced voxel fans; home stand in the player's colours with flags; stand/cheer/gasp/Mexican wave; flares at the start, confetti and flares at the finish; reactions to overtakes, battles and incidents near each stand.
- Sound (Web Audio, generated): engine by rpm/throttle with shift cuts and pit limiter, Doppler pass-bys for the nearest cars, tyre squeal, kerb rumble, gravel, wind, rain, crowd murmur/cheers/gasps, start beeps, wheel guns, radio clicks. Sound on/off in pause.
- Weather: Dry, Cloudy, Rain, Changing. Wet track (darker, glossy, puddles), rain streaks, spray behind rivals, rain lights; Intermediate and Wet tyres; AI and the strategist switch tyres when it rains or dries.
- Lighting: Morning, Afternoon, Sunset, Night (oval only, floodlights); sun glare.
- Marshal posts with waving yellow flags at incidents and a YELLOW FLAG warning on the HUD.
- Graphics setting: Quality / Performance (shadows, crowd density).

## Phase 5 (pit stops, wear, damage)
- Tyres: Soft / Medium / Hard with per-corner wear, temperature window and an end-of-life cliff; start tyre picked in the garage.
- Fuel load, engine temperature (tow and dirty air heat it up), brake fade.
- Damage: front wing halves break off with flying voxel debris, rear wing damage, punctures with rim sparks; rare reliability faults (misfire, gearbox, hydraulics).
- Real pit lanes on both tracks with entry/exit roads and 100 km/h limiter; PIT icon to box this lap; pit board (tyres, wings, fuel) while driving down the lane; voxel pit crew in team colours.
- AI strategies (start tyre, stop lap, undercuts, damage stops), PIT and tyre letters in the tower, stops in the results.
- HUD: car status panel (tyre wear colours, wings, fuel, engine temperature, warnings) and team radio messages.

## Phase 4 (race core)
- Full races: 10-car field (player + 9 AI teams), 3 / 5 / 7 laps, Easy / Medium / Hard AI, chosen in the garage.
- AI: racing line + speed plan per track, team-based pace, overtaking, side-by-side space, defending by line, start reactions, occasional mistakes.
- Racing: car-to-car contact, slipstream on straights, dirty air in corners, track-limits warnings with +5 s penalties.
- HUD: position, lap x/N, timing tower with gaps, minimap with banked sections, position/final-lap/limits banners, chequered flag, results with upgrade points.

## Phase 3 (driving, cameras, icon HUD)
- Icon-only race controls (steer, brake, throttle, pause, camera) in one SVG style; icons in pause menu and garage.
- Five camera views via the camera icon: chase, high chase, cockpit (onboard), TV trackside towers, top-down. Choice is remembered.
- Driving: automatic 8-speed gearbox with gear + rev readout, weight transfer (trail braking), catchable oversteer, kerb strikes, steering assist Low / Medium / High.
- Effects: speed lines, camera shake, voxel tyre smoke, skid marks, gravel and grass spray, sparks, brake glow.

Keys: C = change camera.

## Phase 2 (track engine + test drive)
- Track engine: closed spline with per-point width, elevation and banking, sampled every 1 m. One table drives visuals and physics.
- Generated voxel circuits: road, kerbs, gravel/grass/tarmac run-off, sponsor walls, start gantry with lights, grid boxes, pit lane with team garages, grandstands, dunes, trees, sea, clouds.
- Kestrel Bay Circuit (3.5 km seaside road course, banked sweeper and final corner, crest) and Halo Speedbowl (2.4 km tri-oval, 28° / 15° banking).
- Test drive: start lights, lap timing, banking-aware handling, chase camera that rolls with the banking, touch + keyboard controls, pause menu.

Drive controls: arrows/WASD (Space = brake), P or Esc = pause, R = reset car to track.

## Phase 1 (foundation)
- Fixed logical resolution (1280x720 landscape, 720x1280 portrait), letterboxed, no zoom.
- Part-based voxel F1 car builder: body, front wing, rear wing and four separate wheels (for later damage and pit stops).
- 10 fictional teams with distinct liveries.
- "Garage Diorama" viewer: turntable, cut-away walls, drag to orbit, camera presets.

Controls: drag to orbit, ‹ › or arrow keys to switch team, camera button or `C` to cycle views.

## Run locally
Any static server, e.g. `python3 -m http.server`, then open http://localhost:8000.
