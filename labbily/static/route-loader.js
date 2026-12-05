'use strict';

// Navigation must know every allowed destination before its renderer is downloaded.
menus.admin.push(['billing',sv('الخطة والاستهلاك','Plan and usage')]);
menus.provider.push(['commerce',sv('الخطط والتسجيل','Plans and registrations')]);
for (const role of Object.keys(menus)) {
  if (role !== 'provider') menus[role].push(['privacy',sv('الخصوصية وحذف البيانات','Privacy and deletion')]);
}
for (const role of Object.keys(menus)) menus[role].push(['support',role==='provider'?sv('مكتب الدعم','Support desk'):sv('الدعم والمساعدة','Help and support')]);
menus.provider.push(['privacyops',sv('البريد وطلبات الحذف','Email and deletion jobs')]);
menus.admin.push(['metadata',sv('الكتالوج والعملاء المحتملون والإعلانات','Catalogs, leads and ad reports')]);
menus.provider.push(['metadata',sv('بيانات Meta للشركات','Workspace Meta data')]);
for (const role of ['admin','supervisor']) {
  menus[role].splice(2,0,['agents',sv('وكلاء الذكاء الاصطناعي','AI agents')]);
  menus[role].splice(3,0,['workflows',sv('مسارات الأتمتة','Workflows')]);
}
menus.provider.push(['agentpolicy',sv('إتاحة الوكلاء','Agent access')]);
menus.admin.splice(1,0,['setup',sv('قائمة الإعداد','Getting started')]);
menus.admin.push(['campaigns',sv('الحملات','Campaigns')],['settings',sv('الإعدادات','Settings')]);
for (const role of ['admin','supervisor','reader']) menus[role].push(['lifecycle',sv('دورة حياة العميل','Contact lifecycle')]);

const routeScripts = Object.freeze({
  account: ['studio-tools','workspace-settings'],
  settings: ['studio-tools','workspace-settings'],
  contacts: ['studio-tools','customers'],
  tasks: ['calendar'],
  setup: ['studio-tools','onboarding','workspace-operations'],
  campaigns: ['studio-tools','workspace-operations'],
  lifecycle: ['studio-tools','workspace-operations'],
  inbox: ['studio-tools','agents','service'],
  agents: ['studio-tools','agents'],
  agentpolicy: ['studio-tools','agents'],
  workflows: ['studio-tools','workflows','studio-directory','workflow-graph'],
  channels: ['studio-tools','service-channels','meta-sdk','meta-integrations','channel-directory'],
  metadata: ['meta-sdk','meta-data'],
  integrations: ['provider-console'],
  tenants: ['provider-console'],
  operations: ['provider-console'],
  reports: ['studio-tools','service-reports'],
  privacy: ['completion'],
  privacyops: ['completion'],
  support: ['support'],
  commerce: ['commerce'],
  billing: ['commerce']
});
const publicScripts = Object.freeze({
  '/': ['marketing'], '/platform': ['marketing'], '/pricing': ['marketing'],
  '/signup': ['commerce'], '/verify-email': ['completion'], '/accept-invite': ['completion'], '/reset-password': ['completion'], '/deletion-status': ['completion'],
  '/privacy': ['policies'], '/terms': ['policies']
});
const chunkFiles = JSON.parse(document.currentScript.dataset.assets);
const loadedChunks = new Map();
const chunkHints = new Map();

function chunkURL(name) {
  if (!Object.hasOwn(chunkFiles,name)) throw new Error('Unknown application asset');
  return chunkFiles[name];
}

function loadChunk(name) {
  if (loadedChunks.has(name)) return loadedChunks.get(name);
  const script = document.createElement('script');
  script.src = chunkURL(name);
  const pending = new Promise((resolve,reject) => {
    script.onload = resolve;
    script.onerror = () => {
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
  // Download independent bytes together, then evaluate the legacy modules in dependency order.
  for (const name of files.slice(1)) hintChunk(name,'preload');
  for (const name of files) await loadChunk(name);
}

// P9-R4: Shared Components V3 (selects, pickers, date and time, dialogs, drawers) load before any workspace screen.
function loadRouteAssets(view) {
  if(view==='overview'&&me.role==='provider')return loadScripts(['components','provider-console']);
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
