import './style.css';
import { CombatAudio } from './audio/combatAudio';
import { Match, HZ, blueprintCost, type CombatEvent, type TowerKind } from './game/simulation';
import { WAVES } from './game/reference';
import { RACES, TOWERS, buildPath, type RaceId } from './game/towers';
import { allies, companionKeys, type Companion } from './game/orcs';
import { type Point } from './game/lane';
import { TowerSelection } from './game/selection';
import type { Battlefield } from './view/battlefield';
import { Minimap } from './view/minimap';

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const icon = (name: string) => `<i class="ph ph-${name}" aria-hidden="true"></i>`;
const asset = (id: string) => `${import.meta.env.BASE_URL}art/units/${id}.png`;
const digits = (n: number) => String(n).padStart(2,'0');
const clock = (s: number) => `${Math.floor(s/60)}:${digits(s%60)}`;
const text = (id: string, value: string) => { const node = el(id); if (node.textContent !== value) node.textContent = value; };
const button = (id: string, action: () => void) => el(id).addEventListener('click', action);
const towerName = (kind: TowerKind) => TOWERS[kind].name;
const builderMoveHint = () => matchMedia('(pointer: coarse)').matches ? 'Touch and hold open ground to move.' : 'Right-click open ground to move.';
const openingNotes: Record<RaceId, readonly string[]> = {
  human: [
    'Wisps follow the maze on foot. A cheap wall can give your armed towers another shot.',
    'Clockwerks wear heavy armor. Arcane bolts deal double damage against it.',
    'Acolytes have medium armor. Give your towers more time by extending their route.',
    'Militia have light armor and high health. Arrow Towers deal double damage to light armor.',
    'Wind Riders fly between checkpoints. Arrow and Arcane Towers can hit them from either side of the maze.',
  ],
  orc: [
    'Wisps follow the ground route. Place Grunts along a bend where they can land repeated axe strikes.',
    'Clockwerks wear heavy armor. A Berserker’s chaos spears can hit the whole group.',
    'Acolytes have medium armor. Grunts and the Barrelmaster deal extra Normal damage against it.',
    'Militia have light armor. Headhunters deal double piercing damage against them.',
    'Wind Riders fly over your maze. Keep Headhunters or Berserkers in range of their flight path.',
  ],
  critters: [
    'Mazing Towers cost 3 gold and sell for a full refund. Place a Stag near a bend so its splash can hit several Wisps.',
    'The Frog deals double magic damage to the heavy armor worn by Clockwerks.',
    'Acolytes take full chaos damage from Stags. A switchback can bring two lines of creeps into one splash.',
    'Militia have light armor. A Penguin can hit a group for 100 chaos damage with each shot.',
    'Wind Riders fly over the walls. A Frog near their flight path deals double magic damage to their heavy armor.',
  ],
  gnoll: [
    'Build Gnolls along the inside of a bend. Their melee attacks need the Wisps to pass within 128 range.',
    'A Gnoll Brute hits one Clockwerk at a time. Line the route to keep its siege weapon in reach.',
    'Acolytes wear medium armor. Basic Gnolls deal extra normal damage against them.',
    'Gnoll Elites deal double piercing damage against the light armor worn by Militia.',
    'Wind Riders ignore the maze. Put a Gnoll Brute beside their straight flight path to splash nearby fliers.',
  ],
  aviaries: [
    'Use 8-gold Hippogryphs to shape the route and a Gyrocopter near a bend to chain lightning through the Wisps.',
    'Chain Lightning can reach three more Clockwerks after the first hit. Let them bunch up on a switchback.',
    'Gryphon Riders deal extra normal damage against the medium armor worn by Acolytes.',
    'Place a Harpy where the Militia pass twice to give its rapid single-target attack time to work.',
    'A Gargoyle switches to its longer-range splash attack against Wind Riders. Place it beside their flight path.',
  ],
  outland: [
    'Line a bend with Chaos Grunts. Place a Nether Drake Hatchling behind them to reach beyond the wall.',
    'A Hatchling deals double magic damage to the heavy armor worn by Clockwerks.',
    'A Chaos Warlock can Bloodlust nearby fighting towers, including itself. Keep it within 900 range of your main defense.',
    'A Fel Champion can reach across the lane and splash a group of Militia for 225 chaos damage each.',
    'Hatchlings splash fliers within 400 range of impact. A Nether Drake upgrade extends that radius to 500.',
  ],
  dwarves: [
    'Use 5-gold Undead Dwarves to turn the path back toward a Mountain Dwarf. Its rocks splash groups of Wisps.',
    'Mortar Dwarves slow Clockwerks with snowballs. Place them where the ground route passes within 500 range.',
    'A Dwarven Hunter’s shot can hit three Acolytes. Upgrade the Hunter with V to raise that limit to five.',
    'Hunters deal double piercing damage to light-armored Militia. A nearby Blacksmith adds 25% weapon damage.',
    'Wind Riders fly over the maze. A Flying Dwarf can stun them with Dazzle and keep firing along their flight path.',
  ],
  goblins: [
    'Build Sappers beside the path. Pocket Factories can fill the wall and send Mecha-Goblins after passing Wisps.',
    'Clockwerks wear heavy armor. The Alchemist’s regular magic attack deals double damage against it.',
    'Shredders deal extra normal damage to medium-armored Acolytes. Use a bend to keep them within melee reach.',
    'Place a Minelayer by a switchback. Its mine explodes two seconds after a hit, catching Militia entering the blast.',
    'Sappers can hit Wind Riders with their blast. Put a Shredder beside the flight path for rapid follow-up attacks.',
  ],
  'forest-trolls': [
    'Eight-gold Forest Trolls throw axes across the maze. Place them in a wall so their splash reaches more than one Wisp.',
    'A Shadow Priest’s magic bolts deal double damage to heavy-armored Clockwerks.',
    'A Trapper can stun the lead Acolyte. Its siege rocks splash enemies bunched up behind the target.',
    'Militia take double piercing damage from a Warlord. A Joker within 500 range speeds up its attacks.',
    'The Shadow Priest switches to faster 246-damage magic bolts against Wind Riders. Its splash hits nearby fliers.',
  ],
  galaxy: [
    'Star Shooters cover the path from 1,000 range. A single volley can hit three Wisps.',
    'A Crow deals double magic damage to heavy-armored Clockwerks. Select a finished Druid and press X to take Crow form.',
    'Each fifth Moon Dancer hit calls a Star Wave. A bend keeps more Acolytes near the impact point.',
    'A Druid can take Bear form with Z. Place it inside a bend to land 3,200-damage melee strikes.',
    'A Crow’s magic bolts splash fliers within 600 range of impact. Put it beside the Wind Riders’ flight path.',
  ],
};

