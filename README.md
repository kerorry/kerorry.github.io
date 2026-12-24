# Kerorry's Blog

一个轻量级个人博客，采用 SPA（单页应用）式导航。

## 目录约定

文章列表页是 `article/index.html`，访问地址为 `/article/`；
工具列表页是 `tools/index.html`，访问地址为 `/tools/`。

每篇文章放在 `article/post-N/` 下，每个工具放在 `tools/post-N/` 下（`N` 从 1 开始递增），
目录内固定包含 `index.html`（内容页）、`style.css`（页面样式）、`script.js`（页面脚本）：

```
article/
├── index.html            # 文章列表页（/article/）
└── post-N/               # 新文章（数据写在 articles.json）

tools/
├── index.html            # 工具列表页（/tools/）
├── post-1/               # 全球阳光图（2026-08-01）
├── post-2/               # Geometry 合并工具（2026-08-20）
└── post-N/               # 新工具（数据写在 tools.json）
```

新增文章 / 工具步骤：

1. 复制上一条 `article/post-N/`（或 `tools/post-N/`）到 `post-（N+1）/`，改里面的页面与脚本；
2. 在 `articles.json`（或 `tools.json`）里追加一条记录，`file` 填 `article/post-（N+1）/`（或 `tools/post-（N+1）/`）；
3. 排序不用手动维护：列表在前端读取对应的 JSON 后，按 `date` 从新到旧展示（同一天按 `id` 从大到小），所以追加到文件末尾也能正常排在最前面。

内容页里公共资源一律用根路径（`/css/…`、`/js/…`），自身资源用相对路径（`style.css`、`script.js`）；
页面间跳转也用根路径（`/`、`/article/`、`/tools/`），否则在子目录页面里相对路径会解析错位置。

## 免责声明

- 本项目**源代码**遵循 [MIT License](LICENSE)。

- 本项目为**个人学习与分享用途**，所有内容仅供参考，**不构成任何专业建议**。

- 博客中的文章、观点**仅代表作者个人立场**，与任何组织无关。

- 部分资源来源于**网络**，仅用于**个人展示**，**如有侵权请联系删除**。

- 使用本项目所产生的任何风险**由使用者自行承担**，作者**不对因使用本项目导致的任何损失负责**。

- 第三方链接内容不在本项目控制范围内，请**自行判断其安全性**。

- 网站内使用由**小米科技**提供的 **MiSansVF** 可变字体（woff2子集格式），遵循[《MiSans字体知识产权许可协议》](https://hyperos.mi.com/font-download/MiSans%E5%AD%97%E4%BD%93%E7%9F%A5%E8%AF%86%E4%BA%A7%E6%9D%83%E8%AE%B8%E5%8F%AF%E5%8D%8F%E8%AE%AE.pdf
)，本项目**仅用于网页内嵌渲染**，**不提供该字体的下载、提取与二次分发**。