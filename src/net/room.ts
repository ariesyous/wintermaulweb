import { applyOrder, isOrder, positiveId, record, type Order } from '../game/orders';
import type { Match, Result } from '../game/simulation';
import { isBotSetting, type BotSetting, type Seat } from '../game/team';
import { PeerLink, readInvite, roomPattern, type Role } from './peer';
import { natural, newDefense, replayDefense, validPlayedOrder, validSeat, validStart, type PlayedOrder, type Start } from './replay';

interface Hooks {
  game(): Match;
  seat(): Seat;
  reserve(host: Seat): void;
  begin(game: Match, speed?: number, paused?: boolean): void;
  step(): void;
  update(): void;
}
const protocolVersion = 3;
const storageKey = 'wintermaul.coop.v3';
const validSpeed = (s: unknown): s is number => s === 1 || s === 2 || s === 4;
interface Transfer { start: Start; tick: number; count: number; speed: number; paused: boolean; orders: PlayedOrder[] }

// Reliable, ordered messages give both simulations the same commands at the same ticks.
// The host owns the clock and binds remote commands to the guest's seat.
export class TeamRoom {
  role?: Role;
  online = false;
  playing = false;
  waiting = false;
  hasDefense = false;
  endedByHost = false;
  ready = false;
  direct = false;
  bots: BotSetting = 0;
  remote?: Seat;
  share = '';
  status = '';
  sharedPaused = false;
  sharedSpeed = 1;
  private revision = 0;
  private link?: PeerLink;
  private sequence = 0;
  private lastRemoteRequest = 0;
  private pending = new Map<number,(result: Result) => void>();
  private lastTick = -1;
  private address?: string;
  private retry?: number;
  private startData?: Start;
  private history: PlayedOrder[] = [];
  private transfer?: Transfer;

  constructor(private hooks: Hooks) {}

  private clearLink() {
    clearTimeout(this.retry);
    const link = this.link;
    this.link = undefined;
    link?.close();
    this.online = false;
    this.transfer = undefined;
    this.sequence = this.lastRemoteRequest = 0;
    this.lastTick = -1;
    this.pending.clear();
  }
  close() {
    if (this.playing && this.online) this.send({type:this.role === 'host' ? 'room-ended' : 'away'});
    this.clearLink();
    this.role = undefined;
    this.playing = this.waiting = this.hasDefense = this.endedByHost = this.ready = this.sharedPaused = false;
    this.sharedSpeed = 1;
    this.remote = undefined;
    this.share = this.status = '';
    this.address = this.startData = undefined;
    this.history = [];
    this.revision = 0;
    try { sessionStorage.removeItem(storageKey); } catch { /* Storage can be disabled. */ }
  }
  private dropped(reason: string) {
    this.clearLink();
    this.ready = false;
    this.share = '';
    this.status = reason;
    if (this.playing && !(this.hasDefense && this.hooks.game().ended)) {
      this.waiting = true;
      if (!this.endedByHost && (!this.direct || this.role === 'host')) {
        this.retry = window.setTimeout(() => this.reconnect(this.direct),this.direct ? 250 : 1800);
      }
    } else {
      this.close();
      this.status = reason;
    }
    this.hooks.update();
  }
  connect(role: Role, direct: boolean, address?: string) {
    this.close();
    this.role = role;
    this.openLink(direct,address);
  }
  reconnect(direct: boolean, address?: string) {
    if (!this.waiting || this.endedByHost) return;
    this.openLink(direct,address ?? (direct ? undefined : this.address));
  }
  private openLink(direct: boolean, address?: string) {
    const role = this.role!;
    this.clearLink();
    this.direct = direct;
    this.address = address;
    this.share = '';
    this.status = direct ? 'Gathering connection details…' : 'Connecting to the room service…';
    const link = this.link = new PeerLink({
      invite: url => {
        if (!direct) this.address = readInvite(url)?.value;
        this.share = url; this.status = direct ? 'Send the invite, then paste your friend’s reply here.' : 'Send this invite to your friend.'; this.hooks.update();
      },
      reply: code => { this.share = code; this.status = 'Send this reply to the host to finish connecting.'; this.hooks.update(); },
      connected: () => {
        this.online = true; this.share = ''; this.status = '';
        if (role === 'host' && this.waiting && this.startData) {
          this.status = 'Restoring your friend’s lane…';
          this.send({type:'restore',start:this.startData,tick:this.hooks.game().tick,count:this.history.length,
            speed:this.sharedSpeed,paused:this.sharedPaused});
        } else if (role === 'host') this.publishLobby();
        this.hooks.update();
      },
      message: data => this.receive(data),
      closed: reason => { if (this.link === link) this.dropped(reason); },
    });
    this.hooks.update();
    const connecting = direct ? link.direct(role,address) : link.automatic(role,address);
    void connecting.catch(error => { if (this.link === link) this.dropped(error instanceof Error ? error.message : 'Could not open the connection.'); });
  }