let game = new Match();
let board: Battlefield | undefined;
let chosen: TowerKind = 'base';
let armed: TowerKind | null = null;
let buildMenu = false;
const selection = new TowerSelection();
let cursor: Point | null = null;
let paused = false;
let speed = 1;
let sound = false;
let audioContext: AudioContext | undefined;
let audioMix: CombatAudio | undefined;
let soundRevision = 0;
let detailKey = '', hudKey = '', previewKey = '';
let renderedCatalog = '';
let lastNotice = 0, lastEnd = false, toastEnd = 0, lastFrame = 0, accumulator = 0, nextUi = 0;
let endedAt: number | undefined;
const dialog = el<HTMLDialogElement>('dialog');
const canvas = el<HTMLCanvasElement>('battle-canvas');
const raceSelect = el<HTMLSelectElement>('race-select');
for (const [id,faction] of Object.entries(RACES)) raceSelect.add(new Option(faction.name,id));

function catalogSections() {
  const {quick,direct,catalog} = game.faction;
  return [
    {title:'Quick build',towers:quick},
    {title:'Other direct builds',towers:direct.filter(kind=>!quick.includes(kind))},
    {title:'Advanced upgrades',towers:catalog.filter(kind=>!quick.includes(kind) && !direct.includes(kind))},
  ];
}

function chime(type: 'build' | 'start' | 'leak' | 'click') {
  if (sound && audioContext?.state==='running') audioMix?.chime(type);
}

function showSoundState() {
  const b = el('sound-button');
  b.setAttribute('aria-pressed',String(sound));
  b.setAttribute('aria-label',sound?'Mute sound':'Enable sound');
  b.title = sound?'Mute sound':'Enable sound';
  b.innerHTML = icon(sound?'speaker-high':'speaker-slash');
}

function toast(message: string, error = false) {
  const node = el('toast');
  node.textContent = message;
  node.classList.toggle('error',error);
  node.hidden = false;
  toastEnd = performance.now() + (error ? 3300 : 2100);
}

function redraw() { hudKey = ''; detailKey = ''; previewKey = ''; refreshHUD(); refreshPreview(); }
function currentTower() { return game.towers.find(t => t.id === selection.focus); }

function refreshPreview() {
  if (!board) return;
  const key = `${armed}/${cursor?.x}/${cursor?.z}/${game.routeRevision}/${game.gold}/${game.phase}/${game.phase === 'wave' ? Math.floor(game.tick/8) : ''}`;
  if (key === previewKey) return;
  previewKey = key;
  const ok = !!armed && !!cursor && game.checkPlacement(cursor, armed).ok;
  board.setPreview(cursor, armed, ok);
  canvas.style.cursor = armed ? 'crosshair' : 'default';
}

function arm(kind: TowerKind) {
  if (game.ended) { showEnd(); return; }
  if (!game.faction.catalog.includes(kind)) return;
  chosen = kind; armed = kind; buildMenu = false; selection.replace([]);
  if (!cursor) cursor = {x:3,z:0};
  canvas.focus({preventScroll:true});
  redraw();
}

function choose(kind: TowerKind) {
  if (selection.members(game.towers).some(t => game.canUpgrade(t,kind))) {
    chosen = kind; armed = null; redraw(); return;
  }
  arm(kind);
}

function place(p: Point, repeat: boolean) {
  if (!armed) return;
  const cell = {x:Math.round(p.x),z:Math.round(p.z)};
  cursor = cell;
  const result = game.build(cell,armed);
  if (!result.ok) { toast(result.text,true); refreshPreview(); return; }
  chime('build');
  if (!repeat) { selection.replace([result.id!]); armed = null; }
  redraw();
}

function cancelPlacement() {
  armed = null; buildMenu = false; selection.replace([]); cursor = null; chosen = game.faction.quick[0]; redraw();
}

