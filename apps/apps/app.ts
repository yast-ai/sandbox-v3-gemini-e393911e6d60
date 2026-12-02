import type { Answer, Result, Sources } from './app.contract.d.ts';
import { convex } from '@exact/convex';
import { getFunctionName, makeFunctionReference } from 'convex/server';
import { convexToJson, jsonToConvex } from 'convex/values';

const origin = import.meta.env.CONVEX_ORIGIN ?? 'ws://127.0.0.1:3210';
export const grants = `net.websocket ${origin}`;

const client = convex(origin, { getFunctionName, convexToJson, jsonToConvex });

interface EnvVarRecord {
  key: string;
  value: string;
}

interface SandboxRecord {
  id: string;
  name: string;
  tier: string;
  vcpu: number;
  ramGb: number;
  diskGb: number;
  hourlyRate: number;
  region: string;
  image: string;
  status: string;
  bootMs: number;
  cpuPct: number;
  memPct: number;
  cpuSeries: number[];
  memSeries: number[];
  envVars: EnvVarRecord[];
  parentSnapshotName: string;
  uptimeMinutes: number;
  createdAt: number;
  updatedAt: number;
}

interface SnapshotRecord {
  id: string;
  sandboxId: string;
  sandboxName: string;
  name: string;
  sizeMb: number;
  tier: string;
  region: string;
  image: string;
  createdAt: number;
}

interface ExecLogRecord {
  id: string;
  sandboxId: string;
  command: string;
  stdout: string;
  exitCode: number;
  durationMs: number;
  createdAt: number;
}

interface FleetRecord {
  seeded: boolean;
  sandboxes: SandboxRecord[];
  snapshots: SnapshotRecord[];
  execLogs: ExecLogRecord[];
}

const listFleetRef = makeFunctionReference<'query', Record<string, never>, FleetRecord>('sandboxes:listFleet');
const ensureSeededRef = makeFunctionReference<'mutation', Record<string, never>, { seeded: boolean }>('sandboxes:ensureSeeded');
const launchRef = makeFunctionReference<
  'mutation',
  { name: string; tier: string; region: string; image: string; envVars: EnvVarRecord[] },
  { id: string }
>('sandboxes:launch');
const setStatusRef = makeFunctionReference<
  'mutation',
  { id: string; status: string },
  { ok: boolean }
>('sandboxes:setStatus');
const execCommandRef = makeFunctionReference<
  'mutation',
  { sandboxId: string; command: string },
  { ok: boolean; exitCode: number; durationMs: number }
>('sandboxes:execCommand');
const createSnapshotRef = makeFunctionReference<
  'mutation',
  { sandboxId: string; name: string },
  { id: string }
>('sandboxes:createSnapshot');
const forkFromSnapshotRef = makeFunctionReference<
  'mutation',
  { snapshotId: string; newName?: string },
  { id: string; name: string }
>('sandboxes:forkFromSnapshot');
const destroyRef = makeFunctionReference<'mutation', { id: string }, { ok: boolean }>('sandboxes:destroy');
const recreateRef = makeFunctionReference<
  'mutation',
  {
    name: string;
    tier: string;
    region: string;
    image: string;
    envVars: EnvVarRecord[];
    parentSnapshotName: string;
  },
  { id: string }
>('sandboxes:recreate');

function parseEnvList(packed: string): EnvVarRecord[] {
  if (!packed.trim()) return [];
  return packed
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && line.includes('='))
    .map((line) => {
      const idx = line.indexOf('=');
      return {
        key: line.slice(0, idx).trim(),
        value: line.slice(idx + 1).trim(),
      };
    })
    .filter((pair) => pair.key.length > 0);
}

