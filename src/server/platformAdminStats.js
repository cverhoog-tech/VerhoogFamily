'use strict';
// ============================================================
// PLATFORM ADMIN STATS v1.0.0 — STEP 14A server-only operations projection
//
// Verifies the Firebase caller, requires an active protected platformAdmins
// role (superadmin/support), then aggregates usage across households with the
// service account. Only counts, timestamps and household names leave the
// server: no task text, shopping items, recipes, notes, feed or finance content.
// ============================================================
const PushSender=require('./firebasePushSender.js');

const VERSION='1.0.0';
const DAY=24*60*60*1000;
const TZ='Europe/Amsterdam';
const ADMIN_ROLES=['superadmin','support'];
// Household children that are structure/bookkeeping, not user data volume.
const NON_VOLUME_KEYS=['meta','members','presence','activityEvents','inviteCodes','fcmTokens','taskSwapRequests'];

function coded(code,status,detail){const e=new Error(code);e.code=code;e.status=status||500;if(detail)e.detail=detail;return e;}
function segment(v){return encodeURIComponent(String(v));}
function dbUrl(config,path,token,query){
  const clean=String(path||'').split('/').filter(Boolean).map(segment).join('/');
  return config.databaseUrl+'/'+clean+'.json?access_token='+encodeURIComponent(token)+(query?'&'+query:'');
}
async function dbGet(config,path,token,fetchImpl,query){
  const response=await fetchImpl(dbUrl(config,path,token,query),{method:'GET'});
  let body=null;try{body=await response.json();}catch(e){}
  if(!response.ok){
    // Never log the URL: it carries the access token.
    const message=body&&typeof body==='object'&&body.error?String(body.error).slice(0,200):'';
    throw coded('ADMIN_DATABASE_READ_FAILED',502,'http='+response.status+(message?' message='+message:''));
  }
  return body;
}
function shallowCount(value){return value&&typeof value==='object'?Object.keys(value).length:0;}
function dayKey(ms){return new Date(ms).toLocaleDateString('sv-SE',{timeZone:TZ});}
function monthKey(ms){return dayKey(ms).slice(0,7);}
function moduleOf(type){
  const t=String(type||'').toLowerCase();
  const head=t.split(/[._:\-/]/)[0]||'overig';
  const map={task:'taken',tasks:'taken',shopping:'boodschappen',shop:'boodschappen',grocery:'boodschappen',cleaning:'schoonmaken',calendar:'agenda',agenda:'agenda',meal:'maaltijden',meals:'maaltijden',recipe:'recepten',recipes:'recepten',finance:'financien',feed:'feed',post:'feed',comment:'feed',note:'notities',notes:'notities',member:'gezin',household:'gezin',achievement:'prestaties',quest:'prestaties',partyquest:'prestaties',skill:'skills'};
  return map[head]||head;
}
function activeMember(row){return !!(row&&row.status!=='inactive'&&row.status!=='removed'&&row.status!=='left');}

async function assertPlatformAdmin(config,uid,token,fetchImpl){
  const row=await dbGet(config,'platformAdmins/'+uid,token,fetchImpl);
  if(!row||row.uid!==uid||row.status!=='active'||ADMIN_ROLES.indexOf(row.role)<0)throw coded('ADMIN_FORBIDDEN',403);
  return{role:row.role};
}

async function readHousehold(config,id,token,fetchImpl){
  const [meta,members,presence,activity,children,shopping]=await Promise.all([
    dbGet(config,'families/'+id+'/meta',token,fetchImpl),
    dbGet(config,'families/'+id+'/members',token,fetchImpl),
    dbGet(config,'families/'+id+'/presence',token,fetchImpl),
    dbGet(config,'families/'+id+'/activityEvents',token,fetchImpl),
    dbGet(config,'families/'+id,token,fetchImpl,'shallow=true'),
    dbGet(config,'families/'+id+'/shoppingLists',token,fetchImpl)
  ]);
  const volumeKeys=Object.keys(children||{}).filter(k=>NON_VOLUME_KEYS.indexOf(k)<0&&!/Migrations?$/i.test(k)&&k!=='shared'&&k!=='shop');
  const counts=await Promise.all(volumeKeys.map(k=>dbGet(config,'families/'+id+'/'+k,token,fetchImpl,'shallow=true').then(shallowCount).catch(()=>0)));
  const volume={};volumeKeys.forEach((k,i)=>{volume[k]=counts[i];});
  let shopOpen=0,shopDone=0;
  Object.keys(shopping||{}).forEach(listId=>{const items=shopping[listId]&&shopping[listId].items||{};Object.keys(items).forEach(k=>{if(items[k]&&items[k].done)shopDone++;else shopOpen++;});});
  return{id,meta:meta||{},members:members||{},presence:presence||{},activity:activity||{},volume,shopOpen,shopDone};
}

