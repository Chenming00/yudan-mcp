// Node.js 20+ · node test/smoke.mjs · 从环境变量 YUDAN_MCP_TOKEN 读取凭据
const endpoint = "https://bmrkjsomdbypqoaidsck.supabase.co/functions/v1/yudan-mcp";
const version = "2025-11-25";
const token = process.env.YUDAN_MCP_TOKEN;
const queries = ["get_stock", "list_low_stock", "list_expiring", "list_shopping", "list_wardrobe"];
let id = 0;
let step = "YUDAN_MCP_TOKEN";
let status;

function check(ok) {
  if (!ok) throw new Error();
  console.log("PASS", step, status);
}

async function send(label, method, params, expected = 200) {
  step = label;
  status = "HTTP —";
  const headers = {
    Accept: "application/json, text/event-stream",
    "Content-Type": "application/json",
  };
  if (expected !== 401) headers.Authorization = `Bearer ${token}`;
  if (method !== "initialize") headers["MCP-Protocol-Version"] = version;
  const request = { jsonrpc: "2.0", method, params };
  if (!method.startsWith("notifications/")) request.id = ++id;
  const res = await fetch(endpoint, {
    method: "POST", headers, body: JSON.stringify(request),
    redirect: "error", signal: AbortSignal.timeout(20_000),
  });
  status = `HTTP ${res.status}`;
  if (res.status !== expected) throw new Error();
  if (expected !== 200) {
    await res.body?.cancel();
    return true;
  }
  if (!/^application\/json\b/i.test(res.headers.get("content-type") ?? "")) throw new Error();
  const reply = await res.json();
  if (reply.jsonrpc !== "2.0" || reply.id !== request.id) throw new Error();
  return reply;
}

async function call(name, args = {}) {
  const { result, error } = await send(name, "tools/call", { name, arguments: args });
  if (error || result.isError || result.content[0].type !== "text") throw new Error();
  return JSON.parse(result.content[0].text);
}

try {
  if (!token?.trim()) throw new Error();
  const init = {
    protocolVersion: version, capabilities: {},
    clientInfo: { name: "yudan-smoke", version: "1.0.0" },
  };
  check(await send("anonymous", "initialize", init, 401));
  const { result } = await send("initialize", "initialize", init);
  check(result.protocolVersion === version && result.capabilities.tools);
  check(await send("notifications/initialized", "notifications/initialized", {}, 202));
  const { tools } = (await send("tools/list", "tools/list", {})).result;
  const names = ["check_connection", ...queries];
  check(tools.length === names.length && names.every(name =>
    tools.some(tool => tool.name === name && tool.annotations?.readOnlyHint === true)));
  check((await call("check_connection")).readOnly === true);
  for (const name of queries) {
    const { items } = await call(name, { limit: 1 });
    check(Array.isArray(items) && items.length <= 1);
  }
  const denial = await send("reject execute_sql", "tools/call", {
    name: "execute_sql", arguments: { sql: "SELECT 1" },
  });
  check(!!denial.error || denial.result?.isError === true);
} catch {
  // 错误对象和服务端响应可能包含私有数据，禁止输出。
  console.error("FAIL", step, status ?? "missing");
  process.exitCode = 1;
}
