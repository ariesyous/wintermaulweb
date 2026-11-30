import type { AttackType, TowerAttack, TowerDefinition, TowerId } from './towers';

/** The custom towers share the Tidal Guardian's 1,200-speed primary missile. */
export function attack(type: AttackType, damage: number, range: number, cooldown: number, damagePoint: number, overrides: Partial<TowerAttack> = {}): TowerAttack {
  return {
    type, damageBase: damage - 1, dice: 1, sides: 1, range, cooldown, damagePoint,
    projectileSpeed: range === 128 ? 0 : 1200, ground: true, air: true, splash: [], ...overrides,
  };
}

export function tower(id: TowerId, name: string, rawcode: string, cost: number, hotkey: string, weapon: TowerAttack | null, description: string, upgrades: readonly TowerId[] = []): TowerDefinition {
  return { id, name, rawcode, cost, hotkey, attack: weapon, description, upgrades, buildTime: 1 };
}

/** Tidal Guardian derivatives inherit zero damage in the medium and small damage rings. */
export function splashRings(full: number, medium: number, small: number) {
  return [{ radius: full, factor: 1 }, { radius: medium, factor: 0 }, { radius: small, factor: 0 }];
}
