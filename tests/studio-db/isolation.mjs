import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite/vector";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
const db = new PGlite({ extensions: { vector } });
await db.exec(
  "create role authenticated; create role anon; create schema auth; create table auth.users(id uuid primary key); create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$; grant usage on schema auth to authenticated, anon;",
);
await db.exec(
  await readFile(
    new URL(
      "../../supabase/migrations/202611290001_author_workspace.sql",
      import.meta.url,
    ),
    "utf8",
  ),
);
await db.exec(
  await readFile(
    new URL(
      "../../supabase/migrations/202611290002_public_sample.sql",
      import.meta.url,
    ),
    "utf8",
  ),
);
await db.exec(`
  alter table auth.users add column email_confirmed_at timestamptz default now();
  create table auth.identities(user_id uuid, provider text);
  create function auth.jwt() returns jsonb language sql stable as $$
    select nullif(current_setting('request.jwt.claims',true),'')::jsonb
  $$;
`);
await db.exec(await readFile(
  new URL("../../supabase/migrations/20261129121421_google_author_sessions.sql", import.meta.url), "utf8"
));
const sample = await readFile(
  new URL("../../data/demo/lucky-half.txt", import.meta.url),
  "utf8",
);
const { seed_token: seedToken, layout } = (
  await db.query("select seed_token,layout from sd_private.lucky_sample")
).rows[0];
const user1 = "11111111-1111-4111-8111-111111111111",
  user2 = "22222222-2222-4222-8222-222222222222",
  lease = "33333333-3333-4333-8333-333333333333";
await db.query("insert into auth.users values ($1),($2)", [user1, user2]);
await db.query("insert into auth.identities values ($1,'google'),($2,'google')", [user1,user2]);
await db.exec("set role authenticated");
async function author(u, method="oauth") {
  await db.query("select set_config('request.jwt.claims',$1,false)", [JSON.stringify({amr:[{method}]})]);
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [u]);
}
const one = async (q, p) => (await db.query(q, p)).rows[0]?.v;
await author(user1);
const args = [
  "원고",
  "🌧비\r\n맑음",
  "a".repeat(64),
  JSON.stringify([
    [0, 4, 0],
    [4, 6, 0],
  ]),
];
const id = await one("select public.sd_begin_book($1,$2,$3,$4) as v", args);
assert.equal(
  await one("select public.sd_begin_book($1,$2,$3,$4) as v", args),
  id,
);
assert.equal(await one("select sd_claim_batch($1,$2) as v", [id, lease]), 0);
assert.equal(await one("select sd_claim_batch($1,$2) as v", [id, user1]), -1);
const v = Array(1536).fill(0);
v[0] = 1;
const rows = [
  { ordinal: 0, start_pos: 0, end_pos: 4, section: 0, embedding: v },
  { ordinal: 1, start_pos: 4, end_pos: 6, section: 0, embedding: v },
];
await assert.rejects(() =>
  db.query("select sd_store_batch($1,$2,$3)", [
    id,
    lease,
    JSON.stringify([rows[0], { ...rows[1], start_pos: 3 }]),
  ]),
);
assert.equal(await one("select count(*)::int as v from sd_chunks"), 0);
assert.equal(
  await one("select sd_store_batch($1,$2,$3) as v", [
    id,
    lease,
    JSON.stringify(rows),
  ]),
  2,
);
assert.equal(
  await one("select count(*)::int as v from sd_match_chunks($1,$2,2)", [
    id,
    JSON.stringify(v),
  ]),
  2,
);
assert.equal(
  await one("select source as v from sd_books where id=$1", [id]),
  args[1],
);
// A password login remains unauthorized even for the correct owner with a
// linked Google identity. Apply that condition to RLS and SECURITY DEFINER RPCs.
await author(user1, "password");
assert.equal(await one("select count(*)::int as v from sd_books"), 0);
assert.equal(await one("select count(*)::int as v from sd_chunks"), 0);
await assert.rejects(() => db.query("select sd_begin_book($1,$2,$3,$4)",args));
await assert.rejects(() => db.query("select sd_claim_batch($1,$2)",[id,lease]));
await assert.rejects(() => db.query("select sd_attach_lucky_sample($1)",[id]));
await author(user2);
assert.equal(await one("select count(*)::int as v from sd_books"), 0);
assert.equal(await one("select count(*)::int as v from sd_chunks"), 0);
assert.equal(
  await one("select count(*)::int as v from sd_match_chunks($1,$2,2)", [
    id,
    JSON.stringify(v),
  ]),
  0,
);
await assert.rejects(() =>
  db.query("select sd_claim_batch($1,$2)", [id, lease]),
);
await assert.rejects(() =>
  db.query(
    "insert into sd_turns(id,book_id,question,answer) values ($1,$2,$3,$4)",
    [user2, id, "q", "a"],
  ),
);
assert.notEqual(await one("select sd_begin_book($1,$2,$3,$4) as v", args), id);
await db.exec("reset role; set role anon");
await assert.rejects(() => db.query("select * from sd_books"));
await assert.rejects(() => db.query("select sd_begin_book($1,$2,$3,$4)", args));
// Synthetic unit vectors exercise storage and permissions without a paid API request.
const sampleHash =
  "11f11827e26d63348f65a4e3c8e5cbe9032cf1a2788d831ce322867da38b2efa";
