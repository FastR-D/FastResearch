# FastResearch 页面与视觉规范

## 页面体系

- `/`：FastResearch 总产品页。即使已有成员会话，也默认展示产品内容。
- `/ai-resources`：AI资源共享文档页面，使用 FastUI 组件展示 `docs/AI资源共享文档.md` 中的账号购买与代充渠道、优质中转站信息，并可从总产品页与应用介绍页顶栏进入。
- `/intro/news`、`/intro/read`、`/intro/write`、`/intro/ppt`、`/intro/lab`、`/intro/task`、`/intro/insight`、`/intro/figure`、`/intro/harness`、`/intro/agenthost`、`/intro/cas`、`/intro/ui`：各应用介绍。路径使用不带 fast 的短名称，`/intro/fastharness` 跳转至 `/intro/harness`。
- `/workspace`：左侧工具导航，右侧在未登录或工具未部署时展示简介、进入按钮与部署状态；已登录且工具已部署时只展示跳转按钮和联动信息。今日任务、信箱、团队进度与管理功能放入侧栏，移除 footer。
- `/intro` 兼容跳回 `/`，旧 `/fastppt` 页面跳转至 `/intro/ppt`；旧图片资产仍可访问。
- 根路径的 FastCAS 回调、FastTask 登录参数与既有工作台锚点继续进入 `/workspace`。不迁移到 console。

## 中文内容

页面只使用中文，不提供语言切换，也不读取旧语言偏好。`web/src/shared/copy.ts` 是工作台中文文案与变量替换，不包含语言、翻译或持久化机制。应用介绍内容集中在 `web/src/shared/products.ts`，总产品路线在 `web/src/pages/promo/PromoPage.tsx` 中组织。

## 视觉与交互

