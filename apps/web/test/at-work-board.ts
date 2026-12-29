// packages/protocol/fixtures/at-work.json made real for one language: "-N" is N minutes ago, "+N" ahead,
// and { en, zh } is the text in that language. The Mac's at_work_d1234_test.go reads the same file.
export const stamped = <T,>(raw: T, lang: "zh" | "en"): any =>
  JSON.parse(JSON.stringify(raw), (_, v) => {
    if (typeof v === "string" && /^[+-]\d+$/.test(v)) return new Date(Date.now() + Number(v) * 60_000).toISOString();
    if (v && typeof v === "object" && Object.keys(v).sort().join() === "en,zh") return v[lang];
    return v;
  });
