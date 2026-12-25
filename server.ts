import {initPath,spec,canon,profileIssue,origin,checkOrigin,encounter} from './lore.js'
import {growth,status,options,upgrade} from './progression.js'
import {router,Unavailable} from './router.js'
import {suggest,trainingProblem} from './training.js'
import {profile,generate,card,power} from './character.js'
import {roster,advance,problem,supply} from './world.js'
import express from 'express'
import {createServer} from 'node:http'
import {DatabaseSync} from 'node:sqlite'
import {mkdirSync,existsSync} from 'node:fs'
import {Server} from 'socket.io'
import {z} from 'zod'
import {fresh,heroes,stats,scenes,active,resolveRules,type Game} from './game.js'
import {master,Notice,fallback} from './master.js'
import {pathToFileURL} from 'node:url'
import {campaign,scene} from './campaign.js'
import {sessions,token,hash,invite} from './access.js'
const secret=z.string().regex(/^[a-f0-9]{64}$/)
const auth=z.strictObject({room:z.string().max(65).optional(),owner:secret.optional(),player:secret.optional()})
const request=z.discriminatedUnion('type',[
 z.strictObject({type:z.literal('upgrade'),round:z.int(),revision:z.int(),choice:z.union([z.int().min(0).max(3),z.string().max(48),power])}),
 z.strictObject({type:z.literal('suggest'),round:z.int()}),
 z.strictObject({type:z.literal('library')}),
 z.strictObject({type:z.literal('saveHero'),profile}),
 z.strictObject({type:z.literal('generate'),origin:origin.optional(),idea:z.string().trim().min(3).max(500)}),
 z.strictObject({type:z.literal('custom'),profile,nick:z.string().trim().min(1).max(24)}),
 z.strictObject({type:z.literal('create'),code:z.string().max(100).optional(),campaign:campaign.optional()}),
 z.strictObject({type:z.literal('world'),enabled:z.boolean(),round:z.int()}),
 z.strictObject({type:z.literal('rekey')}),
 z.strictObject({type:z.literal('manage'),op:z.enum(['close','open','rotate','reset'])}),
 z.strictObject({type:z.literal('join'),id:z.int().min(0).max(7),nick:z.string().trim().min(1).max(24)}),
 z.strictObject({type:z.literal('act'),round:z.int(),action:z.string().trim().min(1).max(360),kind:z.enum(['действие','бой','зелье'])}),
 z.strictObject({type:z.literal('resolve'),round:z.int()})])
