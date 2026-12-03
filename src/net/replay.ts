import { lanes } from '../game/map';
import { applyOrder, isOrder, record, type Order } from '../game/orders';
import { Match } from '../game/simulation';
import { isBotSetting, makeTeam, type BotSetting, type Seat } from '../game/team';
import { RACES } from '../game/towers';

export interface Start { host: Seat; guest: Seat; bots: BotSetting; seed: number }
export interface PlayedOrder { tick: number; player: number; order: Order }
export const natural = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;
export function validSeat(s: unknown): s is Seat {
  return record(s) && s.bot === false && typeof s.position === 'string' && Object.hasOwn(lanes,s.position)
    && typeof s.race === 'string' && Object.hasOwn(RACES,s.race);
}
export function validStart(s: unknown): s is Start {
  return record(s) && validSeat(s.host) && validSeat(s.guest) && s.host.position !== s.guest.position
    && isBotSetting(s.bots) && natural(s.seed) && s.seed <= 0xffffffff;
}
export function validPlayedOrder(o: unknown): o is PlayedOrder {
  return record(o) && natural(o.tick) && (o.player === 0 || o.player === 1) && isOrder(o.order);
}
export function newDefense(start: Start, player: number) {
  const team = makeTeam([start.host,start.guest],start.bots);
  return new Match(start.seed,team[player].race,team[player].position,team,player);
}

/** Rebuild from authoritative orders at their original ticks, including same-tick ordering. */
export async function replayDefense(start: Start, orders: PlayedOrder[], tick: number, player: number, current: () => boolean) {
  const game = newDefense(start,player);
  let index = 0;
  while (current()) {
    const deadline = performance.now() + 12;
    do {
      const next = orders[index];
      if (next && (next.tick < game.tick || next.tick > tick)) throw Error('Invalid match history.');
      if (next?.tick === game.tick) { applyOrder(game,next.player,next.order); index++; }
      else if (game.tick === tick) return game;
      else if (game.ended) throw Error('The saved clock extends past the end of the match.');
      else game.step();
    } while (performance.now() < deadline);
    await new Promise(resolve => setTimeout(resolve,0));
  }
}
