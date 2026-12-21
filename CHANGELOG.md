# 更新日志 / Changelog

## v1.0.37 — 2026-12-22

### 中文

- 新增右侧文本 / 树形视图切换：紧凑索引、虚拟滚动、可调宽度的 Key / Value 详情、完整值分段查看与复制，支持深层节点及 2MB/20MB/40MB 大文件。
- 树形搜索支持 Key、Value、全部和精确 JSON Path，匹配高亮、分页结果、局部展开折叠、可点击的上级路径及双向视图定位。
- 保留标签浏览状态，单节点编辑后恢复位置；增加有限大小的索引复用和标签内收藏，并在重命名、删除及数组下标变化后维护收藏路径。
- 修复超长格式化文档超过浏览器滚动高度上限时无法到达末尾的问题，并优化格式化 UTF-8 结果复用及性能采样。
- 结构对比检测并提示两侧重复 key，避免覆盖字段后误判为一致；新增差异类型与字段路径筛选，明确区分已加载范围和完整结果，支持继续加载后续匹配。
- 新增“恢复关闭的标签”（更多菜单或 Ctrl/Cmd + Shift + T），仅在本次运行中保留最多 10 份原文和名称，总文本内存预算 128 MiB；恢复时重新构建查看器，不保留旧索引或将报文写入磁盘。

- 格式化、编辑保存和节点复制保留数字原文与重复字段，避免长整数、高精度小数及指数被重新序列化改变；后台分批检查重复 key，提供原文定位，拒绝有歧义的同名节点修改并引导使用完整编辑。
- 新增“更多 → 另存为”，支持原文（包括错误草稿）、格式化和单行压缩 JSON；后台准备大文件，通过系统保存窗口选择路径，完整写入后再替换目标文件。
- 性能回归直接复用生产无损排版代码，新增精度、重复 key、原生保存和 2MB/20MB/40MB 桌面端回归，并接入跨平台检查。
- 修复大文件错误原文编辑后保存关闭卡顿：编辑弹窗忽略隐藏或移除后的零尺寸布局，避免再次对整份超长单行 JSON 计算换行。保留正常窗口缩放、保存校验和原文格式，并增加 20MB/40MB 保存耗时与布局回归检查。

### English

- Add Text / Tree switching with compact indexes, virtual scrolling, a resizable Key / Value inspector, and paged full-value inspection and copying for deeply nested and 2MB/20MB/40MB documents.
- Tree search supports keys, values, all fields, and exact JSON Paths, with highlighting, paginated results, subtree folding, clickable ancestors, and navigation between views.
- Restore browsing state across tabs and node edits. Reuse bounded indexes and maintain tab-local favorites when keys are renamed, nodes are deleted, or array indexes shift.
- Fix tail navigation when formatted documents exceed the browser's scroll-height limit; reuse formatted UTF-8 output and align performance sampling.
- Structural comparison now reports duplicate keys on either side instead of silently comparing overwritten fields. Added type/path filters with explicit partial-result status and continuation for later matches.
- Added Reopen closed tab (More menu or Ctrl/Cmd + Shift + T). Retains up to 10 source texts/names within a conservative 128 MiB text-memory budget for this session only; viewers are rebuilt on restore, without retaining old indexes or writing documents to disk.

- Preserve numeric literals and duplicate members in formatting, edit saves, and node copies. Check duplicate keys incrementally after rendering, offer raw-source navigation, and reject ambiguous same-name node mutations in favor of full-document editing.
- Add More → Save as for raw text (including invalid drafts), formatted JSON, or single-line compact JSON. Prepare large exports in a worker, select the destination with the system dialog, and replace the target only after a complete write.
- Benchmark the production lossless layout implementation and add precision, duplicate-key, native-save, and 2MB/20MB/40MB Electron regression checks to cross-platform verification.
- Avoid rewrapping an entire long JSON line at a detached editor's fallback width when closing the edit dialog after saving. Visible resizing, save validation, and raw formatting are preserved, with 20MB/40MB save timing and layout regression checks.

## v1.0.36 - 2026-09-06

### 中文

- 包含下述 v1.0.35 的全部更新；v1.0.35 在发布前验证中被拦截，未公开发布。
- 定位原文前同步编辑器尺寸，避免窗口缩小后使用旧高度滚动而遮挡末尾错误。
- 在合并前增加 Linux、macOS（Apple Silicon / Intel）及 Windows 的错误定位与 20MB 原文编辑测试。
- 为后台截图诊断增加有界等待，避免 Windows 无响应截图阻塞测试退出；拆分大样本单测并为覆盖率扫描设置独立超时，性能回归门槛保持不变。

