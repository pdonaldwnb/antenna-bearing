import { test, equal, assert } from "./harness.js";
import { VERSION, UPDATED, NOTICE_VERSION } from "../js/version.js";

test("page version matches the offline copy's version in sw.js", async () => {
  const sw = await (await fetch("../sw.js", { cache: "no-store" })).text();
  const m = sw.match(/const CACHE = "ab-v(\d+)"/);
  assert(m, "CACHE line found in sw.js");
  equal(Number(m[1]), VERSION, "sw.js CACHE number");
  assert(sw.includes('"js/version.js"'), "version.js is kept offline");
});

test("updated date and notice version are sensible", () => {
  assert(/^\d{4}-\d{2}-\d{2}$/.test(UPDATED), `date ${UPDATED}`);
  assert(Number.isInteger(NOTICE_VERSION) && NOTICE_VERSION >= 1, "notice version");
});
