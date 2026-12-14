1/ Resizing a terminal changes where the text wraps. Why move the text? On cloudterm’s headless resize workload, the original JS allocated 32,006 rows across ingest and resize. The five resizes copied 15,075,600 bytes of character data.

2/ Phase 1: pack each logical line once, then change the views. Copies fell to 1,507,560 bytes, all on the first resize. Exactly 90% less.

3/ Phase 2: reserve space as text arrives. Zero character bytes copied across those five resizes. The catch: across 100 terminals, the initial process RSS increase went from 248,545,280 bytes to 566,673,408.

4/ Phase 3: keep segments, reuse row descriptors. Still zero payload copies during resize. 8,006 row allocations. Initial RSS increase: 286,375,936 bytes across 100 terminals. Single-terminal total CPU: 9.668 → 8.959 ms vs original JS.

5/ Resizing 100 resident terminals: 773.303 → 305.803 ms wall time. Process CPU: 1,069.977 → 358.430 ms. Seven-run medians, original JS vs Phase 3. Headless only. Reading a row later can still materialize its cells.

6/ 259 tests passed on both paths. Hardware cycles, branch misses and physical bandwidth: blocked. Experimental, unpublished. Receipt: core/phase3.jsonl · 2026-12-14T07:45:57.710Z
