import {DatabaseSync} from 'node:sqlite'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {createHash,randomBytes} from 'node:crypto'
import app from './dist/server/index.js'
const db=new DatabaseSync(':memory:')
for(const f of fs.readdirSync('drizzle').sort())db.exec(fs.readFileSync('drizzle/'+f,'utf8'))
const names=['coordinator','faculty1','faculty2','faculty3','faculty4','faculty5']
const env={MAIL_KEY:randomBytes(32).toString('base64'),STAFF_HASHES:JSON.stringify(Object.fromEntries(names.map(n=>[n,createHash('sha256').update(n+'-mock').digest('hex')]))),DB:{prepare(q){const stmt=db.prepare(q);let args=[];return{bind(...params){args=params;return this},first(){return stmt.get(...args)},all(){return{results:stmt.all(...args)}},run(){return stmt.run(...args)}}},batch(a){return a.map(s=>s.run())}}}
let code
const confirmations=[]
global.fetch=async(url,opt)=>{
 assert.equal(url,'https://api.brevo.com/v3/smtp/email')
 const message=JSON.parse(opt.body)
 if(message.htmlContent){
   confirmations.push(message)
   if(message.to[0].email==='leader3@example.org')return new Response('{}',{status:503})
 }else code=message.textContent.match(/[0-9]{6}/)[0]
 return new Response('{}')
}
async function call(path,data,cookie='',expected=200){
const r=await app.fetch(new Request('https://test.local/api/'+path,{method:data?'POST':'GET',headers:{origin:'https://test.local',cookie,'content-type':'application/json'},body:JSON.stringify(data)}),env)
const json=await r.json()
assert.equal(r.status,expected,path+JSON.stringify(json))
return r.headers.get('set-cookie')?.split(';')[0]||json
}
const email='test@example.org'
await call('code',{email},'',403)
await call('teams',undefined,'',401)
const sessions=[]
for(const user of names)sessions.push(await call('login',{user,password:user+'-mock'}))
const setup={sender:email,secret:'test-credential-placeholder'}
await call('setup',setup,sessions[1],403)
await call('setup',setup,sessions[0])
await call('setup',{code},sessions[0])
assert((await call('config')).open)
const data={name:'test',email,domain:0,members:[1,2,3].map(year=>({name:'sample',roll:String(year),year}))}
// Reproduce the removed dummy team in this isolated in-memory database.
db.exec("INSERT INTO teams(name,domain,leader,members,created) VALUES('dummy',3,'dummy@example.org','[]',datetime('now')); DELETE FROM teams WHERE id=1")
assert.equal(db.prepare("SELECT seq FROM sqlite_sequence WHERE name='teams'").get().seq,1)
await call('code',{email})
await call('register',{...data,code:'000000'},'',400)
assert.equal(confirmations.length,0)
assert.deepEqual(await call('register',{...data,code}),{id:1,confirmationSent:true})
assert.equal(confirmations.length,1)
assert.deepEqual(confirmations[0].to,[{email}])
assert.match(confirmations[0].textContent,/Blockchain & Cyber Security/)
assert.match(confirmations[0].htmlContent,/Blockchain &amp; Cyber Security/)
await call('register',{...data,code},'',400)
await call('code',{email:'expired@example.org'})
db.exec('UPDATE otp SET expires=0')
await call('register',{...data,email:'expired@example.org',code},'',400)
db.exec("UPDATE teams SET abstract='[]'")
for(let i=0;i<sessions.length;i++){
const {rows,domain}=await call('teams',undefined,sessions[i])
assert.equal(domain,i-1)
assert.equal(rows.length,i<2?1:0)
if(i===1)assert(!rows[0].leader)
await call('logout',{},sessions[i])
await call('teams',undefined,sessions[i],401)
}
await call('code',{email})
await call('register',{...data,code},'',409)
assert.equal(confirmations.length,1)
for(const id of [2,3]){
 const leader='leader'+id+'@example.org'
 await call('code',{email:leader})
 const members=[3,2,1,4,2].slice(0,id+2).map((year,i)=>({year,name:'Test '+i,roll:'ix-test-'+i}))
 const result=await call('register',{...data,name:'Team <'+id+'>',domain:3,members,email:leader,code})
 assert.deepEqual(result,{id,confirmationSent:id===2})
 const msg=confirmations.at(-1)
 assert.deepEqual(msg.to,[{email:leader}])
 assert(msg.subject.includes('IX-'+id))
 assert(msg.textContent.includes('Team <'+id+'>'))
 assert(msg.htmlContent.includes('Team &lt;'+id+'&gt;'))
 assert(msg.textContent.includes('Health & Agriculture'))
 assert(!msg.textContent.includes(code))
 for(const [i,m] of members.entries()){
  assert(msg.textContent.includes([i?'Member '+(i+1):'Team leader',m.name,'Roll number '+m.roll.toUpperCase(),'Year '+m.year].join(' · ')))
  assert(msg.htmlContent.includes(m.roll.toUpperCase()))
 }
}
assert.equal(confirmations.length,3)
assert.deepEqual(db.prepare('SELECT id FROM teams ORDER BY id').all().map(row=>row.id),[1,2,3])
console.log('Passed IX-1 after dummy removal, duplicate rejection, IX-2, IX-3, login, domain, setup, OTP and logout tests.')
