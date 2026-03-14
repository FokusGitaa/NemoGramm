import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { createServer } from 'http';
import { Server } from 'socket.io';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import jwt from 'jsonwebtoken';
import nodemailer from 'nodemailer';
import { nanoid } from 'nanoid';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer, { cors: { origin: '*' } });

const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'change-me-secret';
const DATA_FILE = path.join(__dirname, 'data', 'db.json');
const UPLOAD_DIR = path.join(__dirname, 'uploads');

if (!fs.existsSync(path.dirname(DATA_FILE))) fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const defaultDB = { users: [], pendingCodes: [], conversations: [], messages: [] };
if (!fs.existsSync(DATA_FILE)) fs.writeFileSync(DATA_FILE, JSON.stringify(defaultDB, null, 2));

const readDB = () => JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
const writeDB = (db) => fs.writeFileSync(DATA_FILE, JSON.stringify(db, null, 2));

app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use('/uploads', express.static(UPLOAD_DIR));
app.use(express.static(path.join(__dirname, 'public')));

const storage = multer.diskStorage({
  destination: (_, __, cb) => cb(null, UPLOAD_DIR),
  filename: (_, file, cb) => cb(null, `${Date.now()}-${nanoid(8)}${path.extname(file.originalname)}`)
});
const upload = multer({ storage });

async function getTransporter() {
  const host = process.env.SMTP_HOST;
  if (host) {
    return nodemailer.createTransport({
      host,
      port: Number(process.env.SMTP_PORT || 587),
      secure: false,
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined
    });
  }
  return nodemailer.createTransport({ jsonTransport: true });
}

async function sendCodeEmail(to, code) {
  const transporter = await getTransporter();
  const info = await transporter.sendMail({
    from: process.env.MAIL_FROM || 'noreply@nemogramm.local',
    to,
    subject: 'NemoGramm: код подтверждения',
    text: `Ваш код подтверждения: ${code}. Он действует 10 минут.`
  });
  if (!process.env.SMTP_HOST) {
    console.log('DEV EMAIL OUTPUT:', info.message);
  }
}

function auth(req, res, next) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return res.status(401).json({ error: 'Не авторизован' });
  try {
    req.user = jwt.verify(header.slice(7), JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'Невалидный токен' });
  }
}

app.post('/api/auth/request-code', async (req, res) => {
  const { email } = req.body;
  if (!email || !email.includes('@')) return res.status(400).json({ error: 'Некорректный email' });

  const db = readDB();
  const code = `${Math.floor(100000 + Math.random() * 900000)}`;
  db.pendingCodes = db.pendingCodes.filter((c) => c.email !== email);
  db.pendingCodes.push({ email, code, expiresAt: Date.now() + 10 * 60 * 1000 });
  writeDB(db);

  await sendCodeEmail(email, code);
  res.json({ ok: true, message: 'Код отправлен на email' });
});

app.post('/api/auth/verify-code', (req, res) => {
  const { email, code } = req.body;
  const db = readDB();
  const found = db.pendingCodes.find((c) => c.email === email && c.code === code && c.expiresAt > Date.now());
  if (!found) return res.status(400).json({ error: 'Неверный или просроченный код' });

  db.pendingCodes = db.pendingCodes.filter((c) => !(c.email === email && c.code === code));
  let user = db.users.find((u) => u.email === email);
  if (!user) {
    user = {
      id: nanoid(),
      email,
      nickname: email.split('@')[0],
      username: `user_${nanoid(6)}`,
      avatarUrl: ''
    };
    db.users.push(user);
  }
  writeDB(db);

  const token = jwt.sign({ id: user.id, email: user.email }, JWT_SECRET, { expiresIn: '30d' });
  res.json({ token, user });
});

app.get('/api/profile/me', auth, (req, res) => {
  const db = readDB();
  const user = db.users.find((u) => u.id === req.user.id);
  if (!user) return res.status(404).json({ error: 'Пользователь не найден' });
  res.json(user);
});

