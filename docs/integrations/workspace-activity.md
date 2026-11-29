# 子应用个人动态

工作台按当前已认证账号读取 `GET /api/workspace/apps/{id}/activity`，其中 `id` 来自应用目录声明的 `activity` 能力，包括 `fast-ppt`、`fast-figure`。前端不能指定收件人。CAS 登录使用会话 subject；Key 登录仅使用已存在且经中心确认的 Research 绑定，没有绑定时提示使用关联 CAS 账号。不会按邮箱、姓名匹配账号。

| 应用 | 指标 | 动态 |
| --- | --- | --- |
| Read | 所属工作区未归档论文、报告版本、笔记、本人待处理任务 | 最近入库论文、生成报告、笔记更新、失败或待处理任务 |
| News | 本人未读订阅、已收录论文、研究简报 | 本人未读订阅、按日期排序的新收录论文、最新简报 |
| Write | 本人未读评论、未读提及、实际参与项目 | 当前仍有文件读取权限的评论/提及、最近项目更新 |
| PPT | 可访问的未归档演示文稿、团队与协作项目、云端快照 | 最近更新的可访问演示文稿 |
| Figure | 可访问的未归档科研图件、团队与协作项目、云端快照 | 最近更新的可访问图件 |

News 的语料收录数不是个人未读论文数；Read 的入库时间不是阅读记录。Write 不因平台管理员身份枚举其他人的项目。每次读取最多八个指标、八条动态，不返回正文、笔记内容、评论内容、邮箱、凭证；不改变已读状态、不创建账号。

## 子应用接口

Read、News、Write、Task、PPT、Figure 后端均提供 `POST /api/integrations/fastresearch/workspace`，请求 JSON 仅接受 `{"subject":"CAS subject"}`。仅供服务端调用。需要 FastCAS 签名服务 access token，`sub=client_id=fastresearch`、`service=true`、scope `workspace:read`、aud 包含接收应用配置的 CAS client ID。接收端还会进行中心 introspection。Read、News、Write、Task 校验本地/中心绑定；PPT、Figure 按已配置 issuer 与 subject 查询产品账号，检查账号启用状态，并按项目所有权、显式协作者和团队角色过滤项目；站点管理员身份不额外授予个人摘要中的项目访问权。

成功响应示例：

```json
{"schemaVersion":"fastresearch.workspace.v1","appId":"fast-write","accountState":"active","updatedAt":"2026-11-12T00:00:00Z","metrics":[{"id":"comments","label":"未读评论","value":2}],"items":[{"id":"notification-id","kind":"comment","title":"论文讨论有更新","description":"项目有新评论","path":"/projects/project-id","occurredAt":"2026-11-12T00:00:00Z"}]}
```

`missing` 表示没有此 issuer/client/subject 绑定，`inactive` 表示账号或绑定已停用，均不含指标和动态。验证失败返回 401/403，中心或数据源不可用返回 503。Research 聚合层将故障显示为 `unavailable`，不显示注册按钮；只有确实 `missing` 才展示注册/开通入口。应用没有配置服务身份时为 `not_configured`，Key 无映射时为 `requires_cas`。

子应用只返回以 `/` 开头的相对链接；Research 校验协议和大小后转为配置的应用公开地址，浏览器不会收到服务令牌。聚合及子应用响应均禁止缓存。工作台仅拉取当前选中应用，页面可见时每分钟刷新，切换账号或应用会取消旧请求。

## 部署配置

Research 使用 `FASTNEWS_URL`、`FASTREAD_URL`、`FASTWRITE_URL` 访问后端；`FASTNEWS_PUBLIC_URL`、`FASTREAD_PUBLIC_URL`、`FASTWRITE_PUBLIC_URL` 配置浏览器入口，内外地址可不同。可选 `FASTNEWS_REGISTER_URL`、`FASTREAD_REGISTER_URL`、`FASTWRITE_REGISTER_URL` 覆盖开通入口。Read 默认 `/?auth=register`、News 默认 `/login?mode=register`，保留邀请码要求；Write 默认通过 FastCAS 登录开通，遵守 Write 自身策略。Research 不提供自行注册。

独立配置服务凭证（需三项同时填写）：

