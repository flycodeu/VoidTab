# VoidTab

[English](./README.en.md) | 简体中文

[![Version](https://img.shields.io/badge/version-1.1.1-0ea5e9)](./CHANGELOG.md)
[![Vue](https://img.shields.io/badge/Vue-3-4FC08D?logo=vue.js&logoColor=white)](https://vuejs.org)
[![Vite](https://img.shields.io/badge/Vite-6.x-646CFF?logo=vite&logoColor=white)](https://vitejs.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)
[![Demo](https://img.shields.io/badge/Demo-flycode.icu-0ea5e9)](https://www.flycode.icu)

VoidTab 是一个基于 Vue 3、TypeScript 和 Manifest V3 构建的浏览器新标签页扩展。新版首页把搜索、常用网站和文件夹放在中央。点击时间进入专注模式，点击日期打开日历。

### 使用新版首页

- **切换布局**　在「设置 → 常用 → 首页样式」选择「简约」或「分组」，可预览并撤销。
- **分组和文件夹**　右上角「＋」可以新建分组或文件夹。新建文件夹时可直接创建空文件夹，也可选一个或多个网站。右键单个网站，选择「用此网站新建文件夹」可在原位创建。
- **整理桌面**　在自动排列、手动排序下，将网站、卡片或文件夹拖到目标位置，按预览框松开即可排序。将网站拖到另一个网站中心可以合并，拖到文件夹中心可移入。打开文件夹可管理网站，移出最后一个网站后仍保留文件夹。
- **文件夹样式**　「设置 → 常用」可选自动、2×2 或 3×3 预览，调整名称位置和底色浓度。预览按实际网站数量排布，不显示空格。底色调至 0% 会同时去掉磨砂。
- **壁纸与文字**　桌面文字随图片明暗调整。在「设置 → 壁纸与主题」调节亮度、模糊和遮罩，点击「恢复原图」可清除这些效果并保留当前图片。
- **滚轮切组**　单组浏览时，鼠标在分组栏上滚动可直接切组。长页面优先滚动内容，到边界后继续滚动可切组。整理模式、弹窗和可滚动卡片保留自己的操作。
- **卡片备份**　卡片导入和导出统一放在「设置 → 高级 → 卡片备份」。
- **个性化**　分组菜单可放在中间、左侧、右侧、顶部或底部。选中间且只有一组时，首页会隐藏菜单。主题色可选预设或输入十六进制色值。
- **搜索和工具**　输入站名可查找文件夹中的收藏。输入 `>base64` 或 `>cron` 后回车即可打开本地工具。日历、备忘录、天气和照片墙可从「＋ → 添加卡片」添加，自定义组件在「设置 → 高级」管理。

## 文档导航

- [English README](./README.en.md)
- [更新日志](./CHANGELOG.md)
- [Edge 商店](https://microsoftedge.microsoft.com/addons/detail/voidtab-cyberpunk-dashb/apddbplmmpiiocfilhceiopjcjpkcbdj?hl=zh-CN)
- [Releases](https://github.com/flycodeu/VoidTab/releases)

## 核心特性

- **沉浸式界面**：毛玻璃 UI、深浅色主题、赛博霓虹效果、网络图片/必应每日壁纸/本地图片或视频背景。
- **快捷访问管理**：支持分组、拖拽排序、站点自动图标、书签 HTML 导入和右键菜单。
- **聚合搜索**：内置 Google、Bing、Baidu 等搜索引擎，支持自定义搜索源与历史记录。
- **隐私空间**：可将网站或分组移入本地加密空间，通过设置页入口、入口暗号或快捷键访问。
- **终端模式**：提供 GUI/CLI 双模切换、命令输入、历史记录和自动补全体验。
- **组件生态**：内置天气、日历、倒计时、Cron、GitHub Trending、股票、系统监控、JWT、Base64、照片墙、小游戏等组件。
- **数据同步**：支持 WebDAV，同步配置、分组、站点和用户偏好，适配坚果云、Nextcloud 等服务。
- **AI 助手**：内置 AI 对话面板，可配置兼容接口，在新标签页内快速调用。

![VoidTab 经典布局](img/img.png)

## 安装方式

### Edge 商店安装

在 Edge 商店搜索 `VoidTab`，或直接打开：

[VoidTab - Edge 商店](https://microsoftedge.microsoft.com/addons/detail/voidtab-cyberpunk-dashb/apddbplmmpiiocfilhceiopjcjpkcbdj?hl=zh-CN)

商店版本安装方便并支持自动更新，但更新会受到商店审核时间影响。

### 手动安装扩展

1. 从 [Releases](https://github.com/flycodeu/VoidTab/releases) 下载最新版本。
2. 解压构建包。
3. 打开 `chrome://extensions/` 或 `edge://extensions/`。
4. 启用 `Developer mode` / `开发者模式`。
5. 点击 `Load unpacked` / `加载已解压的扩展程序`。
6. 选择解压后的 `dist` 目录。

### 从源码构建

```bash
git clone https://github.com/flycodeu/VoidTab.git
cd VoidTab
npm install
npm run build
```

构建完成后，扩展产物会生成在 `dist/`。

## 本地开发

```bash
npm install
npm run dev
```

开发服务器默认运行在 `http://localhost:5173`。网页开发模式适合调试 UI，但部分 Chrome Extension API、Chrome Storage 同步和跨域能力需要在扩展环境中验证。

常用命令：

```bash
npm run test
npm run typecheck
npm run build:web
npm run build:ext
npm run build
```

## 项目结构

```text
src/
├── app/shell/                 # 应用外壳、壁纸层、品牌元素
├── core/                      # 配置、存储、同步、主题和注册中心
├── features/                  # 业务功能模块
│   ├── ai/                    # AI 对话面板
│   ├── context-menu/          # 全局右键菜单
│   ├── home/                  # 首页网格和站点卡片
│   ├── navigation/            # 侧边栏、顶部操作和移动端分组导航
│   ├── privacy/               # 隐私空间
│   ├── settings/              # 设置面板
│   ├── terminal/              # 终端模式组件
│   └── widgets/               # 内置组件和组件市场
├── shared/                    # 通用 UI、图标、组合式函数、工具和类型
└── stores/                    # Pinia 状态管理
```

## 添加新组件

1. 在 `src/features/widgets/builtins/` 下创建组件目录，例如 `todo/`。
2. 编写 `TodoWidget.vue`，如需配置面板可添加 `TodoModal.vue`。
3. 在 `src/core/registry/widgets.ts` 注册组件元数据。
4. 在配置类型中补充必要字段，通常位于 `src/core/config/types.ts`。
5. 运行 `npm run test` 和 `npm run typecheck` 验证变更。

## 技术栈

- Vue 3 + Composition API
- TypeScript
- Vite 5
- Manifest V3
- Tailwind CSS
- Pinia
- IndexedDB
- Chrome Storage API
- WebDAV
- Phosphor Icons

## 隐私与数据

VoidTab 的配置默认保存在浏览器本地。启用 WebDAV 后，配置会同步到用户指定的 WebDAV 服务。AI、WebDAV 等敏感字段会在本地存储前进行保护处理，同步载荷会剥离敏感信息。第三方接口能力仅在相应组件启用时使用。

### 迁移账号与密码

右键网站图标选择「账号与密码」，可以为同一个网站保存多个登录账号、密码和私密备注。普通配置备份不含账号库。

1. 在「设置 → 隐私」导出加密账号文件 `voidtab-accounts.json`，另在「导入与备份」导出配置。请妥善保存导出时使用的主密码，遗忘后无法解密。
2. 换机时先恢复配置，再在「隐私」导入账号文件，保留原网站关联。合并会跳过重复项，保留内容不同的记录，继续使用本机主密码。选择「替换本机」会改用备份的主密码。
3. 需要自动同步时，在「云端同步」填写 HTTPS WebDAV 地址和凭据，在每台设备分别开启「WebDAV 加密同步账号」（默认关闭）。新设备选择「从云端恢复」。解锁时检查更新，保存时同步密文。两端均有修改时暂停覆盖，可手动合并。关闭同步会保留云端文件。

复制密码时可授权访问剪贴板。30 秒后，会核对复制标记和内容。内容改变或无法读取时会跳过清除。

### 隐私空间

隐私空间使用本地密码加密保存内容，可在 `设置 → 隐私 → 隐私空间` 打开，也可在搜索框输入默认入口暗号 `:void` 或使用 `Ctrl + Shift + .` 进入。进入后可以筛选当前桌面的网站和分组移入隐私空间，也可以恢复、删除内容，修改入口暗号或移除隐私空间。

## 致谢

- 感谢 Google Gemini 和 ChatGPT 对代码生成、重构和文档整理的帮助。
- 感谢 Open-Meteo 提供免费天气数据服务。
- 感谢 Phosphor Icons 提供图标库。

## 许可证

本项目基于 [MIT License](./LICENSE) 开源。
