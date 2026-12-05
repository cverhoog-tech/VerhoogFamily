'use strict';
// ============================================================
// PANTRY (VOORRAAD) v1.0.0
// Household pantry next to the shopping list: products with a simple status
// (genoeg / bijna op / op), shared live per household at
// families/{householdId}/pantry. No quantities or expiry dates on purpose.
//
// - PantryStore: data, live sync, product matching ("2 el olijfolie" ->
//   "olijfolie", kipfilet <-> kip, tomaten <-> tomaat) and the hooks used by
//   the recipe picker and the shopping list (bought -> genoeg).
// - PantryPanel: the "Voorraad" tab UI inside Boodschappen.
// The former "altijd in huis" list (families/{id}/pantryStaples) and the
// default basics are seeded into the pantry once per household.
// ============================================================
(function(){
  if(window.PantryStore)return;
  var VERSION='1.0.0';
  var STATUSES=['genoeg','bijna','op'];
  var DEFAULT_ITEMS=['zout','peper','olijfolie','zonnebloemolie','bloem','suiker','azijn'];
  // Never something you buy, whatever the recipe says.
  var NEVER_BUY=['water','kraanwater','heet water','kokend water','koud water','lauw water','ijsblokjes','ijs blokjes'];
  var SYNONYMS={kipfilet:'kip',kippenfilet:'kip',kipdijfilet:'kip',kippendijen:'kip',kippendij:'kip',kipfilets:'kip',kippenbouten:'kip',
    cherrytomaat:'tomaat',cherrytomaten:'tomaat',trostomaat:'tomaat',trostomaten:'tomaat',tomaten:'tomaat',snoeptomaten:'tomaat',
    eieren:'ei',eitjes:'ei',uien:'ui',uitje:'ui',uitjes:'ui',gele:'ui',sjalotjes:'sjalot',sjalotten:'sjalot',
    knoflookteentjes:'knoflook',knoflookteen:'knoflook',basmatirijst:'rijst',jasmijnrijst:'rijst',zilvervliesrijst:'rijst',witte_rijst:'rijst',
    'extra vierge olijfolie':'olijfolie','olijfolie extra vierge':'olijfolie','olie':'olijfolie','zwarte peper':'peper','peper uit de molen':'peper',
    'zeezout':'zout','grof zout':'zout','fijn zout':'zout','tarwebloem':'bloem','bloem van tarwe':'bloem','kristalsuiker':'suiker','witte suiker':'suiker',
    'boter of margarine':'boter','roomboter':'boter','ketjap manis':'ketjap','ketjap':'ketjap','sojasaus':'sojasaus','soja saus':'sojasaus'};

  var items={},ready=false,ref=null,boundHousehold=null,listeners=[],seeding=false;

  function tr(key,fallback,params){try{if(window.FamilyI18n&&typeof FamilyI18n.t==='function'){var v=FamilyI18n.t(key,params||{});if(v&&v!==key)return v;}}catch(e){}return String(fallback).replace(/\{\{\s*(\w+)\s*\}\}/g,function(_,n){return params&&params[n]!=null?params[n]:'';});}
  function esc(v){var d=document.createElement('div');d.textContent=String(v==null?'':v);return d.innerHTML;}
  function toast(msg){if(typeof window.showToast==='function')window.showToast(msg);}
  function context(){try{return window.HouseholdContext&&HouseholdContext.snapshot?HouseholdContext.snapshot():null;}catch(e){return null;}}
  function db(){try{return window.fbDb||(window.firebase&&firebase.database&&firebase.database())||null;}catch(e){return null;}}
  function canonical(v){return String(v||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\([^)]*\)/g,' ').replace(/[^a-z0-9\s-]/g,' ').replace(/\s+/g,' ').trim();}
  function dbKey(name){return canonical(name).replace(/[.#$\[\]\/\s]+/g,'_').slice(0,80)||'item';}
  function productName(text){var p=window.GroceryInputParser,name=String(text||'');try{if(p&&typeof p.parse==='function'){var r=p.parse(name);if(r&&r.productName)name=r.productName;}}catch(e){}return name.trim();}

  // ---- matching ------------------------------------------------------------
  function variants(name){
    var n=canonical(productName(name));if(!n)return[];var out=[n];
    function add(v){if(v&&out.indexOf(v)<0)out.push(v);}
    if(SYNONYMS[n])add(SYNONYMS[n]);
    if(SYNONYMS[n.replace(/\s+/g,'_')])add(SYNONYMS[n.replace(/\s+/g,'_')]);
    if(n.length>4&&/en$/.test(n)){var b=n.slice(0,-2);add(b);add(b.replace(/([^aeiou])([aeiou])([^aeiou])$/,'$1$2$2$3'));}
    if(n.length>4&&/s$/.test(n))add(n.slice(0,-1));
    if(/jes$/.test(n))add(n.slice(0,-3));else if(/je$/.test(n))add(n.slice(0,-2));
    out.slice().forEach(function(v){if(SYNONYMS[v])add(SYNONYMS[v]);});
    return out;
  }
  function find(name){
    var want=variants(name);if(!want.length)return null;
    var keys=Object.keys(items);
    for(var i=0;i<keys.length;i++){var it=items[keys[i]];if(!it||it.removed)continue;var have=variants(it.name);for(var j=0;j<want.length;j++){if(have.indexOf(want[j])>=0)return it;}}
    return null;
  }
  function neverBuy(name){return NEVER_BUY.indexOf(canonical(productName(name)))>=0;}

  // ---- data ----------------------------------------------------------------
  function emit(){listeners.slice().forEach(function(fn){try{fn(list());}catch(e){}});}
  function list(){return Object.keys(items).map(function(k){return Object.assign({_key:k},items[k]);}).filter(function(it){return it&&it.name&&!it.removed;});}
  function bind(){
    var c=context(),d=db();var hid=c&&c.ready!==false&&c.householdId||null;
    if(hid===boundHousehold&&ref)return;
    if(ref){try{ref.off();}catch(e){}ref=null;}
    items={};ready=false;boundHousehold=hid;emit();
    if(!hid||!d)return;
    ref=d.ref('families/'+hid+'/pantry');
    ref.on('value',function(snap){items=snap&&snap.val()||{};ready=true;emit();ensureSeeded(hid);},function(err){console.warn('[Pantry] read failed',err&&err.code);});
  }
  function ensureSeeded(hid){
    if(seeding)return;var d=db();if(!d||!hid)return;seeding=true;
    var meta=d.ref('families/'+hid+'/pantryMeta/seeded');
    meta.once('value').then(function(s){
      if(s&&s.val())return null;
      return d.ref('families/'+hid+'/pantryStaples').once('value').then(function(old){
        var legacy=old&&old.val()||{},updates={},off={},now=Date.now(),c=context();
        Object.keys(legacy).forEach(function(k){var row=legacy[k];if(!row||!row.name)return;if(row.staple===false){off[canonical(row.name)]=true;return;}updates[dbKey(row.name)]={name:row.name,status:'genoeg',by:row.by||null,at:row.at||now};});
        DEFAULT_ITEMS.forEach(function(n){if(off[n])return;var k=dbKey(n);if(!updates[k]&&!items[k])updates[k]={name:n,status:'genoeg',by:c&&c.uid||null,at:now};});
        Object.keys(updates).forEach(function(k){if(items[k])delete updates[k];});
        return d.ref('families/'+hid+'/pantry').update(updates).then(function(){return meta.set(true);});
      });
    }).catch(function(e){console.warn('[Pantry] seed failed',e&&e.code);}).then(function(){seeding=false;});
  }
  function write(name,patch){
    var c=context(),d=db();if(!c||!c.householdId||!d)return Promise.reject(new Error('PANTRY_UNAVAILABLE'));
    var existing=find(name),key=existing&&existing._key||null;
    if(!key){Object.keys(items).some(function(k){if(items[k]===existing){key=k;return true;}return false;});}
    key=key||dbKey(productName(name));
    var row=Object.assign({},items[key]||{name:productName(name)||name},patch,{by:c.uid||null,at:Date.now()});delete row._key;
    items[key]=row;emit();
    return d.ref('families/'+c.householdId+'/pantry/'+key).set(row).then(function(){return row;});
  }
  function setStatus(name,status){if(STATUSES.indexOf(status)<0)status='genoeg';return write(name,{status:status,removed:null});}
  function add(name,status){var clean=productName(name);if(!clean)return Promise.reject(new Error('EMPTY'));var classifier=window.GroceryProductClassifier,cat=null;try{cat=classifier&&classifier.classify?classifier.classify(clean).category:null;}catch(e){}return write(clean,{name:clean.charAt(0).toUpperCase()+clean.slice(1),status:status||'genoeg',cat:cat||null,removed:null});}
  function remove(name){var c=context(),d=db(),it=find(name);if(!c||!d||!it)return Promise.resolve(false);var key=Object.keys(items).find(function(k){return items[k]===it||(items[k]&&items[k].name===it.name);});if(!key)return Promise.resolve(false);delete items[key];emit();return d.ref('families/'+c.householdId+'/pantry/'+key).remove().then(function(){return true;});}
  // Shopping list hook: buying a pantry product refills it.
  function onBought(name){var it=find(name);if(!it||it.status==='genoeg')return;setStatus(it.name,'genoeg').then(function(){toast(tr('pantry.refilled','{{name}} staat weer op voorraad',{name:it.name}));}).catch(function(){});}
  function addToShopping(name){
    var s=window.ShoppingListStore;if(!s||typeof s.addItems!=='function'){toast(tr('pantry.noList','Geen boodschappenlijst beschikbaar'));return Promise.resolve(false);}
    var row=s.active&&s.active();if(!row){toast(tr('pantry.noList','Geen boodschappenlijst beschikbaar'));return Promise.resolve(false);}
    var classifier=window.GroceryProductClassifier,guess={category:'Overig',qty:'1 st',icon:null};try{if(classifier&&classifier.classify)guess=classifier.classify(name)||guess;}catch(e){}
    return s.addItems(row.key,[{name:name,qty:guess.qty||'1 st',cat:guess.category||'Overig',photo:guess.icon||null,source:'pantry'}],{dedupe:true}).then(function(res){toast(res&&res.added&&res.added.length?tr('pantry.addedToList','{{name}} staat op de boodschappenlijst',{name:name}):tr('pantry.alreadyOnList','{{name}} stond al op de lijst',{name:name}));return true;}).catch(function(){toast(tr('pantry.addFailed','Toevoegen mislukt'));return false;});
  }
  function subscribe(fn){if(typeof fn!=='function')return function(){};listeners.push(fn);return function(){listeners=listeners.filter(function(x){return x!==fn;});};}

  function boot(){
    bind();
    if(window.HouseholdContext&&typeof HouseholdContext.subscribe==='function'){try{HouseholdContext.subscribe(function(){bind();});return;}catch(e){}}
    var tries=0,t=setInterval(function(){bind();if(ref||++tries>120)clearInterval(t);},500);
  }

  window.PantryStore={version:VERSION,statuses:STATUSES.slice(),list:list,find:find,neverBuy:neverBuy,setStatus:setStatus,add:add,remove:remove,onBought:onBought,addToShopping:addToShopping,subscribe:subscribe,isReady:function(){return ready;},_variants:variants,_defaults:DEFAULT_ITEMS.slice()};

  // ============================================================
  // PANTRY PANEL \u2014 the "Voorraad" tab in Boodschappen
  // ============================================================
  var STYLE_ID='pantry-panel-style-v2';
  function ensureStyles(){
    if(document.getElementById(STYLE_ID))return;var s=document.createElement('style');s.id=STYLE_ID;s.textContent=[
      '.pantry-panel{display:flex;flex-direction:column;gap:12px}',
      '.pantry-intro{margin:0;font-size:12.5px;line-height:1.45;color:var(--c-text2)}',
      '.pantry-add{display:flex;gap:8px}',
      '.pantry-add input{flex:1;min-width:0;height:46px;border:1.5px solid var(--c-border);border-radius:14px;background:var(--c-surface);color:var(--c-text);font-size:15px;padding:0 12px}',
      '.pantry-add button{height:46px;border:0;border-radius:14px;background:var(--c-primary,#03706a);color:#fff;font-weight:850;padding:0 16px;font-size:14px}',
      '.pantry-section{font-size:11px;font-weight:900;letter-spacing:.05em;text-transform:uppercase;color:var(--c-text2);margin:6px 2px -4px}',
      '.pantry-group{background:var(--c-surface);border:1px solid rgba(72,91,68,.07);border-radius:16px;overflow:hidden;box-shadow:0 4px 14px rgba(34,45,35,.035)}',
      '.pantry-row{display:flex;flex-direction:column;gap:6px;padding:9px 10px 9px 12px;border-top:1px solid rgba(77,96,73,.08)}',
      '.pantry-row:first-child{border-top:0}',
      '.pantry-head{display:flex;align-items:center;gap:8px}',
      '.pantry-icon{width:28px;height:28px;display:grid;place-items:center;flex:0 0 28px}','.pantry-icon:empty{display:none}',
      '.pantry-icon .fa-icon{max-width:30px;max-height:30px}',
      '.pantry-name{flex:1;min-width:0;font-size:14.5px;font-weight:800;color:var(--c-text);word-break:normal;overflow-wrap:break-word;hyphens:auto;-webkit-hyphens:auto}',
      '.pantry-del{border:0;background:transparent;color:var(--c-text2);font-size:19px;line-height:1;width:28px;height:32px;border-radius:10px;flex:0 0 28px;opacity:.7}',
      '.pantry-seg{display:grid;grid-template-columns:repeat(3,auto);gap:2px;padding:3px;background:var(--c-surface2);border-radius:11px;flex:0 0 auto}',
      '.pantry-seg button{height:30px;border:0;border-radius:8px;background:transparent;color:var(--c-text2);font-size:12px;font-weight:850;padding:0 8px;white-space:nowrap}',
      '.pantry-seg button.on[data-status="genoeg"]{background:#dff1e6;color:#1f6b3d}',
      '.pantry-seg button.on[data-status="bijna"]{background:#fff0d9;color:#a35d0c}',
      '.pantry-seg button.on[data-status="op"]{background:#fbe1dd;color:#a3392c}',
      '.pantry-tolist{align-self:flex-start;margin-left:36px;border:0;background:none;color:var(--c-primary,#03706a);font-size:12.5px;font-weight:850;padding:0;text-decoration:underline;text-underline-offset:2px}',
      '.pantry-empty{text-align:center;color:var(--c-text2);font-size:13px;padding:24px 10px}'
    ].join('\n');document.head.appendChild(s);
  }
  function iconFor(it){var r=window.FamilyAppUtilityIconResolver;try{return r&&typeof r.render==='function'?r.render(it.cat||'Overig',null,{size:'sm',name:it.name}):'';}catch(e){return'';}}
  function display(n){n=String(n||'');return n.charAt(0).toUpperCase()+n.slice(1);}
  function statusLabel(s){return s==='bijna'?tr('pantry.low','Bijna op'):s==='op'?tr('pantry.out','Op'):tr('pantry.enough','Genoeg');}
  function rowHtml(it){
    var status=STATUSES.indexOf(it.status)>=0?it.status:'genoeg';
    return '<div class="pantry-row" data-name="'+esc(it.name)+'"><div class="pantry-head"><span class="pantry-icon">'+iconFor(it)+'</span><span class="pantry-name">'+esc(display(it.name))+'</span>'
      +'<span class="pantry-seg" role="radiogroup">'+STATUSES.map(function(s){return '<button type="button" data-status="'+s+'" class="'+(s===status?'on':'')+'" role="radio" aria-checked="'+(s===status)+'">'+esc(statusLabel(s))+'</button>';}).join('')+'</span>'
      +'<button type="button" class="pantry-del" data-del aria-label="'+esc(tr('pantry.remove','Verwijder uit voorraad'))+'">\u00d7</button></div>'
      +(status!=='genoeg'?'<button type="button" class="pantry-tolist" data-tolist>'+esc(tr('pantry.toList','+ Op de boodschappenlijst'))+'</button>':'')+'</div>';
  }
  function panelHtml(){
    var all=list().sort(function(a,b){return String(a.name).toLowerCase().localeCompare(String(b.name).toLowerCase(),'nl');});
    var low=all.filter(function(it){return it.status==='bijna'||it.status==='op';}),ok=all.filter(function(it){return!(it.status==='bijna'||it.status==='op');});
    var html='<div class="pantry-panel"><p class="pantry-intro">'+esc(tr('pantry.intro','Wat je in huis hebt. Bij recepten vinkt de app deze producten automatisch uit, en wat je in de winkel afvinkt staat vanzelf weer op "genoeg".'))+'</p>'
      +'<form class="pantry-add" data-add><input name="name" autocomplete="off" placeholder="'+esc(tr('pantry.addPlaceholder','Product toevoegen, bijv. rijst'))+'"><button type="submit">'+esc(tr('pantry.add','Toevoegen'))+'</button></form>';
    if(!all.length)return html+'<div class="pantry-empty">'+esc(ready?tr('pantry.empty','Nog niets in de voorraad. Voeg producten toe die je vaak in huis hebt.'):tr('pantry.loading','Voorraad laden\u2026'))+'</div></div>';
    if(low.length)html+='<div class="pantry-section">'+esc(tr('pantry.sectionLow','Bijna op of op'))+'</div><div class="pantry-group">'+low.map(rowHtml).join('')+'</div>';
    if(ok.length)html+='<div class="pantry-section">'+esc(tr('pantry.sectionOk','Op voorraad'))+'</div><div class="pantry-group">'+ok.map(rowHtml).join('')+'</div>';
    return html+'</div>';
  }
  var panelEl=null,unsub=null;
  function askToList(name){
    if(!window.BottomSheet){addToShopping(name);return;}
    window.BottomSheet.open({title:tr('pantry.outTitle','{{name}} is op',{name:name}),text:tr('pantry.outQuestion','Op de boodschappenlijst zetten?'),actions:[{label:tr('pantry.notNow','Nee, later')},{label:tr('pantry.yesList','Ja, op de lijst'),primary:true,onClick:function(){addToShopping(name);}}]});
  }
  function render(container){
    ensureStyles();panelEl=container;if(!panelEl)return;
    var focused=document.activeElement&&panelEl.contains(document.activeElement)&&document.activeElement.name==='name',draft=focused?document.activeElement.value:null;
    panelEl.innerHTML=panelHtml();
    if(focused){var inp=panelEl.querySelector('input[name="name"]');if(inp){inp.value=draft;inp.focus();}}
    if(!unsub)unsub=subscribe(function(){if(panelEl&&document.body.contains(panelEl)&&panelEl.offsetParent!==null)render(panelEl);});
    if(panelEl.__pantryBound)return;panelEl.__pantryBound=true;
    panelEl.addEventListener('submit',function(ev){var form=ev.target.closest('[data-add]');if(!form)return;ev.preventDefault();var inp=form.querySelector('input'),v=inp.value.trim();if(!v)return;inp.value='';add(v,'genoeg').then(function(it){toast(tr('pantry.added','{{name}} toegevoegd aan voorraad',{name:it.name}));}).catch(function(){toast(tr('pantry.addFailed','Toevoegen mislukt'));});});
    panelEl.addEventListener('click',function(ev){
      var row=ev.target.closest('.pantry-row');if(!row)return;var name=row.getAttribute('data-name');
      var seg=ev.target.closest('[data-status]');if(seg){var st=seg.getAttribute('data-status');setStatus(name,st).then(function(){if(st==='op')askToList(name);}).catch(function(){toast(tr('pantry.saveFailed','Opslaan mislukt'));});return;}
      if(ev.target.closest('[data-tolist]')){addToShopping(name);return;}
      if(ev.target.closest('[data-del]')){remove(name).then(function(ok){if(ok)toast(tr('pantry.removed','{{name}} uit voorraad gehaald',{name:name}));});}
    });
  }
  window.PantryPanel={version:VERSION,render:render,count:function(){return list().length;},lowCount:function(){return list().filter(function(it){return it.status==='bijna'||it.status==='op';}).length;}};

  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();
})();
