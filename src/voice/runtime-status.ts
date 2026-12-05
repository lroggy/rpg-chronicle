import { execFile } from 'node:child_process';

function metric(value: string) {
  const parsed = Number(value);
  return value && Number.isFinite(parsed) ? parsed : null;
}

export function parseNvidiaStatus(output: string) {
  return output.trim().split(/\r?\n/).flatMap(line => {
    const [name, load, used, total, temperature] = line.split(',').map(value => value.trim());
    if (!name || temperature === undefined) return [];
    return [{ name, load: metric(load), usedMiB: metric(used), totalMiB: metric(total), temperature: metric(temperature) }];
  });
}

async function ollamaStatus(port: number) {
  try {
    const response = await fetch('http://127.0.0.1:' + port + '/api/ps', {
      redirect: 'error', signal: AbortSignal.timeout(1500),
    });
    if (!response.ok) return { port, available: false, models: [] };
    const data = await response.json();
    if (!Array.isArray(data?.models)) return { port, available: false, models: [] };
    const models = (data.models as unknown[]).flatMap(value => {
      if (!value || typeof value !== 'object') return [];
      const model = value as Record<string, unknown>;
      const name = model.name ?? model.model;
      if (typeof name !== 'string' || !name || model.remote_host || model.remote_model) return [];
      const vramBytes = typeof model.size_vram === 'number' && Number.isSafeInteger(model.size_vram) && model.size_vram >= 0
        ? model.size_vram : null;
      return [{ name, vramBytes }];
    });
    return { port, available: true, models };
  } catch { return { port, available: false, models: [] }; }
}

function nvidiaStatus() {
  return new Promise<ReturnType<typeof parseNvidiaStatus> | null>(resolve => {
    execFile('nvidia-smi', [
      '--query-gpu=name,utilization.gpu,memory.used,memory.total,temperature.gpu',
      '--format=csv,noheader,nounits',
    ], { windowsHide: true, timeout: 1500 }, (error, stdout) => {
      resolve(error ? null : parseNvidiaStatus(stdout));
    });
  });
}

async function sampleMachine(ports: number[]) {
  const [ollama, gpus] = await Promise.all([Promise.all(ports.map(ollamaStatus)), nvidiaStatus()]);
  return { ollama, gpus };
}

let cache: { key: string; until: number; pending: ReturnType<typeof sampleMachine> } | undefined;

export function machineStatus(ports: number[]) {
  const unique = [...new Set(ports.filter(port => Number.isInteger(port) && port > 0 && port <= 65535))].sort((a, b) => a - b);
  const now = Date.now(), key = unique.join(',');
  if (!cache || cache.key !== key || cache.until <= now) {
    cache = { key, until: now + 3500, pending: sampleMachine(unique) };
  }
  return cache.pending;
}
