# Dokploy 多语言（i18n）插件

[English](./README.md) | 简体中文

零新增依赖的构建期多语言插件。除 `apps/dokploy/vite.config.ts` 中的插件注册外，不修改任何上游业务/服务端源码，便于持续跟进官方更新。

## 目录结构

- `apps/dokploy/scripts/i18n/`（构建期工具）
  - `vite-plugin.ts`：Vite 前置转换插件（编译期注入 Provider、SSR 语言检测、表单校验翻译、语言切换按钮，以及自动包裹 UI 文案）。
  - `analyze.ts`：基于 Babel AST 的文案分析与源码改写器。
  - `extract.ts`：命令行工具，用于增量提取待翻译词条与全量语法/锚点校验。
- `apps/dokploy/src/i18n/`（运行期代码与词库）
  - `config.ts`：支持的语言列表、Cookie 名称与语言匹配规则。
  - `detect-locale.ts`：同构语言检测（SSR 读请求头 `cookie`/`accept-language`，浏览器读 `document.cookie`/`navigator.languages`）。
  - `index.tsx`：`I18nProvider`、`useTranslation` 与非组件代码使用的 `tGlobal`。
  - `language-switcher.tsx`：内嵌语言切换器；若上游重构布局导致锚点失效，自动降级在页面右下角显示悬浮切换按钮。
  - `locales/zh-CN.json`：简体中文词库（以英文原文作为 key，缺失或空字符串自动回退英文）。

## 同步上游后的增量翻译流程

```bash
# 1. 拉取并合并官方上游代码
git fetch upstream && git merge upstream/canary

# 2. 校验全仓库 AST 转换与 4 个插件注入锚点是否正常
cd apps/dokploy
pnpm exec tsx scripts/i18n/extract.ts --verify

# 3. 将上游新增文案以空字符串追加写入 zh-CN.json
pnpm exec tsx scripts/i18n/extract.ts --write
```

随后只需翻译 `apps/dokploy/src/i18n/locales/zh-CN.json` 中值为 `""` 的新增词条即可，无需全量重翻。

## 扩展其他语言

1. 在 `apps/dokploy/src/i18n/config.ts` 中添加语言代码与显示名称，并补充 `normalize` 匹配规则。
2. 新增 `apps/dokploy/src/i18n/locales/<locale>.json`，并在 `apps/dokploy/src/i18n/index.tsx` 的 `CATALOGS` 中注册。

## 一键停用插件

注释掉 `apps/dokploy/vite.config.ts` 中的 `i18nAutoTranslate()` 即可恢复纯官方英文界面。
