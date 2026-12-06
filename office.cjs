// Local, single-operator SQLite edition. Never expose this loopback server to the internet.
const {DatabaseSync}=require('node:sqlite'),fs=require('node:fs'),path=require('node:path'),http=require('node:http'),crypto=require('node:crypto')
const folder=process.env.SK_DATA||path.join(require('node:os').homedir(),'SK-Office-Data')
fs.mkdirSync(folder,{recursive:true})
const db=new DatabaseSync(path.join(folder,'school.sqlite'))
db.exec(`PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS school(id INTEGER PRIMARY KEY CHECK(id=1),revision INTEGER NOT NULL,data TEXT);
INSERT OR IGNORE INTO school VALUES(1,0,NULL);
CREATE TABLE IF NOT EXISTS students(year INTEGER,id INTEGER,class INTEGER,roll INTEGER,details TEXT,PRIMARY KEY(year,id),UNIQUE(year,class,roll));
CREATE TABLE IF NOT EXISTS ledger(year INTEGER,entry INTEGER,student INTEGER,receipt TEXT UNIQUE,amount INTEGER,details TEXT,created TEXT DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(year,entry));
CREATE TABLE IF NOT EXISTS changes(revision INTEGER PRIMARY KEY,at TEXT DEFAULT CURRENT_TIMESTAMP);`)
function read(){let r=db.prepare('SELECT revision,data FROM school').get();return {revision:r.revision,data:JSON.parse(r.data)}}
function write(expected,payload){
 db.exec('BEGIN IMMEDIATE')
 try{
 let old=read();if(old.revision!==expected)throw Error('The database changed. Reload first.')
 if(!payload.years||!Number.isSafeInteger(payload.next)||payload.next<(old.data?.next||1))throw Error('Invalid data')
 for(let y of Object.keys(old.data?.years||{}))if(!payload.years[y])throw Error('Cannot remove sessions')
 for(let [y,b] of Object.entries(payload.years)){
 let before=old.data?.years[y],n=before?.events.length||0
 if(before&&(JSON.stringify(before.events)!==JSON.stringify(b.events.slice(0,n))||before.students.some(s=>!b.students.some(v=>v.id===s.id))))throw Error('Cannot overwrite history')
 db.prepare('DELETE FROM students WHERE year=?').run(+y)
 for(let s of b.students)db.prepare('INSERT INTO students VALUES(?,?,?,?,?)').run(+y,s.id,s.c,s.roll||null,JSON.stringify(s))
 for(let t of b.events.slice(n)){
 if(t.no!==++n||!Number.isSafeInteger(t.delta)||!b.students.some(s=>s.id===t.id))throw Error('Invalid ledger entry')
 db.prepare('INSERT INTO ledger(year,entry,student,receipt,amount,details) VALUES(?,?,?,?,?,?)').run(+y,t.no,t.id,t.ref||null,t.delta,JSON.stringify(t))
 }
 }
 if(db.prepare('SELECT 1 FROM ledger GROUP BY year,student HAVING sum(amount)<0').get())throw Error('Negative balance')
 db.prepare('UPDATE school SET revision=?,data=?').run(expected+1,JSON.stringify(payload));db.prepare('INSERT INTO changes(revision) VALUES(?)').run(expected+1)
 db.exec('COMMIT');return expected+1
 }catch(e){db.exec('ROLLBACK');throw e}
}
module.exports={read,write,db}
if(require.main===module){
 const key=crypto.randomBytes(20).toString('hex'),token=crypto.randomBytes(32).toString('hex'),host='127.0.0.1:4873'
 const files={'index.html':'text/html; charset=utf-8','mobile.css':'text/css','import.js':'text/javascript','database.js':'text/javascript','SK-Student-Template.xlsx':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}
 http.createServer(async(req,res)=>{
 res.setHeader('Cache-Control','no-store');res.setHeader('X-Frame-Options','DENY');res.setHeader('X-Content-Type-Options','nosniff')
 try{
 if(req.headers.host!==host)throw Error('Invalid host')
 let u=new URL(req.url,'http://'+host),name=u.pathname.slice(1)||'index.html'
 if(req.method==='GET'&&Object.hasOwn(files,name)){res.setHeader('Content-Type',files[name]);return res.end(fs.readFileSync(path.join(__dirname,name)))}
 if(req.method!=='POST'||req.headers.origin!=='http://'+host||req.headers['content-type']!=='application/json')throw Error('Access denied')
 let parts=[],n=0;for await(let chunk of req){if((n+=chunk.length)>16000000)throw Error('Too large');parts.push(chunk)}
 let v=JSON.parse(Buffer.concat(parts));res.setHeader('Content-Type','application/json')
 if(name==='login'&&v.email===key)return res.end(JSON.stringify({access_token:token}))
 if(req.headers.authorization!=='Bearer '+token)throw Error('Access denied')
 if(name==='rest/v1/rpc/sk_read')return res.end(JSON.stringify(read()))
 if(name==='rest/v1/rpc/sk_write')return res.end(JSON.stringify(write(v.expected,v.payload)))
 throw Error('Unknown request')
 }catch(e){res.statusCode=400;res.end(JSON.stringify({message:e.message}))}
 }).listen(4873,'127.0.0.1',()=>console.log('Open http://'+host+'/?office and select Staff sign in. Local office key:',key))
}
