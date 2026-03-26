# 安装和发布指南

本文档介绍如何安装、配置和发布图片压缩 MCP 服务到 npm。

## 前置要求

- Node.js >= 14.0.0
- npm 账号（用于发布）
- Cursor IDE（用于使用 MCP 服务）

## 🚀 快速开始（5 分钟）

### 步骤 1：安装依赖

```bash
cd develop-mcp
npm install
```

### 步骤 2：测试 MCP 服务

```bash
# 启动 MCP 服务器（应该会一直运行）
node mcp-server.js
```

按 `Ctrl+C` 停止服务器。

### 步骤 3：配置 Cursor（本地测试）

#### macOS / Linux

```bash
# 打开 Cursor 设置文件
open ~/Library/Application\ Support/Cursor/User/settings.json

# 或用编辑器
vim ~/Library/Application\ Support/Cursor/User/settings.json
```

#### Windows

```powershell
notepad $env:APPDATA\Cursor\User\settings.json
```

### 步骤 4：添加配置

在 `settings.json` 中添加：

```json
{
  "mcpServers": {
    "image-compressor": {
      "command": "node",
      "args": ["/absolute/path/to/develop-mcp/mcp-server.js"]
    }
  }
}
```

**重要**：将路径改为你实际的路径！

### 步骤 5：重启 Cursor 并测试

1. 关闭并重新打开 Cursor
2. 在项目根目录打开一个 Git 仓库
3. 修改或添加一些图片文件
4. 在 Cursor 聊天框中输入：

```text
压缩图片
```

应该看到压缩结果！

---

## 📦 发布到 npm（团队使用）

### 步骤 1：准备 npm 账号

如果还没有 npm 账号：

1. 访问 <https://www.npmjs.com/signup> 注册
2. 登录 npm

```bash
npm login
```

### 步骤 2：完善包信息

编辑 `package.json`（已配置为 `@caixm/image-compressor-mcp`）：

```json
{
  "name": "@caixm/image-compressor-mcp",
  "version": "1.0.4",
  "description": "图片压缩 MCP 服务 - 自动压缩 Git 仓库中更改的图片",
  "main": "mcp-server.js",
  "repository": {
    "type": "git",
    "url": "https://github.com/your-org/image-compressor-mcp.git"
  },
  "keywords": [
    "mcp",
    "image",
    "compressor",
    "tinify",
    "git"
  ],
  "author": "FC Team <team@caixm.com>",
  "license": "MIT",
  "engines": {
    "node": ">=14.0.0"
  }
}
```

**注意事项：**

- 包名已配置为 `@caixm/image-compressor-mcp`
- 版本号遵循语义化版本规范

### 步骤 3：检查包名是否可用

```bash
npm view @caixm/image-compressor-mcp
```

如果显示包信息，说明包名已被占用，需要更换。

### 步骤 4：发布到 npm

```bash
cd develop-mcp
npm publish
```

如果发布成功，会显示：

```text
npm notice
npm notice 📦  @caixm/image-compressor-mcp@1.0.4
npm notice === Tarball Contents ===
...
npm notice === Tarball Details ===
npm notice name:          @caixm/image-compressor-mcp
npm notice version:       1.0.4
npm notice package size:   15.2 kB
npm notice unpacked size: 45.8 kB
npm notice shasum:        xxx
npm notice integrity:       xxx
npm notice total files:    5

+ @caixm/image-compressor-mcp@1.0.4
```

### 步骤 5：配置项目（团队成员）

在你的项目根目录创建 `.cursor/mcp.json` 文件：

```bash
mkdir -p .cursor
cat > .cursor/mcp.json << 'EOF'
{
  "mcpServers": {
    "image-compressor": {
      "command": "npx",
      "args": ["-y", "@caixm/image-compressor-mcp"]
    }
  }
}
EOF
```

**重要**：包名已配置为 `@caixm/image-compressor-mcp`。

### 步骤 6：提交到版本控制

```bash
git add .cursor/mcp.json
git commit -m "chore: add image compressor MCP service configuration"
git push
```

### 步骤 7：团队成员使用

团队成员只需：

```bash
# 1. 拉取最新代码
git pull

# 2. 重启 Cursor IDE

# 3. 在 Cursor 中使用
# "压缩图片"
```

**就这么简单！** 🎉

---

## 🔄 更新版本

### 步骤 1：更新代码

修改 `mcp-server.js` 或其他文件。

### 步骤 2：更新版本号

```bash
cd develop-mcp

# 选择合适的版本更新方式
npm version patch   # 1.0.0 -> 1.0.1 (bug 修复)
npm version minor   # 1.0.0 -> 1.1.0 (新功能)
npm version major   # 1.0.0 -> 2.0.0 (破坏性变更)
```

### 步骤 3：发布新版本

```bash
npm publish
```

### 步骤 4：团队成员自动更新

团队成员无需任何操作！

