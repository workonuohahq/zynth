"use client";

import {Children,ReactNode,useEffect,useMemo,useRef,useState} from "react";
import {ChevronDown,ChevronUp,Pause,Play} from "lucide-react";

type Props={children:ReactNode;label:string;interval?:number;className?:string};

export default function VerticalLoopCarousel({children,label,interval=6500,className=""}:Props){
 const slides=useMemo(()=>Children.toArray(children),[children]);
 const [index,setIndex]=useState(0);
 const [paused,setPaused]=useState(false);
 const [hovered,setHovered]=useState(false);
 const [focused,setFocused]=useState(false);
 const [height,setHeight]=useState<number|undefined>(undefined);
 const [reducedMotion,setReducedMotion]=useState(false);
 const [transitioning,setTransitioning]=useState(true);
 const activeRef=useRef<HTMLDivElement|null>(null);
 const count=slides.length;
 const canSlide=count>1;

 useEffect(()=>{
  const query=window.matchMedia("(prefers-reduced-motion: reduce)");
  const update=()=>setReducedMotion(query.matches);
  update();query.addEventListener?.("change",update);
  return()=>query.removeEventListener?.("change",update);
 },[]);
 useEffect(()=>{
  const node=activeRef.current;if(!node)return;
  const measure=()=>setHeight(node.getBoundingClientRect().height);
  measure();
  if(typeof ResizeObserver!=="undefined"){
   const observer=new ResizeObserver(measure);observer.observe(node);
   return()=>observer.disconnect();
  }
 },[index,count,slides]);
 useEffect(()=>{
  if(!canSlide||paused||hovered||focused||reducedMotion)return;
  const timer=window.setInterval(()=>setIndex(v=>v+1),interval);
  return()=>window.clearInterval(timer);
 },[canSlide,paused,hovered,focused,reducedMotion,interval]);
 useEffect(()=>{
  if(index!==count)return;
  const timer=window.setTimeout(()=>{setTransitioning(false);setIndex(0);requestAnimationFrame(()=>requestAnimationFrame(()=>setTransitioning(true)));},560);
  return()=>window.clearTimeout(timer);
 },[index,count]);
 if(!count)return null;
 const go=(direction:number)=>{
  if(!canSlide)return;
  setTransitioning(true);
  setIndex(v=>direction>0?(v>=count?1:v+1):(v<=0?count-1:v-1));
 };
 const current=index===count?0:index;
 return <div className={`vertical-loop ${className}`} onMouseEnter={()=>setHovered(true)} onMouseLeave={()=>setHovered(false)} onFocusCapture={()=>setFocused(true)} onBlurCapture={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node|null))setFocused(false);}}>
  <div className="vertical-loop-viewport" style={{height:height?height+"px":undefined}} aria-label={label}>
   <div className="vertical-loop-track" style={{transform:`translateY(-${index*(height||0)}px)`,transition:transitioning&&!reducedMotion?"transform 560ms cubic-bezier(.22,.75,.25,1)":"none"}}>
    {slides.map((slide,i)=><div className="vertical-loop-slide" key={i} ref={i===current?activeRef:undefined} aria-hidden={i!==current} inert={i!==current}>{slide}</div>)}
    {canSlide&&<div className="vertical-loop-slide" aria-hidden="true" inert>{slides[0]}</div>}
   </div>
  </div>
  {canSlide&&<div className="vertical-loop-controls">
   <div className="vertical-loop-dots" aria-label={`Slide ${current+1} of ${count}`}>
    {slides.map((_,i)=><button key={i} type="button" className={i===current?"active":""} aria-label={`Show ${label} ${i+1}`} aria-current={i===current?"true":undefined} onClick={()=>{setTransitioning(true);setIndex(i);}}/> )}
   </div>
   <div className="vertical-loop-actions">
    <span>{String(current+1).padStart(2,"0")} <i>/</i> {String(count).padStart(2,"0")}</span>
    <button type="button" aria-label="Previous slide" onClick={()=>go(-1)}><ChevronUp size={16}/></button>
    <button type="button" aria-label="Next slide" onClick={()=>go(1)}><ChevronDown size={16}/></button>
    <button type="button" aria-label={paused?"Resume automatic slides":"Pause automatic slides"} onClick={()=>setPaused(v=>!v)}>{paused?<Play size={14}/>:<Pause size={14}/>}</button>
   </div>
  </div>}
 </div>;
}
