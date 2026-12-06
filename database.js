// Only a public Supabase project URL and publishable key belong here.
const schoolURL='https://psrbuczzcrqddsbrwejl.supabase.co',publicKey='sb_publishable_6WYNB72ARFYF0Z0VJ1xYnw_mQVHMXua'
const localServer=location.hostname==='127.0.0.1'&&location.search==='?office',connected=localServer||!!schoolURL
let token='',revision=0,busy=false,cloud=false,refreshing=false
function emptySchool(){let b=blank(2026);b.classes.forEach(c=>{c.fee=c.annual=c.join=0});return {next:1,years:{2026:b},transport:false,staff:[]}}
async function api(path,body){
 let r=await fetch((localServer?'':schoolURL)+path,{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json',apikey:publicKey,...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)})
 let v=await r.json()
 if(!r.ok)throw Error(v.message||v.error_description||'Access denied. Sign in again.')
 return v
}
async function login(){
 if(connected&&!localServer){
 modal('Staff sign in',field('Approved staff email','email','','email')+'<p>Open the private link in your email to access the school office. Only invited staff can sign in.</p>',async v=>{
 try{await api('/auth/v1/otp',{email:v.email.trim(),create_user:false});$('dialog').close();toast('Check your email for a sign-in link.')}
 catch(e){alert('Could not send a link. Check your invitation and try again.')}
 },'Email me a sign-in link');return
 }
 if(!connected)return alert('Shared access is awaiting school database setup. Continue with fictional demo records only.')
 modal('School sign in',field(localServer?'Local office key':'Email','email','',localServer?'password':'email')+(localServer?'':field('Password','password','','password'))+'<p>Only approved staff can open school records. Demo entries stay separate.</p>',async v=>{
 try{
 let auth=await api(localServer?'/login':'/auth/v1/token?grant_type=password',v);token=auth.access_token
 let r=await api('/rest/v1/rpc/sk_read',{});revision=r.revision;db=r.data||emptySchool();cloud=true;$('dialog form').reset();$('dialog').close();switchYear(Math.max(...Object.keys(db.years)))
 if(!r.data)toast('Set class fees before registering students.')
 }catch(e){token='';alert(e.message)}
 },'Sign in')
}
async function logout(){if(busy)return;try{if(!localServer)await api('/auth/v1/logout?scope=local',{})}catch{}finally{token='';location.reload()}}
async function refreshOffice(){
 if(!cloud||busy||refreshing||$('dialog').open||document.hidden)return
 refreshing=true
 try{let r=await api('/rest/v1/rpc/sk_read',{});if(cloud&&!busy&&!$('dialog').open&&r.revision>revision){revision=r.revision;db=r.data;a=db.years[y];render();toast('Updated from the school database')}}
 catch(e){if(cloud){$('#access').title=e.message;toast('Refresh failed. Sign in again if your session expired.')}}
 finally{refreshing=false}
}
setInterval(refreshOffice,30000)
function officeHeader(){
 $('#access').innerHTML=cloud?group(tag(localServer?'Local office':'Shared office')+B('Refresh','refreshOffice()')+B('Sign out','logout()')):connected?B('Staff sign in','login()'):'Demo only'
 $('header>.tag').textContent=cloud?'SK Model High School':'Demo · Use fictional records only'
 if(cloud){
 let note=$('#view>.noPrint');if(note)note.textContent='School records · Changes are saved to the database.'
 if(page==='Settings')document.querySelectorAll('#view .panel').forEach(x=>{if(x.textContent.includes('Restore original demo'))x.remove()})
 }
 phoneNav();labelTables()
}
async function saveOffice(fn,msg,after){
 if(busy)return
 busy=true
 try{
 let next=structuredClone(db),result=fn(next.years[y],next)
 let rev=await api('/rest/v1/rpc/sk_write',{expected:revision,payload:next})
 revision=rev;db=next;a=db.years[y];$('dialog').close();after(result);toast(msg)
 }catch(e){alert('Save could not be confirmed. Refresh and check the record before retrying. '+e.message)}
 finally{busy=false}
}


async function acceptLink(){
 const args=new URLSearchParams(location.hash.slice(1))
 if(!args.has('access_token')&&!args.has('error'))return
 history.replaceState(null,'',location.pathname+location.search)
 if(localServer)return
 try{
 token=args.get('access_token')||''
 if(!token)throw Error('Expired link')
 let r=await api('/rest/v1/rpc/sk_read',{})
 revision=r.revision;db=r.data||emptySchool();cloud=true
 switchYear(Math.max(...Object.keys(db.years)))
 if(!r.data)alert('Welcome. Set the class fees before adding students. The shared office starts empty.')
 }catch(e){token='';alert('School access is unavailable. Check your invitation or request a fresh link. You are in the demo.')}
}
acceptLink()
