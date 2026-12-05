'use strict';
// STEP 14A platform admin stats: auth gate + sanitized aggregation contract.
const assert=require('assert');
const crypto=require('crypto');
const Stats=require('../src/server/platformAdminStats.js');

const NOW=Date.parse('2026-12-05T10:00:00Z'),DAY=86400000;
const {privateKey}=crypto.generateKeyPairSync('rsa',{modulusLength:1024});
const env={FAMILYAPP_FIREBASE_SERVICE_CLIENT_EMAIL:'svc@test.iam',FAMILYAPP_FIREBASE_SERVICE_PRIVATE_KEY:privateKey.export({type:'pkcs8',format:'pem'}),VERCEL_ENV:'production',VERCEL_GIT_COMMIT_SHA:'abcdef1234'};
const db={
  platformAdmins:{admin1:{uid:'admin1',role:'superadmin',status:'active'},fake:{uid:'other',role:'superadmin',status:'active'}},
  users:{admin1:{},u2:{},u3:{},u4:{}},
  families:{
    fam1:{meta:{name:'Verhoog',createdAt:NOW-60*DAY},members:{admin1:{status:'active',joinedAt:NOW-60*DAY},u2:{status:'active'}},
      presence:{admin1:{online:true,lastSeen:NOW-60000},u2:{online:false,lastSeen:NOW-3*DAY}},
      activityEvents:{e1:{type:'task.completed',actorUid:'u2',occurredAt:NOW-2*3600000,payload:{title:'GEHEIME TAAK'}},e2:{type:'shopping.item_added',actorUid:'admin1',occurredAt:NOW-5*DAY},e3:{type:'cleaning.done',actorUid:'u2',occurredAt:NOW-40*DAY}},
      tasks:{t1:{title:'GEHEIME TAAK'},t2:{}},shoppingLists:{l1:{name:'Week',items:{a:{name:'Melk',done:false},b:{name:'Kaas',done:true}}}},shoppingMigrations:{x:1}},
    fam2:{meta:{name:'Test',createdAt:NOW-10*DAY},members:{u3:{status:'active'},u4:{status:'removed'}},presence:{},activityEvents:{}}
  }
};
function get(path){return path.split('/').filter(Boolean).reduce((o,k)=>o==null?undefined:o[decodeURIComponent(k)],db);}
const fetchImpl=async(url,opts)=>{
  const res=(status,body)=>({ok:status<400,status,json:async()=>body,headers:{get:()=>null}});
  if(url.startsWith('https://oauth2.googleapis.com/token'))return res(200,{access_token:'svc-token'});
  if(url.includes('accounts:lookup')){const t=JSON.parse(opts.body).idToken;return t==='bad'?res(400,{}):res(200,{users:[{localId:t}]});}
  const u=new URL(url);assert.strictEqual(u.searchParams.get('access_token'),'svc-token');
  const path=u.pathname.replace(/\.json$/,'');let v=get(path);if(v===undefined)v=null;
  if(u.searchParams.get('shallow')==='true'&&v&&typeof v==='object'){const o={};Object.keys(v).forEach(k=>o[k]=true);v=o;}
  return res(200,v);
};
const deps={fetch:fetchImpl,env,now:NOW};
(async()=>{
  await assert.rejects(Stats.collectStats({idToken:''},deps),e=>e.code==='ADMIN_AUTH_REQUIRED'&&e.status===401);
  await assert.rejects(Stats.collectStats({idToken:'bad'},deps),e=>e.code==='ADMIN_AUTH_INVALID');
  await assert.rejects(Stats.collectStats({idToken:'u2'},deps),e=>e.code==='ADMIN_FORBIDDEN'&&e.status===403,'non-admin must be refused');
  await assert.rejects(Stats.collectStats({idToken:'fake'},deps),e=>e.code==='ADMIN_FORBIDDEN','registry uid mismatch must be refused');
  await assert.rejects(Stats.collectStats({idToken:'admin1'},{fetch:fetchImpl,env:{},now:NOW}),e=>e.code==='ADMIN_SERVER_NOT_CONFIGURED'&&e.status===503);
  const s=await Stats.collectStats({idToken:'admin1'},deps);
  assert.strictEqual(s.totals.households,2);
  assert.strictEqual(s.totals.accounts,4);
  assert.strictEqual(s.totals.members,3,'removed members must not count');
  assert.strictEqual(s.totals.onlineNow,1);
  assert.strictEqual(s.totals.events7d,2);assert.strictEqual(s.totals.events30d,2);
  assert.deepStrictEqual(s.activeUsers,{today:2,week:2,month:2});
  assert.deepStrictEqual(s.uniqueUsers,{allTime:3,everActive:2,neverActive:1},'unique users dedupe across households and include never-active members');
  assert.strictEqual(s.weekly.length,12);assert.strictEqual(s.weekly[11].users,2);
  assert.strictEqual(s.daily.length,30);assert.strictEqual(s.daily[29].events,1);
  assert.strictEqual(s.totals.shoppingOpen,1);assert.strictEqual(s.totals.shoppingDone,1);
  assert.strictEqual(s.households[0].name,'Verhoog');
  assert.strictEqual(s.households[0].dataItems,3,'tasks + shopping lists count, migrations excluded');
  assert.ok(s.modules.some(m=>m.key==='taken')&&s.modules.some(m=>m.key==='boodschappen'));
  assert.strictEqual(s.system.commit,'abcdef1');
  const json=JSON.stringify(s);
  ['GEHEIME TAAK','Melk','Kaas','svc-token'].forEach(secret=>assert.ok(!json.includes(secret),'stats must not leak household content: '+secret));
  console.log('STEP 14A platform admin stats contract: PASS');
})().catch(e=>{console.error(e);process.exitCode=1;});
