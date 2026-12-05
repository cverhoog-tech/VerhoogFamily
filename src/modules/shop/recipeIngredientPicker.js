'use strict';
// ============================================================
// RECIPE INGREDIENT PICKER v1.1.0
// v1.1.0: driven by the household pantry (PantryStore, Voorraad tab):
// genoeg -> unticked 'In voorraad', bijna op / op -> ticked with a label.
// Before recipe ingredients go to a shopping list, the user ticks what is
// actually needed. Pantry staples ("altijd in huis") start unticked and are
// shared per household (families/{id}/pantryStaples); products already open
// on the target list start unticked too. Ingredients the user keeps unticking
// get a one-tap "altijd in huis?" suggestion (learned per device).
// Returns filtered recipe copies, so the existing duplicate resolver and
// ShoppingListStore.appendRecipeIngredients keep doing the actual writes.
// ============================================================
(function(){
  if(window.RecipeIngredientPicker)return;
  var VERSION='1.1.0';
  var STYLE_ID='recipe-ingredient-picker-style';
  var LEARN_KEY='familyapp-pantry-unticks-v1';
  var SUGGEST_AFTER=2;
  // Default staples (canonical product names). A household can switch any of these off.
  var DEFAULT_STAPLES=['zout','peper','zwarte peper','peper en zout','zout en peper','olie','olijfolie','zonnebloemolie','arachideolie','bakolie','water','suiker','bloem','tarwebloem','azijn','kraanwater','ijsblokjes'];
  var householdOverrides=null,overridesFor=null;

  function tr(key,fallback,params){try{if(window.FamilyI18n&&typeof FamilyI18n.t==='function'){var v=FamilyI18n.t(key,params||{});if(v&&v!==key)return v;}}catch(e){}return String(fallback).replace(/\{\{\s*(\w+)\s*\}\}/g,function(_,n){return params&&params[n]!=null?params[n]:'';});}
  function esc(v){var d=document.createElement('div');d.textContent=String(v==null?'':v);return d.innerHTML;}
  function toast(msg){if(typeof window.showToast==='function')window.showToast(msg);}
  function canonical(v){return String(v||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\([^)]*\)/g,' ').replace(/[^a-z0-9\s-]/g,' ').replace(/\s+/g,' ').trim();}
  function dbKey(name){return canonical(name).replace(/[.#$\[\]\/\s]+/g,'_').slice(0,80)||'item';}
  function ingredientText(i){if(i&&typeof i==='object')return String(i.rawText||i.text||i.name||'').trim();return String(i||'').trim();}
  // Strip amounts, kitchen units and serving hints so '2 el olijfolie' matches 'olijfolie'.
  var UNIT_WORDS='el|tl|eetlepels?|theelepels?|g|gr|gram|kg|kilo|mg|ml|cl|dl|l|ltr|liter|blikk?(?:je|jes)?|blik|pak(?:je|jes)?|pakken|zak(?:je|jes)?|zakken|stuks?|teen(?:tje|tjes)?|tenen|snuf(?:je)?|scheut(?:je)?|handje|handvol|bos(?:je)?|takje|takjes|plak(?:je|jes|ken)?|pot(?:je)?|potten|fles(?:je)?|mespunt(?:je)?|kopje|kopjes|cup|cups|tbsp|tsp|el\\.|tl\\.';
  var LEAD_RE=new RegExp('^(?:(?:ca\\.?|circa|ongeveer|een|1/2|half|halve|\\d+(?:[.,/]\\d+)?)\\s*)*(?:(?:'+UNIT_WORDS+')\\b\\.?\\s*)?','i');
  function cleanName(name){var n=String(name||'').replace(/\([^)]*\)/g,' ').replace(/,.*$/,'').replace(/\b(naar smaak|optioneel|om te garneren|voor erbij)\b/gi,' ').trim();var prev;do{prev=n;n=n.replace(LEAD_RE,'').trim();}while(n&&n!==prev);return n||String(name||'').trim();}
  function productName(text){var p=window.GroceryInputParser,name=text;try{if(p&&typeof p.parse==='function'){var r=p.parse(text);if(r&&r.productName)name=r.productName;}}catch(e){}return cleanName(name);}
  function context(){try{return window.HouseholdContext&&HouseholdContext.snapshot?HouseholdContext.snapshot():null;}catch(e){return null;}}
  function db(){try{return window.fbDb||(window.firebase&&firebase.database&&firebase.database())||null;}catch(e){return null;}}
  function staplesRef(){var c=context(),d=db();if(!c||!c.householdId||!d)return null;return d.ref('families/'+c.householdId+'/pantryStaples');}

  // ---- staples -------------------------------------------------------------
  function loadOverrides(){
    var c=context(),hid=c&&c.householdId||null;
    if(householdOverrides&&overridesFor===hid)return Promise.resolve(householdOverrides);
    if(window.PantryStore&&PantryStore.isReady())return Promise.resolve({});
    var ref=staplesRef();if(!ref)return Promise.resolve({});
    var done=false;
    return new Promise(function(resolve){
      var timer=setTimeout(function(){if(!done){done=true;resolve(householdOverrides||{});}},2000);
      ref.once('value').then(function(snap){
        if(done)return;done=true;clearTimeout(timer);var val=snap&&snap.val()||{},map={};
        Object.keys(val).forEach(function(k){var row=val[k];if(row&&row.name)map[canonical(row.name)]=row.staple!==false;});
        householdOverrides=map;overridesFor=hid;resolve(map);
      }).catch(function(){if(!done){done=true;clearTimeout(timer);resolve(householdOverrides||{});}});
    });
  }
  // Pantry state for an ingredient: 'never' (water), 'genoeg', 'bijna', 'op' or null.
  function pantryState(name,overrides){
    var P=window.PantryStore;
    if(P&&typeof P.find==='function'){
      if(P.neverBuy(name))return'never';
      var it=P.find(name);if(it)return it.status==='bijna'||it.status==='op'?it.status:'genoeg';
      if(P.isReady())return null;
    }
    return isStaple(name,overrides)?'genoeg':null;
  }
  function isStaple(name,overrides){
    var n=canonical(name);if(!n)return false;
    if(Object.prototype.hasOwnProperty.call(overrides,n))return overrides[n];
    if(DEFAULT_STAPLES.indexOf(n)>=0)return true;
    // "zout en peper", "olie, zout" -> staple when every part is a staple
    var parts=n.split(/\s*(?:,|\ben\b|&|\+)\s*/).filter(Boolean);
    if(parts.length>1)return parts.every(function(p){return isStaple(p,overrides);});
    return false;
  }
  function setStaple(name,staple){
    var n=canonical(name);householdOverrides=householdOverrides||{};householdOverrides[n]=staple;
    var ref=staplesRef(),c=context();if(!ref)return Promise.resolve(false);
    return ref.child(dbKey(name)).set({name:String(name).slice(0,80),staple:!!staple,by:c&&c.uid||null,at:Date.now()}).then(function(){return true;}).catch(function(){return false;});
  }

  // ---- learning (per device) ---------------------------------------------
  function learned(){try{return JSON.parse(localStorage.getItem(LEARN_KEY)||'{}')||{};}catch(e){return{};}}
  function saveLearned(map){try{localStorage.setItem(LEARN_KEY,JSON.stringify(map));}catch(e){}}
  function recordChoices(rows){
    var map=learned();
    rows.forEach(function(r){if(r.staple||r.onList)return;var k=canonical(r.name);if(!k)return;if(r.checked)delete map[k];else map[k]=(map[k]||0)+1;});
    saveLearned(map);
  }

  // ---- list awareness ------------------------------------------------------
  function openOnList(listKey){
    var s=window.ShoppingListStore,names={};if(!s||typeof s.all!=='function')return names;
    var row=(s.all()||[]).find(function(r){return r.key===listKey;})||(s.active&&s.active());
    var items=row&&row.list&&row.list.items||{};
    Object.keys(items).forEach(function(k){var it=items[k];if(it&&!it.done)names[canonical(it.name)]=true;});
    return names;
  }

  // ---- UI ------------------------------------------------------------------
  function ensureStyles(){
    if(document.getElementById(STYLE_ID))return;var s=document.createElement('style');s.id=STYLE_ID;s.textContent=[
      '.rip-intro{margin:0 0 10px;font-size:13px;line-height:1.45;color:var(--c-text2)}',
      '.rip-tools{display:flex;gap:8px;margin:0 0 10px}',
      '.rip-tools button{border:1px solid var(--c-border);background:var(--c-surface2);color:var(--c-text);border-radius:999px;padding:6px 12px;font-size:12px;font-weight:800}',
      '.rip-recipe{margin:14px 0 6px;font-size:11px;font-weight:900;letter-spacing:.05em;text-transform:uppercase;color:var(--c-text2)}',
      '.rip-recipe:first-of-type{margin-top:4px}',
      '.rip-list{display:flex;flex-direction:column;border:1px solid var(--c-border);border-radius:16px;overflow:hidden;background:var(--c-surface)}',
      '.rip-row{display:flex;align-items:center;gap:11px;padding:11px 12px;border-top:1px solid var(--c-border);cursor:pointer;-webkit-tap-highlight-color:transparent}',
      '.rip-row:first-child{border-top:0}',
      '.rip-box{width:24px;height:24px;flex:0 0 24px;border-radius:8px;border:2px solid var(--c-border);display:grid;place-items:center;color:#fff;font-size:14px;font-weight:900;transition:background .12s,border-color .12s}',
      '.rip-row.is-on .rip-box{background:var(--c-primary,#03706a);border-color:var(--c-primary,#03706a)}',
      '.rip-row:not(.is-on) .rip-name{color:var(--c-text2);text-decoration:line-through;text-decoration-color:rgba(120,120,120,.45)}',
      '.rip-copy{flex:1;min-width:0}',
      '.rip-name{display:block;font-size:14px;font-weight:750;color:var(--c-text);word-break:break-word}',
      '.rip-meta{display:flex;flex-wrap:wrap;gap:6px;margin-top:4px}',
      '.rip-badge{font-size:11px;font-weight:800;padding:2px 8px;border-radius:999px;background:var(--c-surface2);color:var(--c-text2)}',
      '.rip-badge.staple{background:rgba(242,144,31,.14);color:#b0650f}',
      '.rip-badge.onlist{background:rgba(3,112,106,.12);color:var(--c-primary,#03706a)}',
      '.rip-link{border:0;background:none;padding:2px 0;font-size:11.5px;font-weight:800;color:var(--c-primary,#03706a);text-decoration:underline;text-underline-offset:2px}',
      '.rip-suggest{font-size:11.5px;color:var(--c-text2)}',
      '.rip-link.muted{color:var(--c-text2);font-weight:700}',
      '.rip-badge.stock{background:#dff1e6;color:#1f6b3d}',
      '.rip-badge.out{background:#fbe1dd;color:#a3392c}'
    ].join('\n');document.head.appendChild(s);
  }

  function rowHtml(r,i){
    var meta='';
    if(r.state==='never')meta+='<span class="rip-badge">'+esc(tr('recipes.picker.never','Geen boodschap'))+'</span>';
    else if(r.state==='genoeg')meta+='<span class="rip-badge stock">'+esc(tr('recipes.picker.inStock','In voorraad'))+'</span><button type="button" class="rip-link muted" data-out="'+i+'">'+esc(tr('recipes.picker.isOut','Is op'))+'</button>';
    else if(r.state==='bijna')meta+='<span class="rip-badge staple">'+esc(tr('recipes.picker.low','Bijna op'))+'</span>';
    else if(r.state==='op')meta+='<span class="rip-badge out">'+esc(tr('recipes.picker.out','Op in voorraad'))+'</span>';
    if(r.onList)meta+='<span class="rip-badge onlist">'+esc(tr('recipes.picker.onList','Staat al op de lijst'))+'</span>';
    if(!r.state&&!r.onList&&!r.checked){
      if(r.suggest)meta+='<span class="rip-suggest">'+esc(tr('recipes.picker.suggest','Vaak al in huis.'))+'</span> ';
      meta+='<button type="button" class="rip-link" data-stock="'+i+'">'+esc(tr('recipes.picker.toStock','In voorraad zetten'))+'</button>';
    }
    return '<div class="rip-row'+(r.checked?' is-on':'')+'" data-row="'+i+'" role="checkbox" aria-checked="'+(r.checked?'true':'false')+'" tabindex="0"><span class="rip-box">'+(r.checked?'\u2713':'')+'</span><span class="rip-copy"><span class="rip-name">'+esc(r.text)+'</span>'+(meta?'<span class="rip-meta">'+meta+'</span>':'')+'</span></div>';
  }
  function bodyHtml(groups,rows,multi){
    var html='<p class="rip-intro">'+esc(tr('recipes.picker.intro','Vink uit wat je al in huis hebt. Alleen aangevinkte producten gaan op de lijst.'))+'</p>';
    html+='<div class="rip-tools"><button type="button" data-all="1">'+esc(tr('recipes.picker.all','Alles aan'))+'</button><button type="button" data-all="0">'+esc(tr('recipes.picker.none','Alles uit'))+'</button></div>';
    groups.forEach(function(g){
      if(multi)html+='<div class="rip-recipe">'+esc(g.name)+'</div>';
      html+='<div class="rip-list">'+g.rows.map(function(i){return rowHtml(rows[i],i);}).join('')+'</div>';
    });
    return html;
  }

  function pick(recipes,options){
    options=options||{};recipes=(Array.isArray(recipes)?recipes:[recipes]).filter(Boolean);
    if(!recipes.length)return Promise.resolve([]);
    if(!window.BottomSheet||!window.ModalManager)return Promise.resolve(recipes);
    ensureStyles();
    return loadOverrides().then(function(overrides){
      var onList=openOnList(options.listKey),memory=learned(),rows=[],groups=[],seen={};
      recipes.forEach(function(recipe,ri){
        var g={name:recipe.name||tr('recipes.recipe','Recept'),rows:[]};
        (recipe.ingredients||[]).forEach(function(ing,ii){
          var text=ingredientText(ing);if(!text)return;var name=productName(text),key=canonical(name);
          var state=pantryState(name,overrides),staple=state==='genoeg',already=!!onList[key];
          // Same product in several recipes this week: only the first is pre-ticked.
          var dupe=recipes.length>1&&seen[key];seen[key]=true;
          rows.push({recipe:ri,ingredient:ii,text:text,name:name,state:state,staple:staple,onList:already,suggest:(memory[key]||0)>=SUGGEST_AFTER,checked:!(staple||state==='never'||already||dupe)});
          g.rows.push(rows.length-1);
        });
        if(g.rows.length)groups.push(g);
      });
      if(!rows.length)return recipes;
      return new Promise(function(resolve){
        var settled=false,modal=null;
        function finish(value){if(settled)return;settled=true;resolve(value);}
        function count(){return rows.filter(function(r){return r.checked;}).length;}
        function render(){
          if(!modal)return;var body=modal.querySelector('.fam-modal-body');if(body){var top=body.scrollTop;body.innerHTML=bodyHtml(groups,rows,recipes.length>1);body.scrollTop=top;}
          var primary=modal.querySelector('.fam-modal-primary');if(primary){var n=count();primary.textContent=n?tr('recipes.picker.addN','{{count}} van {{total}} toevoegen',{count:n,total:rows.length}):tr('recipes.picker.addNone','Niets toevoegen');}
        }
        modal=window.BottomSheet.open({
          title:tr('recipes.picker.title','Wat heb je nodig?'),
          html:bodyHtml(groups,rows,recipes.length>1),
          closeOnBackdrop:false,
          onOpen:function(ctx){
            modal=ctx.modal;render();
            modal.addEventListener('click',function(ev){
              var t=ev.target;
              var mark=t.closest&&t.closest('[data-stock],[data-out]');
              if(mark){ev.stopPropagation();var toStock=mark.hasAttribute('data-stock'),idx=Number(mark.getAttribute(toStock?'data-stock':'data-out')),r=rows[idx],P=window.PantryStore,same=function(x){return canonical(x.name)===canonical(r.name);};
                rows.forEach(function(x){if(same(x)){x.state=toStock?'genoeg':'op';x.staple=toStock;x.checked=toStock?false:true;}});render();
                var job=P?(toStock?P.add(r.name,'genoeg'):P.setStatus(r.name,'op')):setStaple(r.name,toStock);
                Promise.resolve(job).then(function(){toast(toStock?tr('recipes.picker.addedStock','{{name}} staat nu in de voorraad',{name:r.name}):tr('recipes.picker.markedOut','{{name}} staat in de voorraad als op',{name:r.name}));}).catch(function(){toast(tr('recipes.picker.saveFailed','Opslaan mislukt'));});return;}
              var all=t.closest&&t.closest('[data-all]');
              if(all){var v=all.getAttribute('data-all')==='1';rows.forEach(function(x){x.checked=v;});render();return;}
              var row=t.closest&&t.closest('[data-row]');
              if(row){var r2=rows[Number(row.getAttribute('data-row'))];r2.checked=!r2.checked;render();}
            });
          },
          actions:[
            {label:tr('common.cancel','Annuleren'),onClick:function(){finish(null);}},
            {label:tr('recipes.picker.add','Toevoegen'),primary:true,onClick:function(){
              recordChoices(rows);
              var out=recipes.map(function(recipe,ri){var keep=rows.filter(function(r){return r.recipe===ri&&r.checked;}).map(function(r){return r.ingredient;});return Object.assign({},recipe,{ingredients:(recipe.ingredients||[]).filter(function(_,ii){return keep.indexOf(ii)>=0;})});}).filter(function(r){return r.ingredients.length;});
              finish(out);
            }}
          ]
        });
        // If the sheet is closed any other way (e.g. replaced by another sheet), treat as cancel.
        var watch=setInterval(function(){if(settled){clearInterval(watch);return;}if(!modal||!document.body.contains(modal)){clearInterval(watch);finish(null);}},400);
      });
    });
  }

  window.RecipeIngredientPicker={version:VERSION,pick:pick,isStaple:function(name){return isStaple(name,householdOverrides||{});},setStaple:setStaple,_canonical:canonical,_defaults:DEFAULT_STAPLES};
})();
