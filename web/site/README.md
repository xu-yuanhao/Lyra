# Lyra 官网

在仓库根目录执行以下命令。官网构建需要桌面项目的 Vite 和渲染依赖。

```sh
pnpm --dir desktop install --frozen-lockfile
pnpm --dir web/site install --frozen-lockfile
pnpm --dir web/site dev
```

本地入口为 [中文](http://127.0.0.1:5180/zh) 和 [英文](http://127.0.0.1:5180/en)。

## 会话预览

启动开发服务或生产构建时，scripts/preview.mjs 使用桌面 Vite 配置构建 desktop/src/index.tsx。桌面源码变化后重新运行开发命令，或另开终端执行 pnpm --dir web/site preview:watch，构建完成后刷新网页。预览默认使用桌面棱光浅色。官网根路径按浏览器传递的系统语言选择中英文，/zh 和 /en 为显式语言链接。preview/boot.ts 安装本页内存会话接口，刷新或离开页面会清空内容。没有 Electron preload、模型连接或本机工具权限。

session-stage.tsx 通过 GSAP ScrollTrigger 驱动同一个 iframe 完成裁切、缩放与退出。窗口尺寸改变时重新计算会话宽度，滚动时只改变位移、缩放与圆角。减少动态效果时直接提供完整窗口。

## 组件来源

- [LeiBox Glass Accordion](https://ui.byunie.com/docs/animations/liquid-glass-accordion) 用在 FAQ。React 包中实际使用的源文件和 MIT 声明在 components/liquid-glass。依赖按来源 README 固定在 beta.13。
- [LeiBox ASCII Sharks](https://ui.byunie.com/docs/animations/ascii-sharks) 用于会话介绍。保留引擎内的授权，关闭示例输入框，离开视口时卸载。

## 检查

在 web/site 中运行 pnpm test、pnpm typecheck、pnpm build。用滚轮从会话正文向下滚动，先确认侧栏逐步露出，再确认完整窗口向上离场。在缩小状态输入消息，新建会话后搜索并重新打开，验证消息保留。展开 FAQ 再缩至窄屏，检查文档没有横向滚动。

法律页面保留历史版本，当前发布检查仍要求核对桌面协议和第三方声明。发布前须为当前版本更新并运行 pnpm legal:release-check。


