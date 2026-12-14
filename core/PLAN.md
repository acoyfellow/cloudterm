# Eliminate operations

1. Freeze the JS oracle by recording its Git revision. Replay adjacent termlab workloads at their declared geometry through createHeadless. Run `bun core/bench.ts` from cloudterm. Seven timed pairs after warmup. Replay paced chunks without sleeps. This isolates string parsing, grid updates and resize, not browser paint or transport.
2. Replace the dirty timestamp shift on each full-screen scroll with a rotating origin. Build only in memory. Compare serialized states and consumed dirty sets at chunk and resize boundaries, plus split-scroll tests. Keep the DOM renderer unchanged.
3. Profile both paths with hardware counters before promoting anything. Record cycles, branches, branch misses and memory traffic where supported. Never infer cycles from elapsed time. JS accounting is a separate instrumented replay: row allocations, logical dirty-copy bytes, scroll branch outcomes and effective copy rate, not total allocations or DRAM throughput.
4. Require full differential tests, real browser rendering, accessibility, startup and bundle checks before considering integration. No package changes here.
