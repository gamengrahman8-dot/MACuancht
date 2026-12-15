const C='macuan-v4';
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(C).then(c=>fetch('/',{cache:'no-store'}).then(r=>{if(r.ok)return c.put('/',r)})).catch(()=>{}))});
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
const lib=u=>/(gstatic\.com|fonts\.googleapis\.com|cdn\.jsdelivr\.net)/.test(u.hostname);
self.addEventListener('fetch',e=>{
  const r=e.request,u=new URL(r.url);
  if(r.method!=='GET')return;
  if(lib(u)){ // کتابخانه‌ها: اول کش، بعد شبکه
    e.respondWith(caches.open(C).then(c=>c.match(r).then(h=>h||fetch(r).then(n=>{if(n.ok||n.type==='opaque')c.put(r,n.clone());return n}))));return}
  if(r.mode==='navigate'){ // صفحه: شبکه با مهلت ۱۰ ثانیه، وگرنه کش
    e.respondWith(new Promise(res=>{
      const cached=caches.match('/');let done=false;
      const t=setTimeout(()=>cached.then(h=>{if(h&&!done){done=true;res(h)}}),10000);
      fetch(r,{cache:'no-store'}).then(n=>{clearTimeout(t);if(n.ok){const c=n.clone();caches.open(C).then(x=>x.put('/',c))}if(!done){done=true;res(n)}}).catch(()=>cached.then(h=>{if(!done){done=true;res(h||Response.error())}}));
    }))}
});
self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil(self.clients.matchAll({type:'window'}).then(a=>a[0]?a[0].focus():self.clients.openWindow('/')))});
     
