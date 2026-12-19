// Bộ xử lý QR mô phỏng. Không sử dụng khóa Sandbox.
import { Router, Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { prisma } from './config/db';
import { sendResponse } from './utils/response';

export const momoRoutes = Router();
// Chỉ cho phép mô phỏng trên môi trường phát triển và PostgreSQL cục bộ.
export const momoEnabled = () => {
  try {
    const db = new URL(process.env.DATABASE_URL || '');
    return process.env.MOMO_MODE==='demo' && process.env.NODE_ENV === 'development' &&
      ['postgresql:', 'postgres:'].includes(db.protocol) && ['localhost','127.0.0.1','[::1]'].includes(db.hostname) &&
      !db.searchParams.has('host');
  } catch { return false; }
};
export const finalMomoFailure = (p: {status:string; momoResultCode:number|null}) =>
  p.status === 'FAILED' && [1005,1006].includes(p.momoResultCode ?? -1);
const valid = (x:unknown):x is number => typeof x==='number' && Number.isSafeInteger(x) && x>0 && x<=2147483647;
function stop(status:number,message:string):never {throw Object.assign(new Error(message),{status})}
const details = {
  id:true, userId:true, orderCode:true, status:true, totalAmount:true, subtotal:true, shippingFee:true, discountAmount:true,
  orderItems:{select:{productName:true,shape:true,length:true,quantity:true,price:true}},
  payments:{orderBy:{id:'desc'},select:{
    id:true,status:true,method:true,amount:true,momoOrderId:true,momoRequestId:true,momoResultCode:true,
    createdAt:true,updatedAt:true,failureReason:true
  }}
} as const;
const localIds = () => ({momoOrderId:'DEMO-'+randomUUID(),momoRequestId:'DEMO-'+randomUUID()});
type Linker = (user:number,order:number,data:any)=>any;
let link:Linker|undefined;
export function attachPhone(decorate:Linker){link=decorate}
export async function operate(userId:number,id:number,action:string,expected?:number,end?:number):Promise<any>{
  if(!momoEnabled())stop(403,'Mô phỏng chỉ chạy khi bật demo cục bộ.');
  const ttl=Number(process.env.MOMO_QR_SECONDS||300)*1000;
  const op=action==='query'||action==='create'||action==='read'?action:'action';
  try {
    return await prisma.$transaction(async tx=>{

      const user = await tx.user.findUnique({where:{id:userId},select:{role:true,isActive:true}});
      if (!user?.isActive) stop(403,'Tài khoản không hoạt động.');
      const where = { id, ...(op==='query' && user.role==='ADMIN'?{}:{userId}) };
      const load = () => tx.order.findFirst({where,select:details});
      let o = await load();
      if (!o || !o.orderCode.startsWith('D-') || !o.payments.length || o.payments.some(p=>p.method!=='MOMO'||!p.amount.equals(o!.totalAmount)||
          (p.momoOrderId && !p.momoOrderId.startsWith('DEMO-')) ||
          (p.momoRequestId && !p.momoRequestId.startsWith('DEMO-')))) stop(404,'Không tìm thấy đơn MoMo mô phỏng của bạn.');
      const p = o.payments[0];
      if(expected!==undefined&&p.id!==expected)stop(409,'QR đã cũ. Quét lại mã mới.');
      const deadline=+p.updatedAt+ttl;
      if(end!==undefined && end!==deadline)stop(409,'Lần thanh toán đã thay đổi.');
      const due=p.status==='PENDING'&&o.status==='PENDING'&&!!p.momoOrderId&&Date.now()>=deadline;
      if(due){
        const marked=await tx.payment.updateMany({where:{id:p.id,orderId:id,method:'MOMO',status:'PENDING',momoOrderId:p.momoOrderId,order:{status:'PENDING'}},
          data:{status:'FAILED',momoResultCode:1005,failureReason:'Đã hết hạn.',gatewayPayload:{mode:'demo',demo:true,action:'expire'}}});
        if(!marked.count)stop(409,'Giao dịch vừa thay đổi.');
        p.status='FAILED';p.momoResultCode=1005;p.failureReason='Đã hết hạn.';
      }
      if(action==='expire'&&!due)stop(409,'Không thể thay đổi giao dịch.');
      if(op==='read'&&p.status==='PENDING'&&!p.momoOrderId&&o.status==='PENDING')stop(409,'Hãy mở lại MoMo từ lịch sử đơn hàng.');
      if (op==='query') {
        const message = o.status==='CANCELLED'?'Đơn đã hủy.':p.status==='PAID'?'Đã thanh toán mô phỏng.':
          p.status==='FAILED'?'Lần thanh toán gần nhất chưa thành công. Có thể thử lại.':'Đơn đang chờ thanh toán mô phỏng.';
        return {message};
      }
      if(op==='create'||(op==='action'&&!due)){
        if(o.status!=='PENDING'||o.payments.some(x=>x.status==='PAID')||o.payments.slice(1).some(x=>!finalMomoFailure(x)))
          stop(409,'Đơn đã thay đổi. Vui lòng xem lại trạng thái.');
        if (op==='action' && expected!==p.id) stop(409,'Đây là lần thanh toán cũ. Hãy tải lại.');
        const retry = action==='retry'||(op==='create'&&p.status==='FAILED');
        if (retry && !finalMomoFailure(p)) stop(409,'Chưa được phép tạo lần thanh toán mới.');
        if (!retry && p.status!=='PENDING') stop(409,'Lần thanh toán đã kết thúc.');
        if (retry || op==='action'|| !p.momoOrderId) {
          // Cùng khóa bản ghi đơn với luồng hủy của Admin. Không sửa kho khi thử lại.
          const locked = await tx.order.updateMany({where:{id,userId,status:'PENDING',payments:{none:{status:'PAID'}}},data:{updatedAt:new Date()}});
          if (!locked.count) stop(409,'Đơn đã thay đổi. Hãy tải lại.');
          if (retry) {
            await tx.payment.create({data:{orderId:id,method:'MOMO',amount:o.totalAmount,status:'PENDING',...localIds()}});
          } else {
            const identifiers = p.momoOrderId ? {} : localIds();
            const ok = action==='success';
            if((ok||action==='failure')&&(!end||Date.now()>=end))stop(410,'QR đã hết hạn.');
            const result = op==='create'?{}:{
              status:ok?'PAID' as const:'FAILED' as const, paidAt:ok?new Date():null,
              momoResultCode:ok?0:action==='expire'?1005:1006, momoTransId:ok?'DEMO-'+randomUUID():null,
              failureReason:ok?null:action==='expire'?'Đã hết hạn.':'Thanh toán thất bại.',
              gatewayPayload:{mode:'demo',demo:true,action:String(action)}
            };
            const change = await tx.payment.updateMany({
              where:{id:p.id,orderId:id,amount:o.totalAmount,method:'MOMO',status:'PENDING',momoOrderId:p.momoOrderId},
              data:{...identifiers,...result}
            });
            if (change.count!==1) stop(409,'Giao dịch vừa thay đổi. Hãy tải lại.');
          }
        }
        if(op==='create')return {payUrl:'/momo-qr.html?orderId='+id};
        o = await load();
        if(!o)stop(404,'Không tìm thấy đơn.');
      }
      const {userId:_owner,payments,...order} = o;
      return {...order,expiresAt:+payments[0].updatedAt+ttl,payments:payments.map(x=>({id:x.id,status:o!.status==='CANCELLED'&&x.id===payments[0].id?'CANCELLED':x.status,
        date:x.updatedAt,reason:x.failureReason}))};
    },{isolationLevel:'Serializable'});
  }catch(e:any){
    if(['P2002','P2025','P2034'].includes(e?.code))stop(409,'Giao dịch vừa thay đổi. Tải lại để kiểm tra.');
    throw e;
  }
}
const runner=(op:'read'|'create'|'query'|'retry')=>async(req:Request,res:Response)=>{
  try {
    const user=Number((req.session as typeof req.session & {userId?:number})?.userId);
    const id=op==='read'?Number(req.query.orderId):req.body?.orderId;
    if(!valid(user))stop(401,'Vui lòng đăng nhập.');
    if(!valid(id))stop(400,'Mã đơn không hợp lệ.');
    if(op==='retry'&&(req.body?.action!=='retry'||!valid(req.body.attemptId)))stop(400,'Chỉ được thử lại từ máy tính.');
    let data=await operate(user,id,op,op==='retry'?req.body.attemptId:undefined);
    if(op==='read'||op==='retry'){
      if(!link)stop(409,'Máy chủ QR chưa sẵn sàng.');
      data=link(user,id,data);
    }
    return sendResponse(res,200,true,'Mô phỏng QR',data);
  } catch (e:any) {
    if([400,401,403,404,409,410].includes(e?.status)) return sendResponse(res,e.status,false,e.message);
    return sendResponse(res,500,false,'Chưa cập nhật được giao dịch mô phỏng.');
  }
};
momoRoutes.use((req,res,next)=>{
  res.set('Cache-Control','no-store');
  if(!momoEnabled()||!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress||''))
    return sendResponse(res,403,false,'Chỉ chạy cục bộ.');
  if(req.method==='POST' && (req.get('X-Atelier-Upload')!=='1'||!req.is('application/json')))
    return sendResponse(res,403,false,'Yêu cầu không hợp lệ.');
  next();
});

momoRoutes.post('/create',runner('create'));
momoRoutes.post('/query',runner('query'));
momoRoutes.get('/demo',runner('read'));
momoRoutes.post('/demo',runner('retry'));
