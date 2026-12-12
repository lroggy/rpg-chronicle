import { appendFileSync, closeSync, mkdirSync, openSync, writeSync } from 'node:fs';
import { join } from 'node:path';

export class Session {
  readonly excluded = new Set<string>();
  readonly members = new Set<string>();
  readonly consents = new Set<string>();
  private oralWitness?: string;
  private refusals = new Set<string>();
  recording = false;
  revision = 0;
  readonly received = new Map<string, { bytes: number; last: number }>();
  private accumulated = 0;
  private started = 0;
  get seconds() {
    return Math.floor((this.accumulated + (this.recording ? performance.now() - this.started : 0)) / 1000);
  }
  private tracks = new Map<string, number>();
  private origin = performance.now();

  constructor(readonly directory: string, private readonly releaseStreams?: () => void) {
    mkdirSync(directory, { recursive: true });
    this.event('session', { utc: new Date().toISOString(), format: 1, pid: process.pid });
  }

  event(type: string, detail: object = {}) {
    appendFileSync(join(this.directory, 'events.jsonl'), JSON.stringify({
      ms: Math.round(performance.now() - this.origin), type, ...detail,
    }) + '\n');
  }

  mark(label: string) {
    if (!this.recording) throw new Error('Démarre l’enregistrement avant d’ajouter un repère.');
    const text = label.trim();
    if (text.length > 120 || /\p{Cc}/u.test(text)) throw new Error('Libellé de repère invalide.');
    this.event('repère', { label: text || 'Repère de séance' });
  }

  pause(reason: string) {
    if (this.recording) this.accumulated += performance.now() - this.started;
    this.recording = false;
    this.revision++;
    this.releaseStreams?.();
    for (const fd of this.tracks.values()) closeSync(fd);
    this.tracks.clear();
    this.event('pause', { reason });
  }

  roster(ids: Iterable<string>) {
    const next = new Set(ids);
    if (this.members.size === next.size && [...next].every(id => this.members.has(id))) return;
    const arrivals = [...next].filter(id => !this.members.has(id));
    for (const [id, fd] of this.tracks) {
      if (!next.has(id)) { closeSync(fd); this.tracks.delete(id); }
    }
    if (this.recording && arrivals.some(id => this.refusals.has(id))) this.pause('retour après refus');
    if (this.recording && this.oralWitness && arrivals.length) {
      for (const id of arrivals) this.consents.add(id);
      this.event('accord-oral-préalable', { responsable: this.oralWitness, participants: arrivals });
    }
    for (const id of this.consents) if (!next.has(id)) this.consents.delete(id);
    this.members.clear();
    for (const id of next) this.members.add(id);
    this.event('participants', { ids: [...next] });
  }

  consent(id: string, granted: boolean) {
    if (!this.members.has(id)) return;
    if (granted) {
      this.refusals.delete(id);
      this.consents.add(id);
    }
    else {
      this.pause('retrait');
      this.refusals.add(id);
      this.consents.delete(id);
    }
    this.event('consentement', { id, granted });
  }

  selectTrack(id: string, include: boolean) {
    if (!this.members.has(id)) throw new Error('Ce participant a quitté le salon');
    if (include === !this.excluded.has(id)) return;
    if (include) this.excluded.delete(id);
    else {
      this.excluded.add(id);
      const fd = this.tracks.get(id);
      if (fd !== undefined) { closeSync(fd); this.tracks.delete(id); }
    }
    this.event('sélection-piste', { id, incluse: include });
  }

  get unanimous() {
    return this.oralConsentAvailable && [...this.members].every(id => this.excluded.has(id) || this.consents.has(id));
  }

  get oralConsentAvailable() {
    return this.members.size > 0 && [...this.members].every(id => !this.refusals.has(id));
  }

  authorizePlayback(actor: string, operator: string, target: { id: string; bot: boolean }) {
    if (actor !== operator || !this.members.has(actor) || this.recording ||
        !target.bot || !this.members.has(target.id)) return false;
    this.event('autorisation-lecture', { actor, id: target.id });
    this.consents.add(target.id);
    return true;
  }

  start(oralWitness?: string) {
    if (this.recording) throw new Error('Capture déjà active');
    if (oralWitness !== undefined) {
      if (!this.members.has(oralWitness) || !this.oralConsentAvailable) throw new Error('Accord oral indisponible');
      this.event('accord-oral-préalable', { responsable: oralWitness, participants: [...this.members] });
      for (const id of this.members) this.consents.add(id);
    }
    if (!this.unanimous) throw new Error('Accords incomplets');
    this.event('enregistrement');
    this.oralWitness = oralWitness;
    this.started = performance.now();
    this.recording = true;
  }

  activeRecently(id: string) {
    const last = this.received.get(id)?.last;
    return this.recording && !this.excluded.has(id) && last !== undefined &&
      last >= this.started && performance.now() - last < 1000;
  }

  packet(id: string, opus: Buffer) {
    if (!this.recording || this.excluded.has(id) || !this.consents.has(id) || !this.members.has(id)) return;
    if (!/^\d{17,20}$/.test(id) || !opus.length || opus.length > 65535) throw new Error('Paquet invalide');
    let fd = this.tracks.get(id);
    if (fd === undefined) {
      fd = openSync(join(this.directory, id + '.packets'), 'a');
      this.tracks.set(id, fd);
    }
    const record = Buffer.allocUnsafe(6 + opus.length);
    record.writeUInt32LE(Math.round(performance.now() - this.origin));
    record.writeUInt16LE(opus.length, 4);
    opus.copy(record, 6);
    let offset = 0;
    while (offset < record.length) offset += writeSync(fd, record, offset, record.length - offset);
    const previous = this.received.get(id);
    const at = performance.now();
    this.received.set(id, { bytes: (previous?.bytes ?? 0) + opus.length, last: at });
    return at;
  }
}
