const $=id=>document.getElementById(id)
const put=(id,t)=>$(id).textContent=t
const add=(el,tag,t,cl='')=>{let n=document.createElement(tag);n.className=cl;n.textContent=t;el.append(n);return n}
let timer,state,last='',recovering=false
function notice(t){
 const el=$('toast');put('toast',t);el.hidden=false;el.showPopover?.()
 clearTimeout(timer);timer=setTimeout(()=>{el.hidePopover?.();el.hidden=true},5500)
}
const route=location.hash.slice(1),room=['stories','features'].includes(route)?'':route
const go=r=>{location.replace('/#'+r);if(location.hash.slice(1)===route)location.reload()}
window.onhashchange=()=>location.reload()
async function session(data={}){
 const response=await fetch('/session',{method:'POST',headers:{'Content-Type':'application/json','X-Tavern':'1'},body:JSON.stringify(data)})
 if(!response.ok)throw Error(response.status===429?'Слишком много попыток. Подождите минуту.':'Личный код неверен или уже использован.')
 return response.json()
}
const auth=room?{room}:{}
if(/^[a-f0-9]{64}$/.test(room)){
 for(const [suffix,role] of [['o','owner'],['p','player']]){
  const value=localStorage.getItem(room+suffix)
  if(value)auth[role]=value
 }
}
const socket=io({transports:['websocket'],autoConnect:false,auth})
socket.on('connect',()=>{put('status','●  На связи');$('home').hidden=!!room})
socket.on('disconnect',reason=>{put('status','Нет связи');if(reason==='io server disconnect'&&!recovering)location.replace('/')})
socket.on('connect_error',()=>put('status','Нет связи · повторяем'))
socket.on('missing',message=>{
 document.querySelectorAll('dialog[open]').forEach(d=>d.close())
 $('game').hidden=true;$('home').hidden=false
 location.replace('/?entry='+(message.startsWith('Слишком')?'limit':'invalid'))
})
function send(type,data={},done=()=>{},finish=()=>{}){
 if(!socket.connected){finish();return notice('Нет связи')}
 socket.timeout(255000).emit('command',{type,...data},(err,r)=>{
 finish()
 if(err)return notice('Нет ответа. Обновите страницу.')
 if(r.error)return notice(r.error)
 if(r.warning)notice(r.warning+' Показан итог сервера.')
 done(r)})
}
const show=id=>$(id).showModal()
function personal(r,after=()=>{}){
 if(!r.recovery)return after()
 $('key').value=r.recovery
 $('private').onclose=()=>{$('key').value='';after()}
 show('private')
}
socket.on('migrated',r=>{
 for(const k of ['o','p'])localStorage.removeItem(room+k)
 delete auth.owner;delete auth.player;personal(r)
})
socket.on('lobby',({list})=>{
 $('list').replaceChildren()
 if(!list.length)add($('list'),'p','Здесь появятся созданные вами истории и партии, где у вас есть герой.')
 for(const c of list){
  const block=add($('list'),'article','')
  add(block,'strong',c.title)
  add(block,'div',[c.host?'Организатор':'',c.hero,new Date(c.updated).toLocaleString('ru-RU')].filter(Boolean).join(' · '),'muted')
  add(block,'button','Продолжить').onclick=()=>go(c.room)
 }
 if(route==='stories'&&!$('stories').open)show('stories')
})
$('new').onclick=()=>show('setup')
$('mine').onclick=()=>show('stories')
$('restore').onclick=()=>show('restoreBox')
document.querySelectorAll('.dismiss').forEach(b=>b.onclick=()=>b.closest('dialog').close())
document.querySelectorAll('.rekey').forEach(b=>b.onclick=()=>{
 if(confirm('Выдать новый личный код для всех ваших историй? Старый код перестанет действовать.'))send('rekey',{},r=>personal(r))
})
$('recover').onsubmit=async e=>{
 e.preventDefault()
 recovering=true;try{const r=await session({recovery:$('personalCode').value});$('restoreBox').close();personal(r,()=>go('stories'))}catch(err){recovering=false;notice(err.message)}
}
$('enter').onsubmit=e=>{e.preventDefault();const code=$('friend').value.trim().toUpperCase();if(!/^[A-Z0-9]{8}$/.test(code))return notice('Нужно 8 символов');go(code)}
$('scenario').onchange=()=>$('premise').hidden=!$('scenario').selectedIndex
for(const id of ['setting','tone'])$(id).onchange=()=>$(id+'Own').hidden=$(id).value!=='Свой'
const option=id=>$(id).value==='Свой'?$(id+'Own').value:$(id).value
function describeRules(rules,full,setting){
 if(full)return 'Можно предложить любое действие. Мастер решит, нужен ли бросок или придётся обсудить цену. Стоп-темы остаются в силе.'
 if(setting==='S.T.A.L.K.E.R.'&&rules==='Редкие аномалии')return 'Для поиска аномалий используйте детектор. Берегите патроны и следите за радиацией.'
 if(rules==='Редкие аномалии')return 'Заклинаний нет. Найдите старый жетон и попробуйте приложить его к двери или турникету. Сама по себе двадцатка ничего необычного не вызывает.'
 if(rules==='Фэнтези')return 'У каждого героя есть своя способность. Используйте её название в действии.'
 return 'Без магии. Профессиональный навык с подходящим снаряжением даёт +2 к проверке. Слухи остаются слухами.'
}
function hint(){
 $('loreBox').hidden=!['Наруто','Skyrim','S.T.A.L.K.E.R.'].includes($('setting').value)
 put('loreHint',$('full').checked?'Полная импровизация имеет приоритет над лором.':['Известные правила и происхождение мира обязательны.','Можно придумывать совместимые кланы, техники и события.','Можно изменить историю и устройство мира.'][$('lore').selectedIndex])
 put('ruleHelp',describeRules($('rules').value,$('full').checked,option('setting')))
}
$('lore').onchange=hint
const places=new Map([
 ['S.T.A.L.K.E.R.',{
  rules:'Редкие аномалии',name:'Зона · Голос с пятого поста',
  opening:'На рассвете в Зоне ваш отряд ловит сигнал с заброшенного пятого поста. Голос проводника просит забрать полевой журнал до следующего выброса. Сам проводник сидит у вашего костра и клянётся, что потерял рацию неделю назад. В грязи у костра свежие следы. С чего начнёте?'
 }],
 ['Наруто',{
  rules:'Фэнтези',name:'Наруто · Печать дождя',
  opening:'На первой совместной миссии ваш отряд шиноби должен доставить свиток в горную деревню. У моста вас ждут два посланника с одинаковой печатью чакры. Один требует сжечь свиток, другой просит передать его ребёнку на том берегу. До начала ливня осталось несколько минут. Как проверите, кому доверять?'
 }],
 ['Skyrim',{
  rules:'Фэнтези',name:'Skyrim · Третий удар',
  opening:'В горах Скайрима метель отрезала посёлок рудокопов от тракта. Из запечатанного нордского кургана дважды ударили в колокол. Кузнец говорит, что после третьего удара под лёд уходит целый дом. В снегу у порога вы находите тёплый бронзовый ключ. Где будете искать источник звука?'
 }]
])
let lastPlace,priorScenario=0,priorRules=''
$('setting').addEventListener('change',()=>{
 const preset=places.get($('setting').value)
 const scenario=$('scenario'),rules=$('rules')
 if(preset&&!lastPlace){
  priorScenario=scenario.selectedIndex
  priorRules=rules.value
 }
 for(const id of ['name','opening']){
  const field=$(id)
  if(!field.value.trim()||field.value===lastPlace?.[id])field.value=preset?.[id]||''
 }
 if(preset){
  rules.value=preset.rules
  scenario.selectedIndex=1
 }else if(lastPlace){
  if(!$('opening').value)scenario.selectedIndex=priorScenario
  if(rules.value===lastPlace.rules)rules.value=priorRules
 }
 if(option('setting')==='Современная Россия'){rules.selectedIndex=0;$('freedom').selectedIndex=0}
 lastPlace=preset
 scenario.onchange()
 hint()
})