使用 `npx -y` 时，会自动下载并使用最新版本。

如果需要手动更新：

```bash
npx @caixm/image-compressor-mcp@latest
```

---

## 🌐 团队组织管理（可选）

如果有多人需要发布权限：

### 创建 npm 组织

1. 访问 <https://www.npmjs.com/org/create>
2. 创建组织（如 `@caixm`）
3. 邀请团队成员加入

### 发布到组织

```json
{
  "name": "@caixm/image-compressor-mcp",
  "publishConfig": {
    "access": "public"
  }
}
```

### 私有包（付费）

如果需要私有包：

```json
{
  "name": "@caixm/image-compressor-mcp",
  "publishConfig": {
    "access": "restricted"
  }
}
```

需要付费的 npm 组织账号。

---

## 🔐 安全考虑

### 私有包发布

如果不想公开代码：

```bash
# 发布为私有包
npm publish --access restricted
```

需要 npm 付费组织账号。

### 镜像源（中国团队）

由于网络问题，中国团队可以使用镜像：

```bash
# 设置 npm 镜像
npm config set registry https://registry.npmmirror.com
```

但发布时需要切换回官方源：

```bash
npm config set registry https://registry.npmjs.org
npm publish
npm config set registry https://registry.npmmirror.com
```

---

## ❓ 常见问题

### 问题 1: 发布失败 - 权限错误

**症状：** `403 Forbidden - You do not have permission to publish this package`

**解决方案：**

1. 检查是否登录：`npm whoami`
2. 重新登录：`npm login`
3. 确认包名未被占用
4. 如果使用组织包，确保是组织成员

### 问题 2: 包名已被占用

**症状：** `403 Forbidden - You cannot publish over the existing version`

**解决方案：**

1. 更改包名
2. 或联系原包名所有者协商转让

### 问题 3: MCP 服务不显示

**症状：** 在 Cursor 中无法使用 MCP 工具

**解决方案：**

1. 检查 `.cursor/mcp.json` 路径是否正确
2. 检查 JSON 格式（注意逗号）
3. 重启 Cursor IDE
4. 查看 Help > Open Logs

### 问题 4: Node.js 版本过低

**症状：** `SyntaxError` 或 `Unexpected token`

**解决方案：**

```bash
# 使用 nvm 安装 Node.js 18
nvm install 18
nvm use 18
```

### 问题 5: 依赖安装失败

**症状：** `npm install` 报错

**解决方案：**

```bash
# 清除缓存
npm cache clean --force

# 删除 node_modules 重新安装
rm -rf node_modules package-lock.json
npm install
```

---

## 📊 版本管理最佳实践

### 语义化版本

遵循 [Semantic Versioning](https://semver.org/)：

- `MAJOR.MINOR.PATCH`（主版本.次版本.修订号）

**规则：**

- `1.0.0` → `1.0.1` (Patch): Bug 修复
- `1.0.0` → `1.1.0` (Minor): 新功能，向后兼容
- `1.0.0` → `2.0.0` (Major): 破坏性变更

### CHANGELOG

维护 `CHANGELOG.md`：

```markdown
## [1.0.1] - 2024-01-15

### Fixed
- 修复 Git 仓库检测失败的问题
- 修复大文件压缩失败的问题

## [2.0.0] - 2024-01-10

### Added
- 自动检测 Git 仓库
- 扫描常见静态资源目录

### Changed
- 移除目录参数，改为自动检测
- 简化返回格式
```

---

## 🎓 团队培训

### 新成员入职指南

1. 阅读 [README.md](./README.md) 了解功能
2. 拉取项目代码（包含 `.cursor/mcp.json`）
3. 重启 Cursor IDE
4. 测试：在 Git 仓库中修改图片，使用 "压缩图片"

### 演示视频/文档

建议制作简短的演示：

- 如何使用 MCP 工具压缩图片
- 压缩前后的对比
- 错误处理和提示

---

## 📞 获取帮助

- 查看 [README.md](./README.md) - 完整功能说明
- 创建 GitHub Issue 报告问题
- 联系团队维护者
- 查看 Cursor 日志：Help > Open Logs

---

## ✅ 验证检查清单

发布前检查：

- [ ] 代码已测试通过
- [ ] package.json 信息正确
- [ ] 版本号已更新
- [ ] CHANGELOG 已更新
- [ ] README.md 已更新
- [ ] 依赖是最新的
- [ ] 没有敏感信息

配置后检查：

- [ ] `.cursor/mcp.json` 已创建
- [ ] JSON 格式正确
- [ ] 已提交到 Git
- [ ] 团队成员已拉取
- [ ] Cursor 已重启
- [ ] MCP 工具可正常使用

---

## 🎉 完成

现在你的团队可以轻松使用图片压缩 MCP 服务了。

在 Cursor 中只需说："压缩图片" 即可自动压缩更改的图片。🚀
