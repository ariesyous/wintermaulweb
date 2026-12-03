import './style.css';
import { CombatAudio } from './audio/combatAudio';
import { Match, HZ, blueprintCost, type CombatEvent, type TowerKind } from './game/simulation';
import { CLASSIC, WAVES } from './game/reference';
import { RACES, TOWERS, buildPath, type RaceId } from './game/towers';
import { allies, companionKeys, type Companion } from './game/orcs';
import { laneIds, lanes, mapBounds, type LaneId, type Point } from './game/map';
import { TowerSelection } from './game/selection';
import { TeamRoom } from './net/room';
import { TeamLobby } from './view/teamLobby';
import type { Seat } from './game/team';
import type { Order } from './game/orders';
import type { Result } from './game/simulation';
import type { Battlefield } from './view/battlefield';
import { Minimap, drawStartingPosition, laneAt, minimapPoint } from './view/minimap';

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
    'Use Base Towers to shape a bend. Place an Arrow Tower on the inside so it can fire as Wisps approach and turn.',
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

let game = new Match(undefined,'human','red');
let board: Battlefield | undefined;
let chosen: TowerKind = 'base';
let armed: TowerKind | null = null;
const selection = new TowerSelection();
let cursor: Point | null = null;
let matchStarted = false;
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
const setup = el<HTMLDialogElement>('match-setup');
const setupForm = el<HTMLFormElement>('setup-form');
const setupStart = el<HTMLButtonElement>('setup-start');
const preparationNote = `Your ${CLASSIC.firstBuildSeconds}-second build timer starts when you enter the lane.`;
const setupPosition = el<HTMLSelectElement>('setup-position');
const setupMap = el<HTMLCanvasElement>('setup-map');
setupPosition.replaceChildren(...laneIds.map(id => new Option(lanes[id].name,id)));
function previewPosition() {
  const lane = lanes[setupPosition.value as LaneId];
  drawStartingPosition(setupMap,lane);
  el('setup-resources').innerHTML = [
    ['flag-pennant', WAVES.length+' waves'], ['coins', lane.startingGold+' starting gold'], ['shield-plus', CLASSIC.startingLives+' ship lives'],
  ].map(([symbol,label]) => `<span>${icon(symbol)}${label}</span>`).join('');
}
setupPosition.addEventListener('change',previewPosition);
setupMap.addEventListener('click',event => {
  const id = laneAt(minimapPoint(setupMap,event));
  if (id && !Array.from(setupPosition.options).find(o => o.value === id)?.disabled) {
    setupPosition.value = id; setupPosition.dispatchEvent(new Event('change',{bubbles:true}));
  }
});
el('race-options').innerHTML = Object.entries(RACES).map(([id,race]) => `
  <label class="race-option">
    <input type="radio" name="race" value="${id}" aria-label="${race.name}" aria-describedby="specialty-${id}">
    <img src="${asset(race.portrait)}" alt="">
    <span><strong>${race.name}</strong><small id="specialty-${id}">${race.specialty}</small></span>
  </label>`).join('');
