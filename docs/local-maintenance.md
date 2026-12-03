# 本地维护、云端轻量运行

当前默认模式为 `CONTENT_PROCESSING_MODE=local`，缺省或误拼值也按 local 处理。普通成员上传在界面和 API 同时关闭；成员仍可创建科目、阅读、下载、发起求资料和讨论。管理员保留原有核对/发布/补传入口。

## 推荐日常流程

1. 在维护者电脑下载资料，让 agent 阅读、确定科目、填写学期/类型/答案状态，准备 JSON 清单。不会自动把模型猜测当作已确认答案。
2. 执行 `pnpm content:import --manifest 清单.json --dry-run` 检查文件与哈希。正文提取在 apply 时执行；dry-run 不发网络请求。
3. 执行 `pnpm content:import --manifest 清单.json --apply`。工具在本地提取文字，上传原文件及与 SHA-256 绑定的正文片段，不触发云端模型整理；默认保留草稿。
4. 核对后在网站发布，或按明确确认的清单追加 `--publish`。重复执行同一清单复用原记录，也可补传预提取正文；改变标题等元数据时须遵循既有 key 幂等约定。

凭据沿用 `BOOKROOM_IMPORT_TOKEN` 和 `IMPORT_BASE_URL`，令牌在管理页生成，仅放在维护者电脑。远程必须 HTTPS。密钥不要写进清单。

```json
{
  "version": 1,
  "items": [
    {
      "key": "agri-2026-summary-1",
      "title": "现代农业概论复习总结",
      "kind": "COURSE",
      "courseSlug": "modern-agriculture",
      "file": "./总结.pdf",
      "materialType": "SUMMARY",
      "term": "2026 秋",
      "answerStatus": "UNKNOWN",
      "scope": "适用于本学期课程，未覆盖所有考试范围"
    }
  ]
}
```

扫描件、图片或特殊 EPUB 无法提取时，在本地 OCR/人工核对，再在对应条目增加 `textFile:"./核对后的正文.txt"`（UTF-8）。相对路径按清单目录解析。系统对原文件计算哈希，正文随该原文件提交；建议保留来源和页码信息。当前纯文本侧文件定位显示“正文/段落”，不能承诺精确跳回原 PDF 页码。清单支持单张 JPG/JPEG/PNG/WebP（20MiB 上限），多图组仍用目录扫描或管理员维护。

`pnpm content:scan --dir 本地目录 --apply` 也会在本地提取正文并上传；不再自动启动云端整理。图片组无自动 OCR，没有正文时保留阅读与下载。不要在云服务器上运行这两个提取工具。

## 已有本地资料补齐

仅针对维护者本机的数据库和 `DATA_DIR`（非远程站点）：

```powershell
pnpm content:prepare --dry-run
pnpm content:prepare --apply
```

工具串行处理已有完整附件，跳过已有非空有效正文缓存，不修改原文件、资源 ID、发布状态、收藏或评论。先核对磁盘上的文件哈希，只写入预提取正文缓存。不调用任何模型，未收到 Key 也能运行。扫描图和特殊编码可能得到空结果，不等于文件损坏；保留原文件并使用本地 OCR 补齐。

远程已有资料可通过重跑其原始清单补齐正文；也可由管理员调用 `PUT /api/admin/assets/:id/text`。导入令牌使用 `PUT /api/imports/:id/text`，仅可维护自己导入的资料。JSON 为 `{sha256,chunks:[{locator,text}],truncated}`；最多 60 段，每段 2000 字符、locator 200 字符，请求仍受 128KiB 总限额。CLI 自动把请求控制在 110000 字节以内，超出标记 truncated。分片 ID 由服务器生成，不能由客户端指定。原文件未完成或哈希不符会拒绝。

## 云端执行边界与内存

- local 模式只读预提取缓存，不进行 PDF/EPUB/Office 解压、OCR 或图片分析；问答缺少文字时返回明确提示，不建模型尝试记录、不请求模型。
- 保留原来的 8192 字节文本上下文、最近两轮、输出 800 tokens、每日/并发限额。使用管理员准备好的文字片段请求远程 DeepSeek。
- 解析依赖仍在仓库中，供本地工具或显式 cloud 模式使用；sharp、PDF.js、canvas 分析代码按需加载，local 问答不会触发这些代码。
- Compose 仅常驻一个 Node app 和 Caddy，不再定义 PostgreSQL 或 worker。替换旧 Compose 前先用旧配置停止 worker、app 和 db；保留原 PostgreSQL 卷及凭据，按 [SQLite 迁移说明](sqlite-migration.md) 转换核对资料。
- 默认容器上限：app **448MiB**（V8 heap **224MiB**）+ Caddy **48MiB** = **496MiB**；SQLite 文件在独立 `sqlite_database` 卷，原附件仍在 `resources` 卷的 `/data`。上限不是实测占用，本机库、Buffer、系统和 Docker 仍需要内存。
- 面向不超过 10 位同学同时使用的 1GB Linux 方案；实际 RSS、OOM 和并发稳定性尚未在 Linux 1GB 验证。服务器不运行构建或本地提取工具。tools 上限 448MiB，只按需运行；执行迁移、维护和备份前停 app，不与其他写入工具同时执行。详细操作见 [部署说明](deployment.md)。

历史云端整理代码保留用于兼容，1GB 部署保持 local 模式，当前 Compose 不提供 worker/profile。默认启动本地 worker 命令会提示无需运行并退出。资料解析、OCR 和正文核对都在维护者电脑完成。

## 本轮进度

此前已在本机对 31 份尚无正文的附件运行本地提取，另 1 份已有缓存被保留；其中部分扫描 PDF、PPTX、特殊 EPUB 没有可用文字，不能据此声称它们已支持问答。资料阅读和原文件下载保留。本轮 SQLite 转换及核验以 [迁移说明](sqlite-migration.md) 和实际执行记录为准，原 PostgreSQL 保留。

当前默认方案取代前一份 `HANDOFF-2026-11-29.md` 中“云端 worker 常驻”和“成员自上传”的描述；该报告仍可用作原有实现的历史记录。后续仍需补 OCR 正文、真实 Docker 备份恢复演练及 Linux 1GB 内存验证。
