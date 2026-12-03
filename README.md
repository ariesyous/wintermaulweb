# Wintermaulweb

A browser adaptation of the full Warcraft Maul Reimagined v4.3.2 map for solo play or two-player co-op, with optional bot teammates in any unclaimed lane. Choose one of 13 defender positions and ten races, build along the connected lanes, and defend the ship through the existing 35-wave Classic Normal campaign.

[Play Wintermaulweb in your browser](https://ariesyous.github.io/wintermaulweb/). A desktop browser with WebGL and hardware acceleration is recommended.

## Play with a friend or bots

1. Choose **Host co-op** and pick your race and lane. Under **Bot teammates**, choose a count or **Fill empty lanes with bots**. Copy the invite link and send it to your friend.
2. Your friend opens the link, picks a different lane and race, and selects **Ready to play**. The host selects **Start co-op match**.
3. Each defender has a builder and gold to spend in their own lane. Every occupied entrance sends creeps. Towers can catch leaks from upstream teammates, and all lanes share the ship’s 100 lives. A kill pays the defender whose entrance spawned the creep. The host controls pause, speed and the early wave start. Open **Team** on the battlefield to see a teammate’s gold and towers or jump to their builder.

For a solo game with teammates, leave **Play mode** on **Solo**. Filling the map adds 12 bots in solo play or 11 in co-op. Choosing one to three bots gives priority to downstream lanes, starting with Gray when available. Each bot spends its own income.

During a co-op match, refreshing or closing the tab requests the browser’s leave-page confirmation. When a teammate disconnects, the match pauses and holds their lane. A guest who refreshes reconnects automatically with a normal room invite. If they closed the tab, they can reopen the original link. For a direct connection, the host shares the fresh invite shown in the disconnect dialog and pastes the guest’s new reply. Both players resume the same defense, including towers, gold, builder positions and wave progress. The host can also refresh in the same tab when browser session storage is available. Choosing **Continue with a bot** closes the co-op room.

The two gold squares on each lane mark the checkpoints ground creeps must reach in order. Use their outlines to plan your maze, even with the route arrows hidden.

The invite link uses PeerJS Cloud for signalling and an ordered WebRTC data channel for play. Keep the host’s game tab open and visible. If the room service is unavailable, the host can select **Use direct invite**, send the generated link, and paste the friend’s **Reply code** into **Friend’s reply**. Both methods need a working WebRTC network path. [PeerJS connectivity](https://peerjs.com/client/getting-started)

## Play locally

Use Node.js 22.12 or later and npm. Install the dependencies and start the development server from the project root.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. A desktop browser with WebGL and hardware acceleration is recommended. The game serves its models, interface fonts, and scenery locally.

Click a lane on the setup map or use **Starting position** to see its route to the ship. Red is selected on first launch. Blue and Yellow have two branches, and Gray is the final defender. Choose a race and press **Start match**. Gray opens with 150 gold and one entrance. Each other position opens with 100 gold and two entrances. All start with 100 ship lives and 90 seconds to build. During play, **Change race** opens setup. Choose **Keep playing** to resume or **Start new match** to switch race or position.

Select the builder to see every tower for your race in the bottom panel. Each card shows its full placement price. For example, placing a Human Lightning Tower costs 20 gold for Base → Arrow → Lightning. An existing Arrow Tower can take that same upgrade for 10 gold. On smaller screens, scroll within the tower list.

The Orc Peon starts with the 8-gold Grunt. Headhunters cover air and ground for 50 gold and become Berserkers for another 50. The later roster includes the Barrelmaster, Tauren, Tauren Chieftain, Rexxar, Rokhan, and Warchief Thrall. Selecting Rexxar opens his three companion commands. Rokhan leaves Serpent Wards on impact, and Thrall’s barrage can trigger Forked Lightning.

| Action | Control |
| --- | --- |
| Choose a tower by number | **1–4**. Humans have Base, Arrow, Cannon, and Arcane. Orcs have Grunt, Headhunter, Barrelmaster, and Tauren |
| Return to the builder’s tower list | **B** or **Build towers** on a selected tower. Press **B** followed by a tower’s direct-build letter to arm it |
| Upgrade a selected tower | Click or tap an upgrade card to start it immediately for the displayed cost. The letter on the card does the same |
| Place or repeat a blueprint | Click the ground, or hold **Shift** while clicking |
| Place using the keyboard | Choose a blueprint, move it with **arrow keys**, then press **Enter** |
| Select all visible owned towers of the clicked type | **Double-click** or **Ctrl-click**, with no selection limit |
| Adjust the group | **Shift-click** a tower, or **left-drag** a selection box |
| Upgrade or sell within a group | Click an upgrade card to upgrade one eligible tower. **Upgrade all** shows the count and total price. **Shift-click** an upgrade card to apply that upgrade to the whole eligible group. **Sell** affects the focused tower |
| Order focus fire | Right-click an enemy with towers selected. Cold and Venom follow their own targeting rules |
| Move the builder | Select the builder or its portrait, then right-click the ground. On a touchscreen, touch and hold the destination. Four green arrows mark the order on the ground |
| Summon a companion | Select a finished Rexxar and click **Misha**, **Huffer**, or **Spirit Hawk**, or press **Z / X / C**. Each uses 50 mana and lasts 30 seconds |
| Cancel placement | **Escape** or right-click |
| Pan and zoom | Click or drag the lower-left minimap, or middle-drag or touch-drag the battlefield. Scroll to zoom. **View full map** fits the battlefield. With the minimap focused, arrow keys pan and **Home** returns to your lane |
| Rotate or tilt the camera | Matches open facing north, with Red at the top and Gray by the ship at the bottom of the map. **Shift + scroll** turns the view. **Alt + scroll** tilts it. The same controls are beside the minimap and in **Map controls** on touchscreens. **Fit lane in view** restores the north-up view |
| Show the build grid or creep route | **G** or **R** |
| Start a wave early | **Start wave** or **Space** during preparation |
| Adjust game volume | Open **Audio** beside the speaker and move the slider. The first match starts at **70%**. Click the speaker to mute or restore your volume. This browser remembers your setting |
| Pause and restart | **P** or **Pause** |
| Inspect upcoming enemies | Click a portrait in the wave forecast. On compact screens, open the flag button beside **Start wave** |

Each open entrance sends ten enemies on regular and air waves, four on champion waves, and one Archimonde on wave 35. A leak continues through downstream checkpoints and teleporters until it reaches the boarding region. Air waves arrive on 5, 15, 20, 25, and 30. Gray receives double round gold. Archimonde has 392,700 HP and 9 Hero armor. Any surviving Archimonde that boards ends the match.

## Test and build

```sh
npm test
npm run build
npm run preview
```

The tests cover tower construction paths, selection and group spending, weapon effects, summons and auras, air targeting, checkpoint connectivity, and both boss outcomes. Winning replays use normal income. The Human build uses Venom, Frost, and Phoenixes. The Orc build opens with spear throwers and barrels, then sells the opening defense before wave 11 to pay for Rokhan and a new maze. [Repeatable build orders](tests/winning-orders.ts)

Install Chromium once, then run the browser tests against the production build.

```sh
npx playwright install chromium
npm run test:browser
```

Browser tests serve the production build on port 4173 and exercise the same controls used during play. Stop a manual preview on that port before starting them. Production files are generated in `dist/`.

## Deploy to GitHub Pages

Set **Settings → Pages → Source** to **GitHub Actions**. The [deployment workflow](.github/workflows/pages.yml) builds and publishes `dist/` on pushes to `main`. You can also run **Deploy to GitHub Pages** from the **Actions** tab on `main`.

## Combat audio

Game volume applies to the original ElevenLabs recordings for attacks, impacts, enemy deaths, and command feedback. The Guard Tower rotates three performances with a low wooden release and a fletching rush. The arrow lands at the target, with a separate contact for armor. The Cannon Tower has a hollow barrel report and a heavier ground burst where its shell lands. Chain lightning releases at the tower, sustains one electrical strike at the first target, and plays a smaller snap for each subsequent jump. [Classic animation sound events](https://www.hiveworkshop.com/data/static_assets/mpq/tft/ui/soundinfo/animsounds.slk) · [Blizzard’s Far Seer guide](https://classic.battle.net/war3/orc/units/farseer.shtml)

The Outland Chaos Grunt rotates three short axe chops cut from the bank’s swing, wood impact, and blade recordings. Grunts share a 230 ms gap between audible hits when several attack together.

Creature calls distinguish soldiers, brutes, beasts, spirits, undead, and winged enemies. A death briefly lowers the weapons in the mix so the player can hear a kill in a crowded wave. Playback uses local assets and continues offline once loaded. [Kristine Jørgensen’s Warcraft III player interviews](https://citeseerx.ist.psu.edu/document?doi=a8c794853c33e8182dbe9c7152b09e9c59a9f44a&repid=rep1&type=pdf)

Set `ELEVENLABS_API_KEY` in the ignored `.env.local` file. Run `npm run audio:generate` to fill missing clips, or `npm run audio:generate -- bow --replace` to regenerate one. Each new generation uses ElevenLabs credits and saves the dry WAV in `node_modules/.cache/wintermaul-dry-takes`. The generator reads its channel layout and mixes the stereo frames down to mono before editing the performance. After editing the mix, `npm run audio:generate -- bow --remaster` processes that local take again for free. The prompts and clip lengths are editable in the [sound manifest](scripts/combat-prompts.json). The [generator](scripts/generate-sounds.mjs) uses the [ElevenLabs Sound Effects API](https://elevenlabs.io/docs/api-reference/text-to-sound-effects/convert).

## Implementation and credits

The simulation advances in 30 fixed ticks per second and uses a seeded damage roll. Reverse breadth-first distance fields route ground creeps between checkpoints after a tower is built or sold. Babylon.js renders the match independently. Movement between cells and projectile flight are browser implementations of the map's behaviors.

The Juvenile Phoenix and Warchief Thrall have zero object-data cooldown. The browser gives each one firing opportunity per simulation tick. Dalaran Guard has a 0.01-second cooldown and a 0.15-second damage point. Exact firing cadence for these weapons still needs comparison in the original Warcraft III client. The Tauren’s object-data melee attack can hit air. Its Pulverize ability targets ground.

The battlefield comes from the supplied `Warcraft_Maul_Reimagined_v4.3.2.w3x` (SHA-256 `71e93142515c288a19a8b99b0d388fa62dc654fe27ad97403dd179769e1f1b0d`). The importer reads `war3map.lua` for defender areas, entrance pairs, checkpoint links and teleporters, `war3map.wpm` for placement and pathing, and `war3map.w3e` and `war3map.doo` for terrain and scenery. To reproduce the browser data, unpack those four files to one directory and run `python scripts/import-map.py <directory>`. [Imported map](src/game/map-4.3.2.json)

The ten playable race rosters, tower balance, wave definitions and base round rewards use the browser campaign's Beta14.1 reference. Native Tidal Guardian defaults supply omitted object fields. The original map is credited to runi95 and Promises. [Milestone plan](PLAN.md) · [Beta14.1 map source](https://github.com/Promises/Warcraft-Maul-Reimagined/tree/b53c7fd104d239def33d7e89e35a58fd5c57b718) · [Native unit data](https://github.com/sumneko/w3x2lni/blob/master/data/enUS-1.27.1/prebuilt/Custom/unit.ini) · [Blizzard’s armor table](https://classic.battle.net/war3/basics/armorandweapontypes.shtml)

The towers, creatures, builder, ship, and their portraits were created for Wintermaulweb. The harbor uses a CC0 Quaternius dock with winter coloring. Interface icons are Phosphor, with Barlow and Cinzel typefaces. [Quaternius dock](https://poly.pizza/m/XViKoBh2UN)

Project code is released under the [MIT license](LICENSE).
