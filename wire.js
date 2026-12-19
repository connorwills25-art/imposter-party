'use strict';
// One websocket per phone. Only discovery uses broadcasts. All game messages
// go directly between the host and one participant, using per-peer Web Crypto keys.
const PartyWire=(()=>{
  const ascii=new TextEncoder(),decoder=new TextDecoder();
  const letters='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const curve={name:'ECDH',namedCurve:'P-256'};
  const b64=bytes=>{
    let s='';
    for(let i=0;i<bytes.length;i+=4096)s+=String.fromCharCode(...bytes.subarray(i,i+4096));
    return btoa(s);
  };
  const decode=s=>Uint8Array.from(atob(s),ch=>ch.charCodeAt(0));
  async function identify(pub){
    const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',ascii.encode('imposter/v7/'+pub)));
    return Array.from(bytes.subarray(0,8),n=>letters[n&31]).join('');
  }
  async function create(saved){
    const key=saved||await crypto.subtle.exportKey('jwk',(await crypto.subtle.generateKey(curve,true,['deriveKey'])).privateKey);
    const priv=await crypto.subtle.importKey('jwk',key,curve,false,['deriveKey']);
    const pub=key.x+'.'+key.y;
    return {key,pub,priv,code:await identify(pub)};
  }
  function open({identity,code,hosting,onLink,onData,onGone}){
    let ws=null,stop=false,tries=0,attempt=0,lastSent=0,lastHost=0,lastAdvert=0,server='',linked=false,queueTimer,checkTimer;
    let lastSeen=0,retryAt=0,work=Promise.resolve(),out=Promise.resolve();
    const keys=new Map(),routes=new Map(),pending=new Map(),seen=new Set();
    const aad=ascii.encode('imposter/7/'+code);
    async function secret(peer){
      if(!keys.has(peer)){
        if(!/^[\w-]{43}\.[\w-]{43}$/.test(peer))throw Error('Invalid peer');
        const [x,y]=peer.split('.');
        const pk=await crypto.subtle.importKey('jwk',{kty:'EC',crv:'P-256',x,y},curve,false,[]);
        keys.set(peer,await crypto.subtle.deriveKey({name:'ECDH',public:pk},identity.priv,{name:'AES-GCM',length:256},false,['encrypt','decrypt']));
      }
      return keys.get(peer);
    }
    function link(up){
      if(linked===up)return;
      linked=up;onLink(up);
    }
    function post(payload,uid){
      if(stop||ws?.readyState!==1)return;
      const packet=(uid?'\x1f'+uid+'\x1f':'')+JSON.stringify(payload);
      if(packet.length<=99000)ws.send(packet);
    }
    function advertise(){
      if(Date.now()-lastAdvert<350)return;
      lastAdvert=Date.now();post({beacon:identity.pub});
    }
    async function receive(raw,source){
      if(stop||source!==ws||typeof raw!=='string'||raw.length>105000)return;
      const {message:m,type,uid}=JSON.parse(raw);
      if(type==='leave'&&uid){
        for(const [peer,route] of routes)if(route===uid){
          routes.delete(peer);
          if(hosting)onGone(peer);
          else if(server===peer){lastHost=0;link(false)}
        }
        return;
      }
      if(type||!m||!uid||typeof uid!=='string'||uid.includes('\x1f'))return;
      if(hosting&&m.knock){advertise();return}
      if(!hosting&&typeof m.beacon==='string'&&m.beacon.length===87){
        if(server&&server!==m.beacon)return;
        if(!server&&(await identify(m.beacon))!==code)return;
        if(stop||source!==ws)return;
        server=m.beacon;routes.set(server,uid);lastHost=Date.now();link(true);return;
      }
      if(typeof m.from!=='string'||m.from.length!==87||(!hosting&&m.from!==server)
         ||typeof m.box!=='string'||typeof m.iv!=='string'||m.iv.length!==16||seen.has(m.iv))return;
      const key=await secret(m.from);
      const body=JSON.parse(decoder.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:decode(m.iv),additionalData:aad},key,decode(m.box))));
      if(stop||source!==ws||body.to!==identity.pub||Math.abs(Date.now()-body.at)>600000)return;
      seen.add(m.iv);if(seen.size>4096)seen.delete(seen.values().next().value);
      routes.set(m.from,uid);
      if(!hosting){lastHost=Date.now();link(true)}
      onData(m.from,body.data);
    }
    async function deliver(peer,data){
      const key=await secret(peer);
      const iv=crypto.getRandomValues(new Uint8Array(12));
      const bytes=ascii.encode(JSON.stringify({at:Date.now(),to:peer,data}));
      const box=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad},key,bytes);
      const uid=routes.get(peer);
      if(uid)post({from:identity.pub,iv:b64(iv),box:b64(new Uint8Array(box))},uid);
    }
    function pump(){
      clearTimeout(queueTimer);
      if(!pending.size||stop)return;
      const wait=lastSent+30-Date.now();
      if(wait>0){queueTimer=setTimeout(pump,wait);return}
      const [peer,data]=pending.entries().next().value;
      pending.delete(peer);lastSent=Date.now();
      out=out.then(()=>deliver(peer,data)).catch(()=>{});
      if(pending.size)queueTimer=setTimeout(pump,30);
    }
    function send(peer,data){
      if(!peer)peer=server;
      if(!routes.has(peer)||stop)return;
      if(hosting){pending.set(peer,data);pump()}
      else out=out.then(()=>deliver(peer,data)).catch(()=>{});
      return out;
    }
    function disconnect(){
      const old=ws;ws=null;old?.close();routes.clear();pending.clear();lastHost=0;link(false);
      retryAt=Date.now()+Math.min(10000,700*2**Math.min(4,tries++))+Math.random()*700;
    }
    function connect(){
      if(stop||ws)return;
      attempt=Date.now();
      let socket;
      try{socket=ws=new WebSocket('wss://itty.ws/c/imp-party7-'+code+'?announce=1')}
      catch{disconnect();return}
      socket.onopen=()=>{
        if(socket!==ws)return;
        tries=0;lastSeen=Date.now();lastAdvert=0;
        if(hosting){link(true);advertise()}else post({knock:1});
      };
      socket.onmessage=ev=>{
        if(socket!==ws)return;
        lastSeen=Date.now();
        work=work.then(()=>receive(ev.data,socket)).catch(()=>{});
      };
      socket.onerror=socket.onclose=()=>{if(socket===ws)disconnect()};
    }
    function check(){
      if(stop)return;
      const now=Date.now();
      if(!ws){if(now>retryAt)connect();return}
      if(ws.readyState!==1){if(now-attempt>15000)disconnect();return}
      if(hosting){if(now-lastAdvert>5000)advertise()}
      else {
        if(now-lastHost>14500)link(false);
        if(!linked&&now-lastAdvert>3600){lastAdvert=now;post({knock:1})}
        if(now-lastSeen>22000)disconnect();
      }
    }
    const revive=()=>{if(!document.hidden){if(ws&&Date.now()-lastSeen>18000)disconnect();retryAt=0;check()}};
    const offline=()=>disconnect();
    window.addEventListener('online',revive);window.addEventListener('offline',offline);
    document.addEventListener('visibilitychange',revive);
    checkTimer=setInterval(check,950);
    connect();
    return {send,reconnect(){disconnect();retryAt=0;connect()},close(){
      stop=true;clearInterval(checkTimer);clearTimeout(queueTimer);ws?.close();ws=null;pending.clear();keys.clear();routes.clear();
      window.removeEventListener('online',revive);window.removeEventListener('offline',offline);
      document.removeEventListener('visibilitychange',revive);
    }};
  }
  return {open,create};
})();
