import {campaign as campaignConfig} from './campaign.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import {io,type Socket} from 'socket.io-client'
import {run} from './server.js'
import {fresh,resolveRules,mock,heroes} from './game.js'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {once} from 'node:events'
delete process.env.GEMINI_API_KEY
delete process.env.GROQ_API_KEY
process.env.AI_MODE='mock'
test('Валидация, урон, лечение, оба финала',()=>{
 for(const kind of ['бой','действие']){
 const g=fresh(campaignConfig.parse({rules:'Фэнтези'})),p={id:0,hp:16,nick:'Я',action:'ищу',kind:'действие',items:['Живица']}
 g.players.push(p)
 assert.throws(()=>resolveRules(g,{...mock(g),checks:[{id:1,dc:9,stat:0}]}))
 resolveRules(g,mock(g),()=>1);assert.equal(p.hp,15)
 p.kind='зелье';const a=mock(g);a.npc={id:'туман',intent:'ждать',target:null};resolveRules(g,a);assert.equal(p.hp,16);assert.equal(p.items.length,0)
 p.kind='действие'
 for(let i=0;i<7;i++)resolveRules(g,mock(g),n=>n)
 assert.equal(g.stage,7);p.kind=kind
 for(let i=0;i<4&&g.stage===7;i++)resolveRules(g,mock(g),n=>n)
 assert.equal(g.stage,kind==='бой'?9:8)
 }
})
const cmd=(s:Socket,type:string,data={})=>s.timeout(5000).emitWithAck('command',{type,...data})
test('Пять игроков, гонка за героя, права, сбои API, журнал и перезапуск',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'tavern-')),file=join(dir,'test.sqlite')
 let calls=0,plans=0,stories=0,force=false
 const fake:typeof fetch=async(url,o)=>{
 calls++;const b=JSON.parse(String(o!.body))
 assert(!JSON.stringify(b).includes('PRIVATE_NICK'))
 if(calls===1)return new Response('',{status:401})
 assert(b.messages[0].content.includes('PRIVATE_SECRET'));assert(!b.messages[1].content.includes('PRIVATE_SECRET'));const data=JSON.parse(b.messages[1].content)
 if(data.result){stories++;if(force||stories===1)throw Error()}
 else plans++
 return Response.json({choices:[{message:{content:JSON.stringify(data.result?{story:'Рассказ'}:{checks:data.required.map((id:number)=>({id,dc:12,stat:1})),npc:{id:'угроза',intent:'удар',target:0}})}}]})
 }
 let server=run(file,fake),sockets:Socket[]=[]
 t.after(async()=>{sockets.forEach(s=>s.disconnect());await server.close();rmSync(dir,{recursive:true});process.env.AI_MODE='mock'})
 async function start(){server.http.listen(0,'127.0.0.1');await once(server.http,'listening')}
 await start()
 const url=()=> 'http://127.0.0.1:'+(server.http.address() as any).port
 async function session(recovery?:string){
  const res=await fetch(url()+'/session',{method:'POST',headers:{'X-Tavern':'1','Content-Type':'application/json','X-Forwarded-Proto':'https'},body:JSON.stringify({recovery})})
  if(!res.ok)return {cookie:'',recovery:''}
  const header=res.headers.get('set-cookie')!
  assert.match(header,/HttpOnly.*Secure/)
  return {cookie:header.split(';')[0],recovery:(await res.json() as any).recovery}
 }
 async function connect(cookie:string,room='',missing=false){
  const s=io(url(),{auth:room?{room}:{},extraHeaders:{Cookie:cookie},transports:['websocket'],forceNew:true,reconnection:false}) as Socket&{view:any,list:any[]}
  sockets.push(s);s.on('state',v=>s.view=v);s.on('lobby',v=>s.list=v.list)
  await new Promise<void>((ok,no)=>{
   const timer=setTimeout(()=>no(Error('socket timeout')),3000)
   s.once(missing?'missing':room?'state':'lobby',()=>{clearTimeout(timer);ok()})
  })
  return s
 }
 const visitor=(await session()).cookie
 const firstVisitor=await connect(visitor)
 const own=await cmd(firstVisitor,'create')
 assert.match(own.code,/^[ACDEFGHJKMNPQRTUVWXY34679]{8}$/)
 assert((await connect(visitor,own.room)).view.host)
 const admin=(await session()).cookie
 assert.equal((await connect(admin)).list.length,0)
 await connect(admin,own.room,true)
 const campaign={rules:'Строгий реализм',freedom:'Строго',full:false,custom:true,title:'Фонари',opening:'Каждую ночь пропадает фонарь',setting:'Паропанк',tone:'Тревожный',tropes:['Артефакт'],bans:'Без пауков',secrets:'PRIVATE_SECRET'}
 const {room,code,recovery}=await cmd(await connect(admin),'create',{campaign})
 assert.match(code,/^[ACDEFGHJKMNPQRTUVWXY34679]{8}$/)
 assert(recovery)
 assert.notEqual(own.code,code)
 const guest=await connect(visitor,code)
 assert(guest.view.guest&&!guest.view.host)
 assert((await cmd(guest,'manage',{op:'reset'})).error)
 assert.deepEqual((await connect(visitor)).list.map(x=>x.room),[own.room])
 let host=await connect(admin,room)
 const keys=await Promise.all(heroes.slice(0,5).map(async()=>(await session()).cookie))
 const team=await Promise.all(keys.map(k=>connect(k,code)))
 const race=await Promise.all(team.slice(0,2).map(s=>cmd(s,'join',{id:0,nick:'PRIVATE_NICK'})))
 assert.equal(race.filter(r=>r.recovery).length,1)
 if(race[1].recovery){[keys[0],keys[1]]=[keys[1],keys[0]];[team[0],team[1]]=[team[1],team[0]]}
 const personal=race.find(r=>r.recovery).recovery
 for(let i=1;i<5;i++)assert((await cmd(team[i],'join',{id:i,nick:'PRIVATE_NICK'+i})).recovery)
 const outsider=(await session()).cookie
 assert.equal((await connect(outsider)).list.length,0)
 const unknown=await connect(outsider,code)
 assert((await cmd(unknown,'join',{id:0,nick:'PRIVATE_NICK'})).error)
 assert(!unknown.view.me&&!unknown.view.host&&!unknown.view.log)
 await connect(outsider,room,true)
 const act={round:1,action:'ищу',kind:'действие'}
 assert((await cmd(unknown,'act',act)).error)
 assert((await cmd(team[1],'resolve',{round:1})).error)
 assert((await cmd(team[1],'manage',{op:'reset'})).error)
 for(const s of team.slice(0,3))await cmd(s,'act',act)
 await cmd(team[0],'act',{...act,action:'прыгаю'})
 const restart=async()=>{
  sockets.forEach(s=>s.disconnect());await server.close();server=run(file,fake);await start()
 }
 await restart()
 host=await connect(admin,room)
 assert.deepEqual(host.view.campaign,campaign);assert.equal(host.view.code,code)
 for(const [i,k] of keys.entries()){
  const l=await connect(k);assert.equal(l.list.length,1);assert.equal(l.list[0].title,campaign.title)
  team[i]=await connect(k,l.list[0].room)
  const v=team[i].view
  assert.equal(v.me,i);assert.equal(v.players.find((p:any)=>p.id===i).action,i===0?'прыгаю':i<3?'ищу':'')
  assert(!JSON.stringify(v).includes('PRIVATE_SECRET'));assert(!v.code)
  assert.equal(v.players.filter((p:any)=>p.ready).length,3)
 }
 await cmd(host,'manage',{op:'close'});await connect(outsider,code,true)
 await cmd(host,'manage',{op:'rotate'});await cmd(host,'manage',{op:'open'})
 await connect(outsider,code,true)
 const next=host.view.code;assert.notEqual(code,next)
 assert((await connect(outsider,next)).view.guest)
 for(const s of team.slice(3))await cmd(s,'act',act)
 assert.equal(team[1].view.players[0].action,undefined)
 process.env.AI_MODE='api';process.env.OPENROUTER_API_KEY='fake';process.env.OPENROUTER_MODEL='test/fake'
 assert.match((await cmd(host,'resolve',{round:1})).error,/401/)
 assert.equal(host.view.players.filter((p:any)=>p.ready).length,5)
 const pair=await Promise.all([1,2].map(()=>cmd(host,'resolve',{round:1})))
 assert.equal(pair.filter(x=>x.error).length,1)
 await new Promise(r=>setTimeout(r,80))
 assert.equal(plans,1);assert.equal(stories,2)
 const log=host.view.log;assert.equal(log.length,1);assert.equal(log[0].story,'Рассказ');assert.equal(log[0].results.filter((x:string)=>x.includes('d20')).length,5)
 for(const s of team)assert.deepEqual(s.view.log,log)
 await cmd(team[0],'act',{...act,round:2})
 await restart()
 const restored=await session(personal)
 assert(restored.recovery&&restored.recovery!==personal);assert.equal((await session(personal)).cookie,'')
 const back=await connect(restored.cookie,room)
 assert.equal(back.view.me,0);assert.deepEqual(back.view.log,log);assert.equal(back.view.players[0].action,'ищу')
 assert(!back.view.host)
 host=await connect(admin,room)
 force=true;await cmd(host,'resolve',{round:2});await new Promise(r=>setTimeout(r,50))
 assert.equal(plans,2);assert.match(host.view.log[1].story,/зафиксирован/)
 process.env.AI_MODE='mock'
 await cmd(back,'act',{...act,round:3});await cmd(host,'resolve',{round:3})
 await new Promise(r=>setTimeout(r,50));assert.equal(back.view.round,4)
 await cmd(host,'manage',{op:'reset'})
 const reset=(await connect(admin,room)).view
 assert.equal(reset.code,next);assert.equal(reset.round,1);assert.equal(reset.players.length,0);assert.equal(reset.log.length,0);assert.deepEqual(reset.campaign,campaign)
 const created=await cmd(await connect(admin),'create',{campaign:{custom:true,setting:'Современная Россия',opening:'Заклинило турникет.'}})
 const org=await connect(admin,created.room),one=await connect(keys[1],created.code),two=await connect(keys[2],created.code)
 assert.equal(org.view.world.rules,'Строгий реализм');assert.equal(org.view.world.freedom,'Строго')
 assert.equal(org.view.world.full,false)
 await cmd(one,'join',{id:1,nick:'Иван'});await cmd(two,'join',{id:4,nick:'Анна'})
 const enchant={...act,action:'Зачаровываю турникет. Теперь турникет реагирует на приветствия.'}
 assert.match((await cmd(one,'act',enchant)).error,/Замените/)
 assert(!one.view.players[0].ready)
 assert((await cmd(two,'world',{enabled:true,round:1})).error)
 await cmd(one,'act',{...act,action:'Чиню турникет'})
 await cmd(org,'world',{enabled:true,round:1})
 assert.equal(org.view.world.full,false);assert.equal(org.view.world.next,true)
 assert((await cmd(one,'act',enchant)).error)
 assert.equal(one.view.players[0].action,'Чиню турникет')
 await cmd(org,'resolve',{round:1})
 await new Promise(r=>setTimeout(r,60))
 assert.equal(two.view.world.full,true)
 assert.match(two.view.log[0].results.join(' '),/Ремонт.*включена/)
 assert(!(await cmd(one,'act',{...enchant,round:2})).error)
 await cmd(org,'resolve',{round:2});await restart()
 for(const k of [admin,keys[1],keys[2]]){
  const v=(await connect(k,created.room)).view
  assert(v.world.full);assert.match(v.log[1].actions[0],/Зачаровываю/)
  assert.match(v.facts[0],/турникет/);assert.match(v.log[1].results.join(' '),/без броска/)
 }
})
import {master} from './master.js'
test('Muse: недопустимый NPC → повтор до бросков, безопасный журнал',async()=>{
 process.env.AI_MODE='api'
 process.env.OPENROUTER_MODEL='meta/muse-ember-1.1:free'
 process.env.OPENROUTER_API_KEY='fake-secret'
 const g=fresh(),logs:string[]=[]
 g.players.push({id:3,hp:12,nick:'test',action:'PRIVATE_ACTION',kind:'действие',items:[]})
 const original=console.error
 console.error=(line)=>logs.push(line)
 try{
  const result=await master(g,()=>{},false,async(_,init)=>{
   const body=JSON.parse(String(init!.body))
   assert.equal(body.response_format.type,'json_schema')
   assert.deepEqual(body.response_format.json_schema.schema.properties.npc.properties.id.enum,['туман'])
   const npc=g.calls.length===1?{id:'Лута',intent:'отвечать',target:3}:{id:'туман',intent:'ждать',target:null}
   return Response.json({choices:[{message:{content:JSON.stringify({checks:[{id:3,stat:3,dc:12}],npc})}}]})
  })
  assert.equal(g.calls.length,2)
  assert.equal(g.pending,null)
  assert.equal(JSON.parse(logs[0]).event,'invalid_plan')
  assert.doesNotMatch(logs.join(),/PRIVATE_ACTION|fake-secret|Лута/)
  assert(typeof result!=='string')
  assert.equal(result.npc.id,'туман')
 }finally{console.error=original;process.env.AI_MODE='mock'}
})