const setupRaces = setupForm.elements.namedItem('race') as RadioNodeList;
const seat = (): Seat => ({position:setupPosition.value as LaneId,race:setupRaces.value as RaceId,bot:false});
const remoteCombat: CombatEvent[] = [];
const room = new TeamRoom({
  game: () => game, seat,
  reserve(host) {
    if (setupPosition.value === host.position) {
      setupPosition.value = laneIds.find(lane => lane !== host.position)!; previewPosition();
    }
  },
  begin: beginMatch,
  step: () => game.step(e => { if (!document.hidden && remoteCombat.length < 400) remoteCombat.push(e); }),
  update() {
    if (room.waiting) { audioMix?.silence(); accumulator = 0; }
    lastFrame = performance.now(); lobby.refresh(); syncLeaveWarning();
    if (room.playing && room.role === 'host' && !room.waiting && paused && !dialog.open) pause();
  },
});
const lobby = new TeamLobby(room,seat,() => matchStarted && !game.ended);
let teamMarkup = '';
const guestPlaying = () => room.playing && room.role === 'guest';
function warnBeforeLeaving(event: BeforeUnloadEvent) {
  if (room.playing && !game.ended) { event.preventDefault(); event.returnValue = true; }
}
function syncLeaveWarning() {
  if (room.playing && !game.ended) window.addEventListener('beforeunload',warnBeforeLeaving);
  else window.removeEventListener('beforeunload',warnBeforeLeaving);
}
window.addEventListener('pagehide',() => room.suspend(paused,speed));
window.addEventListener('pageshow',event => { if (event.persisted) room.wake(); });
function order(command: Order, done: (result: Result) => void) { room.issue(command,done); }
function endSession() { lobby.reset(); syncLeaveWarning(); closeDialog(); }
function continueWithBot() {
  if (game.defenders.length > 1) game.defenders[game.localPlayer === 0 ? 1 : 0].bot = true;
  endSession(); refreshTeam();
}
function refreshTeam() {
  el('team-hud').hidden = game.defenders.length === 1;
  if (game.defenders.length === 1) return;
  text('team-count','Team · '+game.defenders.length);
  if (!el<HTMLDetailsElement>('team-hud').open) return;
  const counts = game.defenders.map(() => 0);
  for (const tower of game.towers) counts[tower.owner]++;
  const markup = game.defenders.map((s,i) => {
    const towers = counts[i];
    const label = i === game.localPlayer ? 'You' : s.bot ? 'Bot' : 'Friend';
    return '<button data-player="'+i+'" data-towers="'+towers+'">'+label+' · '+lanes[s.position].name+' · '+s.gold+' gold · '+towers+(towers === 1 ? ' tower' : ' towers')+'</button>';
  }).join('');
  if (teamMarkup !== markup) { el('team-members').innerHTML = markup; teamMarkup = markup; }
}
el('team-hud').addEventListener('toggle',refreshTeam);
el('team-members').addEventListener('click',e => {
  const target = (e.target as Element).closest<HTMLButtonElement>('[data-player]');
  if (target) board?.panTo(game.defenders[Number(target.dataset.player)].builder);
});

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
  chosen = kind; armed = kind; selection.replace([]);
  if (!cursor) cursor = {x:game.lane.center.x+3, z:game.lane.center.z};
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
  const kind = armed;
  order({action:'build',at:cell,tower:kind},result => {
    if (!result.ok) { toast(result.text,true); refreshPreview(); return; }
    chime('build');
    if (!repeat && armed === kind) { selection.replace([result.id!]); armed = null; }
    redraw();
  });
}

function cancelPlacement(nextCursor: Point | null = null) {
  armed = null; selection.replace([]); cursor = nextCursor; chosen = game.faction.quick[0]; redraw();
}

function selectBuilder() {
  if (game.ended) { showEnd(); return; }
  cancelPlacement();
  board?.markGround(game.builder);
}

function focusCatalog() {
  if (game.ended) { showEnd(); return; }
  cancelPlacement(cursor);
  el('catalog').focus({preventScroll:true});
}

function commandCard() {
  const members = selection.members(game.towers);
  if (!members.length) return game.faction.catalog;
  return [...new Set(members.filter(t => t.work === 'ready').flatMap(t => TOWERS[t.kind].upgrades))];
}

function eligibleUpgrades() {
  return selection.members(game.towers).filter(t => game.canUpgrade(t, chosen));
}

function actOnBlueprint(all = false) {
  const eligible = eligibleUpgrades();
  if (eligible.length) {
    order({action:'upgrade',ids:(all ? eligible : eligible.slice(0,1)).map(t => t.id),tower:chosen},result => {
      if (result.ok) chime('build'); else toast(result.text,true);
      redraw();
    });
  } else if (armed) cancelPlacement();
  else arm(chosen);
}

function catalogButton(kind: TowerKind, upgrade: boolean) {
  const cost = upgrade ? TOWERS[kind].cost : blueprintCost(kind);
  const quick = game.faction.quick.indexOf(kind);
  const nativeKey = TOWERS[kind].hotkey;
  const directKey = game.faction.direct.includes(kind) ? 'B '+nativeKey : '';
  const key = upgrade ? nativeKey : quick>=0 ? String(quick+1) : directKey;
  const name = towerName(kind);
  const path = buildPath(kind).slice(0,-1).map(towerName);
  const origin = path.length ? 'Via '+path.join(' → ') : 'Direct build';
  const label = name+', '+cost+' gold '+(upgrade ? 'upgrade' : 'blueprint, '+origin);
  const shortcut = !upgrade && quick>=0 && directKey ? key+' / '+directKey : key;
  return `<button class="blueprint ${game.gold<cost?'unaffordable':''}" id="card-${kind}" data-kind="${kind}"
    aria-pressed="${kind===chosen && (armed!==null || upgrade)}" title="${label}${shortcut?' ('+shortcut+')':''}" aria-label="${label}">
    <img src="${asset(kind)}" alt=""><strong>${name}</strong>
    <span class="price">${icon('coins')}${upgrade?'+':''}${cost}</span>${key?`<kbd class="hotkey">${key}</kbd>`:''}</button>`;
}

