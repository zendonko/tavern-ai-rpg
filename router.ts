// Direct providers are opt-in. Keys are attached only to their fixed HTTPS origins.
const directProviders=()=>[
 {service:'gemini',url:'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',key:process.env.GEMINI_API_KEY,model:process.env.GEMINI_MODEL||'gemini-3.1-flash-lite'},
 {service:'groq',url:'https://api.groq.com/openai/v1/chat/completions',key:process.env.GROQ_API_KEY,model:process.env.GROQ_MODEL||'openai/gpt-oss-120b'}
].filter(p=>p.key?.trim())
const free=/^[\w.~_-]+\/[\w.~-]+:free$/
const retry=(code:number)=>[404,408,429].includes(code)||code>=500&&code<=599
export class Unavailable extends Error{}
export function router(fetcher:typeof fetch,config=process.env.OPENROUTER_FALLBACKS||''){
 const direct=directProviders()
 const backups=[...new Set(config.split(',').map(s=>s.trim()).filter(s=>free.test(s)))].slice(0,2)
 const until=new Map<string,number>()
 return (stage:string,reserve:()=>void):typeof fetch=>async(url,opts)=>{
  const original=JSON.parse(String(opts?.body))
  const primary=original.model
  if((!backups.length&&!direct.length)||!free.test(primary))return fetcher(url,opts)
  const models=[...new Set([primary,...direct.map(p=>p.service),...backups])]
  const start=Date.now()
  let count=0
  for(let pass=0;pass<2;pass++){
   if(pass){
    const pause=Math.min(...models.map(m=>until.get(m)||0))-Date.now()
    if(pause>6500||Date.now()-start>43000||count>=4)break
    await new Promise(resolve=>setTimeout(resolve,Math.max(0,pause)+50))
   }
   for(const model of models){
   if(count>=Math.max(4,models.length))break
   if((until.get(model)||0)>Date.now())continue
   const left=59000-(Date.now()-start)
   if(left<1000||opts?.signal?.aborted)break
   if(count++)reserve()
   const provider=direct.find(p=>p.service===model)
   const body={...original,model,provider:{max_price:{prompt:0,completion:0,request:0}}}
   if(provider){
    delete body.provider
    delete body.reasoning
    body.model=provider.model
    if(model==='groq'){
     if(!provider.model.startsWith('openai/gpt-oss-'))body.response_format={type:'json_object'}
     if(provider.model.startsWith('openai/gpt-oss-')){
      body.reasoning_effort='low'
      body.reasoning_format='hidden'
     }
    }
   }else if(model!==primary){
    body.max_tokens=6000
    body.reasoning={effort:'low'}
   }
   const timeout=AbortSignal.timeout(Math.min(left,direct.length?(count===1?14000:18000):count===1?29000:21000))
   const signal=opts?.signal?AbortSignal.any([opts.signal,timeout]):timeout
   const log=(event:string,status:number,delay=0)=>console.info(JSON.stringify({service:provider?.service||'openrouter',stage,model:body.model,event,status,delay}))
   try{
    const r=await fetcher(provider?.url||url,{...opts,signal,body:JSON.stringify(body),redirect:'error',
     ...(provider?{headers:{Authorization:'Bearer '+provider.key,'Content-Type':'application/json'}}:{})})
    let status=r.status
    if(!r.ok&&!retry(status)&&!provider&&(!direct.length||![401,402,403].includes(status)))return r
    if(r.ok){
     const reader=r.body!.getReader(),chunks:Uint8Array[]=[];let size=0
     for(;;){
      const {done,value}=await reader.read()
      if(done)break
      if((size+=value.length)>65536){await reader.cancel();return new Response(null,{status:413})}
      chunks.push(value)
     }
     const bytes=Buffer.concat(chunks)
     let embedded=0
     try{
      const data=JSON.parse(bytes.toString())
      embedded=Number(data.error?.code)
      if(provider&&!embedded){
       const parsed=JSON.parse(data.choices[0].message.content)
       if(!parsed||!(stage==='story'?parsed.story:stage==='plan'?Array.isArray(parsed.checks):stage==='training'?Array.isArray(parsed.ideas):parsed.name))embedded=502
      }
     }catch{embedded=502}
     if(!retry(embedded)&&!(provider&&embedded)){
      if(model!==primary)log('fallback_ok',status)
      return new Response(bytes,{status,headers:{'X-RPG-Provider':provider?.service||'openrouter'}})
     }
     status=embedded
    }else await r.body?.cancel()
    const after=r.headers.get('retry-after')||''
    const seconds=Number(after)||(Date.parse(after)-Date.now())/1000
    const delay=status===404?600:Math.min(3600,Math.max(5,Math.ceil(seconds||60)))
    until.set(model,Date.now()+delay*1000)
    log('unavailable',status,delay)
   }catch{
    until.set(model,Date.now()+30000)
    log('network_or_timeout',0,30)
   }
  }
  }
  throw new Unavailable('Бесплатные модели временно недоступны. Повторите попытку позже.')
 }
}
