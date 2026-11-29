# Harness 架构与五个产品的交付清单

更新日期：2026-11-29（Asia/Shanghai）。范围包括 FastPPT、FastFigure、FastWrite、FastHarness、AgentHost，以及 FastCAS、FastUI、FastDeploy、FastResearch 的必要配套工作。以实际代码、测试、提交和线上验收更新状态；原型、本地通过、推送分支、正式上线分别记录。

## 固定要求

- FastHarness 基于现有 Fastharness 仓库和 Bun 重构；支持本地执行、FastCAS 登录、AgentHost 云端执行与统一配置。
- 协议可以重构，不保留仅用于兼容历史私有协议的逻辑。
- FastPPT 主服务 Go，Bun 负责 Slidev 与 PPTX 编码；默认使用用户浏览器捕获，不依赖服务器浏览器。
- FastFigure 主服务 Go，图形生成与校验分布在浏览器和 Go，生产不能依赖旧 TypeScript 服务。
- 产品入口、登录、项目管理、管理台、管理员能力、FastCAS 和 PostgreSQL 均属于交付范围。
- 产品外围界面参照 FastWrite，使用统一 FastUI 组件与 CDN HarmonyOS Sans；工作台布局保持不变，AgentHost 保持原有风格。
- FastPPT、FastFigure 首位管理员为已确认的 FastCAS 账户「霍从儒」，按准确 sub 绑定，不根据显示名推断权限。
- 适时分批推送已验证改动；用户已追加授权将既有工作区改动、资源删除和 CI 清理一起纳入推送。保留清晰提交边界，不把代码推送当作线上验收。

## 当前基线

| 范围 | 已有实现或验证 | 发布状态 |
| --- | --- | --- |
| FastHarness | Bun 客户端/Runtime、v1 协议、SDK 1.0.1、本地与 CAS 云端连接、持久化任务事件；Runtime/SDK/真实容器及 CLI 验证 22 项通过；transport 21 项通过 | 已推送 `codex/bun-harness`；`30190b2` 的 Bun、真实容器/CLI、崩溃回收与 Linux/Windows transport 远程 CI 全通过；公共上线配额未完成 |
| AgentHost | 独立管理员 profile 管理入口、逐用户 CAS Bearer 代理、完整配置编辑及版本冲突保护，保留原界面风格；干净检出 Go/web 测试与构建通过 | 已推送 `codex/fastharness-gateway`，草稿 PR #9；Go、前端/二进制构建、Docker 远程 CI 均通过；真实链路待验收 |
| FastPPT | Go 产品服务、PG/CAS、产品外围界面、Bun 隔离渲染；用户浏览器捕获到可编辑 PPTX 下载已通过；纯前端编码原型已通过 | 完整重构及运行时验证 `2f7e0865` 已推送 `codex/product-harness-rollout`，草稿 PR #15；已合入主线文件边界修复及原 PR #14 预览并发修复。32 项类型检查、26 项 lint、841 项 Vitest、9 项 Bun SQLite 测试及真实 PostgreSQL 验证通过；远端暴露的目录返回顺序断言已修正，142 项网关测试复测通过；Bun 1.4.5 远程 CI 的测试、构建、PostgreSQL、Chromium 原生捕获和发布包上传全部通过 |
| FastFigure | Go 产品服务、浏览器生成/Go 边界校验、PG/CAS、产品外围界面与管理员流程 | `1a64671` 已推送（草稿 PR #12）；700 项测试、真实 PostgreSQL 和 Chromium 缓存隔离回归通过；[远程 CI](https://github.com/FastR-D/FastFigure/actions/runs/46218157025) 已通过，线上验收待完成 |
| FastWrite | 新 Harness SDK 适配、用户令牌传递、云端文件冲突检查、FastUI 与产品 CDN 字体 | `3bf0318` 已推送；会话族凭据加密持久化、刷新与重启恢复已实现；525 项全量测试、认证回归与浏览器 E2E 通过，远程 CI 全通过，后台授权与线上联调仍未收尾 |
| FastDeploy | Go 产品部署 profile、PPT 依赖打包与 pnpm 链接恢复 | 已推送 `codex/go-product-deploy`，最新提交 `f9d1cf2db5bac6ae659eb51e5294e13105046d16`；FastPPT 发布引用同步该提交 |
| 基础设施 | 两产品 CAS 客户端、独立 PG、私密环境、GitHub Secrets/变量、首位管理员绑定已配置；临时服务迁移/健康/CAS 跳转已核验 | 新版产品未正式激活；真实用户完整登录未验收 |

