import { lanes } from '../game/map';
import { isBotSetting, makeTeam, type BotSetting, type Seat } from '../game/team';
import { RACES } from '../game/towers';
import { readInvite } from '../net/peer';
import type { TeamRoom } from '../net/room';

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

export class TeamLobby {
  private mode = el<HTMLSelectElement>('team-mode');
  private bots = el<HTMLSelectElement>('team-bots');
  private join = el<HTMLInputElement>('room-join');
  private share = el<HTMLInputElement>('room-share');
  private reply = el<HTMLInputElement>('room-reply');
  private start = el<HTMLButtonElement>('setup-start');
  private loaded = false;

  constructor(private room: TeamRoom, private seat: () => Seat, private replacing: () => boolean) {
    this.mode.addEventListener('change',() => {
      this.room.close();
      this.reply.value = ''; this.join.value = '';
      if (this.mode.value === 'host') this.room.connect('host',false);
      this.refresh();
    });
    this.bots.addEventListener('change',() => { room.bots = this.botSetting(); room.changed(); this.refresh(); });
    el('room-connect').addEventListener('click',() => this.joinRoom());
    el('room-direct').addEventListener('click',() => { this.reply.value = ''; room.connect('host',true); });
    el('room-retry').addEventListener('click',() => { this.reply.value = ''; room.connect('host',false); });
    el('room-accept').addEventListener('click',() => { void room.accept(this.reply.value); });
    el('room-copy').addEventListener('click',async () => {
      this.share.select();
      try { await navigator.clipboard.writeText(this.share.value); el('room-status').textContent = 'Copied. Send it to your friend.'; }
      catch { el('room-status').textContent = 'The text is selected. Copy it and send it to your friend.'; }
    });
    for (const field of [this.join,this.reply]) field.addEventListener('keydown',e => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      if (field === this.join) this.joinRoom(); else void room.accept(field.value);
    });
  }
  private botSetting(): BotSetting {
    const value = this.bots.value === 'fill' ? 'fill' : Number(this.bots.value);
    return isBotSetting(value) ? value : 0;
  }
  available() {
    this.loaded = true;
    const invite = readInvite(location.hash);
    if (invite) {
      this.mode.value = 'guest'; this.join.value = location.href; this.joinRoom();
    }
    this.refresh();
  }
  private joinRoom() {
    const invite = readInvite(this.join.value);
    if (!invite) { this.room.status = 'Paste a Wintermaul invite link or room code.'; this.refresh(); return; }
    this.room.connect('guest',invite.kind === 'offer',invite.value);
  }
  reset() {
    this.room.close(); this.mode.value = 'solo'; this.join.value = this.reply.value = '';
    this.room.bots = this.botSetting();
    if (readInvite(location.hash)) history.replaceState(null,'',location.pathname+location.search);
    this.refresh();
  }
  changed() { this.room.changed(); this.refresh(); }
  submit(solo: (team: Seat[]) => void) {
    if (this.mode.value === 'solo') solo(makeTeam([this.seat()],this.botSetting()));
    else if (this.mode.value === 'host') this.room.start();
    else this.room.toggleReady();
  }
  refresh() {
    const room = this.room, mode = this.mode.value;
    if (room.playing) return;
    const host = mode === 'host', guest = mode === 'guest';
    const linked = room.online;
    this.bots.disabled = guest;
    if (guest && linked) this.bots.value = String(room.bots);
    el('room-panel').hidden = mode === 'solo';
    el('room-join-row').hidden = !guest || linked || !!room.share;
    el('room-share-row').hidden = !room.share || linked || mode === 'solo';
    el('room-share-label').textContent = guest ? 'Reply code' : 'Invite link';
    this.share.value = room.share;
    el('room-reply-row').hidden = !host || !room.direct || !room.share || linked;
    el('room-direct').hidden = !host || linked || (!!room.role && room.direct);
    el('room-retry').hidden = !host || linked || (!!room.role && !room.direct);
    const status = linked ? host ? room.ready ? 'Your friend is ready.' : 'Waiting for your friend to choose a lane and mark ready.' :
      room.ready ? 'Ready. Waiting for the host to start.' : 'Choose your lane and race, then mark ready.' : room.status;
    el('room-status').textContent = status || (guest ? 'Open the invite your friend sends you, or paste it above.' : '');
    const humans = [this.seat()];
    if (room.remote && room.remote.position !== humans[0].position) humans.push(room.remote);
    if (guest) humans.reverse();
    const setting = guest && !linked ? 0 : this.botSetting();
    const roster = makeTeam(humans,setting);
    const description = el('setup-team');
    description.hidden = roster.length === 1;
    const labels = (setting === 'fill' ? humans : roster).map(s => {
      const label = s.bot ? 'Bot' : s.position === this.seat().position ? 'You' : 'Friend';
      return label+' · '+lanes[s.position].name+' ('+RACES[s.race].shortName+')';
    });
    if (setting === 'fill') labels.push(host && !room.remote ? 'Bots fill all lanes after your friend picks' :
      (roster.length-humans.length)+' bots · all '+roster.length+' lanes defended');
    description.textContent = labels.join('   /   ');
    const select = el<HTMLSelectElement>('setup-position');
    for (const option of select.options) option.disabled = linked && room.remote?.position === option.value;
    this.start.disabled = !this.loaded || (host && !(linked && room.remote && room.ready)) || (guest && !(linked && room.remote));
    this.start.querySelector('span')!.textContent = host ? 'Start co-op match' : guest ? (room.ready ? 'Cancel ready' : 'Ready to play') :
      this.replacing() ? 'Start new match' : 'Start match';
  }
}
