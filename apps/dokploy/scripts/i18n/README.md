# Dokploy i18n Plugin

English | [简体中文](./README.zh-CN.md)

Zero-dependency, build-time i18n plugin for Dokploy. Upstream source files stay untouched except for the single plugin registration in `apps/dokploy/vite.config.ts`.

## Layout

- `apps/dokploy/scripts/i18n/`
  - `vite-plugin.ts`: Vite pre-transform plugin (injects provider, SSR locale detection, locale font stylesheet, form error translation, language switcher, and wraps UI strings).
  - `analyze.ts`: Babel AST analyzer and source patcher.
  - `contexts.ts` — File-specific translation scopes, display bindings and composite sentences. For example, `provision.Created` overrides `Created` only in server validation. Add a check in `extract.ts` when a rule relies on specific upstream JSX.
  - `extract.ts`: CLI for extracting incremental keys (`--locale <code|all>`) and verifying transforms/anchors.
- `apps/dokploy/src/i18n/`
  - `config.ts`: Single-source `LOCALE_REGISTRY`, cookie name, and longest-prefix locale resolution.
  - `detect-locale.ts`: Isomorphic SSR (`getRequestHeader`) and client locale detection.
  - `fonts.css`: Locale-scoped `@layer base` font stacks (e.g. `html:lang(zh-CN)`).
  - `index.tsx`: `I18nProvider`, `useTranslation`, `tGlobal`, and `date-fns` locale mapping.
  - `language-switcher.tsx`: Inline switcher with automatic corner fallback if layout anchors change.
  - `locales/zh-CN.json`: Simplified Chinese translation catalog (English source text is the key).

## Upstream Sync Workflow

```bash
# 1. Merge upstream
git fetch upstream && git merge upstream/canary

# 2. Verify all AST transforms and plugin injection anchors
cd apps/dokploy
pnpm exec tsx scripts/i18n/extract.ts --verify

# 3. Append newly added upstream strings (with empty values) to all non-default locale catalogs
pnpm exec tsx scripts/i18n/extract.ts --write
```

Then translate only the entries whose value is `""` in `apps/dokploy/src/i18n/locales/<locale>.json` (use `--locale <code|all>` to target a specific locale).

## Adding Another Locale

1. Register the locale (label, short label, and `matchPrefixes`) in `LOCALE_REGISTRY` inside `apps/dokploy/src/i18n/config.ts`.
2. Generate its catalog via `pnpm exec tsx scripts/i18n/extract.ts --write --locale <locale>` (creates `apps/dokploy/src/i18n/locales/<locale>.json`).
3. Register the catalog and `date-fns` locale in `CATALOGS` and `DATE_FNS_LOCALES` inside `apps/dokploy/src/i18n/index.tsx`.
4. (Optional) Add a `html:lang(<locale>)` font stack in `apps/dokploy/src/i18n/fonts.css`.

## Disabling the Plugin

Comment out `i18nAutoTranslate()` in `apps/dokploy/vite.config.ts`.
