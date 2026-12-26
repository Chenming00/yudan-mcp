// Run outside the repository. The client file is a credential. Never commit it.
import { randomBytes, createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { sep } from "node:path";

const ref = process.argv[2];
if (!/^[a-z0-9]{20}$/.test(ref ?? "")) {
  throw new Error("请提供 Supabase 项目标识符。");
}
const repo = realpathSync(fileURLToPath(new URL("../", import.meta.url))) + sep;
if ((realpathSync(".") + sep).startsWith(repo)) {
  throw new Error("请在仓库目录外运行此脚本。");
}
const token = "yd_" + randomBytes(32).toString("base64url");
const config = { mcpServers: { "yudan-mcp": {
  type: "http", url: `https://${ref}.supabase.co/functions/v1/yudan-mcp`,
  headers: { Authorization: "Bearer " + token },
} } };
const options = { mode: 0o600, flag: "wx" };
writeFileSync("yudan-mcp.private.json", JSON.stringify(config, null, 2) + "\n", options);
const digest = createHash("sha256").update(token).digest("hex");
writeFileSync("yudan-mcp.secret", "YUDAN_TOKEN_SHA256=" + digest + "\n", options);
console.log("已生成客户端私密文件 yudan-mcp.private.json 和服务端摘要文件 yudan-mcp.secret。");
