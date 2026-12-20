'use strict';
const {spawn}=require('node:child_process');
const {start}=require('./server.cjs');
module.exports=async function browser(db,width){
  const app=await start(db);
  try{
    await new Promise((resolve,reject)=>{
      const child=spawn('python',['-X','utf8',__dirname+'/browser-test.py'],{
        stdio:['pipe','inherit','inherit'],timeout:90000,windowsHide:true});
      child.once('error',reject);
      child.stdin.on('error',reject);
      child.once('close',code=>code===0?resolve():reject(Error('Browser tests failed: '+width)));
      child.stdin.end(JSON.stringify({url:app.home,codes:app.codes,width}));
    });
  }finally{await app.close()}
};