function aggregate(households,userCount,now){
  const since30=now-30*DAY,since7=now-7*DAY,since1=now-DAY;
  const days=[];for(let i=29;i>=0;i--)days.push(dayKey(now-i*DAY));
  const perDay={};days.forEach(d=>{perDay[d]={events:0,users:new Set()};});
  const lastSeenByUid={},onlineUids=new Set(),allMembers=new Set(),modules={},types={},hourly=new Array(24).fill(0);
  const growth={};
  let events30=0,events7=0,shopOpen=0,shopDone=0;const volumeTotal={};
  const rows=households.map(h=>{
    const memberUids=Object.keys(h.members).filter(uid=>activeMember(h.members[uid]));
    memberUids.forEach(uid=>allMembers.add(uid));
    let lastActive=Number(h.meta.updatedAt)||0,online=0,ev7=0,ev30=0;const active7=new Set();
    Object.keys(h.presence).forEach(uid=>{
      const p=h.presence[uid]||{},seen=Number(p.lastSeen)||0;
      if(p.online===true){online++;onlineUids.add(uid);}
      if(seen>(lastSeenByUid[uid]||0))lastSeenByUid[uid]=seen;
      if(seen>lastActive)lastActive=seen;
      if(seen>=since7)active7.add(uid);
    });
    Object.keys(h.activity).forEach(key=>{
      const e=h.activity[key]||{},at=Number(e.occurredAt)||Number(e.createdAt)||0;if(!at)return;
      const actor=e.actorUid?String(e.actorUid):null;
      if(actor&&at>(lastSeenByUid[actor]||0))lastSeenByUid[actor]=at;
      if(at>lastActive)lastActive=at;
      if(at<since30)return;
      ev30++;events30++;if(at>=since7){ev7++;events7++;if(actor)active7.add(actor);}
      const d=dayKey(at);if(perDay[d]){perDay[d].events++;if(actor)perDay[d].users.add(actor);}
      const mod=moduleOf(e.type);modules[mod]=(modules[mod]||0)+1;
      const type=String(e.type||'onbekend').slice(0,60);types[type]=(types[type]||0)+1;
      const hour=Number(new Date(at).toLocaleString('en-GB',{timeZone:TZ,hour:'2-digit',hour12:false}))%24;hourly[hour]++;
    });
    const created=Number(h.meta.createdAt)||0;if(created){const m=monthKey(created);growth[m]=growth[m]||{households:0,members:0};growth[m].households++;}
    memberUids.forEach(uid=>{const joined=Number(h.members[uid]&&(h.members[uid].joinedAt||h.members[uid].createdAt))||0;if(joined){const m=monthKey(joined);growth[m]=growth[m]||{households:0,members:0};growth[m].members++;}});
    let volume=0;Object.keys(h.volume).forEach(k=>{volume+=h.volume[k];volumeTotal[k]=(volumeTotal[k]||0)+h.volume[k];});
    shopOpen+=h.shopOpen;shopDone+=h.shopDone;
    return{id:h.id,name:String(h.meta.name||'Naamloos huishouden').slice(0,80),createdAt:created||null,members:memberUids.length,online,active7d:active7.size,lastActive:lastActive||null,events7d:ev7,events30d:ev30,dataItems:volume};
  }).sort((a,b)=>(b.lastActive||0)-(a.lastActive||0));
  const weeklyUnique=[];for(let w=11;w>=0;w--){const end=now-w*7*DAY,start=end-7*DAY;const set=new Set();households.forEach(h=>{Object.keys(h.activity).forEach(k=>{const e=h.activity[k]||{},at=Number(e.occurredAt)||Number(e.createdAt)||0;if(at>=start&&at<end&&e.actorUid)set.add(String(e.actorUid));});Object.keys(h.presence).forEach(uid=>{const at=Number(h.presence[uid]&&h.presence[uid].lastSeen)||0;if(at>=start&&at<end)set.add(uid);});});weeklyUnique.push({weekStart:dayKey(start),users:set.size});}
  const seen=Object.keys(lastSeenByUid).map(uid=>lastSeenByUid[uid]);
  const countSince=t=>seen.filter(s=>s>=t).length;
  const sortObj=(o,n)=>Object.keys(o).map(k=>({key:k,count:o[k]})).sort((a,b)=>b.count-a.count).slice(0,n||50);
  return{
    totals:{households:households.length,accounts:userCount,members:allMembers.size,onlineNow:onlineUids.size,events7d:events7,events30d:events30,shoppingOpen:shopOpen,shoppingDone:shopDone},
    // Unique people: every active member plus anyone seen in presence/activity, deduplicated by UID across households.
    uniqueUsers:{allTime:new Set(Object.keys(lastSeenByUid).concat(Array.from(allMembers))).size,everActive:Object.keys(lastSeenByUid).length,neverActive:Array.from(allMembers).filter(uid=>!lastSeenByUid[uid]).length},
    activeUsers:{today:countSince(since1),week:countSince(since7),month:countSince(since30)},
    weekly:weeklyUnique,
    daily:days.map(d=>({day:d,events:perDay[d].events,users:perDay[d].users.size})),
    hourly,
    modules:sortObj(modules,20),
    eventTypes:sortObj(types,15),
    growth:Object.keys(growth).sort().map(m=>Object.assign({month:m},growth[m])),
    dataVolume:sortObj(volumeTotal,30),
    households:rows
  };
}

