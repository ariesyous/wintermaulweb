# Wintermaulweb

Wintermaulweb uses the full Warcraft Maul Reimagined v4.3.2 battlefield. The milestones below record the original solo Gray campaign, which opened with Wisps and ended with Archimonde on wave 35.

## Opening five-wave build sequence

1. Record the reference data from the supplied Warcraft Maul Reimagined Beta14.1 (5.0.0) map. Capture the Gray lane entrance, two checkpoints, boarding area, build grid, Human towers, and five opening waves. Ship the small data set the game needs.
2. Deliver a playable Wisp wave. Add the Icecrown battlefield, a movable builder, tower placement previews, and a visible ship. On the 64-unit pathing grid each tower occupies two by two cells. Ground units must reach both checkpoints in order. Reject a blocking placement and preserve the player's gold.
3. Finish the five-wave match. Implement Arrow, Cannon, and Arcane upgrades, targeting, armor, damage, bounties, selling, round rewards, and health-dependent leaks. Run gameplay at a fixed step independent of rendering. Display the build timer, wave, lives, and gold. Support defeat, completion, and restart.
4. Finish the battlefield and verify the build. Give towers and fliers distinct silhouettes, projectiles, and range indicators. Use Quaternius scenery and buildings where they fit. Document development, tests, and production builds.

## Acceptance

- Gray starts with 150 gold and 100 lives. Ten Wisps spawn half a second apart. Clearing wave one awards 34 gold in addition to bounties.
- A legal maze lengthens the ground route. Selling reopens the tower footprint. A full-health Wisp boarding the ship costs five lives and a Wisp at 20% health costs one.
- Wind Riders fly over the maze in wave five. Arrow Towers can hit them and Cannons target ground units only.
- A player can win, lose, and restart in the browser. Replaying a build order produces the same simulation result.