### English

- Includes all v1.0.35 changes below. That release was stopped by pre-publication checks and was not published.
- Refresh editor dimensions before revealing raw-text locations so a resize cannot leave a tail error below the viewport.
- Check error navigation and 20MB raw editing before merge on Linux, macOS (Apple Silicon / Intel), and Windows.
- Bound background screenshot diagnostics to prevent unresponsive Windows captures from blocking test cleanup. Split large-fixture tests and give coverage scans dedicated timeouts; performance regression thresholds remain unchanged.

## v1.0.35 - 2026-09-06

### 中文

- 对齐性能回归脚本与实际 Worker 的单次编码及换行查找逻辑，补充行数一致性测试，保持性能门槛不变。
- 允许通过现有“编辑 JSON”打开错误原文并定位语法错误；保存失败时保留草稿并在弹窗内定位，仅展开遮挡错误的折叠区域。修正原文后保存不会重新序列化其他内容。
- 格式化语法错误增加行列信息及“定位错误”按钮；按需跳转并短暂标记左侧原文，支持大文件与 CRLF 换行，内容变更后禁用过期位置，保留原有自动修复行为。
- 修复右侧普通编辑器搜索在切换匹配项时丢失已加载结果的问题；复用搜索索引，仅更新前后两项的当前匹配高亮。
- 合并短时间内连续输入的搜索请求，在编码和传输大文本之前跳过过期查询；关闭搜索时取消待发送请求，加载更多仍立即执行。
- 按块索引超长差异字符串，按需序列化详情片段，避免预先保留完整序列化副本；返回差异列表时释放详情读取缓存，完整复制保持不变。
- 差异列表仅绘制视口附近的内容，支持长路径自适应行高及跨区键盘导航；查看完整值后恢复列表滚动位置和按钮焦点。
- 对比结果按批次保存并增量统计，继续加载时不再复制、重新扫描全部已加载差异，保留全部差异和既有翻页行为。
- 修复 JSON 对比中的大整数、高精度小数及极大/极小指数误判；使用非递归遍历支持深层嵌套，保持数字等价形式的既有语义。
- 对比结果支持按需查看完整差异值、长内容分段阅读及复制完整值；关闭弹窗时释放对比和详情缓存。
- 关闭标签、清空或替换导入任务时，真正中止原生文件流与拖拽文件读取，释放读取缓冲并忽略迟到消息。
- 为文件选择和读取增加标签级任务校验，防止较早导入的迟到结果或错误覆盖新内容，并在关闭、清空标签时作废导入任务。
- 将 JSON 对比移至独立 Worker，切换对比文件时清除旧结果并取消计算；支持每批 2,000 条继续加载全部差异、已加载结果翻页和完成后的总数提示。
- 编辑弹窗搜索按文本版本复用全文和行索引，减少连续搜索及加载更多时的重复扫描；编辑或关闭搜索时释放缓存。

### English

- Align performance measurements with the worker's single UTF-8 encoding and newline-search path, add line-count parity tests, and keep existing performance budgets unchanged.
- Open invalid raw JSON through the existing Edit JSON dialog at the syntax error. Failed saves retain the draft and locate the error inside the dialog, expanding only enclosing folds. Save corrected raw text without reserializing unrelated content.
- Add line/column details and an explicit Locate error action for formatting syntax errors, briefly highlighting the raw source without changing it. Support large files and CRLF, invalidate stale locations after edits, and preserve existing repair behavior.
- Preserve loaded search matches when navigating the regular right editor; reuse search indexes and update only the previous and current active-match decorations.
- Coalesce rapidly typed search requests before encoding and transferring large text; cancel queued requests when search closes while keeping explicit pagination immediate.
- Index long difference strings by block and serialize detail sections on demand instead of retaining full serialized copies; release readers when returning to the list while preserving full-value copying.
- Render only nearby difference rows with measured wrapping heights and continuous keyboard navigation; restore list scroll position and button focus after inspecting full values.
- Retain comparison results by batch and update counts incrementally without copying or rescanning previously loaded differences; preserve complete results and existing batch navigation.
- Compare large integers, precise decimals, and extreme exponents without rounding, and traverse deeply nested JSON iteratively while retaining equivalent-number semantics.
- Inspect full difference values on demand, page through long values, and copy entire values; release comparison and detail caches when closing the dialog.
- Abort native file streams and dropped-file reads when tabs are closed, cleared, or replaced, releasing buffers and ignoring late messages.
- Guard file selection and reads with tab-scoped task identity so late results or errors cannot overwrite newer imports; invalidate imports when tabs are cleared or closed.
- Run JSON comparisons in a dedicated worker, clear results and cancel work when inputs change, and load all differences in resumable 2,000-entry batches with navigation and a final total.
- Reuse versioned text and line indexes for editor-dialog searches and subsequent result batches, releasing cached data when editing or closing search.

