<p align="center"><img src=".github/assets/icon.png" width="76" alt="Prometheus"></p>

<h1 align="center">Prometheus Web</h1>

<p align="center"><b>面向云端 AI（Muse / Hark）与深度阅读者的公开视频知识库</b></p>

<p align="center">
  <a href="#首次使用绑定-cloudflare">首次绑定 Cloudflare</a> ·
  <a href="#给-muse--hark-的一句话指令">云端 AI 工作流</a> ·
  <a href="#pdc-平行数据通道规范">PDC 文件规范</a> ·
  <a href="#本地-mdx-词典与生词本">MDX 词典打包</a> ·
  <a href="#本地预览与测试">本地预览与测试</a>
</p>

---

**Prometheus Web** 将 **B 站、YouTube 与抖音（支持直接粘贴整段抖音分享口令或短链）** 视频沉淀为可长期精读的公开知识库。你只需把视频链接或分享口令发给 **Muse、Hark** 等云端 AI，AI 按仓库内置的深度工作流自动免 Cookie 解析视频、抽取关键教学画面与转写字幕，直接使用自身模型产出**图文并茂的深度长文总结（嵌入关键板书/幻灯片截图与矢量示意图，晓以生动）**、**分支详实的思维导图**与**精校/双语字幕**，并一键部署到 **Cloudflare Workers Static Assets**——全程**无需配置任何大模型 API Key**，也无需维护常驻后端服务器。

站点顶层直接呈现三大核心公开视图（**文章总结 · 思维导图 · 字幕**），底层严格遵循 **PDC（Parallel Data Channel，平行数据通道）** 协议将人类交互阅读通道与 AI 纯文本检索通道清晰分离。

---

## 首次使用：绑定 Cloudflare

第一次把本项目交给云端 AI（Muse / Hark）时，AI 会自动运行 `npm --prefix app run check:cf` 检查部署绑定状态。若尚未绑定，按以下任一方式完成一次绑定即可：

### 方式 A · Git 自动部署（推荐，零密钥落盘）

1. 打开 Cloudflare Dashboard → **Workers & Pages → Create → Connect to Git**，连接本仓库。
2. 填入构建参数：

| 配置项 | 值 |
| --- | --- |
| Worker 名称 | `prometheus-web` |
| 生产分支 | `Prometheus_web` |
| 根目录 | `app` |
| 构建命令 | `npm run build:web` |
| 发布命令 | `npx wrangler deploy` |
| 监听路径 | `content/**` 与 `app/**` |
| 环境变量 | `NODE_VERSION=22.23.3` |

3. 拿到生产域名后，记录到仓库根目录的 `site.json`：

```bash
npm --prefix app run check:cf -- --bind https://prometheus-web.<你的子域>.workers.dev
```

此后云端 AI 只需提交并推送 `content/<id>/`，Cloudflare 即自动完成校验与上线。

### 方式 B · Wrangler CLI 直接部署

在终端执行 `npx --prefix app wrangler login` 完成账号授权，或在云端 AI 环境中配置 `CLOUDFLARE_API_TOKEN`，即可直接运行：

```bash
npm --prefix app run deploy:web
```

---

## 给 Muse / Hark 的一句话指令

仓库根目录已内置自动识别契约 [`AGENTS.md`](AGENTS.md)、[`CLAUDE.md`](CLAUDE.md) 与 [`skills/prometheus-publish/SKILL.md`](skills/prometheus-publish/SKILL.md)——Hark、Muse、Claude Code 等 Agent 接入本 GitHub 仓库（`Prometheus_web` 分支）后会自动获知：**所有视频成品统一写入 `content/<slug>/` 并直接 `git push` 触发 Cloudflare 自动部署**。日常只需直接把 **B 站、YouTube 或抖音分享链接/口令** 发给它（或点击网页右上角 `PDC` 按钮一键复制入库指令）：

