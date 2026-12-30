# GitHub HTML Preview

Adds a **Preview** tab to `.html` files on GitHub — the same thing GitHub already does for SVG. Works on private repos.

![screenshot](docs/screenshot.png)

## Install

1. Install [Tampermonkey](https://www.tampermonkey.net/).
2. **[Install userscript](https://raw.githubusercontent.com/qdsfdhvh/github-html-preview/main/github-html-preview.user.js)**

The userscript is `github-html-preview.user.js`. Updates are picked up via `@updateURL`.

## Usage

Open any `.html` file in a repo (e.g. [demo/index.html](https://github.com/qdsfdhvh/github-html-preview/blob/main/demo/index.html)). The tab bar becomes `Preview | Code | Blame`:

- **Preview** renders the file in place of the code view.
- **Code** / **Blame** behave as usual. Code stays the default tab.
- Also works on `/blame/` pages.

## How it works

- Fetches the file through `github.com/<repo>/raw/<ref>/<path>` with your session cookie (no token, no private-repo 404), then renders it in an iframe inside GitHub's own content area.
- Inline `<script>` in the iframe is blocked by GitHub's CSP, so scripts are stripped from the markup and re-injected after the iframe loads.
- The Preview tab is inserted only after React hydration finishes, so the tab bar doesn't flicker.

## Limitations

- `.html` / `.htm` files only.
- Depends on GitHub's current DOM structure; may break when GitHub redesigns the blob view.

## License

MIT