## v1.0.34 - 2026-09-05

### 中文

- 重构中英文 README 首屏，突出大文件、本地处理、跨平台下载和 30 秒上手流程。
- 新增由真实 Electron 截图合成的中英文动态演示，以及用于 GitHub 分享卡片的 Social Preview 封面。
- 增加可重复执行的动态演示生成脚本，并将其接入文档截图流程。
- 将完整 Electron E2E 扩展到 Linux、macOS 和 Windows，并在发布前为每个目标执行 20MB 场景。
- 将全部 renderer 源码纳入覆盖率基线，补齐内容操作和 worker 编辑流程的关键分支测试。
- 固定生产依赖安全审计使用 npm 官方接口，并加入面向 `dev` 的 Dependabot 小版本自动维护。
- 降低 Electron 原生大文件导入的临时字符串占用，并兼容读取期间文件大小变化。
- 修复少行超长 JSON 未进入虚拟查看器及过期结构任务仍可能回传结果的问题。
- 补齐格式化 Worker、标签状态和左右搜索编排的防回归测试与覆盖率门槛。
- 在保留原有绿色辨识度的基础上适度淡化默认主题，并同步浅色和深色交互状态。
- 统一工具栏复选框的选中与未选中尺寸和基线，避免 macOS、Windows 原生控件绘制差异造成错位。
- 适度强化固定在标签栏右侧的新建加号，并保留中英文悬浮提示。
- 让 JSON 转义与反转义严格保留原始空格、缩进和换行，避免往返操作意外格式化左侧内容。
- 统一大文件左侧查看器与普通编辑器的 JSON 语法颜色和逻辑行号，并通过可转移缓冲区保证 20MB 内容转义往返仍原样恢复。
- 优化 20MB 内容的连续转义：跳过无用的重复解析，并延后可被后续操作替代的右侧大文件构建。
- 让连续大文件转换复用 Worker 文本和语义等价的格式化结果；更深层转义会同步右侧并使用分块虚拟渲染，同时让原生文件流在开始读取前先绘制进度提示。
- 移除格式化关键路径中的重复全文度量与语法扫描，复用单次编码结果，并将“结果可发送”耗时纳入 5MB/20MB 性能回归门槛。
- 让 Electron 原生导入直接把已读取的文件缓冲区转交格式化 Worker，避免 20MB 文本在渲染进程重复 UTF-8 编码。
- 关闭或清空标签时立即释放等待中的大文件结果和格式化超时定时器，避免中途退出留下大文本引用。
- 将 Worker 大文件查看缓存限制为最近两个标签，并在切回被淘汰标签时透明恢复搜索和定位能力。
- Worker 加载或通信异常时自动重建，并安全重试尚未完成的格式化请求。
- 将标签级处理状态和大文件提示移到标签栏下方，避免不同类型标签切换时标签栏上下跳动。
- 关闭大文件定位时仅释放定位索引，保留右侧查看和搜索缓存，重新启用时仍保持原有定位语义。
- Worker 重启后安全恢复未完成的搜索、定位和编辑请求，同时继续忽略旧 Worker 的迟到结果。
- 增加 Electron 冷启动预算和两轮大文件多标签内存回归，持续检测启动退化与累积内存泄漏。
- 让新建标签按钮在标签较少时紧跟最后一个标签、溢出时保持可见，并补充快捷键与标签栏空白处双击新建。
- 稳定搜索、性能记录、编辑器同步与 Worker 生命周期回调，消除 Hook 依赖告警并避免重复副作用。
- 补充拖拽导入、性能会话和编辑器模型同步的编排测试，覆盖异常文件与回调更新场景。
- 将搜索和编辑器操作改为复用挂载时提供的 Monaco API，使生产代码中的 Monaco 运行时导入点由 14 个降至 7 个。
- 稳定标签、标签附件和拖拽导入回调，并隔离标签栏与性能面板的无关重绘。
- 将编辑、对比、诊断、关于和节点操作弹窗改为按需加载，使主程序包由约 277.2 kB 降至 221.0 kB，并加入独立体积门槛。
- 增加工作区组合、弹窗装载和状态操作稳定性测试，同时移除未接入界面的浮动面板代码。