$('rules').onchange=$('full').onchange=hint;hint()
$('toggleWorld').onchange=()=>{
 const enabled=$('toggleWorld').checked
 $('toggleWorld').checked=state.world.next??state.world.full
 send('world',{enabled,round:state.round})
}
$('config').onsubmit=e=>{
 e.preventDefault()
 const campaign={lore:$('loreBox').hidden?undefined:$('lore').value,title:$('name').value,custom:!!$('scenario').selectedIndex,opening:$('opening').value,setting:option('setting'),rules:$('rules').value,freedom:$('freedom').value,full:$('full').checked,tone:option('tone'),tropes:[...document.querySelectorAll('fieldset input:checked')].map(i=>i.value),bans:$('bans').value,secrets:$('secrets').value}
 $('create').disabled=true
 send('create',{campaign},r=>{$('setup').close();personal(r,()=>go(r.room))})
 setTimeout(()=>$('create').disabled=false,1600)
}
$('invite').onclick=()=>show('share')
$('settings').onclick=()=>show('details')
for(const [button,field] of [['copy','link'],['copyShort','short'],['copyKey','key']])$(button).onclick=async()=>{
 try{await navigator.clipboard.writeText($(field).value);notice('Скопировано')}
 catch{$(field).select();notice(document.execCommand('copy')?'Скопировано':'Скопируйте выделенный код вручную')}
}
$('close').onclick=()=>$('share').close()
$('toggle').onclick=()=>send('manage',{op:state.closed?'open':'close'})
$('rotate').onclick=()=>{if(confirm('Заменить приглашение? Старый код и ссылка для друзей перестанут действовать.'))send('manage',{op:'rotate'})}
$('reset').onclick=()=>{
 if(confirm('Начать заново? Все герои, действия и журнал этой истории будут сброшены для всей группы. Настройки и код сохранятся.'))send('manage',{op:'reset'},()=>location.reload())
}
if(location.search){notice(location.search.includes('limit')?'Подождите минуту перед следующей попыткой':'Код недействителен, вход закрыт или игра сброшена.');history.replaceState(null,'','/')}
session().then(()=>socket.connect()).catch(e=>put('status',e.message))
$('act').onclick=()=>{
 const kind=$('kind').value,action=$('action').value.trim()||(kind==='зелье'?'Использую '+state.kit:'')
 if(!action)return notice('Опишите действие')
 send('act',{action,kind,round:state.round},()=>notice('Действие принято'))}
