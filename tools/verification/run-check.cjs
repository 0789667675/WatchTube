// Local verification recorder. Never loads the supplied project's secret.env.
const fs=require('node:fs');const path=require('node:path');const {spawn}=require('node:child_process');const {parseEnv}=require('node:util');
const [name, executable, ...args]=process.argv.slice(2);
if(!name||!executable||!/^[a-z0-9-]+$/.test(name))throw new Error('Use: node tools/verification/run-check.cjs check-name executable [args...]');
const root=path.resolve(__dirname,'../..');const dir=path.join(root,'reports/evidence');fs.mkdirSync(dir,{recursive:true});
const env={...process.env};let names=[];
if(process.env.WATCHTUBE_VERIFICATION_ENV_FILE){const local=parseEnv(fs.readFileSync(process.env.WATCHTUBE_VERIFICATION_ENV_FILE,'utf8'));for(const key of ['DATABASE_URL','WATCHTUBE_DATABASE_URL','DATABASE_URL_UNPOOLED','WATCHTUBE_DIRECT_URL']){if(local[key]){const u=new URL(local[key]);if(!['localhost','127.0.0.1','[::1]'].includes(u.hostname))throw new Error('Verification requires loopback PostgreSQL.');}}Object.assign(env,local);names=Object.keys(local).sort();}
const started=new Date().toISOString();const output=fs.createWriteStream(path.join(dir,name+'.log'));
const child=spawn(executable,args,{cwd:root,env,stdio:['ignore','pipe','pipe']});child.stdout.pipe(output,{end:false});child.stderr.pipe(output,{end:false});
child.on('error',()=>{output.end();process.exitCode=1;});
child.on('exit',(code,signal)=>{output.end();fs.writeFileSync(path.join(dir,name+'.json'),JSON.stringify({command:[executable,...args],started,finished:new Date().toISOString(),scope:'local verification; no production writes',environmentNames:names,exitCode:code,signal},null,2)+'\n');console.log(name+': exit '+code);process.exitCode=code??1;});
