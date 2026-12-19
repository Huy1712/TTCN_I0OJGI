// Chỉ sửa bằng --apply. Không ghi .env, không can thiệp database. Kiểm tra đủ điểm chèn rồi mới ghi.
'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.dirname(__dirname), at=p=>path.join(root,p);
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const plans=[];
const get=p=>fs.readFileSync(at(p),'utf8');
function assert(x,msg){if(!x)throw Error(msg)}
function change(file,steps){
 const raw=get(file),crlf=raw.includes('\r\n');
 let s=raw.replace(/\r\n/g,'\n');
 for(const [match,repl] of steps){
  const count=typeof match==='string'?s.split(match).length-1:[...s.matchAll(new RegExp(match.source,'g'))].length;
  assert(count===1,'Cần ghép thủ công trong '+file+' tại '+String(match).slice(0,100)+'. Có '+count+' vị trí.');
  s=s.replace(match,repl);
 }
 plans.push({file,raw,s:crlf?s.replace(/\n/g,'\r\n'):s});
}
function add(src,file){
 const s=fs.readFileSync(path.join(__dirname,src),'utf8');
 if(fs.existsSync(at(file))){assert(get(file)===s,'Đã có tệp khác: '+file);return}
 plans.push({file,raw:null,s});
}
function plan(){
 const back='sever/srv/',front='client/src/features/';
 assert(get('prisma/schema.prisma').includes('gatewayPayload'),'Thiếu gatewayPayload. Kiểm tra schema trước.');
 const gateway=get(back+'momo.ts');
 assert(gateway.includes('test-payment.momo.vn')&&gateway.includes('timingSafeEqual')&&gateway.includes("'/ipn'"),'Cần đối chiếu bộ xử lý Sandbox trước khi áp dụng.');
 if(get(back+'app.ts').includes("from './momoModes'")){
  assert(get(back+'controllers/order.controller.ts').includes('momoMode()')&&fs.existsSync(at('client/public/momo-qr.html'))&&fs.existsSync(at(back+'momoLocalQR.ts')),'Có một phần bản tích hợp. Kiểm tra trước khi tiếp tục.');
  console.log('Đã có bản tích hợp. Kiểm tra build, không ghi đè.');return
 }
 add('src/momoLocalQR.ts',back+'momoLocalQR.ts');add('src/momoModes.ts',back+'momoModes.ts');
 add('desktop.html','client/public/momo-qr.html');
 change(back+'app.ts',[[/import\s*\{\s*momoRoutes\s*\}\s*from\s*['"]\.\/momo['"];?/,"import { momoRoutes } from './momoModes';"]]);
 change(back+'server.ts',[
  ["import 'dotenv/config';","import 'dotenv/config';\nimport { startQR, momoMode } from './momoModes';"],
  ['await connectDB();','await connectDB();\n  await startQR();'],
  [/app\.listen\(PORT,\s*\(\)\s*=>\s*\{/,"app.listen({port:Number(PORT), ...(momoMode()==='demo'?{host:'127.0.0.1'}:{})}, () => {"]
 ]);
 change(back+'controllers/order.controller.ts',[
  [/import\s*\{\s*momoEnabled\s*\}\s*from\s*['"]\.\.\/momo['"];?/,"import { momoEnabled, momoMode } from '../momoModes';"],
  ["if (!paymentMethod) {","if (paymentMethod === 'MOMO' && body.momoMode !== momoMode()) {\n      throw new CheckoutError('Chế độ MoMo vừa thay đổi. Vui lòng tải lại trang.', 409, 'MOMO_MODE_CHANGED');\n    }\n    if (!paymentMethod) {"],
  ['paymentMethod: PaymentMethod;', 'paymentMethod: PaymentMethod;\n  momoMode?: string;'],
  [/const requestHash = getRequestHash\(\{/, "const requestHash = getRequestHash({\n      ...(paymentMethod==='MOMO'?{momoMode:momoMode()}:{}),"],
  ['orderCode: `NA${Date.now()', "orderCode: `${paymentMethod==='MOMO'?(momoMode()==='demo'?'D-':'S-'):'NA'}${Date.now()"],
  ['method: paymentMethod,',"method: paymentMethod,\n              ...(paymentMethod==='MOMO'?{gatewayPayload:{mode:momoMode()}}:{}),"],
  ["if (order.created) notify('ORDER_RECEIVED'", "if (order.created && paymentMethod!=='MOMO') notify('ORDER_RECEIVED'"]
 ]);
 change(back+'admin.ts',[
  [/prisma\.payment\.aggregate\(\{\s*where:\s*\{\s*status:\s*['"]PAID['"]\s*\}/,
   "prisma.payment.aggregate({ where: { status:'PAID', NOT: { method:'MOMO', order:{ OR:[{orderCode:{startsWith:'D-'}},{orderCode:{startsWith:'S-'}}] } } }"],
  ["notify('ORDER_STATUS_CHANGED', order.contactEmail", "if(!/^[DS]-/.test(order.orderCode)) notify('ORDER_STATUS_CHANGED', order.contactEmail"]
 ]);
 change('client/vite.config.ts',[
  ['"http://localhost:5000"','"http://127.0.0.1:5000"'],
  [/server:\s*\{\s*port: 5173,/, 'server: {\n      host: "localhost",\n      port: 5173,']
 ]);
 change(front+'cart/orderApi.ts',[
  ['export interface CreateOrderInput {','export interface CreateOrderInput {\n  momoMode?: "demo" | "sandbox" | "off";'],
  ['export const orderApi = {',`export const orderApi = {
  async momoConfig(signal?: AbortSignal) {
    const res = await apiClient.get<{ enabled:boolean; mode:"demo"|"sandbox"|"off" }>("/payments/momo/configuration", {signal});
    return res.data;
  },`]
 ]);
 change(front+'cart/CheckoutPage.tsx',[
  ['const [momoAvailable, setMomoAvailable] = useState(false);','const [momoMode, setMomoMode] = useState<"demo"|"sandbox"|"off">("off");\n  const momoAvailable = momoMode!=="off";'],
  [/void orderApi\.momoEnabled\(c\.signal\)[^\n]+/, 'void orderApi.momoConfig(c.signal).then(v => { if(!c.signal.aborted) setMomoMode(v.enabled && (v.mode==="demo"||v.mode==="sandbox")?v.mode:"off"); }).catch(()=>{});'],
  ['\n        paymentMethod,','\n        paymentMethod,\n        ...(paymentMethod==="MOMO"?{momoMode}:{}),'],
  ['<option value="MOMO">MoMo Sandbox (thử nghiệm)</option>', '<option value="MOMO">{momoMode==="demo"?"MoMo QR · Mô phỏng":"MoMo Sandbox · Thử nghiệm"}</option>'],
  ['{paymentMethod === "BANK_TRANSFER" ? (','{paymentMethod==="MOMO" && <p role="status" className="text-sm">{momoMode==="demo"?"Quét QR bằng Camera. Đơn thử sẽ trừ tồn kho và sử dụng mã giảm giá của cửa hàng. Không chuyển tiền thật.":"MoMo Sandbox. Hãy dùng ví thử nghiệm."}</p>}\n              {paymentMethod === "BANK_TRANSFER" ? (']
 ]);
 const account=front+'account/AccountPage.tsx';
 const steps=[
  ['const [history, setHistory]',`const [moMode,setMoMode]=useState<"demo"|"sandbox"|"off">("off");
  useEffect(()=>{const ctrl=new AbortController();void orderApi.momoConfig(ctrl.signal).then(x=>{if(!ctrl.signal.aborted)setMoMode(x.enabled?x.mode:"off")}).catch(()=>{});return ()=>ctrl.abort()},[]);
  const [history, setHistory]`],
  ['Phương thức: {ord.paymentMethod}', 'Phương thức: {ord.paymentMethod==="MOMO"?(ord.orderNumber.startsWith("D-")?"MoMo · Mô phỏng":ord.orderNumber.startsWith("S-")?"MoMo Sandbox":"MoMo · Đơn cũ"):ord.paymentMethod}'],
  ['"Mở MoMo Sandbox"','(moMode==="demo"?"Mở QR mô phỏng":"Mở MoMo Sandbox")']
 ];
 const guard='((moMode==="demo" && ord.orderNumber.startsWith("D-")) || (moMode==="sandbox" && ord.orderNumber.startsWith("S-")))';
 if(get(account).includes('>Mở MoMo Sandbox</button>')){
  steps[2]=['>Mở MoMo Sandbox</button>', '>{moMode==="demo"?"Mở QR mô phỏng":"Mở MoMo Sandbox"}</button>'];
  steps.push(['ord.paymentMethod === "MOMO" && ord.paymentStatus === "PENDING" && ord.orderStatus === "PENDING"', 'ord.paymentMethod === "MOMO" && '+guard+' && (ord.paymentStatus === "PENDING" || (moMode==="demo" && ord.paymentStatus==="FAILED")) && ord.orderStatus === "PENDING"']);
 }else steps.push(['ord.paymentMethod === "MOMO" && ord.orderStatus === "PENDING"','ord.paymentMethod === "MOMO" && '+guard+' && ord.orderStatus === "PENDING"']);
 change(account,steps);
 change(front+'admin/AdminPage.tsx',[
  ['const state = (key: string)',`const methodLabel = (method:string,code?:string) => method!=="MOMO"?state(method):code?.startsWith("D-")?"MoMo · Mô phỏng":code?.startsWith("S-")?"MoMo Sandbox":"MoMo · Đơn cũ";
const state = (key: string)`],
  ['p && state(p.method)','p && methodLabel(p.method,r.orderCode)'],
  ['state(r.method), formatVnd(Number(r.amount))','methodLabel(r.method,r.order?.orderCode), formatVnd(Number(r.amount))']
 ]);
}
function apply(){
 if(!plans.length)return;
 console.log(plans.map(x=>(x.raw===null?'+ ':'~ ')+x.file).join('\n'));
 if(!process.argv.includes('--apply')){console.log('Kiểm tra xong, chưa ghi file.');return}
 const dir=path.join(__dirname,'sao-luu-'+Date.now());
 fs.mkdirSync(dir);
 for(const p of plans){
  if(p.raw!==null){assert(get(p.file)===p.raw,'Tệp đã thay đổi: '+p.file);const dest=path.join(dir,p.file);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,p.raw)}
 }
 fs.writeFileSync(path.join(dir,'manifest.json'),JSON.stringify(plans.map(p=>({file:p.file,added:p.raw===null,after:sha(p.s)})),null,2));
 for(const p of plans){fs.mkdirSync(path.dirname(at(p.file)),{recursive:true});fs.writeFileSync(at(p.file),p.s,{flag:p.raw===null?'wx':'w'})}
 console.log('Đã ghép mã. Bản cũ tại '+path.basename(dir)+'. Chưa đổi .env.');
}
try{plan();apply()}catch(e){console.error(e.message);process.exitCode=1}
