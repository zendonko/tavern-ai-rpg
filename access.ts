import {randomBytes,randomInt,createHash} from 'node:crypto'
import type {DatabaseSync} from 'node:sqlite'
import express from 'express'
import type {IncomingMessage} from 'node:http'
import type {Server} from 'socket.io'
export const token=()=>randomBytes(32).toString('hex')
export const hash=(v:string)=>createHash('sha256').update(v).digest('hex')
const alphabet='ACDEFGHJKMNPQRTUVWXY34679'
const generate=(n:number)=>Array.from({length:n},()=>alphabet[randomInt(alphabet.length)]).join('')
export function invite(db:DatabaseSync){
 let value:string
 do{value=generate(8)}while(db.prepare('SELECT 1 FROM invites WHERE code=?').get(value))
 db.prepare('INSERT INTO invites VALUES(?)').run(value)
 return value
}
export function sessions(db:DatabaseSync,app:express.Express,io:Server,quota:(k:string,n:number)=>boolean){
 db.exec('CREATE TABLE IF NOT EXISTS accounts(uid TEXT PRIMARY KEY, sid TEXT UNIQUE, recovery TEXT UNIQUE); CREATE TABLE IF NOT EXISTS invites(code TEXT PRIMARY KEY)')
 const sid=(req:IncomingMessage)=>hash(req.headers.cookie?.match(/(?:^|; *)tavern=([a-f0-9]{64})(?:;|$)/)?.[1]||'')
 function user(req:IncomingMessage){return db.prepare('SELECT uid FROM accounts WHERE sid=?').get(sid(req))?.uid as string|undefined}
 function issue(uid:string){
  const recovery=generate(24).match(/.{4}/g)!.join('-')
  db.prepare('UPDATE accounts SET recovery=? WHERE uid=?').run(hash(recovery),uid)
  return recovery
 }
 app.post('/session',express.json({limit:1024}),(req,res)=>{
  res.set('Cache-Control','no-store')
  if(req.get('X-Tavern')!=='1'||!quota('session'+req.socket.remoteAddress,160)){res.sendStatus(429);return}
  let uid=user(req)
  const key=token(),rec=req.body?.recovery
  if(rec!==undefined){
   if(typeof rec!=='string'||!quota('recover'+req.socket.remoteAddress,12)){res.sendStatus(429);return}
   const previous=db.prepare('SELECT uid FROM accounts WHERE recovery=?').get(hash(rec.trim().toUpperCase()))
   if(!previous){res.sendStatus(403);return}
   uid=String(previous.uid)
   db.prepare('UPDATE accounts SET sid=?,recovery=NULL WHERE uid=?').run(hash(key),uid)
   io.in('u:'+uid).disconnectSockets(true)
  }else if(uid){res.json({});return}
  else{
   uid=token()
   db.prepare('INSERT INTO accounts VALUES(?,?,NULL)').run(uid,hash(key))
  }
  res.cookie('tavern',key,{httpOnly:true,secure:req.secure||req.get('x-forwarded-proto')==='https',sameSite:'lax',maxAge:365*86400000,path:'/'})
  res.json(rec!==undefined?{recovery:issue(uid)}:{})
 })
 return {user,issue,first:(uid:string)=>db.prepare('SELECT recovery FROM accounts WHERE uid=?').get(uid)?.recovery?undefined:issue(uid)}
}
