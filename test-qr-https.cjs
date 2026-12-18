'use strict';
// Không chạy cloudflared thật. Kiểm thử giao thức qua HTTP loopback.
const assert=require('node:assert/strict'),http=require('node:http'),path=require('node:path');
const proc=require('node:child_process'),{EventEmitter}=require('node:events');
const qr=require(path.join(process.cwd(),'TichHopQR','bridge.cjs'));
const host='test-demo-123.trycloudflare.com',origin='https://'+host;
let dst,stub,killed=false,called=0,t,bridge;
async function main(){
 process.env.NODE_ENV='development';process.env.MOMO_MODE='demo';process.env.MOMO_SECRET_KEY='fake';
 process.argv.push('--share-qr');
 proc.spawn=(cmd,args,options)=>{
   assert.equal(cmd,'cloudflared');assert.deepEqual(args.slice(0,2),['tunnel','--url']);
   dst=new URL(args[2]);assert.equal(dst.hostname,'127.0.0.1');assert(!['5000','5173','5432'].includes(dst.port));
   assert.equal(options.env.MOMO_SECRET_KEY,undefined);
   stub=Object.assign(new EventEmitter(),{stdout:new EventEmitter(),stderr:new EventEmitter(),kill(){killed=true},exitCode:null});
   setImmediate(()=>{stub.stderr.emit('data',Buffer.from(' | https://test-de'));stub.stderr.emit('data',Buffer.from('mo-123.trycloudflare.com   |\n'))});
   return stub;
 };
 const config=qr.options([]);assert(config.shared);process.env.MOMO_MODE='sandbox';assert(!qr.options(['--local']).shared);process.env.MOMO_MODE='demo';
 const info=()=>({orderCode:'D-11',totalAmount:99000,expiresAt:Date.now()+60000,payments:[{id:34,status:'PENDING'}]});
 bridge=await qr.bridge(config,async(user,id,action,attempt)=>{
   assert.equal(id,11);assert.equal(user,1);assert.equal(attempt,34);called++;
   const result=info();if(action==='success')result.payments[0].status='PAID';return result;
 });
 const z=bridge.decorate(1,11,info());assert(!z.local);assert(z.url.startsWith(origin+'/pay#'));t=z.url.split('#')[1];assert.equal(t.length,32);
 const get=(url,action,src=origin,domain=host,token=t)=>new Promise((resolve,reject)=>{
   const headers={Host:domain,Origin:src,'Content-Type':'application/json','X-Nail-Demo':'1'};
   const req=http.request(new URL(url,dst),{method:action?'POST':'GET',headers},res=>{
     let text='';res.on('data',x=>text+=x);res.on('end',()=>resolve([res.statusCode,text]));
   });req.on('error',reject);req.end(action?JSON.stringify({action,token}):undefined);
 });
 const check=await get('/check');assert.equal(check[0],200);assert(check[1].includes('Đã kết nối'));assert(!check[1].includes(t));
 assert.equal((await get('/pay'))[0],200);
 for(const url of ['/','/admin','/api/orders','/api/auth','/api/payments/momo/configuration','/result','/.env'])assert.equal((await get(url))[0],404);
 assert.equal((await get('/result','success','https://other.invalid'))[0],403);
 assert.equal((await get('/result','success',origin,'other.invalid'))[0],403);
 assert.equal((await get('/result','success',origin,host,'invalid'))[0],410);assert.equal(called,0);
 assert.equal((await get('/result','read'))[0],200);assert.equal((await get('/result','success'))[0],200);
 assert.equal((await get('/result','success'))[0],410);assert.equal(called,2);
 bridge.close();assert(killed);console.log('PASS · HTTPS giả lập, kiểm tra kết nối, giới hạn route, token, Origin, Host, chống dùng lại và đóng tunnel.');
}
main().catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>{if(bridge)bridge.close()});