import {DatabaseSync} from 'node:sqlite'
import {hash,token} from './access.js'
test('Перенос старых прав и запуск после записи урона до рассказа',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'saved-')),file=join(dir,'saved.sqlite')
 const db=new DatabaseSync(file),room=token(),owner=token(),player=token(),g=fresh()
 g.players.push({id:0,hp:16,action:'Вхожу',kind:'действие',items:['Живица'],nick:'Первый'})
 resolveRules(g,mock(g),()=>1)
 assert.equal(g.players[0].hp,15)
 const expected=g.pending!.results
 db.exec('CREATE TABLE rooms(id TEXT PRIMARY KEY,doc TEXT NOT NULL)')
 db.prepare('INSERT INTO rooms VALUES(?,?)').run(hash(room),JSON.stringify({owner:hash(owner),seats:{[hash(player)]:0},g}))
 db.close()
 process.env.AI_MODE='api';process.env.OPENROUTER_MODEL='test/fake';process.env.OPENROUTER_API_KEY='fake'
 const received:boolean[]=[]
 const server=run(file,async(_,init)=>{
  received.push(!!JSON.parse(JSON.parse(String(init?.body)).messages[1].content).result)
  return Response.json({choices:[{message:{content:JSON.stringify({story:'Снова в пути'})}}]})
 })
 server.http.listen(0,'127.0.0.1');await once(server.http,'listening')
 const url='http://127.0.0.1:'+(server.http.address() as any).port
 const res=await fetch(url+'/session',{method:'POST',headers:{'X-Tavern':'1'}})
 const s=io(url,{extraHeaders:{Cookie:res.headers.get('set-cookie')!.split(';')[0]},auth:{room,owner,player},transports:['websocket']})
 t.after(async()=>{s.disconnect();await server.close();rmSync(dir,{recursive:true});process.env.AI_MODE='mock'})
 const state=()=>new Promise<any>(ok=>s.once('state',ok))
 const v=await state()
 assert(v.host&&v.me===0&&v.pending);assert.equal(v.players[0].rank.xp,6)
 const finished=new Promise<any>(ok=>s.on('state',v=>{if(v.round===2)ok(v)}))
 await cmd(s,'resolve',{round:1})
 const after=await finished
 assert.equal(after.players[0].rank.xp,6);assert.deepEqual(received,[true]);assert.equal(after.players[0].hp,15);assert.deepEqual(after.log[0].results,expected)
 assert((await cmd(s,'resolve',{round:1})).error)
})
import {roster,problem,worldGuide} from './world.js'
test('Россия: дерзкая импровизация не даёт магию, артефакт активируется только по триггеру',()=>{
 const g=fresh(campaignConfig.parse({setting:'Современная Россия',freedom:'Похуй, импровизируй'}))
 const p={id:3,hp:12,action:'Беру интервью у автомата по продаже кофе',kind:'действие',items:['Диктофон'],nick:'Первый'}
 g.players.push(p)
 assert.equal(roster(g)[3].skill,'Поиск информации')
 assert.match(worldGuide(g),/абсурд.*Никакой магии/)
 assert(!problem(g,3,p.action));assert(problem(g,3,'Кастую файрбол'));assert(problem(g,3,'Пытаюсь зачаровать турникет'))
 const invalid=mock(g);invalid.checks[0].fact='Теперь есть магия'
 assert.throws(()=>resolveRules(g,invalid));assert.equal(g.progress,0)
 resolveRules(g,mock(g),()=>20);assert(!g.anomaly);assert.match(g.pending!.results[0],/информации/)
 g.campaign.rules='Редкие аномалии';g.campaign.freedom='Строго'
 p.action='Осматриваю дверь';resolveRules(g,mock(g),()=>20);assert.equal(g.facts.length,0)
 p.action='Ищу старый жетон';resolveRules(g,mock(g),()=>20);assert(p.items.includes('Старый жетон'));assert(!g.anomaly)
 p.action='Прикладываю жетон к двери';resolveRules(g,mock(g),()=>{throw Error('без броска')})
 assert(g.anomaly);assert.equal(g.facts.length,1);assert(problem(g,3,'Кастую огненный шар'))
 resolveRules(g,mock(g),()=>20);assert.equal(g.facts.length,1)
 g.campaign.rules='Фэнтези';assert(!problem(g,2,'Кастую файрбол'));assert(problem(g,3,'Кастую файрбол'))
})
test('Свободное предложение не гарантирует факт, не меняет чужого героя и не списывает цену',()=>{
 const g=fresh(campaignConfig.parse({full:true}));g.players.push({id:0,hp:16,action:'Предлагаю портал',kind:'действие',items:['Трос'],nick:'Первый'})
 const a=mock(g);a.npc={id:'туман',intent:'ждать',target:null}
 const c=a.checks[0];c.fact='У всех +100 HP';assert.throws(()=>resolveRules(g,a))
 c.fact='В окнах открываются порталы';c.outcome='price';resolveRules(g,a,()=>{throw Error()})
 assert.equal(g.facts.length,0);assert.equal(g.stage,0);assert.equal(g.players[0].hp,16)
 c.outcome='roll';resolveRules(g,a,()=>1);assert.equal(g.facts.length,0)
 resolveRules(g,a,()=>20);assert.deepEqual(g.facts,[c.fact])
})
import {template,profile} from './character.js'
test('Анкета, права, библиотека и навыки на обоих этапах ИИ',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'hero-')),file=join(dir,'test.sqlite')
 const bio={...template('Дежурил на Заречной с Петровичем'),name:'Михаил Лапин',secret:'PRIVATE_HERO',skills:['Электрика','Ремонт']}
 assert(!profile.safeParse({...bio,bonus:[4,4,4,4]}).success)
 let calls=0
 process.env.AI_MODE='api';process.env.OPENROUTER_MODEL='nvidia/nemotron-3.5-super-vl:free';process.env.OPENROUTER_API_KEY='fake'
 const fake:typeof fetch=async(_,options)=>{
  const b=JSON.parse(String(options!.body))
  assert.equal(b.provider.max_price.prompt,0)
  const data=JSON.parse(b.messages[1].content)
  calls++
  if(data.idea)assert(!JSON.stringify(b).includes('PRIVATE_GM'))
  else{
   assert.deepEqual(data.team[0].profile,bio)
   assert(!JSON.stringify(b).includes('PRIVATE_NICK'))
   if(data.result)assert.match(data.result.results.join(' '),/Электрика \(\+2\)/)
  }
  const reply=data.idea?bio:data.result?{story:'Вспомнив Петровича с Заречной, Михаил берётся за щит.'}:{checks:[{id:8,stat:2,dc:11,skillIndex:0}],npc:{id:'угроза',intent:'ждать',target:null}}
  return Response.json({choices:[{message:{content:JSON.stringify(reply)}}]})
 }
 const clients:Socket[]=[]
 let game=run(file,fake)
 t.after(async()=>{clients.forEach(s=>s.disconnect());await game.close();rmSync(dir,{recursive:true});process.env.AI_MODE='mock'})
 async function start(){game.http.listen(0,'127.0.0.1');await once(game.http,'listening')}
 await start()
 const url=()=> 'http://127.0.0.1:'+(game.http.address() as any).port
 const cookie=async()=> (await fetch(url()+'/session',{method:'POST',headers:{'X-Tavern':'1'}})).headers.get('set-cookie')!.split(';')[0]
 async function open(key:string,room?:string){
  const s=io(url(),{transports:['websocket'],forceNew:true,reconnection:false,auth:{room},extraHeaders:{Cookie:key}}) as Socket&{view:any}
  clients.push(s);s.on('state',v=>s.view=v);await new Promise<void>(ok=>s.once(room?'state':'lobby',()=>ok()))
  return s
 }
 const admin=await cookie(),key=await cookie()
 const r=await cmd(await open(admin),'create',{campaign:{custom:true,secrets:'PRIVATE_GM'}})
 const org=await open(admin,r.room),p=await open(key,r.code)
 const draft=await cmd(p,'generate',{idea:'Электрик из метро'})
 assert.deepEqual(draft.profile,bio)
 const extended={...bio,name:'Артём',skills:['Наблюдательность','Исследование следов на мокрой каменистой почве','А'.repeat(160)],gear:['Блокнот','Измерительная рейка длиной 1,5 метра (деления, рукоять)','Часы']}
 assert(!(await cmd(p,'saveHero',{profile:extended})).error)
 assert.deepEqual((await cmd(p,'library')).profiles[0],extended)
 assert(!profile.safeParse({...extended,gear:['А'.repeat(161)]}).success)
 assert(!profile.safeParse({...extended,skills:['Раз','раз']}).success)
 assert(!profile.safeParse({...extended,skills:['Раз','Два','Три','Четыре']}).success)
 await cmd(p,'saveHero',draft)
 assert.deepEqual((await cmd(org,'library')).profiles,[])
 assert((await cmd(p,'custom',{nick:'X',profile:{...bio,bonus:[4,4,4,4]}})).error)
 await cmd(p,'custom',{nick:'PRIVATE_NICK',profile:bio})
 assert.equal(p.view.me,8)
 assert.equal(p.view.players[0].profile.secret,bio.secret)
 await cmd(p,'act',{action:'Проверяю контакты',kind:'действие',round:1})
 await cmd(org,'resolve',{round:1})
 assert.equal(calls,3)
 assert(!JSON.stringify(org.view).includes(bio.secret))
 assert.match(org.view.log[0].story,/Петровича/)
 clients.forEach(s=>s.disconnect());await game.close()
 game=run(file,fake);await start()
 const back=await open(key,r.room)
 assert.deepEqual(back.view.players[0].profile,bio)
 const other=await cmd(await open(admin),'create')
 const reuse=await open(key,other.code),saved=(await cmd(reuse,'library')).profiles.find((item:any)=>item.name===bio.name)
 assert.deepEqual(saved,bio)
 await cmd(reuse,'custom',{profile:saved,nick:'Друг'})
 assert.equal(reuse.view.log.length,0);assert.equal(reuse.view.players[0].hp,reuse.view.heroes[8].max)
})
import {router,Unavailable} from './router.js'
test('Лимит, таймаут, отказ и возврат на бесплатную модель',async()=>{
 const models:string[]=[]
 const opts={body:JSON.stringify({model:'main/chat:free',messages:[]})}
 let failed=true,count=0
 const route=router(async(_,o)=>{
  const b=JSON.parse(String(o!.body))
  assert.deepEqual(b.provider.max_price,{prompt:0,completion:0,request:0})
  models.push(b.model)
  if(b.model==='main/chat:free'&&failed)return new Response('',{status:429,headers:{'retry-after':'30'}})
  if(b.model==='second/chat:free')throw new Error('test network')
  return Response.json({choices:[{}]})
 },'other/paid,second/chat:free,third/chat:free')
 const send=route('plan',()=>count++)
 assert.equal((await send('test',opts)).status,200)
 assert.equal(count,2);failed=false
 assert.equal((await send('test',opts)).status,200)
 assert.deepEqual(models,['main/chat:free','second/chat:free','third/chat:free','third/chat:free'])
 for(const status of [401,402,403,400]){
  const rejected=router(async()=>new Response(null,{status}),'reserve/model:free')
  assert.equal((await rejected('plan',()=>assert.fail())('test',opts)).status,status)
 }
 const all=router(async()=>Response.json({error:{code:503}}),'reserve/model:free')
 await assert.rejects(all('plan',()=>{})('test',opts),Unavailable)
})
test('Фэнтези: биография электрика, резервный рассказ после 429 без новых бросков',async()=>{
 process.env.AI_MODE='api';process.env.OPENROUTER_MODEL='main/chat:free';process.env.OPENROUTER_API_KEY='fake'
 const g=fresh(campaignConfig.parse({rules:'Фэнтези',custom:true,setting:'Подземелья гномов'}))
 const p={id:8,hp:12,nick:'Первый',action:'Проверяю контакты',kind:'действие',items:['Мультиметр'],profile:{...template('Работал на Заречной с Петровичем'),skills:['Электрика','Ремонт']}}
 g.players.push(p)
 assert.equal(problem(g,8,p.action),'');assert(problem(g,8,'Кастую файрбол'))
 let n=0
 resolveRules(g,mock(g),()=>{n++;return 17})
 const before=JSON.stringify(g.pending)
 const send=router(async(_,o)=>{
  const b=JSON.parse(String(o!.body))
  assert(b.messages[0].content.includes('Фэнтези'))
  assert(b.messages[1].content.includes('Петровичем'))
  if(b.model==='main/chat:free')return new Response('',{status:429})
  return Response.json({choices:[{message:{content:JSON.stringify({story:'Гном осветил провода.'})}}]})
 },'second/chat:free')
 const result=await master(g,()=>{},true,send('story',()=>g.calls.push(Date.now())))
 assert.equal(result,'Гном осветил провода.');assert.equal(n,1);assert.equal(g.calls.length,2)
 assert.equal(JSON.stringify(g.pending),before);assert.match(before,/Электрика/)
 process.env.AI_MODE='mock'
})
test('Фэнтези: своя раса, класс, ограничения и перезарядка после сохранения',async t=>{
 const power={kind:'Заклинание',name:'Голос стекла',effect:'Слышу последнюю фразу, произнесённую возле окна.',limits:'Необходимо целое стекло.',cooldown:1}
 const sheet={race:'Лунный эльф',archetype:'Бард',powers:[power,{...power,kind:'Способность',name:'Скрытное движение',effect:'Иду бесшумно.'}]}
 const hero=profile.parse({...template('Архивариус'),fantasy:sheet})
 assert(!profile.safeParse({...hero,fantasy:{...sheet,powers:[power,power]}}).success)
 assert(!profile.safeParse({...hero,fantasy:{...sheet,powers:[{...power,cooldown:-1}]}}).success)
 const g=fresh(campaignConfig.parse({rules:'Фэнтези',custom:true}))
 g.players.push({id:8,hp:12,profile:hero,action:'Применяю заклинание «Голос стекла». Касаюсь окна.',kind:'действие',items:[],nick:'Певец'})
 const p=g.players[0]
 assert(!problem(g,8,p.action));assert(problem(g,8,'Кастую файрбол'))
 const denied=mock(g);denied.checks[0].blocked=true
 resolveRules(g,denied,()=>{throw Error('без броска')})
 assert.equal(p.readyAt,undefined);assert.equal(g.stage,0)
 g.pending=null
 process.env.AI_MODE='api';process.env.OPENROUTER_MODEL='test/fake';process.env.OPENROUTER_API_KEY='fake'
 t.after(()=>{process.env.AI_MODE='mock'})
 let calls=0
 const transport:typeof fetch=async(_,o)=>{
  const body=JSON.parse(String(o!.body)),data=JSON.parse(body.messages[1].content)
  assert.deepEqual(data.team[0].profile.fantasy,sheet)
  assert.deepEqual(data.team[0].selectedPower,power)
  assert(body.messages[0].content.includes('limits'))
  calls++
  const reply=data.result?{story:'Стекло отзывается шёпотом.'}:{checks:[{id:8,dc:10,stat:2,blocked:false}],npc:{id:'угроза',intent:'ждать',target:null}}
  return Response.json({choices:[{message:{content:JSON.stringify(reply)}}]})
 }
 const plan=await master(g,()=>{},false,transport);assert(typeof plan!=='string')
 resolveRules(g,plan,()=>20)
 await master(g,()=>{},true,transport)
 assert.equal(calls,2)
 const saved=JSON.parse(JSON.stringify(g));saved.round=2
 assert.match(problem(saved,8,p.action),/раунде 3/)
 assert(!problem(saved,8,'Применяю способность «Скрытное движение».'))
 saved.round=3;assert(!problem(saved,8,p.action))
})


