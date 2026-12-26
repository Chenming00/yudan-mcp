# 鱼蛋 MCP

让支持 MCP 的助手只读查询鱼蛋物品库。可以查库存、低库存、临期批次、待收货和衣柜。GitHub Pages 只放接入教程，不收集令牌，也不查询数据库。

[打开图文指南](https://chenming00.github.io/yudan-mcp/) · [复制配置模板](./mcp.example.json) · [查看查询实现](./supabase/functions/yudan-mcp/database.ts)

## 在 Muse 或其他客户端接入

先确认当前客户端是否支持自定义远程 MCP 和请求头。不同版本的连接器入口可能不同。没有这些选项时可参考下面的本地方案。

1. 新建自定义 MCP 服务，填入下表的名称、传输方式和地址。不要填 GitHub Pages 网址。
2. 在客户端的**私密凭据设置**中填写专用令牌。有独立 Bearer Token 输入框时仅填令牌本身。使用自定义请求头时，名称填 `Authorization`，值填 `Bearer ` 加上令牌，二者之间留一个空格。两种方式选一种。
3. 保存并重新加载工具。在助手中发送「只调用鱼蛋 MCP 的 check_connection，告诉我是否连接成功、是否只读，不读取物品明细。」成功时返回 `{"readOnly":true,"connected":true}`，并可看到下方六个工具。

| 设置项 | 填写内容 |
| --- | --- |
| 服务名称 | `yudan-mcp` |
| 传输方式 | Streamable HTTP |
| 服务器 URL | `https://bmrkjsomdbypqoaidsck.supabase.co/functions/v1/yudan-mcp` |
| 身份验证 | Bearer Token，使用管理员私下提供的专用令牌 |

管理员提供的 `yudan-mcp.private.json` 已含完整 URL 和请求头。支持 `mcpServers` 配置的客户端可在本机合并其中的 `yudan-mcp` 条目。公开的 [JSON 示例](./mcp.example.json) 只含占位符。**不要将私密文件上传到 GitHub、发给聊天机器人或把令牌放进 URL。** 无需提供数据库密码或 Supabase 管理密钥。

## 可以怎样问

| 工具 | 示例 | 范围 |
| --- | --- | --- |
| `check_connection` | 检查鱼蛋 MCP 能否只读连接。 | 仅检查事务和表访问 |
| `get_stock` | 家里还有多少湿巾？按规格和单位分开列。 | 在用物品，汇总 ACTIVE 批次的正余量。账面库存可能包含已过期物品 |
| `list_low_stock` | 哪些物品低于最低库存？分别还差多少？ | 严格低于设定值，含零库存 |
| `list_expiring` | 接下来 14 天哪些批次到期？按日期排序。 | 包含今天和第 14 天，仅计有余量、到期日明确的有效批次，使用北京时间 |
| `list_shopping` | 有哪些东西还没收齐？ | 排除已取消项，列出未收数量 |
| `list_wardrobe` | 目前衣柜里有哪些外套？按尺码汇总。 | 排除已删除项，不返回图片或备注 |

五个业务工具接受可选的 `keyword`（单个连续关键词，最长 64 个字符）、`limit`（默认 20，最多 50）、`offset`（从 0 开始）。下一页传入结果的 `nextOffset`，为 `null` 时结束。`list_expiring` 另接受 `days`（0–365，默认 30）。`check_connection` 不需要参数。

## 仅支持本地 stdio 时

客户端须能在本机启动 Node.js 20+。下载仓库后，无需安装依赖，在本机 MCP 配置中合并以下条目，替换两个绝对路径。脚本只向上面的固定 HTTPS 地址发送请求，凭据从本机文件中读取。

```json
{
  "mcpServers": {
    "yudan-mcp": {
      "command": "node",
      "args": ["/绝对路径/yudan-mcp/scripts/stdio.mjs"],
      "env": { "YUDAN_MCP_CONFIG": "/私密目录/yudan-mcp.private.json" }
    }
  }
}
```

如果客户端只有预置连接器，也不支持本地命令，需要先获得自定义 MCP 支持。请勿将私密配置粘贴进聊天框。

## 排查连接

- **401** 代表缺少令牌或令牌不匹配。核对令牌是否已轮换，避免重复写两次 `Bearer`。
- **403** 时检查是否由未授权网页发起。请使用 MCP 客户端连接。
- **405 或 406** 时核对传输方式。服务使用 Streamable HTTP 的 POST 请求，接受 JSON 响应，不提供独立 SSE 订阅或网页查询。
- **查询为空** 时先用 `check_connection` 排查连接，再试一个更短的关键词。没有记录与连接失败是两种情况。

## 管理员与开发者

代码运行在 Supabase Edge Functions，站点由 GitHub Pages 的 `main` 根目录构建。这里没有数据库迁移。查询依赖既有的 `products`、`inventory_batches`、`shopping_items` 和 `wardrobe_items` 四张表。

- 仅允许固定工具和绑定参数。每次执行都开启 PostgreSQL 只读事务并检查 `transaction_read_only`，查询超时 4 秒。无任意 SQL、写入、订单号、金额、备注或图片接口。
- 服务使用部署环境的数据库连接，权限范围由固定查询及只读事务约束。它使用共享只读令牌，持有者可以读取这五类信息，**没有按家庭成员分隔数据**。只向可信客户端发放。令牌不会自动过期，遗失时及时轮换。
- 网关 JWT 校验由函数内的专用 Bearer 验证替代。仓库只包含空的部署摘要，未配置时拒绝访问。部署可注入摘要，也可设置优先级更高的 `YUDAN_TOKEN_SHA256` 环境变量。服务端只需保存摘要。

### 运行测试

```sh
deno task check
deno task test
```

离线测试使用模拟数据。要验证实际服务，可通过本机凭据管理器安全地设置 `YUDAN_MCP_TOKEN` 后运行 `node test/smoke.mjs`。测试访问固定的线上端点，每类最多读取一条，终端只打印检查结果。

### 维护和轮换

以下命令供管理员使用，普通接入无需执行。需要 Node.js 20+、Deno 2 和已登录的 Supabase CLI。先在仓库根目录运行，生成的私密文件保存在仓库外。请勿覆盖已有的私密文件。

```sh
REPO="$PWD"
PROJECT_REF="bmrkjsomdbypqoaidsck"
PRIVATE_DIR="$(mktemp -d)"
(cd "$PRIVATE_DIR" && node "$REPO/scripts/issue-token.mjs" "$PROJECT_REF")
supabase secrets set --project-ref "$PROJECT_REF" --env-file "$PRIVATE_DIR/yudan-mcp.secret"
```

安全保存新生成的 `yudan-mcp.private.json`，更新客户端并验证旧令牌失效。重新部署时，在已配置摘要的情况下从仓库根目录执行 `supabase functions deploy yudan-mcp --project-ref "$PROJECT_REF"`。如曾在部署时注入旧摘要，轮换后也应重新部署仓库版本，避免移除环境变量时回退到旧摘要。

[Supabase Edge Functions](https://supabase.com/docs/guides/functions/connect-to-postgres) · [MCP Streamable HTTP 规范](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports)