### English

- Reworked the Chinese and English README landing sections around large files, local processing, cross-platform downloads, and a 30-second quick start.
- Added bilingual animated demos assembled from real Electron screenshots and a Social Preview image for GitHub link cards.
- Added a reproducible animated-demo generator and connected it to the documentation screenshot workflow.
- Expanded the full Electron E2E suite to Linux, macOS, and Windows, with a 20MB scenario on every release target before packaging.
- Included every renderer source file in the coverage baseline and added focused branch coverage for content actions and worker edits.
- Pinned production security audits to the official npm endpoint and added Dependabot minor/patch maintenance targeting `dev`.
- Reduced temporary string allocations during native Electron imports while tolerating files that change size during reading.
- Fixed byte-large, low-line-count JSON bypassing the virtual viewer and stale structure work potentially publishing results.
- Added regression tests and coverage gates for format workers, tab state, and dual-pane search orchestration.
- Gently softened the default theme while preserving its original green character across light and dark interaction states.
- Unified toolbar checkbox sizing and baselines across checked and unchecked states to avoid native macOS and Windows rendering drift.
- Gave the fixed new-tab plus a subtle visual emphasis while retaining bilingual tooltips.
- Made JSON escape and unescape preserve original whitespace, indentation, and line breaks instead of reformatting the left pane during a round trip.
- Matched large raw-viewer syntax colors and logical line numbers to the regular editor, while using transferable buffers to preserve 20MB escape round trips exactly.
- Sped up repeated 20MB escapes by skipping redundant reparsing and deferring right-viewer builds that a subsequent transform can supersede.
- Reused worker text and semantically equivalent formatted results across consecutive large transforms; deeper escapes now synchronize through a chunked virtual viewer, while native streams paint progress before file reading starts.
- Removed duplicate full-text measurement and syntax scans from the format critical path, reused one encoded result, and added result-ready time to the 5MB/20MB regression gate.
- Passed native Electron import buffers directly to the formatting worker, avoiding a second UTF-8 encoding of 20MB text in the renderer.
- Released pending large-file results and format watchdogs immediately when tabs are cleared or closed, preventing abandoned large-text references.
- Bounded worker-side large-viewer caches to the two most recent tabs and transparently restored search and locate data when revisiting an evicted tab.
- Automatically rebuilt the worker after load or message failures and safely retried unfinished format requests.
- Moved tab-specific processing and large-file guidance below the tab bar so switching document types no longer shifts tab positions vertically.
- Preserved right-viewer and search caches when large-file locating is disabled, while rebuilding only the locate index when it is enabled again.
- Safely resumed unfinished search, locate, and edit requests after worker restarts while continuing to ignore late results from obsolete workers.
- Added Electron cold-start budgets and two-cycle large-file multi-tab memory regression checks for startup slowdowns and cumulative leaks.
- Kept the new-tab action beside fitting tabs and visible during overflow, with keyboard and blank-tab-bar double-click creation shortcuts.
- Stabilized search, performance tracking, editor synchronization, and worker lifecycle callbacks to eliminate Hook dependency warnings and avoid repeated effects.
- Added orchestration coverage for drag-and-drop imports, performance sessions, and editor model synchronization, including invalid files and updated callbacks.
- Reused Monaco APIs supplied during editor mounting for search and editor actions, reducing production Monaco runtime import sites from 14 to 7.
- Stabilized tab, tab-artifact, and drag-import callbacks while isolating the tab bar and performance panel from unrelated renders.
- Lazy-loaded edit, compare, diagnostics, about, and node-action dialogs, reducing the main App bundle from about 277.2 kB to 221.0 kB and adding a dedicated size budget.
- Added workspace composition, dialog mounting, and state-action stability tests while removing unused floating-panel code that was never connected to the interface.

## v1.0.33 - 2026-08-28

### 中文

