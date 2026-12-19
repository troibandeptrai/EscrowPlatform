'use strict';
const {spawn}=require('node:child_process');
module.exports=app=>new Promise((resolve,reject)=>{
  const child=spawn('python',['-X','utf8',__dirname+'/browser-test.py'],{stdio:['pipe','inherit','inherit'],timeout:120000});
  child.once('error',reject);
  child.stdin.on('error',reject);
  child.once('close',code=>code===0?resolve():reject(Error('Browser regression failed')));
  child.stdin.end(JSON.stringify({url:app.origin+'/',codes:app.codes}));
});
