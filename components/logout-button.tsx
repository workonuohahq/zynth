"use client";

import { useState } from "react";
import { LogOut, X, ShieldCheck } from "lucide-react";
import { clearPwaCredential, pwaFetch } from "@/lib/pwa/client";

export default function LogoutButton(){
  const [open,setOpen]=useState(false),[busy,setBusy]=useState(false);
  async function logout(){
    setBusy(true);
    try{
      // Revoke the server record while this authenticated session is still
      // valid, then remove the browser's local PushSubscription as well.
      try{
        const registration=await navigator.serviceWorker?.getRegistration("/");
        const subscription=await registration?.pushManager.getSubscription();
        if(subscription){
          await fetch("/api/push/unsubscribe",{
            method:"POST",
            headers:{"Content-Type":"application/json"},
            credentials:"same-origin",
            body:JSON.stringify({endpoint:subscription.endpoint})
          }).catch(()=>undefined);
          await subscription.unsubscribe().catch(()=>false);
        }
      }catch{/* Server-side logout revocation remains authoritative. */}

      const res=await pwaFetch("/auth/signout",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"}});
      await clearPwaCredential();
      if(res.redirected){window.location.assign(res.url);return}
      window.location.assign("/login");
    }catch{await clearPwaCredential();window.location.assign("/login")}
  }
  return <><button type="button" className="logout-button" onClick={()=>setOpen(true)} disabled={busy}><LogOut size={16}/><span>{busy?"Signing out…":"Sign out"}</span></button>
  {open&&<div className="logout-dialog-backdrop" role="presentation" onMouseDown={e=>{if(e.currentTarget===e.target&&!busy)setOpen(false)}}><section className="logout-dialog" role="dialog" aria-modal="true" aria-labelledby="logout-title"><button type="button" className="logout-dialog-close" aria-label="Close" onClick={()=>setOpen(false)} disabled={busy}><X size={18}/></button><div className="logout-dialog-icon"><ShieldCheck size={24}/></div><span className="account-logout-kicker">SECURE SESSION</span><h3 id="logout-title">Sign out of ZYNTH?</h3><p>Your current session and this device's push subscription will be ended. You can sign back in and enable notifications again whenever you’re ready.</p><div className="logout-dialog-actions"><button type="button" className="logout-cancel" onClick={()=>setOpen(false)} disabled={busy}>Cancel</button><button type="button" className="logout-confirm" onClick={logout} disabled={busy}><LogOut size={16}/>{busy?"Signing out…":"Sign out"}</button></div></section></div>}</>;
}
