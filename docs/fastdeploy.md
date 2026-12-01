> 历史文档：Node 时代的实现和验收记录。旧实现与脚本已移除，源码仅保留在 Git 历史中。当前结构、认证政策与启动方式以 [README](../README.md) 和 [Go 迁移说明](go-migration.md) 为准。

# FastResearch 服务器部署

`.github/workflows/tag-ci.yml` 在 main、PR 和版本标签上验证并构建；只有推送 `v*` 标签会通过 FastDeploy 部署到 `fastrd`。普通提交的 commit message 包含 `v` 不会触发部署。手动运行验证 workflow 也不会直接部署。

普通运行参数直接写在该 workflow 的 `runtime-env`，使用字面 `KEY=value`，不要加 shell 引号。敏感值用该文件 `runtime-secrets` 中的同名仓库 Secrets，使用 `toJSON` 保留特殊字符。SSH 五项来自 FastR-D 组织的 `FASTRD_SSH_*` Secrets；请勿把凭证写入 YAML 或构建产物。

构建 job 上传同一次运行的 `release.tar.gz` 和 `manifest.json`。FastDeploy 和打包器均固定到完整提交 `9a2c51dcd63f47a0e6c8f6bb07bd22ea589abbd2`，服务器不拉源码或重新安装依赖。代码相对路径由 [FastDeploy 应用配置](https://github.com/FastR-D/FastDeploy/blob/9a2c51dcd63f47a0e6c8f6bb07bd22ea589abbd2/config/apps.json) 注入，业务数据使用其中记录的原持久化路径。

发布示例（版本号每次必须唯一）：

```bash
git tag v2026.11.11.1
git push origin v2026.11.11.1
```

生产 Environment 仅允许 `v*` 标签和 main 上的手动回滚。切换后自动检查就绪，失败恢复旧代码和运行配置；数据库不会随代码回滚。需要回滚时，在 main 手动执行 `.github/workflows/rollback.yml`，输入部署日志中的准确当前 release ID；若当前版本已变化则拒绝执行。

适配 main 提交不会重启当前业务。首个生产标签仍需验证登录、集成功能及数据兼容性。完整运行时、共享目录、旧服务接管和检查限制见 [FastDeploy README](https://github.com/FastR-D/FastDeploy#readme)。

独立预览域名由本服务按精确 Host 转发到固定 loopback 服务：cas、task、read、write、news、figure、fastlabs。`research.fastrd.io` 跳转主站；`insight.fastrd.io` 说明飞书机器人入口。`labs.fastrd.io` 保留原站。Figure 和 FastLabs 的本机 Agent 接口仅在管理员 Basic 登录且 Origin 校验后通过预览网关访问，凭据沿用 FastResearch 管理员，网关不向上游转发 Basic 凭据。

`ui.fastrd.io` 跳转到 https://fastr-d.github.io/FastUI/，FastUI 文档由 GitHub Pages 托管，服务器不运行 FastUI 服务。

## 部署记录

管理员在工作台侧栏打开「部署记录」，可按项目查看最近 50 条 FastDeploy 记录、当前上线版本和 GitHub Actions 链接。FastResearch 从本机读取常规应用的记录，并通过 `FASTRESEARCH_AGENTHOST_STATUS_URL` 读取 `fastrd-agenthost` 上 AgentHost 和 FastHarness 的记录。远端临时不可用时，页面标记缓存记录并继续显示本机项目。AgentHost 和 FastHarness 的健康检查使用 `agenthost.fastrd.io` 上的独立路径。

状态页的健康结果由用户浏览器直接读取。各产品域名提供 `GET /healthz`，FastHarness 使用 `https://agenthost.fastrd.io/_fastdeploy/health/fastharness`。这些端点允许无凭据的跨域 GET，就绪返回 HTTP 200 和 `{"ok":true}`，未就绪返回 HTTP 503 和 `{"ok":false}`。FastInsight 检查飞书机器人进程是否存活。
