# 维护 i18n-ext

本分支跟随 `i18n`。界面放在 `apps/dokploy/src/ext`，接口放在
`apps/dokploy/server/api/ext`，服务端逻辑和数据表放在
`packages/server/src/ext`。前后端共用的常量和校验放在 `ext/shared.ts`，
该文件应保持浏览器可用。新增界面文案使用 `useExtTranslation` 和静态键。
自动翻译插件会跳过本目录。

## 合并时检查的接入点

| 功能 | 上游接入点 | 验证方式 |
| --- | --- | --- |
| Compose 部署 | `service-actions.tsx`、`use-node-actions.tsx`、Compose 的 `general/show.tsx`、部署队列和服务端 `services/compose.ts` | 从画板、网格和服务面板打开部署，确认临时值不写回默认配置。自定义 Git 允许手填分支。 |
| 部署预设 | `deployCompose` 和 `rebuildCompose` 的异常处理范围内 | 显式值优先，其次是服务环境变量，最后是启用的首个预设。显式清空会阻止回填。检查失败日志和状态。 |
| Patch 模板及排序 | `show-patches.tsx`、`service-panel.tsx` | 检查来源后的补丁入口、模板预览、覆盖确认和禁用状态。 |
| 环境记忆 | 项目路由 loader 和 `project-page.tsx` | URL 指定的环境优先，缺省时使用上次有效环境，再回退到默认环境。 |
| 服务端 | `migration.ts`、`server/api/root.ts`、`utils/git-branch-validation.ts` | 确认扩展迁移、路由注册和 Unicode 分支名校验仍生效。 |

## 本地检查

在仓库根目录执行 `git diff --stat i18n...HEAD`，检查是否扩大了对上游文件的改动。
在 `apps/dokploy` 目录执行以下命令。

```sh
pnpm exec tsx --test scripts/verify-ext.ts scripts/i18n/plugin.test.ts
pnpm run test run __test__/ext
pnpm exec tsx scripts/i18n/extract.ts --verify
pnpm run typecheck
```

镜像工作流在构建前执行前两项。部署失败测试使用模拟依赖，实际部署应在测试服务上验证。
