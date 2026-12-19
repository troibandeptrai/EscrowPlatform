'use strict';

// Process-local access history. Never log raw URLs, request data or credentials.
const verbs = new Set(['GET','POST','DELETE','PATCH','PUT']);
function audit(res,log,method,label,resource) {
  let role='ANONYMOUS';
  res.once('finish',()=>{
    const event=Object.freeze({
      at:new Date().toISOString(), method:verbs.has(method)?method:'OTHER',
      label,room:resource??null,role,status:res.statusCode
    });
    log.push(event);
    if(log.length>128)log.shift();
    console.log(event.at,event.method,label,event.room||'-',role,event.status);
  });
  return value=>{role=value};
}
function reject(req,origin){
  if('http://'+req.headers.host!==origin ||
      (req.headers.origin!==undefined&&req.headers.origin!==origin))return 403;
  if(req.headers['transfer-encoding']||Number(req.headers['content-length']||0)!==0){
    req.resume();
    return 400;
  }
  return 0;
}
module.exports={audit,reject};
