"use server";
import { z } from "zod";
import type { ActionResult } from "@/lib/action-result";
import { callRpc } from "@/lib/erp/server";

const d = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).or(z.literal("")).nullable().optional();
const trace = z.object({
  batch_id: z.string().uuid(), origin: z.string().max(160).nullable().optional(), farm: z.string().max(160).nullable().optional(),
  harvest_season: z.string().max(40).nullable().optional(), packing_date: d, expiry_date: d, storage_info: z.string().max(500).nullable().optional(), is_prepacked: z.boolean(),
});
export async function saveTrace(input: z.input<typeof trace>): Promise<ActionResult> {
  const p = trace.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  return callRpc<undefined>("batch_update_trace", { p: p.data });
}
const check = z.object({ batch_id: z.string().uuid(), result: z.enum(["passed", "hold", "rejected"]), moisture_pct: z.string().max(8).optional(), size_grade: z.string().max(40).optional(), notes: z.string().max(500).optional() });
export async function addQualityCheck(input: z.input<typeof check>): Promise<ActionResult<string>> {
  const p = check.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  return callRpc<string>("quality_check_add", { p: p.data });
}
