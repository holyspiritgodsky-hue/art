import test from "node:test";
import assert from "node:assert/strict";
import { applyEdits, handle } from "./ai-worker.mjs";

test("edits must match uniquely and preserve CRLF", () => {
  assert.equal(applyEdits("a\r\nb\r\n", [{ before: "a\nb", after: "a\nc" }]), "a\r\nc\r\n");
  assert.throws(() => applyEdits("same same", [{ before: "same", after: "new" }]), /唯一匹配/);
  assert.throws(() => applyEdits("abcdef", [
    { before: "abc", after: "x" }, { before: "bcd", after: "y" }
  ]), /重叠/);
});

test("only three authenticated generations are admitted per day", async () => {
  const days = new Map();
  const env = {
    FRONTEND_ORIGIN: "https://game.example",
    ACCESS_CODE: "test-code",
    DEEPSEEK_API_KEY: "test-key",
    DB: { prepare: () => ({ bind: day => ({ first: async () => {
      const count = days.get(day) || 0;
      if (count >= 3) return null;
      days.set(day, count + 1);
      return { calls: count + 1 };
    } }) }) }
  };
  const makeRequest = (code = "test-code") => new Request("https://worker.example/generate", {
    method: "POST",
    headers: { Origin: env.FRONTEND_ORIGIN, "X-Access-Code": code, "Content-Type": "application/json" },
    body: JSON.stringify({ request: "修改", source: "const n = 1;" })
  });
  let calls = 0;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    calls++;
    return Response.json({ choices: [{ message: { content: JSON.stringify({
      summary: "修改成功", edits: [{ before: "const n = 1;", after: "const n = 2;" }]
    }) } }] });
  };
  try {
    assert.equal((await handle(makeRequest("wrong"), env)).status, 403);
    const responses = await Promise.all(Array.from({ length: 4 }, () => handle(makeRequest(), env)));
    assert.deepEqual(responses.map(response => response.status).sort(), [200, 200, 200, 429]);
    const successful = responses.find(response => response.status === 200);
    assert.equal((await successful.json()).source, "const n = 2;");
    assert.equal(calls, 3);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("a failed provider call still uses the daily allowance", async () => {
  let used = 0;
  const env = {
    FRONTEND_ORIGIN: "https://game.example", ACCESS_CODE: "code", DEEPSEEK_API_KEY: "key",
    DB: { prepare: () => ({ bind: () => ({ first: async () => {
      if (used >= 3) return null;
      used++;
      return { calls: used };
    } }) }) }
  };
  const makeRequest = () => new Request("https://worker.example/generate", {
    method: "POST",
    headers: { Origin: env.FRONTEND_ORIGIN, "X-Access-Code": "code" },
    body: JSON.stringify({ request: "修改", source: "const n = 1;" })
  });
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(null, { status: 500 });
  try {
    assert.equal((await handle(makeRequest(), env)).status, 502);
    assert.equal((await handle(makeRequest(), env)).status, 502);
    assert.equal((await handle(makeRequest(), env)).status, 502);
    assert.equal((await handle(makeRequest(), env)).status, 429);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