function refreshDetails() {
  const members = selection.members(game.towers);
  const t = currentTower();
  const rexxar = t?.kind === 'orc-rexxar' && t.work === 'ready' ? t : undefined;
  const recharge = Math.max(0,Math.ceil(((rexxar?.summonReadyAt ?? 0)-game.tick)/HZ));
  const bloodlust = Math.max(0,Math.ceil(((t?.bloodlustUntil ?? 0)-game.tick)/HZ));
  const key = [game.race,chosen,armed,...members.map(t => t.id+'-'+t.kind+'-'+t.work),game.gold,game.phase,recharge,bloodlust,t?.bloodlustDisabled].join('/');
  if (key === detailKey) return;
  detailKey = key;
  const eligible = eligibleUpgrades();
  const upgrading = eligible.length > 0;
  const builderSelected = !t && !armed;
  const portrait = el<HTMLImageElement>('focus-portrait');
  const portraitId = t?.kind ?? armed ?? game.faction.portrait;
  if (portrait.getAttribute('src') !== asset(portraitId)) portrait.src = asset(portraitId);
  el('selection-panel').hidden = builderSelected;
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
  autocast.hidden = game.ended || t?.kind !== 'outland-warlock' || t.work !== 'ready';
  if (t && !autocast.hidden) {
    autocast.setAttribute('aria-pressed',String(!t.bloodlustDisabled));
    autocast.textContent = 'Bloodlust autocast '+(t.bloodlustDisabled ? 'off' : 'on');
    autocast.disabled = game.ended;
  }
  const summons = el('companion-actions');
  summons.hidden = game.ended || !rexxar;
  if (rexxar) {
    text('companion-status',recharge ? 'Mana ready in '+recharge+'s' : '50 mana · 30s duration');
    el('companion-buttons').innerHTML = (Object.keys(companionKeys) as Companion[]).map(kind =>
      `<button data-summon="${kind}" ${recharge||game.ended?'disabled':''}>${allies[kind].name} <kbd>${companionKeys[kind]}</kbd></button>`).join('');
  }
  let catalogTitle = game.faction.shortName+' towers';
  if (game.ended) catalogTitle = endTitle();
  else if (t) catalogTitle = cards.length ? 'Tower upgrades' : 'Tower commands';
  text('catalog-title', catalogTitle);
  const catalog = el('catalog');
  catalog.hidden = game.ended || !cards.length;
  el('match-results').hidden = !game.ended;
  el('build-menu').hidden = !t || game.ended;
  el('builder-hint').hidden = !builderSelected || game.ended;
  if (builderSelected) text('builder-hint',builderMoveHint());
  const markup = game.ended ? '' : cards.map(kind=>catalogButton(kind,!!t)).join('');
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
    const count = game.towers.filter(t => t.owner === game.localPlayer).length;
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
  action.hidden = builderSelected || game.ended;
  action.disabled = game.ended || (!!isWorking && !upgrading) || (upgrading && game.gold < TOWERS[chosen].cost);
  const batch = el<HTMLButtonElement>('upgrade-all');
  batch.hidden = game.ended || !upgrading || members.length < 2;
  const total = eligible.length * TOWERS[chosen].cost;
  batch.textContent = `Upgrade all ${eligible.length} to ${towerName(chosen)} · ${total} gold`;
  batch.disabled = game.ended || game.gold < total;
  const sell = el<HTMLButtonElement>('sell-action');
  sell.hidden = game.ended || !t;
  sell.disabled = game.ended;
  if (t) sell.innerHTML = `${icon('coins')} Sell · ${game.refund(t)}`;
  el('field-hint').hidden = !armed;
  if (armed) el('field-hint').innerHTML = `${icon('cursor-click')}Place ${tower.name} on open ground<span class="keyboard-hint"> · Shift to repeat · Esc to cancel</span>`;
}

