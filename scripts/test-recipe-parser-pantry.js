'use strict';
// Recipe lines must land on the shopping list without kitchen measures, and
// pantry matching must link recipe ingredients to pantry products.
const assert=require('assert');const vm=require('vm');const fs=require('fs');
const sb={console,setInterval:()=>0,clearInterval(){},setTimeout:()=>0};sb.window=sb;sb.document={readyState:'complete',addEventListener(){}};vm.createContext(sb);
['groceryInputParser.js','groceryProductLexicon.js','groceryProductClassifier.js','pantryStore.js'].forEach(f=>vm.runInContext(fs.readFileSync('src/modules/shop/'+f,'utf8'),sb));
const P=sb.GroceryInputParser;
const cases={'2 el vissaus':['vissaus',null,null],'1 tl sambal':['sambal',null,null],'½ tl komijn':['komijn',null,null],'snufje zout':['zout',null,null],
'2 teentjes knoflook':['knoflook',null,null],'1 blik kokosmelk':['kokosmelk',1,'blik'],'½ bosje koriander':['koriander',1,'bos'],'1,5 liter melk':['melk',1.5,'l'],
'500g gehakt':['gehakt',500,'g'],'6 eieren':['eieren',6,null],'geraspte kaas, naar smaak':['geraspte kaas',null,null],'2 el. olijfolie':['olijfolie',null,null]};
Object.keys(cases).forEach(t=>{const r=P.parse(t),[n,a,u]=cases[t];assert.strictEqual(r.productName,n,t);assert.strictEqual(r.amount,a,t+' amount');assert.strictEqual(r.unit,u,t+' unit');});
const v=sb.PantryStore._variants;
const share=(a,b)=>v(a).some(x=>v(b).indexOf(x)>=0);
assert.ok(share('300 g basmatirijst','rijst'));assert.ok(share('500 g kipfilet','kip'));assert.ok(share('4 tomaten','tomaat'));assert.ok(share('2 el olijfolie','olijfolie'));
assert.ok(!share('400 ml kokosmelk','melk'),'kokosmelk must not match melk');
assert.ok(sb.PantryStore.neverBuy('water'));
console.log('Recipe parser + pantry matching contract: PASS');
