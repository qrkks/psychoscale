# PsychoScale

PsychoScale 是一个面向公众的中英文心理自评网站。用户可以免费、免登录地完成量表，并在作答后直接查看完整结果。

## 本地运行

使用 Node.js 22.18 或更高版本与 pnpm 10.33.2。在项目根目录运行以下命令，打开终端显示的本地地址。

```sh
pnpm install
pnpm dev
```

使用 `pnpm test` 验证计分、跳题和 OSD 往返。使用 `pnpm generate` 生成可静态托管的 `apps/web/.output/public/`。

## GitHub Pages

站点地址为 [qrkks.github.io](https://qrkks.github.io/)。源码和日常开发位于 [qrkks/psychoscale](https://github.com/qrkks/psychoscale) 的 `main` 分支。GitHub Actions 验证主仓库的提交后，将提交同步到 `qrkks/qrkks.github.io` 的 `psychoscale` 发布分支。发布分支生成静态站并部署到原网址。主仓库的拉取请求也会运行测试、构建和类型检查。

如需回滚，在主仓库 `main` 撤销对应的源码提交并推送，等发布工作流成功后检查站点首页。若自动发布暂不可用，可在 `qrkks/qrkks.github.io` 的 GitHub Pages 设置中选择从 `gh-pages` 分支根目录发布，恢复切换前的 [PsychoScale 快照](https://github.com/qrkks/qrkks.github.io/commit/061456bb634522b4bf6f51076407c05394b90edc)。更早的 Pelican 首页快照位于 [`e3f4d7f`](https://github.com/qrkks/qrkks.github.io/commit/e3f4d7ff0b72c952abea4fb74ddc844d24682694)。

内部站在私有仓库维护内部 `.osd`，使用主仓库的同一份前端。配置 `PRIVATE_WORKFLOW_TOKEN` 后，主仓库 `main` 通过测试和构建的提交会触发私有仓库的 `internal.yml`，并传入同一提交 SHA。这个令牌的仓库范围为 `qrkks/psychoscale-private`，权限为 `Actions: Read and write`。题本和内部站发布密钥由私有仓库管理。

## 首页与搜索

- 首页保留站名和一个搜索入口。搜索支持量表名称、缩写和日常表达，例如「总是担心」「睡不好」「治疗费用压力」。
- 分类、筛选和分页放在搜索结果页。可在线作答的量表显示「免费自评」。仅收录档案的量表显示「查看资料」，并在来源提供语言信息时标注已收录的语言。
- 中文界面使用原来的网址，英文界面使用 [`/en/`](https://qrkks.github.io/en/)。界面语言和题目语言可独立选择。量表详情页列出可作答的语言版本，中文界面的搜索和作答入口优先链接到简体题本。

## 已收录量表

- **免费自评** · 共 69 项，其中 68 项有简体中文题本。AUDIT、ERQ、GDS-15 等采用已发布的中文题本。本站译本有独立版本号，在作答前和结果页标注「PsychoScale 中文译本 · 未经信效度验证」，结果展示按题本计分规则计算的数值。
- **人格特质** · IPIP-50 有简体中文、繁体中文和英文题本，提供大五人格的五维结果。IPIP-NEO-120 有简体中文和英文题本，提供五维和 30 个分面结果。
- **量表资料** · SCI-SC、PSS-10、ZBI-12、FCRI-SF、FACIT-COST 等人工整理资料，以及从 OpenScales 批量加入的目录。批量条目标注来源列出的语言、版本和许可，并链接到量表原页。
- **内部施测** · FACIT-COST 已提供简体中文 11 项内部版。在[量表施测进度](docs/assessment-coverage.md)中查看还需核对的目录条目。

## 批量同步 OpenScales 目录

同步使用 `curl` 读取 [OpenScales 公开目录](https://openscales.net/browse.php?repo=open)。默认只预览新增、变更、已有人工记录和源目录缺失的条目。通过 `--apply` 写入快照。

```sh
pnpm scales:sync
pnpm scales:sync --apply
pnpm scales:sync --limit 120
pnpm scales:sync --from manifest.json --apply
```

`--limit` 指批量目录的目标总数，默认为 100。同步保留已发布条目的 ID，优先使用人工目录中的同一量表。上游暂时缺失的记录保留并列入报告。为批量条目补写人工记录时，沿用它现有的页面 ID，避免已分享的链接失效。

`data/scales/catalog.json` 存放人工条目，`data/scales/openscales.json` 存放生成的快照，`data/scales/openscales.zh.json` 提供对应的中文目录名称。批量开通自评的条目另在 `data/scales/openscales-assessments.json` 关联已核验的 `.osd` 文件。同一量表新增语言版本时，在 `data/scales/assessment-versions.json` 关联独立的版本 ID 和 `.osd` 文件，共用原有目录条目。本站译本在注册记录和 OSD 元数据中设置 `translationStatus: "unvalidated"`。浏览器进入对应页面后加载题项并在本地计算所有已定义的分数。

使用 `pnpm scales:enable --from <目录>` 批量检查题型、译文、许可字段和计分。输入文件按目录 ID 命名，扩展名为 `.osd` 或 `.json`。可以重复使用 `--only <目录 ID>` 只检查指定量表。核对正式题本、许可和计分后，加 `--apply` 写入本地数据。批量自评展示计分数值和依据。

## 技术栈

### 首版 · 静态自评网站

- 使用 **Vue 3、Nuxt 和 TypeScript**。Nuxt 在构建时生成量表详情页与搜索索引，线上采用静态托管。
- 量表目录和施测文件由 Git 管理。每个量表及其具体版本都有稳定 ID。
- 用户在浏览器内作答并查看结果。计分使用独立的 TypeScript 函数，答案和分数默认不上传。首版无需运行业务后端或数据库。

### 后续 · 量表管理后台

需要多人在线录入、审核和发布量表时，引入官方 **Laravel Go**（`laravel/go`）。后台沿用量表目录和施测文件的格式，发布后触发静态站重建。

## 仓库结构

项目使用单仓库。Nuxt 静态站和 TypeScript 计分代码放在 `apps/web/`，量表目录、OSD 文件、版本与证据放在 `data/scales/`。

需要管理后台时，在同仓加入 `apps/admin/`。Laravel Go 后台有独立的 Go 模块和部署流程，审核发布后触发静态站重建。公众自评站继续采用静态托管。

## 量表数据格式

可在线作答的量表采用 **OSD（Open Scale Definition）兼容扩展**。`.osd` 文件保留标准的 `definition` 和 `translations`，由它们定义指导语、题项、选项、顺序、跳题和计分。顶层 `x-psychoscale` 记录站点所需的量表及版本 ID、译本来源、验证证据、施测许可和发布状态。[OSD 格式规范](https://openscales.net/spec.php)

- **跳题与条件。** 使用 OSD 原生的 `visible_when` 控制题目或题组的显示，使用 `all` 和 `any` 组合条件。Vue 在浏览器内执行规则。用户返回修改前序答案后，重新判断后续题目的显示状态。被跳过的题目标记为未施测，旧答案不参与后续条件判断或计分。
- **导入与导出。** 导入时校验原有的题目顺序、选项、译文、跳题和计分规则。按许可导出标准 `.osd`。如果某条规则无法等价转换，明确提示差异，并在差异影响施测或计分时停止导出。
- **仅收录档案。** 暂未开放在线施测的量表只发布目录记录，提供版本、验证证据和官方获取入口。FACIT-COST 可按此方式收录。
- **首版验证。** 用 GAD-7 校验导入导出后题项、选项和简体译文的一致性，用 WHO-5 校验分数转换的一致性，并覆盖返回修改答案后重新跳题的场景。
