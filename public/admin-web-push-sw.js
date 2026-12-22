/* No page/API cache: authenticated responses always come from the server. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('push', event => {
  let payload = {};
  try { payload = event.data?.json() ?? {}; } catch { /* Generic alert for malformed payload. */ }
  const rescue = payload?.type === 'rescue_support_alert';
  const id = rescue ? payload.ticketId : payload?.requestId;
  const validId = typeof id === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id);
  const path = rescue ? (validId ? '/support?ticket=' + id : '/support')
    : (validId ? '/demandes-agents?demande=' + id : '/demandes-agents');
  event.waitUntil(Promise.all([
    self.registration.showNotification(rescue ? 'Véhicule de secours · Urgent' : 'Nouvelle demande d’un agent', {
      body: rescue ? 'Un dossier urgent attend le support Zwanga.' : 'Une demande attend votre décision dans Zwanga Admin.',
      tag: (rescue ? 'rescue-support' : 'field-request') + (validId ? '-' + id : ''),
      data: {path},
    }),
    self.clients.matchAll({type:'window',includeUncontrolled:true}).then(windows => windows.forEach(client => client.postMessage({type:rescue ? 'admin-rescue-support' : 'admin-field-request'}))),
  ]));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const path=event.notification.data?.path;
  const safePath=typeof path==='string' && /^\/(?:demandes-agents(?:\?demande=[0-9a-f-]{36})?|support(?:\?ticket=[0-9a-f-]{36})?)$/i.test(path) ? path : '/demandes-agents';
  const url=new URL(safePath,self.location.origin).href;
  event.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(async windows=>{
    const existing=windows.find(client=>new URL(client.url).origin===self.location.origin);
    if(existing) {await existing.navigate(url);return existing.focus();}
    return self.clients.openWindow(url);
  }));
});