function openBuildMenu() {
  if (game.ended) return;
  selection.replace([]); armed = null; chosen = game.faction.quick[0]; buildMenu = true; redraw();
  el('build-menu').focus({preventScroll:true});
}

function commandCard() {
  if (buildMenu) return game.faction.catalog;
  const members = selection.members(game.towers);
  if (!members.length) return game.faction.quick;
  return [...new Set(members.filter(t => t.work === 'ready').flatMap(t => TOWERS[t.kind].upgrades))];
}

function eligibleUpgrades() {
  return selection.members(game.towers).filter(t => game.canUpgrade(t, chosen));
}

function actOnBlueprint(all = false) {
  const eligible = eligibleUpgrades();
  if (eligible.length) {
    const result = game.upgradeGroup((all ? eligible : eligible.slice(0,1)).map(t => t.id), chosen);
    if (result.ok) chime('build'); else toast(result.text,true);
    redraw();
  } else if (armed) cancelPlacement();
  else arm(chosen);
}

function catalogButton(kind: TowerKind, upgrade: boolean) {
  const cost = upgrade ? TOWERS[kind].cost : blueprintCost(kind);
  const quick = game.faction.quick.indexOf(kind);
  const nativeKey = TOWERS[kind].hotkey;
  const key = upgrade ? nativeKey : quick>=0 ? String(quick+1) : game.faction.direct.includes(kind) ? nativeKey : '';
  const name = towerName(kind);
  const path = buildPath(kind).slice(0,-1).map(towerName);
  const origin = path.length ? 'Via '+path.join(' → ') : 'Direct build';
  const shortcut = buildMenu && quick>=0 && game.faction.direct.includes(kind) ? key+' / '+nativeKey : key;
  return `<button class="blueprint ${game.gold<cost?'unaffordable':''}" id="card-${kind}" data-kind="${kind}"
    aria-pressed="${kind===chosen && (armed!==null || upgrade)}" title="${name} · ${cost} gold${shortcut?' ('+shortcut+')':''}" aria-label="${name}, ${cost} gold ${upgrade?'upgrade':'blueprint'}${buildMenu?', '+origin:''}">
    ${shortcut?`<span class="hotkey">${shortcut}</span>`:''}<span class="price">${icon('coins')}<span class="cost">${upgrade?'+':''}${cost}</span></span>
    <img src="${asset(kind)}" alt=""><strong>${name}</strong>${buildMenu?`<small>${origin}</small>`:''}</button>`;
}