function refreshHUD() {
  refreshTeam();
  const hostPaused = guestPlaying() && room.sharedPaused;
  if (guestPlaying()) speed = room.sharedSpeed;
  const key = [guestPlaying(),hostPaused,game.gold, game.lives, game.waveIndex, game.phase, game.secondsLeft, game.spawned, game.creeps.length, paused,speed].join('/');
  if (key !== hudKey) {
    hudKey = key;
    const change = el('change-race');
    change.title = room.playing ? 'Leave co-op match' : 'Change race · '+game.faction.name;
    change.innerHTML = icon('users-three')+(room.playing ? ' Leave co-op' : ' Change race');
    el<HTMLButtonElement>('speed-button').disabled = guestPlaying();
    el<HTMLButtonElement>('pause-button').disabled = guestPlaying();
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
    text('phase-name',hostPaused ? 'Host paused' : paused ? 'Paused' : ({prepare:'Build phase',wave:game.wave.flying?'Air wave':'In combat',complete:'Lane held',defeat:'Defeated'} as const)[game.phase]);
    text('phase-clock',game.phase === 'prepare' ? clock(game.secondsLeft) : game.phase === 'wave' ? `${game.waveCount - game.spawned + game.creeps.length} left` : `${game.kills} kills`);
    el('phase-name').parentElement!.classList.toggle('combat',game.phase === 'wave');
    el('speed-button').querySelector('span')!.textContent = speed+'×';
    el('pause-button').innerHTML = `${icon(paused?'play':'pause')}<span>${paused?'Resume':'Pause'}</span>`;
    el('pause-button').setAttribute('aria-label',paused?'Resume match':'Pause match');
    const start = el<HTMLButtonElement>('start-wave');
    start.disabled = game.phase === 'wave' || (guestPlaying() && !game.ended);
    start.title = game.ended ? 'Play again' : game.phase === 'wave' ? 'Wave active' : 'Start wave (Space)';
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
  if (game.ended) { openMatchSetup(); return; }
  if (guestPlaying()) { toast('The host starts each wave.'); return; }
  order({action:'wave'},result => { if (result.ok) { chime('start'); redraw(); } });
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
    <p>Defend the ship through 35 waves. Creeps follow the original ${game.lane.name} route through checkpoints and onward to the ship. Click the minimap to follow a leak downstream. Wind Riders introduce air attacks on wave five. Archimonde ends the run if he boards alive.</p>
    <p>Ground creeps visit waypoint 1, then waypoint 2. The gold outlines mark the ground each creep must reach. Build your maze around them.</p>
    <p>Choose any of the ${game.faction.catalog.length} ${game.faction.shortName} towers in the bottom panel. Each blueprint shows its full placement price. ${buildTip}</p>
    <div class="guide-controls">
      <div><span>Focus tower list / build shortcuts</span><kbd>B / 1–4</kbd></div><div><span>Place repeatedly</span><kbd>Shift + click</kbd></div>
      <div><span>Select matching visible towers</span><kbd>Double-click / Ctrl-click</kbd></div><div><span>Add or remove a tower</span><kbd>Shift + click</kbd></div>
      <div><span>Box select / pan</span><kbd>Left-drag / middle-drag</kbd></div>
      <div><span>Move the camera on the minimap</span><kbd>Click or drag</kbd></div>
      <div><span>Rotate / tilt the camera</span><kbd>Shift / Alt + scroll</kbd></div>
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
    champion:'Each entrance sends four champions. Each survivor costs up to ten ship lives.',
    regular:'Follows the checkpoints toward the ship. Each survivor costs up to five ship lives.'})[w.category];
  showDialog(`Wave ${digits(i+1)} · ${w.category === 'regular' ? 'Ground' : w.category}`,w.name,`
    <img class="dialog-unit" src="${asset(w.id)}" alt=""><p>${note}</p>
    <div class="dialog-stats"><div><span>Health per creep</span><strong>${w.hp}</strong></div>
    <div><span>Armor</span><strong>${w.armor} · ${w.armorType}</strong></div>
    <div><span>Wave size</span><strong>${w.count * game.routes.chains.length}</strong></div><div><span>Kill bounty</span><strong>${w.bounty} gold</strong></div></div>`,
    fromGuide ? [{label:'Back to field guide',fn:showGuide},{label:'Return to match',fn:closeDialog,secondary:true}] : [{label:'Return to match',fn:closeDialog}]);
}
el('dialog-content').addEventListener('click',e => {
  const row = (e.target as Element).closest<HTMLButtonElement>('[data-roster]');
  if (row) showWave(Number(row.dataset.roster),true);
  const blueprint = (e.target as Element).closest<HTMLButtonElement>('[data-blueprint]')?.dataset.blueprint as TowerKind | undefined;
  if (blueprint) { closeDialog(); arm(blueprint); }
});
function pause() {
  if (guestPlaying()) { toast('The host controls the match clock.'); return; }
  if (game.ended) { showEnd(); return; }
  if (dialog.open) { closeDialog(); return; }
  showDialog(game.lane.name+' Lane','Match paused',`<p>Wave ${game.waveIndex+1} of ${WAVES.length} · ${game.lives} ship lives · ${game.gold} gold</p>`,[
    {label:'Resume match',fn:closeDialog},{label:'Restart match',fn:openMatchSetup,secondary:true},
  ]);
}
function endTitle() { return game.phase === 'complete' ? 'The lane held' : 'Ship overrun'; }
function showEnd() {
  syncLeaveWarning(); room.saveTab(paused,speed);
  const win = game.phase === 'complete';
  showDialog(game.lane.name+' Lane · Classic Maul',endTitle(),`
    <p>${win?'Archimonde has fallen. The ship can sail.':game.bossBoarded?'Archimonde boarded the ship.':'The ship has lost its last life. A longer maze gives your towers more time to fire.'}</p>
    <div class="dialog-stats"><div><span>Waves cleared</span><strong>${game.clearedWaves} / ${WAVES.length}</strong></div>
    <div><span>Creeps defeated</span><strong>${game.kills}</strong></div><div><span>Ship lives</span><strong>${game.lives}</strong></div></div>`,
    [{label:'Play again',fn:openMatchSetup},{label:'View battlefield',fn:closeDialog,secondary:true}]);
}
function beginTeam(team: Seat[], player = 0, seed = 51401) {
  beginMatch(new Match(seed,team[player].race,team[player].position,team,player));
}
function beginMatch(next: Match, atSpeed = 1, wasPaused = false) {
  setup.close(); matchStarted = true; remoteCombat.length = 0;
  el<HTMLDetailsElement>('team-hud').open = false;
  teamMarkup = '';
  audioMix?.silence();
  setForecast(false);
  setMapTools(false);
  game = next; selection.replace([]); chosen = game.faction.quick[0]; armed = null; cursor = null; lastNotice = game.noticeSerial;
  text('position-name',game.lane.name+' Lane');
  lastEnd = false; endedAt = undefined; speed = atSpeed; el('toast').hidden = true; board?.home(game.lane); closeDialog(); canvas.focus({preventScroll:true});
  if (wasPaused) paused = true;
}

