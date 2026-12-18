const ALLOWED_PUSH_HOSTS=new Set(["fcm.googleapis.com","updates.push.services.mozilla.com","push.services.mozilla.com","web.push.apple.com","push.apple.com","notify.windows.com"]);
export function isAllowedPushEndpoint(value:unknown):value is string{
  if(typeof value!=="string"||value.length===0||value.length>2048)return false;
  try{
    const url=new URL(value);
    if(url.protocol!=="https:"||url.username||url.password||url.port||url.hash)return false;
    const host=url.hostname.toLowerCase();
    return ALLOWED_PUSH_HOSTS.has(host)||host.endsWith(".notify.windows.com");
  }catch{return false;}
}
