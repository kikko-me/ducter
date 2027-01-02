# HawDB beside SQLite, on a log like Ducter's

The scripts behind `research/342-hawdb-for-ducter.md`. Everything they store is made up. They need Linux for the numbers
that come from `/proc` (bytes written, memory), Bun 1.4.4 or newer, and about four times the source's size of free disk for
each store that is run with search.

HawDB is not a dependency of Ducter. Put its package in a folder of your own and run from there:

```sh
mkdir lab && cd lab && bun add @nowledge/hawdb-bun      # or HAWDB_LIB=<a libhawdb_ffi you built> beside it
bun <repo>/scripts/hawdb-bench/make-src.ts src.db 1      # 751,458 events, 530 MB of text; 0.1 for a tenth
ROUNDS=3 STEADY=1 FORGET=1 bash <repo>/scripts/hawdb-bench/run.sh work src.db out.jsonl sqlite-now sqlite-tuned hawdb
```

| Script | What it does |
|---|---|
| `make-src.ts` | Makes the source log: its counts, lengths and how well it compresses follow a real home's |
| `stores.ts` | The stores behind one interface: `sqlite-now` (Ducter's own schema), `sqlite-tuned`, `hawdb`, `hawdb-mobile`, `hawdb-append` (strict-append table, SQLite for what it can't look up) |
| `bench.ts` | One phase on one store: `load open start reads append steady forget copy`, one JSON line |
| `run.sh` | Every phase of every store, in rounds, cold and warm |
| `kill.ts` | Kills the writer at a random moment again and again, and looks for acknowledged events that are gone |
| `minkill.ts` | The smallest form of it, with the binding alone: whether the first read after a kill is refused, and when a retry works |
| `probe.ts` | Which of the statements Ducter's Log uses HawDB takes |
| `binding.ts` | How much of a read through Bun is the engine and how much is parsing its JSON |
| `repro.ts` | Small cases with HawDB alone, for its issue tracker |
| `mac.ts` | One small event after another, by how the disk is asked (fsync, F_FULLFSYNC) |

Worth knowing:

- HawDB has no checkpoint call through Bun, so `load` waits for the one it makes by itself after 60 s. `NOSETTLE=1` doesn't.
- `TUNED_TRI=1` gives tuned SQLite today's matching inside Latin words, `TUNED_LATER=200` indexes words that many events at a
  time, `NOW_SECURE=1` makes today's SQLite overwrite what it deletes.
- `PART=20` fills a strict-append table 20 MB at a time; filled in one go it is never checkpointed.
- Building the SQL search index took 9 minutes for 48 MB of text; the full log was not tried.
- `repro.ts`, `probe.ts` and `mac.ts` leave their folder behind and say where it is.
