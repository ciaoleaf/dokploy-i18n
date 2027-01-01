# Dokploy 多语言（i18n）插件

[English](./README.md) | 简体中文

零新增依赖的构建期多语言插件。除 `apps/dokploy/vite.config.ts` 中的插件注册外，不修改任何上游业务/服务端源码，便于持续跟进官方更新。

## 目录结构

在 `apps/dokploy/vite.config.ts` 中保留插件导入和注册，确保插件排在 TanStack Start 和 React 前面。上游组件的适配逻辑集中放在构建插件中。

- `apps/dokploy/scripts/i18n/`（构建期工具）
  - `vite-plugin.ts` 和 `source.ts` 限定前端源码范围，跳过多语言运行时代码和自动生成的路由树。
  - `injections.ts` 在构建时注入语言上下文、语言检测、字体、表单错误翻译、语言切换器和审计日志格式化逻辑。
  - `analyze.ts` 使用 Babel 提取词条并改写界面表达式。
  - `contexts.ts` 按相对于 `apps/dokploy/src` 的完整路径配置组件规则。例如，服务器校验页优先使用 `provision.Created`，未定义时回退到 `Created`。
  - 动态的 `title`、`subtitle`、`description` 和 `label` 默认保留原值。只有确定为界面文案时，才将完整表达式（如 `section.label`）加入对应组件的 `uiExpressions`。不要加入用户数据。运行 `extract.ts --verify` 可检查失效的配置。
  - `messages.ts` 合并分散在 JSX 中的句子。在 `contexts.ts` 中为对应组件指定规则名。
  - `extract.ts` 管理词库，`verify.ts` 检查组件路径、文案合并规则、转换后的语法和注入结果。
- `apps/dokploy/src/i18n/`（运行期代码与词库）
  - `config.ts`：单一语言注册表 `LOCALE_REGISTRY`、Cookie 名称与最长前缀语言匹配规则。
  - `detect-locale.ts`：同构语言检测（SSR 读请求头 `cookie`/`accept-language`，浏览器读 `document.cookie`/`navigator.languages`）。
  - `fonts.css`：按 `:lang(...)` 生效的 `@layer base` 语言字体栈（如 `html:lang(zh-CN)`）。
  - `index.tsx`：`I18nProvider`、`useTranslation`、`tGlobal` 以及 `date-fns` 语言映射。
  - `language-switcher.tsx`：内嵌语言切换器；若上游重构布局导致锚点失效，自动降级在页面右下角显示悬浮切换按钮。
  - `locales/zh-CN.json`：简体中文词库（以英文原文作为 key，缺失或空字符串自动回退英文）。

## 同步上游后的增量翻译流程

```bash
# 1. 拉取并合并官方上游代码
git fetch upstream --tags
# 同步正式版时，将 upstream/canary 替换为目标版本标签。
git merge upstream/canary

# 2. 校验全仓库 AST 转换与插件注入锚点是否正常
cd apps/dokploy
pnpm exec tsx --test scripts/i18n/plugin.test.ts
pnpm exec tsx scripts/i18n/extract.ts --verify

# 3. 将上游新增文案以空字符串追加写入所有非默认语言词库
pnpm exec tsx scripts/i18n/extract.ts --write
```

随后只需翻译 `apps/dokploy/src/i18n/locales/<locale>.json` 中值为 `""` 的新增词条即可（可用 `--locale <code|all>` 指定单个或全部语言），无需全量重翻。

翻译后运行 `pnpm exec tsx scripts/i18n/extract.ts --locale zh-CN` 和 `pnpm run build:ui`。如果校验提示文件移动或文案变化，先核对上游组件，再更新对应的插件规则和检查项。

### 检查上游改动中的漏翻

提取结果为 0 条待翻译，表示扫描器识别的词条都有译文。对照上游差异检查新增的动态文案，尤其是数组拼接、对象解构和通知中的变量。用 `--dry` 查看转换后的代码，确认界面显示的文案会调用翻译函数，服务名等用户数据保持原值。

```bash
pnpm exec tsx scripts/i18n/extract.ts --dry src/components/dashboard/projects/project-card.tsx
pnpm exec tsx scripts/i18n/extract.ts --dry src/components/dashboard/project/bulk-actions.tsx
```

项目卡片的服务和环境数量复用现有的单复数词条。批量操作从 `ACTIONS` 提取 `done` 状态，在成功通知中翻译状态和服务数量。遇到类似写法时，先在 `contexts.ts` 中限定组件路径，再补充转换规则和回归测试。`classNames` 中的样式值会跳过提取。

本地预览时，打开侧边栏底部的账号菜单，确认语言切换器位于主题切换下方。首次配置页面的切换器位于页脚。如果菜单注入失败，页面角落会显示备用切换器。

## 扩展其他语言

1. 在 `apps/dokploy/src/i18n/config.ts` 的 `LOCALE_REGISTRY` 中注册语言代码、显示名称与 `matchPrefixes`。
2. 执行 `pnpm exec tsx scripts/i18n/extract.ts --write --locale <locale>` 自动生成 `apps/dokploy/src/i18n/locales/<locale>.json`。
3. 在 `apps/dokploy/src/i18n/index.tsx` 的 `CATALOGS` 和 `DATE_FNS_LOCALES` 中注册对应词库与 `date-fns` 语言包。
4. （可选）在 `apps/dokploy/src/i18n/fonts.css` 中添加对应的 `html:lang(<locale>)` 字体栈。

## 一键停用插件

注释掉 `apps/dokploy/vite.config.ts` 中的 `i18nAutoTranslate()` 即可恢复纯官方英文界面。
