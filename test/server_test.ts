import assert from "node:assert/strict";
import { handler } from "../supabase/functions/yudan-mcp/server.ts";
import { type Filter, type Run, tools } from "../supabase/functions/yudan-mcp/database.ts";

const token = "yd_" + "X".repeat(43);
const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)))
  .toHex();
const headers = {
  "content-type": "application/json",
  accept: "application/json, text/event-stream",
  authorization: "Bearer " + token,
};
const requests: { name: string; args: Filter }[] = [];
const run: Run = (name, args) => {
  requests.push({ name, args });
  return Promise.resolve(
    name === "check_connection" ? { readOnly: true } : { items: [], nextOffset: null },
  );
};
const serve = handler(run, hash);
function request(method: string, params: object, extra = {}, path = "") {
  return new Request("https://example.org/mcp" + path, {
    method: "POST",
    headers: { ...headers, ...extra },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
}
async function rpc(method: string, params: object) {
  const res = await serve(request(method, params));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), "no-store");
  return res.json();
}
Deno.test("access fails closed, including missing configuration, cross-origin web calls and URL credentials", async () => {
  assert.equal((await handler(run, "")(request("tools/list", {}))).status, 401);
  for (const value of ["", "Basic test", "Bearer " + token.replace("X", "Y")]) {
    assert.equal((await serve(request("tools/list", {}, { authorization: value }))).status, 401);
  }
  assert.equal((await serve(request("tools/list", {}, { origin: "https://example.com" }))).status, 403);
  assert.equal((await serve(request("tools/list", {}, {}, "?token=test"))).status, 400);
  assert.equal((await serve(new Request("https://example.org/mcp", { headers }))).status, 405);
  assert.equal((await serve(request("tools/call", { padding: "a".repeat(17000) }))).status, 413);
});
Deno.test("stateless MCP handshake and six read-only tools", async () => {
  const { result } = await rpc("initialize", {
    protocolVersion: "2025-11-25",
    capabilities: {},
    clientInfo: { name: "test", version: "1" },
  });
  assert.equal(result.serverInfo.name, "yudan-mcp");
  const list = (await rpc("tools/list", {})).result.tools;
  assert.deepEqual(list.map((t: { name: string }) => t.name).sort(), [...tools].sort());
  for (const t of list) {
    assert.equal(t.annotations.readOnlyHint, true);
    assert.equal(t.annotations.destructiveHint, false);
    assert.equal(t.inputSchema.additionalProperties, false);
  }
  const { result: check } = await rpc("tools/call", { name: "check_connection", arguments: {} });
  assert.equal(check.structuredContent.readOnly, true);
});
Deno.test("reject unknown tools, SQL parameters, extra inputs and invalid limits before calling the database", async () => {
  requests.length = 0;
  for (const name of ["execute_sql", "delete_item", "insert", "apply_migration", "__proto__"]) {
    const x = await rpc("tools/call", { name, arguments: {} });
    assert.ok(x.error || x.result.isError);
  }
  for (
    const args of [
      { limit: 0 },
      { limit: 51 },
      { offset: -1 },
      { limit: 1.5 },
      { days: 366 },
      { keyword: " " },
      { keyword: "a".repeat(65) },
      { sql: "select 1" },
      { keyword: "a\0" },
    ]
  ) {
    const x = await rpc("tools/call", { name: "list_expiring", arguments: args });
    assert.ok(x.error || x.result.isError);
  }
  assert.equal(requests.length, 0);
});
Deno.test("constrain results and treat unusual input as a literal search term", async () => {
  requests.length = 0;
  for (const name of tools.slice(1)) {
    const keyword = "小鱼'_%";
    await rpc("tools/call", { name, arguments: { keyword } });
    const call = requests.at(-1)!;
    assert.equal(call.name, name);
    assert.equal(call.args.limit, 20);
    assert.equal(call.args.offset, 0);
    assert.equal(call.args.keyword, keyword);
    if (name === "list_expiring") assert.equal(call.args.days, 30);
  }
});
Deno.test("never pass database errors or credentials through the response", async () => {
  const fail = handler(() => {
    throw new Error("private_credential_example");
  }, hash);
  const reply = await fail(request("tools/call", { name: "get_stock", arguments: {} }));
  const value = await reply.json();
  assert.equal(value.result.isError, true);
  assert.ok(!JSON.stringify(value).includes("private_credential_example"));
});
