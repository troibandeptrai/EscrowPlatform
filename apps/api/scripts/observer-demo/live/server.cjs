'use strict';
const http = require('node:http');
const {randomBytes} = require('node:crypto');
const fs = require('node:fs');
const {Client} = require('pg');
const read = file => fs.readFileSync(__dirname+'/'+file,'utf8');
const schema = read('../schema.sql')+'\n'+read('snapshot.sql');
const {verify}=require('./snapshot.cjs');
const fixtures = JSON.parse(read('rooms.json'));
const files = new Map([['/',['text/html', read('index.html')]],['/ui.js',['text/javascript',read('ui.js')]],['/ui.css',['text/css',read('ui.css')]]]);
const token = () => randomBytes(24).toString('hex');
async function start(config, ttl=900000) {
  const key=token(), sessions=new Map(), log=[];
  let origin, pending=0;
  function drop(id){
    const s=sessions.get(id);
    if(!s)return;
    sessions.delete(id);
    clearTimeout(s.timer);
    return s.db.end().catch(()=>{});
  }
  const server=http.createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
    res.setHeader('X-Content-Type-Options','nosniff');
    const path=req.url, method=req.method;
    const send=(status,data={},type='application/json')=>{
      res.writeHead(status,{'Content-Type':type+'; charset=utf-8'});
      res.end(type==='application/json'?JSON.stringify(data):data);
    };
    if('http://'+req.headers.host!==origin || (req.headers.origin && req.headers.origin!==origin))return send(403);
    if(method==='GET'&&files.has(path)){
      const [type,body]=files.get(path);return send(200,body,type);
    }
    if(!path.startsWith('/api/'))return send(404);
    const id=req.headers.authorization?.match(/^Bearer ([a-f0-9]{48})$/)?.[1];
    const s=sessions.get(id);
    const match=/^\/api\/rooms\/(ROOM-D0[12])(?:\/(Buyer|Seller|OPEN|REVIEWED|NOTE[123]))?$/.exec(path);
    const room=match?.[1], action=match?.[2];
    const label=match?(action||'DETAIL'):({'/api/session':'SESSION','/api/rooms':'LIST','/api/history':'HISTORY'}[path]||'OTHER');
    res.once('finish',()=>{
      const event={at:new Date().toISOString(),label,room,status:res.statusCode};
      log.push(event);if(log.length>128)log.shift();
      console.log(event.at,label,room||'-',event.status);
    });
    try{
      if(path==='/api/session'&&method==='POST'){
        if(id!==key)return send(403);
        if(sessions.size+pending>=8)return send(429);
        pending++;
        const sid=token(),db=new Client(config);
        db.on('error',()=>drop(sid));
        try{
          await db.connect();
          const {rows:[role]}=await db.query("SELECT current_user AS name, rolsuper, rolcreatedb, rolcreaterole, rolbypassrls FROM pg_roles WHERE rolname=current_user");
          if(role.name!=='observer_demo'||role.rolsuper||role.rolcreatedb||role.rolcreaterole||role.rolbypassrls)throw Error('role');
          await db.query(schema);
          sessions.set(sid,{db,queue:Promise.resolve(),timer:setTimeout(()=>drop(sid),ttl),expires:Date.now()+ttl});
          return send(201,{sid,ttl});
        }catch(err){await db.end().catch(()=>{});throw err}
        finally{pending--}
      }
      if(!s||Date.now()>=s.expires){await drop(id);return send(401)}
      if(path==='/api/session'&&method==='DELETE'){await drop(id);return send(200)}
      // Each session owns one connection. Serialize queries only inside that session.
      const query=(sql,args=[])=>{
        const task=s.queue.then(async()=>{
          if(sessions.get(id)!==s||Date.now()>=s.expires)throw Error('Session ended');
          return (await s.db.query(sql,args)).rows;
        });
        s.queue=task.catch(()=>{});
        return task;
      };
      if(path==='/api/rooms'&&method==='GET'){
        const rows=await query('SELECT * FROM pg_temp.observer_summary ORDER BY room_code');
        return send(200,rows.map(r=>({...r,subject:fixtures[r.room_code].subject,record:fixtures[r.room_code].record})));
      }
      if(path==='/api/history'&&method==='GET')
        return send(200,await query('SELECT room_code,action,template_id,recorded_at FROM pg_temp.observer_events ORDER BY event_id'));
      if(!match)return send(404);
      const {phones,id:code,record,buyer,seller,subject,terms,timeline}=fixtures[room];
      const data={id:code,record,buyer,seller,subject,terms,timeline};
      if(!action&&method==='GET'){
        const events=await query('SELECT action,template_id,recorded_at FROM pg_temp.observer_events WHERE room_code=$1 ORDER BY event_id',[room]);
        const rows=await query('SELECT room_code,case_ref,sample_label,revision FROM pg_temp.observer_snapshots WHERE room_code=$1',[room]);
        const snapshot=verify(room,data,rows);
        return send(200,{...data,events,snapshot});
      }
      if(action==='Buyer'||action==='Seller'){
        if(method!=='GET')return send(405);
        if(!(await query("SELECT 1 FROM pg_temp.observer_events WHERE room_code=$1 AND action='OPEN'",[room])).length)return send(409);
        return send(200,{value:phones[action]});
      }
      if(action&&method==='POST'){
        const note=action.startsWith('NOTE');
        await query('INSERT INTO pg_temp.observer_events(room_code,action,template_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING',[room,note?'NOTE':action,note?Number(action[4]):null]);
        return send(200);
      }
      return send(405);
    }catch(e){
      if(s && (sessions.get(id)!==s||Date.now()>=s.expires))return send(401);
      return send(e.code==='23514'?409:503);
    }
  });
  await new Promise((ok,fail)=>server.once('error',fail).listen(0,'127.0.0.1',ok));
  origin='http://127.0.0.1:'+server.address().port;
  return {origin,key,log,close:async()=>{server.close();server.closeAllConnections();await Promise.all([...sessions.keys()].map(drop))}};
}
module.exports={start};