$('resolve').onclick=()=>send('resolve',{round:state.round})
socket.on('state',s=>{
 const w=s.world
 const announced=w.next===null?'Полная импровизация '+(w.full?'включена':'выключена'):'С раунда '+(s.round+1)+' полная импровизация будет '+(w.next?'включена':'выключена')
 if(state&&(state.world.full!==w.full||state.world.next!==w.next))notice(announced)
 state=s;$('game').hidden=false
 put('worldInfo',[w.setting||'По сценарию',w.rules,w.freedom,w.lore].filter(Boolean).join(' · '))
 put('change',[announced,w.event].filter(Boolean).join(' · '))
 $('switch').hidden=!s.host
 $('toggleWorld').checked=w.next??w.full
 $('toggleWorld').disabled=s.busy||!!s.pending||s.stage>=8
 put('worldHelp',describeRules(w.rules,w.full,w.setting)+(s.host&&(s.round>1||s.players.some(p=>p.ready))?' Изменения вступят в силу со следующего раунда.':''))
 $('facts').hidden=!s.facts?.length;$('canon').replaceChildren()
 for(const f of s.facts||[])add($('canon'),'p',f)
 $('kind').options[2].textContent=s.kit+' +6 HP'
 $('action').placeholder=w.full?'Предложите действие или новое правило мира…':'Что вы делаете?'
 put('storyName',s.title);$('reset').disabled=s.busy
 $('world').hidden=!!s.guest
 $('invite').hidden=$('admin').hidden=!s.host
 document.querySelector('.top .rekey').hidden=!!s.guest
 if(s.room){
  socket.auth={room:s.room}
  history.replaceState(null,'','/#'+s.room)
 }
 if(s.host){
  $('link').value=location.origin+'/#'+s.code
  $('short').value=s.code
  put('inviteState',s.closed?'Вход закрыт':'Код для друзей')
  put('toggle',s.closed?'Открыть вход':'Закрыть вход')
  put('hint',s.closed?'Действующие игроки могут продолжать.':'Делитесь этой ссылкой или кодом. Личный код оставьте себе.')
  $('summary').replaceChildren()
  const c=s.campaign
  for(const [label,v] of [['Сценарий',c.custom?'Своя история':'Трактир на краю тумана'],['Завязка',c.opening],['Место и эпоха',c.setting],['Соблюдение лора',w.lore],['Правила мира',c.rules],['Свобода повествования',c.freedom],['Тон',c.tone],['Тропы',c.tropes.join(', ')],['Запреты',c.bans],['Тайны Мастера',c.secrets]]){
   if(v){add($('summary'),'small',label);add($('summary'),'p',v)}
  }
 }
 const me=s.players.find(p=>p.id===s.me),end=s.stage>=8&&!s.pending,locked=s.busy||!!s.pending||end
 put('round',end?'Финал':'Раунд '+s.round);put('mode',s.guest?'Выберите свободного героя':s.mode+(s.host?' · Организатор':''))
 $('picker').hidden=!!me||end;$('choices').replaceChildren()
 $('makeHero').disabled=locked||s.players.length>=8
 for(const h of s.heroes.slice(0,8)){
  const taken=s.players.find(p=>p.id===h.id),b=add($('choices'),'button','','choice')
  add(b,'strong',h.name);if(h.origin)add(b,'div',h.origin.values.join(' · '),'muted');add(b,'div',h.role+' · '+h.max+' HP');add(b,'div',h.skill+' · '+h.gear,'talent');add(b,'span',taken?'Играет '+taken.nick:s.stats.map((v,i)=>v.slice(0,3)+' +'+h.bonus[i]).join(' · '))
  b.disabled=!!taken||locked||s.players.length>=8
  b.onclick=()=>{const nick=$('nick').value.trim();if(!nick){$('nick').focus();return notice('Сначала введите ник')}
  send('join',{nick,id:h.id},r=>personal(r))}
 }
 if(s.guest){if(end)notice('История завершена.');return}
 put('chapter',s.stage>=8?'Эпилог':'Глава '+(s.stage+1)+' из 8');put('title',s.scene[0]);put('desc',s.scene[1])
 put('progress',(s.stage===7?(s.custom||w.rules!=='Фэнтези'||w.setting==='Современная Россия'?'Противник · ':'Иста · ')+s.npc.Иста+' HP   ·   Доверие ':s.goal?'Успехи ':'')+(s.goal?s.progress+' / '+s.goal:'')+(s.stage===7&&!s.goal?'0':''))
 $('controls').hidden=end||(!me&&!s.host)
 $('personal').hidden=$('act').hidden=!me||!me.hp||!!s.pending
 $('resolve').hidden=!s.host;$('resolve').disabled=s.busy||!s.players.some(p=>p.ready)
 put('resolve',s.busy?'Мастер думает…':s.pending?'Продолжить рассказ':'Разрешить ход')
 $('act').disabled=locked;put('act',me?.ready?'Заменить действие':'Отправить действие')
 put('info',s.pending?'Броски сохранены. Ожидаем рассказ.':me&&!me.hp?'Герой без сознания':me?.ready?'✓ Действие принято'+(s.host?' · Можно продолжить без остальных':' · Ждём организатора'):'')
 $('sheet').hidden=!me
 if(me){
  const h=s.heroes[me.id],el=$('sheet');el.replaceChildren()
  add(el,'small','Ваш герой · '+h.role);add(el,'h2',h.name);add(el,'div','♥  '+me.hp+' / '+h.max+' HP','hp')
  showRank(s,me,el,h)
  drawRealm(el,s,me)
  const box=add(el,'div','','stats');s.stats.forEach((v,i)=>add(box,'div',v+'  +'+h.bonus[i]))
  add(el,'small',me.profile?'Навыки':w.spec?'Специализация':w.rules==='Фэнтези'?'Способность':'Навык');add(el,'p',h.skill,'talent');add(el,'small','Инвентарь');add(el,'div',me.items.join(' · '),'items')
   {
    const sheet={powers:[...(me.path?.arts||[]),...(me.profile?.fantasy?.powers||[]),...me.growth.learned]}
    if(me.profile?.fantasy)add(el,'p',me.profile.role,'muted')
    if(sheet.powers.length)add(el,'h3','Умения')
    sheet.powers.forEach((power,i)=>{
     const row=add(el,'div','','spell')
     const amount=me.path&&w.rules==='Фэнтези'&&w.setting==='Наруто'?(/тайдзюцу/i.test(power.name)?0:power.kind==='Заклинание'?2:1):me.path&&w.setting==='Skyrim'&&power.kind==='Заклинание'?2:0
     add(row,'small',power.kind+(amount?' · '+(w.setting==='Наруто'?'чакра':'мана')+' −'+amount:''))
     add(row,'h4',power.name)
     add(row,'p',power.effect)
     if(power.limits)add(row,'p',power.limits,'muted')
     const ready=me.readyAt?.[i]||0
     const b=add(row,'button',ready>s.round?'С раунда '+ready:'Применить','outline')
     b.disabled=ready>s.round||locked||!me.hp
     b.onclick=()=>{
      const prefix='Применяю '+power.kind.toLowerCase()+' «'+power.name+'». '
      const draft=$('action').value.replace(/^Применяю (способность|заклинание) «[^»]+»\.\s*/,'')
      $('kind').value='действие';$('action').value=(prefix+draft).slice(0,360)
      $('action').focus();$('action').scrollIntoView({block:'center'})
     }
     if(power.cooldown)add(row,'div','Перезарядка · '+power.cooldown+(power.cooldown===1?' раунд':power.cooldown===5?' раундов':' раунда'),'muted')
    })
   }
  if(me.profile){
   const details=add(el,'details','','bio')
   add(details,'summary','Моя анкета')
   for(const [key,title] of Object.entries(labels)){
    if(me.profile[key]){add(details,'small',title);add(details,'p',me.profile[key])}
   }
   add(details,'button','Сохранить в «Мои герои»','outline').onclick=()=>saveDraft(me.profile)
  }
  $('kind').options[1].disabled=s.stage!==7;$('kind').options[2].disabled=!me.items.includes(s.kit)||me.hp===h.max
  const key=s.round+':'+me.action
  if(key!==last){last=key;$('action').value=me.action;$('kind').value=me.kind}
 }
 put('count','Отряд · '+s.players.filter(p=>p.ready).length+' / '+s.players.length+' готовы')
 $('party').replaceChildren()
 for(const p of s.players){let n=add($('party'),'div','','member');add(n,'b',s.heroes[p.id].name+' · '+p.nick);add(n,'span','Ур. '+p.level+' · '+p.hp+' HP '+(p.ready?'✓':'…'))}
 const l=$('log');l.replaceChildren()
 if(!s.log.length&&!s.pending)add(l,'p','Здесь появятся поступки отряда, броски и рассказ Мастера.','muted')
 for(const e of [...s.log,s.pending].reverse().filter(Boolean)){
  const a=add(l,'article','');add(a,'h3','Раунд '+e.round)
  e.actions.forEach(x=>add(a,'div',x,'line'));const box=add(a,'div','','dice');e.results.forEach(x=>add(box,'div',x));add(a,'p',e.story||'Мастер пишет…')
 }
})