## P0 交付前置项

- [x] X01 已整理各仓库发布分支并推送用户授权的全部既有改动，包含 FastPPT 资源删除、CLI/主题改动和主线边界修复。远程干净检出可安装、验证和构建，FastPPT 完整发布包已生成上传；证据见下方发布记录。
- [x] X02 Runtime、客户端、SDK、AgentHost 与三产品 CI 已补齐并通过，覆盖锁文件安装、类型检查、关键测试和构建；真实 CAS/提供商生产联调仍按 X04/X05 验收。
- [ ] X03 完成云端执行的文件系统、进程、用户目录和凭据隔离；验证工作区内任务不能读取其他用户文件、主机配置和共享提供商密钥。原生 CLI 的 workspace-write 不能独立视为多租户隔离。
- [ ] X04 使用真实 CAS 普通账户贯通三产品 → AgentHost → Runtime；覆盖 issuer/audience/scope、注销、禁用、撤销、过期和跨项目拒绝。
- [ ] X05 发布一致版本的协议/SDK/技能/profile，删除会绕过中央配置的产品直连分支；不要静默回退到共享管理员身份或本地环境。
- [ ] X06 逐仓库推送、检查远程 CI；部署同一提交产物并核验 DNS、TLS、网关、服务健康、持久化和回滚后再标上线。

## FastHarness

