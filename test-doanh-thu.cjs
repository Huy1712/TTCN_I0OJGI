// Chạy ở gốc sau npm run build. Cần Node hỗ trợ node:sqlite (22.13+ hoặc 24).
// Các route Express thật, Prisma giả lập, câu SQL của báo cáo chạy với SQLite RAM.
'use strict';
const {DatabaseSync}=require('node:sqlite'),assert=require('node:assert/strict'),express=require('express');
const {Prisma}=require('@prisma/client'),d=n=>new Prisma.Decimal(n);
const sql=new DatabaseSync(':memory:');
sql.exec('CREATE TABLE orders(id INTEGER PRIMARY KEY,order_code TEXT,status TEXT,total_amount INTEGER); CREATE TABLE payments(order_id INTEGER,method TEXT,status TEXT,amount INTEGER)');
Object.assign(process.env,{NODE_ENV:'development',MOMO_MODE:'demo',MOMO_QR_IP:'local',PORT:'5000',MOMO_QR_SECONDS:'300',DATABASE_URL:'postgresql://127.0.0.1:1/fake'});
let rows=[],stock=12,usage=1,hist=[],pid=0,checks=0;
const get=id=>rows.find(o=>o.id===id),find=id=>rows.flatMap(o=>o.payments).find(p=>p.id===id);
function add(method,amount,status='PENDING',payment='PENDING',prefix='NA'){
 const id=rows.length+1;const o={id,orderCode:prefix+id,userId:2,status,totalAmount:amount,contactEmail:'demo@example.invalid',orderItems:[],payments:[]};
 rows.push(o);pay(o,method,amount,payment);return o;
}
function pay(o,method,amount,status){
 const p={id:++pid,orderId:o.id,method,status,amount:d(amount),paidAt:null,momoOrderId:null,momoRequestId:null,momoResultCode:null,updatedAt:new Date()};
 o.payments.unshift(p);return p;
}
const db={
 $queryRaw:async(parts,...params)=>{
  assert.equal(params.length,0);
  sql.exec('DELETE FROM orders; DELETE FROM payments');
  for(const o of rows){
   sql.prepare('INSERT INTO orders VALUES(?,?,?,?)').run(o.id,o.orderCode,o.status,Number(o.totalAmount));
   for(const p of o.payments)sql.prepare('INSERT INTO payments VALUES(?,?,?,?)').run(o.id,p.method,p.status,Number(p.amount));
  }
  return sql.prepare(parts[0]).all();
 },
 $transaction:async(fn)=>fn(db),
 user:{findUnique:async({where})=>({isActive:true,role:where.id===1?'ADMIN':'CUSTOMER',email:'demo@example.invalid'})},
 customOrder:{count:async()=>0},orderStatusHistory:{create:async({data})=>hist.push(data)},
 cartItem:{deleteMany:async()=>({count:0}),updateMany:async()=>({count:0})},
 product:{
  findMany:async()=>[{id:3,stock,name:'Hoa',price:d(100000),slug:'hoa',shapeOptions:['OVAL'],lengthOptions:['LONG']}],
  updateMany:async({where,data})=>{if(stock<where.stock.gte)return {count:0};stock-=data.stock.decrement;return {count:1}},
  update:async({data})=>{stock+=data.stock.increment}
 },
 coupon:{updateMany:async()=>{usage--;return {count:1}}},couponUsage:{delete:async()=>({count:1})},
 orderItem:{createMany:async({data})=>{get(data[0].orderId).orderItems=data}},
 order:{
  count:async({where}={})=>rows.filter(o=>!where||where.status===o.status).length,
  findUnique:async({where})=>where.id?get(where.id):rows.find(o=>o.idempotencyKey===where.userId_idempotencyKey.idempotencyKey),
  findUniqueOrThrow:async({where})=>get(where.id),
  findFirst:async({where})=>rows.find(o=>o.id===where.id&&(!where.userId||o.userId===where.userId)),
  create:async({data})=>{const o={...data,id:rows.length+1,payments:[],orderItems:[]};rows.push(o);return o},
  update:async({where,data})=>{const o=get(where.id);if(!o)throw Error('order not found');Object.assign(o,data);return o},
  updateMany:async({where,data})=>{
   const o=get(where.id);if(!o||o.status!==where.status)return {count:0};
   if(where.payments&&o.payments.some(p=>p.status==='PAID'))return {count:0};
   Object.assign(o,data);return {count:1};
  }
 },
 payment:{
  count:async({where})=>rows.flatMap(o=>o.payments).filter(p=>p.status===where.status).length,
  update:async({where,data})=>{const p=find(where.id);if(!p)throw Error('payment not found');Object.assign(p,data,{updatedAt:new Date()});return p},
  create:async({data})=>Object.assign(pay(get(data.orderId),data.method,data.amount,data.status),data,{amount:d(data.amount)}),
  findUnique:async({where})=>{const p=find(where.id);return p?{...p,order:get(p.orderId)}:null},
  updateMany:async({where:w,data})=>{
   let count=0;
   for(const o of rows)for(const p of o.payments){
    if(['id','method','status','momoOrderId','orderId'].some(k=>k in w&&p[k]!==w[k]))continue;
    if(w.amount!==undefined&&!p.amount.equals(w.amount))continue;
    if(w.order&&o.status!==w.order.status)continue;
    if(w.receiptImage&&!p.receiptImage)continue;
    if(w.OR&&p.method==='MOMO'&&p.status==='FAILED')continue;
    Object.assign(p,data,{updatedAt:new Date()});count++;
   }return {count};
  }
 }
};
function stub(name,exports){
 const filename=require.resolve('./dist/sever/srv/'+name);
 require.cache[filename]={filename,id:filename,loaded:true,exports};
}
stub('config/db',{prisma:db});stub('email',{notify:()=>{},deliverEmail:async()=>{}});
const modes=require('./dist/sever/srv/momoModes');
const {adminRoutes}=require('./dist/sever/srv/admin');
const {createOrder}=require('./dist/sever/srv/controllers/order.controller');
const app=express();app.use(express.json(),(req,res,next)=>{req.session={userId:Number(req.get('test-user'))};next()});
app.use('/a',adminRoutes);app.post('/checkout',createOrder);
app.use((e,req,res,next)=>res.status(e.status||500).json({message:e.message}));
let server;
async function main(){
 await modes.startQR();
 server=app.listen(0,'127.0.0.1');await new Promise(ok=>server.once('listening',ok));
 const url='http://127.0.0.1:'+server.address().port;
 async function call(path,body,status=200,user=1){
  const r=await fetch(url+path,{method:body?(path==='/checkout'?'POST':'PATCH'):'GET',
   headers:{'test-user':String(user),'Content-Type':'application/json','X-Atelier-Admin':'1'},body:body?JSON.stringify(body):undefined});
  const data=await r.json();assert.equal(r.status,status,path+' '+data.message);checks++;return data.data;
 }
 const dash=()=>call('/a/dashboard'), step=(o,status,extra={},code=200)=>call('/a/orders/'+o.id+'/status',{status,...extra},code);
 const ship=async o=>{for(const s of ['CONFIRMED','PROCESSING','SHIPPING'])await step(o,s)};
 const cancel=(o,extra={},code=200)=>call('/a/orders/'+o.id+'/cancel',{reason:'thử',...extra},code);
 await call('/a/dashboard',null,403,2);assert.equal((await dash()).totalForDemo,0);
 const body={items:[{productSlug:'hoa',shape:'OVAL',length:'LONG',quantity:2}],recipientName:'Demo',recipientPhone:'0900000000',shippingAddress:'Test 1',paymentMethod:'MOMO',momoMode:'demo',idempotencyKey:'demo-regression-01'};
 await call('/checkout',body,201,2);await call('/checkout',body,200,2);
 const demo=rows[0];assert.equal(stock,10);assert.equal(rows.length,1);assert.match(demo.orderCode,/^D-/);
 assert.equal(Number(demo.totalAmount),230000);await step(demo,'CONFIRMED',{},409);
 const op=require('./dist/sever/srv/momoLocalQR').operate;
 await op(2,1,'create');const first=await op(2,1,'read');
 await op(2,1,'failure',first.payments[0].id,first.expiresAt);
 assert.equal((await dash()).sales.combined.paid,0);
 const second=await op(2,1,'retry',first.payments[0].id);
 await op(2,1,'success',second.payments[0].id,second.expiresAt);
 assert.equal(stock,10);const pending=await dash();assert.equal(pending.sales.channels.demo.awaiting,230000);assert.equal(pending.totalForDemo,0);
 await ship(demo);await step(demo,'DELIVERY_FAILED',{reason:'Không gặp người nhận'});
 assert.equal((await dash()).demoRevenue,0);await cancel(demo,{goodsReturned:true},409);await step(demo,'SHIPPING');await step(demo,'COMPLETED');
 await step(demo,'COMPLETED',{},409);assert.equal(stock,10);assert.equal((await dash()).demoRevenue,230000);
 assert.equal((await dash()).revenue,0);assert.equal(demo.payments.filter(p=>p.status==='PAID').length,1);
 const cod=add('COD',120000);await ship(cod);await step(cod,'COMPLETED',{},409);
 await step(cod,'DELIVERY_FAILED',{reason:'Vắng nhà'});assert.equal((await dash()).revenue,0);
 await step(cod,'SHIPPING');await step(cod,'COMPLETED',{codCollected:true});await step(cod,'COMPLETED',{codCollected:true},409);
 assert(cod.payments[0].paidAt);assert.equal((await dash()).completedRevenue,120000);
 const bank=add('BANK_TRANSFER',80000,'PENDING','AWAITING_VERIFICATION','CD'),p=bank.payments[0];
 const verify=(approve,code=200)=>call('/a/payments/'+p.id+'/verify',{approve},code);
 await verify(true,409);Object.assign(p,{receiptImage:'sample',receiptUploadedAt:new Date()});
 await verify(false);assert.equal(p.status,'FAILED');assert.equal(p.paidAt,null);
 p.status='AWAITING_VERIFICATION';p.amount=d(12);await verify(true,409);p.amount=d(80000);p.receiptImage=null;await verify(true,409);p.receiptImage='sample';await verify(true);assert(p.paidAt);await verify(true,409);
 assert.equal((await dash()).sales.channels.bank.awaiting,80000);await ship(bank);await step(bank,'COMPLETED');
 await call('/checkout',{...body,paymentMethod:'COD',idempotencyKey:'demo-regression-02'},201,2);
 const returned=rows[3];returned.couponUsage={couponId:3};assert.equal(stock,8);await ship(returned);await step(returned,'DELIVERY_FAILED',{reason:'Trả hàng'});
 await cancel(returned,{},409);await cancel(returned,{goodsReturned:true});await cancel(returned,{goodsReturned:true},409);
 assert.equal(stock,10);assert.equal(usage,0);
 add('MOMO',45000,'COMPLETED','PAID','S-');
 add('MOMO',12000,'COMPLETED','REFUNDED','D-');
 add('MOMO',90000,'CANCELLED','PAID','D-');add('MOMO',11000,'COMPLETED','PAID','NA');
 const dup=add('MOMO',50000,'COMPLETED','PAID','D-');pay(dup,'MOMO',50000,'PAID');
 const wrong=add('BANK_TRANSFER',10000,'COMPLETED','PAID');wrong.payments[0].amount=d(9);
 add('COD',7000,'COMPLETED','PENDING');add('COD',21000,'PENDING','PAID');
 const r=await dash();assert.equal(r.sales.reviewCount,6);assert.equal(r.sales.store.completed,200000);
 assert.equal(r.sales.simulation.completed,275000);assert.equal(r.totalForDemo,475000);assert.equal(r.sales.combined.completedCount,4);
 assert.equal((await dash()).totalForDemo,475000);assert.equal(hist.filter(h=>h.orderId===1&&h.toStatus==='COMPLETED').length,1);
 console.log('PASS · '+checks+' lần gọi HTTP, thanh toán thử, giao lại, COD, chuyển khoản, tồn kho, hoàn mã, báo cáo và đơn bất thường.');
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{modes.closeQR();if(server){server.close();server.closeAllConnections()}sql.close()});
