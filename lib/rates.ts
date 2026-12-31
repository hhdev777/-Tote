// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
// Asks what one of each currency is worth today. port/rates.py does the same in Python: change both together.
// Only the names of the currencies leave, and nothing is saved: the person looks at the rates and saves them.
const WAIT=8000,FROM='Frankfurter',FAILED='The rates could not be fetched. Try again later, or type them in.';
/** The checks ask a pretend service on this computer. */
const place=()=>/^http:\/\/127\.0\.0\.1:\d+\/$/.test(process.env.TOTE_RATES_TEST||'')?process.env.TOTE_RATES_TEST!:'https://api.frankfurter.dev/v2/rates';
export async function worth({own,codes}:Record<string,any>):Promise<[number,object]>{
 let reached=false;const found=await Promise.all((codes as string[]).map(async code=>{
  try{
   const got=await fetch(`${place()}?base=${code}&quotes=${own}`,{redirect:'error',headers:{Accept:'application/json'},signal:AbortSignal.timeout(WAIT)}),text=await got.text();if(got.status>=500||got.status===429)return null;reached=true;if(!got.ok)return null; // A currency that it does not know is refused
   const line=(JSON.parse(text) as Record<string,any>[]).find(one=>one.base===code&&one.quote===own),rate=typeof line?.rate==='number'&&line.rate<1e9?line.rate.toFixed(4):'0';
   return Number(rate)>0&&/^\d{4}-\d\d-\d\d$/.test(line!.date)?{code,rate,date:line!.date as string}:null;
  }catch(problem){console.error(`Rate of ${code} not fetched: ${(problem as Error).message}`);return null}
 }));
 return reached?[200,{from:FROM,rates:found.filter(Boolean),missing:codes.filter((_:string,at:number)=>!found[at])}]:[503,{error:FAILED}];
}
