'use strict';
const http = require('node:http');
const {randomBytes} = require('node:crypto');
const {readFileSync} = require('node:fs');
const {samples,verify,state} = require('./domain.cjs');

async function start(db, now=Date.now) {
  const audit=[];
  await db.query(readFileSync(__dirname+'/schema.sql','utf8'));
  for (const row of samples) await db.query(
    'INSERT INTO pg_temp.sample_files VALUES ($1,$2,$3,$4,$5,$6)',row);
  await db.query(`CREATE TRIGGER sealed_files BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE
    ON pg_temp.sample_files FOR EACH STATEMENT EXECUTE FUNCTION pg_temp.guard_file()`);
  const codes = Object.fromEntries(['A','B','Observer'].map(role =>
    [role,randomBytes(24).toString('hex')]));
  const assets=new Map([
    ['/', ['text/html','index.html']],
    ['/app.js',['text/javascript','app.js']],
    ['/style.css',['text/css','style.css']]
  ].map(([path,[type,name]])=>[path,[type,readFileSync(__dirname+'/'+name)]]));
  const expires = now()+30*60*1000;
  async function handle(req) {
    const headers=req.headers;
    if (req.headersDistinct.authorization?.length>1) return [400];
    if (headers.host !== host || (headers.origin && headers.origin !== 'http://'+host)) return [403];
    if (headers['transfer-encoding'] || Number(headers['content-length']||0)!==0) return [400];
    const actor=Object.keys(codes).find(role=>headers.authorization==='Bearer '+codes[role]);
    if (!actor || now()>=expires) return [401];
    req.demoActor=actor;
    if(req.url==='/demo/me') return req.method==='GET'?[200,{actor,expires}]:[405];
    const route=/^\/demo\/files(?:\/(F\d{2})(?:\/(OPEN|MATCH|FLAG))?)?$/.exec(req.url);
    if (!route) return [404];
    const [,id,action]=route;
    req.demoAction=action || (id?'DETAIL':'LIST');
    if (req.method !== (action?'POST':'GET')) return [405];
    if (action && actor==='Observer') return [403];
    const files=(await db.query('SELECT id,room,seller,label,revision,both_agreed FROM pg_temp.sample_files ORDER BY id')).rows;
    verify(files);
    const history=(await db.query('SELECT file_id,step,actor,action,happened_at FROM pg_temp.file_history ORDER BY step')).rows;
    const events=f=>history.filter(e=>e.file_id===f.id);
    const summary=f=>({id:f.id,room:f.room,status:state(f,events(f)),version:events(f).length});
    if (!id) return [200,files.map(summary)];
    const file=files.find(f=>f.id===id);
    if (!file) return [404];
    if (!action) return [200,{...summary(file),seller:file.seller,label:file.label,
      revision:file.revision,events:events(file)}];
    if(headers['if-match']===undefined) return [400];
    const key=headers['idempotency-key'],version=headers['if-match'];
    if (!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(key)
        || !/^"[01]"$/.test(version)) return [400];
    const step=Number(version[1])+1;
    const previous=(await db.query(
      'SELECT file_id,action,step FROM pg_temp.file_history WHERE actor=$1 AND request_id=$2',
      [actor,key])).rows[0];
    const receipt={id,action,step};
    if (previous) return previous.file_id===id && previous.action===action && previous.step===step
      ? [200,receipt] : [409];
    if (!file.both_agreed || events(file).length!==step-1 || (step===1)!==(action==='OPEN')
        || events(file).some(e=>e.actor===actor)) return [409];
    await db.query(`INSERT INTO pg_temp.file_history (file_id,step,actor,action,request_id)
      VALUES ($1,$2,$3,$4,$5)`,[id,step,actor,action,key]);
    return [201,receipt];
  }
  // One connection owns both temp tables. Serialize whole requests including replay checks.
  let queue=Promise.resolve(),host;
  const server=http.createServer((req,res)=>{
    req.resume();
    res.setHeader('Content-Security-Policy', "default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'none'");
    res.setHeader('Referrer-Policy','no-referrer');
    if(req.method==='GET' && req.headers.host===host && assets.has(req.url)){
      const [type,content]=assets.get(req.url);
      res.writeHead(200,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
      return res.end(content);
    }
    queue=queue.then(async()=>{
      let result;
      try { result=await handle(req); } catch { result=[503]; }
      const [status,data]=result;
      // Bounded diagnostic log, no raw paths, credentials, payloads or request IDs.
      audit.push(Object.freeze({at:now(),role:req.demoActor||'ANONYMOUS',
        action:req.demoAction||'OTHER',status}));
      if(audit.length>128) audit.shift();
      res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store',
        'X-Content-Type-Options':'nosniff'});
      res.end(JSON.stringify(data??{error:status}));
    });
  });
  await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve));
  host='127.0.0.1:'+server.address().port;
  return {audit:()=>audit.slice(),codes,home:'http://'+host+'/',url:'http://'+host+'/demo/files',close:async()=>{
    await new Promise(resolve=>server.close(resolve)); await queue;
  }};
}
module.exports={start};