// Справочник открывается поверх игры, не меняя соединение и черновик хода.
const guideTabs=[...document.querySelectorAll('#featureBook [role=tab]')]
function guideTab(index){
 guideTabs.forEach((tab,i)=>{
  tab.setAttribute('aria-selected',String(index===i))
  tab.tabIndex=index===i?0:-1
  $(tab.getAttribute('aria-controls')).hidden=index!==i
 })
 document.querySelector('.guideBody').scrollTop=0
 guideTabs[index].focus()
}
guideTabs.forEach((tab,i)=>{
 tab.onclick=()=>guideTab(i)
 tab.onkeydown=e=>{
  const n=guideTabs.length
  const next={ArrowLeft:(i+n-1)%n,ArrowRight:(i+1)%n,Home:0,End:n-1}[e.key]
  if(next!==undefined){e.preventDefault();guideTab(next)}
 }
})
$('guideMode').onchange=()=>put('guideAnswer',[
 'Заклинание недоступно. Ход не потрачен. Попробуйте осмотреть механизм или позвать дежурного.',
 'Заклинание по желанию недоступно. Но найденный старый жетон может открыть необычный проход. Одна лишь двадцатка аномалию не вызовет.',
 'Проверьте способность на карточке героя. Если нужного заклинания нет, выберите доступное действие.',
 'Мастер примет заявку. Например, он может назначить проверку разума. При успехе турникет начнёт открываться в ответ на вежливое приветствие.'
][$('guideMode').selectedIndex])
$('guideMode').onchange()
$('featuresButton').onclick=()=>{
 show('featureBook')
 guideTab(guideTabs.findIndex(tab=>tab.tabIndex===0))
}
if(route==='features'){
 $('featureBook').onclose=()=>history.replaceState(null,'','/')
 $('featuresButton').click()
}


