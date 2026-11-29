'use strict';
const languageQuery=new URLSearchParams(location.search).get('lang');
const cookies=document.cookie.split('; ');
const languageCookie=(cookies.find(c=>c.startsWith('labbily_lang='))||cookies.find(c=>c.startsWith('wasla_lang=')))?.split('=')[1];
const LANG=['ar','en'].includes(languageQuery)?languageQuery:(languageCookie==='en'?'en':'ar');
document.cookie='labbily_lang='+LANG+'; Path=/; Max-Age=31536000; SameSite=Lax'+(location.protocol==='https:'?'; Secure':'');
const sv=(ar,en)=>LANG==='en'?en:ar;
document.documentElement.lang=LANG;
document.documentElement.dir=LANG==='ar'?'rtl':'ltr';
function tr(value){if(LANG==='ar')return value;const key=value.trim(),translated=window.LABBILY_EN[key];return translated===undefined?value.replace(/^(يرجى التحقق من الحقل:|قيمة غير صالحة:)/,m=>window.LABBILY_EN[m]||m):value.replace(key,()=>translated)}
function tMarkup(value){return LANG==='ar'?value:value.replace(/[\u0600-\u06ff][^<>"'`\n]*/g,tr)}
function languageLink(){const url=new URL(location.href);url.searchParams.set('lang',LANG==='ar'?'en':'ar');return `<a class="language-link" href="${url.pathname+url.search}" lang="${LANG==='ar'?'en':'ar'}" hreflang="${LANG==='ar'?'en':'ar'}">${LANG==='ar'?'English':'العربية'}</a>`}
if(LANG==='en'){
 document.querySelector('.skip').textContent='Skip to content';
 if (!document.querySelector('link[rel="canonical"]')) document.querySelector('meta[name="description"]').content='Conversation management, automation and customer service solutions.';
 document.querySelector('.loading').textContent='Loading Labbily…';
}