function shapeFleet(raw: FleetRecord): Result<'loadFleet'> {
  return {
    ready: true,
    seeded: Boolean(raw.seeded),
    sandboxes: raw.sandboxes.map((s) => ({
      id: String(s.id),
      name: String(s.name),
      tier: String(s.tier),
      vcpu: Number(s.vcpu),
      ramGb: Number(s.ramGb),
      diskGb: Number(s.diskGb),
      hourlyRate: Number(s.hourlyRate),
      region: String(s.region),
      image: String(s.image),
      status: String(s.status),
      bootMs: Number(s.bootMs),
      cpuPct: Number(s.cpuPct),
      memPct: Number(s.memPct),
      cpuSeries: Array.isArray(s.cpuSeries) ? s.cpuSeries.map(Number) : [0, 0, 0, 0, 0, 0],
      memSeries: Array.isArray(s.memSeries) ? s.memSeries.map(Number) : [0, 0, 0, 0, 0, 0],
      envVars: Array.isArray(s.envVars)
        ? s.envVars.map((ev) => ({ key: String(ev.key), value: String(ev.value) }))
        : [],
      parentSnapshotName: String(s.parentSnapshotName ?? ''),
      uptimeMinutes: Number(s.uptimeMinutes ?? 1),
      createdAt: Number(s.createdAt ?? 0),
    })),
    snapshots: raw.snapshots.map((sn) => ({
      id: String(sn.id),
      sandboxId: String(sn.sandboxId),
      sandboxName: String(sn.sandboxName),
      name: String(sn.name),
      sizeMb: Number(sn.sizeMb),
      tier: String(sn.tier),
      region: String(sn.region),
      image: String(sn.image),
      createdAt: Number(sn.createdAt ?? 0),
    })),
    execLogs: raw.execLogs.map((l) => ({
      id: String(l.id),
      sandboxId: String(l.sandboxId),
      command: String(l.command),
      stdout: String(l.stdout),
      exitCode: Number(l.exitCode),
      durationMs: Number(l.durationMs),
      createdAt: Number(l.createdAt ?? 0),
    })),
  };
}

const sources: Sources = {
  live: () => client.live(),

  loadFleet: async ([rev]) => {
    const raw = await client.query(rev, listFleetRef, {});
    return shapeFleet(raw);
  },

  seedWorkspace: async () => {
    const res = await client.mutation(ensureSeededRef, {});
    return { ok: true, id: res.seeded ? 'seeded' : 'existing', name: '', error: '' };
  },

  launchSandbox: async ([name, tier, region, image, envPacked]) => {
    try {
      const envVars = parseEnvList(envPacked);
      const res = await client.mutation(launchRef, { name, tier, region, image, envVars });
      return { ok: true, id: String(res.id), name, error: '' };
    } catch (err) {
      return { ok: false, id: '', name: '', error: err instanceof Error ? err.message : 'Failed to launch sandbox.' };
    }
  },

  updateSandboxStatus: async ([id, status]) => {
    try {
      await client.mutation(setStatusRef, { id, status });
      return { ok: true, id, name: '', error: '' };
    } catch (err) {
      return { ok: false, id: '', name: '', error: err instanceof Error ? err.message : 'Could not update status.' };
    }
  },

  runSandboxExec: async ([sandboxId, command]) => {
    try {
      await client.mutation(execCommandRef, { sandboxId, command });
      return { ok: true, id: sandboxId, name: '', error: '' };
    } catch (err) {
      return { ok: false, id: '', name: '', error: err instanceof Error ? err.message : 'Command execution failed.' };
    }
  },

  takeSandboxSnapshot: async ([sandboxId, name]) => {
    try {
      const res = await client.mutation(createSnapshotRef, { sandboxId, name });
      return { ok: true, id: String(res.id), name, error: '' };
    } catch (err) {
      return { ok: false, id: '', name: '', error: err instanceof Error ? err.message : 'Snapshot creation failed.' };
    }
  },

  forkSandboxFromSnapshot: async ([snapshotId, newName]) => {
    try {
      const res = await client.mutation(forkFromSnapshotRef, {
        snapshotId,
        newName: newName.trim() ? newName.trim() : undefined,
      });
      return { ok: true, id: String(res.id), name: String(res.name), error: '' };
    } catch (err) {
      return { ok: false, id: '', name: '', error: err instanceof Error ? err.message : 'Fork failed.' };
    }
  },

  destroySandbox: async ([id]) => {
    try {
      await client.mutation(destroyRef, { id });
      return { ok: true, id, name: '', error: '' };
    } catch (err) {
      return { ok: false, id: '', name: '', error: err instanceof Error ? err.message : 'Destroy failed.' };
    }
  },

  recreateSandbox: async ([name, tier, region, image, envPacked, parentSnapshotName]) => {
    try {
      const envVars = parseEnvList(envPacked);
      const res = await client.mutation(recreateRef, {
        name,
        tier,
        region,
        image,
        envVars,
        parentSnapshotName,
      });
      return { ok: true, id: String(res.id), name, error: '' };
    } catch (err) {
      return { ok: false, id: '', name: '', error: err instanceof Error ? err.message : 'Restore failed.' };
    }
  },
};

export const answer: Answer = (source, args, store, storage, native) =>
  sources[source](args, store, storage, native);
