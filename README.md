# NemoGramm

Личный мессенджер с:
- входом по email-коду;
- профилем (аватар, nickname, username);
- чатами 1-на-1 в реальном времени (Socket.IO);
- веб-доступом через браузер;
- заготовками для Android (Capacitor) и Windows (Electron).

## 1) Запуск backend + web

```bash
npm install
cp .env.example .env
npm run dev
```

Откройте `http://localhost:3000`.

## 2) Email-коды

- Для production задайте SMTP переменные в `.env`.
- Без SMTP письмо эмулируется и код выводится в консоль сервера.

## 3) Windows приложение

```bash
cd desktop
npm install
npm start
```

Перед запуском desktop убедитесь, что основной сервер `npm run dev` уже работает.

## 4) Android приложение

```bash
cd mobile
npm install
npm run android
```

Откроется Android Studio проект с webview-клиентом, который подключается к `http://10.0.2.2:3000` (локальный сервер хоста для Android-эмулятора).

## API (кратко)

- `POST /api/auth/request-code`
- `POST /api/auth/verify-code`
- `GET /api/profile/me`
- `PUT /api/profile/me`
- `POST /api/profile/avatar`
- `GET /api/users/search?q=`
- `GET /api/conversations`
- `POST /api/conversations`
- `GET /api/messages/:conversationId`

## Важное

Это рабочий MVP для личного использования и дальнейшего расширения (группы, push-уведомления, шифрование, удалённый storage, moderation, etc.).