function refreshDetails() {
  const members = selection.members(game.towers);
  const t = currentTower();
  const rexxar = t?.kind === 'orc-rexxar' && t.work === 'ready' ? t : undefined;
  const recharge = Math.max(0,Math.ceil(((rexxar?.summonReadyAt ?? 0)-game.tick)/HZ));
  const bloodlust = Math.max(0,Math.ceil(((t?.bloodlustUntil ?? 0)-game.tick)/HZ));
  const key = [game.race,chosen,armed,buildMenu,...members.map(t => t.id+'-'+t.kind+'-'+t.work),game.gold,game.phase,recharge,bloodlust,t?.bloodlustDisabled].join('/');
  if (key === detailKey) return;
  detailKey = key;
  const eligible = eligibleUpgrades();
  const upgrading = eligible.length > 0;
  const builderSelected = !t && !armed;
  const portrait = el<HTMLImageElement>('focus-portrait');
  const portraitId = t?.kind ?? armed ?? game.faction.portrait;
  if (portrait.getAttribute('src') !== asset(portraitId)) portrait.src = asset(portraitId);
  portrait.parentElement!.classList.toggle('builder', builderSelected);
  portrait.alt = t ? 'Focused '+towerName(t.kind) : armed ? towerName(armed) : game.faction.builderName;
  el('select-builder').setAttribute('aria-pressed', String(builderSelected));
  const group = el('selected-group');
  group.hidden = members.length < 2;
  if (!group.hidden) {
    const types = [...new Set(members.map(t => t.kind))];
    group.innerHTML = '<strong>'+members.length+' towers selected</strong>'+types.map(kind =>
      `<button aria-label="Focus ${towerName(kind)}" aria-pressed="${kind===t?.kind}" data-focus="${kind}"><img src="${asset(kind)}" alt="">×${members.filter(t => t.kind===kind).length}</button>`).join('');
  }
  const cards = commandCard();
  const autocast = el<HTMLButtonElement>('bloodlust-toggle');
  autocast.hidden = t?.kind !== 'outland-warlock' || t.work !== 'ready';
  if (t && !autocast.hidden) {
    autocast.setAttribute('aria-pressed',String(!t.bloodlustDisabled));
    autocast.textContent = 'Bloodlust autocast '+(t.bloodlustDisabled ? 'off' : 'on');
    autocast.disabled = game.ended;
  }
  const summons = el('companion-actions');
  summons.hidden = !rexxar;
  if (rexxar) {
    text('companion-status',recharge ? 'Mana ready in '+recharge+'s' : '50 mana · 30s duration');
    el('companion-buttons').innerHTML = (Object.keys(companionKeys) as Companion[]).map(kind =>
      `<button data-summon="${kind}" ${recharge||game.ended?'disabled':''}>${allies[kind].name} <kbd>${companionKeys[kind]}</kbd></button>`).join('');
  }
  let catalogTitle = 'Quick build';
  if (buildMenu) catalogTitle = game.faction.shortName+' tower catalog';
  else if (t) catalogTitle = cards.length ? 'Tower upgrades' : 'Tower commands';
  text('catalog-title', catalogTitle);
  const catalog = el('catalog');
  if (catalog.classList.contains('full-card') !== buildMenu) catalog.parentElement!.scrollTop = 0;
  catalog.classList.toggle('full-card',buildMenu);
  catalog.closest('.command')?.classList.toggle('browsing-towers',buildMenu);
  el('build-menu').setAttribute('aria-expanded',String(buildMenu));
  text('catalog-toggle-label',buildMenu?'Quick view':'All '+game.faction.catalog.length+' towers');
  text('catalog-toggle-key',buildMenu?'Esc':'B');
  const priceNote = game.faction.direct.length < game.faction.catalog.length ? 'Prices include all required stages.' : 'Choose a blueprint by clicking it or pressing its letter.';
  const markup = buildMenu
    ? '<p class="catalog-note">'+priceNote+'</p>'+catalogSections().filter(section=>section.towers.length).map(section =>
      `<section class="tower-section"><h4>${section.title}</h4>${section.towers.map(kind=>catalogButton(kind,false)).join('')}</section>`).join('')
    : cards.map(kind=>catalogButton(kind,!!t)).join('');
  if (markup !== renderedCatalog) {
    const focusedCard = document.activeElement?.closest('#catalog button');
    catalog.innerHTML = markup;
    renderedCatalog = markup;
    if (focusedCard) document.getElementById(focusedCard.id)?.focus({preventScroll: true});
  }
  const inspected = t && !upgrading ? t.kind : chosen;
  const tower = TOWERS[inspected];
  const attack = tower.attack;
  text('detail-title',builderSelected ? game.faction.builderName : tower.name);
  text('detail-copy',builderSelected ? 'Choose a tower to build. '+builderMoveHint() : tower.description);
  const queuedPath = armed && buildPath(chosen).length>1;
  el('detail-path').hidden = !queuedPath;
  if (queuedPath) text('detail-path',buildPath(chosen).map(towerName).join(' → ')+' · '+blueprintCost(chosen)+' gold total');
  const workLabels = {queued:'Builder en route', building:'Under construction', upgrading:'Upgrading', ready:'Selected tower'};
  text('detail-label',upgrading ? 'Available upgrade' : t ? workLabels[t.work]+(bloodlust ? ' · Bloodlust '+bloodlust+'s' : '') : armed ? 'Placing blueprint' : 'Selected builder');
  const properties = el('detail-properties');
  if (builderSelected) {
    const count = game.towers.length;
    properties.innerHTML = `<span>${icon('castle-turret')}${count} ${count === 1 ? 'tower' : 'towers'}</span>`;
  } else if (attack) {
    properties.innerHTML = [attack, tower.secondaryAttack].filter(w => !!w).map(w =>
      `<span>${icon('sword')}${w.damageBase+w.dice}–${w.damageBase+w.dice*w.sides}</span><span>${icon('crosshair')}${w.range} range</span><span>${icon(w.air?'wind':'footprints')}${w.air ? (w.ground ? 'Air & ground' : 'Air') : 'Ground'}</span>`).join('');
  } else {
    properties.innerHTML = `<span>${icon('grid-four')}2 × 2 cells</span><span>${icon('hourglass-medium')}${tower.buildTime}s build</span>`;
  }
  const action = el<HTMLButtonElement>('build-action');
  const isWorking = t && t.work !== 'ready';
  const actionText = upgrading ? `Upgrade · ${TOWERS[chosen].cost} gold` : armed ? 'Cancel placement' :
    isWorking ? workLabels[t.work] : t ? 'Place another' : 'Place tower';
  action.innerHTML = `${icon(armed?'x':'hammer')} <span>${actionText}</span>`;
  action.hidden = builderSelected;
  action.disabled = game.ended || (!!isWorking && !upgrading) || (upgrading && game.gold < TOWERS[chosen].cost);
  const batch = el<HTMLButtonElement>('upgrade-all');
  batch.hidden = !upgrading || members.length < 2;
  const total = eligible.length * TOWERS[chosen].cost;
  batch.textContent = `Upgrade all ${eligible.length} to ${towerName(chosen)} · ${total} gold`;
  batch.disabled = game.ended || game.gold < total;
  const sell = el<HTMLButtonElement>('sell-action');
  sell.hidden = !t;
  sell.disabled = game.ended;
  if (t) sell.innerHTML = `${icon('coins')} Sell · ${game.refund(t)}`;
  el('field-hint').hidden = !armed;
  if (armed) el('field-hint').innerHTML = `${icon('cursor-click')}Place ${tower.name} on open ground<span class="keyboard-hint"> · Shift to repeat · Esc to cancel</span>`;
}

