# 书房社区

面向跨专业同学的小范围邀请制社区。默认由管理员在本地用 agent 整理并导入已有文章、书籍和课程资料，同学在云端找资料、阅读、下载、提问讨论和打卡。项目名可通过 `NEXT_PUBLIC_APP_NAME` 修改。当前维护流程见 [本地维护说明](docs/local-maintenance.md)。

## 已实现

- 邀请注册、密码登录、管理员与成员权限、账号停用及会话撤销。
- 成员自行创建科目（名称去重、自动关注）、课程关注、资料分类、关键词搜索、收藏、资源介绍与来源。
- 课程资料、书籍文章和通用资料分区；科目别名、原文件名搜索与学期、资料类型、答案状态筛选。
- PDF／EPUB／TXT／DOCX 和图片组在线阅读，按成员保存进度；所有已发布资料均可下载原文件，图片组支持 ZIP 下载。
- 管理员统一导入和维护、补传、图片排序、草稿核对发布；普通成员通过求资料话题提出需求。
- 科目内复习资料包、缺失资料清单、求资料话题、附资料回复与通知。
- 资料问答侧栏，提供当前资料引用，限制上下文、历史轮数、输出和每日用量；后台查看整理队列、失败任务与用量。
- 独立话题、两层回复、提及、通知、问题解决标记、举报处理。评论分页及通知定位。
- 北京时间每日打卡，可设为私人记录；每日赠语排期。
- 后台管理邀请码、导入令牌、课程、内容、成员、赠语与举报。
- Agent 批量导入 CLI 及本地资料文件夹扫描：预检查、流式上传、SHA-256 校验、幂等重试、草稿与发布。
- 面向最多 10 位同学同时使用的 1GB SQLite 容器方案，以及离线备份、恢复与维护脚本；Linux 1GB 实测仍待完成。

未包含：作品创作编辑器、完整 OCR、Office 转 PDF、私信、划线批注与全站排行榜。DOCX 为浏览器排版预览，复杂公式、字体和分页可能与 Word 不同，预览失败时可查看简化正文或下载原文件。PPTX、XLSX 可下载并参与文本问答，暂不提供版式预览。

## 本地启动（Windows / Node.js 24）

1. 安装 Node.js 24 和 pnpm 10。运行 `pnpm install`。
2. 新建根目录 `.env`，填写下列本地配置。管理员密码自行设置，至少 10 个字符。此文件不会进入 Git。

```dotenv
DATABASE_URL=file:./.local/sqlite/bookroom.sqlite
APP_URL=http://127.0.0.1:3000
DATA_DIR=./data
ADMIN_USERNAME=admin
ADMIN_NICKNAME=书房管理员
ADMIN_PASSWORD=REPLACE_WITH_YOUR_LOCAL_PASSWORD
```

3. 初始化本地 SQLite 目录：

```powershell
New-Item -ItemType Directory -Force .local/sqlite
```

4. 执行：

```powershell
pnpm db:generate
pnpm db:local
pnpm db:seed
pnpm dev
```

