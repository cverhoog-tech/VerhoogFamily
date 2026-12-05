'use strict';

const baseApp = require('./app');

module.exports = async function handler(req, res) {
  let statusCode = 200;
  let body = '';
  const headers = {};
  const capture = {
    setHeader(name, value) { headers[String(name)] = value; return capture; },
    status(code) { statusCode = Number(code) || 200; return capture; },
    send(value) { body = value == null ? '' : String(value); return capture; },
    end(value) { if (value != null) body = String(value); return capture; }
  };

  try {
    await baseApp(req, capture);
  } catch (error) {
    console.error('[FamilyApp] base shell failed', error);
    res.status(500).send('FamilyApp shell unavailable');
    return;
  }

  if (statusCode >= 400) {
    Object.keys(headers).forEach((name) => res.setHeader(name, headers[name]));
    res.status(statusCode).send(body);
    return;
  }

  body = body
    .replace('src/core/navigation.js"', 'src/core/navigation.js?v=cleaning-refresh-1"')
    .replace('<html lang="nl">', '<html lang="nl" class="familyapp-auth-prepaint">')
    .replaceAll('/api/brand-icon?variant=192&v=5', '/api/brand-icon?variant=192&v=10')
    .replaceAll('/api/brand-icon?variant=180&v=5', '/api/brand-icon?variant=180&v=10')
    .replaceAll('/api/brand-icon?variant=32&v=5', '/api/brand-icon?variant=32&v=10')
    .replaceAll('/api/brand-icon?variant=login&v=5-login1', '/api/brand-icon?variant=login&v=10-login1')
    .replaceAll('manifest.json?v=5', 'manifest.json?v=10')
    .replaceAll('src/core/appIcon.js?v=6', 'src/core/appIcon.js?v=11')
    .replaceAll('src/core/authenticatedSessionController.js?v=3', 'src/core/authenticatedSessionController.js?v=5')
    .replaceAll('src/core/googleAuthMobileFix.js?v=2', 'src/core/googleAuthMobileFix.js?v=3')
    .replaceAll('/src/core/loginBrandV7.js?v=2', '/src/core/loginBrandV7.js?v=4')
    .replaceAll('src/modules/tasks/v3/taskOverviewV3.js?v=3', 'src/modules/tasks/v3/taskOverviewV3.js?v=4')
    .replaceAll('content="#140724"', 'content="#0b3428"');

  // Remove the old global Gemini/AI floating panel from the served app shell.
  // It was a legacy experiment and should not appear on any screen anymore.
  const aiPanelStart = body.indexOf('<!-- AI PANEL (floating, per screen) -->');
  const aiPanelEnd = body.indexOf('<!-- ACHIEVEMENTS -->', aiPanelStart);
  if (aiPanelStart !== -1 && aiPanelEnd !== -1) {
    body = body.slice(0, aiPanelStart) + body.slice(aiPanelEnd);
  }

  if (!body.includes('familyapp-auth-first-paint')) {
    body = body.replace('</head>', '  <style id="familyapp-auth-first-paint">\n'
      + 'html.familyapp-auth-prepaint,html.familyapp-auth-prepaint body{background:#0b3428!important}\n'
      + 'html.familyapp-auth-prepaint body:before{content:"";position:fixed;inset:0;z-index:9998;background:#0b3428;pointer-events:none}\n'
      + 'html.familyapp-auth-prepaint #login-screen{z-index:9999!important;background:#0b3428!important}\n'
      + 'html.familyapp-auth-prepaint #login-screen>*{visibility:hidden!important}\n'
      + 'html.familyapp-auth-locked .app-header,html.familyapp-auth-locked .bottom-nav,html.familyapp-auth-locked .screen{visibility:hidden!important;pointer-events:none!important}\n'
      + 'html.familyapp-auth-locked #login-screen,html.familyapp-auth-locked #household-onboarding{visibility:visible!important;pointer-events:auto!important}\n'
      + '</style>\n</head>');
  }
  if (!body.includes('loginBrandV7.css?v=4')) {
    body = body.replace('</head>', '  <link rel="preconnect" href="https://res.cloudinary.com" crossorigin>\n  <link rel="stylesheet" href="/src/styles/loginBrandV7.css?v=4">\n</head>');
  }
  if (!body.includes('tasksV3.css?v=2')) {
    body = body.replace('</head>', '  <link rel="stylesheet" href="/src/styles/tasksV3.css?v=2">\n</head>');
  }
  if (!body.includes('tasksV3Polish.css?v=2')) {
    body = body.replace('</head>', '  <link rel="stylesheet" href="/src/styles/tasksV3Polish.css?v=2">\n</head>');
  }
  if (!body.includes('tasksV3InteractionPolish.css?v=1')) {
    body = body.replace('</head>', '  <link rel="stylesheet" href="/src/styles/tasksV3InteractionPolish.css?v=1">\n</head>');
  }
  if (!body.includes('tasksV3DarkPremium.css?v=2')) {
    body = body.replace('</head>', '  <link rel="stylesheet" href="/src/styles/tasksV3DarkPremium.css?v=2">\n</head>');
  }
  if (!body.includes('feedDarkPremiumV1.css?v=1')) {
    body = body.replace('</head>', '  <link rel="stylesheet" href="/src/styles/feedDarkPremiumV1.css?v=1">\n</head>');
  }
  if (!body.includes('contextBackNavigationV1.css?v=1')) {
    body = body.replace('</head>', '  <link rel="stylesheet" href="/src/styles/contextBackNavigationV1.css?v=1">\n</head>');
  }
  if (!body.includes('calendarCleaningPremiumV1.css?v=1')) {
    body = body.replace('</head>', '  <link rel="stylesheet" href="/src/styles/calendarCleaningPremiumV1.css?v=1">\n</head>');
  }
  if (!body.includes('cleaning-sheet-consistency-v1.css?v=1')) {
    body = body.replace('</head>', '  <link rel="stylesheet" href="/src/styles/cleaning-sheet-consistency-v1.css?v=1">\n</head>');
  }
  if (!body.includes('loginBrandV7.js?v=4')) {
    body = body.replace('</body>', '  <script src="/src/core/loginBrandV7.js?v=4"></script>\n</body>');
  }
  if (!body.includes('microsoftAuthV1.js?v=1')) {
    body = body.replace('</body>', '  <script src="/src/core/microsoftAuthV1.js?v=1"></script>\n</body>');
  }
  if (!body.includes('manualAuthRecoveryV1.js?v=1')) {
    body = body.replace('</body>', '  <script src="/src/core/manualAuthRecoveryV1.js?v=1"></script>\n</body>');
  }
  if (!body.includes('manualRegistrationBetaV1.js?v=1')) {
    body = body.replace('</body>', '  <script src="/src/core/manualRegistrationBetaV1.js?v=1"></script>\n</body>');
  }
  if (!body.includes('pwaIconV8.js?v=3')) {
    body = body.replace('</body>', '  <script src="/src/core/pwaIconV8.js?v=3"></script>\n</body>');
  }
  if (!body.includes('cleaningMoreMenuIcon.js?v=1')) {
    body = body.replace('</body>', '  <script src="/src/core/cleaningMoreMenuIcon.js?v=1"></script>\n</body>');
  }
  if (!body.includes('taskPresentationModelV3.js?v=3')) {
    body = body.replace('</body>', '  <script src="/src/modules/tasks/v3/taskPresentationModelV3.js?v=3"></script>\n  <script src="/src/modules/tasks/v3/taskOverviewV3.js?v=4"></script>\n  <script src="/src/modules/tasks/v3/taskDetailV3.js?v=3"></script>\n</body>');
  }
  if (!body.includes('contextBackNavigationV1.js?v=1')) {
    body = body.replace('</body>', '  <script src="/src/core/contextBackNavigationV1.js?v=1"></script>\n</body>');
  }
  if (!body.includes('calendarCleaningPresentationV1.js?v=1')) {
    body = body.replace('</body>', '  <script src="/src/modules/calendar/calendarCleaningPresentationV1.js?v=1"></script>\n</body>');
  }
  if (!body.includes('cleaningPlanRefreshV1.js?v=3')) {
    body = body.replace('</body>', '  <script src="/src/modules/cleaning/cleaningPlanRefreshV1.js?v=3"></script>\n</body>');
  }

  // Feedback round 2 — keep these as small companions around existing canonical owners.
  if (!body.includes('familyAppGroceryIconRegistryV1.js?v=1')) {
    body = body.replace('</body>', '  <script src="/src/ui/icons/familyAppGroceryIconRegistryV1.js?v=1"></script>\n</body>');
  }
  if (!body.includes('groceryProductLexiconEnhanceV1.js?v=1')) {
    body = body.replace('</body>', '  <script src="/src/modules/shop/groceryProductLexiconEnhanceV1.js?v=1"></script>\n</body>');
  }
  if (!body.includes('recipePhotoUploadFixV1.js?v=2')) {
    body = body.replace('</body>', '  <script src="/src/modules/recipes/recipePhotoUploadFixV1.js?v=2"></script>\n</body>');
  }
  if (!body.includes('moreMenuDismissV1.js?v=1')) {
    body = body.replace('</body>', '  <script src="/src/core/moreMenuDismissV1.js?v=1"></script>\n</body>');
  }
  if (!body.includes('taskCompletionFeedbackV1.js?v=1')) {
    body = body.replace('</body>', '  <script src="/src/modules/tasks/v3/taskCompletionFeedbackV1.js?v=1"></script>\n</body>');
  }

  // Startup performance: the branded loader has its own inline critical CSS.
  // Load all regular application styles without blocking the browser's first paint.
  // The startup loader waits for these links before revealing the app shell.
  body = body.replace(/<link\b([^>]*\brel=["']stylesheet["'][^>]*)>/gi, function (match) {
    if (match.includes('data-familyapp-nonblocking-style')) return match;
    return match.slice(0, -1)
      + ' media="print" data-familyapp-nonblocking-style="1"'
      + ' onload="this.media=\'all\';this.dataset.familyappStyleReady=\'1\';window.dispatchEvent(new Event(\'familyapp:style-ready\'))"'
      + ' onerror="this.media=\'all\';this.dataset.familyappStyleReady=\'1\';window.dispatchEvent(new Event(\'familyapp:style-ready\'))">';
  });

  Object.keys(headers).forEach((name) => res.setHeader(name, headers[name]));
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.status(statusCode).send(body);
};
