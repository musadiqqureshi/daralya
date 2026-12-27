#!/usr/bin/env node
/**
 * Copy this app's database (schema via migrations, all rows, staff logins, counters)
 * into an EMPTY Supabase project, then compare every table. The source is only read.
 *   node scripts/copy-project.mjs rehearse   into an in-memory Postgres
 *   node scripts/copy-project.mjs copy       into the project in .env.new.local
 * Everything on the target happens in one transaction: any difference rolls it all back.
 */
import { readFileSync, readdirSync } from "node:fs";
import postgres from "postgres";
import { config } from "dotenv";
config({ path: [".env.local", ".env.new.local"], quiet: true });

const mode = process.argv[2];
const { SUPABASE_DB_URL: from, NEW_SUPABASE_DB_PASSWORD: pw, NEW_SUPABASE_DB_HOST: host } = process.env;
const newRef = process.env.NEW_SUPABASE_URL ? new URL(process.env.NEW_SUPABASE_URL).hostname.split(".")[0] : "";
// built here so a password with special characters needs no escaping by hand
const to = process.env.NEW_SUPABASE_DB_URL || (pw && host ? `postgresql://postgres.${newRef}:${encodeURIComponent(pw)}@${host}:5432/postgres` : "");
const fail = (m) => { console.error("STOP:", m); process.exit(1); };
if (!["rehearse", "copy"].includes(mode)) fail("use rehearse or copy");
if (mode === "copy") {
  if (!to) fail("NEW_SUPABASE_DB_PASSWORD is empty in .env.new.local");
  if (to.includes("[YOUR-PASSWORD]")) fail("replace [YOUR-PASSWORD] with the database password");
  const ref = newRef;
  if (!to.includes(ref)) fail("the database address does not belong to the new project");
  if (from.includes(ref)) fail("source and target are the same project");
}
const id = (s) => `"${s.replace(/"/g, '""')}"`;
const COLS = `select n.nspname s, c.relname t, a.attname c, format_type(a.atttypid, a.atttypmod) ty, a.attgenerated <> '' gen
  from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace
  where c.relkind in ('r','p') and a.attnum > 0 and not a.attisdropped
    and (n.nspname in ('public','app') or (n.nspname = 'auth' and c.relname in ('users','identities')))
  order by 1, 2, a.attnum`;
const group = (rows) => {
  const m = new Map();
  for (const r of rows) {
    const k = `${r.s}.${r.t}`;
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(r);
  }
  return m;
};
const digest = (k, cols) => {
  const [s, t] = k.split(".");
  const list = cols.map((c) => `to_jsonb(${id(c)})`).join(",");
  return `select count(*)::int n, md5(coalesce(string_agg(h, '' order by h), '')) h from (select md5(jsonb_build_array(${list})::text) h from ${id(s)}.${id(t)}) x`;
};
const SEQ = `select schemaname s, sequencename q, last_value v from pg_sequences where schemaname in ('public','app') and last_value is not null`;

async function run(q, exec, src) {
  const applied = (await src.unsafe(`select name from app.schema_migrations`)).map((r) => r.name);
  if ((await q(`select to_regclass('public.products') is not null e`))[0].e) throw new Error("target already has tables; expected an empty project");
  if ((await q(`select count(*)::int n from auth.users`))[0].n) throw new Error("target already has users");
  for (const f of readdirSync("supabase/migrations").filter((f) => applied.includes(f)).sort()) await exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  await exec(`create schema if not exists app; create table if not exists app.schema_migrations (name text primary key, applied_at timestamptz not null default now())`);

  const a = group(await src.unsafe(COLS)), b = group(await q(COLS));
  const plan = [];
  for (const [k, cols] of a) {
    if (!b.has(k)) throw new Error(`target is missing ${k}`);
    const there = new Map(b.get(k).map((c) => [c.c, c]));
    const own = !k.startsWith("auth.");
    if (own) for (const c of cols) if (!there.has(c.c) || there.get(c.c).ty !== c.ty) throw new Error(`column differs: ${k}.${c.c}`);
    plan.push({ k, own, cols: cols.filter((c) => !c.gen && there.has(c.c) && !there.get(c.c).gen).map((c) => c.c) });
  }
  for (const k of b.keys()) if (!a.has(k)) throw new Error(`source is missing ${k}`);

  await exec(`set local session_replication_role = replica`);
  await exec(`truncate ${plan.filter((p) => p.own).map((p) => p.k.split(".").map(id).join(".")).join(", ")}`);
  for (const p of plan) {
    const [s, t] = p.k.split(".").map(id);
    const l = p.cols.map(id).join(", ");
    const { j } = (await src.unsafe(`select json_agg(x)::text j from (select ${l} from ${s}.${t}) x`))[0];
    if (j) await q(`insert into ${s}.${t} (${l}) overriding system value select ${l} from json_populate_recordset(null::${s}.${t}, $1::text::json)`, [j]);
  }
  for (const r of await src.unsafe(SEQ)) await q(`select setval($1::text::regclass, $2::text::bigint)`, [`${id(r.s)}.${id(r.q)}`, String(r.v)]);
  await exec(`set local session_replication_role = origin`);

  const out = [];
  for (const p of plan) {
    const x = (await src.unsafe(digest(p.k, p.cols)))[0], y = (await q(digest(p.k, p.cols)))[0];
    out.push({ table: p.k, old: x.n, new: y.n, same: x.h === y.h });
  }
  const bad = out.filter((r) => !r.same);
  console.table(out.filter((r) => r.old || r.new));
  if (bad.length) throw new Error(`differences in: ${bad.map((r) => r.table).join(", ")}`);
  console.log(`${out.length} tables identical, ${out.reduce((n, r) => n + r.old, 0)} rows`);
}

const source = postgres(from, { ssl: "require", max: 1, onnotice: () => {} });
try {
  await source.begin("isolation level repeatable read read only", async (src) => {
    await src.unsafe(`set local timezone = 'UTC'`);
    if (mode === "rehearse") {
      const { PGlite } = await import("@electric-sql/pglite");
      const db = new PGlite();
      await db.exec(readFileSync("tests/db/supabase-stub.sql", "utf8"));
      // the test stub has no identities table; real Supabase projects do
      await db.exec("create table if not exists auth.identities (id uuid primary key, user_id uuid, provider text, provider_id text, identity_data jsonb)");
      await db.exec("begin; set local timezone = 'UTC'");
      await run(async (s, p) => (await db.query(s, p)).rows, (s) => db.exec(s), src);
      await db.exec("commit");
    } else {
      const target = postgres(to, { ssl: "require", max: 1, onnotice: () => {} });
      try {
        await target.begin(async (tx) => {
          await tx.unsafe(`set local timezone = 'UTC'`);
          await run((s, p) => tx.unsafe(s, p), (s) => tx.unsafe(s), src);
        });
      } finally { await target.end(); }
    }
  });
  console.log(mode === "copy" ? "COPIED" : "REHEARSAL OK");
} catch (e) {
  console.error("FAILED (target unchanged):", e.message, e.where ?? "");
  process.exitCode = 1;
} finally { await source.end(); }
