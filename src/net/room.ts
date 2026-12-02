import { lanes } from '../game/map';
import { applyOrder, isOrder, positiveId, record, type Order } from '../game/orders';
import type { Match, Result } from '../game/simulation';
import { makeTeam, maxBots, type Seat } from '../game/team';
import { RACES } from '../game/towers';
import { PeerLink, type Role } from './peer';

interface Hooks {
  game(): Match;
  seat(): Seat;
  reserve(host: Seat): void;
  begin(team: Seat[], player: number, seed: number): void;
  step(): void;
  update(): void;
  lost(reason: string): void;
}
function validSeat(s: unknown): s is Seat {
  return record(s) && s.bot === false && typeof s.position === 'string' && Object.hasOwn(lanes,s.position)
    && typeof s.race === 'string' && Object.hasOwn(RACES,s.race);
}
const botCount = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= maxBots;

// Reliable, ordered messages give both simulations the same commands at the same ticks.
// The host owns the clock and binds remote commands to the guest's seat.
export class TeamRoom {
  role?: Role;
  online = false;
  playing = false;
  ready = false;
  direct = false;
  bots = 0;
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

  constructor(private hooks: Hooks) {}

  close() {
    this.link?.close();
    this.link = undefined;
    this.role = undefined;
    this.online = this.playing = this.ready = this.sharedPaused = false;
    this.sharedSpeed = 1;
    this.remote = undefined;
    this.share = this.status = '';
    this.pending.clear();
    this.revision = this.sequence = this.lastRemoteRequest = 0;
    this.lastTick = -1;
  }
  private dropped(reason: string) {
    const playing = this.playing;
    this.close();
    this.status = reason;
    this.hooks.update();
    if (playing) this.hooks.lost(reason);
  }
  connect(role: Role, direct: boolean, address?: string) {
    this.close();
    this.role = role;
    this.direct = direct;
    this.status = direct ? 'Gathering connection details…' : 'Connecting to the room service…';
    const link = this.link = new PeerLink({
      invite: url => { this.share = url; this.status = direct ? 'Send the invite, then paste your friend’s reply here.' : 'Send this invite to your friend.'; this.hooks.update(); },
      reply: code => { this.share = code; this.status = 'Send this reply to the host to finish connecting.'; this.hooks.update(); },
      connected: () => {
        this.online = true; this.share = ''; this.status = '';
        if (this.role === 'host') this.publishLobby();
        this.hooks.update();
      },
      message: data => this.receive(data),
      closed: reason => this.dropped(reason),
    });
    this.hooks.update();
    const connecting = direct ? link.direct(role,address) : link.automatic(role,address);
    void connecting.catch(error => { if (this.link === link) this.dropped(error instanceof Error ? error.message : 'Could not open the connection.'); });
  }
  async accept(reply: string) {
    const link = this.link;
    try { await link?.accept(reply); if (this.link === link) this.status = 'Connecting to your friend…'; }
    catch { if (this.link === link) this.status = 'That reply could not be read. Paste the entire reply from this invite.'; }
    this.hooks.update();
  }
  private send(message: Record<string,unknown>) { this.link?.send({version:1,...message}); }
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
    this.send({type:'start',host,guest,bots:this.bots,seed});
    this.playing = true;
    this.hooks.begin(makeTeam([host,guest],this.bots),0,seed);
  }
  issue(order: Order, done: (result: Result) => void) {
    const game = this.hooks.game();
    if (!this.playing) { done(order.action === 'wave' ? game.startWave() : applyOrder(game,game.localPlayer,order)); return; }
    if (this.role === 'guest') {
      if (this.pending.size >= 32) { done({ok:false,text:'Waiting for the host to confirm your orders.'}); return; }
      const request = ++this.sequence;
      this.pending.set(request,done);
      this.send({type:'order',request,order});
    } else {
      const result = applyOrder(game,0,order);
      this.send({type:'apply',tick:game.tick,player:0,request:0,order});
      done(result);
    }
  }
  clock(paused: boolean, speed: number) {
    if (!this.playing || this.role !== 'host') return;
    const game = this.hooks.game();
    if (this.lastTick >= 0 && game.tick-this.lastTick < 2 && paused === this.sharedPaused && speed === this.sharedSpeed && !(game.ended && game.tick !== this.lastTick)) return;
    this.lastTick = game.tick; this.sharedPaused = paused; this.sharedSpeed = speed;
    this.send({type:'clock',tick:game.tick,paused,speed});
  }
  private catchUp(tick: unknown) {
    const game = this.hooks.game();
    if (typeof tick !== 'number' || !Number.isSafeInteger(tick) || tick < game.tick || tick-game.tick > 600) return false;
    while (game.tick < tick && !game.ended) this.hooks.step();
    return game.tick === tick;
  }
  private receive(m: unknown) {
    if (!record(m) || !this.online) return;
    if (m.version !== 1) { this.dropped('Both players need the same game version. Reload and create a new room.'); return; }
    if (!this.playing) {
      if (m.type === 'lobby' && this.role === 'guest' && validSeat(m.host) && botCount(m.bots) && Number.isSafeInteger(m.revision)) {
        this.remote = m.host; this.bots = m.bots; this.revision = Number(m.revision); this.ready = false;
        this.hooks.reserve(m.host); this.publishPick();
      } else if (m.type === 'pick' && this.role === 'host' && validSeat(m.guest) && m.revision === this.revision) {
        if (m.guest.position === this.hooks.seat().position) { this.publishLobby(); return; }
        this.remote = m.guest; this.ready = m.ready === true;
      } else if (m.type === 'start' && this.role === 'guest' && validSeat(m.host) && validSeat(m.guest) &&
          m.host.position !== m.guest.position && botCount(m.bots) && typeof m.seed === 'number' && Number.isSafeInteger(m.seed)) {
        this.playing = true;
        this.hooks.begin(makeTeam([m.host,m.guest],m.bots),1,m.seed);
      }
      this.hooks.update();
      return;
    }
    const game = this.hooks.game();
    if (this.role === 'host') {
      if (m.type !== 'order' || !positiveId(m.request) || m.request <= this.lastRemoteRequest || !isOrder(m.order)) return;
      this.lastRemoteRequest = m.request;
      applyOrder(game,1,m.order);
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
