import { CombatAudio } from '../audio/combatAudio';

const storageKey = 'wintermaul.audio';
function readPreferences(): {volume: number; muted: boolean} {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? 'null');
    if (Number.isInteger(saved?.volume) && saved.volume >= 1 && saved.volume <= 100 && typeof saved.muted === 'boolean')
      return {volume:saved.volume,muted:saved.muted};
  } catch { /* The controls also work without browser storage. */ }
  return {volume:70,muted:false};
}

export class AudioControls {
  private prefs = readPreferences();
  private context?: AudioContext;
  private mix?: CombatAudio;
  private revision = 0;
  private speaker = document.querySelector<HTMLButtonElement>('#sound-button')!;
  private toggle = document.querySelector<HTMLButtonElement>('#audio-toggle')!;
  private panel = document.getElementById('audio-panel')!;
  private slider = document.querySelector<HTMLInputElement>('#game-volume')!;
  private percent = document.querySelector<HTMLOutputElement>('#volume-value')!;

  constructor(private reportError: (message: string) => void) {
    const controls = document.getElementById('audio-controls')!;
    this.toggle.addEventListener('click',() => {
      this.setOpen(this.panel.hidden);
      if (!this.panel.hidden) this.slider.focus({preventScroll:true});
    });
    this.speaker.addEventListener('click',() => this.change(this.prefs.volume,!this.prefs.muted,true));
    this.slider.addEventListener('input',() => {
      const value = this.slider.valueAsNumber;
      this.change(value || this.prefs.volume,value === 0,false);
    });
    controls.addEventListener('keydown',event => {
      if (this.panel.hidden) return;
      if (event.key === 'Escape') {
        this.setOpen(false); this.toggle.focus({preventScroll:true});
        event.preventDefault(); event.stopPropagation();
      } else if (event.target === this.slider) event.stopPropagation();
    });
    controls.addEventListener('focusout',event => {
      if (!controls.contains(event.relatedTarget as Node | null)) this.setOpen(false);
    });
    document.addEventListener('pointerdown',event => {
      if (!this.panel.hidden && !controls.contains(event.target as Node)) this.setOpen(false);
    });
    this.render();
  }

  private setOpen(open: boolean) {
    this.panel.hidden = !open;
    this.toggle.setAttribute('aria-expanded',String(open));
  }
  private render() {
    const {volume,muted} = this.prefs;
    const value = muted ? 0 : volume;
    this.slider.value = String(value);
    this.percent.value = value+'%';
    this.slider.setAttribute('aria-valuetext',this.percent.value);
    this.speaker.title = muted ? 'Enable sound' : 'Mute sound';
    this.speaker.setAttribute('aria-label',this.speaker.title);
    this.speaker.setAttribute('aria-pressed',String(!muted));
    this.speaker.querySelector('i')!.className = 'ph ph-speaker-'+(muted ? 'slash' : volume <= 50 ? 'low' : 'high');
  }
  private change(volume: number, muted: boolean, preview: boolean) {
    const wasMuted = this.prefs.muted;
    this.prefs = {volume,muted};
    try { localStorage.setItem(storageKey,JSON.stringify(this.prefs)); } catch { /* Keep the session setting. */ }
    this.render();
    this.mix?.setVolume(muted ? 0 : volume);
    if (muted) { this.revision++; this.silence(); }
    else if (wasMuted || this.context?.state !== 'running') void this.activate(preview);
  }
  private async activate(preview: boolean) {
    const revision = ++this.revision;
    try {
      this.context ??= new AudioContext({latencyHint:'interactive'});
      this.mix ??= new CombatAudio(this.context,this.prefs.volume);
      await Promise.all([this.mix.loadRecordings(),this.context.state === 'running' ? undefined : this.context.resume()]);
      if (preview && revision === this.revision && !document.hidden) this.playback?.chime('click');
    } catch {
      if (revision !== this.revision) return;
      this.prefs.muted = true; this.silence(); this.render();
      this.reportError('Could not enable sound. Click the speaker to retry.');
    }
  }
  wake() {
    if (!this.prefs.muted && !document.hidden && this.context?.state !== 'running') void this.activate(false);
  }
  get playback() { return !this.prefs.muted && this.context?.state === 'running' ? this.mix : undefined; }
  silence() { this.mix?.silence(); }
}
