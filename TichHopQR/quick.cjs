'use strict';
// Không nhận URL hay đối số tùy ý. Chỉ chuyển tiếp đến listener QR đã bind loopback.
const {spawn}=require('node:child_process');
function open(srv,lost){
 const a=srv.address();
 if(!a||a.address!=='127.0.0.1'||[5000,5173,5432].includes(a.port))throw Error('Sai cổng QR.');
 const target='http://127.0.0.1:'+a.port;
 const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(path|home|userprofile|systemroot|windir|temp|tmp|tmpdir|localappdata|appdata|pathext|programdata|comspec|lang)$/i.test(k)));
 return new Promise((resolve,reject)=>{
   const child=spawn('cloudflared',['tunnel','--url',target],{env,windowsHide:true,shell:false,stdio:['ignore','pipe','pipe']});
   let ready=false,closed=false;
   const timer=setTimeout(()=>failed('Đợi quá 45 giây. Kiểm tra Internet và cloudflared.'),45000);
   const close=()=>{
     if(closed)return;closed=true;clearTimeout(timer);
     process.off('exit',close);process.off('SIGINT',stop);process.off('SIGTERM',stop);
     if(child.exitCode===null&&!child.killed)child.kill();
   };
   function stop(){close();process.exit(0)}
   function failed(msg){
     if(closed)return;
     close();
     if(ready)lost();else reject(Error(msg));
   }
   process.once('exit',close);process.once('SIGINT',stop);process.once('SIGTERM',stop);
   child.once('error',()=>failed('Không chạy được cloudflared. Kiểm tra cloudflared --version.'));
   child.once('exit',()=>failed('Quick Tunnel đã dừng. Kiểm tra kết nối mạng hoặc cấu hình cloudflared.'));
   for(const stream of [child.stdout,child.stderr]){
     let buf='';
     stream.on('data',data=>{
       if(ready||closed)return;
       buf=(buf+data.toString()).slice(-8192);
       const found=buf.match(/https:\/\/[a-z0-9-]{3,63}\.trycloudflare\.com(?=[\s/|]|$)/i);
       if(!found)return;
       ready=true;clearTimeout(timer);resolve({origin:new URL(found[0]).origin,close});
     });
   }
 });
}
module.exports={open};
