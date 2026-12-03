# 部署到 Ubuntu / Debian

目标为不超过 10 位同学同时使用的 1GB Linux 小服务器，资料在维护者电脑预处理，浏览器解析电子书。常驻服务只有一个 Next.js Node 进程和 Caddy，数据库使用 SQLite。**1GB 是待实机验证的容量目标，当前没有 Linux 1GB 的 RSS、OOM 或并发稳定性实测，不能据此承诺上线容量。** 需要 Docker Engine、Compose v2、指向服务器的域名和 80/443 端口；按服务器地区核验域名上线条件。

## 构建与传输

在开发机上构建 Linux 镜像，不在 1GB 服务器构建。以下针对 Linux amd64；ARM 需单独构建并验证对应架构。Dockerfile 使用 Node.js 24，构建阶段提供 Python、make、g++，用于原生 `better-sqlite3` 的编译；构建阶段和 standalone 运行阶段均执行内存 SQLite 打开/查询检查，缺少原生库会直接构建失败。

```sh
docker build --platform linux/amd64 --target runner -t bookroom:latest .
docker build --platform linux/amd64 --target tools -t bookroom-tools:latest .
docker save -o bookroom-images.tar bookroom:latest bookroom-tools:latest
scp bookroom-images.tar user@server:/srv/bookroom/
```

把 `compose.yaml`、完整 `deploy/` 和 `.env.example` 一起传到 `/srv/bookroom`。镜像不包含 `.env`、本地数据库或用户附件。更改站点名时增加构建参数 `--build-arg NEXT_PUBLIC_APP_NAME=你的名称`。

## 配置与首次启动

复制 `.env.example` 为 `.env`，执行 `chmod 600 .env`，填写：

- `DATABASE_URL=file:/database/bookroom.sqlite`：Compose 固定为这一绝对地址，数据库在独立的 `sqlite_database` 卷。
- `DATA_DIR=/data`：继续使用原来的 `resources` 卷，不改附件目录或文件 ID。
- `APP_URL=https://你的域名`、`APP_DOMAIN=你的域名`，不附加路径。
- `ADMIN_USERNAME`、`ADMIN_PASSWORD`、`ADMIN_NICKNAME`：首次管理员资料，使用长且唯一的密码，示例占位密码会被拒绝。
- `CONTENT_PROCESSING_MODE=local`：保持本地整理模式，不启动任何云端解析或整理 worker。
- 可选 `DEEPSEEK_API_KEY`、`DEEPSEEK_MODEL=deepseek-flash`、`DEEPSEEK_BASE_URL=https://api.deepseek.com`。Key 只放服务器 `.env`；留空仍可阅读、下载和手动维护。

空白新站点：

```sh
cd /srv/bookroom
docker load -i bookroom-images.tar
docker compose config --quiet
docker compose run --rm --no-deps tools pnpm db:migrate
docker compose run --rm --no-deps tools pnpm db:seed
docker compose up -d app caddy
docker compose ps
curl --fail --silent --show-error http://127.0.0.1:3000/healthz
```

`/healthz` 正常时返回 204，数据库不可用时返回 503；容器使用 curl 检查该轻量端点，不额外启动一个 Node 进程。应用端口默认仅绑定宿主机 `127.0.0.1:3000`，可用 `APP_PORT` 修改回环端口；对外 HTTPS 由 Caddy 提供。首次检查证书、管理员登录、邀请码注册、PDF/EPUB/TXT 阅读、下载、进度、评论、通知和私人打卡隔离。

## 已有 PostgreSQL 站点切换

不要把 `db:migrate` 当成 PostgreSQL 到 SQLite 的资料转换命令。先保留旧 `.env`、镜像、Compose 配置、PostgreSQL 备份及附件，并冻结旧站点写入。按 [SQLite 迁移说明](sqlite-migration.md) 把旧数据导入一个全新的 SQLite 文件，核对所有表的记录、字段、关联、文件 ID 及附件 SHA-256 后，再放入新 `sqlite_database` 卷并切换应用。旧 PostgreSQL 和旧卷保持不变；切换后的新写入不会自动回流 PostgreSQL，恢复旧站点前需先评估这些写入。

更新后的 Compose 不再定义 PostgreSQL 或 worker 服务。替换旧 Compose 前，用旧配置停止 `app`、`worker` 和 `db`，避免旧进程继续写入或占用 1GB 内存。保留相同的 `COMPOSE_PROJECT_NAME` 以复用原 `resources` 卷；改变项目名会创建另一套卷。新配置保留旧 `database` 卷声明，但不会读写或删除其内容。不要使用 `down -v`、`volume prune` 或删除旧卷。

## 内存与日常维护

默认内存上限：app **448MiB**（V8 heap **224MiB**）+ Caddy **48MiB** = **496MiB**。heap 只覆盖 JavaScript 堆，SQLite、本机库、Buffer 和文件缓存仍计入容器/主机内存；镜像内 `runner` 与 `tools` 阶段均设置 `MALLOC_ARENA_MAX=2` 以抑制 glibc 多线程内存池碎片。上限不是实测占用，系统、Docker 和缓存还需要空间。tools 是按需容器，上限 448MiB；执行迁移、维护或备份前停 app，避免业务与 tools 同时争用内存。服务器不执行构建、OCR、文件解析或云端整理 worker。

