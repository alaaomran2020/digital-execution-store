# What each endpoint costs

Measured with `qa/perf-bench.mjs`, not estimated. Every commerce and admin route is
called 100 times against the dev server on a store seeded with 50 orders, then again
with 200. For each route it records p50 and p95 wall time, the CPU time the request
spent, and the KV operations it used.

    BENCH_SEED=50  BENCH_ITERATIONS=100 node qa/perf-bench.mjs
    BENCH_SEED=200 BENCH_ITERATIONS=100 node qa/perf-bench.mjs

Raw logs: `test-evidence/phase3-perf-20261214/bench-50-orders.log` and
`bench-200-orders.log`.

## The number that decides the plan

Two routes are over the free plan's 10 ms CPU limit, and they are the two a customer
uses first:

| route | CPU per request | KV ops |
| --- | --- | --- |
| `POST /api/auth/register` | 40.0 ms | 6 |
| `POST /api/auth/login` | 39.9 ms | 57 (50 orders) → 207 (200 orders) |

The CPU is the password hash: PBKDF2-SHA256 with 210,000 iterations. That is a
deliberate security choice, not waste, and it cannot come down to fit 10 ms without
making the hash cheap to attack. Cloudflare's documented limits: Workers Free allows
10 ms of CPU per request and answers `Error 1102 — Worker exceeded resource limits`
when a request goes over; Workers Paid allows 5 minutes (default 30 s). So the paid
plan at $5/month is not a scaling nicety here, it is what makes sign-in work at all.

Everything else is comfortably inside the free limit: the slowest other route is
`POST /api/orders` at 2.3 ms.

## The second cost: KV operations grow with the order count

Five routes read every order and then read each order again, so their KV cost is
linear in the size of the store:

| route | KV ops at 50 orders | at 200 orders |
| --- | --- | --- |
| `GET /api/admin/products` | 64 | 214 |
| `GET /api/admin/summary` | 56 | 206 |
| `GET /api/admin/customers` | 55 | 205 |
| `GET /api/admin/orders` | 53 | 203 |
| `POST /api/auth/login` | 57 | 207 |

Login is in that list because it rebuilds the buyer's order list on every sign-in
(`acctorders:` is recomputed from a full `list()` plus one `get` per order).

Cloudflare's KV limits make this the real wall, not CPU: 100,000 reads per day and
1,000 writes per day on the free plan, unlimited reads on paid, and — on both plans —
**1,000 KV operations per Worker invocation**. At roughly one operation per order per
panel load, a store of about a thousand orders would break the panel and sign-in
outright, whatever plan it is on.

Nothing here is broken today: at 50 orders a panel load is 64 operations, well inside
every limit. It is a ceiling that arrives with growth, and it is worth fixing before
the store has a thousand orders rather than after.

## Where it breaks, computed from the measurement

The five per-order routes fit a straight line between the two runs: about one KV
operation per order plus a fixed handful.

| route | operations at N orders (fitted) | 1,000 operations reached at |
| --- | --- | --- |
| `GET /api/admin/products` | 14 + 1.0 N | **986 orders** |
| `POST /api/auth/login` | 7 + 1.0 N | 993 orders |
| `GET /api/admin/summary` | 6 + 1.0 N | 994 orders |
| `GET /api/admin/customers` | 5 + 1.0 N | 995 orders |
| `GET /api/admin/orders` | 3 + 1.0 N | 997 orders |

A third run at 500 orders confirms the line rather than assuming it: `admin/products`
used 514 operations and `login` 507, both within a couple of operations of the fit.
So the first route to break is the panel at **about 986 orders**, on the paid plan as
well as the free one, because 1,000 operations per invocation is a limit of the
platform and not of the plan.

The same run shows the second pressure arriving earlier than the operation ceiling:
at 500 orders the admin list routes were already at 5-8 ms of CPU locally, which is
the range where the free plan's 10 ms would start to matter.

`qa/perf-bench.mjs` now refuses to be a quiet benchmark past that point: a seeded
store over 500 orders exits non-zero with a message naming the index as the next
step, and every run prints the headroom left against the 1,000-operation ceiling.

## What would fix it

Keep one index document in KV, written by the same code that writes the order:
`orderindex` holds reference, state, buyer email, product slugs and totals per order.
The panel and login read that one key instead of every order. A rebuild command
(`node qa/rebuild-index.mjs`) regenerates it from the orders if it ever drifts, and a
suite compares the index against a full scan so drift is caught rather than trusted.
That turns a 64-operation panel load into 2, and login into 3, at any store size.

The trade is a second source of truth that can go stale, which is why it needs the
rebuild path and the comparison test before it goes anywhere near the panel.

Not built, on purpose. The owner's call: the ceiling is at ~986 orders and the store
has single-digit orders, so an index now would add a second source of truth for no
benefit. It gets built when the bench crosses 500 orders, which the guard above will
announce rather than leave to memory.

## Known limit that is not a bug

The download counter writes `stats:<slug>`. KV allows one write per second to the
same key, so two downloads of the same product inside one second count once. The
download itself is unaffected (that is what the counter guard is for); only the count
is short by one. A per-minute bucket key would fix the count if it ever matters.
