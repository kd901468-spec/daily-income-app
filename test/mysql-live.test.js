import assert from "node:assert/strict";
import test from "node:test";

const apiAvailable = Boolean(process.env.MYSQL_DATABASE && process.env.RUN_MYSQL_TESTS === "1");

test("MySQL API returns the existing four-table ledger shape", { skip: !apiAvailable }, async () => {
  const apiUrl = process.env.LOCAL_API_URL || "http://127.0.0.1:5174";
  const origin = process.env.APP_ORIGIN || "http://localhost:5173";

  const health = await fetch(`${apiUrl}/api/health`);
  assert.equal(health.status, 200);
  assert.equal((await health.json()).connected, true);

  const foreignOrigin = await fetch(`${apiUrl}/api/ledger`, {
    headers: { Origin: "https://untrusted.example" }
  });
  assert.equal(foreignOrigin.status, 403);

  const readResponse = await fetch(`${apiUrl}/api/ledger`, { headers: { Origin: origin } });
  assert.equal(readResponse.status, 200);
  const ledger = await readResponse.json();
  assert.ok(Array.isArray(ledger.incomes));
  assert.ok(Array.isArray(ledger.expenses));
  assert.ok(Array.isArray(ledger.payments));
  assert.ok(Array.isArray(ledger.allocations));
  assert.ok(ledger.totals);
  assert.equal(typeof ledger.totals.expected, "number");
  assert.equal(typeof ledger.totals.received, "number");
  assert.equal(typeof ledger.totals.allocated, "number");
  assert.equal(typeof ledger.totals.outstanding, "number");
});
