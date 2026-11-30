import type { DeathEvent } from '../game/simulation';

export function deathStyle(event: DeathEvent) {
  if (event.kind === 'archimonde') return 'boss';
  if (event.flying) return 'flying';
  if (event.kind === 'wisp' || event.kind === 'eternal-spirit' || event.kind === 'fire-spirit') return 'spirit';
  if (event.kind === 'clockwerk' || event.kind.endsWith('-tank') || event.kind.endsWith('-golem')) return 'construct';
  return 'ground';
}
