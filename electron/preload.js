/**
 * ALPHA System - Preload Script
 * Securely exposes limited APIs to the renderer process via contextBridge
 */

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('alphaDesktop', {
  // ─── App Info ────────────────────────────────────────────
  isDesktop: true,
  platform: process.platform,
  getVersion: () => ipcRenderer.invoke('get-version'),

  // ─── Bridge Server Control ───────────────────────────────
  getBridgeStatus: () => ipcRenderer.invoke('bridge-status'),
  restartBridge: () => ipcRenderer.invoke('bridge-restart'),

  onBridgeLog: (callback) => {
    ipcRenderer.on('bridge-log', (_event, msg) => callback(msg));
  },
  onBridgeError: (callback) => {
    ipcRenderer.on('bridge-error', (_event, msg) => callback(msg));
  },

  // ─── Auto Update ────────────────────────────────────────
  checkForUpdates: () => ipcRenderer.invoke('check-updates'),
  onUpdateAvailable: (callback) => {
    ipcRenderer.on('update-available', (_event, info) => callback(info));
  },
  onUpdateDownloaded: (callback) => {
    ipcRenderer.on('update-downloaded', (_event, info) => callback(info));
  },

  // ─── Window Controls ────────────────────────────────────
  minimize: () => ipcRenderer.invoke('window-minimize'),
  maximize: () => ipcRenderer.invoke('window-maximize'),
  close: () => ipcRenderer.invoke('window-close'),

  // ─── Config ─────────────────────────────────────────────
  getConfig: () => ipcRenderer.invoke('get-config'),
  setConfig: (config) => ipcRenderer.invoke('set-config', config),
});
