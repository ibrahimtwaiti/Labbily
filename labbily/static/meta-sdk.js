'use strict';
// No access tokens, SDK responses or authorization codes enter storage or logs.
let metaSdkPromise;
function metaSdk(appId,version){
 if(!metaSdkPromise)metaSdkPromise=new Promise((resolve,reject)=>{
  const failed=()=>{
   clearTimeout(timer);
   script.remove();
   metaSdkPromise=null;
   reject(new Error(sv('تعذر تحميل نافذة Meta. أعد المحاولة.','Could not load Meta. Please retry.')));
  };
  const timer=setTimeout(failed,30000);
  window.fbAsyncInit=()=>{
   clearTimeout(timer);
   try{FB.init({appId,version,autoLogAppEvents:false,xfbml:false});resolve()}catch{failed()}
  };
  const script=document.createElement('script');script.src='https://connect.facebook.net/en_US/sdk.js';script.async=true;
  script.onerror=failed;
  document.head.appendChild(script);
 });
 return withLoading(()=>metaSdkPromise);
}
