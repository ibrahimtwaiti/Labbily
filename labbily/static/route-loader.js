'use strict';

// Navigation must know every allowed destination before its renderer is downloaded.
menus.admin.push(['billing',sv('الخطة والاستهلاك','Plan and usage')]);
menus.provider.push(['commerce',sv('الخطط والاشتراكات','Plans and subscriptions')]);
for (const role of Object.keys(menus)) {
  if (role !== 'provider') menus[role].push(['privacy',sv('الخصوصية وحذف البيانات','Privacy and deletion')]);
}
for (const role of Object.keys(menus)) menus[role].push(['support',role==='provider'?sv('مكتب الدعم','Support desk'):sv('الدعم والمساعدة','Help and support')]);
menus.provider.push(['privacyops',sv('البريد وطلبات الحذف','Email and deletion jobs')]);
menus.admin.push(['metadata',sv('كتالوج Meta والإعلانات','Meta catalogue and ads')]);
menus.provider.push(['metadata',sv('بيانات Meta للشركات','Workspace Meta data')]);
for (const role of ['admin','supervisor']) {
  menus[role].splice(2,0,['agents',sv('وكلاء الذكاء الاصطناعي','AI agents')]);
  menus[role].splice(3,0,['workflows',sv('مسارات الأتمتة','Workflows')]);
}
menus.provider.push(['agentpolicy',sv('إتاحة الوكلاء','Agent access')]);
menus.admin.splice(1,0,['setup',sv('قائمة الإعداد','Setup')]);
menus.admin.push(['campaigns',sv('الحملات','Campaigns')],['settings',sv('الإعدادات','Settings')]);
for (const role of ['admin','supervisor','reader']) menus[role].push(['lifecycle',sv('دورة حياة العميل','Contact lifecycle')]);

const routeScripts = Object.freeze({
  account: ['studio-tools','workspace-settings','account-center'],
  settings: ['studio-tools','workspace-settings','account-center'],
  team: ['studio-tools','workspace-settings','account-center'],
  contacts: ['studio-tools','customers'],
  tasks: ['calendar'],
  setup: ['studio-tools','onboarding','workspace-operations'],
  campaigns: ['studio-tools','workspace-operations'],
  lifecycle: ['studio-tools','workspace-operations'],
  inbox: ['studio-tools','agents','composer-attachments','service'],
  agents: ['studio-tools','agents'],
  agentpolicy: ['studio-tools','agents'],
  workflows: ['studio-tools','workflows','studio-directory','workflow-graph'],
  audit: ['studio-tools','workspace-settings','workspace-activity'],
  channels: ['studio-tools','workspace-settings','service-channels','meta-sdk','meta-integrations','channel-catalog','channel-health','channel-directory'],
  metadata: ['studio-tools','workspace-settings','meta-sdk','meta-data'],
  integrations: ['channel-catalog','provider-console'],
  requests: ['provider-records'],
  tenants: ['provider-records','channel-catalog','provider-console'],
  projects: ['projects'],
  operations: ['provider-console'],
  reports: ['analytics'],
  privacy: ['studio-tools','workspace-settings','completion'],
  privacyops: ['completion'],
  support: ['support'],
  commerce: ['commerce'],
  billing: ['studio-tools','workspace-settings','commerce']
});
const publicScripts = Object.freeze({
  '/': ['marketing'], '/platform': ['marketing'], '/pricing': ['marketing'],
  '/signup': ['commerce'], '/verify-email': ['completion'], '/accept-invite': ['completion'], '/reset-password': ['completion'], '/deletion-status': ['completion'],
  '/privacy': ['policies'], '/terms': ['policies']
});
const chunkFiles = JSON.parse(document.currentScript.dataset.assets);
const analyticsStyleURL = document.currentScript.dataset.reportHref;
const loadedChunks = new Map();
const chunkHints = new Map();
// Modules that ran after an earlier module of the same batch failed. They cannot run twice, so a route needing one reloads.
const staleChunks = new Set();

function chunkURL(name) {
  if (!Object.hasOwn(chunkFiles,name)) throw new Error('Unknown application asset');
  return chunkFiles[name];
}

// Scripts inserted with async=false share one ordered queue per document. Insert a batch that way only when no other
// script is in flight, so a stalled module of an abandoned route never holds back the next route.
let scriptsInFlight = 0;