- [x] H01 补 Bun 全仓 CI，修正独立 transport 的 npm 安装/测试/发布上下文；SDK 1.0.1 文档与 tarball 内容已校准。`9f88ff6` 的 Bun 与 Linux/Windows transport CI 均通过；实际 SDK 发布与产品引用统一另见 X05。
- [ ] H02 完成本地 profile 与云端 profile 的功能矩阵：模型、技能版本、文件、图片、审批、取消、恢复；UI 不显示不支持的能力。
- [ ] H03 已实现固定镜像容器、独立会话 HOME、只读根目录、隔离网络/PID、容器外凭据代理；缺失时 503，管理 token 不能运行用户任务。真实容器边界与 Codex/Claude CLI 合成模型链路通过。`30190b2` 已补独占运行锁和按 owner 回收遗留容器，覆盖强制杀进程。剩余：持久目录总配额、真实 CAS/提供商/图片联调及目标主机验收；目标 `fastrd` 尚无 Docker 引擎，需完成受控运行环境安装与验证，当前未激活云端执行；关联 X03。
- [ ] H04 统一 client/public/admin 配置 URL、环境变量和校验规则；消除文档与代码不一致。已分离公开 profile 发现与管理员完整配置 API，补齐 env 不回显/保留、ACL 与版本冲突测试；客户端和产品全链路仍待验收。
- [ ] H05 完善设备登录的取消、过期、重新授权、退出和明确错误状态；验证刷新后不泄露令牌。
- [ ] H06 验证断线事件重放、进程重启、任务取消、审批超时、幂等、并发限制、队列公平性与任务清理。
- [ ] H07 验证文件同步的体积/数量限制、符号链接、冲突、附件类型、图片产物边界及历史保留策略。
- [ ] H08 部署 Runtime 服务与受控 profiles，验证用户隔离和真实 Codex/Claude 能力，再开放云端使用。
- [ ] H09 对照用户指定的 [t3code](https://github.com/pingdotgg/t3code) 审查客户端会话、任务/工具事件、审批、文件变更、重连与快捷键交互；记录采用的设计及差异，避免仅完成协议而遗漏客户端体验。

## AgentHost

- [x] A01 修正 upstream origin 文档与管理 API 路由；补配置回归测试与部署说明。见 `4b626e6`，干净检出 Go 测试通过；上线验收另见 A05。
- [ ] A02 完善 profile 管理：新增/编辑、版本冲突、模型/技能/应用/用户 ACL、密钥只写不回显，保持现有风格。已实现完整配置编辑、预期版本检查与密钥不回显；真实管理员操作及错误状态仍需联合验收。
- [ ] A03 验证管理权限、公共用户代理、跨源请求、流式传输、断连与错误；管理员配置身份不能代理用户任务。
- [ ] A04 已加入管理员专用隔离状态 API 和原风格 UI，网关保留隔离不可用错误，状态不授权任务。任务诊断、审计及日志凭据检查仍待完成。
- [ ] A05 推送并部署，与 FastHarness 和三产品做真实端到端验收。

## FastPPT

- [ ] P01 干净提交的 Go 控制面、Bun 渲染、CI 和部署包已验证（`2f7e0865`）；开发/真实账户联合验收、生产流量切换仍待完成，生产请求不得再走旧产品控制服务。
- [ ] P02 收尾本地/云端 Harness 会话、生成、取消、审批、断线恢复、文件同步与版本冲突；验证技能和主题版本匹配。
- [ ] P03 巩固用户浏览器捕获默认导出：多页、大文稿、关闭/刷新页面、重试、取消、输入修订变化、并发和归档权限。
- [x] P04 已修复启动合并和 readiness 等待，关闭会等待并清理启动中的进程。`cd60ca98` 的修复已纳入完整 PR #15（`9495de6f`）；9 项测试、类型检查和 lint 通过，含 20 并发启动与启动中关闭。真实生产预览验收另见 P10。
- [ ] P05 推进纯前端编码：SVG 预览桥接、Worker 执行、取消、内存/尺寸限制和错误回收；保留矢量与可编辑对象。
- [ ] P06 迁移或明确区分纯前端字体嵌入、母版、动画、备注、原生图表/表格和模板规则审查；不得无提示降级完整导出。
- [ ] P07 通过 PowerPoint/LibreOffice 的视觉和可编辑性回归；覆盖中文字体、SVG、公式、表格、组合、动画和母版。当前 ZIP/XML 检查不替代此项。
- [ ] P08 压缩交付体积，区分正常产品运行与可选无人值守渲染依赖；取消对服务器 Chromium 的默认要求。
- [ ] P09 完成产品首页/登录/管理台/用户管理的键盘、移动端、暗色与错误状态验收；工作台布局不重做。
- [ ] P10 完成 HTTPS CAS 登录、首位管理员、普通用户项目隔离、PG 备份恢复及生产导出验收后上线。

## FastFigure

- [ ] F01 盘点残余 TypeScript 服务和算法副本；将生产职责明确迁到浏览器与 Go，移除无用途的旧服务/依赖。
- [ ] F02 对齐浏览器与 Go 校验规则，并使用共同有效/无效样本验证：结构、端口、几何、资源、边界与大小限制。
- [ ] F03 贯通真实 Harness 结构生成与图片生成：review 权限、结构化结果、失败重试、取消、版本冲突和结果审核。
- [ ] F04 收尾项目保存/恢复、版本与图件导出；确认个人素材/参考图/缓存按用户与项目隔离，切换账号不会串数据。已改为验证身份后初始化：组件/风格/偏好按用户隔离，草稿/原图按用户＋项目隔离；不自动读取旧全局缓存。单元及 Chromium 回归覆盖账号/项目切换、恢复自己的草稿、旧标签页卸载及异步原图读完前身份变化。项目恢复/导出其余验收仍待完成。
- [ ] F05 验证大图、长任务、浏览器刷新、移动端与离线/断网行为；限制不受控内存增长。
- [ ] F06 收尾 FastWrite 风格的入口、登录、管理台、用户角色/停用、注册设置、审计与 CDN 字体；保持工作台布局。
- [ ] F07 推送 Go 生产构建与部署流程，完成真实 CAS/PG/管理员/图件生成保存导出验收后上线。

## FastWrite

- [ ] W01 统一所有 AI 入口到 Harness；盘点并处理仍可绕过云端 profile 的旧提供商配置和直连 HTTP 路径。
- [ ] W02 已按独立登录会话族加密持久化令牌，0600 密钥独立于数据库；支持刷新合并、重启恢复、应用会话轮换、撤销/注销/停用拒绝和网络失败重试。回归含刷新中注销、旧快照不能覆盖新凭据及无离线授权时过期。剩余：实际 FastCAS offline_access/client 配置与真实令牌轮换；多实例写入和长期后台授权仍未完成。
- [ ] W03 为后台任务建立明确的用户身份与授权生命周期；取消、审批和同步不能依赖已经消失的请求上下文。
- [ ] W04 验证论文目录快照上传、云端编辑结果、冲突审核、并发任务、多人协作与本地改动保护。
- [ ] W05 核验本地 Codex/Claude 与云端能力展示、模型/技能选择和会话恢复；当前不支持的能力不伪装可用。
- [ ] W06 完成 FastUI 统一、产品 CDN 字体、CSP 和登录/项目/管理页面回归；编辑器与工作台样式保持原样。
- [ ] W07 推送并部署，与已有论文编辑、编译、协作及导出流程联合回归。

## 配套集成与运维

- [ ] I01 FastCAS：核验五应用所需客户端类型、精确回调、scope、受众、刷新与撤销，以及管理员绑定的实际首次登录。
- [ ] I02 FastUI：核对正式发布版本、各框架依赖和锁文件，记录兼容性；当前工作树使用已核验的 0.5.0，发布前重新核对最新稳定版，不把浮动 latest 当可复现发布；核对 HeroUI/assistant-ui 与各框架的实际适配，避免只替换字体而未统一布局和组件。
- [ ] I03 FastResearch：产品页、工作区入口、登录跳转、权限/禁用/未配置提示、活动和相关面板与实际部署一致；删除过时 FastPPT 本地入口说明。
- [ ] I04 FastDeploy：干净产物打包、依赖完整性、不可变版本、运行环境校验、只读 release/可写共享目录、健康检查、回滚演练。
- [ ] I05 PostgreSQL：迁移幂等、连接上限、定期备份、恢复演练、数据保留和与旧存储的切换方案。
- [ ] I06 线上运维：域名/TLS/反向代理、服务重启、日志轮转、配额、磁盘/任务产物清理、故障可观察性。

## 执行与推送顺序

1. 补齐清单、配置一致性和 CI；先推送可以独立验证的 FastHarness/AgentHost 分支。
2. 完成云端隔离与身份生命周期，固定协议/SDK/profile，再验证三产品调用链。
3. 并行排期但逐项实施：PPT 导出/渲染、Figure 生成/校验、Write 后台任务/协作；每一轮至少记录五仓库状态，避免只推进 PPT。
4. 整理产品界面与共用依赖，逐仓库形成可重建提交，再推送对应分支并检查远程 CI。
5. 按依赖顺序上线 Runtime/AgentHost、三产品、Research 入口；通过真实账户验收后记录版本、结果与回滚点。

## 本轮队列与验收边界

| 项目 | 下一项具体工作 | 完成判据 |
| --- | --- | --- |
| FastHarness | H03 总磁盘配额、目标主机引擎、真实授权链路 | 已有容器与凭据代理验证；完成剩余边界和目标服务器验收后再开放公共云 |
| AgentHost | A02/A03 配置与代理验收 | PR #9 的 Go、前端、Docker CI 通过；真实普通用户不能调用管理员接口 |
| FastPPT | P03/P05 前端导出边界、P07 办公软件验收 | 完整重构 PR #15 已推送；继续覆盖大文稿、取消、SVG/Worker 与实际办公软件回归 |
| FastFigure | F02/F03 生成校验闭环（F04 缓存隔离已验证） | 账号与项目切换无串数据；浏览器/Go 共用样本与真实生成保存导出通过 |
| FastWrite | W02 真实 CAS 联调、W01/W03 统一入口与后台身份 | 多会话/过期/重启/撤销测试通过；云端调用不回退到共享身份 |

这些是顺序队列，不代表其余条目取消。代码、配置、CI、上线各自留证据；尚未完成的子项不会因上层改动已推送而勾选。

## 发布记录

| 日期 | 仓库 | 分支/提交 | 验证及状态 |
| --- | --- | --- | --- |
| 2026-11-29 | FastResearch | `codex/harness-product-worklist` / `47861f2` | 已推送五产品总清单；其余 Research 改动保持独立 |
| 2026-11-29 | FastHarness | `codex/bun-harness` / `0354620`、`9f88ff6` | 已推送 Runtime/SDK/客户端及 transport CI 修复；[Bun CI](https://github.com/FastR-D/FastHarness/actions/runs/46173222148) 与 [Linux/Windows transport CI](https://github.com/FastR-D/FastHarness/actions/runs/46173222144) 均通过 |
| 2026-11-29 | AgentHost | `codex/fastharness-gateway` / `4b626e6` | 已推送，[草稿 PR #9](https://github.com/FastR-D/AgentHost/pull/9)；干净检出验证通过；[远程 CI](https://github.com/FastR-D/AgentHost/actions/runs/46173187536) 的 Go、前端/二进制构建、Docker 均通过 |
| 2026-11-29 | FastHarness | `codex/bun-harness` / `db491a4`、`7e65806`、`30190b2` | 已推送容器执行与凭据代理；[Bun/隔离 CI](https://github.com/FastR-D/FastHarness/actions/runs/46218085670) 和 transport 通过；[最新隔离/回收 CI](https://github.com/FastR-D/FastHarness/actions/runs/46218746914) 已通过，含 22 项本地验证及真实容器/CLI/强制退出测试；公共上线仍待验收 |
| 2026-11-29 | AgentHost | `codex/fastharness-gateway` / `f0cf6eb` | 已推送隔离状态 API/UI 与 503 透传回归；[CI](https://github.com/FastR-D/AgentHost/actions/runs/46217765441) 全通过，PR #9 更新 |
| 2026-11-29 | FastPPT | `codex/preview-start-coalescing` / `cd60ca98` | 已推送，[草稿 PR #14](https://github.com/FastR-D/FastPPT/pull/14)，仅预览并发修复及测试；基于当时最新远端 main |
| 2026-11-29 | FastFigure | `codex/fastharness-client` / `1a64671` | 已推送，[草稿 PR #12](https://github.com/FastR-D/FastFigure/pull/12)；Go 产品化与私有缓存隔离；本地完整验证及 [远程 CI](https://github.com/FastR-D/FastFigure/actions/runs/46218157025) 均通过 |
| 2026-11-29 | FastWrite | `codex/fastharness-client` / `3bf0318` | 已推送，[草稿 PR #15](https://github.com/FastR-D/FastWrite/pull/15)；完整测试、构建和浏览器 E2E 通过，[远程 CI](https://github.com/FastR-D/FastWrite/actions/runs/46218293637) 与产品 validate 均通过 |
| 2026-11-29 | FastDeploy | `codex/go-product-deploy` / `ba8b974a659400a9cd8c8c1990281edd4c73da97` | 已推送；产品变量已固定；不代表新版产品已激活 |

完成某条后保留验收证据、对应提交与剩余边界。新增发现继续归入对应产品或公共前置项，不因最近讨论了单一产品而丢失其他任务。

用户追加授权后，CI/测试入口清理已分别提交推送。此前真实浏览器、编译器和 CLI 隔离的验收记录保留为历史证据；被移除的独立冒烟入口不再计入当前 CI 覆盖。后续新改动仍需对应提交的验证结果。

### 追加授权后的推送

- FastHarness：`d526287` 精简冗余 CLI 版本探测，真实容器/CLI 隔离测试保留；远程 CI 通过。`e3c6c61` 校正已完成的崩溃回收说明。
- AgentHost：`388d78c` 合并 CI 清理，Go、web 和 Docker 构建验证通过，[CI](https://github.com/FastR-D/AgentHost/actions/runs/46219614311)。
- FastFigure：`02f6d15` 删除独立产品冒烟入口，保留 700 项单元测试和 PostgreSQL 验证，[CI](https://github.com/FastR-D/FastFigure/actions/runs/46219813506) 通过。跨标签页交互的历史浏览器验收仍见 `1a64671`。
- FastWrite：`81298a8` 删除独立冒烟脚本，保留 525 项测试、写作评测、真实编译回归和安全检查；[CI](https://github.com/FastR-D/FastWrite/actions/runs/46219856001) 通过。
- FastResearch：`857f6aa` 更新 FastUI、产品入口、CAS 回跳与工作流；发布配置改用 PPT/Figure 产品域名；[PR #21](https://github.com/FastR-D/FastResearch/pull/21) 的 [CI](https://github.com/FastR-D/FastResearch/actions/runs/46220139632) 已通过，未执行生产部署。

- FastPPT：`097a0b98`、`fb2d5789`、`9495de6f` 已推送完整产品重构 [PR #15](https://github.com/FastR-D/FastPPT/pull/15)，包含用户授权的资源删除、主题/CLI 和 CI 清理。已合入主线 `71ab1c19` 的工作区路径边界和独占修订写入；保留并验证该安全行为。全仓类型/lint/单元测试、Go PostgreSQL、web/worker/CLI/Go 构建通过；Chromium 原生文字框捕获验证内边距、缩放、底部对齐及可编辑 PPTX。仅运行聚焦浏览器回归，未声称全部旧浏览器场景已验收。新版尚未激活生产。
- FastResearch：`e1f1583` 已合并并推送产品页、直接 CAS 登录和工作台导航样式，CI 通过；`c5fe06b` 修复矮屏 Figure 卡片与页脚重叠及横屏分页入口越界。构建/lint、25 组页面视口、4 宽度 × 2 主题工作台交互、CAS 会话回归通过；最终 423 组章节/视口与 5 组遮罩合成回归全通过。像素比较仅容许不超过 0.1% 像素、每通道最多 12/255 的稀疏栅格边缘变化，实际模糊覆盖仍会报错。
- FastPPT：`363f1485` 修复导出清理测试对文件系统枚举顺序的依赖，增加失败响应诊断。两项聚焦导出测试及全部 142 项网关测试通过；[该轮 CI](https://github.com/FastR-D/FastPPT/actions/runs/46222032645) 未通过。两轮远端运行均出现首次 Slidev/Bun 依赖加载失败，本地有一次启动超时，后续改用 Bun 1.4.5 并按实际运行时验证，新的完整远程 CI 已通过，见下一条。
- FastResearch：`cd06c35` 同步构建和运行时的 PPT/Figure 正式产品域名，避免运行时仍落到旧 `/fastppt/` 路径；集成测试、actionlint 及 [最新 CI](https://github.com/FastR-D/FastResearch/actions/runs/46222195098) 全通过，部署未执行。
- FastPPT：`2f7e0865` 将 CI、CLI 运行要求和部署声明固定到 Bun 1.4.5，预览进程测试改用实际 Bun 运行时；临时禁用共享缓存的假设未获验证，已撤回。Bun 1.4.5 下全量 841 项 Vitest、9 项数据库及真实 Chromium 原生 PPTX 捕获回归通过（含 142 项网关及 9 项预览测试），[新 CI](https://github.com/FastR-D/FastPPT/actions/runs/46222786780) 全通过，含真实 PostgreSQL、Chromium 原生捕获及发布包上传。目标主机需要预装该固定版本，未自动替换系统 Bun 或激活产品。
- FastDeploy：`f9d1cf2` 同步 FastPPT 固定 Bun 1.4.5，纠正默认导出要求服务器 Chromium 的旧说明；53 项测试及 [CI](https://github.com/FastR-D/FastDeploy/actions/runs/46222799635) 通过。FastPPT 的 `FASTDEPLOY_REF` 已指向这一不可变提交，未触发部署。
- FastPPT：完整 [PR #15](https://github.com/FastR-D/FastPPT/pull/15) 已覆盖旧预览修复，PR #14 已关闭。此次仅推送分支和验证产物，未合并主线或激活生产。
- FastDeploy：`a196e4c` 清除 FastFigure 已淘汰的 Bun/SQLite 运行说明，最新 [CI](https://github.com/FastR-D/FastDeploy/actions/runs/46223309527) 通过；改动集中于 [草稿 PR #1](https://github.com/FastR-D/FastDeploy/pull/1)。PPT 仍固定引用已验证的运行配置提交 `f9d1cf2`。

## 2026-11-29 标签生产发布

用户已明确授权提交、打标签和真实部署。本节更新当前上线状态；上文“未部署”描述的是历史时点。发布失败的旧标签保留，后续修复使用新标签，不移动已发布引用。

| 项目 | 生产标签 / 提交 | 真实部署证据 |
| --- | --- | --- |
| FastPPT | `v2026.11.29-deploy.1` / `2f7e0865` | [Actions 46224843721](https://github.com/FastR-D/FastPPT/actions/runs/46224843721) 成功；`https://ppt.fastrd.io` 上线 |
| FastFigure | `v2026.11.29-deploy.2` / `cb7a739` | [Actions 46226413800](https://github.com/FastR-D/FastFigure/actions/runs/46226413800) 成功；包含同期主题一致性修正；`https://figure.fastrd.io` 上线 |
| FastWrite | `v2026.11.29-deploy.1` / `0befe28` | [Actions 46225800076](https://github.com/FastR-D/FastWrite/actions/runs/46225800076) 成功；`https://write.fastrd.io` 激活云端入口与凭据生命周期实现 |
| FastHarness | `v2026.11.29-deploy.4` / `f73a067` | [Actions 46226601867](https://github.com/FastR-D/FastHarness/actions/runs/46226601867) 成功；生产 Runtime 健康及固定镜像检查通过 |
| AgentHost | `v2026.11.29-deploy.3` / `d6558e4` | [Actions 46226218574](https://github.com/FastR-D/AgentHost/actions/runs/46226218574) 成功；`https://agenthost.fastrd.io` 为真实 Go 网关及管理台 |
| FastResearch | `v2026.11.29-deploy.3` / `3815950` | [Actions 46227042914](https://github.com/FastR-D/FastResearch/actions/runs/46227042914) 成功；新增 AgentHost 产品页与工作区入口，并统一到 `https://agenthost.fastrd.io/` |
| FastDeploy | `v2026.11.29-deploy.6` / `0f5e041` | [Actions 46226423609](https://github.com/FastR-D/FastDeploy/actions/runs/46226423609) 成功；部署工具库，不是独立应用进程 |

已验证的线上边界：

- PPT/Figure 的 `/api/health` 均返回 Go/PostgreSQL 就绪；首页、登录页经真实 Chromium 访问无页面异常，点击登录到达 FastCAS 登录页。产品文本的 CDN HarmonyOS Sans 实际加载；390px 手机视口无横向溢出；匿名项目与管理员 API 返回 401。生产配置的首位管理员 sub 均匹配霍从儒；未冒用其身份完成交互登录。FastWrite 登录页与 FastCAS 登录跳转同样通过线上浏览器检查。
- AgentHost 保持现有界面，管理员 token 登录及“设置 → FastHarness 云端配置”可用；匿名用户与管理员 API 返回 401。初始管理员 token 位于云端主机 `/home/dev/agenthost-shared/admin-token`（0600），不记录到仓库或日志。旧 `labs.fastrd.io` 服务不在本次切换范围内。
- 云端主机安装 Docker、固定 Bun 1.4.5、dev 用户服务和开机 linger；Runtime 持久数据位于 4 GiB 独立文件系统，总执行并发为 1。固定 OCI manifest 由已测试镜像的发布包校验得到，解决 Docker 不同 image store 的配置 ID/manifest ID 差异；不改用可变 tag。目标主机容器探针验证 UID 1001、仅 loopback 网络、根文件系统写入被拒绝及真实 Codex CLI；管理 token 创建用户会话返回 403。
- `fastppt-workspace`、`fastwrite-workspace`、`fastfigure-review` 三个 profile 仅授权已确认管理员的 FastCAS subject。用户明确选择在 AgentHost 管理台填写模型凭据；原项目初始 Key 被提供商拒绝，未上传该不可用 Key。当前三个配置未设有效模型密钥，真实 AI 生成不计入上线验收。
- PPT 渲染产物仍约 1.34 GB；部署工具仅对该仓库将压缩包上限提升到 2 GiB，保留 SHA-256、清单、解包边界校验。进一步裁剪字体和运行依赖继续归入 P08。服务器使用 Bun 1.4.5；默认浏览器导出不要求后端 Chromium。

后续必须继续验收：真实用户的 CAS 授权/刷新/注销链路、管理台补全模型配置后的完整生成/编辑/保存/导出、普通用户配置授权及多用户隔离、PG 备份恢复、办公软件可编辑性与视觉回归。已上线不等于清单中这些条目全部完成。

模型配置交接：在 AgentHost 登录后进入“设置 → FastHarness 云端配置”，编辑三个现有 profile，按服务商调整 `model`，在完整 JSON 中添加 `env.OPENAI_API_KEY` 和 `env.OPENAI_BASE_URL`（HTTPS API 根地址），保存后再做一次实际任务验收。顶部旧 AgentHost 的全局 Codex 设置不会自动同步到独立 Runtime。不要修改已绑定的 subject 或工作区路径来绕过授权。
