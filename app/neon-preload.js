const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("pilot", {
  level: (fn) => ipcRenderer.on("neon:level", (_, level) => fn(level)),
  transcript: (fn) => ipcRenderer.on("neon:transcript", (_, text) => fn(text)),
  send: (op, data) => ipcRenderer.invoke("neon:action", op, data),
  watch: (fn) => ipcRenderer.on("neon:event", (_, data) => fn(data)),
});
