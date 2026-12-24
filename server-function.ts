import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type"};
const out=(b:unknown)=>new Response(JSON.stringify(b),{headers:{...cors,"Content-Type":"application/json"}});
Deno.serve(async(req)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 try{
  const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const save=async(uid:string,c:any)=>{if(!c?.consignment_id)return;const row:any={user_id:uid,cid:String(c.consignment_id),updated_at:new Date().toISOString()};
   if(c.invoice)row.invoice=String(c.invoice);if(c.cod_amount!=null)row.cod=+c.cod_amount||0;if(c.delivery_charge!=null)row.charge=+c.delivery_charge||0;
   const st=c.status||c.delivery_status;if(st)row.status=String(st).toLowerCase();
   const {error}=await db.from("sf_orders").upsert(row);if(error)throw error};
  const hook=new URL(req.url).searchParams.get("u");
  if(hook){const u=new URL(req.url),c=u.searchParams.get("c")||"steadfast";
   const get=async(p:string)=>(await db.from("api_keys").select("api_key").eq("user_id",hook).eq("provider",p).maybeSingle()).data?.api_key;
   const t=await get(c+"_hook"),x=await req.json().catch(()=>({}));
   if(c==="pathao"){const h={"X-Pathao-Merchant-Webhook-Integration-Secret":"f3992ecc-59da-4cbe-a049-a13da2018d51"},done=new Response("ok",{status:202,headers:h});
    if(x.event==="webhook_integration")return done;
    if(!t||req.headers.get("X-PATHAO-Signature")!==t)return new Response("no",{status:401});
    const ev=String(x.event||"").replace("order.","").replace(/-/g,"_");
    if(x.consignment_id)await save(hook,{consignment_id:"pt:"+x.consignment_id,invoice:x.merchant_order_id,cod_amount:x.collected_amount,delivery_charge:x.delivery_fee,status:ev==="updated"?undefined:ev});return done}
   if(c==="redx"){if(!t||u.searchParams.get("t")!==t)return new Response("no",{status:401});
    const id=String(x.tracking_number||"");if(id){const r=await fetch("https://openapi.redx.com.bd/v1.0.0-beta/parcel/info/"+encodeURIComponent(id),{headers:{"API-ACCESS-TOKEN":"Bearer "+await get("redx")},signal:AbortSignal.timeout(8000)});
     if(!r.ok)return new Response("retry",{status:502});const p=(await r.json()).parcel;
     if(p)await save(hook,{consignment_id:"rx:"+id,invoice:p.merchant_invoice_id,cod_amount:p.cash_collection_amount,delivery_charge:p.charge,status:p.status})}
    return out({status:"success"})}
   if(!t||req.headers.get("Authorization")!=="Bearer "+t)return new Response("no",{status:401});
   await save(hook,x);return out({status:"success"})}
  const {data:{user}}=await db.auth.getUser((req.headers.get("Authorization")||"").replace("Bearer ",""));
  if(!user)return out({error:"আবার login করুন।"});
  const b=await req.json();
  const key=async(p:string)=>(await db.from("api_keys").select("api_key,secret").eq("user_id",user.id).eq("provider",p).maybeSingle()).data;
  if(b.action==="courier"){
   const codes:string[]=(b.codes||[]).slice(0,60),status:Record<string,string>={},errors:string[]=[];let wallet=0,any=false;
   const json=async(url:string,init:RequestInit={})=>{const r=await fetch(url,{...init,signal:AbortSignal.timeout(10000)});if(!r.ok)throw new Error();return await r.json()};
   const track=async(one:(c:string)=>Promise<string|undefined>)=>{const left=codes.filter(c=>!status[c]);for(let i=0;i<left.length;i+=10)await Promise.all(left.slice(i,i+10).map(async c=>{try{const v=await one(encodeURIComponent(c));if(v)status[c]=v}catch{/* অন্য কুরিয়ারের code */}}))};
   const sf=await key("steadfast");if(sf){any=true;try{const h={headers:{"Api-Key":sf.api_key,"Secret-Key":sf.secret||""}},base="https://portal.packzy.com/api/v1";
     wallet=+(await json(base+"/get_balance",h)).current_balance||0;await track(async c=>(await json(base+"/status_by_trackingcode/"+c,h)).delivery_status)}catch{errors.push("Steadfast")}}
   const rx=await key("redx");if(rx){any=true;const h={headers:{"API-ACCESS-TOKEN":"Bearer "+rx.api_key}};try{await json("https://openapi.redx.com.bd/v1.0.0-beta/pickup/stores",h)}catch{errors.push("RedX")}await track(async c=>(await json("https://openapi.redx.com.bd/v1.0.0-beta/parcel/info/"+c,h)).parcel?.status)}
   const pt=await key("pathao");if(pt){any=true;try{const x=JSON.parse(pt.secret||"{}"),base="https://api-hermes.pathao.com/aladdin/api/v1";
     const t=await json(base+"/issue-token",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({client_id:pt.api_key,client_secret:x.cs,grant_type:"password",username:x.u,password:x.p})});
     const h={headers:{Authorization:"Bearer "+t.access_token}};await track(async c=>(await json(base+"/orders/"+c+"/info",h)).data?.order_status)}catch{errors.push("Pathao")}}
   if(!any)return out({error:"Profile > API Key Vault-এ কুরিয়ারের key দিন।"});
   return out({wallet,status,errors});
  }
 if(b.action==="sfsync"){
   const k=await key("steadfast");if(!k)return out({error:"আগে steadfast key দিন।"});
   const get=async(p:string)=>{const r=await fetch("https://portal.packzy.com/api/v1"+p,{headers:{"Api-Key":k.api_key,"Secret-Key":k.secret||""},signal:AbortSignal.timeout(10000)});if(!r.ok)throw new Error();return await r.json()};
   const list=(x:any):any[]=>Array.isArray(x)?x:x?.data?list(x.data):x?.payments||x?.consignments||x?.payment?.consignments||[];
   let n=0;for(const p of list(await get("/payments")).slice(0,30))for(const c of list(await get("/payments/"+(p.payment_id??p.id)))){await save(user.id,c);n++}
   return out({n});
  }
 if(b.action==="meta"){
   const k=await key("meta_ads");if(!k)return out({error:"Profile > API Key Vault-এ meta_ads token দিন।"});
   const id=String(b.id||"");if(!/^\d{5,25}$/.test(id))return out({error:"Campaign ID শুধু সংখ্যা হবে।"});
   const range=({all:"maximum",today:"today",yday:"yesterday","7":"last_7d","30":"last_30d"} as Record<string,string>)[b.range]||"maximum";
   const r=await fetch(`https://graph.facebook.com/${id}/insights?fields=campaign_name,account_currency,spend,reach,clicks,ctr,actions&date_preset=${range}`,{headers:{Authorization:"Bearer "+k.api_key},signal:AbortSignal.timeout(15000)});
   const j=await r.json();if(j.error)return out({error:"Meta: "+j.error.message});
   const d=j.data?.[0]||{},acts=d.actions||[];
   const buy=acts.find((a:any)=>a.action_type==="omni_purchase")||acts.find((a:any)=>a.action_type==="purchase");
   return out({name:d.campaign_name||"Campaign "+id,currency:d.account_currency||"",totals:{spend:+d.spend||0,reach:+d.reach||0,clicks:+d.clicks||0,ctr:+d.ctr||0,purchases:+(buy?.value||0)}});
  }
  return out({error:"অজানা অনুরোধ"});
 }catch{return out({error:"সার্ভার থেকে ডাটা আনা যায়নি। Key ঠিক আছে কিনা দেখুন।"})}
});