附件配额默认 10GiB、磁盘可用空间下限默认 5GiB（低于下限拒绝新导入），可通过环境变量 `STORAGE_QUOTA_GIB` 和 `STORAGE_FREE_FLOOR_GIB` 按 GiB 调整。隐藏资料仍占容量，系统不会擅自删除书籍。日志按 10MB × 3 份轮转。观察：

```sh
docker stats --no-stream
docker compose logs --tail=100 app caddy
df -h
```

迁移和维护前先确认 app 是否正在运行；只在原本运行时重启它。下面是正常在线站点的维护示例：

```sh
docker compose stop --timeout 30 app
docker compose run --rm --no-deps tools pnpm maintenance
docker compose start app
```

维护会清理过期会话、失效上传租约、超过 24 小时且未引用的内部临时文件，并将超过 30 天的非待处理智能问答结果正文字段归档为 `{ "archived": true }`（保留 token 计数与状态），同时执行 `PRAGMA wal_checkpoint(TRUNCATE)` 收缩 WAL 与 `PRAGMA optimize`。如需整理数据库空闲页，可额外传入 `--vacuum`（如 `docker compose run --rm --no-deps tools pnpm maintenance -- --vacuum`），**执行 `--vacuum` 前必须先停止 `app`，且磁盘需预留约等于当前数据库大小的临时空间**。不要同时运行维护、迁移、导入、备份或其他 SQLite 写入工具。备份脚本之间使用 `.backups/sqlite-maintenance.lock` 串行执行；其他维护工具不受此锁保护，需由维护者统一安排。异常断电留下锁目录时，确认没有离线操作仍在执行，再人工移除该空锁目录。

## 更新

先完整备份并保留上一版镜像。在开发机构建新镜像，传输后执行：

```sh
docker compose stop --timeout 30 app
docker load -i bookroom-images.tar
docker compose run --rm --no-deps tools pnpm db:migrate
docker compose up -d app caddy
```

迁移失败时先检查原因，再决定启动哪一版，避免自动运行不兼容的代码。数据库回滚需结合迁移兼容性和切换后的新写入评估。全程保留 PostgreSQL 原卷和历史备份。确认新版稳定后，可执行 `docker image prune` 清理悬空镜像以节省磁盘，只保留上一版镜像，**不要加 `-a` 或 `--volumes`**。

## 每日 SQLite 备份

在服务器执行 `sh deploy/backup-db.sh`。脚本记录 app 原先是否运行，停止 app，使用 SQLite 连接执行 `wal_checkpoint(TRUNCATE)` 和 `quick_check`，关闭连接后复制数据库；成功后原子发布 `.backups/db/时间.sqlite`。成功或失败都会恢复 app 原来的运行状态；恢复服务失败会返回错误并提示人工处理。

脚本保留最近约 7 天的本脚本 SQLite 快照，不清理旧 PostgreSQL dump。数据库备份不含附件，不能替代完整异机备份。**不要在应用运行时只复制 `.sqlite` 主文件；未合并的 WAL 可能包含已提交数据。** 不要手动删除 WAL/SHM 文件。

需要定时执行时，可自行配置服务器管理员 crontab。例如服务器使用 UTC 时：`0 19 * * * cd /srv/bookroom && sh deploy/backup-db.sh` 对应北京时间次日 03:00。这里不会自动创建计划任务。备份会造成短暂停机；完整导出停机覆盖附件传输全过程。

## 完整异机备份（兼容 Windows）

先确认管理员电脑可以用密钥登录 `ssh user@server`，端口和密钥写入 SSH 配置。在本地项目执行：

```sh
pnpm backup:export --host user@server --dir /srv/bookroom --out .backups/bookroom-2026-11-29.tar
```

本地 Node 使用二进制管道接收 SSH 输出，同名目标不会覆盖。不要用旧版 PowerShell 的文本重定向传 tar。服务器脚本停止 app，检查点合并并关闭 SQLite 后只复制一份数据库到 tools 临时目录，再将 `database/bookroom.sqlite` 和 `data/UUID.blob`、`data/UUID.part` 直接流式传输；不会在服务器再生成一份完整附件归档。tools 临时空间只需容纳数据库。其他 SQLite 写入工具须全部停止。Caddy 保持运行，期间请求可能返回服务不可用。

归档含成员与私人记录，保存到管理员控制的加密磁盘；`.env` 和模型密钥不在归档内，需另行安全保存。程序会保留原 app 状态；原本已停止的 app 不会被备份自动启动。

## 在空卷恢复演练

使用另一个空部署目录、独立 `COMPOSE_PROJECT_NAME` 和全新持久卷。准备匹配备份版本的镜像、配置和完整 `deploy/`，确保新 `sqlite_database` 与 `resources` 都为空。不要对生产卷执行恢复。演练站点如需启动，另设域名和 `APP_PORT`；同机已有 Caddy 时不要再绑定同一 80/443。

