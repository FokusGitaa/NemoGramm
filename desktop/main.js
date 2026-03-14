import { app, BrowserWindow } from 'electron';

function createWindow() {
  const win = new BrowserWindow({ width: 1280, height: 800, webPreferences: { contextIsolation: true } });
  win.loadURL(process.env.NEMOGRAMM_URL || 'http://localhost:3000');
}

app.whenReady().then(createWindow);
