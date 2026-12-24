# Research UI / FastUI 0.5.0

`@fastrd/ui-foundation` 与 `@fastrd/ui-react` 精确固定官方 npm `0.5.0`，不使用相邻源码或本地 link 作为运行依赖。`vite.config.ts` 使用 UnoCSS，`uno.config.ts` 配置 `presetUno()`、`presetFastUI()` 与 `fastUIContent`，入口只加载一次 `virtual:uno.css`。`styles/index.css` 仅保留 Tailwind base reset，不重复导入全量控件样式。

`color-mode.ts` 创建唯一 foundation controller，沿用 `fastresearch-theme`。React 用 `useSyncExternalStore` 读取结果，初始化先于 mount。产品页通过局部 `data-fastui-theme="light"` 使用浅色，不改写工作台偏好。

## Workspace

工作台位于 `/workspace`。框架、工具页、个人动态、今日任务、信箱、团队进度、FastCAS 登录、管理账号和分发设置统一使用 FastUI 组件及官方 `fastui-*` HTML 类：

- 控件使用 Button、TextField、TextArea；弹窗使用原生 FastUI Dialog，标题栏使用紧凑的 PanelHeader，正文保留 modal-body 结构与独立的舒适触摸密度。
- 内容使用 Card、CardBody、Section、PanelHeader、Toolbar、ListRow、Divider；提示、状态、空内容和加载使用 Alert、Badge、EmptyState、Loading。
- 进度使用原生 `progress.fastui-progress`，链接使用 `fastui-link` 或官方按钮样式类。
- 颜色、字体、边框、焦点和触摸密度由 FastUI 提供。侧栏按用户指定的 FastNews 样式，使用局部 `workspace-navigation.css` 调整导航按钮：11px 圆角、11px / 14px 内边距、16px 图标、选中项 600 字重，背景和文字使用 FastUI selected / selected-text token。不得另建色板或影响其他控件。
- UnoCSS 标准工具类仅组织布局、间距、宽度、响应式排列、内容换行、滚动和标题层次；根容器的字体与页面颜色直接引用 FastUI token，正文使用 14px 字号和宽松行距。不重新定义组件视觉样式。

工作台没有总览页或 footer，`/workspace` 默认进入 FastNews。参考 FastWrite 的全高工作区：根容器占满 `100dvh`，顶栏不收缩，其余高度交给左右布局；桌面侧栏宽 256px、撑满剩余高度，管理入口靠底，侧栏与主内容分别滚动。导航采用官方 `data-fastui-density="touch"`，行高至少 44px，标签为 14px；分组、卡片、列表与正文增加留白，通过共享 `PanelBody`、`PanelHeading` 和 `PanelRow` 组织。

模态框标题栏使用原生 FastUI PanelHeader，桌面约 38px；触摸端保留可用的关闭按钮尺寸。标题栏保持在滚动区域顶部，正文表单使用舒适密度，不跟随标题栏压缩。

已登录且当前应用入口已配置时，隐藏该应用的宣传标题、介绍、能力要点、使用步骤、介绍页链接和通用认证说明，仅保留应用跳转按钮与联动信息。未登录或应用未部署时继续显示介绍和配置说明。

工作台顶栏保持单行，访客点击「登录」直接跳转 `/api/auth/fastcas/login?next=...`，保留当前路径与查询参数；任务、信箱和动态中的登录操作复用该行为，不再弹出中间登录框。CAS 未启用时提示原因。移动端由菜单按钮打开左侧可滚动抽屉，可通过关闭按钮、遮罩或 Escape 关闭；选择页面后聚焦主内容并复位主区域滚动。团队进度在移动端纵向展示所有成员的任务，在桌面端使用可切换成员的双栏。`?tool=fast-read` 选中工具，`?view=today|insight|team` 打开辅助页面，支持刷新、前进和返回。个人 Key、管理员、FastCAS、分发名册和信箱保留认证边界；应用动态与任务统一读取 `/api/workspace/apps/{id}/activity`。目录的 `capabilities` 控制动态和任务展示，`AppTasksPanel` 不包含 FastTask 专用 API。工具标题和进入按钮同排，统计块统一左侧标签、右侧大号粗体蓝色数字。CAS 会话在到期前自动续签，保留工具、视图和任务应用选择。

路由模块加载期间展示 FastUI 卡片、对应工具图标、应用名称和原生加载进度条。页面背景、状态颜色、字样和进度动效沿用 FastUI 语义 token 与减少动效规则；首次工作台加载由浏览器验收脚本人为延迟工作台模块进行检查。

## 产品页

产品总页位于 `/`，各应用介绍位于 `/intro/短名称`。`PromoPage.tsx` 按需加载 `styles/promo.css`。`PromoNavigation.tsx` 共享产品顶栏，桌面展示章节与当前项，窄屏在产品菜单中展示章节。`JourneyTrail.tsx` 与 `use-screen-journey.ts` 提供中文整屏切换、章节锚点和减少动效支持。视觉按 HeroUI 的语义表面与操作层级组织，组件继续使用 FastUI Card、Badge、Button。FastFigure 能力章展示方法图示意，FastHarness 能力章展示科研应用、本机桥接和本机 CLI 的关系。`products.ts` 维护应用结构和入口，展示文案在 `web/src/i18n.json` 修改，`copy.ts` 提供读取和插值。

文案按 `products.*`、`promo.*`、`workspace.*`、`auth.*`、`activity.*`、`tasks.*`、`team.*`、`routing.*`、`insight.*` 等键分组，HTML 标题和旧 FastPPT 静态页面使用同一份文件。修改 JSON 中的值即可，保留键名与 `{{name}}`、`{{count}}` 等占位符，修改后重新构建发布。接口返回的错误、用户数据和用于解析接口内容的固定标记不属于可编辑展示文案。

当前页面结构与浏览器验收命令见 `docs/FASTRESEARCH-STYLE.md`。早期 `FASTRESEARCH-PROMO-PAGE.md` 为历史规划，当前路由和内容以现行规范及实现为准。

## 论文分发设置

分发设置使用关键词、方向、成员三列独立滚动的紧凑关系图；小屏保留三列，通过图内横向滚动访问。节点与弹窗使用 FastUI 原生控件，SVG 只绘制关系和拖动预览，随各列滚动与尺寸变化重新定位。关系支持拖线及键盘逐个选择圆点建立，点击连线或聚焦后按 Enter / Space 解除。成员弹窗使用标签复选框选择方向，关键词每次输入一个完整标签。默认关键词固定连接默认分发，再连接一位默认接收人。配置保存到 Research 数据库，不再依赖文件。

撤销、保存按钮紧邻页面标题，不显示关系操作说明。各列隐藏滚动条；上下边缘用箭头按钮提示并滚动剩余内容，到达对应边界或无溢出时隐藏箭头。保留滚轮、触摸和键盘滚动。
