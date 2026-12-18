import { Router } from 'express';
import path from 'node:path';
import { prisma } from './config/db';
import { sendResponse } from './utils/response';
import * as sandbox from './momo';
import * as local from './momoLocalQR';

export const momoRoutes = Router();
type Mode='off'|'demo'|'sandbox';
export function momoMode():Mode {
  const m=process.env.MOMO_MODE;
  return m==='demo'||m==='sandbox'?m:'off';
}
type Phone = {
  handle:(req:any,res:any)=>Promise<void>;
  decorate:(user:number,id:number,order:any)=>any;
  close:()=>void;
};
let phone:Phone|undefined;
let onlyPC=false;
export function momoEnabled(){
  return momoMode()==='demo' ? !!phone && local.momoEnabled() :
    momoMode()==='sandbox' ? ['MOMO_PARTNER_CODE','MOMO_ACCESS_KEY','MOMO_SECRET_KEY','MOMO_IPN_URL','MOMO_REDIRECT_URL'].every(k=>!!process.env[k]?.trim()) && sandbox.momoEnabled() : false;
}
export async function startQR(){
  if(momoMode()!=='demo'||phone)return;
  const shareRequested=process.argv.includes('--share-qr');
  if(!local.momoEnabled()) {
    console.warn('QR tắt. Cần NODE_ENV=development và PostgreSQL cục bộ.');
    return;
  }
  const kit=require(path.join(process.cwd(),'TichHopQR','bridge.cjs'));
  const seconds=Number(process.env.MOMO_QR_SECONDS||300);
  if(!Number.isInteger(seconds)||seconds<10||seconds>900) {
    console.warn('QR tắt. MOMO_QR_SECONDS phải từ 10 đến 900 giây.');return;
  }
  const ip=process.env.MOMO_QR_IP?.trim()||'auto';
  try {
    if(ip!=='local'){
      const opt=kit.options(['--port=5173','--seconds='+seconds,...(ip==='auto'?[]:['--ip='+ip])]);
      phone=await kit.bridge(opt,local.operate);
    }
  }catch(error){
    if(shareRequested) {
      console.error('Không tạo được Cloudflare Quick Tunnel HTTPS. Kiểm tra cloudflared --version, Internet và thử lại.');
      throw error;
    }
    console.warn('Không dùng được địa chỉ Wi-Fi. Chuyển sang hai tab cục bộ. Kiểm tra MOMO_QR_IP và cổng 5173.');
  }
  if(!phone){
    if(shareRequested) throw new Error('Không có QR HTTPS; không fallback về địa chỉ local.');
    if(Number(process.env.PORT||5000)!==5000){console.warn('QR cục bộ cần PORT=5000.');return}
    onlyPC=true;
    phone=await kit.bridge({inline:true,seconds,ip:'127.0.0.1'},local.operate);
  }
  if(phone)local.attachPhone(phone.decorate);
}
export function closeQR(){phone?.close();phone=undefined;onlyPC=false}
momoRoutes.get('/configuration',(_req,res)=>{
  res.set('Cache-Control','no-store');
  return sendResponse(res,200,true,'Cấu hình MoMo',{enabled:momoEnabled(),mode:momoMode(),localOnly:onlyPC});
});
momoRoutes.use('/phone',(req,res)=>{
  if(!onlyPC||!phone||momoMode()!=='demo'||!momoEnabled()||req.get('host')!=='127.0.0.1:5000'
    ||!['127.0.0.1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress||''))return res.sendStatus(404);
  return phone.handle(req,res);
});
momoRoutes.use(async(req,res,next)=>{
  try {
    const mode=momoMode();
    if(!momoEnabled())return sendResponse(res,503,false,'MoMo đã tắt hoặc chưa đủ cấu hình.');
    if(mode==='demo')return local.momoRoutes(req,res,next);
    if(mode!=='sandbox')return res.sendStatus(404);
    // Chỉ đi qua router Sandbox gốc. Không có đường xử lý QR nội bộ khi dùng Sandbox.
    if(req.method!=='POST'||!['/create','/query','/ipn'].includes(req.path))return res.sendStatus(404);
    if(req.path==='/ipn'){
      // IPN vẫn phải được xác minh chữ ký và số tiền bằng momo.ts.
      if(typeof req.body?.orderId!=='string'||req.body.orderId.startsWith('DEMO-')||
         String(req.body?.requestId).startsWith('DEMO-'))return res.sendStatus(400);
    }else {
      const userId=Number((req.session as typeof req.session & {userId?:number})?.userId);
      if(!Number.isSafeInteger(userId)||userId<=0)return sendResponse(res,401,false,'Vui lòng đăng nhập.');
      const id=req.body?.orderId;
      if(!Number.isSafeInteger(id)||id<=0||id>2147483647)return sendResponse(res,400,false,'Mã đơn không hợp lệ.');
      const u=await prisma.user.findUnique({where:{id:userId},select:{isActive:true,role:true}});
      if(!u?.isActive)return res.sendStatus(403);
      const order=await prisma.order.findFirst({where:{id,...(req.path==='/query'&&u.role==='ADMIN'?{}:{userId})},
        select:{orderCode:true,payments:{select:{momoOrderId:true,momoRequestId:true,method:true}}}});
      if(!order||!order.orderCode.startsWith('S-')||!order.payments.length||
        order.payments.some(p=>p.method!=='MOMO'||p.momoOrderId?.startsWith('DEMO-')||p.momoRequestId?.startsWith('DEMO-')))
          return sendResponse(res,409,false,'Chỉ dùng giao dịch Sandbox của đơn S-. Hãy kiểm tra chế độ của đơn.');
    }
    return sandbox.momoRoutes(req,res,next);
  }catch(err){next(err)}
});
