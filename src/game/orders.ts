import type { Point } from './map';
import { allies, type Companion } from './orcs';
import { TOWERS, type TowerId } from './towers';
import type { Match, Result } from './simulation';

export type Order =
  | {action:'build'; at:Point; tower:TowerId}
  | {action:'move'; at:Point}
  | {action:'sell' | 'bloodlust'; id:number}
  | {action:'upgrade'; ids:number[]; tower:TowerId}
  | {action:'focus'; ids:number[]; target:number}
  | {action:'summon'; id:number; companion:Companion}
  | {action:'wave'};

export const record = (value: unknown): value is Record<string,unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
export const positiveId = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
const tower = (value: unknown) => typeof value === 'string' && Object.hasOwn(TOWERS,value);
const ids = (value: unknown) => Array.isArray(value) && value.length <= 1024 && value.every(positiveId);
const at = (value: unknown) => record(value) && Number.isFinite(value.x) && Number.isFinite(value.z);
export function isOrder(value: unknown): value is Order {
  if (!record(value)) return false;
  switch (value.action) {
    case 'build': return at(value.at) && tower(value.tower);
    case 'move': return at(value.at);
    case 'sell': case 'bloodlust': return positiveId(value.id);
    case 'upgrade': return ids(value.ids) && tower(value.tower);
    case 'focus': return ids(value.ids) && positiveId(value.target);
    case 'summon': return positiveId(value.id) && typeof value.companion === 'string' && Object.hasOwn(allies,value.companion);
    case 'wave': return true;
    default: return false;
  }
}

export function applyOrder(game: Match, player: number, order: Order): Result {
  switch (order.action) {
    case 'build': return game.build(order.at,order.tower,player);
    case 'move': return game.moveBuilder(order.at,player);
    case 'sell': return game.sell(order.id,player);
    case 'upgrade': return game.upgradeGroup(order.ids,order.tower,player);
    case 'focus': return game.focusFire(order.ids,order.target,player);
    case 'summon': return game.summonCompanion(order.id,order.companion,player);
    case 'bloodlust': return game.toggleBloodlust(order.id,player);
    case 'wave': return player === 0 ? game.startWave() : {ok:false,text:'The host starts each wave.'};
  }
}