async function collectStats(input,deps){
  deps=deps||{};const fetchImpl=deps.fetch||globalThis.fetch;const env=deps.env||process.env;const now=Number(deps.now)||Date.now();
  const config=PushSender.envConfig(env);
  if(!config.clientEmail||!config.privateKey)throw coded('ADMIN_SERVER_NOT_CONFIGURED',503);
  const caller=await PushSender.verifyFirebaseUser(input&&input.idToken,config,fetchImpl).catch(e=>{throw coded(e&&e.code==='PUSH_AUTH_REQUIRED'?'ADMIN_AUTH_REQUIRED':'ADMIN_AUTH_INVALID',401);});
  const token=await PushSender.serviceAccessToken(config,fetchImpl).catch(e=>{throw coded('ADMIN_SERVER_OAUTH_FAILED',502,e&&e.detail);});
  const admin=await assertPlatformAdmin(config,caller.uid,token,fetchImpl);
  const [familyIds,users]=await Promise.all([
    dbGet(config,'families',token,fetchImpl,'shallow=true'),
    dbGet(config,'users',token,fetchImpl,'shallow=true')
  ]);
  const ids=Object.keys(familyIds||{});
  const households=[];
  for(let i=0;i<ids.length;i+=5){
    const batch=await Promise.all(ids.slice(i,i+5).map(id=>readHousehold(config,id,token,fetchImpl).catch(()=>null)));
    batch.forEach(h=>{if(h)households.push(h);});
  }
  const stats=aggregate(households,shallowCount(users),now);
  stats.generatedAt=now;
  stats.viewer={uid:caller.uid,role:admin.role};
  stats.system={
    environment:env.VERCEL_ENV||'onbekend',
    commit:env.VERCEL_GIT_COMMIT_SHA?String(env.VERCEL_GIT_COMMIT_SHA).slice(0,7):null,
    commitMessage:env.VERCEL_GIT_COMMIT_MESSAGE?String(env.VERCEL_GIT_COMMIT_MESSAGE).split('\n')[0].slice(0,120):null,
    branch:env.VERCEL_GIT_COMMIT_REF||null,
    region:env.VERCEL_REGION||null,
    pushConfigured:!!(config.clientEmail&&config.privateKey&&String(env.FAMILYAPP_WEB_PUSH_VAPID_KEY||'').trim()),
    statsVersion:VERSION
  };
  return stats;
}

module.exports={VERSION,collectStats,aggregate,moduleOf,dayKey};