```dotenv
FASTRESEARCH_WORKSPACE_SERVICE_ISSUER=https://cas.fastrd.io
FASTRESEARCH_WORKSPACE_SERVICE_CLIENT_ID=fastresearch
FASTRESEARCH_WORKSPACE_SERVICE_CLIENT_SECRET=<通过部署 secret 注入>
FASTRESEARCH_WORKSPACE_SERVICE_ALLOW_LOOPBACK_HTTP=false
```

未配置时复用已配置的 Write、其次 Task 的 OAuth 服务身份；请求失败不回退个人 Key 或共享 API Key。专用凭证仍须属于 `fastresearch`。

PPT、Figure 分别使用 `FASTPPT_URL`、`FASTFIGURE_URL` 访问服务，未设置时使用 `FASTPPT_PUBLIC_URL`、`FASTFIGURE_PUBLIC_URL`。浏览器入口应为 `https://ppt.fastrd.io`、`https://figure.fastrd.io`；两者均可复用上述服务身份，无须额外创建服务账号。

## FastCAS 权限

由中心管理员在“应用权限”中修改服务身份 `fastresearch` 的 capabilities，保留已有 scope 和 resources，新增 scope `workspace:read`，新增资源受众 **子应用实际配置的 CAS client ID**（当前为 `fastread`、`news`、`fastwrite`、`fasttask`、`fastppt`、`fastfigure`；Task 还需满足其 `FASTCAS_SERVICE_AUDIENCE` 配置）。不要写成 `*-api`：接收应用的 introspection 要求自身 client ID 在令牌 aud 中。服务身份仍只允许 `client_credentials`，不可增加交互登录权限。

对应 API 为 `POST /api/v1/admin/applications/fastresearch/capabilities`，要求近期 MFA、同源与 CSRF。请求字段是 `grant_types`、`scopes`、`resources`，应提交原值与新增值的并集。不要重新登记或轮换现有客户端来覆盖权限。部署代码不会自动扩大中心授权，也不含中心数据库或管理员凭证。

完成授权后，以服务身份请求 `/oauth/token` 的 `workspace:read` scope，逐个调用各应用摘要端点：已有绑定返回 active，未绑定返回 missing，撤销服务令牌返回 401/403。再在实际工作台检查各应用个人动态面板。缺少中心权限时，工作台会明确显示不可用，不伪造动态。

Research 会缓存服务 access token，新增受众不会改变已经签发的令牌。授权更新后应等待令牌刷新，或在维护操作中重启 `systemctl --user restart fastresearch.service` 并检查 `/api/health`，再验证工作台；只刷新浏览器不足以清除服务端令牌缓存。

## 发布验收与排障

- 核对 FastDeploy `current` 指向的实际 release，而非只检查 main 分支 CI 成功。未激活的新版本不会提供团队界面或新的摘要接口。
- 使用新的 `workspace:read` 服务令牌，对已知未开通 subject 请求摘要，应返回 HTTP 200 / `missing`；已开通账号应返回 `active` 与真实指标。不要用无鉴权的健康检查代替此项。
- `401 个人摘要服务凭证无效` 时检查令牌受众是否包含 `fastppt` / `fastfigure`，以及 scope、调用方和中心 active 状态。旧 PPT 版本可能将未实现的摘要路由交给浏览器 CSRF 校验，返回 `403 跨站请求被拒绝`；应先检查运行版本，不能通过放宽 CSRF 解决。
- 若 CI 在 `download_artifact` 失败，确认后续发布使用支持增量传输及下载失败回退的 FastDeploy 版本，并等待 `activate` 和健康检查成功后，再核验团队入口与动态面板。

### 2026-11-29 线上修复验收

