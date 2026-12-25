import {type Path,applyPath,Z,encounter,eventEffects,affinity,strict,spec} from './lore.js'
import {type Growth,powersOf,award,status} from './progression.js'
import {type Profile,related} from './character.js'
import {powerIndex,improvise,roster,expertise,anomaly,record,safeFact,problem,supply,fantasy} from './world.js'
import {randomInt} from 'node:crypto'
import {campaign,actorFor,chapters} from './campaign.js'
import {z} from 'zod'
export const stats=['Сила','Ловкость','Разум','Влияние']
export const heroes=[
 ['Рада','Страж',16,[4,1,1,2],'Щит из вяза'],
 ['Тиш','Следопыт',13,[1,4,2,1],'Моток шёлка'],
 ['Эльна','Звездочёт',10,[0,2,4,2],'Лунная линза'],
 ['Север','Сказитель',12,[1,2,1,4],'Костяная флейта'],
 ['Олли','Лекарь',11,[1,1,3,3],'Сумка травника'],
 ['Яр','Кузнец',15,[3,1,3,1],'Клещи'],
 ['Мира','Курьер',12,[1,3,1,3],'Чужая печать'],
 ['Бран','Лодочник',14,[3,3,1,1],'Багор']
].map(([name,role,max,bonus,gear],id)=>({name:String(name),role:String(role),max:Number(max),bonus:bonus as number[],gear:String(gear),id}))
export const scenes=[
 ['Последний постоялец','В трактире «Седьмая свая» гаснет каждый седьмой огонь. За окнами вместо дороги плещется белая вода. Трактирщица Лута ставит на стол нетронутый суп. «Гонец Вель вышел за солью. Дверь с тех пор никто не открывал». Обыщите его место или расспросите Луту.'],
 ['Письмо под воском','На дне миски прилип восковой диск с отпечатком колокола. Внутри шевелятся буквы. Как прочитать послание, не растопив печать?'],
 ['Дверь в пол','«Пока звонит долг, дорога принадлежит реке». Ниже Вель начертил план погреба. Люк под очагом держат три ржавые скобы. Придумайте, как спуститься.'],
 ['Соляной погреб','По балкам вверх течёт рассол. В бочках шепчутся голоса пропавших путников. Из одной бочки стучат в такт вашему пульсу. Найдите живого среди эха.'],
 ['Цена переправы','Вель жив. На запястье затянута петля из воды. «Староста вычеркнул имя перевозчицы из книги платы. Теперь она забирает дорогу за каждый неоплаченный рейс». Освободите гонца.'],
 ['Книга рейсов','Гонец указывает на затопленный стол. Там под стеклом лежит книга с вырванной страницей. Восстановите имя перевозчицы по следам чернил или памяти свидетелей.'],
 ['Обратный звон','На бумаге проступает имя — Иста. За стеной качается перевёрнутый колокол, язык которого связан с туманом. Откройте проход к пристани, пока вода не поднялась до потолка.'],
 ['Суд на пристани','Иста в плаще из рыбьей чешуи взвешивает на ладони огни трактира. «Кому теперь платить за мёртвых?» Убедите её принять новый договор или одолейте в бою.'],
 ['Дорога на рассвете','Иста вписывает своё имя в книгу. Отныне каждый гость оставляет у порога историю вместо монеты. Вель отправляется в путь, и впервые за сто лет перевозчица спит.'],
 ['Тихая вода','Колокол раскалывается. Иста растворяется в брызгах. Вель возвращается на дорогу, но в каждой луже ещё долго видно лицо той, кому так и не заплатили.'],
 ['Последний звон','Огонь гаснет. Лута ставит на стол ещё одну пустую миску. Когда дорога вернётся, другие путники услышат ваши голоса в погребе.']
]
export const plan=z.strictObject({questXP:z.int().min(20).max(30).optional(),checks:z.array(z.strictObject({xp:z.int().min(0).max(20).optional(),id:z.int().min(0).max(15),blocked:z.boolean().optional(),skillIndex:z.int().min(-1).max(2).optional(),stat:z.int().min(0).max(3),dc:z.int().min(9).max(16),outcome:z.enum(['roll','accept','price']).optional(),fact:z.string().max(180).optional()})).max(8),npc:z.strictObject({id:z.enum(['иста','туман','угроза']),intent:z.enum(['удар','ждать']),target:z.int().min(0).max(15).nullable()})})
export type Plan=z.infer<typeof plan>
export type Player={path?:Path,growth?:Growth,readyAt?:number[],profile?:Profile,id:number,nick:string,hp:number,items:string[],action:string,kind:string}
export type Entry={actorIds?:number[],round:number,actions:string[],results:string[],story:string}
export function fresh(config=campaign.parse({})){return {campaign:config,facts:[] as string[],anomaly:false,nextFull:null as boolean|null,current:"",round:1,stage:0,progress:0,goal:0,players:[] as Player[],npc:{Иста:0,Вель:'пропал',Лута:'в зале'},events:[] as string[],log:[] as Entry[],pending:null as Entry|null,calls:[] as number[]}}
export type Game=ReturnType<typeof fresh>
export const active=(g:Game)=>g.players.filter(p=>p.action&&p.hp)
export const checks=(g:Game)=>active(g).filter(p=>p.kind!=='зелье')
export function validate(g:Game,input:unknown){
 const a=plan.parse(input),ids=checks(g).map(p=>p.id),n=a.npc
 if(ids.length!==a.checks.length||ids.some(i=>!a.checks.some(c=>c.id===i))||
 n.id!==actorFor(g)||
 (n.intent==='ждать'?n.target!==null:!active(g).some(p=>p.id===n.target)))throw Error()
 for(const c of a.checks){
  const p=g.players.find(x=>x.id===c.id)!
  if(c.blocked&&powerIndex(p)<0&&!(spec(g)&&strict(g)))throw Error()
  if((c.skillIndex??-1)>=(p.profile?.skills.length??0))throw Error()
  if(problem(g,c.id,p.action)||!safeFact(g,c.fact||'')||(!g.campaign.full&&c.outcome&&c.outcome!=='roll')||(p.kind==='бой'&&c.outcome&&c.outcome!=='roll'))throw Error()
 }
 return a
}
export function mock(g:Game):Plan{
 const target=active(g)[(g.round-1)%active(g).length]?.id
 return {questXP:25,checks:checks(g).map(p=>({xp:12,id:p.id,...(g.campaign.full&&p.kind!=='бой'?improvise(g,p.action):{}),stat:/убеж|говор|прошу|догов|спраш|обещ|пою|рассп|зову/i.test(p.action)?3:/осмотр|исслед|ищу|изуч|чита|провер|дума|маг|заклин/i.test(p.action)?2:/крад|лез|ловк|прыг|стрел/i.test(p.action)?1:roster(g)[p.id].bonus.indexOf(Math.max(...roster(g)[p.id].bonus)),dc:10+Math.floor(g.stage/2)})),npc:{id:actorFor(g),intent:'удар',target}}
}
export function resolveRules(g:Game,input:Plan,die=(n:number)=>randomInt(1,n+1)){
 const party=roster(g),kit=supply(g)
 const a=validate(g,input),results:string[]=[],team=active(g),boss=g.stage===7
 const attempts=a.checks.filter(c=>!c.blocked&&(!c.outcome||c.outcome==='roll')).length
 if(!g.goal&&attempts)g.goal=boss?Math.max(3,attempts):Math.ceil(attempts/2)
 const e={round:g.round,actorIds:team.map(p=>p.id),actions:team.map(p=>party[p.id].name+' · '+(p.kind==='зелье'?kit:p.kind)+' — '+p.action),results,story:''}
 const points=new Map<Player,number>(),stage=g.stage,event=encounter(g)
 let successes=0
 for(const p of team){
  const h=party[p.id]
  if(p.kind==='зелье'){
   if(!p.items.includes(kit))throw Error()
   p.items.splice(p.items.indexOf(kit),1)
   const heal=Math.min(6,h.max-p.hp);p.hp+=heal;points.set(p,5);results.push(h.name+' · '+kit+' +'+heal+' HP');continue
  }
  const c=a.checks.find(c=>c.id===p.id)!
  const pi=powerIndex(p),power=powersOf(p)[pi],xp=c.xp??10
  const learned=power&&(p.growth?.learned.includes(power)??false)
  if(c.blocked&&!power){results.push(h.name+' · действие противоречит лору. Выберите другой подход.');continue}
  if(c.blocked&&power){results.push(h.name+' · «'+power.name+'» · условия не выполнены. '+power.limits);continue}
  if(power&&c.outcome!=='price'){
   if(power.cooldown){
    p.readyAt??=Array(powersOf(p).length).fill(0)
    p.readyAt[pi]=g.round+power.cooldown+1
    if(power.name.startsWith('Слово силы · '))powersOf(p).forEach((a,i)=>{if(a.name.startsWith('Слово силы · '))p.readyAt![i]=p.readyAt![pi]})
   }
   results.push(h.name+' · '+power.kind+' «'+power.name+'»'+(power.cooldown?' · снова доступно в раунде '+p.readyAt![pi]:''))
  }
  if(c.outcome==='price'){results.push(h.name+' · предложена цена, ждём согласия. Ничего не списано.');continue}
  if(c.outcome==='accept'){
   points.set(p,xp)
   applyPath(g,p,power,true,results,h.name,status(p).level)
   results.push(h.name+' · принято без броска')
   if(c.fact)record(g,results,c.fact)
   continue
  }
  if(anomaly(g,p,results)){points.set(p,xp);successes++;g.progress++;continue}
  const idx=p.profile?related(p.profile,p.action):-1
  const applied=p.profile?.skills[idx>=0?idx:c.skillIndex??-1]
  const roll=die(20),skill=learned||applied?2:expertise(g,p),dose=Math.min(3,p.path?.dose||0),voice=power?.name.startsWith('Слово силы · ')?p.path?.words||0:0,extra=affinity(p,power),bonus=h.bonus[c.stat]+skill-dose+voice+extra,ok=roll+bonus>=c.dc
  results.push(h.name+' · '+stats[c.stat]+(skill?' · '+(learned?power!.name:applied||h.skill)+' (+2)':'')+(extra?' · специализация +'+extra:'')+(dose?' · радиация −'+dose:'')+(voice?' · Голос +'+voice:'')+' · d20 ('+roll+') + '+bonus+' = '+(roll+bonus)+' против '+c.dc+' · '+(ok?'успех':'неудача'))
  applyPath(g,p,power,ok,results,h.name,status(p).level)
  points.set(p,ok?xp:Math.floor(xp/2))
  if(!ok)continue
  if(c.fact)record(g,results,c.fact)
  if(g.campaign.setting!==Z&&!g.campaign.full&&g.campaign.rules==='Редкие аномалии'&&!g.anomaly&&/жетон/i.test(p.action)&&/(ищу|нахожу|подбира|беру|доста|отыск|разыск)/i.test(p.action)&&!g.players.some(x=>x.items.includes('Старый жетон'))){
   p.items.push('Старый жетон');results.push(h.name+' · найден старый жетон')
  }
  successes++
  if(boss&&p.kind==='бой'){
   const dmg=Math.min(g.npc.Иста,die(6)+2);g.npc.Иста-=dmg;results.push((g.campaign.custom||!fantasy(g)||g.campaign.setting==='Современная Россия'?'Противник −':'Иста −')+dmg+' HP (d6 + 2)')
  }else g.progress++
 }
 if(g.goal)results.push((boss?'Доверие':'Успехи')+' '+g.progress+' / '+g.goal)
 if(boss&&!g.npc.Иста)g.stage=9
 else if(g.goal&&g.progress>=g.goal)g.stage++
 else if(a.npc.intent==='удар'&&!a.checks.some(c=>c.id===a.npc.target&&c.blocked)&&(!g.campaign.full||a.checks.some(c=>c.id===a.npc.target&&(!c.outcome||c.outcome==='roll')))&&(boss||!successes)){
  const p=team.find(p=>p.id===a.npc.target)!,loss=Math.min(p.hp,Math.max(0,die(boss?6:3)-(p.path?.armor||0)))
  p.hp-=loss;results.push((g.campaign.custom||!fantasy(g)||g.campaign.setting==='Современная Россия'?'Угроза':boss?'Иста':'Туман')+' → '+party[p.id].name+' −'+loss+' HP'+(!p.hp?' · без сознания':''))
  if(!g.players.some(p=>p.hp))g.stage=10
 }
 if((g.goal&&g.progress>=g.goal)||g.stage>=8){
  g.goal=g.progress=0
  if(g.stage===4)g.npc.Вель='связан'
  if(g.stage===5){g.npc.Вель='свободен';for(const p of g.players){p.hp=party[p.id].max;p.items.push(kit)}results.push('Привал · силы восстановлены, каждому +1 '+kit)}
  if(g.stage===7)g.npc.Иста=Math.max(12,g.players.length*6)
  const title=g.campaign.custom||!fantasy(g)||g.campaign.setting==='Современная Россия'?chapters[g.stage]:scenes[g.stage][0];g.events.push(title);results.push('Сцена · '+title)
 }
 eventEffects(g,points,results,party,event)
 award(g,points,stage,a.questXP??25,party,results)
 g.pending=e
}