The reference archive is `WarcraftMaulReimagined-Beta14.1-5.0.0.w3x` (SHA-256 `8c408dbcfb1970424dcd31f0a0674abe460cd23f1bd6a39778f3ce2842985d3e`). The authors also publish the [Beta14.1 source](https://github.com/Promises/Warcraft-Maul-Reimagined/tree/b53c7fd104d239def33d7e89e35a58fd5c57b718).

## Human campaign through Archimonde

Deliver a complete solo Gray lane run on Classic Normal, starting with 150 gold and 100 lives. The player can build every tower reachable from the Human builder, command groups of towers, and win by killing Archimonde on wave 35.

### 1. Make tower selection feel familiar

- A single click selects one tower. Double-click or Ctrl-click selects **every visible, player-owned tower of the exact type clicked**, including the clicked tower. Wintermaulweb uses the player's requested uncapped group size. For example, 18 visible Arrow Towers give a selection of 18. Panning keeps the existing group until the player makes another selection. [Warcraft III selection controls](https://classic.battle.net/war3/basics/specialcommands.shtml)
- Use the current camera viewport and placed tower bounds. A foundation counts as its current type. Shift-click toggles an individual tower. Left-drag box-selects, and middle-drag or touch drag pans. In placement mode, Shift-click queues construction. Resolve double-clicks on placed towers independently of ghost placement and camera drags.
- Replace the single selected ID with an ordered selection and a focused tower. Draw a selection ring under each member and show tower types, counts, and the focused portrait in the command panel. Upgrades preserve building identity. Selling removes that ID, and restarting clears the group.
- With a group selected, the upgrade command upgrades one eligible tower at a time, starting with the focused tower. A separate **Upgrade all** button names the branch and shows the eligible count and total gold. Enable it when the player can pay for the whole group. A normal upgrade remains available while the player can afford one. Sell acts on the focused tower.
- Right-clicking an enemy with towers selected issues a focus-fire order to eligible weapons in range. Respect map-specific retargeting such as Venom's random target and Cold's frontmost target. Click the builder or its portrait to select it, then right-click ground to move it. [Warcraft III tower commands](https://classic.battle.net/war3/basics/towers.shtml)

### 2. Complete the Human build and upgrade card

The beta archive contains **10 direct builder choices and 10 additional upgrade forms**. The opening milestone delivered four forms and the campaign adds the other 16. Each upgrade price below is additional gold, paid at the selected tower.

| Builder choice or upgrade branch | Upgrade choices |
| --- | --- |
| Base Tower · 5 gold | Arrow +5, Cannon +5, Arcane +5 |
| Arrow | Venom +10 or Lightning +10 |
| Cannon | Fire +10 or Frost +10 |
| Arcane | Darkness +10 or Corruption +15 |
| Phoenix Egg · 250 gold | Juvenile Phoenix +350, with a 15-second morph |
| Knight · 120, Siege Engine · 160, Cold · 300, Death · 400 | Direct builds |
| Boulder · 600, Flame · 750, Dalaran Guard · 850, Earth-Fury · 1,000 | Direct builds |

- Record builder options, legal upgrade edges, costs, timings, weapons, target masks, abilities, and hotkeys from the supplied release. Resolve inherited Warcraft object fields and cross-check scripted overrides. Generate catalog prices, tooltips, previews, and command buttons from the same records. Direct builds have their own price. An armed blueprint shortcut queues and prices its actual prerequisites. [Beta14.1 object data](https://github.com/Promises/Warcraft-Maul-Reimagined/blob/b53c7fd104d239def33d7e89e35a58fd5c57b718/mapdata/units.json)
- Use contextual command cards. In the builder's **B** menu, **Q** places the base Tower, **W** the Knight, **E** the Siege Engine, and **R** the Phoenix Egg. A selected base Tower offers **Z / X / C** for Arrow, Cannon, or Arcane. Show these keys on the cards, and give the active card priority over global shortcuts.
- Extend combat for Normal and Chaos weapons, Fortified and Hero armor, multiple weapons, layered splash, bounce, multi-target fire, timed poison, slow refresh and stacking, persistent ground fire, and the Egg's immolation. Death Tower has separate ground and air weapons. Cold ranks creeps by remaining route through the maze.
- Verify the Juvenile Phoenix and Dalaran Guard's effective firing rates in Warcraft III. Their object records specify cooldowns of 0 and 0.01 seconds, while the browser currently fires at most once per 30 Hz tick. Use the observed cadence for fixed-step tests before judging late-game balance.
- Give the 16 new tower forms recognizable silhouettes and matching portraits. Reuse mesh parts and animation rigs where they fit. Make weapon effects distinguish tactical roles at the normal play zoom.

### 3. Extend Classic Normal through wave 35

- Import waves 6–35 with resolved health, armor class and value, movement, regeneration, bounty, and wave category. Gray spawns ten creeps on regular and air waves, four on champion waves, and one boss. Air waves are **5, 15, 20, 25, 30**. Champions are **9, 14, 19, 24, 29, 31**. A surviving Gray run has **305 spawns** through wave 35. [Wave categories](https://github.com/Promises/Warcraft-Maul-Reimagined/blob/b53c7fd104d239def33d7e89e35a58fd5c57b718/src/World/Entity/WaveCreep.ts)
- Preserve the half-second spawn spacing, intermissions, bounties, Gray's doubled clear rewards, and phase-sensitive refunds. Record the original one-lumber award after wave 14. All 20 Human forms cost zero lumber. A champion boarding the ship costs up to ten lives, proportional to remaining health and rounded up. Ordinary leaks still cost up to five. [Classic round rules](https://github.com/Promises/Warcraft-Maul-Reimagined/blob/b53c7fd104d239def33d7e89e35a58fd5c57b718/src/World/Game/ClassicMaul/ClassicGameRound.ts)
- Use a rolling five-wave forecast and put the full roster in the field guide. Give waves 6–35 recognizable models and portraits, sharing rigs across related enemies such as dragons and golems. Surface upcoming air and champion waves.
- Give Archimonde a distinct model and health bar. The gate sequence after wave 34 introduces him, and Gray spawns one combat boss. On Normal, Archimonde has **392,700 HP and 9 Hero armor**. Killing him wins. If he reaches the ship alive, the run ends in defeat at any remaining ship life total. [Ship rules](https://github.com/Promises/Warcraft-Maul-Reimagined/blob/b53c7fd104d239def33d7e89e35a58fd5c57b718/src/World/Entity/Ship.ts)

### Playtest checkpoints and release criteria

1. **Five-wave regression.** Play the current opening with group selection and the new command cards. Double-click one of 18 visible Arrow Towers alongside a Cannon and an offscreen Arrow. Exactly 18 should be selected. Verify Shift queuing, changes of focus, individual and group upgrade costs with partial and full funds, and selling one group member. Check earned gold and leaks through wave five, then advance to wave six.
2. **Midgame through wave 15.** Exercise every basic upgrade branch, the first champion, fortified armor on wave 10, and the wave-15 air defense. Check affordability, selling a partly upgraded tower, and representative poison, frost, bounce, splash, and dual-weapon interactions against the map.
3. **Full campaign.** Record a repeatable winning sequence using ordinary build orders, starting resources, earned gold, and legal paths. Replay it for matching results across frame rates. Cover a 1-HP Archimonde boarding a full-life ship, victory by killing him, and a clean restart from both outcomes. Playtest a dense late-game defense and its uncapped group selection at normal desktop zoom.

The executable release check uses the [solo winning build order](tests/winning-orders.ts). The remaining original-client comparison covers Juvenile Phoenix and Dalaran Guard firing cadence. The browser timings are recorded in the [implementation notes](README.md#implementation-and-credits).

## Playable races, construction, and combat audio

The first alternative to Human Town Hall is **Orc Stronghold**. The supplied Beta14.1 map registers 31 manually selectable primary races. The race chooser lists the two implemented builders. Critters is another beginner race in the original roster and can be considered in a later pass.

- **Construction.** Four quick-build buttons lead into the same full tower catalog. The catalog identifies direct builds and names each prerequisite on upgraded blueprints. Placement pays the entire path. The command card on a finished tower charges only the next upgrade. Race changes during a run require a confirmed restart.
- **Orc Stronghold.** Peon `nC03` directly builds Grunt (8), Headhunter (50), Barrelmaster (150), Tauren (250), Tauren Chieftain (375), Rexxar (500), Rokhan (700), and Warchief Thrall (1,000). Headhunter upgrades to Berserker for 50. The unit, skin, and ability object tables and Orc Stronghold Lua handlers in the supplied map provide the roster, weapon masks, attacks, and special abilities. Native Tidal Guardian data supplies inherited attack fields. [Orc definitions](src/game/orcs.ts)
- **Combat.** Berserk, Pulverize, the Chieftain’s allied attack-speed aura, Rexxar’s three player-cast companions, Rokhan’s bouncing glaive and five-second wards, and Thrall’s forked lightning run in the match simulation. Mobile companions automatically engage enemies in acquisition range. The Orc replay sells the opening defense before wave 11, rebuilds around Rokhan, and defeats Archimonde with earned gold. [Orc regression checks](tests/orcs.test.ts) · [Build orders](tests/winning-orders.ts)
- **Audio.** Generate the combat recordings once with ElevenLabs, then serve the finished clips with the game. Separate arrow, cannon, lightning, and death recordings follow actual launch, impact, bounce, and death events. The speaker, pause, and mute controls are exercised in Chromium. [Recording prompts](scripts/combat-prompts.json) · [Browser audio check](tests/browser/audio.spec.ts)

The v4.3.2 battlefield now connects all 13 defender positions to the ship. Solo and two-player WebRTC matches open the entrances of every occupied position. Up to three optional bots can defend alongside the players. Bonus waves 36–37 and further races and their shops remain future milestones.
