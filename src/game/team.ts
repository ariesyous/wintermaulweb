import { lanes, laneIds, type LaneId, type Point } from './map';
import { blueprintCost, RACES, TOWERS, type RaceId, type TowerId } from './towers';
import type { Match } from './simulation';

export interface Seat { position: LaneId; race: RaceId; bot: boolean }
export interface Defender extends Seat {
  gold: number;
  builder: Point & {heading: number; moving: boolean};
  goal?: Point;
  nextBotOrder: number;
  nextSite: number;
}

export type BotSetting = 0 | 1 | 2 | 3 | 'fill';
export function isBotSetting(value: unknown): value is BotSetting {
  return value === 'fill' || value === 0 || value === 1 || value === 2 || value === 3;
}

export function makeTeam(humans: readonly Seat[], bots: BotSetting): Seat[] {
  if (!humans.length || humans.length > 2 || !isBotSetting(bots))
    throw Error('Choose one or two players and a valid bot setting.');
  const occupied = new Set(humans.map(seat => seat.position));
  if (occupied.size !== humans.length) throw Error('Each defender needs a different lane.');
  // Put bots downstream of the human entrances, with Gray guarding the last approach.
  const downstream = humans.flatMap(seat => lanes[seat.position].routes.flatMap(chain => chain.map(node => node.lane)));
  const open = [...new Set<LaneId>(['gray', ...downstream, ...laneIds])].filter(id => !occupied.has(id));
  const positions = bots === 'fill' ? open : open.slice(0,bots);
  return [...humans, ...positions.map(position => ({position, race:'human' as const, bot:true}))];
}

// Fill staggered rows across the lane, starting close to the builder and the creep route.
function sites(position: LaneId): Point[] {
  const {bounds, center} = lanes[position];
  const horizontal = bounds.maxX - bounds.minX > bounds.maxZ - bounds.minZ;
  const points: Point[] = [];
  for (const row of [0,1,-1,2,-2,3,-3,4,-4]) {
    for (const column of [0,1,-1,2,-2,3,-3,4,-4,5,-5]) {
      const along = row * 4, across = column * 2 + (row % 2 === 0 ? 1 : -1);
      const x = Math.round(center.x + (horizontal ? along : across));
      const z = Math.round(center.z + (horizontal ? across : along));
      if (x > bounds.minX && x < bounds.maxX && z > bounds.minZ && z < bounds.maxZ) points.push({x,z});
    }
  }
  return points;
}

const botSites = new Map<LaneId,Point[]>();
const opening: TowerId[] = ['lightning','fire','arcane','frost','lightning'];
export function playBot(match: Match, player: number) {
  const defender = match.defenders[player];
  if (match.tick < defender.nextBotOrder) return;
  defender.nextBotOrder = match.tick + 60;
  if (match.towers.some(t => t.owner === player && t.work === 'queued')) return;
  const own = match.towers.filter(t => t.owner === player);
  let kind = opening[own.length % opening.length];
  if (match.waveIndex >= 5 && own.length >= 4) {
    const advanced: TowerId[] = ['juvenile-phoenix','corruption','death','knight'];
    kind = advanced[own.length % advanced.length];
  }
  if (defender.race !== 'human') {
    const choices = RACES[defender.race].direct.filter(id => TOWERS[id].attack && blueprintCost(id) <= defender.gold);
    if (!choices.length) return;
    kind = choices[Math.min(choices.length-1, own.length % 3 + Math.floor(match.waveIndex / 5))];
  }
  if (defender.gold < blueprintCost(kind)) return;
  const choices = botSites.get(defender.position) ?? sites(defender.position);
  botSites.set(defender.position,choices);
  for (let attempt=0; attempt<Math.min(12,choices.length); attempt++) {
    const spot = choices[defender.nextSite++ % choices.length];
    if (match.build(spot,kind,player).ok) return;
  }
}
