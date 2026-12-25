import {z} from 'zod'
import type {Game,Player} from './game.js'
import type {Power,Profile} from './character.js'
export const mode=z.enum(['Строгий канон','Расширенный канон','Альтернативная вселенная'])
export const origin=z.strictObject({world:z.string().max(100),values:z.array(z.string().trim().min(2).max(46)).length(3)})
export type Origin=z.infer<typeof origin>
export const N='Наруто',Z='S.T.A.L.K.E.R.',S='Skyrim'
type Spec={labels:string[],lists:string[][],races:string[],classes:string[],gear:string,guide:string,hint:string}
export const realms=new Map<string,Spec>([
 [N,{labels:['Деревня','Клан','Стихия чакры'],lists:[
 ['Коноха','Суна','Кири','Ива','Кумо'],['Без клана','Хьюга','Нара','Абураме','Акимичи','Яманака','Учиха','Инудзука','Узумаки'],['Ветер','Огонь','Вода','Земля','Молния']],
 races:['Человек'],classes:['Ниндзюцу','Гендзюцу','Тайдзюцу','Медик-ниндзя'],gear:'Кунай',
 guide:'Шиноби служат скрытым деревням. Давай миссии D–S по рангу, учитывай союзы деревень и клан. Ниндзюцу расходует чакру, гендзюцу влияет на восприятие, тайдзюцу требует физического контакта. Огонь сильнее ветра, ветер молнии, молния земли, земля воды, вода огня. Клановые секреты требуют обучения, кровные способности требуют происхождения. Не даруй чужие глаза или наследие. Заклинания здесь — техники.',
 hint:'Генин, который слышит колебания чакры в воде.'}],
 [Z,{labels:['Группировка','Специализация','Защита'],lists:[
 ['Одиночки','Долг','Свобода','Учёные','Наёмники','Бандиты','Военные'],['Проводник','Охотник','Исследователь','Торговец','Медик','Механик'],['Противогаз','Бронежилет','Защитный комбинезон']],
 races:['Человек'],classes:['Разведчик','Сталкер'],gear:'Карабин',
 guide:'Зона отчуждения. Долг стремится сдержать Зону, Свобода выступает за свободный доступ, они соперничают. Учёным нужны образцы, одиночкам маршруты и торговля. Учитывай репутацию, задания группировок, мутантов, оружие, патроны, броню, радиацию. Аномалии опасны, детектор помогает найти артефакты после выброса. Не позволяй колдовать. Фактические находки, облучение и сделки только по серверному результату.',
 hint:'Проводник, который по помехам в наушниках находит безопасную тропу.'}],
 [S,{labels:['Фракция','Школа магии','Ремесло'],lists:[
 ['Без фракции','Соратники','Коллегия Винтерхолда','Гильдия воров','Имперский легион','Братья Бури','Стража Рассвета'],['Разрушение','Восстановление','Иллюзия','Изменение','Колдовство'],['Кузнечное дело','Алхимия','Зачарование']],
 races:['Норд','Бретонец','Имперец','Редгард','Альтмер','Босмер','Данмер','Орк','Аргонианин','Каджит'],classes:['Воин','Маг','Плут','Следопыт','Бард','Кузнец'],gear:'Походный топор',
 guide:'Север Тамриэля, провинция Скайрим. Учитывай расовые таланты, гильдии и их поручения. Имперский легион и Братья Бури воюют. Коллегия обучает школам магии. Магия требует маны. Крики используют Голос и только изученные слова силы, с перезарядкой, без маны. Не считай каждого героя Драконорождённым. Учитывай кузнечное дело, алхимию и зачарование.',
 hint:'Странствующий мастер, изучающий надписи на стенах слов.'}]
])
export const spec=(g:Game)=>realms.get(g.campaign.setting)
export const canon=(g:Game)=>g.campaign.lore||'Расширенный канон'
export const strict=(g:Game)=>!g.campaign.full&&canon(g)==='Строгий канон'
export function guide(g:Game){
 const r=spec(g)
 if(!r)return ''
 const policy=g.campaign.full?'Полная импровизация важнее канона.':strict(g)?
 'Соблюдай известные факты и ограничения мира. Отказывай в противоречащих им эффектах. Не выдавай догадки за канон.':
 canon(g)==='Расширенный канон'?'Допускай новые локальные организации, приёмы и события, совместимые с известными фактами.':
 'Это альтернативная история. Разрешай отклонения от канона, опирайся на завязку и уже сыгранные изменения.'
 return ' Мир '+g.campaign.setting+'. Режим лора — '+canon(g)+'. '+policy+' '+r.guide+' Поля path.origin.values по порядку — '+r.labels.join(', ')+'. Учитывай их и path в каждом решении. В рассказе покажи хотя бы одну уместную деталь мира и последствия выбора героя. Придумывай самостоятельных героев и задания, не воспроизводи готовые сцены. Правила мира, запреты и серверные результаты имеют приоритет. Никаких самовольных изменений ресурсов. '
}
export function defaultOrigin(g:Game,id:number):Origin{
 const r=spec(g)!
 return {world:g.campaign.setting,values:r.lists.map(a=>a[id%a.length])}
}
export function checkOrigin(g:Game,o?:Origin){
 const r=spec(g)
 if(o&&(!r||o.world!==g.campaign.setting||strict(g)&&o.values.some((v,i)=>!r.lists[i].includes(v))))return 'Выберите происхождение из списка этого мира.'
 return ''
}
export function restriction(g:Game,o:Origin,a:Power){
 if(g.campaign.full)return ''
 const text=(a.name+' '+a.effect).toLowerCase()
 if(o.world===S&&a.name.startsWith('Слово силы · '))return 'Слова силы изучаются последовательно.'
 if(o.world===Z&&a.kind==='Заклинание'&&g.campaign.rules!=='Фэнтези')return 'В Зоне нет заклинаний.'
 if(!strict(g))return ''
 if(o.world===N){
  for(const [key,clan] of [['шаринган','Учиха'],['бьякуган','Хьюга'],['бякуган','Хьюга'],['теневое подражание','Нара'],['расширение тела','Акимичи']]){
   if(text.includes(key)&&o.values[1]!==clan)return 'Для этого наследия нужен клан '+clan+'.'
  }
 }
 if(o.world===S&&/крик|ту[’'ъ]?ум|слово силы/.test(text))return 'Изучите слово силы в списке улучшений.'
 return ''
}
export function profileIssue(g:Game,p:Profile){
 const r=spec(g)
 if(!r)return ''
 const o=p.origin||defaultOrigin(g,0)
 const error=checkOrigin(g,o)
 if(error)return error
 if(strict(g)&&p.fantasy&&!r.races.includes(p.fantasy.race))return 'Выберите расу этого мира.'
 for(const a of p.fantasy?.powers||[]){const e=restriction(g,o,a);if(e)return e}
 return ''
}
const art=(name:string,effect:string,limits:string,spell=false,cooldown=1):Power=>({name,effect,limits,kind:spell?'Заклинание':'Способность',cooldown})
const talents=['Стойкость к холоду','Сопротивление магии','Дар убеждения','Прилив выносливости','Высокое сродство к магии','Дружба с животными','Стойкость к огню','Ярость воина','Дыхание под водой','Ночное зрение']
export function preset(g:Game,id:number){
 const r=spec(g)!,o=defaultOrigin(g,id)
 return {race:r.races[id%r.races.length],role:g.campaign.setting===Z?o.values[1]:r.classes[id%r.classes.length],gear:r.gear}
}
export type Path={origin:Origin,arts:Power[],energy:number,ammo:number,dose:number,cash:number,relics:number,rep:number,words:number,rank:string,armor:number}
export function initPath(g:Game,p:Player){
 const r=spec(g)
 if(!r||p.path)return
 const o=p.profile?.origin||defaultOrigin(g,p.profile?0:p.id),[group,clan,element]=o.values
 const race=p.profile?.fantasy?.race||preset(g,p.id).race
 const arts:Power[]=[]
 const magic=g.campaign.rules==='Фэнтези'
 if(o.world===N&&magic){
  const special:Record<string,string>={'Хьюга':'Заметить узел чакры','Нара':'Связать противника собственной тенью','Абураме':'Выследить цель с помощью насекомых','Акимичи':'Увеличить руку для захвата','Яманака':'Передать короткую мысль союзнику','Учиха':'Прочесть движение противника','Инудзука':'Различить след по запаху','Узумаки':'Укрепить печать'}
  arts.push(art('Печать стихии · '+element,'Направить стихию на одну преграду.','Нужны свободные руки.',true),
   art(clan==='Без клана'?'Контроль чакры':'Приём клана '+clan,special[clan]||'Удержать равновесие на отвесной поверхности.','Нужна концентрация.'))
 }else if(o.world===S&&magic){
  const name=talents[r.races.indexOf(race)]||'Чутьё странника'
  arts.push(art(name,'Применить расовый дар «'+name+'» в подходящей ситуации.','Нужна связь задачи с даром.'),art('Практика школы · '+clan,'Применить базовый приём школы '+clan+'.','Одна близкая цель.',true))
  p.items.push('Материалы для ремесла')
 }else if(o.world===Z){
  p.items.push('Детектор',element,'Карабин')
  arts.push(art('Поиск детектором','Обследовать подозрительную точку. После успеха возможна находка.','Нужен детектор.'),
   art('Прицельный выстрел','Выстрелить из карабина.','Нужна видимая цель.',false,0),
   art('Обмен у торговца','Обменять артефакт на 3 патрона и награду.','Нужен торговец и артефакт.',false,0),
   art('Дезактивация','Снизить облучение на 2.','Нужно безопасное место.',false,0))
 }
 const known=p.profile?.fantasy?.powers||[]
 p.path={origin:o,arts:arts.filter(a=>!known.some(b=>a.name===b.name)),energy:6,ammo:6,dose:0,cash:0,relics:0,rep:0,words:0,rank:o.world===N?'Генин':group,armor:o.world===Z?(element==='Бронежилет'?2:1):0}
 p.items=[...new Set(p.items)]
}
const words=['Сила','Равновесие','Толчок']
export const word=(x:Path)=>'Слово силы · '+words[x.words]
export function realmOptions(g:Game,p:Player):Power[]{
 const x=p.path
 if(!x)return []
 const [f,c,e]=x.origin.values
 if(x.origin.world===N&&g.campaign.rules==='Фэнтези')return [
  art('Ниндзюцу · '+e,'Создать на миг преграду своей стихии.','Нужны печати.',true),
  art('Гендзюцу · Ложный след','Создать иллюзию для одного наблюдателя.','Нужен зрительный контакт.',true),
  art('Тайдзюцу · Смена стойки','Сбить противника с равновесия.','Только вблизи.'),
  art('Дозор · '+f,'Распознать сигнал шиноби своей деревни.','Нужен видимый след.'),
  art('Печать медленной пульсации','Скрыть собственную чакру от сенсора.','Нужно оставаться неподвижным.',true)]
 if(x.origin.world===S&&g.campaign.rules==='Фэнтези')return [
  ...(x.words<3?[art(word(x),'Изучить очередное слово и применить крик безжалостной силы. Мощность зависит от числа изученных слов.','Цель должна быть впереди.',false,3)]:[]),
  art('Кузнечное дело','Усилить броню на 1.','Нужна кузница и материалы.'),
  art('Алхимия','Сварить одну живицу.','Нужны материалы и алхимический стол.'),
  art('Зачарование','Восстановить 2 маны из материалов.','Нужны материалы и пентаграмма душ.'),
  art('Мастерство · '+c,'Усилить действие школы '+c+'.','Нужна концентрация.',true),
  art('Практика · '+e,'Разобраться в свойствах изделия.','Нужно изучить предмет вблизи.')]
 if(x.origin.world===Z)return [
  art('Торг · '+f,'Добиться скидки у знакомого торговца.','Нужен торговец.'),
  art('Тропа мутанта','Предугадать засаду по следам стаи.','Нужны следы.'),
  art('Полевая разведка','Обнаружить укрытие до выброса.','Нужен обзор.'),
  art('Разбор снаряжения','Получить 2 патрона из запасов.','Стоит 1 единицу награды.'),
  art('Подгонка брони','Усилить броню на 1.','Стоит 1 единицу награды.')]
 return []
}
export function cost(x:Path,a?:Power){
 if(!a)return 0
 if(x.origin.world===N)return /тайдзюцу/i.test(a.name)?0:a.kind==='Заклинание'?2:1
 return x.origin.world===S&&a.kind==='Заклинание'?2:0
}
const craft=(n:string)=>['Кузнечное дело','Алхимия','Зачарование'].includes(n)
export function pathIssue(g:Game,p:Player,a:Power|undefined,text:string){
 const x=p.path
 if(!x)return ''
 if(a?.name.startsWith('Слово силы · ')&&x.words===0)return 'Сначала изучите слово силы.'
 if(!a&&!g.campaign.full&&/^применяю (способность|заклинание) «/i.test(text))return 'Сначала изучите это умение.'
 if(!a&&!g.campaign.full&&strict(g)&&/активирую (шаринган|бьякуган)|использую (крик|туум|ниндзюцу|гендзюцу)|применяю технику/i.test(text))return 'Выберите изученную технику в листе героя.'
 if(g.campaign.rules==='Фэнтези'&&cost(x,a)>x.energy)return 'Недостаточно энергии. Обычная попытка восстановит 1 единицу.'
 if(x.origin.world===Z){
  if(a?.name==='Поиск детектором'&&!p.items.includes('Детектор'))return 'Нужен детектор.'
  if((a?.name==='Прицельный выстрел'||/стреляю|делаю выстрел/i.test(text))&&!x.ammo)return 'Кончились патроны.'
  if(a?.name==='Обмен у торговца'&&!x.relics)return 'Для обмена нужен найденный артефакт.'
  if(['Подгонка брони','Разбор снаряжения'].includes(a?.name||'')&&!x.cash)return 'Сначала заработайте награду.'
 }
 if(g.campaign.rules==='Фэнтези'&&x.origin.world===S&&craft(a?.name||'')&&!p.items.includes('Материалы для ремесла'))return 'Нет материалов. Пополните запасы, завершив главу.'
 return ''
}
export function applyPath(g:Game,p:Player,a:Power|undefined,ok:boolean,out:string[],name:string,level:number){
 const x=p.path
 if(!x)return
 const n=a?.name||'',world=x.origin.world
 const log=(msg:string)=>out.push(name+' · '+msg)
 if(world===Z){
  if(n==='Прицельный выстрел'||/стреляю|делаю выстрел/i.test(p.action)){x.ammo--;log('Патроны −1')}
  if(n==='Поиск детектором'){
   if(!ok||x.origin.values[2]==='Бронежилет'){x.dose++;log('Радиация +1')}
   if(ok&&g.campaign.rules==='Редкие аномалии'&&!/аномал|артефакт|мистик|сверхъестеств/i.test(g.campaign.bans)){
    x.relics++;p.items.push('Артефакт Зоны');g.anomaly=true
    const fact='Раунд '+g.round+' · Детектор обнаружил аномалию и артефакт Зоны.'
    g.facts.push(fact);log(fact)
   }else if(ok){x.cash++;log('Находка · награда +1')}
  }
  if(ok&&n==='Дезактивация'){x.dose=Math.max(0,x.dose-2);log('Радиация · '+x.dose)}
  if(ok&&n.startsWith('Торг · ')){x.cash++;log('Выгодная сделка · награда +1')}
  if(ok&&n==='Обмен у торговца'){x.relics--;p.items.splice(p.items.indexOf('Артефакт Зоны'),1);x.ammo+=3;x.cash+=2;log('Артефакт обменян · патроны +3 · награда +2')}
  if(ok&&(n==='Разбор снаряжения'||n==='Подгонка брони')){x.cash--;if(n==='Подгонка брони')x.armor++;else x.ammo+=2;log(n+' · награда −1')}
 }else if(g.campaign.rules==='Фэнтези'){
  const spend=cost(x,a),old=x.energy
  x.energy=Math.min(5+level,x.energy+(spend?-spend:1))
  if(world===S&&ok&&craft(n)){
   p.items.splice(p.items.indexOf('Материалы для ремесла'),1)
   if(n==='Алхимия')p.items.push('Живица')
   if(n==='Кузнечное дело')x.armor++
   if(n==='Зачарование')x.energy=Math.min(5+level,x.energy+2)
   log(n+' · материалы потрачены')
  }
  if(x.energy!==old)log((world===N?'Чакра':'Мана')+' · '+x.energy)
 }
}
export function milestone(g:Game,p:Player,level:number,bonus:number,out:string[],name:string){
 const x=p.path
 if(!x)return
 if(x.origin.world===N&&g.campaign.rules==='Фэнтези'){
  const rank=level>=5?'Дзёнин':level>=3?'Тюнин':'Генин'
  if(rank!==x.rank){x.rank=rank;out.push(name+' · новый ранг · '+rank)}
 }
 if(!bonus)return
 x.rep++
 if(x.origin.world===S&&g.campaign.rules==='Фэнтези')p.items.push('Материалы для ремесла')
 if(x.origin.world===Z)x.cash++
 out.push(name+' · '+x.origin.values[0]+' · репутация +1'+(x.origin.world===Z?' · награда +1':''))
}

export function encounter(g:Game){
 if(!spec(g)||g.campaign.full||g.stage>=8)return ''
 const {setting,rules,bans}=g.campaign
 if(setting===Z&&rules==='Редкие аномалии'){
  if(g.round%4===0&&!/выброс|радиац|аномал/i.test(bans))return 'Выброс! Ищите укрытие. За действие вне укрытия без защитного комбинезона +1 радиации.'
  if(g.round%4===3&&!/мутант|монстр|животн/i.test(bans))return 'Рядом стая мутантов. Попробуйте обойти её или отвлечь.'
 }
 if(setting===N&&rules==='Фэнтези')return 'Миссия ранга '+['D','D','C','C','B','B','A','S'][g.stage]+'.'
 return ''
}
export function eventEffects(g:Game,points:Map<Player,number>,results:string[],names:{name:string}[],event:string){
 if(!event)return
 results.push(event)
 if(event.startsWith('Выброс!'))for(const p of points.keys()){
  if(!p.path||p.path.origin.values[2]==='Защитный комбинезон'||/укры|пряч|бункер|убежищ|подвал/i.test(p.action))continue
  p.path.dose++
  results.push(names[p.id].name+' · выброс · радиация +1')
 }
}
export function affinity(p:Player,a?:Power){
 const x=p.path
 if(!x)return 0
 if(x.origin.world===N&&a){
  const element=x.origin.values[2],weak:Record<string,string>={'Огонь':'ветр','Ветер':'молни','Молния':'земл','Земля':'вод','Вода':'огн'}
  if(a.name.endsWith('· '+element)&&weak[element]&&p.action.toLowerCase().includes(weak[element]))return 2
 }
 if(x.origin.world===S&&a?.name===x.origin.values[2])return 2
 if(x.rep>0&&/торгуюсь|переговор|прошу скидку|договариваюсь/i.test(p.action)&&p.action.toLowerCase().includes(x.origin.values[0].toLowerCase()))return Math.min(2,x.rep)
 return 0
}
