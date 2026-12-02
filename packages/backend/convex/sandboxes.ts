import { mutation, query } from "./_generated/server";
import { v } from "convex/values";

const TIER_SPECS = {
  "2vcpu-4gb": { vcpu: 2, ramGb: 4, diskGb: 20, hourlyRate: 0.018, baseBootMs: 108 },
  "4vcpu-8gb": { vcpu: 4, ramGb: 8, diskGb: 40, hourlyRate: 0.036, baseBootMs: 114 },
  "8vcpu-16gb": { vcpu: 8, ramGb: 16, diskGb: 80, hourlyRate: 0.072, baseBootMs: 124 },
} as const;

const tierValidator = v.union(
  v.literal("2vcpu-4gb"),
  v.literal("4vcpu-8gb"),
  v.literal("8vcpu-16gb")
);

const statusValidator = v.union(
  v.literal("running"),
  v.literal("paused"),
  v.literal("stopped")
);

const envVarValidator = v.object({
  key: v.string(),
  value: v.string(),
});

function sanitizeName(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

function hashInt(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export const listFleet = query({
  args: {},
  handler: async (ctx) => {
    const meta = await ctx.db
      .query("workspaceMeta")
      .withIndex("by_key", (q) => q.eq("key", "fleet-v1"))
      .first();

    const sandboxes = await ctx.db
      .query("sandboxes")
      .withIndex("by_created")
      .order("desc")
      .collect();

    const snapshots = await ctx.db
      .query("snapshots")
      .withIndex("by_created")
      .order("desc")
      .collect();

    const execLogs = await ctx.db.query("execLogs").collect();
    execLogs.sort((a, b) => a.createdAt - b.createdAt);

    return {
      seeded: meta?.seeded ?? false,
      sandboxes: sandboxes.map((s) => ({
        id: s._id,
        name: s.name,
        tier: s.tier,
        vcpu: s.vcpu,
        ramGb: s.ramGb,
        diskGb: s.diskGb,
        hourlyRate: s.hourlyRate,
        region: s.region,
        image: s.image,
        status: s.status,
        bootMs: s.bootMs,
        cpuPct: s.cpuPct,
        memPct: s.memPct,
        cpuSeries: s.cpuSeries,
        memSeries: s.memSeries,
        envVars: s.envVars,
        parentSnapshotName: s.parentSnapshotName,
        uptimeMinutes: s.uptimeMinutes,
        createdAt: s.createdAt,
        updatedAt: s.updatedAt,
      })),
      snapshots: snapshots.map((sn) => ({
        id: sn._id,
        sandboxId: sn.sandboxId,
        sandboxName: sn.sandboxName,
        name: sn.name,
        sizeMb: sn.sizeMb,
        tier: sn.tier,
        region: sn.region,
        image: sn.image,
        createdAt: sn.createdAt,
      })),
      execLogs: execLogs.map((l) => ({
        id: l._id,
        sandboxId: l.sandboxId,
        command: l.command,
        stdout: l.stdout,
        exitCode: l.exitCode,
        durationMs: l.durationMs,
        createdAt: l.createdAt,
      })),
    };
  },
});

export const ensureSeeded = mutation({
  args: {},
  handler: async (ctx) => {
    const existingMeta = await ctx.db
      .query("workspaceMeta")
      .withIndex("by_key", (q) => q.eq("key", "fleet-v1"))
      .first();

    if (existingMeta?.seeded) {
      return { seeded: false };
    }

    const existingSandboxes = await ctx.db.query("sandboxes").take(1);
    const now = Date.now();

    if (existingSandboxes.length === 0) {
      const s1 = await ctx.db.insert("sandboxes", {
        name: "agent-eval-runner",
        tier: "4vcpu-8gb",
        vcpu: 4,
        ramGb: 8,
        diskGb: 40,
        hourlyRate: 0.036,
        region: "us-east-1",
        image: "alpine-3.20-bun",
        status: "running",
        bootMs: 112,
        cpuPct: 44,
        memPct: 52,
        cpuSeries: [28, 36, 51, 48, 39, 44],
        memSeries: [41, 44, 47, 49, 50, 52],
        envVars: [
          { key: "NODE_ENV", value: "production" },
          { key: "EVAL_WORKERS", value: "8" },
        ],
        parentSnapshotName: "",
        uptimeMinutes: 142,
        createdAt: now - 142 * 60_000,
        updatedAt: now - 60_000,
      });

      const s2 = await ctx.db.insert("sandboxes", {
        name: "ci-rust-builder",
        tier: "8vcpu-16gb",
        vcpu: 8,
        ramGb: 16,
        diskGb: 80,
        hourlyRate: 0.072,
        region: "us-west-2",
        image: "ubuntu-24.04",
        status: "running",
        bootMs: 124,
        cpuPct: 76,
        memPct: 68,
        cpuSeries: [62, 71, 84, 79, 72, 76],
        memSeries: [58, 61, 64, 66, 67, 68],
        envVars: [
          { key: "CARGO_TERM_COLOR", value: "always" },
          { key: "RUST_BACKTRACE", value: "1" },
        ],
        parentSnapshotName: "",
        uptimeMinutes: 86,
        createdAt: now - 86 * 60_000,
        updatedAt: now - 30_000,
      });

      const s3 = await ctx.db.insert("sandboxes", {
        name: "pr-preview-api",
        tier: "2vcpu-4gb",
        vcpu: 2,
        ramGb: 4,
        diskGb: 20,
        hourlyRate: 0.018,
        region: "eu-central-1",
        image: "debian-12-node22",
        status: "running",
        bootMs: 109,
        cpuPct: 19,
        memPct: 33,
        cpuSeries: [14, 18, 22, 20, 17, 19],
        memSeries: [29, 30, 31, 32, 33, 33],
        envVars: [
          { key: "PORT", value: "3000" },
          { key: "LOG_LEVEL", value: "info" },
        ],
        parentSnapshotName: "",
        uptimeMinutes: 215,
        createdAt: now - 215 * 60_000,
        updatedAt: now - 120_000,
      });

      await ctx.db.insert("sandboxes", {
        name: "notebook-etl-batch",
        tier: "4vcpu-8gb",
        vcpu: 4,
        ramGb: 8,
        diskGb: 40,
        hourlyRate: 0.036,
        region: "ap-northeast-1",
        image: "python-3.12-ml",
        status: "paused",
        bootMs: 118,
        cpuPct: 0,
        memPct: 24,
        cpuSeries: [45, 38, 22, 0, 0, 0],
        memSeries: [48, 46, 39, 24, 24, 24],
        envVars: [{ key: "PYTHONUNBUFFERED", value: "1" }],
        parentSnapshotName: "",
        uptimeMinutes: 310,
        createdAt: now - 310 * 60_000,
        updatedAt: now - 400_000,
      });

      await ctx.db.insert("snapshots", {
        sandboxId: s1,
        sandboxName: "agent-eval-runner",
        name: "clean-bun-rootfs",
        sizeMb: 138,
        tier: "4vcpu-8gb",
        region: "us-east-1",
        image: "alpine-3.20-bun",
        createdAt: now - 60 * 60_000,
      });

      await ctx.db.insert("snapshots", {
        sandboxId: s2,
        sandboxName: "ci-rust-builder",
        name: "cargo-target-warm",
        sizeMb: 312,
        tier: "8vcpu-16gb",
        region: "us-west-2",
        image: "ubuntu-24.04",
        createdAt: now - 25 * 60_000,
      });

      await ctx.db.insert("execLogs", {
        sandboxId: s1,
        command: "uname -a",
        stdout: "Linux agent-eval-runner 6.8.12-keel-fc #1 SMP PREEMPT_DYNAMIC x86_64 GNU/Linux",
        exitCode: 0,
        durationMs: 9,
        createdAt: now - 12 * 60_000,
      });

      await ctx.db.insert("execLogs", {
        sandboxId: s1,
        command: "bun --version",
        stdout: "1.2.14",
        exitCode: 0,
        durationMs: 14,
        createdAt: now - 8 * 60_000,
      });

      await ctx.db.insert("execLogs", {
        sandboxId: s2,
        command: "df -h /workspace",
        stdout: "Filesystem      Size  Used Avail Use% Mounted on\n/dev/vda1        80G  9.4G   71G  12% /workspace",
        exitCode: 0,
        durationMs: 11,
        createdAt: now - 6 * 60_000,
      });

      await ctx.db.insert("execLogs", {
        sandboxId: s3,
        command: "node -v",
        stdout: "v22.14.0",
        exitCode: 0,
        durationMs: 12,
        createdAt: now - 5 * 60_000,
      });
    }

    if (existingMeta) {
      await ctx.db.patch("workspaceMeta", existingMeta._id, { seeded: true });
    } else {
      await ctx.db.insert("workspaceMeta", { key: "fleet-v1", seeded: true });
    }

    return { seeded: true };
  },
});

export const launch = mutation({
  args: {
    name: v.string(),
    tier: tierValidator,
    region: v.string(),
    image: v.string(),
    envVars: v.array(envVarValidator),
  },
  handler: async (ctx, args) => {
    const cleanName = sanitizeName(args.name);
    if (cleanName.length < 2) {
      throw new Error("Sandbox name must contain at least 2 letters or numbers.");
    }
    if (cleanName === "kernel-reserved") {
      throw new Error("Name 'kernel-reserved' is reserved by the host hypervisor.");
    }

    const spec = TIER_SPECS[args.tier];
    const h = hashInt(`${cleanName}:${args.region}:${Date.now()}`);
    const bootMs = spec.baseBootMs + (h % 9);
    const cpuPct = 14 + (h % 26);
    const memPct = 22 + (h % 24);
    const now = Date.now();

    const cleanedEnv = args.envVars
      .map((pair) => ({
        key: pair.key.trim().toUpperCase().replace(/[^A-Z0-9_]/g, "_"),
        value: pair.value.trim(),
      }))
      .filter((pair) => pair.key.length > 0);

    const id = await ctx.db.insert("sandboxes", {
      name: cleanName,
      tier: args.tier,
      vcpu: spec.vcpu,
      ramGb: spec.ramGb,
      diskGb: spec.diskGb,
      hourlyRate: spec.hourlyRate,
      region: args.region,
      image: args.image,
      status: "running",
      bootMs,
      cpuPct,
      memPct,
      cpuSeries: [
        Math.max(4, cpuPct - 8),
        Math.max(6, cpuPct - 4),
        cpuPct + 3,
        Math.max(5, cpuPct - 2),
        cpuPct + 1,
        cpuPct,
      ],
      memSeries: [
        Math.max(12, memPct - 5),
        Math.max(14, memPct - 3),
        Math.max(15, memPct - 2),
        memPct - 1,
        memPct,
        memPct,
      ],
      envVars: cleanedEnv,
      parentSnapshotName: "",
      uptimeMinutes: 1,
      createdAt: now,
      updatedAt: now,
    });

    await ctx.db.insert("execLogs", {
      sandboxId: id,
      command: "keel-init --verify",
      stdout: `Firecracker microVM ${cleanName} booted (${spec.vcpu} vCPU / ${spec.ramGb} GB RAM, ${args.image}) in ${bootMs}ms at ${args.region}`,
      exitCode: 0,
      durationMs: bootMs,
      createdAt: now,
    });

    return { id: id };
  },
});

export const setStatus = mutation({
  args: {
    id: v.id("sandboxes"),
    status: statusValidator,
  },
  handler: async (ctx, args) => {
    const sb = await ctx.db.get("sandboxes", args.id);
    if (!sb) throw new Error("Sandbox not found.");

    const now = Date.now();
    const isRunning = args.status === "running";
    const nextCpu = isRunning ? Math.max(16, (hashInt(sb.name + now) % 42) + 14) : 0;
    const nextMem = args.status === "stopped" ? 0 : isRunning ? Math.max(24, sb.memPct || 34) : Math.max(18, Math.round(sb.memPct * 0.75));
    const nextCpuSeries = [...sb.cpuSeries.slice(1), nextCpu];
    const nextMemSeries = [...sb.memSeries.slice(1), nextMem];

    await ctx.db.patch("sandboxes", args.id, {
      status: args.status,
      cpuPct: nextCpu,
      memPct: nextMem,
      cpuSeries: nextCpuSeries,
      memSeries: nextMemSeries,
      updatedAt: now,
    });

    return { ok: true };
  },
});

export const execCommand = mutation({
  args: {
    sandboxId: v.id("sandboxes"),
    command: v.string(),
  },
  handler: async (ctx, args) => {
    const sb = await ctx.db.get("sandboxes", args.sandboxId);
    if (!sb) throw new Error("Sandbox not found.");
    if (sb.status !== "running") {
      throw new Error(`Sandbox ${sb.name} is ${sb.status}. Resume it before running commands.`);
    }

    const cmd = args.command.trim();
    if (!cmd) throw new Error("Command cannot be empty.");

    const usedDisk = Math.max(1.2, Math.round(sb.diskGb * 0.14 * 10) / 10);
    const availDisk = Math.round((sb.diskGb - usedDisk) * 10) / 10;
    const usedMemMb = Math.round(sb.ramGb * 1024 * (sb.memPct / 100));
    const availMemMb = sb.ramGb * 1024 - usedMemMb;

    let stdout: string;
    const exitCode = 0;
    let durationMs = 11 + (hashInt(cmd) % 24);

    if (cmd === "uname -a" || cmd === "uname") {
      stdout = `Linux ${sb.name} 6.8.12-keel-fc #1 SMP PREEMPT_DYNAMIC x86_64 GNU/Linux`;
    } else if (cmd === "ls" || cmd === "ls -la" || cmd === "ls -l") {
      stdout = [
        "total 48",
        "drwxr-xr-x 5 root root 4096 Dec  3 01:24 .",
        "drwxr-xr-x 1 root root 4096 Dec  3 01:00 ..",
        "-rw-r--r-- 1 root root  412 Dec  3 01:12 .keel-manifest.json",
        "-rw-r--r-- 1 root root 1184 Dec  3 01:18 package.json",
        "drwxr-xr-x 3 root root 4096 Dec  3 01:20 src",
        "drwxr-xr-x 2 root root 4096 Dec  3 01:22 tmp",
      ].join("\n");
    } else if (cmd.startsWith("df")) {
      const pct = Math.round((usedDisk / sb.diskGb) * 100);
      stdout = [
        "Filesystem      Size  Used Avail Use% Mounted on",
        `/dev/vda1       ${sb.diskGb}G  ${usedDisk}G  ${availDisk}G  ${pct}% /workspace`,
        `tmpfs           ${sb.ramGb}G   12M  ${sb.ramGb}G   1% /dev/shm`,
      ].join("\n");
    } else if (cmd.startsWith("free")) {
      stdout = [
        "               total        used        free      available",
        `Mem:          ${sb.ramGb * 1024}Mi      ${usedMemMb}Mi      ${availMemMb}Mi      ${availMemMb}Mi`,
        "Swap:            0Mi         0Mi         0Mi",
      ].join("\n");
    } else if (cmd === "bun --version" || cmd === "bun -v") {
      stdout = "1.2.14";
      durationMs = 13;
    } else if (cmd === "nproc") {
      stdout = String(sb.vcpu);
      durationMs = 6;
    } else if (cmd === "whoami") {
      stdout = "root";
      durationMs = 5;
    } else if (cmd === "pwd") {
      stdout = "/workspace";
      durationMs = 5;
    } else if (cmd === "hostname") {
      stdout = sb.name;
      durationMs = 5;
    } else if (cmd === "env" || cmd === "printenv") {
      const base = [
        `KEEL_SANDBOX=${sb.name}`,
        `KEEL_TIER=${sb.tier}`,
        `KEEL_VCPU=${sb.vcpu}`,
        `KEEL_RAM_GB=${sb.ramGb}`,
        `KEEL_REGION=${sb.region}`,
        `KEEL_IMAGE=${sb.image}`,
        "PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin",
      ];
      const custom = sb.envVars.map((e) => `${e.key}=${e.value}`);
      stdout = [...base, ...custom].join("\n");
    } else if (cmd.startsWith("echo ")) {
      stdout = cmd.slice(5).replace(/^["']|["']$/g, "");
    } else if (cmd.startsWith("cat ")) {
      const target = cmd.slice(4).trim();
      stdout =
        target === ".keel-manifest.json"
          ? JSON.stringify(
              {
                sandbox: sb.name,
                tier: sb.tier,
                vcpu: sb.vcpu,
                ramGb: sb.ramGb,
                region: sb.region,
                image: sb.image,
                parentSnapshot: sb.parentSnapshotName || null,
              },
              null,
              2
            )
          : `# ${target} (${sb.name}@${sb.region})\nREADY=true`;
    } else if (cmd === "uptime") {
      stdout = `01:42:10 up ${sb.uptimeMinutes} min, 1 user, load average: 0.${String(sb.cpuPct).padStart(2, "0")}, 0.31, 0.24`;
    } else {
      stdout = `[keel:${sb.name}] executed "${cmd}" (${sb.vcpu} vCPU, exit 0 in ${durationMs}ms)`;
    }

    const now = Date.now();
    await ctx.db.insert("execLogs", {
      sandboxId: args.sandboxId,
      command: cmd,
      stdout,
      exitCode,
      durationMs,
      createdAt: now,
    });

    const bumpedCpu = Math.min(96, Math.max(12, sb.cpuPct + ((hashInt(cmd + now) % 13) - 5)));
    const bumpedMem = Math.min(92, Math.max(18, sb.memPct + ((hashInt(cmd) % 5) - 1)));
    await ctx.db.patch("sandboxes", args.sandboxId, {
      cpuPct: bumpedCpu,
      memPct: bumpedMem,
      cpuSeries: [...sb.cpuSeries.slice(1), bumpedCpu],
      memSeries: [...sb.memSeries.slice(1), bumpedMem],
      uptimeMinutes: sb.uptimeMinutes + 1,
      updatedAt: now,
    });

    return { ok: true, exitCode, durationMs };
  },
});

export const createSnapshot = mutation({
  args: {
    sandboxId: v.id("sandboxes"),
    name: v.string(),
  },
  handler: async (ctx, args) => {
    const sb = await ctx.db.get("sandboxes", args.sandboxId);
    if (!sb) throw new Error("Sandbox not found.");

    const cleanName = sanitizeName(args.name) || `snap-${Date.now().toString().slice(-4)}`;
    const sizeMb = 92 + (hashInt(`${sb.name}:${cleanName}`) % 210);
    const now = Date.now();

    const id = await ctx.db.insert("snapshots", {
      sandboxId: args.sandboxId,
      sandboxName: sb.name,
      name: cleanName,
      sizeMb,
      tier: sb.tier,
      region: sb.region,
      image: sb.image,
      createdAt: now,
    });

    await ctx.db.insert("execLogs", {
      sandboxId: args.sandboxId,
      command: `keel snapshot create ${cleanName}`,
      stdout: `Snapshot ${cleanName} committed (${sizeMb} MB copy-on-write NVMe delta, 38ms pause)`,
      exitCode: 0,
      durationMs: 38,
      createdAt: now,
    });

    return { id: id };
  },
});

export const forkFromSnapshot = mutation({
  args: {
    snapshotId: v.id("snapshots"),
    newName: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const snap = await ctx.db.get("snapshots", args.snapshotId);
    if (!snap) throw new Error("Snapshot not found.");

    const parent = await ctx.db.get("sandboxes", snap.sandboxId);
    const spec = TIER_SPECS[snap.tier];
    const now = Date.now();
    const suffix = String(now).slice(-3);
    const proposed = args.newName ? sanitizeName(args.newName) : "";
    const forkName = proposed.length >= 2 ? proposed : sanitizeName(`${snap.name}-fork-${suffix}`);
    const bootMs = 86 + (hashInt(forkName + now) % 9);

    const id = await ctx.db.insert("sandboxes", {
      name: forkName,
      tier: snap.tier,
      vcpu: spec.vcpu,
      ramGb: spec.ramGb,
      diskGb: spec.diskGb,
      hourlyRate: spec.hourlyRate,
      region: snap.region,
      image: snap.image,
      status: "running",
      bootMs,
      cpuPct: 21,
      memPct: 36,
      cpuSeries: [12, 16, 19, 24, 22, 21],
      memSeries: [32, 33, 34, 35, 36, 36],
      envVars: parent ? parent.envVars : [],
      parentSnapshotName: snap.name,
      uptimeMinutes: 1,
      createdAt: now,
      updatedAt: now,
    });

    await ctx.db.insert("execLogs", {
      sandboxId: id,
      command: `keel fork --from ${snap.name}`,
      stdout: `Forked microVM ${forkName} from snapshot ${snap.name} (${snap.sizeMb} MB CoW base) in ${bootMs}ms`,
      exitCode: 0,
      durationMs: bootMs,
      createdAt: now,
    });

    return { id: id, name: forkName };
  },
});

export const destroy = mutation({
  args: {
    id: v.id("sandboxes"),
  },
  handler: async (ctx, args) => {
    const sb = await ctx.db.get("sandboxes", args.id);
    if (!sb) throw new Error("Sandbox not found.");

    const logs = await ctx.db
      .query("execLogs")
      .withIndex("by_sandbox", (q) => q.eq("sandboxId", args.id))
      .collect();
    for (const l of logs) {
      await ctx.db.delete("execLogs", l._id);
    }

    const snaps = await ctx.db
      .query("snapshots")
      .withIndex("by_sandbox", (q) => q.eq("sandboxId", args.id))
      .collect();
    for (const sn of snaps) {
      await ctx.db.delete("snapshots", sn._id);
    }

    await ctx.db.delete("sandboxes", args.id);
    return { ok: true };
  },
});

export const recreate = mutation({
  args: {
    name: v.string(),
    tier: tierValidator,
    region: v.string(),
    image: v.string(),
    envVars: v.array(envVarValidator),
    parentSnapshotName: v.string(),
  },
  handler: async (ctx, args) => {
    const spec = TIER_SPECS[args.tier];
    const now = Date.now();
    const id = await ctx.db.insert("sandboxes", {
      name: sanitizeName(args.name) || "restored-sandbox",
      tier: args.tier,
      vcpu: spec.vcpu,
      ramGb: spec.ramGb,
      diskGb: spec.diskGb,
      hourlyRate: spec.hourlyRate,
      region: args.region,
      image: args.image,
      status: "running",
      bootMs: spec.baseBootMs + 2,
      cpuPct: 18,
      memPct: 29,
      cpuSeries: [10, 14, 17, 19, 18, 18],
      memSeries: [25, 26, 27, 28, 29, 29],
      envVars: args.envVars,
      parentSnapshotName: args.parentSnapshotName,
      uptimeMinutes: 1,
      createdAt: now,
      updatedAt: now,
    });

    await ctx.db.insert("execLogs", {
      sandboxId: id,
      command: "keel restore --from-trash",
      stdout: `Restored microVM ${args.name} (${spec.vcpu} vCPU / ${spec.ramGb} GB RAM) in ${spec.baseBootMs + 2}ms`,
      exitCode: 0,
      durationMs: spec.baseBootMs + 2,
      createdAt: now,
    });

    return { id: id };
  },
});