import {status,upgrade,options} from './progression.js'
test('Опыт за главу, пропуск, ограничения, сохранение и применение заклинания',async()=>{
 const g=fresh(campaignConfig.parse({rules:'Фэнтези'}))
 const p={id:0,hp:16,action:'Ищу следы',kind:'действие',items:[],nick:'Лис'}
 g.players.push(p,{...p,id:1,action:''},{...p,id:2,action:''})
 const old=roster(g)[0].bonus[2]
 const a=mock(g);a.checks[0].xp=15;a.questXP=30
 assert.throws(()=>resolveRules(g,{...a,questXP:31}))
 assert.throws(()=>resolveRules(g,{...a,checks:[{...a.checks[0],xp:100}]}))
 g.goal=2
 resolveRules(g,a,()=>20)
 assert.equal(status(p).xp,15)
 g.pending=null;g.round++;p.action='';g.players[1].action='Осматриваю дверь'
 resolveRules(g,{...mock(g),questXP:30},()=>20)
 assert.equal(status(p).xp,45);assert.equal(status(g.players[1]).xp,42);assert.equal(status(g.players[2]).xp,0)
 assert.equal(upgrade(g,p,0,2),false)
 g.pending=null;g.round++;g.players[1].action=''
 assert(upgrade(g,p,0,2));assert(!upgrade(g,p,1,2))
 assert(!upgrade(g,p,0,'Свет памяти'));assert(!upgrade(g,p,1,'Бессмертие'))
 assert(upgrade(g,p,1,'Свет памяти'))
 const saved:typeof g=JSON.parse(JSON.stringify(g)),back=saved.players[0]
 assert.equal(roster(saved)[0].bonus[2],old+1);assert.equal(roster(saved)[0].bonus[2],old+1)
 assert.equal(heroes[0].bonus[2],old)
 assert.equal(status(back).powersLeft,0)
 back.action='Применяю заклинание «Свет памяти». Касаюсь стекла.'
 assert.equal(problem(saved,0,back.action),'')
 assert(problem(saved,2,back.action))
 const denied=mock(saved);denied.checks[0].blocked=true
 resolveRules(saved,denied,()=>{throw Error()})
 assert.equal(status(back).xp,45)
 resolveRules(saved,mock(saved),()=>20)
 assert.match(saved.pending!.results.join(' '),/Свет памяти \(\+2\)/)
 assert.match(problem(saved,0,back.action),/раунде/)
})
test('Реализм — только немагические улучшения',()=>{
 const g=fresh(campaignConfig.parse({setting:'Современная Россия'}))
 const p={id:0,hp:16,action:'Иду тихо',kind:'действие',items:[],nick:'А'}
 g.players.push(p);resolveRules(g,mock(g),()=>20);g.pending=null;p.action=''
 assert(options(g,p).every(x=>x.kind==='Способность'))
 assert(!upgrade(g,p,0,'Свет памяти'))
 assert(upgrade(g,p,0,'Скрытное движение'))
 p.action='Применяю способность «Скрытное движение». Под шум мотора иду вдоль забора.'
 assert(!problem(g,0,p.action))
 assert(problem(g,0,p.action+' Кастую файрбол'))
 resolveRules(g,mock(g),()=>20)
 assert.match(JSON.stringify(g.pending),/Скрытное движение \(\+2\)/)
})


