const {contextBridge,ipcRenderer}=require('electron');contextBridge.exposeInMainWorld('tc',{catalog:()=>ipcRenderer.invoke('catalog'),command:(args)=>ipcRenderer.invoke('command',args)});


require('electron').contextBridge.exposeInMainWorld('tcAccount', {
    signIn: () => require('electron').ipcRenderer.invoke('tc-auth:signin'),
    signOut: () => require('electron').ipcRenderer.invoke('tc-auth:signout'),
    restore: () => require('electron').ipcRenderer.invoke('tc-auth:restore'),
    badges: () => require('electron').ipcRenderer.invoke('tc-auth:badges'),
    catalog: () => require('electron').ipcRenderer.invoke('tc-auth:catalog')
});

contextBridge.exposeInMainWorld('tcWindow', {
    closeMenu: () => ipcRenderer.invoke('tc-window:close-menu'),
    minimize: () => ipcRenderer.invoke('tc-window:minimize'),
    maximize: () => ipcRenderer.invoke('tc-window:maximize'),
    close: () => ipcRenderer.invoke('tc-window:close'),
    profile: () => ipcRenderer.invoke('tc-auth:account')
});
