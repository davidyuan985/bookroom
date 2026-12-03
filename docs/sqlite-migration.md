# PostgreSQL → SQLite 迁移与 1GB 运行交接

本轮已将本地预览切换到 SQLite。没有删除或修改原 PostgreSQL 数据库、旧附件或旧数据卷；切换前代码和环境文件备份在 Git 忽略的 `.local/before-sqlite/`，其中包含密钥，不得外发。原数据库启动脚本保留为 `pnpm db:legacy-postgres`，只用于读取旧数据/必要的回退检查；新站点不需要运行它。

## 已验证的本地迁移

- 从只读、一致性 PostgreSQL 快照导出，逐行写入新 SQLite 数据库。
- 22 张业务表、566 条记录的源字段逐条比较一致；102 个附件的大小和 SHA-256 核对通过，SQLite 完整性与外键检查通过。
- 保留用户 ID、密码哈希、会话、书籍/资料 ID、评论通知、收藏、阅读进度、发布时间、预提取正文和额度历史。
- 新增科目规范化唯一键，以及问答输入/输出 token 数字列；历史 token 值从原结果中的 usage 回填。
- 旧 PostgreSQL 迁移文件仍在 `prisma/migrations`；当前 SQLite 使用独立的 `prisma/sqlite-migrations`，不会向 SQLite 执行旧 SQL。

私有源快照和仅含统计的校验报告保存在 `.local/sqlite/`。切换后的浏览器测试会添加测试话题/打卡等数据，所以现在的记录数可以高于迁移时数字；不得为了对齐这个数字重置数据库。

## 在其他维护者电脑重做迁移

先保存原环境配置并停止网站写入，保持源 PostgreSQL 可读、原附件目录可访问。迁移工具须在源项目根目录运行，原 `DATA_DIR` 相对路径按该目录解析。迁移在维护者电脑完成，不在 1GB 云服务器上运行 PostgreSQL 和迁移任务。

```powershell
pnpm db:convert --source-env .local/before-sqlite/environment.env --out .local/sqlite/bookroom.sqlite
pnpm db:convert --source-env .local/before-sqlite/environment.env --out .local/sqlite/bookroom.sqlite --apply
```

第一条只做目标检查（可能创建空目标 SQLite 文件），不访问源数据库。第二条建立带私有权限的 NDJSON 源快照、执行 SQLite 新迁移、分批导入并逐条核验。拒绝覆盖非空业务库；失败时回滚导入，不清空目标或修改源库。工具不会自动编辑 `.env`，必须在验证通过后再修改 `DATABASE_URL`。如果新站点已产生写入，不能直接指回旧 PostgreSQL 快照，否则会丢失切换后的更新。

本地配置可用 `DATABASE_URL=file:./.local/sqlite/bookroom.sqlite`，运行时与迁移 CLI 都按项目工作目录解析相对路径。生产为 `file:/database/bookroom.sqlite`，使用独立的 SQLite 持久卷，附件仍在原 resources 卷。空站初始化执行 `pnpm db:local` 或 `pnpm db:migrate` 后 seed；已有库不要重置。构建产物、`.env`、快照及数据库文件不提交 Git、不打包外发。

## 并发和内存边界

- 只运行一个 Node 网站进程。SQLite 一个连接，WAL、外键、FULL 同步、8MiB 页缓存；所有 SQL 访问串行协调，避免读到同连接内尚未提交的修改。
- 复合写事务使用 `writeTransaction`：最多 20 个等待写入；数据库访问队列最多 128 项，等待最多 5 秒，繁忙返回 503 和 Retry-After。原 `lock` 现在校验处于该写事务内，不再调用 PostgreSQL 锁。
- 登录/注册密码计算并发 1，原算法和强度不变；问答并发 1，保留每日限额和幂等，外部模型请求不占写事务。
- 默认列表 20 条、最多 50 条；后台只读当前标签页，token 统计使用数字列聚合，不把回答正文读入 Node。
- 文件下载显式使用按字节计数的 64KiB 缓冲，取消时关闭源流；ZIP 按需加载且最多一个并发，取消后释放文件描述符。
- 默认 local 模式仍不在云端解析 PDF/图片，也不启动整理 worker。本轮没有新增截图问答。

生产容器上限 app448MiB（JS 堆224MiB）+ Caddy48MiB = 496MiB，目标是给 1GB 主机系统和 Docker 留出余量。**这不是实际 RSS 测量，也不是已经通过 1GB Linux 容量验收。** 当前机器没有 Docker 引擎，尚未提供云服务器连接，原生 Linux 镜像、实机 OOM/并发、SSH 备份往返仍需验证。

上线前需在真实 1GB 环境测冷启动、10 人浏览/下载、登录突发及一次文字问答：要求无 OOM、无非预期重启，整机 MemAvailable 至少保留 128MiB。不要在服务器构建或做 OCR；不要同时启动网站和维护 tools 容器；不要用 swap 或不断降低内存上限替代验证。备份/恢复与部署步骤见 [deployment.md](deployment.md)。

## 最终本地验证记录

- 单元 36 项、独立临时 SQLite 集成 49 项、备份/恢复专项 8 项通过。
- 最终 standalone 生产版 Chromium 16 项通过，包含旧式 EPUB、PDF 宽度稳定、DOCX、图集 ZIP、成员权限、创建科目详情跳转、上传补传和后台切页。
- TypeScript、生产构建、原生 SQLite/图片库加载探针、依赖审计及差异空白检查通过。已修复生产包缺失图片 DLL 的问题，并把对应本地/平台库纳入追踪。
- 本地十个并发只读请求全部 200、合计约 55ms；健康接口 204。Windows 生产进程曾观察到约 189MiB 工作集，此值不是完整峰值或 Linux RSS 结论。
- 浏览器上传测试使用临时测试管理员，避免反复消耗真实管理员当天的上传配额。临时用户及关联测试记录结束时清理；其他原有浏览器夹具仍按原约定添加话题/打卡并下架阅读测试资源，请在开发环境运行。
- 本轮没有新增真实模型调用、没有云端部署、没有提交整个初始工作区。保留本地生产预览；未来修改代码可用 `pnpm dev`，预览生产进程占用 3000 端口时先停止它。
