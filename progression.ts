import {realmOptions,word,milestone,S,Z} from './lore.js'
import type {Power} from './character.js'
import type {Player,Game} from './game.js'

export type Growth={xp:number,boosts:number[],learned:Power[],contributed?:boolean}
const thresholds=[0,35,85,150,230,325]
const talent=(name:string,effect:string,limits:string,spell=false):Power=>({
 name,effect,limits,kind:spell?'Заклинание':'Способность',cooldown:spell?2:1
})
export const catalogue=[
 talent('Чтение следов','Определить направление и примерное время прохода.','Нужны видимые следы.'),
 talent('Скрытное движение','Незаметно миновать наблюдателя.','Нужно укрытие или отвлекающий шум.'),
 talent('Верный рычаг','Сдвинуть тяжёлое препятствие подручными средствами.','Нужна точка опоры.'),
 talent('Второе дно','Заметить противоречие в словах собеседника.','Нужно услышать его рассказ.'),
 talent('Точный выпад','Найти брешь в защите противника.','Только на расстоянии удара.'),
 talent('Полевой ремонт','Временно вернуть в строй сломанный механизм.','Нужны инструменты или подходящие детали.'),
 talent('Свет памяти','Увидеть последнее отражение в стекле.','Коснуться целого стекла.',true),
 talent('Ледяная нить','На мгновение сковать ноги одной цели льдом.','Цель должна стоять на влажной поверхности.',true),
 talent('Шёпот ветра','Передать короткую фразу далёкому союзнику.','Оба должны быть под открытым небом.',true),
 talent('Звёздный мост','Создать световую переправу через узкую пропасть.','Нужно видеть противоположный край.',true)
]
export const powersOf=(p:Pick<Player,'profile'|'growth'|'path'>)=>[...(p.path?.arts||[]),...(p.profile?.fantasy?.powers||[]),...(p.growth?.learned||[])]
export function growth(p:Player):Growth{
 return p.growth??={xp:0,boosts:[0,0,0,0],learned:[]}
}
export function status(p:Player){
 const {xp,boosts,learned}=growth(p),level=thresholds.filter(t=>t<=xp).length
 const spent=boosts.reduce((a,b)=>a+b,0)
 return {xp,level,next:thresholds[level],base:thresholds[level-1],statsLeft:level-1-spent,powersLeft:level-1-learned.length,revision:spent+learned.length}
}
export const powerKey=(s:string)=>s.toLowerCase().replace(/ё/g,"е").replace(/\s+/g," ").trim()
export function options(g:Game,p:Player){
 const norm=(s:string)=>s.toLowerCase().replace(/ё/g,'е')
 return [...realmOptions(g,p),...catalogue.filter(a=>!p.path||a.kind!=='Заклинание')].filter(a=>(a.kind==='Способность'||g.campaign.rules==='Фэнтези')&&!powersOf(p).some(b=>norm(a.name)===norm(b.name)))
}
export function upgrade(g:Game,p:Player,revision:number,choice:string|number|Power){
 const s=status(p),a=growth(p)
 if(g.pending||p.action||revision!==s.revision)return false
 if(typeof choice==='number'){
  if(!s.statsLeft||!Number.isInteger(choice)||choice<0||choice>3)return false
  a.boosts[choice]++
 }else{
  const power=typeof choice==="string"?options(g,p).find(x=>x.name===choice):choice
  if(!s.powersLeft||!power||power.kind==='Заклинание'&&g.campaign.rules!=='Фэнтези')return false
  if(powersOf(p).some(x=>powerKey(x.name)===powerKey(power.name)))return false
  if(p.path?.origin.world===S&&power.name.startsWith('Слово силы · ')){
   if(typeof choice!=='string'||choice!==word(p.path))return false
   const next=powersOf(p).reduce((n,a,i)=>a.name.startsWith('Слово силы · ')?Math.max(n,p.readyAt?.[i]||0):n,0)
   if(next&&p.readyAt)p.readyAt[powersOf(p).length]=next
   p.path.words++
  }
  a.learned.push({...power})
 }
 return true
}
export function award(g:Game,points:Map<Player,number>,stage:number,quest:number,names:{name:string}[],results:string[]){
 for(const p of g.players){
  const action=points.get(p)||0,a=growth(p),before=status(p).level
  if(points.has(p))a.contributed=true
  const bonus=g.stage!==stage&&g.stage!==10&&a.contributed?quest:0
  if(g.stage!==stage)delete a.contributed
  if(!action&&!bonus)continue
  a.xp+=action+bonus
  const after=status(p).level
  milestone(g,p,after,bonus,results,names[p.id].name)
  results.push([names[p.id].name,action?'действие +'+action+' опыта':'',bonus?'задание главы '+(stage+1)+' выполнено +'+bonus+' опыта':'',after>before?'Уровень '+after+'! Выберите улучшения в листе героя.':''].filter(Boolean).join(' · '))
 }
}
