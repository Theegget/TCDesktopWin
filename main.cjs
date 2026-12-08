const {app,BrowserWindow,ipcMain}=require('electron');const path=require('node:path');const core=require('./core.cjs');let win;if(!app.requestSingleInstanceLock())app.quit();else{app.on('second-instance',()=>{if(win){win.show();win.restore();win.focus()}});app.whenReady().then(()=>{win=new BrowserWindow({frame:false,width:1000,height:680,show:!process.argv.includes('--background'),webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true}});win.loadFile('index.html')});app.on('window-all-closed',()=>app.quit())}ipcMain.handle('catalog',()=>Promise.all(core.catalog.map(async a=>({...a,version:await core.status(a)}))));let activeOperations = 0;
ipcMain.handle('command',async (_,args)=>{
        const critical = ['install', 'update', 'uninstall']
            .includes(args[0]);

        if (critical) activeOperations++;

        try {
        let exited = false;
        const [action, appId] = args;
        const application = core.catalog.find(
            a => a.id === appId
        );
        const started = Date.now();

        const report = (type, details = {}) => {
            tcAuth.badgeEvent(type, details)
                .catch(console.error);
        };

        const result = await core.command(
            args,
            (code, signal) => {
                exited = true;

                report('app_exit', {
                    app_id: appId,
                    duration_ms: Date.now() - started,
                    exit_code: code,
                    signal: signal
                });

                if (code !== 0 || signal) {
                    report('app_crash', {
                        app_id: appId
                    });
                }

                if (win && !win.isDestroyed()) {
                    win.show();
                    if (win.isMinimized()) win.restore();
                    win.focus();

                    if (code !== 0 || signal) {
                        require('electron').dialog
                            .showMessageBox(win, {
                                type: 'warning',
                                title: 'Application exited unexpectedly',
                                message: 'The application closed unexpectedly.',
                                detail: signal
                                    ? 'Signal: ' + signal
                                    : 'Exit code: ' + code
                            });
                    }
                }
            }
        );

        if (application) {
            if (action === 'launch') {
                report('app_launch', {
                    app_id: appId
                });

                if (appId === 'studio') {
                    report('studio_launch');
                }

                if (!exited && win && !win.isDestroyed()) {
                    win.hide();
                }
            }

            if (action === 'install') {
                report('app_install', {
                    app_id: appId
                });
            }

            if (action === 'uninstall') {
                report('app_uninstall', {
                    app_id: appId
                });
            }

            if (action === 'update') {
                report('app_update', {
                    app_id: appId
                });
            }
        }

        return result;
        } finally {
            if (critical) activeOperations--;
        }
    });

const tcAuth = require('./auth.cjs');

ipcMain.handle('tc-auth:signin', () => tcAuth.signIn());
ipcMain.handle('tc-auth:signout', () => tcAuth.signOut());
ipcMain.handle('tc-auth:restore', () => tcAuth.restoreSession());
ipcMain.handle('tc-auth:account', () => tcAuth.getAccount());
ipcMain.handle('tc-auth:badges', () => tcAuth.getBadges());
ipcMain.handle('tc-auth:catalog', () => tcAuth.getBadgeCatalog());

require('electron').Menu.setApplicationMenu(null);

let tcQuitting = false;

app.on('before-quit', () => {
    tcQuitting = true;
});

app.on('browser-window-created', (_, window) => {
    window.on('close', event => {
        if (!tcQuitting) {
            event.preventDefault();
            window.hide();
        }
    });
});

ipcMain.handle('tc-window:minimize', () => {
    if (win) win.minimize();
});

ipcMain.handle('tc-window:maximize', () => {
    if (!win) return;
    if (win.isMaximized()) win.unmaximize();
    else win.maximize();
});

ipcMain.handle('tc-window:close', () => {
    if (win) win.hide();
});

ipcMain.handle('tc-window:close-menu', () => {
    const { Menu } = require('electron');

    Menu.buildFromTemplate([
        {
            label: 'Hide Desktop',
            click: () => win.hide()
        },
        { type: 'separator' },
        {
            label: 'Force close',
            click: async () => {
                if (activeOperations > 0 || tcOperations.active()) {
                    await require('electron').dialog.showMessageBox(win, {
                        type: 'warning',
                        title: 'Unable to force close',
                        message: 'Theegget Creations Desktop is currently performing an operation.',
                        detail: 'Please wait until it finishes to prevent data corruption.',
                        buttons: ['OK']
                    });
                    return;
                }

                app.quit();
            }
        }
    ]).popup({ window: win });
});


const tcOperations = require('./operations.cjs');
const tcSettings = require('./settings.cjs');

ipcMain.handle('tc-operations:list', () =>
    tcOperations.list()
);

ipcMain.handle('tc-operations:cancel', (_,id) =>
    tcOperations.cancel(id)
);

ipcMain.handle('tc-operations:clear', () =>
    tcOperations.clear()
);

ipcMain.handle('tc-settings:get', () =>
    tcSettings.get()
);

ipcMain.handle('tc-settings:set', (_,key,value) =>
    tcSettings.set(key,value)
);

ipcMain.handle('tc-updates:check', async () => {
    const applications = [];

    for (const application of core.catalog) {
        try {
            const installed = await core.status(application);
            if (!installed) continue;

            const release = await core.release(application);

            const latest = String(release.tag_name || '')
                .replace(/^v/i,'');

            const asset = release.assets.find(a =>
                /amd64\.deb$|x64\.deb$/i.test(a.name)
            );

            const {execFile} = require('node:child_process');
            const {promisify} = require('node:util');

            let available = false;

            if (latest && asset) {
                try {
                    await promisify(execFile)('dpkg',[
                        '--compare-versions',latest,'gt',installed
                    ]);
                    available = true;
                } catch {}
            }

            applications.push({
                id:application.id,
                name:application.name,
                installed,
                latest,
                available
            });
        } catch (error) {
            applications.push({
                id:application.id,
                name:application.name,
                error:error.message
            });
        }
    }

    return {
        desktopVersion:app.getVersion(),
        applications
    };
});
