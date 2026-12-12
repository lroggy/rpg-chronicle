interface JournalEvent {
  type: string;
  ms: number;
  utc?: string;
  pid?: number;
  id?: string;
  nom?: string;
  ids?: string[];
  incluse?: boolean;
  reason?: string;
  label?: string;
}

export function sessionMarkers(events: JournalEvent[]) {
  return events.filter(e => e.type === 'repère' && Number.isSafeInteger(e.ms) && e.ms >= 0 &&
    typeof e.label === 'string').map(e => ({ ms: e.ms, label: e.label! }));
}

export function readJournal(text: string) {
  const completeTail = text.endsWith('\n');
  const lines = text.trimEnd().split(/\r?\n/);
  const events: JournalEvent[] = [];
  for (const [index, line] of lines.entries()) {
    try { events.push(JSON.parse(line)); }
    catch (error) {
      if (completeTail || index !== lines.length - 1) throw error;
    }
  }
  return events;
}

export function isClosure(event: JournalEvent) {
  return event.type === 'pause' && ['arrêt', 'fin demandée'].includes(event.reason ?? '');
}

export function captureState(events: JournalEvent[]) {
  if (events.some(isClosure)) return 'closed';
  const pid = events[0]?.type === 'session' ? events[0].pid : undefined;
  if (typeof pid !== 'number' || !Number.isSafeInteger(pid) || pid <= 0) return 'unknown';
  try { process.kill(pid, 0); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ESRCH') return 'interrupted';
  }
  return 'open';
}