function refreshHUD() {
  const working = game.towers.some(t => t.work === 'building' || t.work === 'queued');
  const key = [game.gold, game.lives, game.waveIndex, game.phase, game.secondsLeft, game.spawned, game.creeps.length, working,game.builder.moving,paused,speed].join('/');
  if (key !== hudKey) {
    hudKey = key;
    raceSelect.value = game.race;
    const builderName = game.faction.builderName;
    text('builder-name',builderName);
    const image = el<HTMLImageElement>('builder-portrait');
    if (image.getAttribute('src') !== asset(game.faction.portrait)) image.src = asset(game.faction.portrait);
    el('select-builder').setAttribute('aria-label','Select '+builderName);
    el('select-builder').title = 'Select '+builderName;
    el('builder-focus').setAttribute('aria-label','Locate '+builderName);
    el('builder-focus').title = 'Locate '+builderName;
    text('gold',String(game.gold)); text('lives',String(game.lives)); text('wave-number',digits(game.waveIndex+1));
    text('lumber',String(game.lumber)); el('lumber-resource').hidden = game.lumber === 0;
    text('builder-state',working ? 'Building' : game.builder.moving ? 'Moving' : 'Ready');
    text('phase-name',paused ? 'Paused' : ({prepare:'Build phase',wave:game.wave.flying?'Air wave':'In combat',complete:'Lane held',defeat:'Defeated'} as const)[game.phase]);
    text('phase-clock',game.phase === 'prepare' ? clock(game.secondsLeft) : game.phase === 'wave' ? `${game.wave.count - game.spawned + game.creeps.length} left` : `${game.kills} kills`);
    el('phase-name').parentElement!.classList.toggle('combat',game.phase === 'wave');
    el('speed-button').querySelector('span')!.textContent = speed+'×';
    el('pause-button').innerHTML = `${icon(paused?'play':'pause')}<span>${paused?'Resume':'Pause'}</span>`;
    el('pause-button').setAttribute('aria-label',paused?'Resume match':'Pause match');
    const start = el<HTMLButtonElement>('start-wave');
    start.disabled = game.phase === 'wave';
    start.innerHTML = `${icon(game.ended?'arrow-counter-clockwise':game.phase==='wave'?'sword':'play')}<span>${game.ended?'Play again':game.phase==='wave'?'Wave active':'Start wave'}</span>`;
    const first = Math.min(game.waveIndex,WAVES.length-5);
    const forecast = el('wave-list');
    const forecastKey = game.waveIndex+'/'+game.clearedWaves;
    if (forecast.dataset.window !== forecastKey) {
      forecast.dataset.window = forecastKey;
      forecast.innerHTML = WAVES.slice(first,first+5).map((w,n) => {
        const i = n+first;
        const description = `Wave ${i+1} · ${w.name} · ${i < game.clearedWaves ? 'Cleared' : w.category}`;
        return `<button id="wave-${i}" data-wave="${i}" class="wave-step ${i === game.waveIndex ? 'active' : ''}" title="${description}" aria-label="Inspect wave ${i+1}, ${w.name}">
          <img src="${asset(w.id)}" alt=""><small>${digits(i+1)}</small><strong>${description}</strong></button>`;
      }).join('');
    }
    el('entry-pin').innerHTML = game.wave.category === 'boss' ? `${icon('flame')} Broken gate` : `${icon('sign-in')} Creep entry`;
  }
  const boss = game.wave.category === 'boss' && game.phase === 'wave' ? game.creeps[0] : undefined;
  el('boss-panel').hidden = !boss;
  if (boss) {
    const bar = el<HTMLProgressElement>('boss-health');
    bar.max = boss.maxHp; bar.value = boss.hp;
    text('boss-hp', Math.ceil(boss.hp).toLocaleString('en-US')+' / '+boss.maxHp.toLocaleString('en-US'));
  }
  refreshDetails();
}

function startWave() {
  setForecast(false);
  if (game.ended) { restart(); return; }
  const result = game.startWave();
  if (result.ok) { chime('start'); redraw(); }
}

function closeDialog() {
  if (dialog.open) dialog.close();
  paused = false;
  lastFrame = performance.now();
  accumulator = 0;
  redraw();
}

type DialogAction = { label:string; fn:()=>void; secondary?:boolean };
function showDialog(kicker: string, title: string, content: string, actions: DialogAction[]) {
  paused = !game.ended;
  if (paused) audioMix?.silence();
  text('dialog-kicker',kicker); text('dialog-title',title);
  el('dialog-content').innerHTML = content;
  const footer = el('dialog-actions'); footer.replaceChildren();
  for (const action of actions) {
    const b = document.createElement('button');
    b.textContent = action.label; b.className = action.secondary ? 'secondary' : 'primary';
    b.addEventListener('click',action.fn); footer.append(b);
  }
  if (!dialog.open) dialog.showModal();
  refreshHUD();
}