> 连接我的 GitHub 仓库 `https://github.com/HAMBURGER31522/Prometheus_web-`（分支 `Prometheus_web`），按根目录 `AGENTS.md` 把这条视频（支持 B 站 / YouTube / 抖音口令）入库发布：首次先跑 `check:cf` 确认 Cloudflare 绑定状态，用你自己的模型产出图文并茂的深度长文总结（抽取关键视频画面存入 `assets/` 插入正文辅助理解）、分支详实的思维导图与精校/双语字幕，写入 `content/<slug>/` 校验后直接 push 到 GitHub 上线并给我永久阅读链接。

### 云端 AI 内部执行链路（零 API Key）

```bash
# 0. 首次检查 Cloudflare 绑定状态
npm --prefix app run check:cf

# 1. 规范化 B 站（含分 P / b23.tv）/ YouTube / 抖音（含整段分享口令与 v.douyin.com 短链）并在 content/ 查重
uv run --locked prometheus check-source "$VIDEO_URL" --content content

# 2. 启动深度生成工作流（宿主 AI 通过 --agent-jobs 直接接管全部写作、导图细化与双语纠错，无需填任何 API Key）
uv run --locked prometheus generate "$VIDEO_URL" --data-dir "$DATA_DIR" --agent-jobs "$JOB_ROOT" --asr cloud

# 3. 导出 PDC 公开产物至 content/，校验并构建静态站
uv run --locked prometheus export-web --data-dir "$DATA_DIR" --out "$PWD/content" --id "$ITEM_ID"
npm --prefix app run check:content
npm --prefix app run build:web
```

---

## PDC 平行数据通道规范

所有公开内容唯一存放在 `content/<id>/` 下，构建期由 [`app/scripts/build-content.mjs`](app/scripts/build-content.mjs) 自动生成双通道产物：

1. **人类阅读通道（Human Channel）**：
   - **文章总结**（`/#/items/<id>/report`）：深度章节排版、纸张主题切换（素白 / 暖宣 / 夜读）、阅读进度、图表缩放灯箱、章节与字幕双向跳时。
   - **思维导图**（`/#/items/<id>/mindmap`）：交互式知识树、画布内节点搜索、一键全展/收起、非遮挡侧边详述面板。
   - **字幕**（`/#/items/<id>/subtitles`）：虚拟滚动双语时间轴、段内摘录复制、丝滑多词典点词查释义、发音朗读与上下文**生词本**（支持导出 Markdown / Anki TSV）。
   - **全局能力**：`⌘K` / `Ctrl+K` 跨篇章节与导图概念瞬时检索、桌面端**双栏对照伴读**（边读长文边同步看字幕或导图）、本机阅读位置续读记忆。

2. **AI 渐进式披露通道（Machine Channel · PDC）**：
   - **第 1 层 `/llms.txt`**：全局总览、分类统计与各篇纯文本直达入口。
   - **第 2 层 `/content/index.json` 与 `/content/categories/<slug>.md`**：结构化目录、章节时间戳与导图节点索引。
   - **第 3 层 `/content/<id>/...`**：零噪音原文件（仅交 `mindmap.json` 时自动派生 `mindmap.md`；仅交 `segments.json` 或 `subtitles.srt` 时自动补齐 `.srt` 与 `.txt`）。

```text
content/<id>/
  entry.json          # 必填：title, date (YYYY-MM-DD)；可选：category, tags, description, source, uploader, duration_s
  summary.md          # 文章总结（Markdown，支持 ## MM:SS 章节锚点与 assets/ 配图）
  report.html         # 可选：完整版内嵌图表精读 HTML（与 summary.md 并存时提供双格式）
  mindmap.json        # 思维导图结构树（含 summary、detail 详解与真实秒数 time）
  mindmap.md          # 导图 Markdown 大纲（未手写时构建期自动从 mindmap.json 生成）
  segments.json       # 结构化字幕 [{start, end, text, zh?}]
  segments.raw.json   # 可选：原始未纠错识别稿
  subtitles.srt       # SRT 时间轴字幕（可自动派生）
  subtitles.txt       # 纯文本时间轴稿（可自动派生）
  coverage.json       # 可选：完整精读要点覆盖账本
  assets/             # 本篇 SVG / PNG / WebP 配图
```

