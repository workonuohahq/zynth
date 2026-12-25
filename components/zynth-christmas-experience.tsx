"use client";
import { useEffect, useState } from "react";
type Settings={enabled:boolean;snow_enabled:boolean;sleigh_enabled:boolean;walkby_enabled:boolean;sparkles_enabled:boolean;greeting_enabled:boolean;intensity:"subtle"|"balanced"|"festive"};
const DEFAULTS:Settings={enabled:false,snow_enabled:true,sleigh_enabled:true,walkby_enabled:true,sparkles_enabled:true,greeting_enabled:true,intensity:"balanced"};
export default function ZynthChristmasExperience(){
 const [s,setS]=useState<Settings>(DEFAULTS),[sleigh,setSleigh]=useState(0),[walk,setWalk]=useState(0),[greet,setGreet]=useState(0);
 useEffect(()=>{let alive=true;const refresh=async()=>{try{const r=await fetch("/api/christmas",{cache:"no-store"});if(!r.ok)return;const j=await r.json();if(alive&&j.settings)setS({...DEFAULTS,...j.settings})}catch{/* Festive effects must never interfere with app availability. */}};
 void refresh();const poll=window.setInterval(()=>{if(document.visibilityState==="visible")void refresh()},30000);const focus=()=>void refresh();window.addEventListener("focus",focus);window.addEventListener("zynth-christmas-settings-updated",focus);
 return()=>{alive=false;window.clearInterval(poll);window.removeEventListener("focus",focus);window.removeEventListener("zynth-christmas-settings-updated",focus)}},[]);
 useEffect(()=>{if(!s.enabled)return;const timers:number[]=[];const scale=s.intensity==="festive"?.78:s.intensity==="subtle"?1.3:1;const later=(fn:()=>void,ms:number)=>{timers.push(window.setTimeout(fn,ms))};
 if(s.sleigh_enabled){const next=()=>later(()=>{setSleigh(v=>v+1);next()},(42000+Math.random()*58000)*scale);next()}
 if(s.walkby_enabled){const next=()=>later(()=>{setWalk(v=>v+1);next()},(78000+Math.random()*75000)*scale);next()}
 if(s.greeting_enabled){const next=()=>later(()=>{setGreet(v=>v+1);next()},(110000+Math.random()*100000)*scale);next()}
 return()=>timers.forEach(window.clearTimeout)},[s.enabled,s.sleigh_enabled,s.walkby_enabled,s.greeting_enabled,s.intensity]);
 if(!s.enabled)return null;
 const count=s.intensity==="festive"?42:s.intensity==="subtle"?16:28;
 return <div className={"zynth-christmas-layer intensity-"+s.intensity} aria-hidden="true">
 {s.snow_enabled&&<div className="zynth-christmas-snow">{Array.from({length:count},(_,i)=><i key={i} style={{left:((i*37)%100)+"%",animationDuration:(9+(i*13)%13)+"s",animationDelay:-((i*7)%19)+"s",fontSize:(7+(i%7)*1.4)+"px",opacity:.25+((i*11)%55)/100}}/>)}</div>}
 {s.sparkles_enabled&&<div className="zynth-christmas-glow"/>}
 {s.sleigh_enabled&&sleigh>0&&<div key={"sleigh-"+sleigh} className="zynth-santa-sleigh"><span className="zynth-sleigh-trail">✧　✦　·</span><span className="zynth-sleigh-reindeer">🦌🦌</span><span className="zynth-sleigh-cart">🛷</span><span className="zynth-sleigh-santa">🎅🏻</span></div>}
 {s.walkby_enabled&&walk>0&&<div key={"walk-"+walk} className="zynth-santa-walkby"><span>🎅🏻</span><span className="zynth-walk-gift">🎁</span></div>}
 {s.greeting_enabled&&greet>0&&<div key={"greet-"+greet} className="zynth-christmas-greeting"><span>✦</span> Merry Christmas from ZYNTH <span>✦</span></div>}
 </div>
}