import {suggest,trainingProblem} from './training.js'
test('Подсказки наставника учитывают только своего героя и не расходуют очко',async t=>{
 const prev={...process.env}
 t.after(()=>{process.env=prev})
 Object.assign(process.env,{AI_MODE:'api',OPENROUTER_MODEL:'test/free:free',OPENROUTER_API_KEY:'fake'})
 const g=fresh(campaignConfig.parse({rules:'Фэнтези',secrets:'PRIVATE_WORLD'}))
 const p={id:8,hp:12,action:'',kind:'действие',items:[],nick:'PRIVATE_NICK',profile:{...template('Жил у маяка'),secret:'PRIVATE_HERO',fantasy:{race:'Эльф',archetype:'Бард',powers:[]}},growth:{xp:35,boosts:[0,0,0,0],learned:[]}}
 g.players.push(p)
 g.log.push({round:1,actions:['Нашёл колокол','PRIVATE_OTHER'],actorIds:[8,2],results:[],story:''})
 const choice={name:'Звон маяка',kind:'Заклинание' as const,effect:'Показывает путь в тумане.',limits:'У воды',cooldown:2}
 const ideas=await suggest(g,p,async(_,init)=>{
  const raw=String(init!.body);assert(!raw.includes('PRIVATE_'))
  const body=JSON.parse(raw),ctx=JSON.parse(body.messages[1].content)
  assert.equal(body.provider.max_price.completion,0)
  assert.deepEqual(ctx.recentActions,['Нашёл колокол'])
  assert.deepEqual([ctx.race,ctx.archetype,ctx.past],['Эльф','Бард','Жил у маяка'])
  return Response.json({choices:[{message:{content:JSON.stringify({ideas:[choice,choice,{...choice,cooldown:22}]})}}]})
 })
 assert.equal(ideas.length,1);assert.equal(status(p).powersLeft,1)
 assert(upgrade(g,p,0,choice));assert(!upgrade(g,p,0,choice))
 assert(trainingProblem(g,p,choice))
 const real=fresh(campaignConfig.parse({setting:'Современная Россия'}))
 assert(trainingProblem(real,p,{...choice,name:'Лучи'}))
 assert(trainingProblem(real,p,{...choice,name:'Лучи',kind:'Способность',effect:'Телепортируюсь домой'}))
 assert.equal(trainingProblem(real,p,{...choice,name:'Ориентирование',kind:'Способность'}),'')
})

