const { contextBridge, ipcRenderer } = require('electron')

// The page gets these few calls and nothing else from the computer.
contextBridge.exposeInMainWorld('desktop', {
  platform: process.platform,
  load: () => ipcRenderer.invoke('load'),
  save: (token, changes) => ipcRenderer.invoke('save', token, changes),
  saveNow: (token, changes) => ipcRenderer.sendSync('save-now', token, changes),
  project: (action, dir) => ipcRenderer.invoke('project', action, dir),
  paint: (theme) => ipcRenderer.send('paint', theme),
  agents: () => ipcRenderer.invoke('agents'),
  code: (pick) => ipcRenderer.invoke('code', pick),
  branches: () => ipcRenderer.invoke('branches'),
  openers: () => ipcRenderer.invoke('openers'),
  connect: () => ipcRenderer.invoke('connect'),
  openCode: (id) => ipcRenderer.invoke('open-code', id),
  dictate: () => ipcRenderer.invoke('dictate'),
  rules: (next) => ipcRenderer.invoke('rules', next),
  runs: () => ipcRenderer.invoke('runs'),
  run: (action, id, more) => ipcRenderer.invoke('run', action, id, more),
  link: (url, more) => ipcRenderer.invoke('link', url, more),
  mobbin: (action, ask) => ipcRenderer.invoke('mobbin', action, ask),
  note: (action, ask) => ipcRenderer.invoke('note', action, ask),
  council: (action, ask) => ipcRenderer.invoke('council', action, ask),
  onRun: (fn) => void ipcRenderer.on('run', (_e, state, from) => fn(state, from)),
  onMenu: (fn) => void ipcRenderer.on('menu', (_e, action) => fn(action)),
  onOutside: (fn) => void ipcRenderer.on('outside', (_e, news) => fn(news)),
  outsideDone: (id, result) => ipcRenderer.invoke('outside-done', id, result),
})
