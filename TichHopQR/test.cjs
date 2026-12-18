// Dùng jsdom và Express của dự án. Thay Prisma bằng dữ liệu thử trong RAM.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {JSDOM}=require(path.join(__dirname,'../client/node_modules/jsdom'));
const express=require('express'),{Prisma}=require('@prisma/client');
const dir=path.dirname(__dirname);process.chdir(dir);
let server,lan,pc,mobile;
async function main(){

 const base=path.join(dir,'dist/sever/srv');
 const dbPath=require.resolve(path.join(base,'config/db.js'));
 const price=new Prisma.Decimal(915000);
 const order={id:9,userId:2,orderCode:'D-09',totalAmount:price,shippingFee:25000,subtotal:890000,discountAmount:0,
 status:'PENDING',orderItems:[{productName:'Atelier',shape:'OVAL',length:'LONG',quantity:1,price:890000}],
 payments:[{id:11,amount:price,status:'PENDING',method:'MOMO',momoOrderId:null,updatedAt:new Date()}]};
 const db={$transaction:fn=>fn(db),user:{findUnique:async({where})=>({role:where.id===1?'ADMIN':'CUSTOMER',isActive:true})},
 order:{findFirst:async({where})=>where.id===order.id&&(!where.userId||where.userId===order.userId)?order:null,
 updateMany:async()=>({count:1})},payment:{
 updateMany:async({where,data})=>{const p=order.payments.find(p=>p.id===where.id&&p.status===where.status&&p.momoOrderId===where.momoOrderId);if(!p)return {count:0};Object.assign(p,data);return {count:1}},
 create:async({data})=>order.payments.unshift({...data,id:order.payments[0].id+1,updatedAt:new Date()})
 }};
 require.cache[dbPath]={id:dbPath,filename:dbPath,loaded:true,exports:{prisma:db}};
 process.env.DATABASE_URL='postgresql://localhost/demo?schema=public';
 process.env.PORT='5000';process.env.MOMO_MODE='demo';process.env.MOMO_QR_IP='local';process.env.NODE_ENV='development';
 const api=require(path.join(base,'momoModes.js'));
 const {momoRoutes,momoEnabled}=api;
 process.env.MOMO_QR_SECONDS='30';
 await api.startQR();lan={close:api.closeQR};
 const app=express();app.use(express.json(),(req,res,next)=>{req.headers.host='127.0.0.1:5000';req.session={userId:Number(req.get('test-user'))};next()});app.use('/api/payments/momo',momoRoutes);
 server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
 const origin='http://127.0.0.1:'+server.address().port, prefix='/api/payments/momo';
 let checks=0;
 async function call(uri,body,status=200,user=2){
   const r=await fetch(origin+prefix+uri,{method:body?'POST':'GET',headers:{'Content-Type':'application/json','test-user':String(user),'X-Atelier-Upload':'1'},body:body?JSON.stringify(body):undefined});
   const txt=await r.text();assert.equal(r.status,status,uri+' '+txt.slice(0,70));checks++;return r.ok?JSON.parse(txt).data:null;
 }
 const id={orderId:9};
 process.env.NODE_ENV='production';assert.equal((await call('/configuration')).enabled,false);
 process.env.NODE_ENV='development';process.env.DATABASE_URL='postgresql://remote.invalid/demo';assert.equal(momoEnabled(),false);
 process.env.DATABASE_URL='postgresql://localhost/demo?schema=public';
 assert.equal((await call('/configuration')).enabled,true);
 await call('/create',id,401,0);await call('/create',id,404,3);await call('/create',id,404,1);
 await call('/create',{orderId:1},404);await call('/query',id,200,1);
 order.payments[0].method='COD';await call('/create',id,404);order.payments[0].method='MOMO';
 order.payments[0].amount=new Prisma.Decimal(999);await call('/create',id,404);order.payments[0].amount=price;
 order.orderCode='S-09';await call('/create',id,404);
 order.orderCode='D-09';const route=(await call('/create',id)).payUrl;
 assert.equal(route,(await call('/create',id)).payUrl);assert.equal(order.payments.length,1);

 const UI=(file,url,user)=>{
  const html=fs.readFileSync(path.join(__dirname,file),'utf8');
  return new JSDOM(html,{url,runScripts:'dangerously',beforeParse(w){
    w.AbortSignal=AbortSignal;
    w.fetch=(uri,opts)=>fetch(origin+new URL(uri,url).pathname+new URL(uri,url).search,{...opts,headers:{...opts.headers,Origin:new URL(url).origin,...(user?{'test-user':String(user)}:{})}})
  }})
 };
 const wait=async fn=>{for(let n=0;n<100;n++){if(fn())return;await new Promise(r=>setTimeout(r,50))}throw Error('Quá hạn chờ cập nhật giao diện.')};
 pc=UI('desktop.html',origin+route,2);
 const d=pc.window.document, state=()=>d.getElementById('status').textContent;
 await wait(()=>state()==='Chờ xác nhận');
 assert.equal(d.getElementById('order').textContent,'#D-09');
 const first=d.getElementById('phone').href;
 assert(first.includes('/pay#'));
 assert(d.getElementById('qr').src.startsWith('data:image/svg+xml;base64,'));
 await call('/demo',{...id,attemptId:11,action:'success'},400);
 mobile=UI('phone.html',first);
 const m=mobile.window.document;
 await wait(()=>!m.getElementById('buttons').hidden);
 assert.equal(m.getElementById('code').textContent,'D-09');
 m.getElementById('no').click();
 await wait(()=>state()==='Thất bại');
 mobile.window.close();
 d.getElementById('retry').click();await wait(()=>state()==='Chờ xác nhận');
 const second=d.getElementById('phone').href;
 assert.notEqual(first,second);
 assert.equal((await fetch(origin+prefix+'/phone/result',{method:'POST',headers:{Origin:"http://127.0.0.1:5000",'Content-Type':'application/json','X-Nail-Demo':'1'},body:JSON.stringify({token:first.split('#')[1],action:'success'})})).status,410);
 mobile=UI('phone.html',second);
 const m2=mobile.window.document;
 await wait(()=>!m2.getElementById('buttons').hidden);
 m2.getElementById('ok').click();await wait(()=>state()==='Thành công');
 assert.equal(order.payments[0].status,'PAID');
 assert.equal(order.payments.length,2);assert(order.payments[0].paidAt);
 await call('/create',id,409);
 assert.equal(order.payments.filter(p=>p.status==='PAID').length,1);
 await call('/demo?orderId=9',null,404,3);await call('/query',id,200,1);
 order.status='CANCELLED';await call('/create',id,409);
 order.status='PENDING';
 const previous=order.payments;
 order.payments=[{id:14,amount:price,status:'PENDING',method:'MOMO',momoRequestId:'DEMO-time',momoOrderId:'DEMO-time',updatedAt:new Date(Date.now()-31000)}];
 const expired=await call('/demo?orderId=9');assert.equal(expired.payments[0].status,'FAILED');assert.equal(expired.url,undefined);
 await call('/demo',{...id,attemptId:14,action:'retry'});assert.equal(order.payments.length,2);
 order.payments=previous;
 process.env.MOMO_MODE='off';assert.equal((await call('/configuration')).enabled,false);await call('/create',id,503);
 process.env.MOMO_MODE='sandbox';process.env.MOMO_PARTNER_CODE='';assert.equal((await call('/configuration')).enabled,false);
 Object.assign(process.env,{MOMO_PARTNER_CODE:'mock',MOMO_ACCESS_KEY:'mock',MOMO_SECRET_KEY:'mock',MOMO_REDIRECT_URL:'http://localhost:5173/account',MOMO_IPN_URL:'https://example.invalid/api/payments/momo/ipn'});
 assert.equal((await call('/configuration')).mode,'sandbox');assert(momoEnabled());
 await call('/create',id,409);await call('/demo?orderId=9',null,404);await call('/ipn',{orderId:'DEMO-old'},400);
 // Kiểm tra dữ liệu IPN sai định dạng, không gọi cổng bên ngoài.
 await call('/ipn',{orderId:'NA-fictif',partnerCode:'mock',signature:'incorrect'},400);
 console.log('PASS • Hai giao diện tự đồng bộ, thử lại cùng đơn, không dùng lại mã cũ, Express + Prisma giả lập, '+checks+' lượt HTTP phụ.');
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{pc?.window.close();mobile?.window.close();lan?.close();if(server)server.close();});