---

## 内置分片词典、本地 MDX 词典包与生词本

公开站点默认内置 **6.9 万词条 27 字母分片词典引擎**（`/dictionaries/ecdict-{zh,en}/{a..z}.json`）：首屏加载 **0 字节**词典体积，点击或悬停任意英文字幕单词时，仅按首字母动态拉取单枚轻量分片（几十 KB 级，包含词形还原与不规则屈折映射），立即原位呈现音标、词性、分义项释义，支持发音（Web Speech TTS）、收藏生词（自动附带原句、译文与视频时间码）及流体胶囊切换词典。

若需从 ECDICT SQLite 重新生成分片词库（自动保证 `content/` 全量词汇 100% 覆盖）：

```bash
python scripts/build_sharded_dictionary.py --ecdict-db path/to/ecdict.db --content-dir content --out app/src/web/public/dictionaries
```

若你有个人收藏的本地 `.mdx` / `.zip` 词典（如 `F:\mdx` 下的**朗文 6 双解**、**牛津高阶 10**、**柯林斯 COBUILD**、**韦氏大学词典 2026**、**SIO 双向双解**），可用内置脚本按当前知识库全部字幕词汇提取轻量词典包并导入浏览器本地存储（词典包仅保存在本机 IndexedDB，不上传、不入 Git）：

```powershell
# 一键扫描 content/ 全部字幕词汇，从 F:\mdx 生成朗文 6 双解词典包
uv run scripts/build_dictionary_pack.py "F:/mdx/朗文6双解.zip" --preset longman-6 --content-dir content --out tmp/longman-6.dict.json

# 生成牛津高阶 10 双解词典包
uv run scripts/build_dictionary_pack.py "F:/mdx/HKOUP/Oxford-Advanced-Learner-s-English-Chinese-Dictionary-10th-edition-Simplified/Oxford-Advanced-Learner-s-English-Chinese-Dictionary-10th-edition-Simplified.mdx" --preset oxford-10 --content-dir content --out tmp/oxford-10.dict.json

# 生成柯林斯 COBUILD 或韦氏 2026
uv run scripts/build_dictionary_pack.py "F:/mdx/柯林斯COBUILD/CollinsCOBUILDOverhaul V 2-30.mdx" --preset collins --content-dir content --out tmp/collins.dict.json
```

支持的 `--preset`：`longman-6`、`oxford-10`、`collins`、`merriam-webster`、`sio`（也可手动传 `--id`、`--name`、`--language`）。在任意字幕查词卡片右下角点击词典管理图标即可导入 `.dict.json`。

---

## 本地预览与测试

```bash
# 安装前端依赖并构建静态站
npm --prefix app ci
npm --prefix app run build:web
npm --prefix app run preview:web -- --port 8787

# 设计规范与内容契约检查（参见 DESIGN.md 与 SPEC.md）
npm --prefix app run lint:design
npm --prefix app run check:content

# 单元与多视口端到端验收
npm --prefix app run test
npm --prefix app run e2e:web
uv run pytest backend/tests scripts/test_build_dictionary_pack.py -q -m "not live"
```

---

## 致谢与许可

- 深度精读写作规则源自 [imexlovery/video-report-agent](https://github.com/imexlovery/video-report-agent)（`vendor/`，MIT 授权）。
- 知识树层级参考 [BiliSum](https://github.com/lycohana/BiliSum)；平行数据通道参考 [PDC 协议](https://bsheepcoder.github.io/2026/06/22/pdc-protocol/)；公开内置词库基于 [ECDICT](https://github.com/skywind3000/ECDICT)。
- 前端设计规范遵循 [`DESIGN.md`](DESIGN.md)（参考 [Zachary Zhang Frontend Design Rules](https://zacharyzhang.com/blog/ai-frontend-design-rules) 与 Studio Glass）。
- 本项目以 [MIT License](LICENSE) 发布。