const labels={age:'Возраст',looks:'Внешность',past:'Предыстория',traits:'Характер',fear:'Страхи и ограничения',goal:'Мотивация',secret:'Личная тайна'}
const fields=['name','age','role','looks','past','traits','fear','goal','secret','skills','gear']
const field=k=>$('c'+k[0].toUpperCase()+k.slice(1))
function parseList(value){
 const items=[]
 let start=0,depth=0
 for(let i=0;i<value.length;i++){
  const c=value[i]
  if(c==='('||c==='['||c==='«')depth++
  if(c===')'||c===']'||c==='»')depth=Math.max(0,depth-1)
  if(c===','&&/\d/.test(value[i-1])&&/\d/.test(value[i+1]))continue
  if(c==='\n'||(!depth&&(c===','||c===';'||c==='，'))){
   items.push(value.slice(start,i).trim());start=i+1
   if(c==='\n')depth=0
  }
 }
 items.push(value.slice(start).trim())
 return items.filter(Boolean)
}
function checkList(k,submit=false){
 const el=field(k),title=k==='gear'?'Снаряжение':'Навыки'
 const items=parseList(el.value),keys=items.map(x=>x.toLowerCase())
 let error=''
 if(!items.length&&submit)error='добавьте хотя бы один пункт.'
 else if(items.length>3)error='получилось '+items.length+' пунктов. Оставьте до трёх. Уточнения с запятыми заключите в скобки.'
 else for(const [i,x] of items.entries()){
  const first=keys.indexOf(keys[i])
  if(x.length<2||x.length>160)error='пункт №'+(i+1)+' содержит '+x.length+' симв. Допустимо от 2 до 160.'
  else if(first!==i)error='пункт №'+(i+1)+' повторяет пункт №'+(first+1)+'.'
  if(error)break
 }
 el.setAttribute('aria-invalid',String(!!error))
 put(k+'Hint',error?'«'+title+'» — '+error:'Пунктов '+items.length+' из 3'+(items.length?' · Символов в каждом — '+items.map(x=>x.length).join(', '):''))
 return error?null:items
}
for(const k of ['skills','gear'])field(k).oninput=()=>checkList(k)
const attr=['Сила','Ловкость','Разум','Влияние']
let scores=[2,2,2,2],draftVersion=0
function drawPoints(){
 const left=8-scores.reduce((a,b)=>a+b,0)
 put('budget','Осталось '+left)
 put('hpPreview','Здоровье · '+(10+scores[0]+Math.floor(scores[1]/2))+' HP (10 + сила + половина ловкости вниз)')
 $('points').replaceChildren()
 attr.forEach((v,i)=>{
  const panel=add($('points'),'div','','counter')
  add(panel,'span',v)
  for(const delta of [-1,1]){
   const b=add(panel,'button',delta===1?'+':'−','outline')
   b.type='button';b.disabled=delta===1?left===0||scores[i]===4:scores[i]===0
   b.setAttribute('aria-label',(delta===1?'Добавить · ':'Убавить · ')+v)
   b.onclick=()=>{scores[i]+=delta;drawPoints()}
   if(delta===-1)add(panel,'b','+'+scores[i])
  }
 })
}
const canPick=()=>state&&state.me===undefined&&state.stage<8&&state.players.length<8
function populate(data={}){
 fillRealm(data)
 fillFantasy(data.fantasy)
 if(state?.world.spec){
  $('idea').placeholder=state.world.spec.hint
  const zone=state.world.setting==='S.T.A.L.K.E.R.'
  if(zone){$('cSkills').placeholder='Поиск артефактов, выживание';$('cGear').placeholder='Аптечка, компас';$('cRole').placeholder='Проводник'}
  if(state.world.setting==='Наруто'){$('cSkills').placeholder='Разведка, скрытность';$('cGear').placeholder='Кунай, свиток'}
 }
 for(const k of fields)field(k).value=Array.isArray(data[k])?data[k].join(', '):data[k]??''
 checkList('skills');checkList('gear')
 scores=[...(data.bonus||[2,2,2,2])];drawPoints()
}
function editor(data){
 draftVersion++
 $('library').close()
 populate(data)
 $('idea').value=''
 $('heroNick').value=$('nick').value
 $('alias').hidden=$('pickCharacter').hidden=$('generator').hidden=!canPick()
 put('generate',state?.ai?'Создать с ИИ':'Заполнить по шаблону')
 $('generate').disabled=false
 put('genHelp',state?.ai?'Описание и настройки мира отправятся настроенному провайдеру ИИ. Черновик можно изменить до входа.':'В локальном режиме доступен шаблон без обращения к ИИ.')
 show('editor');$('editor').scrollTop=0
}
$('makeHero').onclick=$('blankHero').onclick=()=>editor()
$('fromLibrary').onclick=$('myHeroes').onclick=()=>send('library',{},r=>{
 const list=$('savedHeroes');list.replaceChildren()
 if(!r.profiles.length)add(list,'p','Пока нет сохранённых героев. Создайте первую анкету здесь или с помощью ИИ в комнате.','muted')
 for(const profile of r.profiles){
  const block=add(list,'article','')
  add(block,'strong',profile.name)
  if(profile.fantasy)add(block,'div',profile.fantasy.race+' · '+profile.fantasy.archetype)
  add(block,'div',profile.role+' · '+profile.age+' · '+profile.skills.join(', '),'talent')
  add(block,'button',canPick()?'Выбрать героя':'Открыть анкету','outline').onclick=()=>editor(profile)
 }
 show('library')
})
$('generate').onclick=()=>{
 const idea=$('idea').value.trim()
 if(idea.length<3)return notice('Опишите идею героя')
 if(fields.some(k=>field(k).value)&&!confirm('Заменить текущий черновик новой анкетой?'))return
 const version=draftVersion
 $('generate').disabled=true;put('generate','Создаём героя…')
 send('generate',{idea,origin:chosenOrigin()},r=>{
  if(version!==draftVersion||!$('editor').open)return
  populate(r.profile);notice('Анкета готова. Проверьте её перед входом.')
 },()=>{if(version===draftVersion){$('generate').disabled=false;put('generate',state?.ai?'Создать с ИИ':'Заполнить по шаблону')}})
}
function saveDraft(profile){
 send('library',{},r=>{
  const previous=r.profiles.find(p=>p.name.toLowerCase()===profile.name.toLowerCase())
  if(previous?.fantasy&&!profile.fantasy&&state&&state.world.rules!=='Фэнтези')return notice('Чтобы сохранить немагическую версию отдельно, измените имя героя.')
  if(previous&&!confirm('Обновить сохранённую анкету с таким именем? В действующих партиях ничего не изменится.'))return
  send('saveHero',{profile},resp=>personal(resp,()=>notice('Анкета сохранена в «Мои герои»')))
 })
}
$('characterForm').onsubmit=e=>{
 e.preventDefault()
 const profile={bonus:scores,origin:chosenOrigin()}
 if($('isFantasy').checked){
  const powers=[...$('powers').children].map(el=>({
   kind:el.querySelector('select').value,name:el.querySelector('.powerName').value.trim(),effect:el.querySelector('textarea').value.trim(),limits:el.querySelector('.limits').value.trim(),cooldown:Number(el.querySelector('[type=number]').value)
  }))
  if(new Set(powers.map(a=>a.name.toLowerCase().replace(/ё/g,'е'))).size!==powers.length)return notice('Дайте умениям разные названия.')
  profile.fantasy={race:originValue('race'),archetype:originValue('archetype'),powers}
  if(!profile.role)profile.role=profile.fantasy.archetype
 }
 for(const k of fields){
  const val=field(k).value.trim()
  if(k==='gear'||k==='skills'){
   const items=checkList(k,true)
   if(!items){
    field(k).focus();field(k).scrollIntoView({block:'center'})
    return
   }
   profile[k]=items
  }else profile[k]=k==='age'?Number(val):k==='role'&&!val&&profile.fantasy?profile.fantasy.archetype:val
 }
 if(scores.reduce((a,b)=>a+b,0)!==8)return notice('Распределите все 8 очков')
 if(e.submitter!==$('pickCharacter'))return saveDraft(profile)
 const nick=$('heroNick').value.trim()
 if(!nick){$('heroNick').focus();return notice('Введите ник для комнаты')}
 send('custom',{profile,nick},r=>{$('editor').close();personal(r)})
}

