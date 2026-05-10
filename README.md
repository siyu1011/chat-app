# Chat App — 轻量级 Web 群聊

一个轻量、部署简单的 Web 即时通讯应用，支持 AI 对话与联网搜索。基于 Socket.IO + SQLite，零外部依赖（除 Node.js 外），单文件启动。

## 功能

- 💬 **实时群聊** — WebSocket 长连接，消息即时送达
- 🤖 **AI 助手** — 发送 `@AI 你的问题` 调用 DeepSeek 模型回答（含联网搜索能力）
- 📝 **@总结** — 发送 `@总结` 自动总结最近 50 条聊天记录
- 👥 **在线成员实时列表** — 右侧栏展示当前在线人员
- 📦 **消息持久化** — SQLite 存储，重启不丢消息
- 🔐 **简单密码保护** — 加入需密码（默认 `2580`）
- 📱 **移动端适配** — 响应式布局，侧栏可折叠，键盘弹出自动适配

## 快速开始

```bash
# 1. 克隆
git clone https://github.com/siyu1011/chat-app.git
cd chat-app

# 2. 安装依赖
npm install

# 3. 配置环境变量（可选，不配则 AI 功能不可用）
export DEEPSEEK_API_KEY=你的key

# 4. 启动
npm start

# 默认监听 http://localhost:3000
```

### 通过 nginx 反向代理

```nginx
location /chat/ {
    proxy_pass http://127.0.0.1:3000/;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection 'upgrade';
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
}
```

## 技术栈

| 层 | 技术 |
|---|---|
| 前端 | 纯 HTML/CSS/JS，GSAP 动画，SVG 图标 |
| 后端 | Node.js + Express |
| 实时通信 | Socket.IO (WebSocket) |
| 数据库 | better-sqlite3 (WAL 模式) |
| AI | DeepSeek API |
| 联网搜索 | DuckDuckGo Lite |

## 环境变量

| 变量 | 必需 | 说明 |
|---|---|---|
| `DEEPSEEK_API_KEY` | 否 | DeepSeek API 密钥，用于 AI 对话功能 |
| `PORT` | 否 | 监听端口，默认 `3000` |

## 项目结构

```
chat-app/
├── server.js          # 服务端入口
├── public/
│   └── index.html     # 前端页面
├── package.json       # 依赖配置
├── .gitignore
└── README.md
```

## License

MIT
