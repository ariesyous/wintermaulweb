import { lanes } from '../game/map';
import { isBotSetting, makeTeam, type BotSetting, type Seat } from '../game/team';
import { RACES } from '../game/towers';
import { invitation, readInvite } from '../net/peer';
import type { TeamRoom } from '../net/room';

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

export class TeamLobby {
  private mode = el<HTMLSelectElement>('team-mode');
  private bots = el<HTMLSelectElement>('team-bots');
  private join = el<HTMLInputElement>('room-join');
  private share = el<HTMLInputElement>('room-share');
  private reply = el<HTMLInputElement>('room-reply');
  private start = el<HTMLButtonElement>('setup-start');
  private recovery = el<HTMLDialogElement>('reconnect-dialog');
  private panel = el('room-panel');
  private teamDescription = el('setup-team');
  private loaded = false;

  constructor(private room: TeamRoom, private seat: () => Seat, private replacing: () => boolean) {
    this.mode.addEventListener('change',() => {
      this.room.close();
      this.reply.value = ''; this.join.value = '';
      if (readInvite(location.hash)) history.replaceState(null,'',location.pathname+location.search);
      if (this.mode.value === 'host') this.room.connect('host',false);
      this.refresh();
    });
    this.bots.addEventListener('change',() => { room.bots = this.botSetting(); room.changed(); this.refresh(); });
    el('room-connect').addEventListener('click',() => this.joinRoom());
    const hostInvite = (direct: boolean) => {
      this.reply.value = '';
      if (room.waiting) room.reconnect(direct); else room.connect('host',direct);
    };
    el('room-direct').addEventListener('click',() => hostInvite(true));
    el('room-retry').addEventListener('click',() => hostInvite(room.waiting && room.direct));
    this.recovery.addEventListener('cancel',e => e.preventDefault());
    window.addEventListener('hashchange',() => {
      if (!this.loaded || (room.playing && !(room.waiting && room.role === 'guest')) || !readInvite(location.hash)) return;
      this.mode.value = 'guest'; this.join.value = location.href; this.joinRoom();
    });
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
  async available() {
    this.loaded = true;
    const invite = readInvite(location.hash);
    if (!await this.room.restoreTab(invite) && invite) {
      this.mode.value = 'guest'; this.join.value = location.href; this.joinRoom();
    }
    this.refresh();
  }
  private joinRoom() {
    const invite = readInvite(this.join.value);
    if (!invite) { this.room.status = 'Paste a Wintermaul invite link or room code.'; this.refresh(); return; }
    history.replaceState(null,'',invitation(invite.kind,invite.value));
    if (this.room.waiting) this.room.reconnect(invite.kind === 'offer',invite.value);
    else this.room.connect('guest',invite.kind === 'offer',invite.value);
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
    const room = this.room;
    if (room.waiting) {
      this.mode.value = room.role!;
      if (!this.recovery.open) {
        this.join.value = this.reply.value = '';
        el('reconnect-fields').append(this.panel);
        this.recovery.showModal();
      }
      el('reconnect-title').textContent = room.endedByHost ? 'Room closed' : room.hasDefense ? 'Teammate disconnected' : 'Rejoining match';
      el('reconnect-info').textContent = room.endedByHost ? 'You can finish this defense with a bot or leave the match.' :
        room.role === 'host' ? (room.direct ? 'Match paused. Send your friend a fresh direct invite to return to their lane.' :
        'Match paused. Your friend can return to their lane using the original room invite.') :
        (room.direct ? 'Get a fresh invite from the host and send back your reply code to rejoin.' : 'Waiting for the host to restore your lane and the current wave.');
      el('reconnect-bot').hidden = !room.hasDefense;
    } else if (this.recovery.open) {
      this.recovery.close(); this.teamDescription.before(this.panel);
      this.reply.value = '';
    }
    if (room.playing && !room.waiting) return;
    const mode = this.mode.value;
    const host = mode === 'host', guest = mode === 'guest';
    const linked = room.online;
    this.bots.disabled = guest;
    if (guest && linked) this.bots.value = String(room.bots);
    this.panel.hidden = mode === 'solo' || room.endedByHost;
    el('room-join-row').hidden = !guest || linked || !!room.share;
    el('room-share-row').hidden = !room.share || linked || mode === 'solo';
    el('room-share-label').textContent = guest ? 'Reply code' : 'Invite link';
    this.share.value = room.share;
    el('room-reply-row').hidden = !host || !room.direct || !room.share || linked;
    el('room-direct').hidden = !host || linked || (!!room.role && room.direct);
    el('room-retry').hidden = !host || linked || (!room.waiting && !!room.role && !room.direct);
    el('room-retry').textContent = room.waiting ? (room.direct ? 'Fresh direct invite' : 'Retry connection') : 'New room';
    if (room.waiting) { el('room-status').textContent = room.status; return; }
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
