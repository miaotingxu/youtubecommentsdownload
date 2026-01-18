
import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('electronAPI', {
  startCrawl: (url: string) => ipcRenderer.send('start-crawl', url),
  stopCrawl: () => ipcRenderer.send('stop-crawl'),
  onInit: (callback: (data: any) => void) => ipcRenderer.on('init', (_event, data) => callback(data)),
  onBatch: (callback: (comments: any[]) => void) => ipcRenderer.on('batch', (_event, comments) => callback(comments)),
  onDone: (callback: () => void) => ipcRenderer.on('done', () => callback()),
  onError: (callback: (message: string) => void) => ipcRenderer.on('error', (_event, message) => callback(message)),
  // Cleanup listeners
  removeAllListeners: (channel: string) => ipcRenderer.removeAllListeners(channel)
});
