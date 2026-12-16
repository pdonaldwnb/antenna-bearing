// Tiny test harness for running module tests in a browser page.
const results = [];

export function test(name, fn) {
  results.push({ name, fn });
}

export function assert(cond, msg = "assertion failed") {
  if (!cond) throw new Error(msg);
}

export function near(actual, expected, tol, msg = "") {
  if (typeof actual !== "number" || Math.abs(actual - expected) > tol) {
    throw new Error(`${msg} expected ${expected} ±${tol}, got ${actual}`);
  }
}

export function equal(actual, expected, msg = "") {
  if (actual !== expected) {
    throw new Error(`${msg} expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

export async function run(out) {
  let pass = 0, fail = 0;
  for (const { name, fn } of results) {
    try {
      await fn();
      pass++;
      out.insertAdjacentHTML("beforeend", `<div class="pass">PASS ${name}</div>`);
    } catch (e) {
      fail++;
      out.insertAdjacentHTML("beforeend", `<div class="fail">FAIL ${name}: ${e.message}</div>`);
    }
  }
  const summary = `${pass} passed, ${fail} failed`;
  out.insertAdjacentHTML("afterbegin", `<h2 id="summary">${summary}</h2>`);
  document.title = summary;
  return { pass, fail };
}
