# Performance — raw bench runs

`qa/perf-bench.mjs` calls every commerce and admin route 100 times against the dev
server, on a store seeded with 50 orders and again with 200. Each run is one log here,
with the table as printed.

    BENCH_SEED=50  BENCH_ITERATIONS=100 node qa/perf-bench.mjs
    BENCH_SEED=200 BENCH_ITERATIONS=100 node qa/perf-bench.mjs

What the logs show: `register` and `login` are the only routes over the free plan's
10 ms CPU limit (about 40 ms each, from the 210,000-iteration password hash). The five
routes that read every order grow linearly in KV operations: 53-64 at 50 orders,
203-214 at 200.

The CPU figure is this process's CPU time for the request, so it ranks routes and
flags the ones near the limit; it is not a reading of Cloudflare's CPU meter. Only a
real deploy produces that number.
