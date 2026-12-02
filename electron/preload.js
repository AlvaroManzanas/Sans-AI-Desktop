const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("desktop", {
  platform: process.platform,
  copyText: (text) => ipcRenderer.invoke("clipboard:write", text),
  saveFile: (options) => ipcRenderer.invoke("file:save", options),
  openHelp: () => ipcRenderer.invoke("help:open"),
  closeWindow: () => ipcRenderer.invoke("window:close")
});