app.put('/api/profile/me', auth, (req, res) => {
  const { nickname, username } = req.body;
  const db = readDB();
  const me = db.users.find((u) => u.id === req.user.id);
  if (!me) return res.status(404).json({ error: 'Пользователь не найден' });

  if (username) {
    const exists = db.users.some((u) => u.username === username && u.id !== me.id);
    if (exists) return res.status(400).json({ error: 'username уже занят' });
    me.username = username;
  }
  if (nickname) me.nickname = nickname;

  writeDB(db);
  res.json(me);
});

app.post('/api/profile/avatar', auth, upload.single('avatar'), (req, res) => {
  const db = readDB();
  const me = db.users.find((u) => u.id === req.user.id);
  if (!me) return res.status(404).json({ error: 'Пользователь не найден' });
  if (!req.file) return res.status(400).json({ error: 'Файл не передан' });

  me.avatarUrl = `/uploads/${req.file.filename}`;
  writeDB(db);
  res.json(me);
});

app.get('/api/users/search', auth, (req, res) => {
  const query = (req.query.q || '').toString().toLowerCase();
  const db = readDB();
  const users = db.users.filter((u) => u.id !== req.user.id && (u.username.toLowerCase().includes(query) || u.nickname.toLowerCase().includes(query)));
  res.json(users.slice(0, 20));
});

app.get('/api/conversations', auth, (req, res) => {
  const db = readDB();
  const mine = db.conversations.filter((c) => c.memberIds.includes(req.user.id)).map((c) => {
    const otherId = c.memberIds.find((id) => id !== req.user.id);
    const other = db.users.find((u) => u.id === otherId);
    const last = db.messages.filter((m) => m.conversationId === c.id).at(-1);
    return { ...c, other, lastMessage: last || null };
  });
  res.json(mine);
});

app.post('/api/conversations', auth, (req, res) => {
  const { username } = req.body;
  const db = readDB();
  const target = db.users.find((u) => u.username === username);
  if (!target) return res.status(404).json({ error: 'Пользователь не найден' });

  let conv = db.conversations.find((c) => c.memberIds.includes(req.user.id) && c.memberIds.includes(target.id) && c.memberIds.length === 2);
  if (!conv) {
    conv = { id: nanoid(), memberIds: [req.user.id, target.id], createdAt: Date.now() };
    db.conversations.push(conv);
    writeDB(db);
  }
  res.json(conv);
});

app.get('/api/messages/:conversationId', auth, (req, res) => {
  const { conversationId } = req.params;
  const db = readDB();
  const conv = db.conversations.find((c) => c.id === conversationId && c.memberIds.includes(req.user.id));
  if (!conv) return res.status(404).json({ error: 'Чат не найден' });

  const items = db.messages.filter((m) => m.conversationId === conversationId);
  res.json(items);
});

io.use((socket, next) => {
  try {
    const token = socket.handshake.auth.token;
    socket.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    next(new Error('unauthorized'));
  }
});

io.on('connection', (socket) => {
  const db = readDB();
  const myConversationIds = db.conversations.filter((c) => c.memberIds.includes(socket.user.id)).map((c) => c.id);
  myConversationIds.forEach((id) => socket.join(id));

  socket.on('message:send', ({ conversationId, text }) => {
    const dbState = readDB();
    const conv = dbState.conversations.find((c) => c.id === conversationId && c.memberIds.includes(socket.user.id));
    if (!conv || !text?.trim()) return;

    const message = { id: nanoid(), conversationId, senderId: socket.user.id, text: text.trim(), createdAt: Date.now() };
    dbState.messages.push(message);
    writeDB(dbState);

    io.to(conversationId).emit('message:new', message);
  });
});

app.get('*', (_, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

httpServer.listen(PORT, () => {
  console.log(`NemoGramm started on http://localhost:${PORT}`);
});