import {N,Z,S,initPath,defaultOrigin,checkOrigin,restriction,guide,encounter,mode} from './lore.js'
import {powersOf} from './progression.js'
import type {Player} from './game.js'
function realm(setting:string){
 const g=fresh(campaignConfig.parse({custom:true,setting,lore:'Строгий канон',rules:setting===Z?'Редкие аномалии':'Фэнтези'}))
 const p:Player={id:0,hp:16,action:'',kind:'действие',items:[],nick:'Лис'}
 g.players.push(p);initPath(g,p)
 return {g,p,x:p.path!}
}
test('Девять сочетаний канона, проверка клана, баланс чакры и миссии',()=>{
 for(const setting of [N,Z,S]){
  const {g}=realm(setting)
  for(const name of mode.options){
   g.campaign.lore=name
   assert(guide(g).includes(name));assert(guide(g).includes(setting))
   const o=defaultOrigin(g,1);o.values[0]='Особая территория'
   assert.equal(!!checkOrigin(g,o),name==='Строгий канон')
  }
 }
 const {g,p,x}=realm(N)
 assert(restriction(g,x.origin,{...x.arts[0],name:'Шаринган'}))
 p.action='Применяю заклинание «'+x.arts[0].name+'».'
 const deny=mock(g);deny.checks[0].blocked=true
 resolveRules(g,deny,()=>20);assert.equal(x.energy,6)
 resolveRules(g,mock(g),()=>20);assert.equal(x.energy,4);assert.equal(x.rep,1)
 assert.match(g.pending!.results.join(' '),/Миссия ранга D/)
 const saved=JSON.parse(JSON.stringify(g))
 assert.equal(saved.players[0].path.energy,4)
 g.round=5;x.energy=0;assert.match(problem(g,p.id,p.action),/энергии/)
 p.action='Осматриваю мост';resolveRules(g,mock(g),()=>20);assert.equal(x.energy,1)
})
test('Зона — детектор, сделка, патроны и выброс',()=>{
 const {g,p,x}=realm(Z)
 p.action='Применяю способность «Поиск детектором».'
 resolveRules(g,mock(g),()=>20)
 assert.equal(x.relics,1);assert(g.anomaly);assert(p.items.includes('Артефакт Зоны'))
 p.action='Применяю способность «Обмен у торговца».'
 g.round++;resolveRules(g,mock(g),()=>20)
 assert.equal(x.ammo,9);assert.equal(x.relics,0);assert(problem(g,p.id,p.action))
 g.round=4;assert.match(encounter(g),/Выброс/)
 p.action='Применяю способность «Прицельный выстрел».'
 resolveRules(g,mock(g),()=>20);assert.equal(x.ammo,8);assert.equal(x.dose,1)
 x.ammo=0;assert(problem(g,p.id,p.action))
 g.campaign.bans='выбросы';assert.equal(encounter(g),'')
})
test('Скайрим — расход маны, слова силы по порядку, единая перезарядка и ремесло',()=>{
 const {g,p,x}=realm(S)
 p.action='Применяю заклинание «'+x.arts[1].name+'».'
 resolveRules(g,mock(g),()=>20);assert.equal(x.energy,4)
 g.pending=null;g.round++;p.action='';p.growth!.xp=150
 assert(!upgrade(g,p,0,'Слово силы · Толчок'))
 assert(upgrade(g,p,0,'Слово силы · Сила'))
 p.action='Применяю способность «Слово силы · Сила».'
 resolveRules(g,mock(g),()=>20);assert(x.energy>=4)
 p.action='';g.round++;g.pending=null
 assert(upgrade(g,p,1,'Слово силы · Равновесие'))
 assert.match(problem(g,0,'Применяю способность «Слово силы · Равновесие».'),/раунде/)
 assert(upgrade(g,p,2,'Алхимия'))
 p.action='Применяю способность «Алхимия».'
 resolveRules(g,mock(g),()=>20);assert(p.items.includes('Живица'))
 assert.equal(powersOf(p).length,5)
})