  // The host keeps the authoritative history. The guest only needs the room address after a reload.
  saveTab(paused: boolean, speed: number) {
    try {
      if (!this.playing || this.endedByHost || (this.hasDefense && this.hooks.game().ended)) { sessionStorage.removeItem(storageKey); return; }
      if (this.role === 'host' && !this.hasDefense) return;
      const saved = this.role === 'host' ? {start:this.startData,orders:this.history,tick:this.hooks.game().tick,paused,speed} : {};
      sessionStorage.setItem(storageKey,JSON.stringify({role:this.role,direct:this.direct,address:this.address,...saved}));
    } catch { /* A live room still works when tab storage is unavailable. */ }
  }
  suspend(paused: boolean, speed: number) {
    this.saveTab(paused,speed);
    if (this.playing && this.online) this.send({type:'away'});
    this.clearLink();
  }
  wake() {
    if (this.playing) this.dropped('Reconnecting after returning to the match.');
  }
  async restoreTab(invite: ReturnType<typeof readInvite>): Promise<boolean> {
    let saved: unknown;
    try { saved = JSON.parse(sessionStorage.getItem(storageKey) ?? 'null'); } catch { return false; }
    if (!record(saved) || (saved.role !== 'host' && saved.role !== 'guest') || typeof saved.direct !== 'boolean') return false;
    const address = typeof saved.address === 'string' ? saved.address : undefined;
    if (!saved.direct && (!address || !roomPattern.test(address))) return false;
    if (invite && (saved.role === 'host' || invite.value !== address)) return false;
    if (saved.role === 'host' && !(validStart(saved.start) && Array.isArray(saved.orders) && saved.orders.every(validPlayedOrder)
      && natural(saved.tick) && validSpeed(saved.speed) && typeof saved.paused === 'boolean')) return false;
    this.role = saved.role; this.direct = saved.direct; this.address = address;
    this.playing = this.waiting = true; this.status = 'Restoring the co-op match…';
    this.hooks.update();
    if (saved.role === 'host') {
      const start = saved.start as Start;
      this.startData = start; this.history = saved.orders as PlayedOrder[];
      let game: Match | undefined;
      try { game = await replayDefense(start,this.history,saved.tick as number,0,() => this.startData === start); }
      catch { this.close(); this.status = 'The saved defense could not be restored.'; this.hooks.update(); return false; }
      if (!game) return true;
      this.hasDefense = true; this.remote = start.guest; this.bots = start.bots;
      this.sharedSpeed = saved.speed as number; this.sharedPaused = saved.paused === true;
      this.hooks.begin(game,this.sharedSpeed,this.sharedPaused);
    }
    if (!this.direct || this.role === 'host') this.reconnect(this.direct);
    else { this.status = 'Paste the fresh direct invite from the host.'; this.hooks.update(); }
    return true;
  }
  async accept(reply: string) {
    const link = this.link;
    try { await link?.accept(reply); if (this.link === link) this.status = 'Connecting to your friend…'; }
    catch { if (this.link === link) this.status = 'That reply could not be read. Paste the entire reply from this invite.'; }
    this.hooks.update();
  }
  private send(message: Record<string,unknown>) { this.link?.send({version:protocolVersion,...message}); }
  private publishLobby() {
    this.send({type:'lobby', revision:this.revision, host:this.hooks.seat(), bots:this.bots});
  }
  private publishPick() {
    this.send({type:'pick', revision:this.revision, guest:this.hooks.seat(), ready:this.ready});
  }
  changed() {
    if (this.playing || !this.online) return;
    this.ready = false;
    if (this.role === 'host') { this.revision++; this.publishLobby(); }
    else if (this.remote) this.publishPick();
    this.hooks.update();
  }
  toggleReady() {
    if (!this.online || this.role !== 'guest' || !this.remote || this.playing) return;
    this.ready = !this.ready;
    this.publishPick(); this.hooks.update();
  }
  start() {
    if (!this.online || this.role !== 'host' || !this.ready || !this.remote || this.playing) return;
    const host = this.hooks.seat(), guest = this.remote;
    if (host.position === guest.position) return;
    const seed = crypto.getRandomValues(new Uint32Array(1))[0];
    this.startData = {host,guest,bots:this.bots,seed};
    this.playing = this.hasDefense = true;
    this.send({type:'start',...this.startData});
    this.hooks.begin(newDefense(this.startData,0)); this.saveTab(false,1); this.hooks.update();
  }
  issue(order: Order, done: (result: Result) => void) {
    const game = this.hooks.game();
    if (!this.playing) { done(order.action === 'wave' ? game.startWave() : applyOrder(game,game.localPlayer,order)); return; }
    if (this.waiting || !this.online) { done({ok:false,text:'The match is paused while your teammate reconnects.'}); return; }
    if (this.role === 'guest') {
      if (this.pending.size >= 32) { done({ok:false,text:'Waiting for the host to confirm your orders.'}); return; }
      const request = ++this.sequence;
      this.pending.set(request,done);
      this.send({type:'order',request,order});
    } else {
      const result = applyOrder(game,0,order);
      if (result.ok) this.history.push({tick:game.tick,player:0,order});
      this.send({type:'apply',tick:game.tick,player:0,request:0,order});
      done(result);
    }
  }
  clock(paused: boolean, speed: number) {
    if (!this.playing || this.waiting || this.role !== 'host') return;
    const game = this.hooks.game();
    // Let the guest display every host simulation update, including at normal speed.
    if (this.lastTick === game.tick && paused === this.sharedPaused && speed === this.sharedSpeed) return;
    this.lastTick = game.tick; this.sharedPaused = paused; this.sharedSpeed = speed;
    this.send({type:'clock',tick:game.tick,paused,speed});
  }
  private catchUp(tick: unknown) {
    const game = this.hooks.game();
    if (typeof tick !== 'number' || !Number.isSafeInteger(tick) || tick < game.tick || tick-game.tick > 600) return false;
    while (game.tick < tick && !game.ended) this.hooks.step();
    return game.tick === tick;
  }
  private restoreGuest(t: Transfer) {
    this.status = 'Restoring the wave, towers and builders…';
    this.hooks.update();
    void replayDefense(t.start,t.orders,t.tick,1,() => this.transfer === t).then(game => {
      if (!game || this.transfer !== t) return;
      this.remote = t.start.host; this.bots = t.start.bots;
      this.hasDefense = true; this.sharedPaused = t.paused; this.sharedSpeed = t.speed;
      this.hooks.begin(game,t.speed); this.saveTab(false,t.speed);
      this.send({type:'restored',tick:game.tick});
    }).catch(() => { if (this.transfer === t) this.dropped('The match history could not be restored.'); });
  }
  private recoveryMessage(m: Record<string,unknown>) {
    if (this.role === 'host') {
      if (m.type === 'restore-next' && natural(m.offset) && m.offset < this.history.length) {
        // Acknowledge each batch before sending another, keeping below the data channel message limit.
        const orders: PlayedOrder[] = [];
        let size = 0;
        for (let i=m.offset; i<this.history.length; i++) {
          const entry = this.history[i], bytes = JSON.stringify(entry).length+1;
          if (orders.length && size+bytes > 24000) break;
          orders.push(entry); size += bytes;
        }
        this.send({type:'restore-orders',offset:m.offset,orders});
      } else if (m.type === 'restored' && m.tick === this.hooks.game().tick) {
        this.waiting = false; this.lastTick = -1;
        this.send({type:'resume'}); this.hooks.update();
      }
      return;
    }
    if (m.type === 'restore' && validStart(m.start) && natural(m.count) && natural(m.tick) && validSpeed(m.speed) && typeof m.paused === 'boolean') {
      this.playing = this.waiting = true;
      this.transfer = {start:m.start,tick:m.tick,count:m.count,speed:m.speed,paused:m.paused,orders:[]};
      this.status = 'Receiving the match from the host…';
      this.hooks.update();
      if (m.count) this.send({type:'restore-next',offset:0}); else this.restoreGuest(this.transfer);
    } else if (m.type === 'restore-orders' && this.transfer) {
      const t = this.transfer;
      if (m.offset !== t.orders.length || !Array.isArray(m.orders) || !m.orders.length ||
        m.orders.length > t.count-t.orders.length || !m.orders.every(validPlayedOrder)) { this.dropped('The match history was incomplete.'); return; }
      t.orders.push(...m.orders);
      if (t.orders.length === t.count) this.restoreGuest(t);
      else this.send({type:'restore-next',offset:t.orders.length});
    } else if (m.type === 'resume' && this.transfer && this.hasDefense) {
      this.transfer = undefined; this.waiting = false; this.hooks.update();
    }
  }
  private receive(m: unknown) {
    if (!record(m) || !this.online) return;
    if (m.version !== protocolVersion) { this.dropped('Both players need the same game version. Reload and create a new room.'); return; }
    if (m.type === 'away') { this.dropped('Your teammate left the connection.'); return; }
    if (m.type === 'room-ended' && this.role === 'guest') {
      this.endedByHost = true; this.dropped('The host closed this room.'); return;
    }
    if (this.waiting || (!this.playing && m.type === 'restore' && this.role === 'guest')) { this.recoveryMessage(m); return; }
    if (!this.playing) {
      if (m.type === 'lobby' && this.role === 'guest' && validSeat(m.host) && isBotSetting(m.bots) && Number.isSafeInteger(m.revision)) {
        this.remote = m.host; this.bots = m.bots; this.revision = Number(m.revision); this.ready = false;
        this.hooks.reserve(m.host); this.publishPick();
      } else if (m.type === 'pick' && this.role === 'host' && validSeat(m.guest) && m.revision === this.revision) {
        if (m.guest.position === this.hooks.seat().position) { this.publishLobby(); return; }
        this.remote = m.guest; this.ready = m.ready === true;
      } else if (m.type === 'start' && this.role === 'guest' && validStart(m)) {
        this.playing = this.hasDefense = true;
        this.hooks.begin(newDefense(m,1)); this.saveTab(false,1);
      }
      this.hooks.update();
      return;
    }
    const game = this.hooks.game();
    if (this.role === 'host') {
      if (m.type !== 'order' || !positiveId(m.request) || m.request <= this.lastRemoteRequest || !isOrder(m.order)) return;
      this.lastRemoteRequest = m.request;
      const result = applyOrder(game,1,m.order);
      if (result.ok) this.history.push({tick:game.tick,player:1,order:m.order});
      this.send({type:'apply',tick:game.tick,player:1,request:m.request,order:m.order});
    } else if (m.type === 'clock' && [1,2,4].includes(Number(m.speed)) && typeof m.paused === 'boolean') {
      if (!this.catchUp(m.tick)) { this.dropped('The match clocks fell out of sync.'); return; }
      this.sharedPaused = m.paused; this.sharedSpeed = Number(m.speed);
    } else if (m.type === 'apply' && (m.player === 0 || m.player === 1) && isOrder(m.order)) {
      if (!this.catchUp(m.tick)) { this.dropped('The match clocks fell out of sync.'); return; }
      const result = applyOrder(game,m.player,m.order);
      if (m.player === 1 && positiveId(m.request)) {
        const done = this.pending.get(m.request); this.pending.delete(m.request); done?.(result);
      }
    }
  }
}