function previewSetupRace() {
  const race = setupRaces.value as RaceId;
  const faction = RACES[race];
  text('setup-race-name',faction.name);
  text('setup-race-tip',openingNotes[race][0]);
  el('setup-towers').innerHTML = faction.quick.slice(0,2).map(kind =>
    `<div><img src="${asset(kind)}" alt=""><strong>${towerName(kind)}</strong><small>${icon('coins')}${blueprintCost(kind)} gold</small></div>`).join('');
}

function openMatchSetup() {
  if (room.playing) {
    if (game.ended) endSession();
    else {
      showDialog('Co-op match','Leave this defense?','<p>Your teammate can continue with a bot in your lane.</p>',[
        {label:'Keep playing',fn:closeDialog},
        {label:'Leave match',fn:() => { endSession(); matchStarted = false; openMatchSetup(); },secondary:true},
      ]);
      return;
    }
  }
  setupRaces.value = game.race;
  setupPosition.value = game.lane.id;
  previewPosition();
  previewSetupRace();
  const replacing = matchStarted && !game.ended;
  el('setup-cancel').hidden = !matchStarted;
  text('setup-cancel',dialog.open ? 'Back' : game.ended ? 'View battlefield' : 'Keep playing');
  setupStart.querySelector('span')!.textContent = replacing ? 'Start new match' : 'Start match';
  if (!setupStart.disabled) text('setup-note',replacing ? 'Starting a new match replaces your current defense.' : preparationNote);
  audioMix?.silence();
  lobby.refresh();
  setup.showModal();
  setup.querySelector<HTMLElement>('.setup-scroll')!.scrollTop = 0;
}

function cancelMatchSetup() {
  if (!matchStarted) return;
  lobby.reset(); setup.close();
  lastFrame = performance.now();
}