import {generate as createDraft} from './character.js'
test('Контекст лора и происхождение в генераторе, плане, рассказе и обучении во всех девяти режимах',async t=>{
 const prev={...process.env}
 t.after(()=>{process.env=prev})
 Object.assign(process.env,{AI_MODE:'api',OPENROUTER_MODEL:'nvidia/nemotron-3.5-super-vl:free',OPENROUTER_API_KEY:'fake'})
 for(const setting of [N,Z,S])for(const lore of mode.options){
  const {g,p,x}=realm(setting)
  g.campaign.lore=lore
  const received:string[]=[]
  const verify:typeof fetch=async(_,init)=>{
   const body=JSON.parse(String(init!.body)),sys=body.messages[0].content,input=JSON.parse(body.messages[1].content)
   assert(sys.includes(guide(g)));assert(sys.includes(lore));assert(sys.includes(setting))
   assert.equal(body.provider.max_price.request,0)
   const kind=body.response_format.json_schema.name
   received.push(kind)
   assert.deepEqual(input.origin||input.path?.origin||input.team?.[0].path.origin,x.origin)
   const data=kind==='character'?template('Летописец'):kind==='training'?{ideas:[{kind:'Способность',name:'Узкий проход',effect:'Найти тайный лаз',limits:'Вблизи',cooldown:2,why:'Разведка'}]}:kind==='plan'?mock(g):{story:'Вдалеке зажёгся свет.'}
   return Response.json({choices:[{message:{content:JSON.stringify(data)}}]})
  }
  await createDraft('Герой',g,verify,x.origin)
  p.action='Ищу следы'
  const plan=await master(g,()=>{},false,verify);assert(typeof plan!=='string')
  resolveRules(g,plan,()=>20)
  await master(g,()=>{},true,verify);await suggest(g,p,verify)
  assert.deepEqual(received,['character','plan','story','training'])
 }
})