type RecordRoom={owner:string,seats:Record<string,number>,g:Game,code:string,closed:boolean,updated:number,legacy?:boolean}
export function run(file:string,transport=fetch){
 const routeAI=router(transport)
 const db=new DatabaseSync(file)
 db.exec("PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; CREATE TABLE IF NOT EXISTS rooms(id TEXT PRIMARY KEY,doc TEXT NOT NULL); CREATE UNIQUE INDEX IF NOT EXISTS room_code ON rooms(json_extract(doc,'$.code'))")
 db.exec('CREATE TABLE IF NOT EXISTS characters(uid TEXT, name TEXT, doc TEXT NOT NULL, updated INTEGER, PRIMARY KEY(uid,name))')
 function remember(uid:string,p:ReturnType<typeof profile.parse>){
  const name=p.name.toLowerCase()
  if(!db.prepare('SELECT 1 FROM characters WHERE uid=? AND name=?').get(uid,name)&&Number(db.prepare('SELECT count(*) n FROM characters WHERE uid=?').get(uid)!.n)>=40)throw new Notice('В библиотеке уже 40 героев. Обновите существующего.')
  db.prepare('INSERT OR REPLACE INTO characters VALUES(?,?,?,?)').run(uid,name,JSON.stringify(p),Date.now())
 }
 const read=(id:string)=>{const row=db.prepare('SELECT doc FROM rooms WHERE id=?').get(id);if(!row)return null
  const room=JSON.parse(String(row.doc)) as RecordRoom
  if(room.g.campaign&&spec(room.g))for(const p of room.g.players)if(!p.path){
   initPath(room.g,p)
   if(p.readyAt)p.readyAt=[...Array(p.path!.arts.length).fill(0),...p.readyAt]
  }
  return room
 }
 const app=express(),http=createServer(app),locks=new Set<string>()
 app.disable('x-powered-by')
 app.use((_q,r,next)=>{r.set({'Content-Security-Policy':"default-src 'self'; connect-src 'self' ws: wss:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'",'Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'});next()})
 app.use(express.static('public',{maxAge:0}))
 const limits=new Map<string,number[]>()
 function quota(key:string,n:number){
  const now=Date.now(),a=(limits.get(key)||[]).filter(t=>t>now-60000)
  if(a.length>=n)return false
  limits.set(key,[...a,now]);return true
 }
 const sweep=setInterval(()=>{for(const [k,a] of limits)if(a.at(-1)!<Date.now()-60000)limits.delete(k)},60000);sweep.unref()
 const io=new Server(http,{maxHttpBufferSize:16384,transports:['websocket'],allowRequest:(req,done)=>{
  const origin=req.headers.origin
  done(null,(!origin||origin==='http://'+req.headers.host||origin==='https://'+req.headers.host)&&quota('conn'+req.socket.remoteAddress,160))
 }})
 const {user,issue,first}=sessions(db,app,io,quota)
 function store(id:string,r:RecordRoom){
  r.updated=Date.now()
  db.prepare('UPDATE rooms SET doc=? WHERE id=?').run(JSON.stringify(r),id)
 }
 for(const row of db.prepare("SELECT id FROM rooms WHERE json_extract(doc,'$.code') IS NULL").all()){
  const id=String(row.id),r=read(id)!
  r.g.campaign=campaign.parse({});r.g.current=''
  r.code=invite(db);r.closed=false;r.legacy=true
  r.owner='legacy:'+r.owner
  r.seats=Object.fromEntries(Object.entries(r.seats).map(([k,v])=>['legacy:'+k,v]))
  store(id,r)
 }
 for(const row of db.prepare("SELECT id FROM rooms WHERE json_extract(doc,'$.g.campaign.rules') IS NULL").all()){
  const id=String(row.id),r=read(id)!,g=r.g
  g.campaign=campaign.parse({...g.campaign,rules:g.players.length||g.log.length?'Фэнтези':'Строгий реализм'})
  g.nextFull=null;g.anomaly=false;g.facts=[]
  store(id,r)
 }
 io.on('connection',s=>{
  const parsed=auth.safeParse(s.handshake.auth),uid=user(s.request)
  if(!parsed.success||!uid){s.emit('missing','Обновите страницу для входа.');return}
  s.join('u:'+uid)
  const a=parsed.data,route=a.room||'',byCode=route.length===8,old=/^[a-f0-9]{64}$/.test(route)
  const ip=s.handshake.address
  let id='',migrated=false
  if(route){
   if(byCode||old){
    if(!quota('lookup'+ip,90)||!quota('try'+uid,15)){s.emit('missing','Слишком много попыток. Подождите минуту.');return}
    id=old?hash(route):String(db.prepare("SELECT id FROM rooms WHERE json_extract(doc,'$.code')=?").get(route.toUpperCase())?.id||'')
   }else if(/^@[a-f0-9]{64}$/.test(route))id=route.slice(1)
   if(!id){s.emit('missing','Код недействителен или вход закрыт.');return}
  }
  const member=(r:RecordRoom)=>r.owner===uid||r.seats[uid]!==undefined
  const allowed=(r:RecordRoom)=>member(r)||(!r.closed&&(byCode?r.code===route.toUpperCase():old&&!!r.legacy))
  const view=(r:RecordRoom)=>{
   if(!allowed(r)){s.emit('missing','Вход закрыт или приглашение изменилось.');s.leave(id);return}
   const g=r.g,me=r.seats[uid],host=r.owner===uid
   const base={ai:process.env.AI_MODE==='api',heroes:roster(g).slice(0,member(r)?16:8),world:{event:encounter(g),spec:spec(g),lore:spec(g)?canon(g):undefined,setting:g.campaign.setting,rules:g.campaign.rules,freedom:g.campaign.freedom,full:g.campaign.full,next:g.nextFull},kit:supply(g),stats,host,me,title:g.campaign.title,busy:locks.has(id),stage:g.stage,round:g.round}
   if(!member(r)){
    s.emit('state',{...base,guest:true,players:g.players.map(({id})=>({id,nick:'место занято'}))});return
   }
   s.emit('state',{...base,room:'@'+id,custom:g.campaign.custom,facts:g.facts,...(host?{code:r.code,closed:r.closed,campaign:g.campaign}:{}),
    mode:process.env.AI_MODE==='api'?'ИИ-мастер':'Локальный мастер',scene:scene(g),npc:{Иста:g.npc.Иста},goal:g.goal,progress:g.progress,
    players:g.players.map(p=>{
     const {id,nick,hp,items,action,kind,profile,readyAt}=p,rank=status(p)
     return {id,nick,hp,items,level:rank.level,ready:!!action,...(id===me?{action,kind,profile,path:p.path,readyAt,rank,growth:growth(p),options:rank.powersLeft?options(g,p):[]}:{})}
    }),log:g.log.slice(-60),pending:g.pending,busy:locks.has(id)})
  }
  if(!id){
   const list=db.prepare('SELECT id,doc FROM rooms').all().flatMap(row=>{
    const r=JSON.parse(String(row.doc)) as RecordRoom
    return member(r)?[{room:'@'+row.id,title:r.g.campaign.title,updated:r.updated,hero:roster(r.g)[r.seats[uid]]?.name,host:r.owner===uid}]:[]
   }).sort((a,b)=>b.updated-a.updated)
   s.emit('lobby',{needed:!!process.env.CREATE_CODE,list})
  }else{
   const r=read(id)
   if(r&&old&&!locks.has(id)){
    if(a.owner&&r.owner==='legacy:'+hash(a.owner)){r.owner=uid;migrated=true}
    const k='legacy:'+hash(a.player||'')
    if(a.player&&r.seats[k]!==undefined&&r.seats[uid]===undefined){r.seats[uid]=r.seats[k];delete r.seats[k];migrated=true}
    if(migrated){store(id,r);s.emit('migrated',{recovery:first(uid)})}
   }
   if(!r||!allowed(r)){s.emit('missing','Код недействителен или вход закрыт.');return}
   s.data.view=view;s.join(id);view(r)
  }
  const update=(r:RecordRoom)=>{for(const sid of io.sockets.adapter.rooms.get(id)||[])io.sockets.sockets.get(sid)?.data.view(r)}
  s.on('command',async(raw,ack)=>{
   if(typeof ack!=='function')return
   try{
    if(user(s.request)!==uid)throw new Notice('Сессия истекла.')
    if(!quota('msg'+s.id,45)||!quota('ip'+ip,400))throw new Notice('Слишком часто. Подождите минуту.')
    const q=request.parse(raw)
    if(q.type==='library')return ack({profiles:db.prepare('SELECT doc FROM characters WHERE uid=? ORDER BY updated DESC').all(uid).map(row=>JSON.parse(String(row.doc)))})
    if(q.type==='saveHero'){
     remember(uid,q.profile);return ack({recovery:first(uid)})
    }
    if(q.type==='rekey')return ack({recovery:issue(uid)})
    if(q.type==='create'&&!id){
     if(!quota('new'+ip,12))throw new Notice('Лимит создания комнат.')
     if(process.env.CREATE_CODE&&q.code!==process.env.CREATE_CODE)throw new Notice('Неверный код создания комнаты.')
     const room=token(),code=invite(db)
     db.prepare('INSERT INTO rooms VALUES(?,?)').run(room,JSON.stringify({owner:uid,seats:{},g:fresh(q.campaign),code,closed:false,updated:Date.now()}))
     return ack({room:'@'+room,code,recovery:first(uid)})
    }
    const r=read(id)
    if(!r||!allowed(r)||q.type==='create')throw new Notice('Нет доступа.')
    const g=r.g,save=()=>store(id,r)
    if(locks.has(id))throw new Notice('Дождитесь окончания хода.')
    if(q.type==='world'){
     if(uid!==r.owner||q.round!==g.round||g.pending||g.stage>=8)throw new Notice('Только организатор в открытом раунде.')
     if(g.round===1&&!active(g).length){g.campaign.full=q.enabled;g.nextFull=null}
     else g.nextFull=q.enabled===g.campaign.full?null:q.enabled
     save();update(r);return ack({})
    }
    if(q.type==='manage'){
     if(uid!==r.owner)throw new Notice('Только организатор.')
     if(q.op==='reset'){
      r.seats={};r.g=fresh(g.campaign);r.g.calls=g.calls
     }else if(q.op==='rotate'){r.code=invite(db);r.legacy=false}
     else r.closed=q.op==='close'
     save();update(r);return ack({})
    }
    if(q.type==='suggest'){
     const eligible=(room:RecordRoom)=>{
      const p=room.g.players.find(x=>x.id===room.seats[uid])
      if(!p||room.g.round!==q.round||room.g.pending||p.action||!status(p).powersLeft||locks.has(id)||user(s.request)!==uid)throw new Notice('Выбор умения сейчас недоступен.')
      return p
     }
     const p=eligible(r)
     if(!quota('draft'+uid,3)||!quota('draftroom'+id,8))throw new Notice('Лимит генерации. Подождите минуту.')
     const current=()=>{
      const latest=read(id)
      if(!latest||!member(latest)||eligible(latest).id!==p.id)throw new Notice('Комната изменилась.')
      return latest
     }
     const reserve=()=>{
      const latest=current()
      latest.g.calls=latest.g.calls.filter(t=>Date.now()-t<60000)
      if(latest.g.calls.length>=12)throw new Notice('Лимит комнаты. Подождите минуту.')
      latest.g.calls.push(Date.now());store(id,latest)
     }
     if(process.env.AI_MODE==='api')reserve()
     try{
      const ideas=await suggest(g,p,routeAI('training',reserve))
      current()
      return ack({ideas})
     }catch(e){
      if(e instanceof Notice)throw e
      console.error(JSON.stringify({service:'openrouter',stage:'training',event:e instanceof Error&&/^http [0-9]{3}$/.test(e.message)?e.message:'unavailable_or_invalid'}))
      throw new Notice((e instanceof Unavailable?e.message:'Не удалось получить подходящие варианты.')+' Очко сохранено. Можно придумать умение вручную.')
     }
    }
    if(q.type==='upgrade'){
     const p=g.players.find(x=>x.id===r.seats[uid])
     if(p&&typeof q.choice==='object'){
      const issue=trainingProblem(g,p,q.choice)
      if(issue)throw new Notice(issue)
     }
     if(!p||g.round!==q.round||!upgrade(g,p,q.revision,q.choice))throw new Notice('Улучшение недоступно. Проверьте очки и текущий раунд.')
     save();update(r);return ack({})
    }
    if(!g.pending&&g.stage>=8)throw new Notice('История завершена.')
    if(q.type==='generate'){
     const issue=checkOrigin(g,q.origin);if(issue)throw new Notice(issue)
     if(g.pending||r.seats[uid]!==undefined||g.players.length>=8)throw new Notice('Генерация доступна при выборе героя.')
     if(!quota('draft'+uid,3)||!quota('draftroom'+id,8))throw new Notice('Лимит генерации. Подождите минуту.')
     g.calls=g.calls.filter(t=>Date.now()-t<60000)
     if(process.env.AI_MODE==='api'){
      if(g.calls.length>=12)throw new Notice('Лимит комнаты. Подождите минуту.')
      g.calls.push(Date.now());save()
     }
     try{
      const draft=await generate(q.idea,g,routeAI('character',()=>{
       const latest=read(id)
       if(!latest||!allowed(latest)||user(s.request)!==uid||locks.has(id)||latest.g.pending||latest.seats[uid]!==undefined)throw new Notice('Комната изменилась. Повторите попытку.')
       latest.g.calls=latest.g.calls.filter(t=>Date.now()-t<60000)
       if(latest.g.calls.length>=12)throw new Notice('Лимит комнаты. Подождите минуту.')
       latest.g.calls.push(Date.now());store(id,latest)
      }),q.origin)
      if(user(s.request)===uid)return ack({profile:draft})
      return
     }catch(e){
      if(e instanceof Unavailable)throw new Notice(e.message+' Анкету можно заполнить вручную.')
      if(e instanceof Notice)throw e
      const reason=e instanceof z.ZodError?'invalid_'+e.issues.map(x=>x.path.join('.')).join(','):e instanceof Error&&/^http [0-9]{3}$/.test(e.message)?e.message:'timeout_or_invalid'
      console.error(JSON.stringify({service:'openrouter',stage:'character',event:reason}))
      throw new Notice('Не удалось создать анкету. '+(reason.startsWith('http')?'OpenRouter '+reason:'Проверьте соединение или повторите попытку.'))
     }
    }
    if(q.type==='custom'){
     if(g.pending||r.seats[uid]!==undefined||g.players.length>=8)throw new Notice('Все места заняты или вы уже играете.')
     const p=q.profile
     const issue=profileIssue(g,p);if(issue)throw new Notice(issue)
     if(p.fantasy&&g.campaign.rules!=='Фэнтези')throw new Notice('Магическая анкета доступна только в фэнтези.')
     if(roster(g).some(h=>h.name.toLowerCase()===p.name.toLowerCase()))throw new Notice('Имя уже занято. Добавьте фамилию или прозвище.')
     if(p.gear.some(x=>/^(Живица|Старый жетон|Перевязочный пакет)$/iu.test(x)))throw new Notice('Лечение выдаётся автоматически, а сюжетный жетон нужно найти.')
     const h=card(p,8+g.players.filter(x=>x.profile).length)
     r.seats[uid]=h.id
     g.players.push({id:h.id,profile:p,nick:q.nick,hp:h.max,items:[...p.gear,supply(g)],kind:'действие',action:''})
     initPath(g,g.players.at(-1)!)
     save();update(r);return ack({room:'@'+id,recovery:first(uid)})
    }
    if(q.type==='join'){
     if(g.pending||g.players.length>=8||r.seats[uid]!==undefined||g.players.some(p=>p.id===q.id))throw new Notice('Герой недоступен.')
     const h=roster(g)[q.id];r.seats[uid]=h.id
     g.players.push({id:h.id,nick:q.nick,hp:h.max,items:[h.gear,supply(g)],kind:'действие',action:''})
     initPath(g,g.players.at(-1)!)
     save();update(r);return ack({room:'@'+id,recovery:first(uid)})
    }
    if(q.round!==g.round)throw new Notice('Этот ход уже завершён.')
    if(q.type==='act'){
     const p=g.players.find(x=>x.id===r.seats[uid])
     if(!p||!p.hp||g.pending||q.kind==='бой'&&g.stage!==7||q.kind==='зелье'&&(!p.items.includes(supply(g))||p.hp===roster(g)[p.id].max))throw new Notice('Действие недоступно.')
     const error=problem(g,p.id,q.action);if(error)throw new Notice(error)
     p.action=q.action;p.kind=q.kind;save();update(r);return ack({})
    }
    if(r.owner!==uid)throw new Notice('Только организатор может разрешить ход.')
    if(!active(g).length&&!g.pending)throw new Notice('Сначала отправьте хотя бы одно действие.')
    const nextCall=()=>{
     g.calls=g.calls.filter(t=>Date.now()-t<60000)
     if(g.calls.length>=12)throw new Notice('Лимит комнаты. Подождите минуту.')
     g.calls.push(Date.now());save()
    }
    locks.add(id)
    try{
     update(r)
     if(!g.pending){
      const plan=await master(g,save,false,routeAI('plan',nextCall))
      if(typeof plan==='string')throw Error()
      resolveRules(g,plan);save();update(r)
     }
     let warning=''
     for(let i=0;i<2;i++){
      try{const story=await master(g,save,true,routeAI('story',nextCall),i>0)
       if(typeof story==='string'){g.pending!.story=story;warning='';break}
      }catch(e){if(e instanceof Unavailable){warning=e.message;break}warning=e instanceof Notice?e.message:'Рассказ недоступен.'}
     }
     const entry=g.pending!
     if(!entry.story)entry.story=fallback(g)
     if(g.campaign.custom||g.campaign.full||g.anomaly||g.current)g.current=entry.story;advance(g);g.log.push(entry);g.pending=null;g.round++
     for(const p of g.players){p.action='';p.kind='действие'}
     save();ack({warning})
    }finally{locks.delete(id);const saved=read(id);if(saved)update(saved)}
   }catch(e){ack({error:e instanceof Unavailable?e.message+' Действия сохранены.':e instanceof Notice?e.message:'Проверьте данные и повторите попытку.'})}
  })
 })
 return {http,close:async()=>{clearInterval(sweep);await io.close();db.close()}}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 if(existsSync('.env'))process.loadEnvFile()
 if(!['mock','api'].includes(process.env.AI_MODE||'mock'))throw Error('AI_MODE: mock / api')
 mkdirSync('data',{recursive:true})
 const port=Number(process.env.PORT||3100),host=process.env.HOST||'127.0.0.1'
 run('data/game.sqlite').http.listen(port,host,()=>console.log('http://'+host+':'+port))
}
