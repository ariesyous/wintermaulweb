import type { Tower } from './simulation';

/** The focused tower is always first, including after a sale or Shift-toggle. */
export class TowerSelection {
  ids: number[] = [];
  get focus() { return this.ids[0]; }

  replace(ids: readonly number[]) { this.ids = [...new Set(ids)]; }

  toggle(id: number) {
    if (this.ids.includes(id)) this.ids = this.ids.filter(member => member !== id);
    else this.ids = [id, ...this.ids];
  }

  sameType(clicked: Tower, towers: readonly Tower[], visible: readonly number[]) {
    const inView = new Set(visible);
    this.replace([clicked.id, ...towers.filter(t =>
      t.work !== 'queued' && t.kind === clicked.kind && inView.has(t.id),
    ).map(t => t.id)]);
  }

  members(towers: readonly Tower[]) {
    const byId = new Map(towers.map(t => [t.id, t]));
    const live = this.ids.map(id => byId.get(id)).filter((t): t is Tower => !!t);
    if (live.length !== this.ids.length) this.ids = live.map(t => t.id);
    return live;
  }
}
