const {app,BrowserWindow,ipcMain}=require('electron');const path=require('node:path');const core=require('./core.cjs');let win;if(!app.requestSingleInstanceLock())app.quit();else{app.on('second-instance',()=>{if(win){win.show();win.restore();win.focus()}});app.whenReady().then(()=>{win=new BrowserWindow({width:1000,height:680,show:!process.argv.includes('--background'),webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true}});win.loadFile('index.html')});app.on('window-all-closed',()=>app.quit())}ipcMain.handle('catalog',()=>Promise.all(core.catalog.map(async a=>({...a,version:await core.status(a)}))));ipcMain.handle('command',async (_,args)=>{
        let exited = false;
        const result = await core.command(args, (code, signal)=>{
            exited = true;
            if(win && !win.isDestroyed()){
                win.show();
                if(win.isMinimized()) win.restore();
                win.focus();

                if(code !== 0 || signal){
                    require('electron').dialog.showMessageBox(win,{
                        type:'warning',
                        title:'Application exited unexpectedly',
                        message:'The application closed unexpectedly.',
                        detail:signal
                            ? 'Signal: '+signal
                            : 'Exit code: '+code
                    });
                }
            }
        });
        if(args[0] === 'launch' && !exited && win && !win.isDestroyed()){
            win.hide();
        }
        
        if (args[0] === 'launch' && args[1] === 'studio') {
            require('./auth.cjs')
                .badgeEvent('studio_launch')
                .catch(console.error);
        }

        return result;
    });

const tcAuth = require('./auth.cjs');

ipcMain.handle('tc-auth:signin', () => tcAuth.signIn());
ipcMain.handle('tc-auth:signout', () => tcAuth.signOut());
ipcMain.handle('tc-auth:restore', () => tcAuth.restoreSession());
ipcMain.handle('tc-auth:account', () => tcAuth.getAccount());
ipcMain.handle('tc-auth:badges', () => tcAuth.getBadges());
ipcMain.handle('tc-auth:catalog', () => tcAuth.getBadgeCatalog());

require('electron').Menu.setApplicationMenu(null);
