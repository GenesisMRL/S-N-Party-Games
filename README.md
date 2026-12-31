# S&N Party Games

A multiplayer browser party game. The TV shows the game, and phones join through a QR code and act as controllers.

## Stack

- **client/**: Vite + React + TypeScript (TV screen, landing page, phone controller)
- **server/**: Node + Express + Socket.IO (rooms, players, game state)
- **shared/**: protocol types and the mini-game registry, used by both

## Getting started

```bash
npm ci
npm run dev
```

- Open `http://localhost:5173` on the TV and choose **Start a room**. The QR code appears on screen.
- Scan the QR code with a phone on the same Wi-Fi network. The phone opens the controller page and asks for a name.
- Pick a game on the TV and press start once the player count is in range.
- To control the TV from a phone without joining as a player, scan the separate **TV remote** QR code. The remote can configure and start games, pause or resume a game, return to the lobby, and remove players.
- The TV can remove a player from its lobby list (✕, then confirm), or from the player list shown while a game is paused. The remote can remove players at any time. Removed players see a notice on their phone and can join again straight away. Anyone with this private QR code can control the room, so share it only with trusted people.
- Rooms start in **Island day**. The TV or its paired remote can switch to **Island night** at any time. The theme applies to the whole room, including players who join later, and stays selected when you return to the lobby.

When opened on `localhost`, the TV uses the server's LAN address for the join link. Otherwise it uses the address shown in the TV browser. If a local QR code points at the wrong address, check that the TV and phones share a network.

**Rendering quality.** The 3D scenes adapt to the TV browser. By default (auto), the starting quality tier (`high`, `medium` or `low`) is chosen from the device's pixel ratio, CPU cores, memory and screen size. If frames stay slow for about two seconds, the TV steps down a tier; after a long smooth period it may step back up. Lower tiers reduce the render resolution, turn off antialiasing and shadows, and draw fewer particles. To force a tier, open the TV with `?quality=low`, `?quality=medium` or `?quality=high`, for example `http://localhost:5173/tv?quality=low`. The choice is saved in that browser; open `?quality=auto` to return to automatic quality.

## Deploying to Netlify

1. Import the repository as a new Netlify project on a Free plan. Leave the base and package directories at the repository root; the server entry must be discovered at `netlify/server/index.mts`, not inside the client workspace.
2. Deploy using the settings in `netlify.toml`: Node 24, `npm ci && npm run build`, and `client/dist`. The configuration skips Netlify's automatic npm installation and performs a clean install during the build because this repository contains tracked, platform-specific dependencies. Netlify builds the React app and deploys the Socket.IO server using [Netlify Server](https://docs.netlify.com/build/server/).
3. Open the deployed site on the TV. Phones can join using its public QR code; they do not have to be on the same Wi-Fi.

The `/api/network` endpoint may return `localhost` on Netlify; public join links use the TV browser's address instead. Socket.IO uses `/socket.io/connect` so Netlify routes its requests to the server.

Netlify Server is in early access and consumes Free-plan credits while running. The Free plan pauses projects when credits are exhausted; consult [Netlify's current limits and pricing](https://docs.netlify.com/build/server/). This configuration limits the server to one instance because rooms live in its memory. It is not designed for horizontal scaling.

DeadShift scores use a site-wide [Netlify Blobs](https://docs.netlify.com/build/data-and-storage/netlify-blobs/) store and persist across deploys. Deploy previews and production share that leaderboard; use a separate Netlify project for isolated testing. No storage credentials are needed on Netlify.

Netlify closes WebSocket connections after 30 minutes on the Free plan. The app attempts to recover rooms after a brief interruption, with a 45-second grace period; games continue running during that time. Lobby snapshots (room code, players, theme, language, selected game and party standings) are saved to the `party-rooms` Netlify Blobs store, so after a restart or new deploy the TV and phones can rejoin the same room in the lobby. Games in progress are not saved and return to the lobby. Snapshots expire after 12 hours.

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Run the server (port 3001) and Vite (port 5173) together |
| `npm run build` | Build the client into `client/dist` |
| `npm start` | Run the server, serving the built client |
| `npm run typecheck` | Type-check the server and client |
| `npm test` | Run server and client unit tests, including the WCAG contrast check for both palettes |
| `npm run test:e2e` | Run the Playwright smoke tests (TV and phones play every small game, settings sync) using the installed Google Chrome; starts `npm run dev` if it isn't running |

## Cinematic art roadmap

The cinematic passes cover the island landing/TV lobby and all seven games. The island uses original procedural vegetation, beach shells, seabirds, crabs, and animated shallows. Island Day shows a sunset; Island Night adds moonlight, stars, and beach bonfires. Phone controllers follow the room's palette without changing gameplay cues. Reduced motion keeps the scene still. Hosting, joining, and scanning a QR code do not depend on WebGL.

| Screen or game | Art to produce | Animation and readability to verify |
| --- | --- | --- |
| Island hub and TV lobby | Vegetated coastal terrain, lighthouse, wildlife, and textured surf; illustrated key art for each game card | Slow camera orbit along a shallow arc behind the menus; host and join actions, both QR codes, and game selection must stay readable |
| Reaction Race | Original open-wheel cars, cockpit detail, floodlit circuit and distinct trackside props | Launch, braking, shifting and dodging; the reaction signal must never wait for the renderer or an animation |
| Trivia Royale | Original 3D broadcast set with phase-specific cards, wager chips and tower props; podium standings and segmented score towers | Phase and reveal cues, score deltas, and tower impacts; rules, questions, answers and clocks stay in HTML over a static set when WebGL is unavailable |
| Paranormal Village | Instanced timber cottages, lanterns, a misty village square, illustrated key art and seeded period portraits | Dusk, moonlight, dawn and public loss cues; night steps share one look and the scene never consumes private roles or targets |
| Doodle Duel | Procedural wood, pencils, coffee and stamp in a 3D TV desk; illustrated fallback and a separate, flat SVG drawing surface | New paper, correct-guess and vote reveals use the frame and sidebar without animating over live ink; phones don't render the 3D desk |
| DeadShift | Weathered quarantine blocks, locked gates, industrial buildings, armored survivors and three monster silhouettes | Walking, reload poses, tracers, and grenade shockwaves; live tactical-map fallback keeps the match visible without WebGL |
| Gunrunners | Canyon circuit, original armored buggies, scrap signs, wrecks and pickup crates | Wheel spin, suspension, drift dust and boost exhaust; one WebGL renderer serves all driver views, with the original 2D views as fallback |
| Tower Blasters | Layered rock relief cut from the live terrain, armored figures, shields, and coin models | Shot trails, impact rings, and debris follow server state; the 2D battlefield remains available without WebGL |

For each pass, stage the assets and cue animations against the existing game rules. Keep renderers lazy-loaded on display routes, reuse materials and geometry, default phones to lightweight controls, and provide reduced-motion and non-WebGL fallbacks for new scenes. Verify at 1080p TV and portrait/landscape phone sizes, including maximum player counts and repeated game-to-lobby transitions. Performance targets for the production passes: a 30 fps floor on a representative low-end TV browser and no measurable delay to controller inputs or cue visibility from rendering.

## Party standings

Each finished game awards party points to its top three (3, 2 and 1; tied players share a place). Games with team winners (Paranormal Village, team Tower Blasters) give 3 points to every winner, and DeadShift gives every player 1 point plus 1 for every 5 rounds survived, up to 3. Standings appear in the TV lobby; **End the night** shows the champions' podium and can reset the scores.

## Accessibility

Player colours use a colour-blind-safe palette, and each character carries a shape mark so players can be told apart without colour; Tower Blasters teams also show a symbol. The TV lobby has a **Large text** toggle that scales the interface by 125% and is remembered on that TV. Reduced-motion preferences stop non-essential animation.

## Adding a mini-game

Games are listed in `GAMES` in [shared/src/index.ts](shared/src/index.ts). A game with no implementation shows a placeholder when started.

Each player gets a randomly generated character on joining. The TV uses it in the lobby and in game portraits, figures, and vehicle cockpits.

### Trivia Royale

Everyone answers multiple-choice questions on their phone. The TV and phones show the rules before each of the three acts. The TV host or paired remote starts the act, and a countdown appears on both screens for timed stages.

On the TV, scores stay visible in a side panel for the whole game. Each question and its result (correct answer, vote counts and the fastest correct player) appear as a pop-up over the studio.

**Act 1: Theme rounds.** Three rounds of 6 questions each. At the start of each round, players vote on a theme from three options (most votes wins, ties are random). The easy **General Knowledge** theme is always one of the options while it still has questions. Correct answers score 500–1000 points, more for answering faster. A wrong answer or no answer scores 0. Nobody is eliminated.

**Act 2: High stakes.** Six random questions, half of them from General Knowledge on average. Before each question, only its theme is shown, and each player bets any whole number of points they have (up to their full score). A correct answer doubles the bet. A wrong answer or no answer loses the bet.

**Act 3: The tower.** Towers are measured in blocks. The leader after Act 2 starts with 100 blocks, and everyone else gets 40–100 in proportion to their points. Random questions follow with no question cap. Every question has a 10-second answer window. While it is open, each tower loses blocks until its owner answers: 2 blocks per second, plus 0.5 more per second with every question. A wrong answer knocks off 10 blocks. The window ends early only when every player still in the game has answered. The fastest correct answerer picks another tower to topple (-15 blocks). Because damage is fixed and the decay keeps speeding up, towers always fall eventually.

After each question, any tower that reaches 0 blocks falls and that player is out. If every tower falls on the same question, the tallest tower before that question survives (ties are broken at random). The game ends when one tower is left standing, and that player wins. Players who leave mid-game keep their score and stop playing.

The rules are a first pass and can be tuned. Question timers for acts 1 and 2 are 15s, and the topple pick is 10s. Decay, penalty, and elimination constants are at the top of the engine. Engine: [server/src/games/trivia-royale.ts](server/src/games/trivia-royale.ts). Questions: [server/src/games/trivia-questions.ts](server/src/games/trivia-questions.ts), with one file per category in [server/src/games/trivia-bank/](server/src/games/trivia-bank/). The bank has 10 categories with about 100 bilingual questions each, plus 150 easy General Knowledge questions.

**Language.** The host picks English or Portuguese (pt-PT) in the TV lobby. The language applies to the TV and is the default for phones. It can only be changed in the lobby. Each phone can also choose its own language on the join screen or in the phone lobby. The choice is remembered on that device, and Trivia questions and answers on that phone use it too. Doodle Duel words always use the room language, because guesses are checked against them. UI strings live in [shared/src/i18n.ts](shared/src/i18n.ts).

### Paranormal Village

A replica of Werewolves of Miller's Hollow for 8 to 18 players. In the TV lobby, the host toggles special roles (Seer, Witch, Little Girl, Cupid, Hunter by default, plus the others). The game deals Werewolves and Simple Villagers for the rest, using a fixed werewolf count per player total. Setup is rejected if the special roles do not fit.

Each night, roles act in order on their phones: Cupid, Actor, Wise Monkey, Seer, Spy (Little Girl), Werewolves, Mighty Wolf-Mother, Witch, Colossus. The day has a 2-minute debate that ends early when everyone is ready, then a vote, with Devoted Servant, Hunter, and Scapegoat resolving on top of it. Public views never show who is still awaited, so roles do not leak. The engine is [server/src/games/paranormal-village.ts](server/src/games/paranormal-village.ts), with shared types in [shared/src/paranormal.ts](shared/src/paranormal.ts).

Timers exist for every stage (the rulebook has none), so an idle phone cannot stall the game. Stage durations are constants at the top of the engine. Interpretations to check against the rulebook:

- Little Girl catch chance is 50%.
- Scapegoat picks are capped at `floor(alive / 2)`.
- Mighty Wolf-Mother's ability is used on nights 1 and 2 only.
- Actor's emblem pool excludes Cupid, Puppeteer, Devoted Servant, Village Idiot, Actor, and Mother.
- The Witch may heal herself.
- Colossus and Bear Tamer hand-raise identification is simulated by the TV.

### Doodle Duel

Drawing and guessing for 3 to 20 players, in two phases.

**Phase 1: Quick draw.** Each round, one player draws on their phone from one of three random words, while everyone else guesses on their phone. The drawer can use a pen or eraser. The round lasts up to 3 minutes and ends as soon as someone guesses correctly; that player scores 1 point.

**Phase 2: Impostors.** Most players receive a word. A few are impostors (1 for 3–7 players, 2 for 8–14, 3 for 15–20) and receive none. Players take turns adding one line to a shared drawing. The cycle runs three laps before the first vote, then one lap after each ejection. After the drawing, everyone discusses and votes someone out. Ties eject nobody. The innocents win by ejecting every impostor, and the impostors win by guessing the word or by reaching parity with the innocents. Each member of the winning side earns 2 points.

Timers are the engine's defaults, not from the spec: 30s per turn, 60s discussion, 45s vote. Word matching ignores case, accents, and punctuation. Engine: [server/src/games/doodle-duel.ts](server/src/games/doodle-duel.ts). Words: [server/src/games/doodle-words.ts](server/src/games/doodle-words.ts), with about 100 per language. Shared types: [shared/src/doodle.ts](shared/src/doodle.ts).

### DeadShift

Two to eight players fight endless, increasingly difficult waves in Quarantine District. The TV uses a Three.js arena with lit intersections, service alleys, and industrial buildings along the perimeter. If WebGL is unavailable, the TV shows a live tactical map instead. The host enters a team name in the lobby. On each phone, drag the left stick to move and the right stick to aim and fire; the top buttons use a grenade or health kit. Weapons reload automatically and have unlimited reserve ammunition.

Kills pay the player who made them (including kills by their sentries). The phone shop sells weapons, grenades, health kits, armor, sentries, and upgrades. To open another district, walk to its gate and use the on-controller prompt; the shop cannot open gates remotely. Park planters, buildings, and street props provide cover and block shots. Sentries are placed at the buyer's current position. Weapon upgrades apply only to that weapon.

Clearing a wave starts a 30-second break. Downed players return at the start of the break with a basic pistol, losing purchased weapons, weapon upgrades and armor; their money and unused supplies are retained. The run ends when no connected player remains alive. The leaderboard ranks teams by rounds survived, then kills, and stores the team name, map, rounds and kills.

Locally, the server writes the top 100 runs to `server/data/deadshift-leaderboard.json` (ignored by Git). Set `DEADSHIFT_LEADERBOARD_PATH` to an absolute path to store it elsewhere; ensure its directory is writable. Netlify uses Blobs instead. Save/load failures are shown in-game and logged by the server. Abandoning a run with the TV's back-to-lobby button does not record a score.

Game logic is in [server/src/games/deadshift.ts](server/src/games/deadshift.ts); map definitions and balancing values are in [shared/src/deadshift.ts](shared/src/deadshift.ts). The initial map has purchasable connected sections. To add maps, define their sections, adjacency, starting section and spawn point there and wire a selection into the lobby. Run focused tests with `node --import tsx --test server/test/deadshift.test.ts`.

### Tower Blasters

Two to twenty players battle on a randomly generated, destructible landscape with towers and caves. The TV host selects free-for-all or 2–4 teams; in team mode every player picks a team on their phone and each team needs at least one player. Turns alternate between teams where possible.

The active player has 20 seconds to move, jump, aim and fire one shot. Move the left stick sideways to walk and up to jump. The right stick sets direction, and distance from its center sets shot power. Releasing it keeps your aim, including for your next turn. Fire and Shop are between the sticks. The TV frames the active player and estimated shot path, then follows the projectile. Firing ends the turn after the projectile and falling players settle; running out of time skips the shot. Explosions damage players and terrain, cause knockback and can send players falling. Friendly fire is enabled. The last surviving player or team wins; if nobody survives, the game is a draw.

Collect coins by moving over them; eliminating an opponent awards 30 coins. Wallets are personal in free-for-all and shared by teammates in team mode. Every wallet starts with 30 coins. All surviving players can use their phones to shop at any time: grenades and heavy shells add single-use ammunition, while health kits and shields apply immediately. The basic launcher has unlimited ammunition.

Game logic is in [server/src/games/tower-blasters.ts](server/src/games/tower-blasters.ts). Run focused tests with `node --import tsx --test server/test/tower-blasters*.test.ts`.

### Gunrunners

Two to eight players race three laps around Rustbowl Run. The TV displays a following view for each driver. On phones, hold gas, drag the steering stick left or right, brake (or hold it to reverse), or hold drift while steering and release it for a boost. Accelerate during the final moment of the countdown for a launch boost; holding it too early causes a spin. Steering is needed to follow bends; driving off the road slows the car, and Recover recenters it with a short penalty.

Collect crates for one power-up at a time: Nitro boosts speed, Rockets chase a racer ahead, Oil leaves a hazard behind, Shields block one hit, and Shockwaves hit nearby racers ahead. Racers further behind have a better chance of offensive items and boosts. Wrecks and barricades can cause a spin; tire piles and gravel slow you down. Nearby cars can bump and push each other sideways, even one lap apart. The track uses arcade steering with stronger grip when you release the stick and more lateral momentum when drifting.

The race ends when everyone finishes or 45 seconds after the first finisher; unfinished or disconnected racers are marked DNF. A five-minute maximum prevents an idle race from running forever. Game logic is in [server/src/games/gunrunners.ts](server/src/games/gunrunners.ts). Run focused tests with `node --import tsx --test server/test/gunrunners.test.ts`.

### Reaction Race

Two to twenty players race to 100 distance units through repeating start-light, braking, upshift and hazard-dodging challenges. Watch the full-screen TV cue and tap when its border flashes and the phone button turns red. Faster reactions move the car further, up to 16 units. A tap received before the server opens the cue moves the car back up to 6 units and locks that player out of the current challenge; missed signals do not move the car. The first player to reach the finish wins.

Signals appear after a random delay and stay open for two seconds. The server stays authoritative, but compensates for network latency: phones sync their clock with the server and send their tap time, which the server accepts only up to the round trip it measured for that phone plus 30 ms (never more than 200 ms before the tap arrived). Taps without a valid time use their arrival time, and a compensated tap from before the cue counts as a false start. A reliable shared network is still recommended. The TV remote pauses the race and its timers. Game logic is in [server/src/games/reaction-race.ts](server/src/games/reaction-race.ts).

## Known limitations

- Game audio (original synthesized music and cues for every game and the lobby) is on by default and starts after the first click on the TV, because browsers block audio until then. The **Game audio** button turns it off and remembers the choice. Phones do not play duplicate audio.
- Rooms are restored after a server restart only in the lobby. Locally, `npm start`/`npm run dev` save snapshots in `server/data/rooms` (`ROOM_STORAGE=file`; override the folder with `ROOM_STORAGE_PATH`, or use `ROOM_STORAGE=memory` to disable). If no TV returns within 45 seconds of a restore, the room closes.
- Phone vibration cues (turn starts, damage, results) use the Vibration API, which Android browsers support and iOS Safari does not.
- Temporary disconnects can recover for up to 45 seconds. Reloading the same TV tab within that window restores the room code, players, paired remote, and current game while the server is still running. A phone that stays disconnected leaves the room; a TV that stays disconnected closes it.
