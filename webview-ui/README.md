# Webview UI

React + TypeScript + Vite app for the Pixel Agents VS Code webview.

## Common Commands

From `webview-ui/`:

```bash
npm install
npm run dev
npm run build
npm run lint
```

- `npm run dev` starts the standalone mock webview for fast UI iteration.
- `npm run build` produces the bundled assets copied into the extension package.
- `npm run lint` runs the webview ESLint rules.

## How It Fits The Extension

- Source lives in `src/`.
- Static assets live in `public/assets/`.
- The root build runs this app through `npm run build:webview`.
- The standalone dev server is also available as the VS Code task `Mocked Pixel Agent Dev Server`.

## Notes

- The root `npm run watch` task does not rebuild the webview.
- After webview changes, run `npm run build` here or `npm run build:webview` from the repo root before testing in the Extension Development Host.
