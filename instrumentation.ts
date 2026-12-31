// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
// While Tote runs on a computer of one's own, notifications go out also when nobody has it open. On the internet the next request of anyone does it.
export async function register(){
 if(process.env.NEXT_RUNTIME!=='nodejs'||process.env.TOTE_CLOUD==='1')return;
 const {clock}=await import('./lib/push');setInterval(()=>{clock().catch(console.error)},30000).unref();
}
