import {mode} from './lore.js'
import {z} from 'zod'
import type {Game} from './game.js'
import {scenes} from './game.js'
const field=(n:number)=>z.string().trim().max(n).default('')
export const campaign=z.strictObject({
 lore:mode.optional(),custom:z.boolean().default(false),title:field(80),opening:field(700),
 rules:z.enum(['Строгий реализм','Редкие аномалии','Фэнтези']).default('Строгий реализм'),
 freedom:z.enum(['Строго','Гибко','Похуй, импровизируй']).default('Строго'),
 full:z.boolean().default(false),setting:field(100),tone:field(100),tropes:z.array(z.string().max(60)).max(8).default([]),
 bans:field(500),secrets:field(750)
}).transform(c=>({...c,title:c.title||(c.custom?'Своя история':'Трактир на краю тумана'),
 opening:c.custom?(c.opening||'На пороге лежит письмо без обратного адреса.'):''
}))
export type Campaign=z.output<typeof campaign>
export const chapters=['Завязка','Первая улика','Скрытый путь','Поворот','Сложный выбор','Цена правды','Последний рубеж','Противостояние','Договор','Победа','Поражение']
export function scene(g:Game){
 if(!g.campaign.custom){
  if(g.current)return [chapters[g.stage],g.current]
  if(g.campaign.rules==='Фэнтези'&&g.campaign.setting!=='Современная Россия')return scenes[g.stage]
  const modern=g.campaign.setting==='Современная Россия'
  const story=[
   (modern?'Россия, наши дни. На выезде из районного центра в придорожном кафе «Трактир»':'В трактире у переправы')+' из-за густого тумана застряли путники. Курьер исчез. Под его тарелкой виден край записки. Осмотрите стол или поговорите с хозяйкой.',
   'Под тарелкой — квитанция с адресом переправы. На обороте несколько цифр. Выясните, что они означают.',
   'Цифры совпали с номером ящика у причала. Крышка заела. Как его открыть?',
   'Внутри лежит список нелегальных рейсов. Из соседнего склада доносится стук. Найдите его источник.',
   'Курьер заперт на складе. Он пытался помешать перевозчику уничтожить документы. Помогите ему выйти.',
   'Уцелели две разные копии журнала рейсов. Определите, какая была подменена.',
   'К причалу спешит перевозчик. Решите, как сохранить доказательства до его прихода.',
   'Перевозчик требует отдать журнал. Убедите его признаться или остановите силой.',
   'Перевозчик согласился дать показания. Туман рассеивается, курьер возвращается к дороге.',
   'Сопротивление сломлено. Все записи о рейсах сохранены, курьер в безопасности.',
   'Журнал пропал вместе с перевозчиком. История закончилась.'
  ]
  return [chapters[g.stage],story[g.stage]]
 }
 const hints=[g.campaign.opening,'Что в найденной улике кажется странным?','Как попасть туда, куда ведёт след?','Кто ещё знает правду?','Чем вы готовы рискнуть ради ответа?','Найдите способ проверить догадку.','Как добраться до источника угрозы?','Договоритесь или выберите атаку.','Вы нашли мирное решение.','Опасность отступила.','Отряд потерпел поражение.']
 return [chapters[g.stage],g.current||hints[g.stage]]
}
export const actorFor=(g:Game)=>g.campaign.custom?'угроза':g.stage===7?'иста':'туман'
export function isPrivate(text:string,c:Campaign){
 const norm=(s:string)=>s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,'')
 const output=norm(text)
 return c.secrets.split(/[\n;.!?]/).some(line=>norm(line).length>0&&output.includes(norm(line)))
}