```sh
sh deploy/restore-backup.sh /absolute/path/bookroom-backup.tar
```

恢复先校验整个未压缩 ustar 归档：只接受一个 SQLite 数据库及固定 UUID 附件命名，拒绝路径穿越、重复项、符号/硬链接、设备、PAX/GNU 路径扩展、损坏校验和与截断。数据库或附件目录有任何内容（包括隐藏文件、空数据库、WAL/SHM）都会拒绝，不覆盖原文件。通过后按固定路径流式恢复并运行 SQLite `quick_check`。只支持本轮 SQLite 备份格式，旧 PostgreSQL dump 请用旧版流程在独立 PostgreSQL 恢复后再转换。

恢复保持 app 原来的运行状态；新部署原本没运行就保持停止。使用与备份匹配的版本核对，再在 app 停止时执行所需 `db:migrate`，最后启动 app。抽查登录、所有附件哈希、课程资料、讨论、阅读进度及私人打卡后再开放访问。失败可能留下部分新文件以供诊断；不要在这些非空卷重试，改用另一组新空卷。

## 目标服务器只读核对（2026-12-02）

- 系统与规格：Ubuntu 24.04 x86_64，物理内存 1613MiB（`available` 约 856MiB），已配置 2GiB swap。
- 磁盘与共用情况：根分区共 40G、剩余约 19G，与 `paper_management` 共用同一主机磁盘。
- 并存服务占用：`paper_management` 当前三个容器实占约 140MiB，配额上限合计 480MiB。
- 端口与反代约束：宿主机 Nginx 已占用 80/443 端口，因此部署时**不能直接启动本项目的 `caddy` 容器**，需要改由宿主机 Nginx 反代 `127.0.0.1:3000`（具体域名或路径接入方式待定）。
- 共用磁盘存储建议：为与现有服务稳妥共存，建议在生产 `.env` 设置 `STORAGE_QUOTA_GIB=6`、`STORAGE_FREE_FLOOR_GIB=4`。

## 通过宿主机 Nginx 接入（与现有站点并存）

`compose.yaml` 中 `caddy` 已移至 `profiles: [caddy]`。在已有宿主机 Nginx 的服务器上，只需启动 `app`：

```sh
docker compose up -d app
```

然后使用 `deploy/nginx-bookroom.conf.template` 渲染独立的 Nginx 站点配置（不改动现有 `/etc/nginx/sites-enabled/mc` 与 `/etc/nginx/conf.d/modeling-library-public.conf`）：

- **方案 A（独立域名，推荐）**：`BOOKROOM_LISTEN_PORT=443`、`BOOKROOM_SERVER_NAME=你的域名`、配置对应域名证书；
- **方案 B（同 IP 独立端口，如 `9443`）**：`BOOKROOM_LISTEN_PORT=9443`、`BOOKROOM_SERVER_NAME=47.80.27.104`、复用现有 IP 证书路径，并确认云安全组放行对应端口（避开已占用的 `8443`）。

```sh
export BOOKROOM_LISTEN_PORT=9443 BOOKROOM_SERVER_NAME=47.80.27.104 BOOKROOM_APP_PORT=3000
export BOOKROOM_SSL_CERT=/etc/letsencrypt/live/modeling-library-ip/fullchain.pem
export BOOKROOM_SSL_KEY=/etc/letsencrypt/live/modeling-library-ip/key.pem
envsubst '${BOOKROOM_LISTEN_PORT} ${BOOKROOM_SERVER_NAME} ${BOOKROOM_SSL_CERT} ${BOOKROOM_SSL_KEY} ${BOOKROOM_APP_PORT}' \
  < deploy/nginx-bookroom.conf.template > /etc/nginx/conf.d/bookroom.conf
nginx -t && systemctl reload nginx
```

如将本机已迁移好的 SQLite 与附件上传作为线上初始数据：先在本机停止预览进程并对 `.local/sqlite/bookroom.sqlite` 执行 `wal_checkpoint(TRUNCATE)`，再将数据库与 `data/` 传至服务器，在 `app` 停止状态下分别导入 `sqlite_database`（`/database/bookroom.sqlite`）和 `resources`（`/data/`）卷后执行 `docker compose run --rm --no-deps tools pnpm db:migrate`，最后启动 `app`。

## 已验证与待验证

本机备份测试：`node --test deploy/backup.test.mjs deploy/offline.test.mjs`，涵盖 WAL 已提交数据、数据库/附件恢复、危险归档拒绝、非空目录保护，以及模拟 app 原先运行/停止时成功和失败的状态恢复；shell 脚本另有语法检查。

Linux amd64 Docker 镜像构建、真实 Docker 卷与 SSH 完整往返、Caddy 自动证书、Linux 1GB 内存/OOM/并发压力仍需实际服务器验证。本轮没有连接或部署到用户服务器。