- FastCAS 服务身份 `fastresearch` 保留原 grants/scopes/resources，补充 `fastppt`、`fastfigure` 受众；通过核心 capabilities 更新方法记录审计，随后重启 Research 刷新缓存令牌。
- FastPPT 从 `v2026.11.29-deploy.2` 激活到 `v2026.11.29-deploy.10` / `1d28b2e3951182a8b86d5a7ad84a7ed07205595b`。[发布运行](https://github.com/FastR-D/FastPPT/actions/runs/46254060386) 的第二次部署尝试成功，沿用第一次已通过类型检查、Lint、单元测试、Go 测试及浏览器预览测试的产物。
- 清理从未激活的失败发布 `.3`；对旧版与当前版的相同依赖校验内容和权限后做硬链接去重，保留完整回滚目录。首次增量扫描遗漏 `.pnpm`，已在服务器补齐内容寻址缓存后重试；FastDeploy 补丁及包含该场景的 21 项回归测试通过；后续统计修复发布时已提交为 `840de545d22bc59baec714b463c072c4f33bea3c`，PPT/Figure 的 `FASTDEPLOY_REF` 已更新到该固定版本。
- 两个线上 HTTPS 摘要接口对未开通身份返回 `200 / missing`，对已开通验收账号返回 `200 / active`，分别包含 1 个演示文稿和 2 个图件。真实浏览器中的 Research 两个面板均已显示对应指标与项目链接；PPT 管理台已显示「团队与协作」及「创建团队」。此次没有创建测试团队。

## 通用任务能力

`GET /api/workspace/apps` 的每项含 `capabilities`，动态应用声明 `activity`，提供今日计划的应用再声明 `tasks`。工作台按能力选择应用，不维护 FastTask 专用读取、创建或票据登录接口。任务详情也从同一个 `/api/workspace/apps/{id}/activity` 响应取得。

统一摘要协议保持 `fastresearch.workspace.v1`，活动应用可附加通用 `tasks` 字段：

```json
{"schemaVersion":"fastresearch.workspace.v1","appId":"fast-task","accountState":"active","metrics":[{"id":"total","label":"今日任务","value":1}],"items":[],"tasks":{"received":true,"date":"2026-11-13","timezone":"Asia/Shanghai","items":[{"id":"task-1","title":"阅读证据","status":"planned","minimumAction":"打开摘要","targetMinutes":20}],"progress":{"total":1,"completed":0,"inProgress":0,"planned":1,"skipped":0}}}
```

摘要只接受当前登录会话的已验证 CAS subject；浏览器传入的 subject、user_id 或 receiver_ref 均不能选择他人账号。接收端必须通过服务 JWT、中心 introspection 与当前本地/中心 CAS 绑定版本验证。未关联返回 `missing`，失效返回 `inactive`，故障返回错误，不能伪装成空任务。非 active 响应中的指标、动态和任务会被 Research 清除。单次最多八个指标、八条动态、五十条任务，进度总数必须一致。

FastTask 本次配套实现与其他应用相同的 `/api/integrations/fastresearch/workspace`，以 CAS 绑定读取真实今日计划，完全不依赖旧 `fastresearch_accounts` 映射。部署时需同步发布 FastTask，并在中心已授权服务身份上保留原权限、增加 `workspace:read` 和 Task 实际 client ID / 服务 audience；不自动扩大权限或回退共享 Key。旧 Task 接收端的历史 today 接口仅留给其旧调用方，Research 已不使用。

服务身份按 `<应用前缀>_SERVICE_*` 配置（例如 `FASTTASK_SERVICE_*`），未单独设置时复用 `FASTRESEARCH_WORKSPACE_SERVICE_*`，其次已有 Write/其他应用服务身份；显式设置 `<应用前缀>_SERVICE_ENABLED=false` 则关闭该联动。请求被拒绝时不换身份重试。服务地址优先 `<前缀>_URL`，其次 `<前缀>_PUBLIC_URL` 和应用目录公开地址。少数应用可用 `<前缀>_WORKSPACE_PATH` 覆盖已登记的相对摘要路径，默认统一路径不变。

团队 API 只复用任务摘要，不向其他成员公开文档或评论动态。请求最多处理 200 个成员，最多四个并发，总超时五秒。入口仍统一使用 `/api/workspace/apps/{id}/launch`，子应用自行完成 CAS 登录。


## 2026-11-29 活动统计修复

本轮验收范围为 Research、PPT、Figure、Write、Read、News、Task 七个现有可用应用。用户确认统计整个应用的前台活跃时长，包含首页、管理台、账户页、工作区；Labs 入口问题按用户要求暂缓，不改变现有网关或权限。

确认的原因与修复：

- PPT 上报使用未经 OAuth form 编码的 Basic 凭据，包含 `+` 等特殊字符时被 FastCAS 解码成不同的值而拒绝。统一修正 Research/PPT/Figure/News/Write 的编码，并用加号、百分号、冒号、空格回归测试。没有修改或放宽中心鉴权。
- 原采集仅挂载在工作页面、满一分钟才上报，漏掉管理台及短时访问。七个应用移到应用级入口，累计实际秒数，每 15 秒提交；失焦、隐藏、离开时提交剩余整秒；隐藏或失焦不计时，一分钟无交互后暂停，恢复交互继续。计时器长时间挂起不补算，切换账号不把旧时长归给新账号。
- Read 线上已经使用 Go 后端，原有 Python 统计代码并未运行。Go 服务补上受正常登录、CSRF 保护的接收接口，以及阅读、笔记、批注、导出和 AI 请求事件；前端使用现行 `auth/me.id` 标识。Task 补上受 Bearer 认证的接收接口及任务创建/完成事件。身份由服务端的有效 CAS 绑定解析，不信任浏览器提交的 subject。
- Research 数据中心将不足一分钟的时长显示为秒，避免有数据却显示 `0h 0m`。
- 通用采集器源代码及时间、可见性、失焦、闲置、暂停、账号切换回归测试保存在 FastCAS TypeScript SDK（`0840c1d`）。各应用携带标明来源的副本，不依赖尚未发布的新 SDK 包版本。

各项目代码提交并推送，使用原 CI 验证、打包与 FastDeploy 发布器激活：

| 应用 | 修复提交 | 发布 tag | 发布运行 |
| --- | --- | --- | --- |
| Research | `b15c9dc` | `v2026.11.29-telemetry.1` | [46258762381](https://github.com/FastR-D/FastResearch/actions/runs/46258762381) |
| PPT | `6d3d9f62` | `v2026.11.29-telemetry.1` | [46258864419](https://github.com/FastR-D/FastPPT/actions/runs/46258864419) |
| Figure | `8469353` | `v2026.11.29-telemetry.1` | [46258793122](https://github.com/FastR-D/FastFigure/actions/runs/46258793122) |
| Write | `3c9dd5a` | `v2026.11.29-telemetry.1` | [46258795924](https://github.com/FastR-D/FastWrite/actions/runs/46258795924) |
| Read | `dd964c2` | `v2026.11.29-telemetry.2` | [46258929726](https://github.com/FastR-D/FastRead/actions/runs/46258929726) |
| News | `ca2d0f0` | `v2026.11.29-telemetry.1` | [46258795961](https://github.com/FastR-D/FastNews/actions/runs/46258795961) |
| Task | `1da2d47` | `v2026.11.29-telemetry.1` | [46258799091](https://github.com/FastR-D/FastTask/actions/runs/46258799091) |

Figure/Read 的 CI 到服务器传输较慢，使用同一次已验证 CI 产物进行本地转发；校验 artifact manifest、commit SHA 和 archive SHA-256 后，在独立私有目录复用原发布请求及发布器完成激活，不在服务器重建、不修改当前发布目录。随后重试部署 job，复用当前版本的内容缓存。Read 被替代的 `.1` 及与本次 Web 修复无关的桌面/Docker 发布已取消。

20:04（Asia/Shanghai）通过实际浏览器访问，再读取中心 `/api/v1/telemetry/status` 和按 client_id 过滤的 overview，确认七个应用均已入账：Research 43 条 / 928 秒、PPT 3 条 / 45 秒、Figure 4 条 / 54 秒、Write 3 条 / 45 秒、Read 8 条 / 120 秒、News 8 条 / 114 秒、Task 7 条 / 91 秒。Research 数值包含修复前已有记录；其余应用基线为零。Figure 另观察到独立的 9 秒管理台访问记录。后台停留期间 News/Task 的计数保持不变。数值是验收时快照，会继续随真实使用增加；不回填此前未采集的历史时长。

Labs 的采集接入在确认暂缓前已经随 `82e03ab` 发布，但未改动入口和权限；实际浏览器入口仍有旧 Research 网关与 hosted CAS 配置冲突，因此不列入本轮已验收应用。
