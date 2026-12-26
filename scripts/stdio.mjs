// For local MCP clients without custom HTTP headers. Node.js 20+, no dependencies.
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline";

const endpoint = "https://bmrkjsomdbypqoaidsck.supabase.co/functions/v1/yudan-mcp";
function getAuth() {
  const file = process.env.YUDAN_MCP_CONFIG;
  if (!file) return "Bearer " + (process.env.YUDAN_MCP_TOKEN ?? "");
  const { mcpServers } = JSON.parse(readFileSync(file, "utf8"));
  const config = mcpServers?.["yudan-mcp"];
  if (config?.url !== endpoint) throw new Error();
  return config.headers.Authorization;
}
let authorization;
try {
  authorization = getAuth();
  if (!/^Bearer yd_[a-zA-Z0-9_-]{43}$/.test(authorization)) throw new Error();
} catch {
  console.error("请通过 YUDAN_MCP_CONFIG 指定本机私密 JSON 的绝对路径，或设置 YUDAN_MCP_TOKEN。");
  process.exit(1);
}

let protocol;
const write = (value) => console.log(JSON.stringify(value));
for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  if (!line.trim()) continue;
  let message;
  try {
    message = JSON.parse(line);
  } catch {
    write({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "无效的 JSON" } });
    continue;
  }
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        authorization,
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        ...(protocol ? { "MCP-Protocol-Version": protocol } : {}),
      },
      redirect: "error",
      body: line,
      signal: AbortSignal.timeout(25000),
    });
    if (response.status === 202) continue;
    if (!response.ok) throw new Error();
    const reply = await response.json();
    if (message.method === "initialize") protocol = reply.result?.protocolVersion;
    write(reply);
  } catch {
    if (message?.id != null) write({
      jsonrpc: "2.0", id: message.id,
      error: { code: -32000, message: "连接鱼蛋 MCP 失败，请检查网络和只读令牌。" },
    });
  }
}
