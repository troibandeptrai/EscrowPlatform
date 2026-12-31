'use strict';
const {Client}=require('pg');
const {randomBytes}=require('node:crypto');
const {spawnSync}=require('node:child_process');
const {setTimeout:sleep}=require('node:timers/promises');
const {test}=require('./test.cjs');
const {start}=require('./server.cjs');
const random=()=>randomBytes(20).toString('hex');
function docker(args,input){
  const p=spawnSync('docker',args,{input,encoding:'utf8',timeout:180000});
  if(p.status!==0) throw Error('Docker '+args[0]+' failed. Check Docker Desktop and postgres:18.');
  return p.stdout.trim();
}
async function main(){
  const name='nguoitrunggian-f2-'+random();
  const password=random();
  docker(['run','--rm','-d','--name',name,'-p','127.0.0.1::5432','-e','POSTGRES_PASSWORD='+random(),'postgres:18']);
  try{
    const binding=docker(['port',name,'5432/tcp']).match(/^127\.0\.0\.1:(\d+)$/);
    if(!binding) throw Error('Unexpected binding');
    for(let i=0;i<60;i++){
      if(spawnSync('docker',['exec',name,'pg_isready','-h','127.0.0.1','-U','postgres','-q'],{timeout:5000}).status===0) break;
      if(i===59) throw Error('Database timeout');
      await sleep(1000);
    }
    docker(['exec','-i',name,'psql','-X','-v','ON_ERROR_STOP=1','-U','postgres','-d','postgres'],
      "CREATE ROLE file_demo LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS PASSWORD '"+password+"';");
    async function session(work){
      const db=new Client({host:'127.0.0.1',port:Number(binding[1]),user:'file_demo',
        database:'postgres',password,ssl:false,connectionTimeoutMillis:5000});
      try{await db.connect();await work(db)}finally{await db.end()}
    }
    await session(test);
    await session(db=>session(other=>require('./security.cjs')(db,other)));
    if(process.argv.includes('--browser')){
      for(const width of [1300,375]) await session(db=>require('./browser.cjs')(db,width));
    }
    if(process.argv.includes('--serve')) await session(async db=>{
      const app=await start(db);
      try{
        console.log('Open',app.home);
        for(const [role,code] of Object.entries(app.codes)) console.log('Local code',role,code);
        console.log('Private local codes expire in 30 minutes. Ctrl+C to stop.');
        await new Promise(resolve=>{
          const timer=setTimeout(resolve,1800000);
          process.once('SIGINT',()=>{clearTimeout(timer);resolve()});
        });
      }finally{await app.close()}
    });
  }finally{docker(['stop',name]);console.log('Disposable container stopped')}
}
main().catch(e=>{console.error(e.message);process.exitCode=1});
