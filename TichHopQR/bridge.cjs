'use strict';
// Máy chủ riêng cho điện thoại. Không chuyển tiếp yêu cầu đến website hoặc đến PostgreSQL.
const http=require('node:http'), fs=require('node:fs'), os=require('node:os');
const {randomBytes}=require('node:crypto');
const QRCode=require('./vendor/QRCode');
const fail=(status,message)=>{throw Object.assign(new Error(message),{status})};
const safe=(res,code,data,mime='application/json; charset=utf-8')=>{
  res.writeHead(code,{'Content-Type':mime,'Cache-Control':'no-store','Referrer-Policy':'same-origin',
    'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY',
    'Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"});
  res.end(typeof data==='string'?data:JSON.stringify(data));
};
async function json(req){
  if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))fail(415,'Yêu cầu không hợp lệ.');
  let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>1024)fail(413,'Nội dung quá dài.')}
  try{const obj=JSON.parse(raw);if(obj&&typeof obj==='object'&&!Array.isArray(obj))return obj}catch{}
  fail(400,'Dữ liệu không hợp lệ.');
}
function image(text){
  const q=new QRCode(-1,0);q.addData(text);q.make();
  const n=q.getModuleCount(),side=n+8;
  let d='';
  for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(q.isDark(y,x))d+='M'+(x+4)+' '+(y+4)+'h1v1h-1Z';
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+side*8+'" height="'+side*8+'" viewBox="0 0 '+side+' '+side+'" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="white"/><path d="'+d+'"/></svg>';
  return 'data:image/svg+xml;base64,'+Buffer.from(svg).toString('base64');
}
function options(argv=process.argv.slice(2)){
  const flag=k=>argv.find(x=>x.startsWith('--'+k+'='))?.split('=')[1];
  const seconds=Number(flag('seconds')??300);
  if(!Number.isInteger(seconds)||seconds<10||seconds>900)fail(400,'--seconds nhận số nguyên từ 10 đến 900.');
  const port=Number(flag('port')??5173);
  if(!Number.isInteger(port)||port<1024||port>65535)fail(400,'Cổng điện thoại không hợp lệ.');
  if(argv.includes('--local'))return {ip:'127.0.0.1',seconds,port};
  // NA-HTTPS-2. Người dùng bật riêng cho từng lần chạy Backend.
  if(process.argv.includes('--share-qr') && process.env.NODE_ENV==='development' && process.env.MOMO_MODE==='demo')
    return {ip:'127.0.0.1',port:0,seconds,shared:true};
  let interfaces={};try{interfaces=os.networkInterfaces()}catch{}
  const list=Object.entries(interfaces).flatMap(([name,rows])=>(rows||[]).filter(x=>
    x.family==='IPv4'&&!x.internal&&/^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(x.address)
  ).map(x=>({name,ip:x.address,score:/vmware|vethernet|virtual|docker|vpn|vbox|wsl|tailscale|tunnel|loopback/i.test(name)?-1:
    /wifi|wi-fi|wlan|wireless|^wl/i.test(name)?2:1}))).sort((a,b)=>b.score-a.score);
  if(argv.includes('--list')){console.table(list.map(({name,ip})=>({name,ip})));process.exit(0)}
  const ip=flag('ip')||list.find(x=>x.score>0)?.ip;
  if(!ip||!list.some(x=>x.ip===ip))fail(400,'Chưa thấy IPv4 Wi-Fi phù hợp. Chạy lại với --list rồi --ip=IPv4_của_máy, hoặc --local để thử hai tab.');
  return {ip,seconds,port};
}
function listen(server,port,ip){
  return new Promise((ok,bad)=>{server.once('error',bad);server.listen(port,ip,()=>{server.off('error',bad);ok(server)})});
}
function error(res,e){
  const valid=[400,401,403,404,409,410,413,415,429].includes(e.status);
  safe(res,valid?e.status:500,{message:valid?e.message:'Tạm thời chưa đọc được giao dịch. Hãy thử lại.'});
}
async function bridge(opt,operate){
  const phone=fs.readFileSync(__dirname+'/phone.html','utf8');
  const tokens=new Map(), attempts=new Map();
  const handle=async(req,res)=>{
    try{
      if(!base || (!opt.inline && req.headers.host!==address && !(opt.shared && req.headers.host===localHost)))fail(403,'Địa chỉ không hợp lệ.');
      if(req.method==='GET'&&req.url==='/check'){
        return safe(res,200,'<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Kiểm tra kết nối</title><body style="font:17px/1.6 system-ui;max-width:32rem;margin:10vh auto;padding:22px;background:#fff6fa;color:#432336"><b>Nail Atelier · QR mô phỏng</b><h1>Đã kết nối</h1><p>Điện thoại đã mở được trang kiểm tra. Quét mã thanh toán mới để xem đơn. Thao tác này không tạo đơn và không thu tiền.</p></body></html>','text/html; charset=utf-8');
      }
      if(req.method==='GET'&&req.url==='/pay')return safe(res,200,phone,'text/html; charset=utf-8');
      if(req.method!=='POST'||req.url!=='/result')fail(404,'Không tìm thấy.');
      if(req.headers.origin!==new URL(base).origin||req.headers['x-nail-demo']!=='1')fail(403,'Hãy quét lại mã từ máy tính.');
      const body=req.body??await json(req);
      if(Object.keys(body).length!==2||typeof body.token!=='string'||!['read','success','failure'].includes(body.action))fail(400,'Yêu cầu không hợp lệ.');
      const t=tokens.get(body.token);
      if(!t||Date.now()>=t.end)fail(410,'QR đã hết hạn hoặc đã được thay thế. Xem lại trên máy tính.');
      if(t.busy)fail(409,'Giao dịch đang được xử lý.');
      t.busy=true;
      try{
        const o=await operate(t.user,t.order,body.action,t.attempt,t.end);
        const p=o.payments[0];
        if(!p||p.id!==t.attempt)fail(409,'Mã QR đã cũ. Quét lại mã mới.');
        if(p.status!=='PENDING')remove(t);
        safe(res,200,{code:o.orderCode,amount:String(o.totalAmount),status:p.status,reason:p.reason||'',seconds:Math.max(0,Math.ceil((t.end-Date.now())/1000))});
      }finally{t.busy=false}
    }catch(e){error(res,e)}
  };
  const srv=http.createServer({requestTimeout:10000,headersTimeout:8000},handle);
  srv.maxConnections=30;
  function remove(t){clearTimeout(t.timer);tokens.delete(t.token);attempts.delete(t.key)}
  function arm(t){
    t.timer=setTimeout(async()=>{
      try{await operate(t.user,t.order,'expire',t.attempt,t.end)}catch{}finally{remove(t)}
    },Math.max(1,t.end-Date.now()+5));t.timer.unref();
  }
  let address,base,localHost,share,stopped=false;
  if(opt.inline){
    address='127.0.0.1:5000';base='http://'+address+'/api/payments/momo/phone';
  }else{
    await listen(srv,opt.port,opt.ip);
    localHost=opt.ip+':'+srv.address().port;
    if(opt.shared){
      try {
        share=await require('./quick.cjs').open(srv,()=>{
          stopped=true;base=null;tokens.clear();attempts.clear();
          if(srv.listening){srv.close();srv.closeAllConnections()}
          console.warn('HTTPS đã ngắt. Khởi động lại Backend để tạo địa chỉ mới.');
        });
        if(stopped)throw Error('HTTPS đã dừng.');
        base=share.origin;address=new URL(base).host;
      }catch(err){
        if(share)share.close();
        if(srv.listening){srv.close();srv.closeAllConnections()}
        console.warn('Không thể tạo HTTPS. '+err.message+' Dùng hai tab trên laptop.');
        throw err;
      }
    }else{address=localHost;base='http://'+address;}
  }
  function decorate(user,order,o){
    if(stopped)fail(409,'HTTPS đã ngắt. Khởi động lại Backend rồi mở lại đơn.');
    const p=o.payments[0],key=[user,order,p.id].join(':');
    let t=attempts.get(key);
    if(p.status!=='PENDING'){if(t)remove(t);return o}
    if(!t){
      const token=randomBytes(24).toString('base64url');
      const end=Number(o.expiresAt);
      if(!Number.isFinite(end)||end<=Date.now())return o;
      const url=base+'/pay#'+token;
      t={token,key,user,order,attempt:p.id,end,url,qr:image(url)};
      attempts.set(key,t);tokens.set(token,t);arm(t);
    }
    return {...o,qr:t.qr,url:t.url,seconds:Math.max(0,Math.ceil((t.end-Date.now())/1000)),local:!!opt.inline||(!opt.shared&&opt.ip==='127.0.0.1')};
  }
  function close(){if(share)share.close();for(const t of tokens.values())remove(t);if(srv.listening){srv.close();srv.closeAllConnections()}}
  console.log('Kiểm tra kết nối (không cần đơn): '+base+'/check');
  if(opt.shared)console.log('HTTPS tạm cho QR mô phỏng. Dừng bằng Ctrl+C sau khi thử.');
  else console.log('Trang điện thoại: '+base+'/pay  •  '+opt.seconds+' giây mỗi mã'+(opt.ip==='127.0.0.1'?'  •  Chỉ thử hai tab trên máy tính':'  •  Dùng camera trên cùng mạng Wi-Fi'));
  return {decorate,base,close,server:srv,handle};
}
module.exports={options,bridge,safe,json,listen,fail,error,image};
