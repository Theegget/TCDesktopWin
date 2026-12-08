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
async function install(app){if(process.platform!=='linux'||process.arch!=='x64')throw Error('Only Linux x64 is supported in this preview');const r=await release(app);const a=r.assets.find(a=>/amd64\.deb$|x64\.deb$/i.test(a.name))||r.assets.find(a=>/\.deb$/i.test(a.name)&&!/arm|i386/i.test(a.name));if(!a)throw Error('No compatible DEB release');const dir=await mkdtemp(path.join(tmpdir(),'tc-'));try{const f=path.join(dir,path.basename(a.name));const res=await fetch(a.browser_download_url);if(!res.ok)throw Error('Download failed');await writeFile(f,Buffer.from(await res.arrayBuffer()));await run('pkexec',['/usr/bin/apt-get','install','-y',f]);return 'Installation completed'}finally{await rm(dir,{recursive:true,force:true})}}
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
        case 'install':case 'update':if(!app)throw Error('Unknown app');return install(app);case 'uninstall':if(!app)throw Error('Unknown app');return run('pkexec',['/usr/bin/apt-get','remove','-y',app.package]);default:throw Error('Unknown command. Use tc help.')}}
module.exports={catalog,status,command};