打开 [本地书房](http://127.0.0.1:3000)，使用 `.env` 中设置的管理员账号登录。重复执行 `db:seed` 不会重置已有账号密码。

SQLite 文件相对项目根目录解析；生产 Compose 使用独立 `sqlite_database` 卷中的 `/database/bookroom.sqlite`。已有 PostgreSQL 资料不能直接运行迁移代替转换，先按 [SQLite 迁移说明](docs/sqlite-migration.md) 导出、转换并核对；保留旧 `.env`、数据库、附件及原始 ID。旧 `.local/postgres` 和生产 `database` 卷不自动删除。

如需体验内容，在网站启动后执行 `pnpm demo`。该命令仅允许本机环境，会导入三份明确标注的原创演示内容、共同课程和演示赠语；生产初始化不自动插入示例数据。

## 智能整理与问答

在根目录 `.env` 填写以下服务端配置；不要提交 Key，也不要设置为 `NEXT_PUBLIC_` 开头的变量：

```dotenv
DEEPSEEK_API_KEY=你的密钥
DEEPSEEK_BASE_URL=https://api.deepseek.com
DEEPSEEK_MODEL=deepseek-flash
```

官方 API 的模型标识是 `deepseek-flash`，当前对应 V4.1 Flash。配置后重启网站。默认 `CONTENT_PROCESSING_MODE=local`：网站只使用已准备正文回答问题，不解析原文件、不发送图片给模型、不启动整理 worker。没有正文时提示联系管理员，不调用模型、不扣站点提问次数。未配置 Key 仍可阅读、下载和使用社区。

问答每次仅选当前资料的预提取片段，全部文本上下文（含系统提示和最近两轮历史）不超过 8192 UTF-8 字节；问题最多 500 字符、输出最多 800 tokens，关闭深度思考。问答每人每天 50 次、全站 200 次，最多同时处理 1 个问题。已调用的失败尝试也计数，额度按北京时间刷新。

问答不会联网或调用其他资料，证据不足时应明确说明；同学仍应核对原文。选中的文字片段会发送至配置的 DeepSeek 服务。1GB 部署保持 `CONTENT_PROCESSING_MODE=local`，Compose 不提供常驻云端解析 worker。

## 管理员维护资料

推荐本地 agent 整理元信息后使用清单工具导入原文件及正文。“维护资料”仅向管理员开放，便于核对、补传和发布；直接通过网页上传不会触发云端提取正文。科目仍可由成员自行创建，成员可以发起求资料。

一次最多 20 个文件。文档单文件最多 200MiB，TXT 最多 10MiB；图片单张最多 20MiB、2000 万像素，一组最多 20 张和 100MiB。解析和模型分析另设更小的上限，超限仍保留原文件下载。每位成员每天最多创建 20 份上传资料。

## 扫描本地资料目录

使用百度网盘客户端将资料下载完成后，再扫描本地文件夹。当前没有共享链接自动下载器；不保存网盘登录信息，也不绕过提取码或客户端下载流程。

```powershell
pnpm content:scan --dir "D:/课程资料" --dry-run
pnpm content:scan --dir "D:/课程资料" --apply
```

默认只生成 `.local/folder-import/review.json`，不发送网络请求。支持受限解包 ZIP、中文文件名、目录内图片成组、扫描内重复内容跳过；`--apply` 使用管理员账号向 `IMPORT_BASE_URL` / `APP_URL` 上传草稿，并在本地提取正文一并上传。最终仍需核对发布。重复扫描复用草稿；不要扫描整个下载盘。

## 让 agent 按清单导入资料

1. 管理员进入“管理书房 → Agent 导入”，创建导入令牌；在“共同课程”中提前创建课程。
2. 在 agent 所在电脑设置 `BOOKROOM_IMPORT_TOKEN`、`IMPORT_BASE_URL`。正式站点必须使用 HTTPS，只有本机允许 HTTP。
3. 按 [示例清单](examples/manifest.json) 准备 JSON；文件路径相对于清单目录解析，也支持绝对路径。

```powershell
pnpm content:import --manifest ./examples/manifest.json --dry-run
pnpm content:import --manifest ./examples/manifest.json --apply
pnpm content:import --manifest ./examples/manifest.json --apply --publish
```

默认只做预检查。`--apply` 导入草稿，`--publish` 必须与 `--apply` 一起使用。输出逐条结果，任何条目失败时退出码为 1；重跑同一清单可续传，已完成内容不重复发布。管理员下架的内容不会被重试自动恢复。

清单根节点为 `{version:1,items:[...]}`，条目必填 `key,title,kind,file`，可选 `author,description,source,tags,courseSlug`。`kind` 为 `COURSE`、`GENERAL` 或 `LITERATURE`；课程资料必须填写已存在的 `courseSlug`。`key` 在同一管理员名下稳定且唯一；修改文件或元信息时使用新 key，或在后台编辑已导入内容的介绍。

支持 `.pdf .epub .txt .docx .pptx .xlsx .jpg .jpeg .png .webp`，每条一个主文件。可选 `textFile` 提供本地 OCR 后的 UTF-8 正文，也可填写资料类型、学期和适用说明。文档最多 200MiB，TXT 最多 10MiB，图片最多 20MiB。令牌仅用于自己的资源导入和预提取正文维护，不具备成员管理或私人内容访问能力，随时可撤销。

## 验证

```powershell
pnpm test
pnpm test:integration
pnpm typecheck
pnpm build
pnpm audit --prod
```

浏览器测试需要数据库、管理员和网站已经启动，且与 `.env` 保持一致：

```powershell
pnpm exec playwright install chromium
$env:TEST_USERNAME='admin'
$env:TEST_PASSWORD='你的本地管理员密码'
pnpm test:e2e
```

集成测试使用独立的 SQLite 测试库和夹具，不重置开发资料库；模型使用本地模拟服务。浏览器测试会添加话题和打卡，导入的阅读测试文件在结束时下架。请使用开发数据库运行。压力烟雾检查：`pnpm exec tsx scripts/smoke.ts`。备份恢复检查：`node --test deploy/backup.test.mjs deploy/offline.test.mjs`。

## 生产部署与备份

详见 [部署说明](docs/deployment.md)，接口约定见 [API 文档](docs/api-contract.md)。常驻 app 448MiB（V8 heap 224MiB）+ Caddy 48MiB，SQLite 与附件分卷保存；这是配置上限，1GB Linux 的实际 RSS、OOM 和并发稳定性仍待实测。迁移、备份和维护前停止 app，tools 只按需运行。离线备份先合并 WAL 并关闭数据库，再流式传输数据库快照和附件；禁止运行中仅复制主数据库，也不要删除旧 PostgreSQL 卷。已有服务器的 SSH 和域名尚未配置到项目中，仓库不含生产凭据。