function originValue(id){
 return $(id+'Own').hidden?$(id).value:$(id+'Own').value.trim()
}
for(const id of ['race','archetype']){
 $(id).onchange=()=>{
  const own=$(id+'Own'),custom=$(id).selectedIndex===$(id).options.length-1
  own.hidden=!custom;own.required=custom;own.disabled=!custom
 }
}
function fantasyForm(){
 const active=$('isFantasy').checked
 $('fantasyFields').hidden=$('fantasyFields').disabled=!active
 $('cRole').required=!active
 $('cRole').placeholder=active?'Можно оставить пустым — возьмём класс':'Электрик метро'
 $('cSkills').placeholder=active?'Следопытство, алхимия, дипломатия':'Электрика, ремонт, переговоры'
 $('cGear').placeholder=active?'Посох, плащ, компас':'Мультиметр, фонарь, отвёртка'
 $('idea').placeholder=active?'Эльфийка, маг стекла. Читает воспоминания зеркал.':'Михаил, электрик метро. Ищет брата.'
}
function fillFantasy(sheet){
 $('fantasyChoice').hidden=!!state
 $('isFantasy').checked=state?state.world.rules==='Фэнтези':!!sheet
 for(const id of ['race','archetype']){
  const select=$(id),value=id==='race'&&select.lastElementChild.disabled&&![...select.options].some(o=>o.value===sheet?.race)?undefined:sheet?.[id]
  select.selectedIndex=0;$(id+'Own').value=''
  if(value){
   select.value=value
   if(select.selectedIndex<0||select.selectedIndex===select.options.length-1){
    select.selectedIndex=select.options.length-1
    $(id+'Own').value=value
   }
  }
  select.onchange()
 }
 $('powers').replaceChildren()
 for(const a of sheet?.powers||[])powerRow(a)
 fantasyForm();powerLimit()
}
function powerLimit(){
 $('addSpell').disabled=$('addPower').disabled=$('powers').childElementCount>=6
}
function powerRow(a,target=null,allowMagic=true){
 if(!target&&$('powers').childElementCount>=6)return
 const el=add(target||$('powers'),'div','','powerEditor')
 const top=add(el,'div','','row')
 const kind=add(top,'select','')
 kind.setAttribute('aria-label','Тип умения')
 for(const v of (allowMagic?['Способность','Заклинание']:['Способность']))add(kind,'option',v)
 kind.value=a.kind
 const remove=add(top,'button','Убрать','plain');remove.type='button'
 if(target)remove.remove()
 remove.onclick=()=>{el.remove();powerLimit()}
 const input=(title,tag,cl,value,max,min,placeholder)=>{
  const label=add(el,'label',title)
  const field=add(label,tag,'',cl)
  field.value=value||'';field.maxLength=max;field.minLength=min;field.required=min>0;field.placeholder=placeholder
  return field
 }
 const name=input('Название','input','powerName',a.name,48,2,allowMagic?'Голос стекла':'Чуткий слух')
 input('Как работает','textarea','effect',a.effect,300,3,allowMagic?'Слышу последнюю фразу, произнесённую возле окна.':'По звуку определяю, сколько людей за дверью.')
 input('Условия и ограничения','input','limits',a.limits,140,0,allowMagic?'Нужно коснуться целого стекла.':'Вокруг должно быть тихо.')
 const cooldown=add(add(el,'label','Сколько раундов ждать после попытки'),'input','')
 cooldown.type='number';cooldown.min=0;cooldown.max=5;cooldown.required=true;cooldown.value=a.cooldown??0
 if(target)return
 powerLimit()
 if($('editor').open&&!a.name)name.focus()
}
$('isFantasy').onchange=fantasyForm
$('addPower').onclick=()=>powerRow({kind:'Способность'})
$('addSpell').onclick=()=>powerRow({kind:'Заклинание'})

