"use client";
import Link from "next/link";
import {usePathname} from "next/navigation";
import {Activity,CandlestickChart,LogOut,LockKeyhole,Settings,ShieldCheck,TrendingUp,UserRound,WalletCards} from "lucide-react";

const links=[
 {href:"/dashboard",label:"Overview",icon:WalletCards},
 {href:"/dashboard/investments",label:"Investments",icon:TrendingUp},
 {href:"/dashboard/vaults",label:"Vault",icon:ShieldCheck},
 {href:"/dashboard/transactions",label:"Activity",icon:Activity}
];

export default function DashboardNav({roles=[]}:{roles?:string[]}){
 const pathname=usePathname();
 const traderLinks=(roles.includes("trader")||roles.includes("admin"))?[{href:"/trader",label:"Arbitrage Scanner",icon:CandlestickChart}]:[];
 const mobileLinks=[...links,...traderLinks,{href:"/dashboard/account",label:"Account",icon:Settings}];
 return <>
  <aside className="dashboard-sidebar">
   <Link href="/dashboard" className="brand"><span className="brand-mark">Z</span><span>ZYNTH</span></Link>
   <div className="side-label">PORTFOLIO</div>
   <nav className="dashboard-links">{links.map(({href,label,icon:Icon})=><Link key={href} href={href} className={"nav-item "+(pathname===href?"active":"")}><Icon size={17}/><span>{label}</span></Link>)}</nav>
   {traderLinks.length>0&&<><div className="side-section-label">TRADING</div><nav className="dashboard-links">{traderLinks.map(({href,label,icon:Icon})=><Link key={href} href={href} className={"nav-item "+(pathname.startsWith(href)?"active":"")}><Icon size={17}/><span>{label}</span></Link>)}</nav></>}
   <div className="side-section-label">ACCOUNT</div>
   <nav className="dashboard-links">
    <Link href="/dashboard/account" className={"nav-item "+(pathname==="/dashboard/account"?"active":"")}><Settings size={17}/><span>Account</span></Link>
    <Link href="/dashboard/app-lock" className={"nav-item "+(pathname==="/dashboard/app-lock"?"active":"")}><LockKeyhole size={17}/><span>App lock</span></Link>
   </nav>
   <div className="side-bottom"><div className="secure"><ShieldCheck size={15}/><span>Protected session</span></div><form action="/auth/signout" method="post"><button className="profile-mini"><span className="avatar"><UserRound size={14}/></span><span><b>My account</b><small>Sign out</small></span><LogOut size={14}/></button></form></div>
  </aside>
  <nav className="mobile-nav">{mobileLinks.map(({href,label,icon:Icon})=><Link key={href} href={href} aria-label={label} className={pathname===href?"active":""}><Icon size={18}/><span>{label}</span></Link>)}</nav>
 </>;
}