设计沿用 [UI UX Pro Max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) 的可访问性、React 与滚动建议，并以用户指定的蓝色节点路线为核心。产品页底层使用 FastUI 0.5.0 的颜色、主题和控件。按 [HeroUI 设计原则](https://heroui.com/en/docs/react/getting-started/design-principles) 组织语义表面、内容与操作层级，运行时继续使用 FastUI。Workspace 保持现有工具页，不增加总览页；侧栏按钮参考 FastNews，局部样式复用 FastUI 的亮暗 token，其他布局使用 UnoCSS，详见 `web/src/FASTUI.md`。

- 各应用介绍页保留一条蓝色缓弯曲线贯穿整个屏幕，每屏仅保留一段主路线。屏间连线放在视口外，避免重复线条。光点沿连续路线与切屏同步移动，节点对应当前章节。总产品页不显示路线，保留左侧文案加右侧演示界面的双栏布局。
- 右侧章节导航沿纵向节点推进；章节名称与位置不只依赖颜色表达。总产品页顶栏不再展示“起点”到“开始”的章节切换，仅保留品牌与右侧的工作台、AI资源共享按钮和产品菜单；应用介绍页顶栏继续展示章节与当前项。
- 产品总页六屏：起点、发现、研读、表达、推进、开始。发现、研读、表达保留原演示界面图片，推进保留流程步骤卡片；最后一屏移除产品目录，仅保留一个“更多工具”按钮跳转工作台。各应用四屏（FastPPT 五屏）：概览、能力、路径、开始。
- 总产品页随鼠标滚轮、触控滑动或键盘滚动连续推进：当前模块向上淡出，下一模块自下而上渐入并替代当前模块，滚动位置直接决定过渡进度；点击章节导航仍以平缓的正弦缓动滚动到目标屏。各应用介绍页滚轮、触控滑动和 PageUp / PageDown 每次推进或后退一屏，专用控制器拦截惯性尾段，不累计跳屏；普通切屏约 620ms。一屏为 Sticky 顶栏下方的完整可视区域。Home / End 和章节链接可直达。
- 产品页和工作台使用通栏 Sticky 顶栏，高约 54–56px。产品页左侧展示品牌，右侧是工作台、AI资源共享和产品菜单；应用介绍页中间展示章节与当前项，窄屏将章节移入产品菜单，选中后关闭并聚焦目的章节。
- Workspace 顶栏放产品介绍链接、登录或账号菜单和主题图标；账号菜单提供 CAS 认证与退出。访客点击登录直接跳转 CAS，并通过 next 保留当前工具或辅助页面；移动端侧栏由菜单展开。工具标题与进入按钮并排，统计块左侧为标签、右侧为大号粗体蓝色数字。工具选择使用 `?tool=fast-read` 等参数，辅助页面使用 `?view=today|insight|team`，支持刷新与浏览器返回。工作台参考 FastWrite 使用占满视口的布局，侧栏填满顶栏下方高度，主内容与侧栏各自普通滚动；导航至少 44px 行高，正文 14px，并增加卡片与列表间距。模态框标题栏保持紧凑。
- 应用菜单与工作台“了解应用”入口形成互相可达的页面体系。应用介绍页 CTA 进入对应工具或工作台，外部工具是否可用由部署配置决定。
- 应用介绍页与总产品页的演示界面文字区域下方使用渐隐遮挡，降低线路干扰。图片使用真实脱敏界面或案例；FastHarness 用示意图说明本机执行链路。

## 可访问性

单个 H1、连续标题、可见键盘焦点、原生链接、产品菜单 Escape 关闭并恢复焦点。滚动区域可聚焦，总产品页保留原生键盘、触控与 Ctrl + 滚轮缩放行为，应用介绍页支持方向键、空格、PageUp / PageDown、Home / End；未展示的章节设为 inert。系统减少动效偏好下，应用介绍页切屏即时完成，总产品页仅显示当前最接近的章节且不位移。图片失败时显示文字提示，入口仍可操作。

## Workspace 应用认证

`GET /api/workspace/apps` 返回应用入口状态；`GET /api/workspace/apps/{id}/launch` 仅跳转到服务端登记的目标，不接受用户传入跳转地址，不生成或转发 Research 票据。FastNews、FastRead、FastWrite 使用各自 `/api/auth/fastcas/login`，FastTask 使用 `/api/v1/auth/fastcas/login`，由子应用与 CAS 完成认证并签发自己的会话。已有 CAS 会话时可复用认证；子应用仍须配置 CAS，并按自身规则关联账号。

浏览器地址优先读取 `*_PUBLIC_URL`，随后使用对应 `VITE_*` 地址和服务地址；具体配置见 `.env.example`。FastPPT 与 FastFigure 使用服务端登记的 CAS 入口，FastLab 设备关联保留直接入口。AgentHost 的产品页为 `/intro/agenthost`，工作台入口为 `/workspace?tool=agenthost`；默认打开 `https://labs.fastrd.io/`，使用控制台自身登录。地址依次读取 `AGENTHOST_PUBLIC_URL`、`VITE_AGENTHOST_URL`、`AGENTHOST_URL`，不拼接 CAS 登录路径。可配置精确 `*_CAS_LOGIN_URL`；非法配置禁用进入按钮。未配置应用入口时显示说明。

顶栏退出会调用 `/api/content/logout` 撤销当前 FastResearch 会话。CAS 账号认证继续要求原 Key 证明，保留独立的登录开关、关联开关和解绑流程。

## 验证

`npm run build`、`npm run lint`、`npm test`。

启动构建后的服务后，执行 `FASTRESEARCH_CHECK_URL=http://127.0.0.1:8787 npm run test:fastui`，覆盖深浅色、320/390/768/1024/1440px、管理员入口与移动侧栏关闭及焦点恢复。

`FASTRESEARCH_CHECK_URL=http://127.0.0.1:8787 npm run test:workspace` 使用确定性 API fixture，覆盖深浅色、四视口、七个工具（含 FastFigure、AgentHost）、URL 与浏览器返回、任务进度、信箱切换与已读记录、团队与空状态、管理员长列表、分发名册编辑与带 revision 的保存请求，并验证侧栏全高、独立滚动、导航密度、模态框标题高度及登录/部署组合下的宣传内容显示。截图位于 `test-results/workspace-refactor/`。

`npm run test:activity` 使用隔离服务验证真实个人 Key 登录，以及三个应用的 active/missing/unavailable 动态状态。浏览器可通过 `EDGE_PATH` 指定；工作台截图目录可通过 `FASTRESEARCH_CHECK_OUTPUT` 指定。

`EDGE_PATH=/path/to/chromium PROMO_CHECK_URL=http://127.0.0.1:8787/ npm run test:promo` 覆盖总产品页五视口、十二个应用各桌面和移动端、总页简化布局与“更多工具”入口、顶栏 AI 资源共享按钮、连续滚动渐变、章节推进、菜单、直达路由、中文固定、旧地址兼容、减少动效、图片回退与工作台无 footer。

`EDGE_PATH=/path/to/chromium PROMO_CHECK_URL=http://127.0.0.1:8787/ npm run test:journey` 单独验证真实动效：总产品页连续滚动时的自下而上渐入与向上淡出、原生键盘与触控、章节导航动画；应用介绍页的大幅滚动、持续惯性尾段、反向、首尾边界与键盘触控，确认一次手势只移动一屏。

应用动态与今日任务统一使用 `/api/workspace/apps/{id}/activity`，由目录 `capabilities` 声明能力；旧 FastTask 专用接口与票据流程已删除，参见 `docs/integrations/workspace-activity.md`。
