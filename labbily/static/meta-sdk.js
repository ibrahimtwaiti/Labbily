'use strict';
// No access tokens, SDK responses or authorization codes enter storage or logs.
let metaSdkPromise;
function metaSdk(appId,version){
 if(!metaSdkPromise)metaSdkPromise=new Promise((resolve,reject)=>{
  window.fbAsyncInit=()=>{FB.init({appId,version,autoLogAppEvents:false,xfbml:false});resolve()};
  const script=document.createElement('script');script.src='https://connect.facebook.net/en_US/sdk.js';script.async=true;
  script.onerror=()=>{metaSdkPromise=null;reject(new Error(sv('تعذر تحميل نافذة Meta. أعد المحاولة.','Could not load Meta. Please retry.')))};
  document.head.appendChild(script);
 });
 return withLoading(()=>metaSdkPromise);
}
