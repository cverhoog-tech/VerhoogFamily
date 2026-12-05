'use strict';
const AdminStats=require('../src/server/platformAdminStats.js');

function bearer(req){
  var raw=String(req&&req.headers&&(req.headers.authorization||req.headers.Authorization)||'');
  var match=raw.match(/^Bearer\s+(.+)$/i);return match?match[1].trim():'';
}
function reply(res,status,payload){
  res.setHeader('Content-Type','application/json; charset=utf-8');
  res.setHeader('Cache-Control','no-store, max-age=0');
  return res.status(status).send(JSON.stringify(payload));
}

module.exports=async function handler(req,res){
  if(String(req&&req.method||'GET').toUpperCase()!=='GET'){
    try{res.setHeader('Allow','GET');}catch(e){}
    return reply(res,405,{ok:false,error:'METHOD_NOT_ALLOWED'});
  }
  try{
    var stats=await AdminStats.collectStats({idToken:bearer(req)});
    return reply(res,200,{ok:true,stats:stats});
  }catch(error){
    var status=Number(error&&error.status)||500;
    var code=String(error&&error.code||'ADMIN_STATS_FAILED');
    if(status>=500)console.error('[admin-stats]',code,error&&error.detail||error&&error.message||'');
    return reply(res,status,{ok:false,error:code});
  }
};
