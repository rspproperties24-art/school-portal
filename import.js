// Read only the workbook parts needed for the school template. No file upload service.
async function workbook(file){
 if(!file||file.size>5000000||!file.name.toLowerCase().endsWith('.xlsx'))throw Error('Choose a saved .xlsx workbook under 5 MB.')
 const bytes=new Uint8Array(await file.arrayBuffer()),v=new DataView(bytes.buffer),u=i=>v.getUint16(i,true),l=i=>v.getUint32(i,true),dec=new TextDecoder(),parts=new Map()
 let end=bytes.length-22
 while(end>=0&&l(end)!==0x06054b50)end--
 if(end<0)throw Error('This file is not an Excel workbook.')
 for(let i=0,p=l(end+16);i<u(end+10);i++){
  if(l(p)!==0x02014b50)throw Error('Damaged workbook.')
  let n=dec.decode(bytes.slice(p+46,p+46+u(p+28))),o=l(p+42),start=o+30+u(o+26)+u(o+28)
  parts.set(n,[u(p+10),bytes.subarray(start,start+l(p+20))]);p+=46+u(p+28)+u(p+30)+u(p+32)
 }
 async function xml(path){
  if(!parts.has(path))throw Error('Missing workbook sheet. Download a fresh template.')
  let [method,data]=parts.get(path),s=''
  if(method===8){
   let reader=new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(),decoder=new TextDecoder()
   for(;;){let {done,value}=await reader.read();if(done)break;s+=decoder.decode(value,{stream:true});if(s.length>12000000){await reader.cancel();throw Error('Sheet too large.')}}
   s+=decoder.decode()
  }else if(!method)s=dec.decode(data);else throw Error('Save as a standard Excel workbook.')
  if(/<!DOCTYPE/i.test(s))throw Error('Unsupported workbook.')
  let doc=new DOMParser().parseFromString(s,'application/xml')
  if(doc.querySelector('parsererror'))throw Error('Invalid Excel sheet.')
  return doc
 }
 const all=(x,n)=>Array.from(x.getElementsByTagNameNS('*',n)),attr=(x,n)=>x.getAttribute(n),strings=parts.has('xl/sharedStrings.xml')?all(await xml('xl/sharedStrings.xml'),'si').map(x=>x.textContent):[]
 let sh=all(await xml('xl/workbook.xml'),'sheet').find(x=>attr(x,'name')==='Students')
 if(!sh)throw Error('Keep the sheet named Students.')
 let rel=all(await xml('xl/_rels/workbook.xml.rels'),'Relationship').find(x=>attr(x,'Id')===attr(sh,'r:id'))
 if(!rel)throw Error('Cannot locate Students.')
 let path=attr(rel,'Target'),doc=await xml(path.startsWith('/')?path.slice(1):'xl/'+path)
 return all(doc,'row').map(r=>{
  let cells=Array(12).fill('')
  for(let x of all(r,'c')){
   let ref=attr(x,'r'),j='ABCDEFGHIJKL'.indexOf(ref.replace(/[0-9]/g,'')),type=attr(x,'t'),value=all(x,'v')[0]?.textContent||''
   if(all(x,'f').length||type==='e')throw Error('Replace the formula or error in '+ref+' with a value.')
   let val=String(type==='inlineStr'?all(x,'is')[0]?.textContent||'':type==='s'?strings[+value]||'':value).trim()
   if(j<0&&val)throw Error('Unexpected column at '+ref)
   if(j>=0)cells[j]=val
  }
  return {line:+attr(r,'r'),cells}
 }).filter(r=>r.cells.some(Boolean))
}
const headers=['Student name','Class','Entry type','Roll number','Parent or guardian','Second parent','Phone','Address','Previous dues','Already paid','Concession','Notes']
function prepare(b,rows){
 if(rows[0]?.line!==1||headers.some((h,i)=>rows[0].cells[i]!==h))throw Error('Use the original template headings in row 1.')
 if(rows.length<2||rows.length>501)throw Error('Enter between 1 and 500 students.')
 const norm=x=>x.trim().toLowerCase().replace(/\s+/g,' '),key=s=>[s.c,norm(s.name),norm(s.parent||''),String(s.phone||'').replace(/\D/g,'')].join('|'),seen=new Set(b.students.map(key)),rolls=new Set(b.students.filter(s=>s.roll).map(s=>s.c+'-'+s.roll))
 let plans=rows.slice(1).map(({line,cells})=>{
  let [name,group,entry,r,parent,mother,phone,address,due,pay,off,notes]=cells,c=b.classes.find(z=>norm(z.name)===norm(group)),errors=[],fresh=norm(entry)==='new'
  if(!name)errors.push('Missing name')
  if(!c)errors.push('Unknown class')
  if(!['','new','returning'].includes(norm(entry)))errors.push('Choose New or Returning')
  if(r&&(!/^\d+$/.test(r)||+r<1||+r>9999))errors.push('Invalid roll number')
  if([due,pay,off].some(x=>x&&!/^\d{1,8}$/.test(x)))errors.push('Use positive whole rupees or zero')
  let s={name,c:c?.id,roll:+r,parent,mother,phone,address,notes},rk=s.c+'-'+s.roll
  if(seen.has(key(s)))errors.push('Possible duplicate student. Check name, parent and phone.')
  seen.add(key(s))
  if(s.roll&&rolls.has(rk))errors.push('Roll number already used')
  if(s.roll)rolls.add(rk)
  let balance=c?c.fee+c.annual+(fresh?c.join:0)+Number(due)-Number(pay)-Number(off):0
  if(balance<0)errors.push('Paid and concession exceed fees')
  return {line,s,group,fresh,carry:+due,paid:+pay,off:+off,balance,errors}
 })
 for(let p of plans)if(p.paid&&!p.s.roll&&p.s.c){let n=1;while(rolls.has(p.s.c+'-'+n))n++;p.s.roll=n;rolls.add(p.s.c+'-'+n)}
 return plans
}
function insertBatch(b,d,rows){
 let plans=prepare(b,rows)
 if(plans.some(p=>p.errors.length))throw Error('Fix the marked rows before importing.')
 for(let p of plans){
  let s={...p.s,id:d.next++};enrol(b,s,p.fresh,p.carry,today())
  if(p.off)post(b,s,'Concession',-p.off,'Imported concession',today())
  if(p.paid)post(b,s,'Opening payment',-p.paid,'From previous records',today())
 }
}
function bulkAdd(){
 modal('Add students from Excel','<p>1. Download the blank sheet. Enter one student per row. Only name and class are required.</p><a class="download" href="./SK-Student-Template.xlsx" download>Download Excel template ↓</a><p>2. Save your file and select it below. Keep the original headings. Blank entry type means Returning.</p><label>Choose Excel file<input type="file" accept=".xlsx" required></label><p>3. Check names, fees and balances before adding anyone. Up to 500 students per file.</p><output id="feedback" hidden></output>',async()=>{
 let form=$('dialog form'),feedback=$('#feedback');feedback.hidden=false;feedback.textContent='Reading the sheet…'
 try{
  let rows=await workbook(form.querySelector('input').files[0]);if(!$('dialog').open||form!==$('dialog form'))return
  let plans=prepare(a,rows),bad=plans.filter(p=>p.errors.length),list=bad.length?bad:plans
  modal('Check your students','<p>'+E(yearName(y))+' · '+plans.length+(plans.length===1?' row · ':' rows · ')+(bad.length?bad.length+' need correction. No records added. Fix the sheet and choose it again.':'Total remaining balance '+rs(sum(plans.map(p=>p.balance)))+'. Check the class rates before saving.')+'</p>'+table(['Row','Student','Class','Entry','Roll','Already paid','Balance','Check'],list.map(p=>[p.line,E(p.s.name),E(p.group),p.fresh?'New':'Returning',p.s.roll||'On payment',rs(p.paid),rs(p.balance),E(p.errors.join(' · ')||'Ready')]))+B('Choose another sheet','bulkAdd()'),()=>{if(!bad.length)save((b,d)=>insertBatch(b,d,rows),'Added '+plans.length+' students',()=>navTo('Admissions'))},bad.length?'Fix sheet first':'Add '+plans.length+(plans.length===1?' student':' students'))
  if(bad.length)$('dialog button[type=submit]').disabled=true
  labelTables()
 }catch(e){feedback.textContent=e.message}
 },'Review students')
}
function labelTables(){
 document.querySelectorAll('table').forEach(t=>{
  let labels=Array.from(t.querySelectorAll('th'),x=>x.textContent)
  for(let r of t.querySelectorAll('tbody tr'))Array.from(r.cells).forEach((x,i)=>{x.dataset.label=labels[i]||''})
 })
}
function moreMenu(){modal('School menu','<div class="menuList">'+names.map(n=>B(icon(n)+n,"this.closest('dialog').close();navTo('"+n+"')")).join('')+'</div>');$('dialog footer .blue').remove()}
function phoneNav(){
 $('#phone').innerHTML=['Home','Students','Fees','Receipts'].map(n=>go(icon(n)+n,n,(page==='Card'?'Students':page)===n?'selected':'')).join('')+B('<span style="font-size:18px;line-height:21px">•••</span>More','moreMenu()')
}

