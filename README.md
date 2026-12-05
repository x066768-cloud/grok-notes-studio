# 片刻 · Grok 速记整理器

一个可本地运行的中文小工具：把会议记录、想法草稿或项目更新整理成摘要、重点、行动项和待确认问题。使用原生 Node.js 服务端和 xAI Responses API，不依赖 npm 包。

## 运行

需要 Node.js 18 或更新版本。无需 `npm install`。

1. 在项目目录复制 `.env.example` 为 `.env`。
2. 打开 `.env`，把 `XAI_API_KEY` 的示例值替换为你自己的 xAI API key；如需换模型，也可以修改 `GROK_MODEL`。
3. 在项目目录运行：

   ```bash
   node server.mjs
   ```

4. 在浏览器打开 <http://127.0.0.1:4173>。
5. 完成后在终端按 `Ctrl+C` 停止。

> 这个项目本身不附带 API key。Grok API 请求会按 xAI 账户的当期规则计费；开始整理会产生一次 API 请求。请先检查自己的 API 额度与定价。

## 隐私与安全

- API key 只由本机 Node 服务读取 `.env`，不会发送到网页，也不会被写入项目文件或日志。
- `.env` 已加入 `.gitignore`，不要把含密钥的文件发布到 GitHub。
- 粘贴的笔记只会在点击“整理我的笔记”时发给 xAI API；请求使用 `store: false`，应用自身不保存输入和输出。
- 结果只保留在当前页面内存，复制或下载由你主动操作。
- 服务仅监听 `127.0.0.1`，不对局域网或公网开放。

## 配置项

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `XAI_API_KEY` | 无 | xAI API key（必填） |
| `GROK_MODEL` | `grok-4.7` | Responses API 模型名称 |
| `PORT` | `4173` | 本地服务端口 |

## 项目文件

- `server.mjs`：本地 HTTP 服务、密钥读取和 Grok API 请求
- `index.html`、`styles.css`、`app.js`：响应式中文界面
- `.env.example`：本地配置模板
- `.gitignore`：避免密钥、依赖和环境文件被提交

## API 参考

- [xAI 文本生成指南](https://docs.x.ai/developers/model-capabilities/text/generate-text)
- [xAI Responses API 参考](https://docs.x.ai/developers/rest-api-reference/inference/responses)
- [xAI 模型与定价](https://docs.x.ai/developers/models)
