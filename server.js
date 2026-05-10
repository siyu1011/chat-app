const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const Database = require('better-sqlite3');

// ---------- DeepSeek AI ----------
const DEEPSEEK_API_KEY = process.env.DEEPSEEK_API_KEY;

async function callDeepSeek(messages) {
  const res = await fetch('https://api.deepseek.com/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${DEEPSEEK_API_KEY}`,
    },
    body: JSON.stringify({
      model: 'deepseek-chat',
      messages,
      max_tokens: 1024,
      temperature: 0.7,
    }),
  });
  if (!res.ok) {
    const err = await res.text().catch(() => '');
    throw new Error(`DeepSeek ${res.status}: ${err}`);
  }
  const data = await res.json();
  return data.choices[0].message.content;
}

async function handleAICmd(socket, room, command, username) {
  // 取最近 50 条消息
  const rows = db.prepare(
    `SELECT username, content FROM messages
     WHERE room = ? ORDER BY created_at DESC LIMIT 50`
  ).all(room).reverse();

  // 统一转小写判断指令
  const lower = command.toLowerCase();

  socket.emit('ai_status', '🤖 AI 思考中...');

  try {
    let systemPrompt, userPrompt;

    if (lower.startsWith('@总结') || lower.startsWith('@zongjie')) {
      // ── @总结 ──
      systemPrompt = '你是一个群聊助手。请用中文总结以下聊天记录的核心讨论点，分条列出。';
      userPrompt = rows.map(r => `${r.username}: ${r.content}`).join('\n');
    } else if (lower.startsWith('@ai ') || lower.startsWith('@ai，') || lower === '@ai') {
      // ── @AI 提问 ── 先联网搜索再回复
      // 提取问题（去掉 @ai/@AI 前缀）
      let question = command.replace(/^@[aA][iI][，, ]*/, '').trim();
      if (!question) {
        socket.emit('ai_status', '❌ 请附上你的问题，例如 @AI 今天天气怎么样');
        return;
      }

      socket.emit('ai_status', '🔍 AI 正在联网搜索...');

      // 联网搜索
      let searchResults = [];
      try {
        const searchRes = await fetch(
          `https://lite.duckduckgo.com/lite/?q=${encodeURIComponent(question)}`,
          { headers: { 'User-Agent': 'Mozilla/5.0' } }
        );
        const html = await searchRes.text();
        // 从 DuckDuckGo Lite 的 HTML 里提取搜索结果标题和链接
        const links = [...html.matchAll(/<a[^>]*class="result-link"[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi)];
        const snippets = [...html.matchAll(/<p[^>]*class="result-snippet"[^>]*>([\s\S]*?)<\/p>/gi)];
        links.slice(0, 5).forEach((link, i) => {
          const snippet = snippets[i] ? snippets[i][1].replace(/<[^>]+>/g, '').trim() : '';
          const title = link[2].replace(/<[^>]+>/g, '').trim();
          if (title) {
            searchResults.push(`${i+1}. ${title} — ${link[1]}\n   ${snippet}`);
          }
        });
      } catch (e) {
        searchResults = ['（搜索暂时不可用）'];
      }

      systemPrompt = '你是一个知识渊博的AI助手。基于搜索结果和聊天记录回答问题。引用来源时标注序号。如果搜索结果不包含相关信息，用你自己的知识回答。';

      const searchBlock = searchResults.length > 0
        ? `\n\n以下是互联网搜索结果：\n${searchResults.join('\n\n')}`
        : '';

      userPrompt = (
        `用户 ${username} 提问：${question}` +
        searchBlock +
        `\n\n群聊最近消息：\n${rows.map(r => `${r.username}: ${r.content}`).join('\n')}`
      );
    } else {
      return; // 不认识的前缀，忽略
    }

    const reply = await callDeepSeek([
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ]);

    const msg = {
      id: Date.now(),
      username: '🤖 AI',
      content: reply,
      created_at: new Date().toISOString(),
    };

    // AI 回复也存进数据库
    db.prepare(
      `INSERT INTO messages (room, username, content) VALUES (?, ?, ?)`
    ).run(room, '🤖 AI', reply);

    io.to(room).emit('message', msg);
  } catch (err) {
    socket.emit('ai_status', `❌ AI 回复失败: ${err.message}`);
  }
}

// ---------- SQLite init ----------
const db = new Database('chat.db');
db.pragma('journal_mode = WAL');

db.exec(`
  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    room TEXT NOT NULL,
    username TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`);
db.exec(`
  CREATE INDEX IF NOT EXISTS idx_messages_room_time
  ON messages(room, created_at DESC)
`);

// ---------- Express + Socket.IO ----------
const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, 'public')));

const ROOM = 'lobby';
// socketId -> username
const roomMembers = new Map();

function broadcastMemberList(room) {
  const list = [...roomMembers.values()];
  io.to(room).emit('member_list', list);
  io.to(room).emit('member_count', list.length);
}

io.on('connection', (socket) => {
  console.log(`[connect] ${socket.id}`);

  // 用户加入房间
  socket.on('join', ({ username }) => {
    socket.join(ROOM);
    socket.data.username = username;
    socket.data.room = ROOM;
    roomMembers.set(socket.id, username);

    // 广播 xxx 加入了群聊 + 在线人数 + 用户列表
    io.to(ROOM).emit('system', `${username} 加入了群聊`);
    broadcastMemberList(ROOM);

    // 发送历史消息（最近 30 条）
    const rows = db.prepare(
      `SELECT id, username, content, created_at FROM messages
       WHERE room = ? ORDER BY created_at DESC LIMIT 30`
    ).all(ROOM).reverse();

    socket.emit('history', rows);
  });

  // 发送消息
  socket.on('message', ({ content }) => {
    const { username, room } = socket.data;
    if (!username || !content?.trim()) return;

    const trimmed = content.trim();
    const stmt = db.prepare(
      `INSERT INTO messages (room, username, content) VALUES (?, ?, ?)`
    );
    const result = stmt.run(room, username, trimmed);

    const msg = {
      id: result.lastInsertRowid,
      username,
      content: trimmed,
      created_at: new Date().toISOString(),
    };

    io.to(room).emit('message', msg);

    // AI 指令——不阻塞发送者，异步回复
    if (/^@(ai|总结|zongjie)[，,\s]?/i.test(trimmed) || trimmed === '@ai' || trimmed === '@AI') {
      handleAICmd(socket, room, trimmed, username);
    }
  });

  // 用户断开
  socket.on('disconnect', () => {
    const { username, room } = socket.data;
    if (username && room) {
      io.to(room).emit('system', `${username} 离开了群聊`);
    }
    roomMembers.delete(socket.id);
    broadcastMemberList(ROOM);
    console.log(`[disconnect] ${socket.id}`);
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`Chat server running on http://0.0.0.0:${PORT}`);
});