function showRank(s,me,el,h){
 const r=me.rank,available=r.statsLeft+r.powersLeft
 const panel=add(el,'div','','levelPanel')
 add(panel,'strong','Уровень '+r.level)
 add(panel,'span',r.xp+(r.next?' / '+r.next:'')+' опыта')
 const meter=add(panel,'progress','')
 meter.max=r.next?r.next-r.base:1;meter.value=r.next?r.xp-r.base:1
 meter.setAttribute('aria-label','До следующего уровня')
 if(!r.next)add(panel,'small','Высший уровень')
 const dlg=$('upgrade'),wrap=$('growthChoices')
 if(!available||s.busy||s.pending||me.ready){
  if(dlg.open)dlg.close()
  if(available)add(panel,'p','Выбор улучшений откроется после раунда.','muted')
  return
 }
 const btn=add(panel,'button','Улучшить героя · '+available)
 btn.onclick=()=>show('upgrade')
 const key=[s.room,me.id,s.round,r.revision,r.level].join('/')
 if(wrap.dataset.key===key)return
 wrap.dataset.key=key
 const prev=wrap.querySelector('.training')
 wrap.replaceChildren()
 add(wrap,'small',h.name+' · уровень '+r.level)
 add(wrap,'p','Выбор действует до конца этой истории. Вернуться к нему можно до отправки действия.')
 function pick(container,title,choice){
  const button=add(container,'button',title,'outline')
  button.onclick=()=>{
   if(!confirm(title+'? Изменить выбор потом нельзя.'))return
   button.disabled=true
   send('upgrade',{round:s.round,revision:r.revision,choice},()=>notice('Герой улучшен'),()=>button.disabled=false)
  }
 }
 if(r.statsLeft){
  add(wrap,'h3','Характеристики · очков '+r.statsLeft)
  const grid=add(wrap,'div','','boostGrid')
  s.stats.forEach((v,i)=>pick(grid,v+' +'+h.bonus[i]+' → +'+(h.bonus[i]+1),i))
 }
 if(r.powersLeft){
  add(wrap,'h3','Новые умения · очков '+r.powersLeft)
  add(wrap,'p','+2 к проверке при применении. Бонус не складывается с навыком.','muted')
  if(prev&&prev.dataset.remaining===String(r.powersLeft)&&prev.dataset.hero===h.name&&prev.dataset.round===String(s.round)){
   wrap.append(prev)
  }else trainingPanel(wrap,s,me)
  const training=wrap.querySelector('.training')
  training.dataset.round=s.round
  training.dataset.remaining=r.powersLeft
  training.dataset.hero=h.name
  add(wrap,'h3','Готовые умения')
  for(const power of me.options){
   const row=add(wrap,'div','','spell')
   add(row,'small',power.kind+' · перезарядка '+power.cooldown+(power.cooldown===1?' раунд':' раунда'))
   add(row,'h4',power.name);add(row,'p',power.effect);add(row,'p',power.limits,'muted')
   pick(row,'Изучить «'+power.name+'»',power.name)
  }
 }
}