function showGuide() {
  const hasUpgrades = game.faction.direct.length < game.faction.catalog.length;
  const buildTip = hasUpgrades ? 'Select a finished tower to upgrade it for the next stage’s cost.' : openingNotes[game.race][0];
  showDialog('Classic Maul · '+game.faction.name,'Field guide',`
    <p>Defend the ship through 35 waves. Ground enemies must pass both checkpoints. Wind Riders introduce air attacks on wave five. Archimonde ends the run if he boards alive.</p>
    <p>Quick build shows four shortcuts. Open <strong>All ${game.faction.catalog.length} towers</strong> to place any tower in your race’s catalog. ${buildTip}</p>
    <div class="guide-controls">
      <div><span>All towers / quick build</span><kbd>B / 1–4</kbd></div><div><span>Place repeatedly</span><kbd>Shift + click</kbd></div>
      <div><span>Select matching visible towers</span><kbd>Double-click / Ctrl-click</kbd></div><div><span>Add or remove a tower</span><kbd>Shift + click</kbd></div>
      <div><span>Box select / pan</span><kbd>Left-drag / middle-drag</kbd></div>
      <div><span>Move the camera on the minimap</span><kbd>Click or drag</kbd></div>
      <div><span>Move builder / focus fire</span><kbd>Right-click</kbd></div><div><span>Position / place by keyboard</span><kbd>Arrows / Enter</kbd></div>
      <div><span>Start wave / pause in combat</span><kbd>Space</kbd></div><div><span>Grid / route</span><kbd>G / R</kbd></div>
    </div><details class="roster"><summary>${game.faction.shortName} ${hasUpgrades ? 'tower tree' : 'towers'}</summary><p>Select a blueprint to place it.${hasUpgrades ? ' The price includes every required upgrade.' : ''}</p>
    ${game.faction.catalog.map(kind => `<button data-blueprint="${kind}" aria-label="Place ${towerName(kind)} blueprint">
      <img src="${asset(kind)}" alt=""><span>${buildPath(kind).map(towerName).join(' › ')}</span><small>${blueprintCost(kind)} gold</small></button>`).join('')}</details>
    <details class="roster"><summary>All 35 waves</summary>${WAVES.map((w,i) =>
      `<button data-roster="${i}"><img src="${asset(w.id)}" alt=""><span>${digits(i+1)} · ${w.name}</span><small>${w.category}</small></button>`).join('')}</details>`,[{label:'Return to match',fn:closeDialog}]);
}
function showWave(i: number, fromGuide = false) {
  const w = WAVES[i];
  const note = openingNotes[game.race][i] ?? ({boss:'Kill Archimonde before he boards. Even one remaining hit point is enough to sink the ship.',
    air:'Flies directly between checkpoints. Keep air weapons in range of its flight path.',
    champion:'Four champions follow the maze. Each survivor costs up to ten ship lives.',
    regular:'Follows the maze through both checkpoints. Each survivor costs up to five ship lives.'})[w.category];
  showDialog(`Wave ${digits(i+1)} · ${w.category === 'regular' ? 'Ground' : w.category}`,w.name,`
    <img class="dialog-unit" src="${asset(w.id)}" alt=""><p>${note}</p>
    <div class="dialog-stats"><div><span>Health per creep</span><strong>${w.hp}</strong></div>
    <div><span>Armor</span><strong>${w.armor} · ${w.armorType}</strong></div>
    <div><span>Wave size</span><strong>${w.count}</strong></div><div><span>Kill bounty</span><strong>${w.bounty} gold</strong></div></div>`,
    fromGuide ? [{label:'Back to field guide',fn:showGuide},{label:'Return to match',fn:closeDialog,secondary:true}] : [{label:'Return to match',fn:closeDialog}]);
}
el('dialog-content').addEventListener('click',e => {
  const row = (e.target as Element).closest<HTMLButtonElement>('[data-roster]');
  if (row) showWave(Number(row.dataset.roster),true);
  const blueprint = (e.target as Element).closest<HTMLButtonElement>('[data-blueprint]')?.dataset.blueprint as TowerKind | undefined;
  if (blueprint) { closeDialog(); arm(blueprint); }
});
function pause() {
  if (game.ended) { showEnd(); return; }
  if (dialog.open) { closeDialog(); return; }
  showDialog('Gray Lane','Match paused',`<p>Wave ${game.waveIndex+1} of ${WAVES.length} · ${game.lives} ship lives · ${game.gold} gold</p>`,[
    {label:'Resume match',fn:closeDialog},{label:'Restart match',fn:restart,secondary:true},
  ]);
}
function showEnd() {
  const win = game.phase === 'complete';
  showDialog('Gray Lane · Classic Maul',win?'The lane held':'Ship overrun',`
    <p>${win?'Archimonde has fallen. The ship can sail.':game.bossBoarded?'Archimonde boarded the ship. The Gray defense has fallen.':'The ship has lost its last life. A longer maze gives your towers more time to fire.'}</p>
    <div class="dialog-stats"><div><span>Waves cleared</span><strong>${game.clearedWaves} / ${WAVES.length}</strong></div>
    <div><span>Creeps defeated</span><strong>${game.kills}</strong></div><div><span>Ship lives</span><strong>${game.lives}</strong></div></div>`,
    [{label:'Play again',fn:restart},{label:'View battlefield',fn:closeDialog,secondary:true}]);
}
function restart() { resetMatch(game.race); }
function resetMatch(race: RaceId) {
  audioMix?.silence();
  setForecast(false);
  game = new Match(undefined,race); selection.replace([]); chosen = game.faction.quick[0]; armed = null; buildMenu = false; cursor = null; lastNotice = 0;
  lastEnd = false; endedAt = undefined; speed = 1; el('toast').hidden = true; board?.home(); closeDialog();
}

raceSelect.addEventListener('change',() => {
  const race = raceSelect.value as RaceId;
  if (!Object.hasOwn(RACES,race) || race === game.race) return;
  if (game.towers.length || game.waveIndex || game.phase !== 'prepare') {
    raceSelect.value = game.race;
    showDialog('Race selection','Start a new match?',`<p>Switching to ${RACES[race].name} starts wave one with 150 gold and replaces your current defense.</p>`,[
      {label:'Keep playing',fn:closeDialog},{label:'Start '+RACES[race].shortName+' match',fn:()=>resetMatch(race),secondary:true},
    ]);
  } else resetMatch(race);
  canvas.focus({preventScroll:true});
});

