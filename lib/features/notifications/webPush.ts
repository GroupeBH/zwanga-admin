"use client";
import { useEffect, useState } from 'react';
import { baseApi } from '../api/baseApi';
import { useAppDispatch } from '@/lib/hooks';

const api = baseApi.injectEndpoints({ endpoints: b => ({
  getAdminPushConfig: b.query<{enabled:boolean;publicKey:string|null},void>({query:()=>'/admin/web-push'}),
  subscribeAdminPush: b.mutation<unknown,{endpoint:string;keys:{p256dh:string;auth:string}}>({query:body=>({url:'/admin/web-push',method:'POST',body})}),
  unsubscribeAdminPush: b.mutation<unknown,string>({query:endpoint=>({url:'/admin/web-push',method:'DELETE',body:{endpoint}})}),
}) });
const OWNER = 'zwanga.admin.push.owner';
const supported = () => typeof window!=='undefined' && window.isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const keyBytes = (key:string) => Uint8Array.from(atob(key.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-key.length%4)%4)),c=>c.charCodeAt(0));

export function useAdminWebPush(userId?: string, allowed = false) {
  const dispatch=useAppDispatch();
  const {data:config}=api.useGetAdminPushConfigQuery(undefined,{skip:!userId||!allowed});
  const [subscribe]=api.useSubscribeAdminPushMutation(), [unsubscribe]=api.useUnsubscribeAdminPushMutation();
  const [active,setActive]=useState(false),[busy,setBusy]=useState(false),[problem,setProblem]=useState(''),[available,setAvailable]=useState(false);

  useEffect(()=>{
    setAvailable(supported()); setActive(false);
    if(!supported() || !userId || !allowed) return;
    let cancelled=false;
    async function restore() {
      const registration=await navigator.serviceWorker.getRegistration('/');
      const sub=await registration?.pushManager.getSubscription();
      if(!sub) { localStorage.removeItem(OWNER); return; }
      if(localStorage.getItem(OWNER)!==userId) { await sub.unsubscribe(); localStorage.removeItem(OWNER); return; }
      if(!config?.enabled) return;
      const json=sub.toJSON();
      await subscribe({endpoint:sub.endpoint,keys:json.keys as {p256dh:string;auth:string}}).unwrap();
      if(!cancelled) setActive(true);
    }
    void restore().catch(()=>{ if(!cancelled) setProblem('Impossible de vérifier les alertes navigateur. Réessayez.'); });
    const receive=(event:MessageEvent)=>{
      if(event.data?.type==='admin-field-request') dispatch(baseApi.util.invalidateTags(['Notifications','FieldAgents']));
      if(event.data?.type==='admin-rescue-support') dispatch(baseApi.util.invalidateTags(['Notifications','Support']));
    };
    navigator.serviceWorker.addEventListener('message',receive);
    return ()=>{cancelled=true;navigator.serviceWorker.removeEventListener('message',receive);};
  },[userId,allowed,config?.enabled,subscribe,dispatch]);

  async function disable() {
    if(!supported()) return;
    const registration=await navigator.serviceWorker.getRegistration('/');
    const sub=await registration?.pushManager.getSubscription();
    if(sub) { await sub.unsubscribe(); await unsubscribe(sub.endpoint).unwrap(); }
    localStorage.removeItem(OWNER); setActive(false);
  }
  async function toggle() {
    if(busy) return; setBusy(true);setProblem('');
    try {
      if(active) { await disable();return; }
      if(!config?.enabled || !config.publicKey || !userId) throw Error('Les alertes navigateur ne sont pas encore configurées.');
      const permission=await Notification.requestPermission();
      if(permission!=='granted') throw Error('Autorisez les notifications dans les paramètres du navigateur pour recevoir les alertes.');
      await navigator.serviceWorker.register('/admin-web-push-sw.js',{scope:'/',updateViaCache:'none'});
      const registration=await navigator.serviceWorker.ready;
      let sub=await registration.pushManager.getSubscription();
      const applicationServerKey=keyBytes(config.publicKey);
      if(sub && sub.options.applicationServerKey && new Uint8Array(sub.options.applicationServerKey).toString()!==applicationServerKey.toString()) {await sub.unsubscribe();sub=null;}
      sub ??= await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey});
      try { await subscribe({endpoint:sub.endpoint,keys:sub.toJSON().keys as {p256dh:string;auth:string}}).unwrap(); }
      catch { await sub.unsubscribe();throw Error('L’activation a échoué. Réessayez.'); }
      localStorage.setItem(OWNER,userId);setActive(true);
    } catch(error) {setProblem(error instanceof Error?error.message:'Action impossible. Réessayez.');}
    finally {setBusy(false);}
  }
  return {active,busy,available,configured:config?.enabled,problem,toggle,disable};
}
