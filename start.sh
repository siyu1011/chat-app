#!/bin/bash
# chat-app 一键启动脚本
cd "$(dirname "$0")"
echo "🚀 启动群聊服务..."
echo "   地址: http://$(curl -s ifconfig.me):3000"
echo "   退出: Ctrl+C"
echo ""
node server.js