assert.equal(await one("select sd_lucky_sample_status() as v"), 0);
await assert.rejects(() =>
  db.query("select seed_token from sd_private.lucky_sample"),
);
await assert.rejects(() =>
  db.query("select sd_claim_lucky_sample($1,$2)", [user2, lease]),
);
await assert.rejects(() => db.query("select sd_attach_lucky_sample($1)", [id]));
assert.equal(
  await one("select sd_claim_lucky_sample($1,$2) as v", [seedToken, lease]),
  "claimed",
);
assert.equal(
  await one("select sd_claim_lucky_sample($1,$2) as v", [seedToken, user2]),
  "busy",
);
const sampleVectors = layout.map((_, i) => {
  const vec = Array(1536).fill(0);
  vec[i] = 1;
  return vec;
});
const save = "select sd_store_lucky_sample($1,$2,$3,$4) as v";
const rowsArg = JSON.stringify(sampleVectors),
  layoutArg = JSON.stringify(layout);
await assert.rejects(() => db.query(save, [user1, sample, layoutArg, rowsArg]));
await assert.rejects(() =>
  db.query(save, [lease, "다른 원고", layoutArg, rowsArg]),
);
await assert.rejects(() => db.query(save, [lease, sample, "[]", rowsArg]));
await assert.rejects(() =>
  db.query(save, [
    lease,
    sample,
    layoutArg,
    JSON.stringify([...sampleVectors.slice(0, -1), [1]]),
  ]),
);
assert.equal(await one("select sd_lucky_sample_status() as v"), 0);
assert.equal(await one(save, [lease, sample, layoutArg, rowsArg]), 19);
await assert.rejects(() => db.query(save, [lease, sample, layoutArg, rowsArg]));
assert.equal(
  await one("select sd_claim_lucky_sample($1,$2) as v", [seedToken, user2]),
  "ready",
);
assert.equal(await one("select sd_lucky_sample_status() as v"), 19);
await db.exec("reset role");
assert.equal(
  await one("select seed_token as v from sd_private.lucky_sample"),
  null,
);
await db.exec("set role authenticated");
let firstCopy;
for (const user of [user1, user2]) {
  await author(user);
  await assert.rejects(() =>
    db.query("select seed_token from sd_private.lucky_sample"),
  );
  await assert.rejects(() =>
    db.query("select sd_claim_lucky_sample($1,$2)", [seedToken, lease]),
  );
  const copy = await one("select sd_begin_book($1,$2,$3,$4) as v", [
    "운수 좋은 날",
    sample,
    sampleHash,
    layoutArg,
  ]);
  assert.equal(await one("select sd_attach_lucky_sample($1) as v", [copy]), 19);
  assert.equal(await one("select sd_attach_lucky_sample($1) as v", [copy]), 19);
  assert.equal(
    await one("select count(*)::int as v from sd_chunks where book_id=$1", [
      copy,
    ]),
    19,
  );
  assert.equal(
    await one("select ordinal as v from sd_match_chunks($1,$2,1)", [
      copy,
      JSON.stringify(sampleVectors[12]),
    ]),
    12,
  );
  if (!firstCopy) {
    firstCopy = copy;
    await db.query(
      "insert into sd_turns(id,book_id,question,answer) values($1,$2,'개인 질문','개인 답변')",
      [lease, copy],
    );
  } else {
    assert.notEqual(copy, firstCopy);
    assert.equal(
      await one("select count(*)::int as v from sd_turns where book_id=$1", [
        firstCopy,
      ]),
      0,
    );
    await assert.rejects(() =>
      db.query("select sd_attach_lucky_sample($1)", [firstCopy]),
    );
  }
}
await author(user1);
await assert.rejects(() => db.query("select sd_attach_lucky_sample($1)", [id]));
console.log(
  "PostgreSQL + pgvector: migration, owner isolation, idempotency, lease, atomic rollback, source offsets, cosine retrieval, anonymous denial passed.",
);
await db.close();
