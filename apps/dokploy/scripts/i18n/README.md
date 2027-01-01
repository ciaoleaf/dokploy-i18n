# Dokploy i18n Plugin

English | [简体中文](./README.zh-CN.md)

Zero-dependency, build-time i18n plugin for Dokploy. Upstream source files stay untouched except for the single plugin registration in `apps/dokploy/vite.config.ts`.

## Docker image

The fork publishes `ghcr.io/ciaoleaf/dokploy-i18n:zh-cn` for `linux/amd64` and `linux/arm64`. To switch an existing Dokploy Swarm service to this image, run

```bash
docker service update --image ghcr.io/ciaoleaf/dokploy-i18n:zh-cn dokploy
```

## Layout

Keep the plugin import and registration in `apps/dokploy/vite.config.ts`. Changes to upstream components belong in the build plugin. Keep the plugin before TanStack Start and React.

- `apps/dokploy/scripts/i18n/`
  - `vite-plugin.ts` and `source.ts` restrict transforms to frontend source files and skip the runtime and generated route tree.
  - `injections.ts` injects the provider, locale detection, fonts, form errors, switcher and audit formatters in memory.
  - `analyze.ts` extracts keys and rewrites UI expressions with Babel.
  - `contexts.ts` maps exact paths relative to `apps/dokploy/src` to component rules. For example, server validation uses `provision.Created` before falling back to `Created`.
  - Dynamic `title`, `subtitle`, `description` and `label` values pass through unchanged by default. Add the exact expression (e.g. `section.label`) to the component’s `uiExpressions` only for known UI text. Keep user content out of this list. Run `extract.ts --verify` to detect stale entries.
  - `messages.ts` joins JSX fragments for translation. Reference each named rule in `contexts.ts`.
  - `extract.ts` manages catalogs. `verify.ts` checks component paths, message rules, syntax and injected code.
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
git fetch upstream --tags
# For a release, replace upstream/canary with the desired tag.
git merge upstream/canary

# 2. Verify all AST transforms and plugin injection anchors
cd apps/dokploy
pnpm exec tsx --test scripts/i18n/plugin.test.ts
pnpm exec tsx scripts/i18n/extract.ts --verify

# 3. Append newly added upstream strings (with empty values) to all non-default locale catalogs
pnpm exec tsx scripts/i18n/extract.ts --write
```

Then translate only the entries whose value is `""` in `apps/dokploy/src/i18n/locales/<locale>.json` (use `--locale <code|all>` to target a specific locale).

After translating, run `pnpm exec tsx scripts/i18n/extract.ts --locale zh-CN` and `pnpm run build:ui`. If verification reports a moved file or a changed sentence, review the upstream component and update the corresponding rule and check.

### Check upstream changes for missed translations

A report of zero untranslated strings means every key the scanner found has a translation. Review new dynamic text in the upstream diff, especially joined arrays, destructured fields and toast messages. Use `--dry` to inspect the transformed code. Check that visible copy calls the translator and that user data such as service names passes through unchanged.

```bash
pnpm exec tsx scripts/i18n/extract.ts --dry src/components/dashboard/projects/project-card.tsx
pnpm exec tsx scripts/i18n/extract.ts --dry src/components/dashboard/project/bulk-actions.tsx
```

Project cards reuse the existing singular and plural keys for service and environment counts. Bulk actions extract the `done` values from `ACTIONS` and translate the status and service count in success notifications. For similar patterns, scope the rule to the component path in `contexts.ts` and add a regression test. The scanner skips style values inside `classNames`.

In the local preview, open the account menu at the bottom of the sidebar and check that the language switcher appears below the theme control. Onboarding uses a switcher in the footer. If menu injection fails, a fallback switcher appears in the corner.

## Adding Another Locale

1. Register the locale (label, short label, and `matchPrefixes`) in `LOCALE_REGISTRY` inside `apps/dokploy/src/i18n/config.ts`.
2. Generate its catalog via `pnpm exec tsx scripts/i18n/extract.ts --write --locale <locale>` (creates `apps/dokploy/src/i18n/locales/<locale>.json`).
3. Register the catalog and `date-fns` locale in `CATALOGS` and `DATE_FNS_LOCALES` inside `apps/dokploy/src/i18n/index.tsx`.
4. (Optional) Add a `html:lang(<locale>)` font stack in `apps/dokploy/src/i18n/fonts.css`.

## Disabling the Plugin

Comment out `i18nAutoTranslate()` in `apps/dokploy/vite.config.ts`.
