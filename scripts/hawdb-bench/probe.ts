// Which of the statements Ducter's Log uses does HawDB take? One line each, ok or FAIL with its words.
//
//   bun probe.ts        in a new folder under WORK (or the system's temporary one), left there
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const pkg = "@nowledge/hawdb-bun";
const { loadHawDB } = await import(pkg);
const lib = loadHawDB(process.env.HAWDB_LIB || undefined);
const dir = mkdtempSync(join(process.env.WORK ?? tmpdir(), "hawdb-probe-"));
const path = join(dir, "db");
const d = lib.open(path);
const t = (name: string, sql: string, p: any[] = []) => { const s=performance.now(); try { const r = d.querySQL(sql, p as any); console.log("ok  ", name, (performance.now()-s).toFixed(2)+"ms", JSON.stringify(r.dicts()).slice(0,260)); } catch (e: any) { console.log("FAIL", name, "|", e.kind, "|", e.message.slice(0,200)); } };
t("events","CREATE TABLE events (seq BIGINT PRIMARY KEY, ts TEXT NOT NULL, persona TEXT NOT NULL, stream TEXT NOT NULL, origin TEXT NOT NULL, kind TEXT NOT NULL, body TEXT NOT NULL, supersedes BIGINT)");
t("idx","CREATE INDEX es ON events (stream, seq)"); t("idx2","CREATE INDEX ek ON events (kind, seq)"); t("idx3","CREATE INDEX esk ON events (stream, kind, seq)");
t("partial","CREATE INDEX ep ON events (seq) WHERE kind = 'task_event'");
t("covering","CREATE INDEX ec ON events (kind, seq) INCLUDE (body)");
for (let i=1;i<=300;i++) d.querySQL("INSERT INTO events (seq,ts,persona,stream,origin,kind,body,supersedes) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)",[i,"2026","main",i%3?"channel":"task:"+i%7,"user",i%2?"task_event":"user_msg",JSON.stringify({role:i%5?"user":"system",text:"看一下数据库 build "+i}),null]);
t("max","SELECT COALESCE(MAX(seq),0) AS h FROM events");
t("latest n","SELECT seq FROM events WHERE stream=$1 ORDER BY seq DESC LIMIT 3",["channel"]);
t("sub","SELECT * FROM (SELECT seq FROM events WHERE stream=$1 ORDER BY seq DESC LIMIT 3) t ORDER BY seq ASC",["channel"]);
t("kind in","SELECT seq FROM events WHERE stream=$1 AND kind IN ($2,$3) AND seq >= $4 ORDER BY seq LIMIT 3",["channel","user_msg","x",10]);
t("strpos","SELECT seq FROM events WHERE kind='task_event' AND strpos(body,$1) > 0 ORDER BY seq LIMIT 3",['"role":"system"']);
t("instr","SELECT seq FROM events WHERE instr(body,$1) > 0 LIMIT 3",['"role":"system"']);
t("like","SELECT seq FROM events WHERE body LIKE $1 ORDER BY seq LIMIT 3",['%system%']);
t("or like","SELECT seq FROM events WHERE (body LIKE $1 OR body LIKE $2) ORDER BY seq LIMIT 3",['%system%','%z%']);
t("length","SELECT sum(length(body)) AS s FROM events");
t("distinct","SELECT DISTINCT kind FROM events");
t("group","SELECT kind, count(*) AS n FROM events GROUP BY kind");
t("json","SELECT body::jsonb->>'role' AS r FROM events LIMIT 1"); t("json2","SELECT body->>'role' AS r FROM events LIMIT 1");
t("case","SELECT CASE WHEN seq=1 THEN 2 ELSE 3 END AS c FROM events LIMIT 1");
t("insert select","INSERT INTO events SELECT seq+1000,ts,persona,stream,origin,kind,body,supersedes FROM events WHERE seq=1");
t("upsert","INSERT INTO events (seq,ts,persona,stream,origin,kind,body) VALUES (1,'a','b','c','d','e','f') ON CONFLICT (seq) DO UPDATE SET body = EXCLUDED.body");
t("trigger","CREATE TRIGGER x BEFORE UPDATE ON events FOR EACH ROW EXECUTE FUNCTION f()");
t("check","CREATE TABLE c (one BIGINT PRIMARY KEY CHECK (one = 1))");
t("update","UPDATE events SET body=$1 WHERE seq=$2",["{}",5]); t("delete","DELETE FROM events WHERE seq=$1",[6]);
t("alter","ALTER TABLE events ADD COLUMN extra TEXT"); t("drop col","ALTER TABLE events DROP COLUMN extra"); t("scalar subquery","SELECT (SELECT max(seq) FROM events) AS m"); t("indexed by","SELECT seq FROM events INDEXED BY es LIMIT 1");
t("fts","CREATE SEARCH INDEX et ON events (body) INCLUDE (stream) WITH (analyzer='cjk_ngram')");
t("search zh","SELECT e.seq, score FROM text_search('et',$1,top_k => 5) AS e ORDER BY score DESC",["数据库"]);
t("search 1ch","SELECT e.seq, score FROM text_search('et',$1,top_k => 5) AS e ORDER BY score DESC",["库"]);
t("search w","SELECT e.seq, score FROM text_search('et',$1,top_k => 5) AS e WHERE e.stream=$2 AND e.seq<$3 ORDER BY score DESC",["build","channel",50]);
t("sa bad","CREATE TABLE ev (seq BIGINT NOT NULL, stream TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY(stream,seq)) WITH (storage_mode='strict_append', partition_key='stream', order_key='seq')");
t("sa","CREATE TABLE log (persona TEXT NOT NULL, seq BIGINT NOT NULL, ts TEXT NOT NULL, stream TEXT NOT NULL, kind TEXT NOT NULL, body TEXT NOT NULL) WITH (storage_mode='strict_append', partition_key='persona', order_key='seq')");
t("sa gen","CREATE TABLE logg (persona TEXT NOT NULL, seq BIGINT NOT NULL, body TEXT NOT NULL) WITH (storage_mode='strict_append', partition_key='persona', order_key='seq', generated_order='commit_sequence')");
for (let i=1;i<=100;i++) d.querySQL("INSERT INTO log (persona,seq,ts,stream,kind,body) VALUES ($1,$2,$3,$4,$5,$6)",["main",i,"t","channel","k","b"+i]);
t("sa dup","INSERT INTO log (persona,seq,ts,stream,kind,body) VALUES ($1,$2,$3,$4,$5,$6)",["main",5,"t","channel","k","dup"]);
t("sa back","INSERT INTO log (persona,seq,ts,stream,kind,body) VALUES ($1,$2,$3,$4,$5,$6)",["main",100,"t","channel","k","dup"]);
t("sa read","SELECT seq FROM log WHERE persona=$1 AND seq > $2 ORDER BY seq ASC LIMIT 3",["main",50]);
t("sa desc","SELECT seq FROM log WHERE persona=$1 ORDER BY seq DESC LIMIT 3",["main"]);
t("sa filter","SELECT seq FROM log WHERE persona=$1 AND kind=$2 ORDER BY seq ASC LIMIT 3",["main","k"]);
t("sa max","SELECT max(seq) AS m FROM log WHERE persona=$1",["main"]);
t("sa delete","DELETE FROM log WHERE persona=$1",["main"]); t("sa drop","DROP TABLE logg"); t("sa fts","CREATE SEARCH INDEX sa1 ON log (body)");
t("append tables","SELECT * FROM system.append_tables LIMIT 3"); t("checkpoint","CHECKPOINT"); t("vacuum","VACUUM");
try { console.log("backup", d.backup(join(dir, "copy")).total_bytes); } catch(e:any){console.log("backup FAIL",e.message)} try { console.log("scrub", d.scrub()); } catch(e:any){console.log("scrub FAIL",e.message)}
try { console.log("export", d.export(join(dir, "dump"))); } catch(e:any){console.log("export FAIL",e.message)}
const p2 = Bun.spawnSync([process.execPath,"-e",`import {loadHawDB} from "@nowledge/hawdb-bun"; const l=loadHawDB(process.env.HAWDB_LIB||undefined); for (const o of [{},{readOnly:true}]) try{ const x=l.open(process.env.DB,o); console.log("second open ok",JSON.stringify(o)); x.close()}catch(e){console.log("second open",JSON.stringify(o),e.kind,e.message.slice(0,150))}`],{ cwd: import.meta.dir, env: { ...process.env, DB: path } }); console.log(p2.stdout.toString(),p2.stderr.toString().slice(0,300));
let s=performance.now(); d.close(); console.log("close",performance.now()-s); s=performance.now(); const e=lib.open(path); console.log("open",performance.now()-s); e.close();
