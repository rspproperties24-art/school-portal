const fs=require('fs'),assert=require('assert/strict')
const code=fs.readFileSync('index.html','utf8').split('<script>')[1].split('</script>')[0]
const nodes={},document={querySelector:s=>nodes[s]??={}},localStorage={getItem:()=>null}
eval(code+`
assert.equal(total(d.plans[0]),31500)
assert.equal(total(d.plans[0],false),26500)
assert.equal(balance(d.people[0]),19500)
for(let p of d.plans)for(let f of [true,false])assert.equal(sum(instalments(p,f)),total(p,f))
for(page=0;page<6;page++)render()
assert(line().includes('Monthly'))
page=0;changeYear('2027');assert.equal(d.plans.length,0)
`)