function trainingPanel(wrap,s,me){
 const box=add(wrap,'div','','training')
 const controls=add(box,'div','','boostGrid')
 const manual=add(controls,'button','Придумать умение','outline')
 const generate=add(controls,'button',s.ai?'Предложить с ИИ':'Варианты Мастера')
 add(box,'p','Можно изменить любой вариант. Очко спишется только при изучении.','muted')
 const form=add(box,'form','','learnForm')
 form.hidden=true
 const editor=add(form,'div','')
 const save=add(form,'button','Изучить за 1 очко')
 const cards=add(box,'div','','suggestions')
 cards.setAttribute('aria-live','polite')
 const fill=a=>{
  editor.replaceChildren()
  form.hidden=false
  powerRow(a,editor,s.world.rules==='Фэнтези')
  editor.querySelector('input').focus()
  form.scrollIntoView({block:'nearest'})
 }
 manual.onclick=()=>{
  if(form.hidden)fill({kind:'Способность',cooldown:1})
  else editor.querySelector('input').focus()
 }
 form.onsubmit=e=>{
  e.preventDefault()
  const read=selector=>editor.querySelector(selector).value.trim()
  const choice={kind:read('select'),name:read('.powerName'),effect:read('.effect'),limits:read('.limits'),cooldown:Number(read('[type=number]'))}
  if(choice.name.length<2||choice.effect.length<3)return notice('Заполните название и описание.')
  if(!confirm('Изучить «'+choice.name+'» за 1 очко? Изменить выбор потом нельзя.'))return
  save.disabled=true
  send('upgrade',{round:s.round,revision:state.players.find(p=>p.id===me.id).rank.revision,choice},()=>notice('Изучено умение «'+choice.name+'»'),()=>save.disabled=false)
 }
 generate.onclick=()=>{
  generate.disabled=true
  generate.textContent='Подбираю умения…'
  send('suggest',{round:s.round},({ideas})=>{
   cards.replaceChildren()
   for(const a of ideas){
    const row=add(cards,'div','','spell')
    add(row,'small',a.kind+' · перезарядка в раундах — '+a.cooldown)
    add(row,'h4',a.name);add(row,'p',a.effect)
    if(a.limits)add(row,'p',a.limits,'muted')
    if(a.why)add(row,'p',a.why,'talent')
    add(row,'button','Выбрать и изменить','outline').onclick=()=>{
     if(!form.hidden&&editor.querySelector('.powerName').value&&!confirm('Заменить текущий черновик?'))return
     fill(a)
    }
   }
   cards.scrollIntoView({block:'nearest'})
  },()=>{generate.disabled=false;generate.textContent=cards.childElementCount?'Другие варианты':s.ai?'Предложить с ИИ':'Варианты Мастера'})
 }
}

let savedOrigin
function fillRealm(data){
 const w=state?.world,r=w?.spec,el=$('realmEditor')
 savedOrigin=data.origin
 el.replaceChildren()
 el.hidden=el.disabled=!r
 if(!r)return
 add(el,'legend',w.setting+' · '+w.lore)
 const strict=w.lore==='Строгий канон'&&!w.full
 const previous=data.origin?.world===w.setting?data.origin.values:[]
 r.labels.forEach((label,i)=>{
  const node=add(el,'label',label)
  const select=add(node,'select','','origin')
  const list=r.lists[i]
  for(const name of list)add(select,'option',name)
  if(!strict)add(select,'option','Свой вариант')
  const own=add(node,'input','')
  own.placeholder=label;own.maxLength=46;own.minLength=2
  select.onchange=()=>{
   const custom=select.value==='Свой вариант'
   own.hidden=own.disabled=!custom;own.required=custom
  }
  if(list.includes(previous[i]))select.value=previous[i]
  else if(previous[i]&&!strict){select.value='Свой вариант';own.value=previous[i]}
  select.onchange()
 })
 for(const [id,values,other] of [['race',r.races,'Своя'],['archetype',r.classes,'Свой']]){
  const select=$(id);select.replaceChildren()
  for(const text of [...values,other])add(select,'option',text)
  if(id==='race'&&strict)select.lastElementChild.disabled=true
 }
 add(el,'p',w.setting==='Наруто'?'Вы начинаете в ранге генина. Техника стихии и приём клана появятся в листе автоматически.':w.setting==='Skyrim'?'Расовый дар и базовая магия школы выдаются при входе. Слова силы открываются при повышении уровня.':'Снаряжение включает детектор и карабин. Ищите артефакты и выполняйте задания группировки.','muted')
}
function chosenOrigin(){
 const w=state?.world
 if(!w)return savedOrigin
 if(!w.spec)return
 return {world:w.setting,values:[...$('realmEditor').querySelectorAll('select')].map(e=>e.value==='Свой вариант'?e.nextElementSibling.value.trim():e.value)}
}
function drawRealm(el,s,me){
 const x=me.path,w=s.world
 if(!x)return
 const box=add(el,'div','','worldbox path')
 const zone=w.setting==='S.T.A.L.K.E.R.',ninja=w.setting==='Наруто'
 add(box,'small',w.setting+' · '+w.lore)
 add(box,'h4',x.origin.values.join(' · '))
 const line=(label,value)=>{const row=add(box,'div','','pathLine');add(row,'span',label);add(row,'strong',String(value))}
 if(ninja&&w.rules==='Фэнтези')line('Ранг',x.rank)
 if(zone){
  line('Патроны',x.ammo);line('Радиация',x.dose);line('Артефакты',x.relics);line('Награда',x.cash)
  add(box,'p','Облучение снижает бросок до −3. Для очистки выберите «Дезактивация».','muted')
 }else if(w.rules==='Фэнтези'){
  line(ninja?'Чакра':'Мана',x.energy+' / '+(5+me.rank.level))
  if(!ninja)line('Слова силы',x.words+' / 3')
  add(box,'p','Обычная проверка восстанавливает 1 ед. энергии.','muted')
 }
 if(x.armor)line('Броня',x.armor)
 line('Репутация',x.rep)
}
