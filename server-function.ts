import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type"};
const out=(b:unknown)=>new Response(JSON.stringify(b),{headers:{...cors,"Content-Type":"application/json"}});
Deno.serve(async(req)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 try{
  const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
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
   const rx=await key("redx");if(rx){any=true;const h={headers:{"API-ACCESS-TOKEN":"Bearer "+rx.api_key}};await track(async c=>(await json("https://openapi.redx.com.bd/v1.0.0-beta/parcel/info/"+c,h)).parcel?.status)}
   const pt=await key("pathao");if(pt){any=true;try{const x=JSON.parse(pt.secret||"{}"),base="https://api-hermes.pathao.com/aladdin/api/v1";
     const t=await json(base+"/issue-token",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({client_id:pt.api_key,client_secret:x.cs,grant_type:"password",username:x.u,password:x.p})});
     const h={headers:{Authorization:"Bearer "+t.access_token}};await track(async c=>(await json(base+"/orders/"+c+"/info",h)).data?.order_status)}catch{errors.push("Pathao")}}
   if(!any)return out({error:"Profile > API Key Vault-এ কুরিয়ারের key দিন।"});
   return out({wallet,status,errors});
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
