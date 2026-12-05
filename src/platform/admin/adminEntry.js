'use strict';
// ============================================================
// PLATFORM ADMIN ENTRY v1.0.0 — STEP 14A
// Shows an "Admin dashboard" shortcut on the profile screen, only for an
// active platform admin (PlatformAdminFoundation). UI helper only: the
// security boundary is /api/admin-stats + protected platformAdmins.
// ============================================================
(function(){
  if(window.__familyAppAdminEntry)return;window.__familyAppAdminEntry=true;
  var ID='familyapp-admin-entry',isAdmin=false;
  function foundation(){return window.PlatformAdminFoundation||null;}
  function ensure(){
    var screen=document.getElementById('screen-profile'),existing=document.getElementById(ID);
    if(!isAdmin){if(existing)existing.remove();return;}
    if(!screen||existing&&screen.contains(existing))return;
    var a=document.createElement('a');a.id=ID;a.href='/admin';
    a.setAttribute('style','display:flex;align-items:center;gap:10px;margin:12px 14px 4px;padding:12px 14px;border-radius:16px;background:linear-gradient(135deg,#03706a,#0b8a7f);color:#fff;text-decoration:none;font-weight:800;font-size:14px;box-shadow:0 6px 16px rgba(3,112,106,.22)');
    a.innerHTML='<span style="width:30px;height:30px;border-radius:9px;background:rgba(255,255,255,.18);display:grid;place-items:center"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg></span><span style="flex:1">Admin dashboard<small style="display:block;font-weight:600;opacity:.8;font-size:11.5px">Gebruik en statistieken</small></span><span style="opacity:.8">›</span>';
    screen.insertBefore(a,screen.firstChild);
  }
  function later(){setTimeout(ensure,0);setTimeout(ensure,400);}
  function bindFoundation(){var f=foundation();if(!f||typeof f.subscribe!=='function')return false;f.subscribe(function(){isAdmin=!!(f.has&&f.has('platform.operations.read'));later();});return true;}
  function wrapNavigation(){
    if(typeof window.showScreen!=='function'||window.showScreen.__adminEntry)return typeof window.showScreen==='function';
    var original=window.showScreen;var wrapped=function(id){var r=original.apply(this,arguments);if(id==='profile')later();return r;};wrapped.__adminEntry=true;window.showScreen=wrapped;return true;
  }
  function boot(){var tries=0,bound=false,wrapped=false;(function attempt(){if(!bound)bound=bindFoundation();if(!wrapped)wrapped=wrapNavigation();if(!(bound&&wrapped)&&tries++<40)setTimeout(attempt,250);})();}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();
})();