function summon(kind: Companion) {
  const t = currentTower();
  if (!t) return;
  const result = game.summonCompanion(t.id,kind);
  toast(result.text,!result.ok);
  redraw();
}
el('companion-buttons').addEventListener('click',e => {
  const kind = (e.target as Element).closest<HTMLButtonElement>('[data-summon]')?.dataset.summon as Companion | undefined;
  if (kind) summon(kind);
});

el('catalog').addEventListener('click', e => {
  const kind = (e.target as Element).closest<HTMLButtonElement>('button')?.dataset.kind as TowerKind | undefined;
  if (kind) choose(kind);
});
button('build-menu',() => buildMenu ? cancelPlacement() : openBuildMenu());
button('bloodlust-toggle',() => {
  const t = currentTower();
  if (t) { game.toggleBloodlust(t.id); redraw(); }
});
el('wave-list').addEventListener('click', e => {
  const card = (e.target as Element).closest<HTMLButtonElement>('[data-wave]');
  if (card) { setForecast(false); showWave(Number(card.dataset.wave)); }
});
function setForecast(open: boolean) {
  const toggle = el('forecast-toggle');
  toggle.setAttribute('aria-expanded', String(open));
}
button('forecast-toggle', () => setForecast(el('forecast-toggle').getAttribute('aria-expanded') !== 'true'));
const mapToolsToggle = el('map-tools-toggle');
function setMapTools(open: boolean) {
  mapToolsToggle.setAttribute('aria-expanded', String(open));
}
button('map-tools-toggle', () => setMapTools(mapToolsToggle.getAttribute('aria-expanded') !== 'true'));
document.addEventListener('pointerdown', event => {
  if (!(event.target instanceof Element)) return;
  if (!event.target.closest('.wave-forecast') && el('forecast-toggle').getAttribute('aria-expanded') === 'true') setForecast(false);
  if (!event.target.closest('.map-panel') && mapToolsToggle.getAttribute('aria-expanded') === 'true') setMapTools(false);
  if (buildMenu && !event.target.closest('.command-panel')) {
    buildMenu = false;
    redraw();
  }
});
button('build-action',() => actOnBlueprint());
button('upgrade-all',() => actOnBlueprint(true));
el('selected-group').addEventListener('click',e => {
  const kind = (e.target as Element).closest<HTMLButtonElement>('button')?.dataset.focus;
  const t = selection.members(game.towers).find(t => t.kind === kind && t.id !== selection.focus);
  if (t) { selection.replace([t.id,...selection.ids]); chosen = t.kind; redraw(); }
});
button('sell-action',() => {
  if (selection.focus === undefined) return;
  const result = game.sell(selection.focus);
  if (result.ok) { chime('build'); selection.members(game.towers); chosen = currentTower()?.kind ?? game.faction.quick[0]; }
  toast(result.text,!result.ok); redraw();
});
button('start-wave',startWave); button('guide-button',showGuide); button('pause-button',pause);
button('dialog-close',closeDialog);
dialog.addEventListener('cancel',e => {e.preventDefault();closeDialog();});
dialog.addEventListener('click',e => {if (e.target===dialog) closeDialog();});
button('sound-button',async () => {
  const revision = ++soundRevision;
  sound = !sound;
  showSoundState();
  if (!sound) { audioMix?.silence(); return; }
  try {
    audioContext ??= new AudioContext({latencyHint:'interactive'});
    audioMix ??= new CombatAudio(audioContext);
    await Promise.all([audioMix.loadRecordings(),audioContext.state==='running' ? undefined : audioContext.resume()]);
    if (revision===soundRevision && !document.hidden) chime('click');
  } catch {
    if (revision!==soundRevision) return;
    sound = false; audioMix?.silence(); showSoundState(); toast('Could not enable sound. Click the speaker to retry.',true);
  }
});
button('speed-button',() => { speed = speed===1?2:speed===2?4:1; redraw(); });
button('select-builder',cancelPlacement);
button('builder-focus',() => { cancelPlacement(); board?.focusBuilder(game); toast(builderMoveHint()); });
button('grid-button',() => {if (board) el('grid-button').setAttribute('aria-pressed',String(board.gridVisible = !board.gridVisible));});
button('route-button',() => {if (board) el('route-button').setAttribute('aria-pressed',String(board.routeVisible = !board.routeVisible));});
button('zoom-in',() => board?.zoom(1.2)); button('zoom-out',() => board?.zoom(1/1.2)); button('reset-view',() => board?.home());
window.addEventListener('keydown',e => {
  if (e.target instanceof HTMLSelectElement || e.altKey || e.metaKey || e.ctrlKey || !board || (e.target instanceof HTMLElement && e.target.isContentEditable)) return;
  if (dialog.open) { if (e.key.toLowerCase()==='p') closeDialog(); return; }
  const key = e.key.toLowerCase();
  if (e.target instanceof HTMLButtonElement && (key === 'enter' || key === ' ')) return;
  const hotkeyCard = buildMenu ? game.faction.direct : selection.ids.length ? commandCard() : [];
  const command = hotkeyCard.find(kind=>TOWERS[kind].hotkey.toLowerCase()===key);
  if (key >= '1' && key <= '4' && key.length === 1) { e.preventDefault(); choose(game.faction.quick[Number(key)-1]); }
  else if (key === 'escape') { setForecast(false); setMapTools(false); cancelPlacement(); }
  else if (key === 'b') { e.preventDefault(); openBuildMenu(); }
  else if (currentTower()?.kind === 'orc-rexxar' && Object.values(companionKeys).includes(key.toUpperCase())) {
    e.preventDefault();
    summon((Object.keys(companionKeys) as Companion[]).find(kind=>companionKeys[kind]===key.toUpperCase())!);
  }
  else if (command) {
    e.preventDefault();
    if (buildMenu) arm(command);
    else { chosen = command; actOnBlueprint(); }
  }
  else if (key === 'p') pause();
  else if (key === 'g') el('grid-button').click();
  else if (key === 'r') el('route-button').click();
  else if (key === ' ' && !e.repeat) {e.preventDefault(); if (game.phase==='prepare') startWave(); else pause();}
  else if (armed && ['arrowleft','arrowright','arrowup','arrowdown','enter'].includes(key)) {
    e.preventDefault();
    cursor ??= {x:3,z:0};
    if (key === 'enter') place(cursor,e.shiftKey);
    else {
      cursor = {x:Math.max(-11,Math.min(11,cursor.x+(key==='arrowright'?1:key==='arrowleft'?-1:0))),
        z:Math.max(-18,Math.min(18,cursor.z+(key==='arrowup'?1:key==='arrowdown'?-1:0)))};
      refreshPreview();
    }
  }
});

