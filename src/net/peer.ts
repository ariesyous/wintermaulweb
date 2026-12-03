import type { DataConnection, Peer } from 'peerjs';

export type Role = 'host' | 'guest';
interface Events {
  invite(value: string): void;
  reply(value: string): void;
  connected(): void;
  message(value: unknown): void;
  closed(reason: string): void;
}
export const roomPattern = /^wm432-[a-f0-9]{24}$/;
const identifier = () => Array.from(crypto.getRandomValues(new Uint8Array(12)),n => n.toString(16).padStart(2,'0')).join('');
const encode = (sdp: string) => btoa(sdp).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
function decode(code: string) {
  if (!/^[\w-]{12,32000}$/.test(code)) throw Error('The connection code is incomplete.');
  const text = atob(code.replaceAll('-','+').replaceAll('_','/'));
  if (!text.startsWith('v=0') || !text.includes('m=application')) throw Error('Enter a Wintermaul invite or reply.');
  return text;
}
export function invitation(kind: 'room' | 'offer', value: string) {
  const url = new URL(location.href);
  url.hash = new URLSearchParams({[kind]:value}).toString();
  return url.href;
}
export function readInvite(input: string) {
  const raw = input.trim();
  if (roomPattern.test(raw)) return {kind:'room' as const, value:raw};
  const hash = raw.includes('#') ? raw.slice(raw.indexOf('#')+1) : raw;
  const params = new URLSearchParams(hash);
  const room = params.get('room'), offer = params.get('offer');
  if (room && roomPattern.test(room)) return {kind:'room' as const,value:room};
  if (offer && /^[\w-]{12,32000}$/.test(offer)) return {kind:'offer' as const,value:offer};
}

export class PeerLink {
  private broker?: Peer;
  private connection?: DataConnection;
  private rtc?: RTCPeerConnection;
  private channel?: RTCDataChannel;
  private timer?: number;
  private closed = false;
  private online = false;

  constructor(private events: Events) {}

  private timeout(reason: string, ms = 25000) {
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.fail(reason),ms);
  }
  private opened() {
    if (this.closed || this.online) return;
    clearTimeout(this.timer);
    this.online = true;
    this.events.connected();
  }
  private incoming(data: unknown) {
    if (this.closed || typeof data !== 'string' || data.length > 32768) return;
    let parsed: unknown;
    try { parsed = JSON.parse(data); } catch { return; }
    this.events.message(parsed);
  }
  private fail(reason: string) {
    if (this.closed) return;
    this.close();
    this.events.closed(reason);
  }

  async automatic(role: Role, target?: string) {
    const {Peer} = await import('peerjs');
    if (this.closed) return;
    this.timeout('The room service could not connect. Retry or use a direct invite.');
    const id = role === 'host' ? target ?? 'wm432-'+identifier() : 'defender-'+identifier();
    const peer = this.broker = new Peer(id);
    const listen = (conn: DataConnection) => {
      if (this.closed || this.connection) { conn.close(); return; }
      this.connection = conn;
      this.timeout('The peer connection timed out. Try a direct invite.');
      conn.on('open',() => { if (!this.closed) { this.watchState(conn.peerConnection); this.opened(); } });
      conn.on('data',data => this.incoming(data));
      conn.on('close',() => this.fail('Your teammate disconnected.'));
      conn.on('error',() => this.fail('The connection to your teammate was interrupted.'));
    };
    peer.on('connection',conn => {
      if (role !== 'host' || conn.metadata?.game !== 'wintermaul-coop-1') { conn.close(); return; }
      listen(conn);
    });
    peer.on('open',() => {
      if (this.closed) return;
      clearTimeout(this.timer);
      if (role === 'host') this.events.invite(invitation('room',id));
      else listen(peer.connect(target!,{reliable:true,serialization:'raw',metadata:{game:'wintermaul-coop-1'}}));
    });
    peer.on('error',error => {
      if (this.online) return; // An established data channel can outlive its signalling service.
      this.fail(error.type === 'peer-unavailable' ? 'That room is unavailable. Ask the host for a fresh invite.' :
        'The room service could not connect. Retry or use a direct invite.');
    });
    peer.on('disconnected',() => { if (!this.online) this.fail('The room service disconnected. Try a direct invite.'); });
  }

  private watchState(pc: RTCPeerConnection) {
    const changed = () => {
      if (this.closed) return;
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') this.fail('The connection to your teammate was lost.');
      else if (pc.connectionState === 'disconnected') this.timeout('Your teammate lost their network connection.',5000);
      else if (pc.connectionState === 'connected' && this.online) clearTimeout(this.timer);
    };
    pc.addEventListener('connectionstatechange',changed);
  }
  async direct(role: Role, offer?: string) {
    const { util } = await import('peerjs');
    if (this.closed) return;
    const pc = this.rtc = new RTCPeerConnection(util.defaultConfig);
    this.watchState(pc);
    const listen = (channel: RTCDataChannel) => {
      if (this.channel || channel.label !== 'wintermaul-1') { channel.close(); return; }
      this.channel = channel;
      channel.onopen = () => this.opened();
      channel.onmessage = event => this.incoming(event.data);
      channel.onclose = () => this.fail('Your teammate disconnected.');
      channel.onerror = () => this.fail('The connection to your teammate was interrupted.');
    };
    if (role === 'host') listen(pc.createDataChannel('wintermaul-1',{ordered:true}));
    else {
      pc.ondatachannel = e => listen(e.channel);
      await pc.setRemoteDescription({type:'offer',sdp:decode(offer!)});
    }
    await pc.setLocalDescription(role === 'host' ? await pc.createOffer() : await pc.createAnswer());
    // Non-trickle signalling keeps all available candidates in one shareable link or reply.
    if (pc.iceGatheringState !== 'complete') await new Promise<void>(resolve => {
      const finish = () => { clearTimeout(limit); pc.removeEventListener('icegatheringstatechange',change); resolve(); };
      const change = () => { if (pc.iceGatheringState === 'complete') finish(); };
      const limit = window.setTimeout(finish,6500);
      pc.addEventListener('icegatheringstatechange',change);
    });
    if (this.closed) return;
    const description = pc.localDescription?.sdp;
    if (!description?.includes('a=candidate:')) throw Error('No network route was found. Retry the connection.');
    if (role === 'host') this.events.invite(invitation('offer',encode(description)));
    else {
      this.events.reply('WM1.'+encode(description));
      this.timeout('The direct invite did not connect. Ask the host for a fresh invite.',90000);
    }
  }
  async accept(reply: string) {
    if (!this.rtc || this.rtc.signalingState !== 'have-local-offer' || !reply.trim().startsWith('WM1.'))
      throw Error('Paste the reply code from your friend.');
    await this.rtc.setRemoteDescription({type:'answer',sdp:decode(reply.trim().slice(4))});
    this.timeout('The browsers could not connect. Generate a fresh invite or try another network.');
  }
  send(message: unknown) {
    if (!this.online || this.closed) return;
    const data = JSON.stringify(message);
    try {
      if (this.channel) this.channel.send(data);
      else this.connection?.send(data);
    } catch { this.fail('Your teammate disconnected.'); }
  }
  close() {
    if (this.closed) return;
    this.closed = true;
    clearTimeout(this.timer);
    this.channel?.close();
    this.rtc?.close();
    this.connection?.close();
    this.broker?.destroy();
  }
}
