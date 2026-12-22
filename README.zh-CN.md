<div align="center">
  <a href="https://dokploy.com">
    <img src=".github/sponsors/logo.png" alt="Dokploy - 开源自托管 PaaS 平台" width="100%" />
  </a>
  <br />
  <br />
  <p><a href="README.md">English</a> · <strong>简体中文</strong></p>
</div>
<br />

本仓库是官方 [Dokploy/dokploy](https://github.com/Dokploy/dokploy) 的**多语言（i18n）发行版 Fork**，采用**零侵入 Vite 插件模式**实现界面国际化：

- **内置语言**：English（`en`）、简体中文（`zh-CN`），支持浏览器语言自动识别与无刷新实时切换。
- **易于跟进上游**：对上游源码极小改动（核心逻辑独立封装为构建插件），合并上游更新几乎无冲突。
- **扩展新语言**：只需新增一份词条 JSON 并注册语言配置，无需修改业务组件源码。

## 🚀 快速使用（Docker 镜像）

仓库通过 GitHub Actions 自动构建并发布多架构镜像（`linux/amd64`、`linux/arm64`）：

```text
ghcr.io/ciaoleaf/dokploy-i18n:zh-cn
```

### 1. 已有 Dokploy 一键切换为中文版

```bash
docker service update --image ghcr.io/ciaoleaf/dokploy-i18n:zh-cn dokploy
```

如需切回官方镜像：

```bash
docker service update --image dokploy/dokploy:latest dokploy
```

### 2. 全新安装

先按官方脚本完成安装：

```bash
curl -sSL https://dokploy.com/install.sh | bash
```

安装完成后执行上面的 `docker service update` 命令切换为多语言镜像即可。

## 📖 文档与开发

- **i18n 插件原理、词条提取与上游同步指南**：[中文文档](apps/dokploy/scripts/i18n/README.zh-CN.md) · [English](apps/dokploy/scripts/i18n/README.md)
- **官方完整文档**：[docs.dokploy.com](https://docs.dokploy.com)
- **上游仓库**：[Dokploy/dokploy](https://github.com/Dokploy/dokploy)