- 在中英文 README 中补充项目从 HanJson、HanJson-vite 到 FxxkJson 的演进说明。
- 修复 Windows 工作区路径包含空格时的构建产物体积报告。
- 增加仓库换行符默认配置，保持 Windows、本地开发环境和 CI 格式一致。
- 为 Electron 打包链间接依赖的 `tmp` 安全公告增加 npm override。
- 将桌面版发布说明移至共享 Markdown 文件，避免发布工作流重复维护相同内容。
- 通过增量文本补丁、可复用 worker 产物、更严格的缓存生命周期和更少的全文扫描，降低大文件编辑开销。
- 扩充 5MB/20MB 性能回归、多标签内存、打包应用冒烟测试和跨平台发布校验。
- 优化响应式桌面工作区，加入可拖动分隔线、紧凑的溢出导航、固定标签控制、统一弹窗、上下文搜索、焦点反馈和无障碍右键菜单。
- 新增 7 种可持久化强调色及配套的浅色/深色变体，并统一组件间距、颜色、复选框对齐和交互状态。
- 补齐面板标题和大文件右键菜单的英文翻译传递。
- 新增可重复执行的 Electron 自动化，为中英文文档分别生成截图，并更新全部 README 图片。

### English

- Documented the project evolution from HanJson to HanJson-vite and FxxkJson in the Chinese and English README files.
- Fixed bundle size reporting on Windows workspaces whose paths contain spaces.
- Added repository line-ending defaults for consistent local formatting on Windows and CI.
- Added an npm override for the transitive `tmp` dependency advisory pulled in by Electron packaging.
- Moved desktop release notes into a shared Markdown file so the release workflow does not duplicate the same body text.
- Reduced large-file edit overhead with incremental text patches, reusable worker artifacts, tighter cache lifecycle management, and fewer full-document scans.
- Expanded 5MB/20MB performance coverage, multi-tab memory checks, packaged-app smoke tests, and cross-platform release validation.
- Refined the responsive desktop workspace with a draggable splitter, compact overflow navigation, fixed tab controls, consistent dialogs, contextual search, focus feedback, and accessible context menus.
- Added seven persistent accent themes with coordinated light/dark variants and normalized component spacing, colors, checkbox alignment, and interaction states.
- Completed English propagation for pane headers and large-file context menus.
- Added deterministic Electron automation for separate Chinese and English documentation screenshots and refreshed every README image.

## v1.0.25

### 中文

- 将对外项目名称和应用元数据重命名为 FxxkJson。
- 新增中英文界面切换。
- 恢复小 JSON 与大 JSON 查看器右侧排版的一致性。
- 补充开源项目所需的 MIT 许可证、贡献指南、Issue 模板、Pull Request 模板和安全策略。
- 改进发布工作流检查和发布资产校验。

### English

- Renamed the public project and app metadata to FxxkJson.
- Added Chinese / English UI switching.
- Restored consistent right-pane typography between small JSON and large JSON viewers.
- Added open-source readiness files: MIT license, contributing guide, issue templates, pull request template, and security policy.
- Improved release workflow checks and release asset validation.

## v1.0.24

### 中文

- 完成项目公开发布前的准备工作。
- 更新包元数据、应用 ID 和桌面产品名称。
- 补充发布及验证流程的仓库文档。

### English

- Prepared the project for public release.
- Updated package metadata, app id, and desktop product name.
- Added repository documentation for release and validation workflows.

## v1.0.23

### 中文

- 通过共享防回归测试保持小 JSON 和大 JSON 右侧排版一致。
- 拆分右侧编辑器右键菜单职责。
- 集中管理 worker 交互请求的清理逻辑。
- 优化大 JSON 查看器的行标题处理。
- 扩充 Electron E2E 和性能 CI 覆盖。

### English

- Kept small and large JSON right-pane typography in sync with a shared guard test.
- Extracted right editor context menu responsibilities.
- Centralized worker interactive request cleanup.
- Added large JSON viewer line-title optimization.
- Expanded Electron E2E and performance CI coverage.

## v1.0.22

### 中文

- 通过校准 JSON Path 行为提升大 JSON 定位准确性。
- 新增 JSON 对比弹窗，支持展示新增、删除和变更字段。
- 增强右侧节点操作：复制路径、key、值、紧凑或格式化 JSON，以及编辑、删除和重命名。
- 改进右侧搜索，支持最近搜索记录和固定路径。
- 从大型模块中拆分搜索快捷入口、右侧节点操作和 worker 节点编辑逻辑。
- 增加 Electron JSON 流程 E2E 覆盖。

### English

- Improved large JSON locate accuracy by calibrating JSON Path behavior.
- Added JSON compare dialog for added, removed, and changed fields.
- Enhanced right-side node actions: copy path/key/value, copy compact/formatted JSON, edit, delete, and rename.
- Improved right search with recent searches and pinned paths.
- Split search quick access, right node actions, and worker node edit operations out of larger modules.
- Added Electron JSON flow E2E coverage.
