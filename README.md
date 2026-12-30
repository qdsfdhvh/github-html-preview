# GitHub HTML Preview

GitHub 原生只会给 SVG / 图片这类文件显示 **Preview** 标签。这个脚本把同样的 Preview 扩展到 `.html` 文件：标签栏变成 `Preview | Code | Blame`，点 Preview 就把文件当网页跑起来。

**私有仓库也能用** —— 走你自己已登录的 GitHub 会话拿文件内容，不用 Pages，不用公开仓库。

![screenshot](docs/screenshot.png)

> 上图就是本仓库的 [demo/index.html](https://github.com/qdsfdhvh/github-html-preview/blob/main/demo/index.html) 在 Preview 标签下的样子。

## 安装

1. 先在浏览器里装好 [Tampermonkey](https://www.tampermonkey.net/)。
2. 点这里安装 / 更新：**[安装脚本](https://raw.githubusercontent.com/qdsfdhvh/github-html-preview/main/github-html-preview.user.js)**

Tampermonkey 会弹出安装页，点「安装」即可。以后脚本更新会自动提示升级（metadata 里带了 `@updateURL`）。

## 用法

打开任意一个 `.html` 文件页，比如：

```
https://github.com/<owner>/<repo>/blob/main/docs/prototype/ui.html
```

标签栏会变成 `Preview | Code | Blame`（默认还是 Code 视图）：

- 点 **Preview** → 代码区原地换成渲染出的页面（iframe，占满原代码区，高度 82vh）
- 点 **Code** / **Blame** → 回到 GitHub 原生视图
- 进入页面时脚本就在后台预取文件，点 Preview 基本瞬间出内容
- `/blame/` 页面也支持（默认还是 Blame 视图）

## 原理

- 私有仓库的 raw 链接不带 token 是 404，所以请求走 `github.com/<repo>/raw/<ref>/<path>`：它带着你的登录 cookie 跳转到带 token 的 `raw.githubusercontent.com` 地址。
- 拿到的是原始 HTML，直接塞进 `iframe` 的 `srcdoc`；文档里的 `<script>` 被 CSP 拦住，所以脚本先摘下来，等 `iframe` load 完再往它的 `contentDocument` 里插回 `<script>` 元素执行。
- `document.baseURI` 指向带 token 的 raw 地址，图片/CSS 之类的相对资源也能跟着找对。
- 预览直接渲染在 GitHub 原本的代码区 `section` 里（和原生 svg 预览的结构一样），靠 `<html>` 上的一个 class 切换「藏代码 / 显示预览」，不碰 React 管的节点。
- 在这个页面上，插入 tab 必须等 React **hydration** 完成（节点上出现 `__reactFiber$` 属性），否则 hydration mismatch 会让整条标签栏闪一下。这个脚本就是等 hydration 过了才挂 DOM。
- tab 和预览面板的 DOM 节点复用，被 React 重渲染冲掉时在 mutation 回调里同步补回，不闪。

## 已知限制

- 只处理 `.html` / `.htm`，其他文件不显示 Preview 标签。
- 页面里的脚本在 iframe 里跑，用的是 `sandbox="allow-scripts allow-forms allow-popups allow-modals allow-same-origin"`。
- 依赖 GitHub 当前的页面结构（`data-telemetry-action="code_view.blob.select_code"` 等）。GitHub 改版可能需要跟着更新。
- 只对需要登录的浏览器会话有效（因为要带 cookie 拿 raw）。没登录看 private 仓库当然不行。

## 开发

脚本就是仓库根目录的一个文件：`github-html-preview.user.js`。改完在 Tampermonkey 里更新一下，刷新 GitHub 页面就能看到效果。

- 本地安装调试：把 `github-html-preview.user.js` 拖进 Chrome 窗口，Tampermonkey 会弹安装页。
- CI 做三件事：检查 userscript metadata 完整、`node --check` 语法检查、确认 `@version` 和 `README` 中引用的文件名一致。

## License

MIT
