import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  users: defineTable({ name: v.optional(v.string()) }),

  workspaceMeta: defineTable({
    key: v.string(),
    seeded: v.boolean(),
  }).index("by_key", ["key"]),

  sandboxes: defineTable({
    name: v.string(),
    tier: v.union(
      v.literal("2vcpu-4gb"),
      v.literal("4vcpu-8gb"),
      v.literal("8vcpu-16gb")
    ),
    vcpu: v.number(),
    ramGb: v.number(),
    diskGb: v.number(),
    hourlyRate: v.number(),
    region: v.string(),
    image: v.string(),
    status: v.union(
      v.literal("running"),
      v.literal("paused"),
      v.literal("stopped")
    ),
    bootMs: v.number(),
    cpuPct: v.number(),
    memPct: v.number(),
    cpuSeries: v.array(v.number()),
    memSeries: v.array(v.number()),
    envVars: v.array(
      v.object({
        key: v.string(),
        value: v.string(),
      })
    ),
    parentSnapshotName: v.string(),
    uptimeMinutes: v.number(),
    createdAt: v.number(),
    updatedAt: v.number(),
  }).index("by_created", ["createdAt"]),

  snapshots: defineTable({
    sandboxId: v.id("sandboxes"),
    sandboxName: v.string(),
    name: v.string(),
    sizeMb: v.number(),
    tier: v.union(
      v.literal("2vcpu-4gb"),
      v.literal("4vcpu-8gb"),
      v.literal("8vcpu-16gb")
    ),
    region: v.string(),
    image: v.string(),
    createdAt: v.number(),
  })
    .index("by_sandbox", ["sandboxId"])
    .index("by_created", ["createdAt"]),

  execLogs: defineTable({
    sandboxId: v.id("sandboxes"),
    command: v.string(),
    stdout: v.string(),
    exitCode: v.number(),
    durationMs: v.number(),
    createdAt: v.number(),
  }).index("by_sandbox", ["sandboxId"]),
});
