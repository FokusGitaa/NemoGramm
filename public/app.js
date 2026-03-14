const state = {
  token: localStorage.getItem('token') || '',
  me: null,
  socket: null,
  conversations: [],
  activeConversationId: null
};

const $ = (id) => document.getElementById(id);

function headers() {
  return { 'Content-Type': 'application/json', Authorization: `Bearer ${state.token}` };
}

async function api(url, options = {}) {
  const res = await fetch(url, options);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Ошибка запроса');
  return data;
}

async function requestCode() {
  const email = $('email').value.trim();
  await api('/api/auth/request-code', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }) });
  alert('Код отправлен. Проверьте почту.');
}

async function loginByCode() {
  const email = $('email').value.trim();
  const code = $('code').value.trim();
  const data = await api('/api/auth/verify-code', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, code }) });
  state.token = data.token;
  localStorage.setItem('token', data.token);
  await bootstrapAuthorized();
}

async function loadProfile() {
  state.me = await api('/api/profile/me', { headers: headers() });
  $('nickname').value = state.me.nickname || '';
  $('username').value = state.me.username || '';
  $('avatar').src = state.me.avatarUrl || '';
}

async function saveProfile() {
  const nickname = $('nickname').value.trim();
  const username = $('username').value.trim();
  await api('/api/profile/me', { method: 'PUT', headers: headers(), body: JSON.stringify({ nickname, username }) });
  await uploadAvatarIfNeeded();
  await loadProfile();
  alert('Профиль обновлен');
}

async function uploadAvatarIfNeeded() {
  const file = $('avatarInput').files[0];
  if (!file) return;
  const form = new FormData();
  form.append('avatar', file);
  const res = await fetch('/api/profile/avatar', { method: 'POST', headers: { Authorization: `Bearer ${state.token}` }, body: form });
  if (!res.ok) throw new Error('Ошибка загрузки аватара');
}

async function searchUsers() {
  const q = $('userSearch').value.trim();
  const users = await api(`/api/users/search?q=${encodeURIComponent(q)}`, { headers: headers() });
  $('searchResults').innerHTML = '';
  users.forEach((u) => {
    const li = document.createElement('li');
    li.innerHTML = `<strong>${u.nickname}</strong> @${u.username} <button>Открыть чат</button>`;
    li.querySelector('button').onclick = async () => {
      await api('/api/conversations', { method: 'POST', headers: headers(), body: JSON.stringify({ username: u.username }) });
      await loadConversations();
    };
    $('searchResults').appendChild(li);
  });
}

async function loadConversations() {
  state.conversations = await api('/api/conversations', { headers: headers() });
  $('conversationList').innerHTML = '';
  state.conversations.forEach((c) => {
    const li = document.createElement('li');
    li.textContent = `${c.other?.nickname || 'Без имени'} (@${c.other?.username || 'unknown'})`;
    li.onclick = () => openConversation(c.id, c.other);
    $('conversationList').appendChild(li);
  });
}

async function openConversation(conversationId, other) {
  state.activeConversationId = conversationId;
  $('chatTitle').textContent = `Чат с ${other?.nickname || ''}`;
  $('sendBox').classList.remove('hidden');
  const messages = await api(`/api/messages/${conversationId}`, { headers: headers() });
  renderMessages(messages);
}

function renderMessages(messages) {
  $('messages').innerHTML = '';
  messages.forEach(addMessage);
}

function addMessage(m) {
  const el = document.createElement('div');
  el.className = `msg ${m.senderId === state.me.id ? 'mine' : 'other'}`;
  el.textContent = m.text;
  $('messages').appendChild(el);
  $('messages').scrollTop = $('messages').scrollHeight;
}

function sendMessage() {
  const text = $('messageInput').value.trim();
  if (!text || !state.activeConversationId) return;
  state.socket.emit('message:send', { conversationId: state.activeConversationId, text });
  $('messageInput').value = '';
}

function connectSocket() {
  state.socket = io('/', { auth: { token: state.token } });
  state.socket.on('message:new', (m) => {
    if (m.conversationId === state.activeConversationId) addMessage(m);
    loadConversations();
  });
}

async function bootstrapAuthorized() {
  $('authBlock').classList.add('hidden');
  $('profileBlock').classList.remove('hidden');
  $('searchBlock').classList.remove('hidden');
  $('conversationListBlock').classList.remove('hidden');
  await loadProfile();
  await loadConversations();
  connectSocket();
}

$('sendCodeBtn').onclick = () => requestCode().catch((e) => alert(e.message));
$('loginBtn').onclick = () => loginByCode().catch((e) => alert(e.message));
$('saveProfileBtn').onclick = () => saveProfile().catch((e) => alert(e.message));
$('searchBtn').onclick = () => searchUsers().catch((e) => alert(e.message));
$('sendBtn').onclick = sendMessage;

if (state.token) bootstrapAuthorized().catch(() => localStorage.removeItem('token'));
