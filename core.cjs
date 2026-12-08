const {spawn,execFile}=require('node:child_process');
const {mkdtemp,rm,open}=require('node:fs/promises');
const {createReadStream,existsSync}=require('node:fs');
const {tmpdir}=require('node:os');
const path=require('node:path');
const crypto=require('node:crypto');
const {promisify}=require('node:util');
const {shell}=require('electron');
const exec=promisify(execFile);
const operations=require('./operations.cjs');
const catalog=[{id:'studio',name:'TC Studio',repo:'Theegget/TCStudioDownload',package:'tc-studio'}];
const getApp=id=>catalog.find(a=>a.id===id);
async function release(application){
 const r=await fetch('https://api.github.com/repos/'+application.repo+'/releases/latest',{headers:{Accept:'application/vnd.github+json','User-Agent':'TCDesktopWin'}});
 if(!r.ok)throw Error('Release unavailable (HTTP '+r.status+')');
 return r.json();
}
async function run(command,args){
 return new Promise((resolve,reject)=>{
  const child=spawn(command,args,{windowsHide:true,stdio:['ignore','pipe','pipe']});
  let output='';child.stdout.on('data',d=>output+=d);child.stderr.on('data',d=>output+=d);
  child.once('error',reject);child.once('close',code=>code===0?resolve(output):reject(Error(output||'Exit '+code)));
 });
}
async function installedDetails(application){
 if(process.platform!=='win32')return null;
 if(application.id!=='studio')return null;
 const ps=[
  "$ErrorActionPreference='Stop'",
  "$paths=@('HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*')",
  "$apps=Get-ItemProperty -Path $paths -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName -match '^(TC Studio|Theegget Creations Studio)(\\b|$)' }",
  "$apps | Select-Object -First 1 DisplayName,DisplayVersion,InstallLocation,DisplayIcon,UninstallString | ConvertTo-Json -Compress"
 ].join(';');
 try{
  const {stdout}=await exec('powershell.exe',['-NoProfile','-NonInteractive','-Command',ps],{timeout:20000,windowsHide:true,maxBuffer:1024*1024});
  return stdout.trim()?JSON.parse(stdout):null;
 }catch(error){if(error.killed)throw Error('Windows registry check timed out');return null;}
}
async function status(application){const entry=await installedDetails(application);return entry?entry.DisplayVersion||'Installed':null}
function windowsInstaller(releaseInfo){
 const assets=releaseInfo.assets.filter(a=>a.state==='uploaded'&&/\.exe$/i.test(a.name));
 return assets.find(a=>/setup|install/i.test(a.name))||assets[0]||null;
}
async function install(application,action='install'){
 if(process.platform!=='win32'||process.arch!=='x64')throw Error('Windows x64 is required.');
 const op=operations.create(action,application.id);const id=op.id;let dir,handle;
 try{
  const r=await release(application),asset=windowsInstaller(r);
  if(!asset)throw Error('No Windows installer is available in the latest release.');
  const signal=operations.signal(id);signal.throwIfAborted();
  dir=await mkdtemp(path.join(tmpdir(),'tc-desktop-'));
  const file=path.join(dir,path.basename(asset.name));
  operations.update(id,{status:'downloading',total:asset.size||0,filename:asset.name});
  const response=await fetch(asset.browser_download_url,{signal,headers:{'User-Agent':'TCDesktopWin'}});
  if(!response.ok||!response.body)throw Error('Installer download HTTP '+response.status);
  const total=Number(response.headers.get('content-length'))||asset.size||0;
  handle=await open(file,'w');let received=0;const started=Date.now();const hash=crypto.createHash('sha256');
  for await(const chunk of response.body){
   signal.throwIfAborted();await handle.writeFile(chunk);hash.update(chunk);received+=chunk.length;
   operations.update(id,{received,total,progress:total?Math.min(99,Math.floor(received/total*100)):0,speed:received/Math.max(.1,(Date.now()-started)/1000)});
  }
  await handle.close();handle=null;signal.throwIfAborted();
  if(total&&received!==total)throw Error('Downloaded installer size does not match.');
  if(asset.digest?.startsWith('sha256:')&&'sha256:'+hash.digest('hex')!==asset.digest)throw Error('Downloaded installer checksum does not match.');
  operations.update(id,{status:'installing',progress:100,speed:0});
  // Do not silently install software or request elevation. Launch the publisher's setup UI.
  const child=spawn(file,[],{detached:true,stdio:'ignore',windowsHide:false});
  await new Promise((resolve,reject)=>{child.once('spawn',resolve);child.once('error',reject)});
  // Retain installer until its process exits; some installers launch child processes.
  child.once('exit',()=>rm(dir,{recursive:true,force:true}).catch(()=>{}));dir=null;child.unref();
  operations.finish(id,'completed');
  return 'Windows installer launched. Complete the setup window to finish.';
 }catch(error){
  const cancelled=operations.signal(id)?.aborted;
  operations.finish(id,cancelled?'cancelled':'failed',cancelled?null:error.message);
  throw Error(cancelled?'Download cancelled.':error.message);
 }finally{if(handle)await handle.close().catch(()=>{});if(dir)await rm(dir,{recursive:true,force:true})}
}
async function uninstall(application){
 const op=operations.create('uninstall',application.id);
 try{operations.update(op.id,{status:'removing'});
  await shell.openExternal('ms-settings:appsfeatures');
  operations.finish(op.id,'completed');
  return 'Windows Installed Apps opened. Choose '+application.name+' and select Uninstall.';
 }catch(error){operations.finish(op.id,'failed',error.message);throw error}
}
async function launch(application,onExit){
 if(!await status(application))throw Error('Application not installed.');
 const info=await installedDetails(application);
 const candidates=[
  info?.InstallLocation&&path.join(info.InstallLocation,'TC Studio.exe'),
  info?.InstallLocation&&path.join(info.InstallLocation,'TCStudio.exe'),
  path.join(process.env.LOCALAPPDATA||'C:\\','Programs','TC Studio','TC Studio.exe'),
  path.join(process.env.LOCALAPPDATA||'C:\\','Programs','tc-studio','TC Studio.exe'),
  path.join(process.env.ProgramFiles||'C:\\Program Files','TC Studio','TC Studio.exe')
 ].filter(Boolean);
 const exe=candidates.find(existsSync);
 if(!exe)throw Error('TC Studio is installed, but its executable was not found. Launch it from the Windows Start menu.');
 await new Promise((resolve,reject)=>{
  const child=spawn(exe,[],{detached:true,stdio:'ignore',windowsHide:false});
  child.once('error',reject);child.once('spawn',()=>{child.unref();resolve()});
  child.once('exit',(code,signal)=>onExit?.(code,signal));
 });
 return application.name+' launched';
}
async function command(args,onExit){
 const [verb,id]=args,application=getApp(id);
 switch(verb){
 case 'help':return 'tcd help — Commands\\ntcd list — TC apps\\ntcd list --installed — Installed apps\\ntcd install <app> — Download setup\\ntcd update <app> — Download latest setup\\ntcd uninstall <app> — Open Windows uninstall settings\\ntcd launch <app> — Launch app\\ntcd version — Desktop version';
 case 'version':case '--version':return require('./package.json').version;
 case 'list':{const rows=await Promise.all(catalog.map(async a=>({...a,version:await status(a)})));return rows.filter(a=>id!=='--installed'||a.version).map(a=>a.id+': '+a.name+' — '+(a.version||'Not installed')).join('\n')||'No installed apps'}
 case 'launch':if(!application)throw Error('Unknown app');return launch(application,onExit);
 case 'install':case 'update':if(!application)throw Error('Unknown app');return install(application,verb);
 case 'uninstall':if(!application)throw Error('Unknown app');return uninstall(application);
 default:throw Error('Unknown command. Use tcd help.');
 }
}
module.exports={catalog,release,status,command,windowsInstaller,installedDetails};
