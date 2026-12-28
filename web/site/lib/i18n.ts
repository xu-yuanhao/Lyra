export const SITE_LOCALES = ["en", "zh"] as const;
export type SiteLocale = (typeof SITE_LOCALES)[number];
export function isSiteLocale(value: string): value is SiteLocale {
  return value === "en" || value === "zh";
}
const copy = {
  zh: {
    metadata: {
      title: "Lyra 桌面智能体",
      description:
        "让 Lyra 在项目里读文件、查网页、运行命令。在会话中交代任务，在工作区查看过程和结果。",
    },
    title: "Lyra 会话首页",
    nav: ["概览", "使用场景", "工作区", "常见问题"],
    top: "返回顶部",
    headline: "让 Lyra 接手桌面上的工作。",
    lead: "把项目交给一个能读文件、浏览网页、运行命令的智能体。你可以在会话里补充要求，也可以随时打开工作区，亲自查看每一步。",
    start: "从一件具体的事开始。",
    startBody:
      "从你手里的材料说起，告诉 Lyra 希望拿到什么，以及哪些地方先别动。下面是几种适合交给它的任务。",
    copy: "复制提示词",
    copied: "已复制",
    copyError: "请选择并复制下方文字",
    example: "提示词示例",
    jobs: [
      [
        "接手项目",
        "看懂陌生的代码库",
        "从启动命令追到第一个页面，再沿着用户操作找到数据写入的位置。让 Lyra 把关键文件、调用关系和仍需确认的问题整理在一起。",
        "先读 README 和项目清单，再追踪一次登录请求。列出入口文件、会话保存位置和现有测试，给我一份带文件路径的上手指南。先不要改代码。",
      ],
      [
        "研究资料",
        "把分散的资料变成一份判断",
        "让 Lyra 打开原始页面，对照更新日期、适用条件和例外。读到关键结论时，可以顺着引用回到原文，核对影响决定的细节。",
        "比较我们正在用的三个存储服务。按月存储 2 TB、下载 500 GB 估算费用，分别列出免费额度和超额单价。附上官方价格页，查不到的单独标注。",
      ],
      [
        "修复问题",
        "从一次失败追到原因",
        "把报错和复现步骤发给 Lyra。它可以查看相关改动，运行出错的测试，缩小问题范围。确认修复方向后，再让它修改代码并复测。",
        "窄窗口下切换两次标签，编辑器会变成空白。先复现，找到首次出现错误的地方。做最小改动，补一条回归测试，再按原步骤验证。",
      ],
      [
        "准备发布",
        "写出用户看得懂的更新说明",
        "把提交记录、需求文档和测试结果放在一起。让 Lyra 按用户能感受到的变化组织内容，保留升级步骤与已知限制。",
        "对照上一个发布标签和当前分支，把变化分成新增、修复和需要手动处理的事项。每条关联原始提交，把没有测试结果的改动放进待核验清单。",
      ],
    ],
    workspace: "一个会话，连着整个项目。",
    body: "对话留在主窗口。需要查看文件、核对网页或盯着命令输出时，打开独立工作区，在标签之间切换。",
    tools: [
      [
        "文件",
        "直接从项目出发",
        "选择项目目录，把文件带进会话。需要具体改动时，指出文件、范围和预期结果。回到同一项目，可以找回此前的讨论。",
      ],
      [
        "浏览器",
        "随时回到原文",
        "在回答中点开网页引用，来源会在工作区的新标签打开。保留几份资料并排核对，读到新的线索，再把问题带回会话。",
      ],
      [
        "终端",
        "在运行中查看结果",
        "用不同终端会话分别启动服务、运行测试和查看日志。分屏对照输出，切回对话继续沟通，稍后再回来检查进度。",
      ],
    ],
    setup: "让 Lyra 适应你的工作方式。",
    settings: [
      [
        "模型",
        "按任务选择模型",
        "在设置中添加模型服务，选择本次会话使用的模型。梳理资料、编写代码或审阅方案时，可以根据任务需要切换。",
      ],
      [
        "Skills",
        "把重复交代的要求写成技能",
        "将代码审查清单、报告结构或发布流程整理成技能。按项目决定哪些技能可用，让不同项目沿用各自的规范。",
      ],
      [
        "MCP",
        "接入你已经在用的工具",
        "配置 MCP 服务，按项目管理可用能力。为研究项目接入资料源，为工程项目连接开发工具，分别控制它们的使用范围。",
      ],
    ],
    ocean: "留在会话里，随时改变方向。",
    oceanText:
      "任务进行时，查看步骤和工具结果。遇到需要确认的操作，先检查请求，再决定是否继续。下次打开 Lyra，从历史会话回到上次讨论的地方。",
    pause: "暂停动效",
    play: "播放动效",
    faq: "常见问题",
    faqIntro: "关于桌面版、模型连接与工具权限。",
    dismiss: "关闭回答",
    questions: [
      [
        "Lyra 是什么？",
        "Lyra 是一款以会话为中心的桌面智能体。它能结合项目文件、网页和终端处理任务。你可以在同一段对话里提出要求、跟进进度和检查结果。",
      ],

      [
        "如何开始使用桌面版？",
        "打开设置，添加模型服务并选择模型。需要处理本地文件时，先选择项目目录，再在该项目里新建会话。",
      ],
      [
        "文件会发送给模型吗？",
        "桌面版处理请求时，相关消息、文件内容和工具结果可能发送给你配置的模型服务。处理敏感材料前，请确认项目范围、服务条款和工具权限。",
      ],
      [
        "怎样控制工具权限？",
        "在桌面端选择审批模式，按项目管理技能和 MCP 服务。收到操作请求后，可以查看目标与操作内容，再决定是否允许。",
      ],
      [
        "支持哪些系统？",
        "桌面端面向 Windows、macOS 和 Linux。可用的终端、系统授权和桌面集成取决于运行环境。",
      ],
    ],
    download: "下载 Lyra",
    releaseNotes: "版本说明与校验值",
    contact: "邮件联系",
    legal: "历史法律文档",
    personalNotice: "开发者个人账号",
  },
  en: {
    metadata: {
      title: "Desktop agent",
      description:
        "Work with project files, web sources and terminal commands in a single Lyra conversation. Explore the desktop interface in your browser.",
    },
    title: "Lyra conversation home",
    nav: ["Overview", "Use cases", "Workspace", "FAQ"],
    top: "Back to top",
    headline: "Give Lyra a job on your desktop.",
    lead: "Work with an agent that can read your project, browse the web and run commands. Steer the work in conversation and open the workspace to inspect each step.",
    start: "Start with a specific task.",
    startBody:
      "Tell Lyra what you have, what you need back and what to leave untouched. Here are four ways to start a conversation.",
    copy: "Copy prompt",
    copied: "Copied",
    copyError: "Select the prompt below to copy it",
    example: "Example prompt",
    jobs: [
      [
        "Onboard",
        "Find your way around a codebase",
        "Trace an action from the first screen to the code that writes data. Ask Lyra for a map of the key files, the calls between them and the questions still worth asking.",
        "Read the README and project manifests, then trace one sign-in request. Write an onboarding guide with paths to the entry points, session storage and existing tests. Leave the code untouched.",
      ],
      [
        "Research",
        "Make a decision from scattered sources",
        "Have Lyra compare dates, terms and exceptions across original sources. Follow a citation back to the page to check the detail that could change your decision.",
        "Compare the three storage providers we use. Estimate monthly costs for 2 TB stored and 500 GB downloaded. List free allowances and overage rates, link the official pricing pages and flag missing data.",
      ],
      [
        "Debug",
        "Trace a failure to its cause",
        "Share an error and the steps to reproduce it. Lyra can inspect recent changes, run a failing test and narrow down the cause before you agree on a fix.",
        "The editor goes blank after switching tabs twice in a narrow window. Reproduce it and find the first failure. Make the smallest fix, add a regression test and repeat the original steps.",
      ],
      [
        "Release",
        "Explain what changed for users",
        "Turn commits, requirements and test results into release notes. Group changes by what users will notice and keep migration steps and limitations easy to find.",
        "Compare this branch with the last release tag. Group the changes into new features, fixes and manual upgrades. Link each item to a commit and flag anything that still needs testing.",
      ],
    ],
    workspace: "One conversation, connected to your project.",
    body: "Keep the conversation open. When you need to check a source, read a file or follow a command, open the workspace alongside it.",
    tools: [
      [
        "Files",
        "Start inside your project",
        "Choose a folder and bring files into the conversation. Point to the area you want changed and describe the result. Return to the project to find the discussions that led there.",
      ],
      [
        "Browser",
        "Go back to the source",
        "Open a citation in a new workspace tab. Keep several references open while you compare details, then bring the next question back to the conversation.",
      ],
      [
        "Terminal",
        "See what is running",
        "Use separate terminal sessions for your dev server, tests and logs. Split a pane to compare output, switch back to chat and return to the same session later.",
      ],
    ],
    setup: "Make Lyra work your way.",
    settings: [
      [
        "Models",
        "Choose a model for the task",
        "Add a provider in settings and choose a model for your conversation. Switch as you move from research to implementation and review.",
      ],
      [
        "Skills",
        "Give recurring work a starting point",
        "Turn a review checklist, report format or release process into a skill. Decide which projects can use it so each team can keep its conventions.",
      ],
      [
        "MCP",
        "Connect the tools you use",
        "Configure MCP servers and manage access by project. Connect reference sources for research and developer tools for engineering, with separate scopes for each.",
      ],
    ],
    ocean: "Stay in the conversation.",
    oceanText:
      "Follow steps and tool results as work progresses. Review requests that need approval before deciding how to proceed. When you return, open a previous conversation to pick up the thread.",
    pause: "Pause motion",
    play: "Play motion",
    faq: "Frequently asked questions",
    faqIntro: "Desktop setup, models and tool permissions.",
    dismiss: "Close answer",
    questions: [
      [
        "What is Lyra?",
        "Lyra is a desktop agent built around conversations. Give it a task involving project files, web pages or terminal commands, follow its progress and review the results in the same thread.",
      ],

      [
        "How do I get started?",
        "In the desktop app, add a provider in Settings and select a model. To work with local files, choose a project directory and start a conversation there.",
      ],
      [
        "Can a model see my files?",
        "Relevant messages, file contents and tool results may be sent to your configured provider. Review the project scope, provider terms and tool permissions before working with sensitive material.",
      ],
      [
        "How do approvals work?",
        "Choose an approval mode in the desktop app and manage skills and MCP servers per project. Review the requested action and its target before granting access.",
      ],
      [
        "Which systems are supported?",
        "Lyra targets Windows, macOS and Linux. Shells, permissions and integrations vary by system.",
      ],
    ],
    download: "Download Lyra",
    releaseNotes: "Release notes and checksums",
    contact: "Email",
    legal: "Legal archive",
    personalNotice: "Developer accounts",
  },
};
export type SiteCopy = (typeof copy)[SiteLocale];
export const getDictionary = (locale: SiteLocale) => copy[locale];