function loadChunk(name, ordered = false) {
  if (loadedChunks.has(name)) return loadedChunks.get(name);
  const script = document.createElement('script');
  script.src = chunkURL(name);
  // Dynamically inserted scripts with async=false download in parallel and run in insertion order.
  script.async = !ordered;
  scriptsInFlight++;
  const pending = new Promise((resolve,reject) => {
    // A timed-out classic script can still execute. Never insert a second copy on retry.
    const timer=setTimeout(()=>{
      staleChunks.add(name);
      reject(new Error(sv('انتهت مهلة التحميل. حدّث الصفحة.','Loading timed out. Reload the page.')));
    },30000);
    script.onload = () => {
      clearTimeout(timer);
      scriptsInFlight--;
      resolve();
    };
    script.onerror = () => {
      clearTimeout(timer);
      scriptsInFlight--;
      loadedChunks.delete(name);
      script.remove();
      reject(new Error(sv('تعذر تحميل أدوات الصفحة. أعد المحاولة أو حدّث الصفحة لاستلام أحدث إصدار.','Page tools could not load. Retry or refresh for the latest version.')));
    };
  });
  loadedChunks.set(name,pending);
  document.head.append(script);
  return pending;
}

function hintChunk(name, rel) {
  if (loadedChunks.has(name) || chunkHints.get(name) === rel) return;
  const link = document.createElement('link');
  link.rel = rel;
  link.as = 'script';
  link.href = chunkURL(name);
  chunkHints.set(name,rel);
  link.onerror = () => {
    if (chunkHints.get(name) === rel) chunkHints.delete(name);
    link.remove();
  };
  document.head.append(link);
}

async function loadScripts(files) {
  // Insert every script at once instead of preloading: each script element fires load or error, while a script that
  // reused a failed preload could leave WebKit waiting forever. Wait for the whole batch before reporting a failure,
  // so that a retry cannot queue the failed module behind modules that are still downloading.
  if (files.some(name => staleChunks.has(name))) {
    location.reload();
    return new Promise(() => {});
  }
  if (scriptsInFlight) {
    for (const name of files) await loadChunk(name);
    return;
  }
  const inserted = files.map(name => !loadedChunks.has(name));
  const results = await Promise.allSettled(files.map(name => loadChunk(name, true)));
  const failed = results.findIndex(result => result.status === 'rejected');
  if (failed < 0) return;
  // Later modules of this batch ran without the failed one and may have wrapped globals it was meant to define first.
  results.forEach((result, index) => {
    if (index > failed && inserted[index] && result.status === 'fulfilled') staleChunks.add(files[index]);
  });
  throw results[failed].reason;
}

// P9-R4: Shared Components V3 (selects, pickers, date and time, dialogs, drawers) load before any workspace screen.
function loadRouteAssets(view) {
  if(['overview','reports'].includes(view)&&menus[me.role].some(([key])=>key==='reports')&&!document.querySelector('link[data-analytics]')){
    const link=document.createElement('link');
    link.rel='stylesheet';
    link.dataset.analytics='';
    link.href=analyticsStyleURL;
    link.onerror=()=>link.remove();
    document.head.append(link);
  }
  if(view==='overview'&&me.role==='provider')return loadScripts(['components','channel-catalog','provider-console']);
  if(view==='overview'&&menus[me.role].some(([key])=>key==='reports'))return loadScripts(['components','analytics','dashboard',...(me.role==='admin'?['channel-catalog']:[])]);
  return loadScripts(['components',...(Object.hasOwn(routeScripts,view) ? routeScripts[view] : [])]);
}

function loadPublicAssets(path) {
  return loadScripts(Object.hasOwn(publicScripts,path) ? publicScripts[path] : []);
}

// An explicit pointer/keyboard intent can warm at most two destinations per document.
// Only the packaged UI modules enter the HTTP cache; visiting a link drives all API reads.
const warmedRoutes = new Set();
let intentTimer;
function warmLink(event) {
  clearTimeout(intentTimer);
  if (!me || warmedRoutes.size >= 2 || navigator.connection?.saveData ||
      ['slow-2g','2g'].includes(navigator.connection?.effectiveType)) return;
  const anchor = event.target.closest?.('a[href]');
  if (!anchor || anchor.origin !== location.origin) return;
  const match = /^\/(?:app|provider)\/([a-z]+)\/?$/.exec(anchor.pathname);
  const view = match?.[1];
  if (!view || !Object.hasOwn(routeScripts,view) || warmedRoutes.has(view) ||
      !menus[me.role]?.some(([key]) => key === view)) return;
  intentTimer = setTimeout(() => {
    if (!anchor.isConnected || routeScripts[view].every(name => loadedChunks.has(name))) return;
    warmedRoutes.add(view);
    for (const name of routeScripts[view]) hintChunk(name,'prefetch');
  },140);
}
document.addEventListener('pointerover',warmLink);
document.addEventListener('focusin',warmLink);
document.addEventListener('pointerout',() => clearTimeout(intentTimer));
document.addEventListener('focusout',() => clearTimeout(intentTimer));
