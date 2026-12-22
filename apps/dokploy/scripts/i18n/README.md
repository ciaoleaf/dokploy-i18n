# Dokploy i18n Plugin

English | [简体中文](./README.zh-CN.md)

Zero-dependency, build-time i18n plugin for Dokploy. Upstream source files stay untouched except for the single plugin registration in `apps/dokploy/vite.config.ts`.

## Layout

- `apps/dokploy/scripts/i18n/`
  - `vite-plugin.ts`: Vite pre-transform plugin (injects provider, SSR locale detection, form error translation, language switcher, and wraps UI strings).
  - `analyze.ts`: Babel AST analyzer and source patcher.
  - `extract.ts`: CLI for extracting incremental keys and verifying transforms/anchors.
- `apps/dokploy/src/i18n/`
  - `config.ts`: Supported locales, cookie name, and locale resolution rules.
  - `detect-locale.ts`: Isomorphic SSR (`getRequestHeader`) and client locale detection.
  - `index.tsx`: `I18nProvider`, `useTranslation`, and `tGlobal`.
  - `language-switcher.tsx`: Inline switcher with automatic corner fallback if layout anchors change.
  - `locales/zh-CN.json`: Simplified Chinese translation catalog (English source text is the key).

## Upstream Sync Workflow

```bash
# 1. Merge upstream
git fetch upstream && git merge upstream/canary

# 2. Verify all AST transforms and plugin injection anchors
cd apps/dokploy
pnpm exec tsx scripts/i18n/extract.ts --verify

# 3. Append newly added upstream strings (with empty values) to zh-CN.json
pnpm exec tsx scripts/i18n/extract.ts --write
```

Then translate only the entries whose value is `""` in `apps/dokploy/src/i18n/locales/zh-CN.json`.

## Adding Another Locale

1. Add the locale code and label in `apps/dokploy/src/i18n/config.ts`.
2. Add `apps/dokploy/src/i18n/locales/<locale>.json` and register it in `CATALOGS` inside `apps/dokploy/src/i18n/index.tsx`.

## Disabling the Plugin

Comment out `i18nAutoTranslate()` in `apps/dokploy/vite.config.ts`.
