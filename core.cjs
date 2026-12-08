const {spawn}=require('node:child_process');
const {mkdtemp,writeFile,rm}=require('node:fs/promises');
const {tmpdir}=require('node:os');
const path=require('node:path');
const catalog=[{id:'studio',name:'TC Studio',repo:'eoegqe/TCStudioDownload',package:'tc-studio'}];
async function release(app){const r=await fetch(`https://api.github.com/repos/${app.repo}/releases/latest`,{headers:{Accept:'application/vnd.github+json'}});if(!r.ok)throw Error(`Release unavailable (HTTP ${r.status})`);return r.json()}
function run(cmd,args){return new Promise((resolve,reject)=>{const p=spawn(cmd,args,{stdio:['ignore','pipe','pipe']});let out='';p.stdout.on('data',d=>out+=d);p.stderr.on('data',d=>out+=d);p.on('error',reject);p.on('close',c=>c===0?resolve(out):reject(Error(out||`Exit ${c}`)))})}
async function status(app){try{const result = await run('dpkg-query',['-W','-f=${Status}|${Version}',app.package]);
    const [state, version] = result.trim().split('|');
    return state === 'install ok installed' ? version : null}catch{return null}}

async function install(app, action = 'install') {
    if (process.platform !== 'linux' || process.arch !== 'x64')
        throw Error('Only Linux x64 is currently supported.');

    const operations = require('./operations.cjs');
    const fs = require('node:fs/promises');
    const operation = operations.create(action, app.id);
    const id = operation.id;

    let dir;
    let handle;

    try {
        const r = await release(app);

        const asset = r.assets.find(a =>
            /amd64\.deb$|x64\.deb$/i.test(a.name)
        ) || r.assets.find(a =>
            /\.deb$/i.test(a.name) &&
            !/arm|i386/i.test(a.name)
        );

        if (!asset)
            throw Error('No compatible release available.');

        const signal = operations.signal(id);
        signal.throwIfAborted();

        dir = await mkdtemp(path.join(tmpdir(),'tc-'));

        const file = path.join(
            dir,path.basename(asset.name)
        );

        operations.update(id,{
            status:'downloading',
            total:asset.size || 0,
            filename:asset.name
        });

        const response = await fetch(
            asset.browser_download_url,
            {signal}
        );

        if (!response.ok)
            throw Error('Download HTTP ' + response.status);

        const total = Number(
            response.headers.get('content-length')
        ) || asset.size || 0;

        handle = await fs.open(file,'w');

        let received = 0;
        const started = Date.now();

        for await (const chunk of response.body) {
            signal.throwIfAborted();

            await handle.writeFile(chunk);
            received += chunk.length;

            operations.update(id,{
                received,
                total,
                progress:total
                    ? Math.min(99,Math.floor(received/total*100))
                    : 0,
                speed:received /
                    Math.max(0.1,(Date.now()-started)/1000)
            });
        }

        await handle.close();
        handle = null;

        signal.throwIfAborted();

        if (total && received !== total)
            throw Error('Downloaded file size does not match.');

        if (asset.digest?.startsWith('sha256:')) {
            const crypto = require('node:crypto');
            const stream = require('node:fs').createReadStream(file);
            const hash = crypto.createHash('sha256');

            for await (const chunk of stream)
                hash.update(chunk);

            if ('sha256:' + hash.digest('hex') !== asset.digest)
                throw Error('Downloaded file checksum does not match.');
        }

        signal.throwIfAborted();

        operations.update(id,{
            status:'installing',
            progress:100,
            speed:0
        });

        await run('pkexec',[
            '/usr/bin/apt-get','install','-y',file
        ]);

        operations.finish(id,'completed');
        return 'Installation completed';

    } catch (error) {
        const cancelled =
            operations.signal(id)?.aborted;

        operations.finish(
            id,
            cancelled ? 'cancelled' : 'failed',
            cancelled ? null : error.message
        );

        throw Error(cancelled
            ? 'Download cancelled.'
            : error.message);

    } finally {
        if (handle) await handle.close().catch(()=>{});

        if (dir) await rm(dir,{
            recursive:true,force:true
        });
    }
}

async function uninstall(app) {
    const operations = require('./operations.cjs');
    const operation = operations.create('uninstall',app.id);

    operations.update(operation.id,{status:'removing'});

    try {
        const result = await run('pkexec',[
            '/usr/bin/apt-get','remove','-y',app.package
        ]);

        operations.finish(operation.id,'completed');
        return result;
    } catch (error) {
        operations.finish(operation.id,'failed',error.message);
        throw error;
    }
}

async function command(args, onExit){const [cmd,id]=args;const app=catalog.find(a=>a.id===id);switch(cmd){case 'help':return 'tc — Open Desktop\ntc help — List commands\ntc list — List apps\ntc list --installed — Installed apps\ntc install <app> — Install app\ntc update <app> — Update app\ntc uninstall <app> — Remove app\ntc launch <app> — Launch app\ntc version — Show version';case 'version':case '--version':return '0.1.0';case 'list':{const rows=await Promise.all(catalog.map(async a=>({...a,version:await status(a)})));return rows.filter(a=>id!=='--installed'||a.version).map(a=>`${a.id}: ${a.name} — ${a.version||'Not installed'}`).join('\n')||'No installed apps'}case 'launch':{
            if(!app)throw Error('Unknown app');
            if(!await status(app))
                throw Error('Application not installed');
            await new Promise((resolve,reject)=>{
                const child=spawn(app.package,[],{
                    detached:true,
                    stdio:'ignore'
                });
                child.once('error',reject);
                child.once('exit',(code,signal)=>{
                    if(onExit) onExit(code,signal);
                });
                child.once('spawn',()=>{
                    child.unref();
                    resolve();
                });
            });
            return app.name+' launched';
        }
        case 'install':case 'update':if(!app)throw Error('Unknown app');return install(app,cmd);case 'uninstall':if(!app)throw Error('Unknown app');return uninstall(app);default:throw Error('Unknown command. Use tc help.')}}
module.exports={catalog,status,command,release};