async function launch() {
  refreshHUD();
  try {
    const { Battlefield } = await import('./view/battlefield');
    board = new Battlefield(canvas,{
      hover(p) { if (!armed) return; cursor = p ? {x:Math.round(p.x),z:Math.round(p.z)} : null; refreshPreview(); },
      placing: () => armed !== null,
      click(p,id,shift,sameType,builder) {
        if (armed) { place(p,shift); return; }
        buildMenu = false;
        if (builder) { cancelPlacement(); return; }
        const t = game.towers.find(t => t.id === id && t.work !== 'queued');
        if (t && sameType) selection.sameType(t,game.towers,board!.towersInRect());
        else if (t && shift) selection.toggle(t.id);
        else if (!shift) selection.replace(t ? [t.id] : []);
        chosen = currentTower()?.kind ?? game.faction.quick[0];
        redraw();
      },
      box(ids,add) { buildMenu = false; selection.replace(add ? [...selection.ids,...ids] : ids); chosen = currentTower()?.kind ?? game.faction.quick[0]; redraw(); },
      move(p,creep) {
        if (armed) { cancelPlacement(); return; }
        if (selection.ids.length) {
          if (creep !== undefined) { const result = game.focusFire(selection.ids,creep); toast(result.text,!result.ok); }
        } else if (game.moveBuilder(p).ok) toast('Builder moving.');
      },
    });
    await board.scene.whenReadyAsync();
    const minimap = new Minimap(el<HTMLCanvasElement>('minimap'), board);
    el('loading').hidden = true;
    redraw();
    lastFrame = performance.now();
    const view = board;
    const combat: CombatEvent[] = [];
    const reportCombat = (e: CombatEvent) => { combat.push(e); };
    const soundPan = (at: Point) => view.soundPan(at);
    view.engine.runRenderLoop(() => {
      const now = performance.now();
      combat.length = 0;
      if (!paused && !game.ended && !document.hidden) {
        accumulator += Math.min((now-lastFrame)/1000,.25) * speed;
        const oldLives = game.lives;
        while (accumulator >= 1/HZ) { game.step(reportCombat); accumulator -= 1/HZ; }
        if (game.lives < oldLives) chime('leak');
      }
      lastFrame = now;
      if (now >= nextUi) {
        refreshHUD(); refreshPreview();
        minimap.draw(game, selection.ids);
        if (lastNotice !== game.noticeSerial) { lastNotice = game.noticeSerial; toast(game.notice); }
        if (now > toastEnd) el('toast').hidden = true;
        nextUi = now + 90;
      }
      if (game.ended) endedAt ??= now;
      // Give the last impact and Archimonde's fall time to finish after the simulation stops.
      const visualTick = game.tick + (endedAt === undefined ? accumulator : (now-endedAt)/1000)*HZ;
      if (sound && audioContext?.state==='running') audioMix?.combat(combat,visualTick,speed,soundPan);
      view.render(game,selection.ids,visualTick,combat);
      if (game.ended && !lastEnd && !view.showingBossDeath) { lastEnd = true; armed = null; refreshPreview(); showEnd(); }
    });
    document.addEventListener('visibilitychange',() => {
      lastFrame = performance.now(); accumulator = 0;
      if (document.hidden) audioMix?.silence();
      else if (sound && audioContext?.state==='suspended') void audioContext.resume().catch(() => {});
    });
  } catch (err) {
    console.error(err);
    el('loading').innerHTML = `${icon('warning-circle')}<span>3D rendering could not start. Enable hardware acceleration and reload.</span>`;
    el<HTMLButtonElement>('start-wave').disabled = true;
  }
}
void launch();
