# 数据中心与使用遥测

数据中心可从工作台侧栏打开，也可直接访问 `/workspace?view=analytics` 或 `/analytics`。它读取 FastCAS 的跨应用指标，不在 FastResearch 中保存使用数据副本。

## 配置与访问范围

沿用现有 `FASTRESEARCH_FASTCAS_ISSUER`、`FASTRESEARCH_FASTCAS_CLIENT_ID`、`FASTRESEARCH_FASTCAS_CLIENT_SECRET`，不需要额外凭据或 Go 依赖。现有 FastCAS 登录配置（包括 redirect URI）保持适用。

- `GET /api/analytics/overview?range=7d|30d|90d&scope=me|all&client_id=...` 要求成员登录，默认近 30 天、个人范围、全部应用。
- 仅管理员的 `scope=all` 会向 FastCAS 请求空 subject。其他请求强制使用服务端验证的本人 subject；浏览器传入的 subject 不生效。
- 缺少 CAS 身份关联的个人 Key 会话不会使用空 subject 查询全站数据。
- 未配置或服务不可达时返回 `configured: false`，前端提供重试提示。查询结果按时间范围、应用、subject 缓存 30 秒；刷新按钮也遵循此缓存。

## 上报行为

FastCAS 登录成员成功启动应用、提交工作流时分别上报 `app_launches` 和 `workflow_updates`。工作台在前台可见时每满 60 秒提交 `active_seconds`，隐藏页面停止计时，切换工作区后使用当前模块名称。无 CAS subject 的会话不会被猜测或冒用为另一身份。

`POST /api/telemetry/activity` 只接受整数 1–300 的 `active_seconds`。subject、单位和时间戳由服务端设置，应用启动与工作流更新不能通过此接口伪造。

上报采用有界内存队列：最多 1,000 条待处理事件，每批最多 100 条，首批等待 500ms 聚合。使用 HTTP Basic Auth，事件请求超时 4 秒，概览请求超时 5 秒，不跟随重定向。关闭服务时排空已有队列。此通道为尽力上报：队列溢出、进程意外退出或 FastCAS 写入失败可能丢失事件，不提供持久重试。

## 验证

```sh
npm test
npm run lint
npm run build
go test -race ./internal/telemetry ./internal/httpapi
```

浏览器回归使用确定性 API fixtures，覆盖两条入口、移动/桌面、浅色/深色、控件、权限显示、故障恢复与可见性心跳；真实认证和请求结构由 Go 测试覆盖。启动 Vite 后在另一终端运行：

```sh
npm run dev --workspace @fastrd/fastresearch-web -- --port 18789
EDGE_PATH=/opt/microsoft/msedge/msedge node scripts/analytics-browser.mjs
```

可用 `FASTRESEARCH_CHECK_URL` 修改站点地址，`EDGE_PATH` 指向 Chrome/Edge 可执行文件。截图输出到忽略版本控制的 `test-results/analytics/`。