import {invite} from './access.js'
test('Коды приглашений выдаются автоматически и не повторяются',()=>{
 const db=new DatabaseSync(':memory:')
 db.exec('CREATE TABLE invites(code TEXT PRIMARY KEY)')
 const codes=new Set(Array.from({length:2000},()=>invite(db)))
 assert.equal(codes.size,2000)
 for(const code of codes)assert.match(code,/^[ACDEFGHJKMNPQRTUVWXY34679]{8}$/)
 db.close()
})
test('Лимит OpenRouter и ошибка Gemini переводят тот же запрос на Groq без передачи чужого ключа',async t=>{
 const prev={...process.env}
 t.after(()=>{process.env=prev})
 Object.assign(process.env,{GEMINI_API_KEY:'fake-google',GROQ_API_KEY:'fake-groq'})
 const calls:string[]=[]
 let retries=0
 const route=router(async(url,opts)=>{
  const host=new URL(String(url)).host,body=JSON.parse(String(opts!.body))
  calls.push(host)
  const headers=new Headers(opts?.headers)
  assert.equal(opts!.redirect,'error')
  assert.deepEqual(body.messages,[{role:'user',content:'Тест'}])
  if(host==='openrouter.ai'){
   assert.equal(headers.get('Authorization'),'Bearer fake-or')
   return new Response(null,{status:429})
  }
  assert(!body.provider)
  if(host==='generativelanguage.googleapis.com'){
   assert.equal(headers.get('Authorization'),'Bearer fake-google')
   return new Response(null,{status:503})
  }
  assert.equal(headers.get('Authorization'),'Bearer fake-groq')
  assert.equal(headers.get('x-private'),null)
  return Response.json({choices:[{message:{content:JSON.stringify({story:'Готово'})}}]})
 },'')
 const send=route('story',()=>retries++)
 const request={method:'POST',headers:{Authorization:'Bearer fake-or','x-private':'local'},body:JSON.stringify({model:'main/chat:free',messages:[{role:'user',content:'Тест'}]})}
 for(let i=0;i<2;i++)assert.equal((await send('https://openrouter.ai/api/v1/chat/completions',request)).headers.get('X-RPG-Provider'),'groq')
 assert.equal(retries,2)
 assert.deepEqual(calls,['openrouter.ai','generativelanguage.googleapis.com','api.groq.com','api.groq.com'])
})