button('change-race',openMatchSetup);
button('reconnect-bot',continueWithBot);
button('reconnect-leave',() => { endSession(); matchStarted = false; openMatchSetup(); });
button('setup-cancel',cancelMatchSetup);
setup.addEventListener('cancel',e => { e.preventDefault(); cancelMatchSetup(); });
setupForm.addEventListener('change',event => {
  previewSetupRace();
  if (event.target === setupPosition || (event.target instanceof HTMLInputElement && event.target.name === 'race')) lobby.changed();
});
setupForm.addEventListener('submit',e => {
  e.preventDefault();
  if (!setup.open || setupStart.disabled) return;
  lobby.submit(team => beginTeam(team));
});

function summon(kind: Companion) {
  const t = currentTower();
  if (!t) return;
  order({action:'summon',id:t.id,companion:kind},result => { toast(result.text,!result.ok); redraw(); });
}
el('companion-buttons').addEventListener('click',e => {
  const kind = (e.target as Element).closest<HTMLButtonElement>('[data-summon]')?.dataset.summon as Companion | undefined;
  if (kind) summon(kind);
});

el('catalog').addEventListener('click', e => {
  const kind = (e.target as Element).closest<HTMLButtonElement>('button')?.dataset.kind as TowerKind | undefined;
  if (kind) choose(kind);
});
button('build-menu',focusCatalog);
button('match-results',showEnd);
button('bloodlust-toggle',() => {
  const t = currentTower();
  if (t) order({action:'bloodlust',id:t.id},result => { toast(result.text,!result.ok); redraw(); });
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
  order({action:'sell',id:selection.focus},result => {
    if (result.ok) { chime('build'); selection.members(game.towers); chosen = currentTower()?.kind ?? game.faction.quick[0]; }
    toast(result.text,!result.ok); redraw();
  });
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
button('select-builder',selectBuilder);
button('builder-focus',() => { board?.focusBuilder(game); selectBuilder(); });
button('grid-button',() => {if (board) el('grid-button').setAttribute('aria-pressed',String(board.gridVisible = !board.gridVisible));});
button('route-button',() => {if (board) el('route-button').setAttribute('aria-pressed',String(board.routeVisible = !board.routeVisible));});
button('zoom-in',() => board?.zoom(1.2)); button('zoom-out',() => board?.zoom(1/1.2)); button('reset-view',() => board?.home());
button('map-overview',() => board?.fitMap());
button('rotate-left',() => board?.rotate(-1));
button('rotate-right',() => board?.rotate(1));
button('tilt-up',() => board?.tilt(-1));
button('tilt-down',() => board?.tilt(1));
window.addEventListener('keydown',e => {
  if (room.waiting || setup.open || e.altKey || e.metaKey || e.ctrlKey || !board || (e.target instanceof HTMLElement && e.target.isContentEditable)) return;
  if (dialog.open) { if (e.key.toLowerCase()==='p') closeDialog(); return; }
  const key = e.key.toLowerCase();
  if (e.target instanceof HTMLButtonElement && (key === 'enter' || key === ' ')) return;
  const catalogFocused = !selection.ids.length && el('catalog').contains(document.activeElement);
  const hotkeyCard = catalogFocused ? game.faction.direct : selection.ids.length ? commandCard() : [];
  const command = hotkeyCard.find(kind=>TOWERS[kind].hotkey.toLowerCase()===key);
  if (key >= '1' && key <= '4' && key.length === 1) { e.preventDefault(); choose(game.faction.quick[Number(key)-1]); }
  else if (key === 'escape') { setForecast(false); setMapTools(false); cancelPlacement(); canvas.focus({preventScroll:true}); }
  else if (key === 'b') { e.preventDefault(); focusCatalog(); }
  else if (currentTower()?.kind === 'orc-rexxar' && Object.values(companionKeys).includes(key.toUpperCase())) {
    e.preventDefault();
    summon((Object.keys(companionKeys) as Companion[]).find(kind=>companionKeys[kind]===key.toUpperCase())!);
  }
  else if (command) {
    e.preventDefault();
    if (catalogFocused) arm(command);
    else { chosen = command; actOnBlueprint(); }
  }
  else if (key === 'p') pause();
  else if (key === 'g') el('grid-button').click();
  else if (key === 'r') el('route-button').click();
  else if (key === ' ' && !e.repeat) {e.preventDefault(); if (game.phase==='prepare') startWave(); else pause();}
  else if (armed && ['arrowleft','arrowright','arrowup','arrowdown','enter'].includes(key)) {
    e.preventDefault();
    cursor ??= {x:game.lane.center.x+3,z:game.lane.center.z};
    if (key === 'enter') place(cursor,e.shiftKey);
    else {
      cursor = {x:Math.max(mapBounds.minX+1,Math.min(mapBounds.maxX-1,cursor.x+(key==='arrowright'?1:key==='arrowleft'?-1:0))),
        z:Math.max(mapBounds.minZ+1,Math.min(mapBounds.maxZ-1,cursor.z+(key==='arrowup'?1:key==='arrowdown'?-1:0)))};
      refreshPreview();
    }
  }
});

async function launch() {
  openMatchSetup();
  refreshHUD();
  try {
    const { Battlefield } = await import('./view/battlefield');
    board = new Battlefield(canvas,{
      hover(p) { if (!armed) return; cursor = p ? {x:Math.round(p.x),z:Math.round(p.z)} : null; refreshPreview(); },
      placing: () => armed !== null,
      click(p,id,shift,sameType,builder) {
        if (armed) { place(p,shift); return; }
        if (builder) { selectBuilder(); return; }
        const t = game.towers.find(t => t.id === id && t.owner === game.localPlayer && t.work !== 'queued');
        if (t && sameType) selection.sameType(t,game.towers.filter(tower => tower.owner === game.localPlayer),board!.towersInRect());
        else if (t && shift) selection.toggle(t.id);
        else if (!shift) selection.replace(t ? [t.id] : []);
        chosen = currentTower()?.kind ?? game.faction.quick[0];
        redraw();
      },
      box(ids,add) { const own = ids.filter(id => game.towers.some(t => t.id === id && t.owner === game.localPlayer)); selection.replace(add ? [...selection.ids,...own] : own); chosen = currentTower()?.kind ?? game.faction.quick[0]; redraw(); },
      move(p,creep) {
        if (game.ended) { showEnd(); return; }
        if (armed) { cancelPlacement(); return; }
        if (selection.ids.length) {
          if (creep !== undefined) order({action:'focus',ids:[...selection.ids],target:creep},result => toast(result.text,!result.ok));
        } else {
          order({action:'move',at:p},({destination}) => { if (destination) board?.markGround(destination); });
        }
      },
    });
    board.home(game.lane);
    await board.scene.whenReadyAsync();
    const minimap = new Minimap(el<HTMLCanvasElement>('minimap'), board);
    el('loading').hidden = true;
    await lobby.available();
    text('setup-note',preparationNote);
    redraw();
    lastFrame = performance.now();
    const view = board;
    const combat: CombatEvent[] = [];
    const reportCombat = (e: CombatEvent) => { combat.push(e); };
    const soundPan = (at: Point) => view.soundPan(at);
    view.engine.runRenderLoop(() => {
      const now = performance.now();
      combat.length = 0;
      if (remoteCombat.length) { combat.push(...remoteCombat); remoteCombat.length = 0; }
      if (!guestPlaying() && !room.waiting && !setup.open && !paused && !game.ended && !document.hidden) {
        accumulator += Math.min((now-lastFrame)/1000,.25) * speed;
        const oldLives = game.lives;
        while (accumulator >= 1/HZ) { game.step(reportCombat); accumulator -= 1/HZ; }
        if (game.lives < oldLives) chime('leak');
      }
      room.clock(paused || document.hidden,speed);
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
      if (game.ended && !lastEnd && !setup.open && !view.showingBossDeath) { lastEnd = true; armed = null; refreshPreview(); showEnd(); }
    });
    document.addEventListener('visibilitychange',() => {
      lastFrame = performance.now(); accumulator = 0;
      if (document.hidden) room.saveTab(paused,speed);
      room.clock(paused || document.hidden,speed);
      if (document.hidden) audioMix?.silence();
      else if (sound && audioContext?.state==='suspended') void audioContext.resume().catch(() => {});
    });
  } catch (err) {
    console.error(err);
    const message = '3D rendering could not start. Enable hardware acceleration and reload.';
    text('setup-note',message);
    setupStart.disabled = true;
    el('loading').innerHTML = `${icon('warning-circle')}<span>${message}</span>`;
    el<HTMLButtonElement>('start-wave').disabled = true;
  }
}
void launch();
