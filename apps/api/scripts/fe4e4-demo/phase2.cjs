'use strict';
const {spawnSync}=require('node:child_process');
const {randomBytes}=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
const {setTimeout:sleep}=require('node:timers/promises');
const suites=require('./parallel.cjs');
const root=path.resolve(__dirname,'../../../..');
const folder=path.join(root,'coverage','fe4e4');
const random=()=>randomBytes(16).toString('hex');
function docker(args,input){
  const result=spawnSync('docker',args,{encoding:'utf8',input,timeout:180000,windowsHide:true});
  if(result.status!==0)throw Error('Docker '+args[0]+' failed. Check Docker Desktop and postgres:18.');
  return result.stdout.trim();
}
async function provision(name){
  docker(['run','--rm','-d','--name',name,'-p','127.0.0.1::5432','-e','POSTGRES_PASSWORD='+random(),'postgres:18']);
  try{
    const binding=docker(['port',name,'5432/tcp']).match(/^127\.0\.0\.1:(\d+)$/);
    if(!binding)throw Error('Expected a loopback-only database');
    for(let i=0;i<60;i++){
      const ready=spawnSync('docker',['exec',name,'pg_isready','-h','127.0.0.1','-U','postgres','-q'],{timeout:5000});
      if(ready.status===0)break;
      if(i===59)throw Error('PostgreSQL startup timed out');
      await sleep(1000);
    }
    const cfg=user=>({host:'127.0.0.1',port:Number(binding[1]),user,password:random(),database:'postgres',ssl:false,connectionTimeoutMillis:5000});
    const review=cfg('review_demo'),observer=cfg('observer_demo');
    docker(['exec','-i',name,'psql','-X','-v','ON_ERROR_STOP=1','-U','postgres','-d','postgres'],
      "CREATE ROLE review_demo LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS PASSWORD '"+review.password+"';\n"+
      "CREATE ROLE observer_demo LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS PASSWORD '"+observer.password+"';\n");
    return {review,observer};
  }catch(e){docker(['stop',name]);throw e}
}
function report(results){
  const data={time:new Date().toISOString(),results};
  const md=['# FE-4E.4 · Phase 2 · Local demos','','| Suite | Result | ms |','|---|---|---:|',
    ...results.map(x=>'| '+x.name+' | '+x.status+' | '+x.ms+' |'),''].join('\n');
  fs.mkdirSync(folder,{recursive:true});
  fs.writeFileSync(path.join(folder,'report.json'),JSON.stringify(data,null,2)+'\n');
  fs.writeFileSync(path.join(folder,'report.md'),md);
}
async function browser(dir,cfg){
  const app=await require(dir+'/server.cjs').start(cfg);
  try{await require(dir+'/browser-run.cjs')(app)}finally{await app.close()}
}
async function run(browserEnabled,setup=provision,cleanup=name=>docker(['stop',name])){
  const name='nguoitrunggian-fe4e4-'+random(),results=[];
  const groups=[
    ['Admin SQL, API and permissions',c=>require('../fe4e3-demo/run.cjs').main(c.review,true,false)],
    ['Observer SQL, API and permissions',c=>require('../observer-demo/live/run.cjs').main(c.observer,true)],
    ['12 Admin sessions and 3 cases',c=>suites.adminRace(c.review)],
    ['8 Observer sessions and repeated notes',c=>suites.observerRace(c.observer)],
    ['Cross-demo session and state isolation',c=>suites.cross(c.review,c.observer)],
    ['Admin browser and lost result',c=>browser('../fe4e3-demo',c.review),true],
    ['Observer browser and lost note',c=>browser('../observer-demo/live',c.observer),true],
    ['Static dashboard browser',()=>{
      const args=['-X','utf8',path.join(root,'scripts','Verify-FE4E2-Admin-Demo.py')];
      if(process.env.CHROMIUM_PATH)args.push('--chromium',process.env.CHROMIUM_PATH);
      if(spawnSync('python',args,{stdio:'inherit',timeout:120000}).status!==0)throw Error('Static browser failed');
    },true]
  ];
  async function check(title,fn,skip){
    const t=Date.now();
    let status=skip?'SKIP':'PASS';
    try{if(!skip)await fn()}
    catch(e){
      status='FAIL';
      console.error('Failed:',title,e.code||e.name);
    }
    results.push({name:title,status,ms:Date.now()-t});
    console.log(status,title);
  }
  let configs;
  try{
    await check('Disposable database',async()=>{configs=await setup(name)});
    for(const [title,fn,ui] of groups)await check(title,()=>fn(configs),!configs||(ui&&!browserEnabled));
  }finally{
    if(configs)await check('Database cleanup',()=>cleanup(name));
    report(results);
  }
  console.log('Reports: '+folder);
  if(results.some(x=>x.status==='FAIL'))throw Error('Phase 2 failed. Check the suite names above.');
  console.log(browserEnabled?'PASS: phase 2 including browsers':'PASS: non-browser checks only. Browser tests skipped.');
}
module.exports={run};
if(require.main===module)run(process.argv.includes('--run-browser')).catch(err=>{console.error(err.message);process.exitCode=1});
