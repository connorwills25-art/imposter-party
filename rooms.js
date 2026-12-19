'use strict';
const liveGameURL='https://connorwills25-art.github.io/imposter-party/?v=7';
const codeFormat=c=>c.slice(0,4)+' '+c.slice(4);
const codeClean=c=>String(c||'').toUpperCase().replace(/[\s-]/g,'');
const codeValid=c=>/^[A-HJ-NP-Z2-9]{8}$/.test(c);
let launching=false;
function clearRoomURL(){
  if(location.hash)try{history.replaceState(null,'',location.pathname+location.search)}catch{}
}
function roomForm(){
  const hosting=homeMode==='host';
  return `<section class="panel entry">
    <h2>${hosting?'Host a room':'Join a room'}</h2>
    <p>${hosting?'Play together or from anywhere. Turn on Typed clues in the lobby to play remotely.':'Enter the code on the host’s screen or scan their QR with your camera.'}</p>
    <label>Nickname<input id="alias" maxlength="18" placeholder="Your name" autocomplete="off" enterkeyhint="${hosting?'go':'next'}"></label>
    ${hosting?'':`<label>Room code<input id="roomKey" value="${clean(inviteCode)}" maxlength="12" placeholder="ABCD 2345" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="go"></label>`}
    <small>${hosting?'Keep this tab open while you host. ':'Use a nickname the group will recognise. '}Internet required.</small>
    <div role="alert" class="error" id="formError"></div>
    </section>${playBtn('net-connect',hosting?'Create room':'Join game',hosting?'plus':'play')}`;
}
function sessionData(){
  try{return JSON.parse(sessionStorage.getItem('imp.live7'))}catch{return null}
}
function remember(r){
  try{sessionStorage.setItem('imp.live7',JSON.stringify({code:r.code,hosting:r.hosting,name:r.name,key:r.identity.key,
    state:r.hosting?r.state:null,serial:r.serial,revision:r.rev,at:Date.now()}))}catch{}
}
function initJoin(){
  if(location.hash==='#duel'){
    homeMode='local';
    prefs.size=2;prefs.spies=1;
    clearRoomURL();
    screen('setup');
    return;
  }
  const hash=location.hash.match(/^#(join|host)=([a-zA-Z0-9-]+)$/);
  const save=sessionData();
  if(hash&&codeValid(codeClean(hash[2]))){
    homeMode='join';inviteCode=codeClean(hash[2]);
    if(save&&save.code===inviteCode&&save.hosting===(hash[1]==='host')&&Date.now()-save.at<6*3600000){
      startRoom(save.name,save.hosting,save.code,save);return;
    }
  }
  screen('setup');
}
function aliasClean(n){
  return String(n||'').replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,'').trim().replace(/\s+/g,' ').slice(0,18);
}
function connectForm(){
  if(launching)return;
  const name=aliasClean($('#alias').value),hosting=homeMode==='host',code=codeClean($('#roomKey')?.value);
  if(!name){$('#formError').textContent='Add a nickname first.';$('#alias').focus();return}
  if(!hosting&&!codeValid(code)){$('#formError').textContent='Check the eight letters and numbers on the host’s phone.';$('#roomKey').focus();return}
  startRoom(name,hosting,code);
}
function lobbySettings(spies){
  const packs=selectedPacks();
  const category=packs.length===allPacks().length?'All '+packs.length+' categories':packs.length===1?packs[0].name:packs.length+' categories';
  const {rounds,laps,seconds,hints,twists}=prefs;
  return {rounds,laps,seconds,spies,hints,twists:!!twists&&!prefs.typed,category,typed:!!prefs.typed};
}
async function startRoom(name,hosting,code,saved=null){
  launching=true;
  const button=$('[data-do=net-connect]');
  if(button){button.disabled=true;button.textContent='Connecting…'}
  try{
    const identity=await PartyWire.create(saved?.key);
    if(hosting)code=identity.code;
    const state=hosting?(saved?.state||{seq:0,phase:'lobby',players:[{id:'p0',name,online:true,score:0}],num:0,settings:lobbySettings(prefs.spies)}):null;
    const r=room={hosting,name,code,identity,state,me:hosting?'p0':'',view:null,linked:false,error:'',
      created:Date.now(),serial:saved?.serial||0,rev:saved?.revision||0,lastReply:0,waiting:null,shown:false,picks:[],lastDraw:'',clockDelta:0};
    if(hosting){
      for(const p of state.players)if(p.id!=='p0')p.last=Date.now();
      r.invite=liveGameURL+'#join='+code;r.qr=inviteQR(r.invite);r.view=roomView(state,'p0');
    }
    try{history.replaceState(null,'',location.pathname+location.search+'#'+(hosting?'host':'join')+'='+code)}catch{}
    mode='room';header();remember(r);paintRoom(true);
    r.wire=PartyWire.open({identity,code,hosting,
      onLink:up=>{
        if(room!==r)return;
        r.linked=up;
        if(!hosting&&up)syncGuest(r,true);
        if(!up)r.shown=false;
        paintRoom();
      },
      onData:(peer,data)=>{if(room===r&&data&&typeof data==='object'){
        if(hosting)hostReceive(r,peer,data);else guestReceive(r,data);
      }},
      onGone:peer=>{
        if(room!==r||!hosting)return;
        const p=state.players.find(p=>p.peer===peer);
        if(p&&p.online){p.online=false;publish(r)}
      }
    });
    r.interval=setInterval(()=>maintain(r),1000);
    if(hosting&&saved)publish(r);
    wakeHost();
  }catch(error){
    if(room)endRoom(false);
    else screen('setup');
    if($('#formError'))$('#formError').textContent='Open the live HTTPS game in a current browser to join a room.';
    else notice('Couldn’t start this room. Try the live link.');
  }finally{launching=false}
}
async function wakeHost(){
  const r=room;
  if(!r?.hosting||document.hidden||r.wake&&!r.wake.released)return;
  try{
    const lock=await navigator.wakeLock.request('screen');
    if(room!==r)lock.release();else r.wake=lock;
  }catch{}
}
function syncGuest(r,force=false){
  if(!r.linked||r.error)return;
  r.lastSync=Date.now();
  return r.wire.send(null,{op:'join',name:r.name,rev:force||!r.view?-1:r.rev});
}
function maintain(r){
  if(r!==room)return;
  const t=Date.now();
  if(r.hosting){
    let changed=false;
    for(const p of r.state.players){
      if(p.peer&&p.online&&t-p.last>23500){p.online=false;changed=true}
    }
    if(changed)publish(r);
  }else if(r.linked&&!r.error){
    if(r.waiting&&t-r.waiting.sent>2300){
      r.waiting.sent=t;
      r.wire.send(null,{op:'action',action:r.waiting.action});
    }
    if(t-(r.lastSync||0)>8200)syncGuest(r);
    if(t-r.lastReply>20000&&t-r.created>20000){r.lastReply=t;r.wire.reconnect()}
  }
  if(!r.error&&t-r.created>9000&&!r.slow){r.slow=true;if(!r.linked||!r.view)paintRoom()}
  if(t-(r.kept||r.created)>60000){r.kept=t;remember(r)}
}
function sendView(r,p){
  r.wire.send(p.peer,{op:'view',me:p.id,rev:r.rev,at:Date.now(),view:roomView(r.state,p.id)});
}
function publish(r){
  if(r.state.phase==='lobby'&&r.state.players.length===2)r.state.settings.spies=1;
  r.rev++;
  const last=r.view?.seq;
  r.view=roomView(r.state,'p0');
  if(last!==r.view.seq)resetTurn(r);
  remember(r);paintRoom(last!==r.view.seq);
  if(!r.batch)r.batch=setTimeout(()=>{
    r.batch=null;
    if(room!==r)return;
    for(const p of r.state.players)if(p.peer&&p.online)sendView(r,p);
  },75);
}
function refreshLobby(){
  const r=room;
  if(!r?.hosting||r.state.phase!=='lobby')return;
  r.state.settings=lobbySettings(r.state.settings.spies);
  publish(r);
}
function playAction(r,action,actor){
  const changed=roomEngine(r.state,action,actor,{draw:()=>draw(selectedPacks()),now:Date.now()});
  if(changed)publish(r);
  return changed;
}
function hostReceive(r,peer,data){
  const s=r.state;
  let p=s.players.find(p=>p.peer===peer);
  if(data.op==='leave'){
    if(!p)return;
    if(s.phase==='lobby')s.players=s.players.filter(x=>x!==p);
    else p.online=false;
    publish(r);return;
  }
  if(!p&&data.op==='join'){
    const name=aliasClean(data.name);
    const reject=reason=>r.wire.send(peer,{op:'error',reason});
    if(s.phase!=='lobby')return reject('A match is in progress. Ask the host to return to the lobby.');
    if(!name||s.players.some(x=>x.name.toLowerCase()===name.toLowerCase()))return reject('That nickname is taken. Try another one.');
    p={id:'p'+(++r.serial),name,score:0,online:true,peer,last:Date.now()};
    s.players.push(p);publish(r);return;
  }
  if(!p)return;
  p.last=Date.now();
  const back=!p.online;p.online=true;
  if(data.op==='action'&&playAction(r,data.action,p.id))return;
  if(back)publish(r);
  else if(data.op==='action'||data.rev!==r.rev)sendView(r,p);
  else r.wire.send(peer,{op:'pong',at:Date.now()});
}
function resetTurn(r){
  r.shown=false;r.picks=[];r.waiting=null;r.draftClue='';
  if(['passGuess','points','resetScores','reviewGuess','duelInfo'].includes(modal))closeSheet();
  if(r.view?.phase==='result')sound('win');
  if(r.view?.phase==='cards')sound('start');
}
function guestReceive(r,data){
  r.lastReply=Date.now();
  if(data.op==='error'||data.op==='closed'){
    r.error=data.reason||'The host closed the room.';r.view=null;r.shown=false;
    r.wire.close();clearInterval(r.interval);closeSheet();paintRoom(true);return;
  }
  if(data.op!=='view'||!data.view||data.rev<r.rev)return;
  const old=r.view;
  r.me=data.me;r.rev=data.rev;r.view=data.view;r.clockDelta=data.at-Date.now();
  const changed=!old||r.view.seq!==old.seq;
  if(changed)resetTurn(r);
  if(r.waiting&&(r.view.ready.includes(r.me)||r.view.chosen.includes(r.me)||r.view.voted.includes(r.me)))r.waiting=null;
  if(!changed&&r.shown&&r.view.phase==='cards')return;
  paintRoom(changed);
}
function issue(type,ids=[],text){
  const r=room;
  if(!r?.view||!r.linked||r.waiting)return;
  const action={type,ids:ids.slice(),seq:r.view.seq};
  if(type==='guess'||type==='clue')action.text=text;
  if(r.hosting){
    if(!playAction(r,action,'p0'))notice('Waiting for the other phones. Check who is connected.');
  }else{
    r.shown=false;r.waiting={action,sent:Date.now()};
    r.wire.send(null,{op:'action',action});paintRoom();
  }
}
function askLeave(){
  const host=room.hosting,playing=room.view&&room.view.phase!=='lobby';
  if(room.error||!room.view)return endRoom();
  openSheet('exitRoom',host?'Close the room?':'Leave the room?',`<div class="scroll"><p>${host?'Closing disconnects everyone. Returning to the lobby keeps the group and their points.':'You can rejoin with this code when the host is back in the lobby.'}</p></div>`,playBtn('close','Stay in room','')+(host&&playing?'<button class="link" data-do="net-lobby">Return to lobby</button>':'')+`<button class="link danger" data-do="net-exit">${host?'Close for everyone':'Leave room'}</button>`);
}
function endRoom(send=true){
  const r=room;
  if(!r)return;
  clearInterval(r.interval);clearTimeout(r.batch);
  r.wake?.release().catch(()=>{});
  if(send&&r.wire&&!r.error){
    if(r.hosting){for(const p of r.state.players)if(p.peer)r.wire.send(p.peer,{op:'closed'})}
    else r.wire.send(null,{op:'leave'});
    setTimeout(()=>r.wire.close(),500+35*(r.state?.players.length||1));
  }else r.wire?.close();
  room=null;
  try{sessionStorage.removeItem('imp.live7')}catch{}
  clearRoomURL();closeSheet();homeMode=r.hosting?'host':'join';inviteCode=r.hosting?'':r.code;screen('setup');
}
function roster(v){
  return `<div class="roster">${v.players.map(p=>`<div class="member">
    <span class="presence ${p.online?'here':''}" aria-label="${p.online?'Connected':'Offline'}"></span>
    <b>${clean(p.name)}${p.id===room.me?' (you)':''}</b>
    <small>${p.id==='p0'?'Host · ':p.online?'':'Offline · '}${p.score} ${p.score===1?'pt':'pts'}</small>
    ${room.hosting&&p.id!=='p0'?`<button data-do="net-remove" data-pid="${p.id}" aria-label="Remove ${clean(p.name)}">${icon('x',17)}</button>`:''}
  </div>`).join('')}</div>`;
}
function lobbyUI(r,v){
  const s=v.settings,n=v.players.length;
  const roles=n===2?'50% chance of an imposter':s.spies+' imposter'+(s.spies>1?'s':'');
  const info=`<div class="rule-chips"><span>${ruleSummary(s)}</span><span>${roles}</span><span>Hints ${s.hints?'on':'off'}</span>${s.twists?'<span>Twists on</span>':''}${r.hosting?'':s.typed?'<span>Typed clues</span>':'<span>Spoken clues</span>'}</div>`;
  const invite=r.hosting?`<div class="invite"><div class="qr">${r.qr}</div><div>
    <div class="kicker">Room code</div><h2>${codeFormat(r.code)}</h2>
    <button class="link-button" data-do="net-share">Share invite</button>
    <button class="link copy-invite" data-do="net-copy">Copy link</button></div></div>
    <p class="fine">Scan with a phone camera or enter the code in Join room. Keep this host tab open.</p>`:
    `<div class="kicker">Room ${codeFormat(r.code)}</div><h2>You’re in!</h2><p>Waiting for ${clean(v.players[0].name)} to start.</p>`;
  const tooMany=n>2&&s.spies*2>=n;
  const disabled=n<2||!v.players.every(p=>p.online)||tooMany||!r.linked;
  const label=n<2?'Need 1 more player':tooMany?'Reduce imposters or add players':!v.players.every(p=>p.online)?'Waiting for connections':n===2?'Start duel':'Start match';
  return `<section class="panel room-lobby">${invite}
    <h3>Players (${n})</h3>${roster(v)}
    ${n===2?duelIntro():''}
    ${r.hosting?'<div class="host-rules">'+switchControl('net-typed','Typed clues',s.typed?'Send clues to the room':'Play from different places',s.typed,icon('chat',42))+categoryControl()+optionsControl(s)+'</div>':'<h3>'+clean(s.category)+'</h3>'}
    ${info}${r.hosting&&v.players.some(p=>p.score)?'<button class="link lobby-reset" data-do="net-resetScores">Reset points</button>':''}</section>${r.hosting?playBtn('net-start',label,disabled?'':'play',disabled?'disabled':''):secondary('quit','Leave room')}`;
}
function nameOf(v,id){
  return clean(v.players.find(p=>p.id===id)?.name||'Player');
}
function roundLabel(v){
  return v.phase==='cards'?`<div class="kicker">${gamePrefix(v.settings,v.num)}Your card</div>`:
    roundTitle(v.settings,v.num,v.lap);
}
function waitingFor(v,list){
  const waiting=v.players.filter(p=>!list.includes(p.id));
  return `<h3>${list.length} of ${v.players.length} ${v.phase==='cards'?'ready':v.phase==='choice'?'have chosen':'voted'}</h3>
    <p>${waiting.length?'Waiting for '+waiting.map(p=>clean(p.name)+(p.online?'':' (offline)')).join(', '):'Everyone is ready.'}</p>`;
}
function offlineNote(v){
  const absent=v.players.filter(p=>!p.online);
  if(!absent.length)return '';
  return `<p class="offline">Offline · ${absent.map(p=>clean(p.name)).join(', ')}. Reopen the original game tab to reconnect.</p>`;
}
function cardsUI(r,v){
  if(r.waiting||v.ready.includes(r.me)){
    return `<section class="panel round">${roundLabel(v)}${icon('card',64)}
      <h2>${r.waiting?'Checking in…':'Card hidden'}</h2>${waitingFor(v,v.ready)}</section>`+
      (v.players.length>2&&r.hosting&&v.players.every(p=>!p.online||v.ready.includes(p.id))?playBtn('net-skip','Skip offline players',''):'');
  }
  const {spy,text}=v.card;
  const hidden=`<h2>${nameOf(v,r.me)}, you’re up!</h2><div class="back-card"><i>?</i></div><p>Look at your own screen and keep your role secret.</p>`;
  const front=v.players.length===2?duelCard(r.me===v.detective,spy,text,v.cat,v.emoji):`<h2>${spy?'You’re an imposter!':'You’re a player!'}</h2>
    <div class="category">${clean(v.emoji)} ${clean(v.cat)}</div>
    <div class="reveal"><div class="kicker">${spy?(v.settings.hints?'Your hint':'No hint'):'Secret word'}</div>
    <strong>${clean(text)||'???'}</strong></div>
    <p>${spy?(v.settings.hints?'Remember this hint. You only get one.':'Follow the clues and blend in.'):'Remember the word for every round.'}</p>`;
  return `<div class="panel identity private">${roundLabel(v)}${r.shown?front:hidden}</div>`+
    (r.shown?playBtn('net-ready','Hide & ready','lock'):playBtn('net-show','Reveal my card','eye'));
}
// Only submitted clues enter this list. Unsent text stays on the current device.
function clueLog(r,v,compact=false){
  if(!v.settings.typed||(!v.clues.length&&compact))return '';
  const people=new Map(v.players.map(p=>[p.id,p.name]));
  const lines=v.clues.map((c,i)=>{
    const mine=r.me===c.id;
    const header=i&&c.lap===v.clues[i-1].lap?'':`<div class="log-round">Round ${c.lap}</div>`;
    return header+`<div class="clue-line ${mine?'mine':''}"><b>${clean(people.get(c.id)||'Player')}${mine?' (you)':''}</b><span dir="auto">${clean(c.text)}</span></div>`;
  }).join('');
  return `<div class="clue-box${compact?' compact':''}">
    <div class="log-label">${icon('chat',25)} Room clues</div>
    <div class="clue-list" role="log" aria-label="Room clues" aria-live="polite" tabindex="0">
    ${lines||'<p class="log-start">Clues appear here as you play.</p>'}</div>
    </div>`;
}
function typedTurn(r,v){
  const id=v.order[v.turn],mine=id===r.me,next=v.order[v.turn+1],last=v.turn+1===v.order.length;
  const offline=v.players.some(p=>p.id===id&&!p.online);
  const title=mine?'Your turn!':nameOf(v,id)+'’s turn';
  const deadline=v.deadline?v.deadline-r.clockDelta:0;
  const subtitle=last?endOfLap(v.players.length,v.lap,v.settings.laps):
    'Up next <b>'+(next===r.me?'You':nameOf(v,next))+'</b>';
  const compose=`<div class="composer">
    <label for="clueWord">Your clue</label><small>Everyone will see it. Keep the secret hidden.</small>
    <input type="text" id="clueWord" autocorrect="off" autocapitalize="none" spellcheck="false" autocomplete="off" enterkeyhint="send" maxlength="60" placeholder="Type a clue…" aria-describedby="clueError">
    <div id="clueError" role="alert" class="error"></div></div>`;
  const status=mine?(r.waiting?'<p role="status">Sending your clue…</p>':compose):
    `<p class="typing-status">${offline?'Waiting for '+nameOf(v,id)+' to reconnect.':nameOf(v,id)+' will send a clue.'}</p>`;
  return `<div class="progress"><strong>Turn ${v.turn+1} of ${v.order.length}</strong><span><i style="width:${100*(v.turn+1)/v.order.length}%"></i></span></div>
    <section class="panel round typed-turn">${roundLabel(v)}
    <h2>${title}</h2><div class="category">${clean(v.emoji)} ${clean(v.cat)}</div>
    ${deadline?`<div class="countdown" data-end="${deadline}">${clockText(deadline)}</div>`:''}
    ${clueLog(r,v)}${status}<div class="up-next">${subtitle}</div>
    </section>${mine?playBtn('net-clue',r.waiting?'Sending…':'Send clue','chev',r.waiting?'disabled':''):
    v.players.length>2&&r.hosting&&offline?playBtn('net-skipTurn','Skip offline player','chev'):''}`;
}
function sendClue(r,v){
  if(r.waiting||v.phase!=='clues'||!v.settings.typed||v.order[v.turn]!==r.me)return;
  const input=$('#clueWord'),text=clueText(input?.value);
  if(!text){
    $('#clueError').textContent='Type a clue up to 60 characters.';
    input.focus();return;
  }
  issue('clue',[],text);
}
function cluesUI(r,v){
  if(v.settings.typed)return typedTurn(r,v);
  const speaker=v.order[v.turn],next=v.order[v.turn+1];
  const active=speaker===r.me,skip=v.players.length>2&&r.hosting&&v.players.some(p=>p.id===speaker&&!p.online);
  return turnScreen({settings:v.settings,num:v.num,lap:v.lap,turn:v.turn,total:v.order.length,
    speaker:nameOf(v,speaker),next:next?(next===r.me?'You':nameOf(v,next)):'',
    active,skip,sending:!!r.waiting,offline:offlineNote(v),cat:v.cat,emoji:v.emoji,
    twist:v.twist,deadline:v.deadline?v.deadline-r.clockDelta:0});
}
function choiceUI(r,v){
  if(!r.waiting&&!v.chosen.includes(r.me))return pollScreen(v.settings,v.num,v.lap);
  const done=v.players.every(p=>!p.online||v.chosen.includes(p.id));
  return `<section class="panel round">${roundLabel(v)}${icon('vote',64)}
    <h2>${r.waiting?'Sending choice…':'Choice locked in'}</h2>
    ${waitingFor(v,v.chosen)}</section>`+
    (v.players.length>2&&r.hosting&&done?playBtn('net-finishPoll','Count choices so far','check'):'');
}
function voteUI(r,v){
  if(v.players.length===2){
    const detective=nameOf(v,v.detective);
    const other=v.players.find(p=>p.id!==v.detective);
    if(r.me===v.detective&&!r.waiting)return duelDecision(roundLabel(v),detective,clean(other.name),'net-');
    return `<section class="panel round poll-card">${roundLabel(v)}${icon('spy',58)}
      <h2>${r.waiting?'Sending your call…':'Decision time'}</h2>
      <p>${r.waiting?'One moment…':detective+' is deciding whether to trust you.'}</p>${offlineNote(v)}</section>`;
  }
  const n=v.settings.spies;
  if(r.waiting||v.voted.includes(r.me)){
    return `<section class="panel round">${roundLabel(v)}${icon('vote',64)}<h2>${r.waiting?'Sending vote…':'Vote locked in'}</h2>${waitingFor(v,v.voted)}</section>`+
      (r.hosting&&v.players.every(p=>!p.online||v.voted.includes(p.id))?playBtn('net-finish','Count votes so far',''):'');
  }
  const ids=v.players.filter(p=>p.id!==r.me).map(p=>p.id);
  return `<section class="panel round">${roundLabel(v)}
    <h2>Who’s bluffing?</h2>
    <p>Pick ${n} ${n===1?'suspect':'suspects'} privately. A catch needs more than half the votes. An accurate vote can earn you an extra point.</p>
    <div class="votes">${ids.map(id=>`<button data-do="net-pick" data-pid="${id}" aria-pressed="${r.picks.includes(id)}"><i>${icon('check',16)}</i><span>${nameOf(v,id)}</span></button>`).join('')}</div>
    <b class="tally" aria-live="polite">${r.picks.length} of ${n} selected</b>
    </section>${playBtn('net-vote','Lock in vote','check',r.picks.length===n?'':'disabled')}`;
}
function guessUI(r,v){
  const who=nameOf(v,v.guesser);
  if(v.guesser===r.me){
    if(r.waiting)return `<section class="panel round">${roundLabel(v)}<h2>Sending guess…</h2></section>`;
    return guessForm(roundLabel(v),who,'net-',v.emoji+' '+v.cat,v.caught.length>1);
  }
  const offline=v.players.some(p=>p.id===v.guesser&&!p.online);
  return `<section class="panel round guess-card">${roundLabel(v)}${icon('spy',60)}
    <h2>${v.caught.length>1?'Imposters caught!':'Imposter caught!'}</h2>
    <div class="reveal"><div class="kicker">Last chance</div><strong>${who}’s guess</strong></div>
    <p>Keep the secret to yourself. ${who} gets one try to steal the point.</p>
    ${offline?'<p class="offline">Waiting for '+who+' to reconnect.</p>':'<p class="fine" role="status">Waiting for a guess…</p>'}
    </section>`+(v.players.length>2&&r.hosting&&offline?playBtn('net-skipGuess','Skip offline guess',''):'');
}
function resultsUI(r,v){
  const final=v.num>=v.settings.rounds,canGo=v.players.every(p=>p.online);
  return outcomeCard(roundLabel(v),v.result,v.players,offlineNote(v)+(r.hosting?'':'<p class="fine">Waiting for the host.</p>'),final&&v.settings.rounds>1)+
    (r.hosting?playBtn(final?'net-rematch':'net-next',final?'Play again':'Next game',final?'repeat':'play',canGo?'':'disabled')+secondary('net-lobby','Back to lobby'):'');
}
function paintRoom(focus=false){
  const r=room;if(!r)return;
  const v=r.view;
  let ui;
  if(r.error)ui=`<section class="panel round"><h2>Room unavailable</h2><p>${clean(r.error)}</p></section>${playBtn('net-exit','Back','')}`;
  else if(!r.linked||!v){
    ui=`<section class="panel round">${icon('players',60)}
      <h2>${r.slow?'Still connecting…':r.hosting?'Opening room…':'Finding your host…'}</h2>
      <div class="kicker">${codeFormat(r.code)}</div>
      <p>${r.hosting?'Checking the connection. Keep this tab open.':'Check the code and make sure the host has the game open.'}</p>
      ${r.slow?'<p>Check your internet or try a different network.</p>':''}</section>${r.slow?playBtn('net-retry','Reconnect','repeat'):''}${secondary('net-exit','Cancel')}`;
  }else ui=({lobby:lobbyUI,cards:cardsUI,clues:cluesUI,choice:choiceUI,vote:voteUI,guess:guessUI,result:resultsUI})[v.phase](r,v);
  if(r.linked&&!r.error&&v?.settings.typed&&v.clues.length&&['choice','vote','guess','result'].includes(v.phase)){
    const log=clueLog(r,v,true);
    const marker=ui.includes('<div class="votes">')?'<div class="votes">':'</section>';
    ui=ui.replace(marker,()=>log+marker);
  }
  if(!focus&&ui===r.lastDraw)return;
  const reading=$('.clue-list');
  const top=reading&&reading.scrollTop;
  const focused=document.activeElement?.id==='clueWord';
  const caret=focused?document.activeElement.selectionStart:0;
  const before=$('.roster')?.scrollTop;
  r.lastDraw=ui;main.className='room '+(v?.phase||'connecting');main.innerHTML=ui;
  if(before&&$('.roster'))$('.roster').scrollTop=before;
  const log=$('.clue-list');
  if(log)log.scrollTop=focus||!reading?log.scrollHeight:top;
  const input=$('#clueWord');
  if(input&&r.draftClue&&v?.phase==='clues'&&v.settings.typed){
    input.value=r.draftClue;
    if(focused&&!focus){input.focus({preventScroll:true});input.setSelectionRange(caret,caret)}
  }
  if(focus){main.focus({preventScroll:true});window.scrollTo(0,0)}
}
async function shareRoom(share){
  const url=room.invite;
  if(share&&navigator.share){
    try{await navigator.share({title:'Imposter',text:'Join my Imposter game',url});return}
    catch(e){if(e.name==='AbortError')return}
  }
  try{await navigator.clipboard.writeText(url);notice('Invite link copied')}
  catch{
    openSheet('link','Invite link',`<div class="scroll"><p>Select and copy this link.</p><input class="copy-url" readonly value="${clean(url)}"></div>`,playBtn('close','Done','check'));
    $('.copy-url').select();
  }
}
function roomAction(b){
  const op=b.dataset.do.slice(4),id=b.dataset.pid;
  if(op==='connect')return connectForm();
  const r=room;if(!r)return;
  const v=r.view;
  if(op==='exit')return endRoom();
  if(op==='retry'){r.created=Date.now();r.slow=false;r.wire.reconnect();paintRoom();return}
  if(op==='copy'||op==='share')return shareRoom(op==='share');
  if(op==='lobby'){closeSheet();return issue('lobby')}
  if(op==='typed'&&r.hosting&&v.phase==='lobby'){
    prefs.typed=!v.settings.typed;saveOptions();refreshLobby();
    if(prefs.typed&&prefs.twists)notice('Twist cards paused for typed clues');
    return;
  }
  if(op==='clue')return sendClue(r,v);
  if(op==='reviewGuess'&&r.hosting&&v.phase==='result')return reviewGuess(v.result,'net-');
  if(op==='acceptGuess'){
    if(r.hosting&&modal==='reviewGuess'&&v.phase==='result'&&canReview(v.result)){
      closeSheet();issue('acceptGuess');
    }
    return;
  }
  if(op==='remove'&&r.hosting){
    const p=r.state.players.find(p=>p.id===id);
    if(!p?.peer)return;
    openSheet('remove','Remove player?',`<div class="scroll"><p>Remove ${clean(p.name)} from the lobby?</p></div>`,
      playBtn('net-kick','Remove player','',`data-pid="${id}"`)+'<button class="link" data-do="close">Cancel</button>');return;
  }
  if(op==='kick'&&r.hosting&&v.phase==='lobby'){
    const p=r.state.players.find(p=>p.id===id);closeSheet();if(!p?.peer)return;
    r.state.players=r.state.players.filter(q=>q!==p);
    r.wire.send(p.peer,{op:'error',reason:'The host removed you from this lobby.'});
    publish(r);return;
  }
  if(op==='show'){r.shown=true;paintRoom(true);return}
  if(op==='resetScores'&&r.hosting&&v.phase==='lobby')return resetPrompt('net-');
  if(op==='confirmReset'&&r.hosting&&v.phase==='lobby'&&modal==='resetScores'){
    closeSheet();issue('resetScores');return;
  }
  if(op==='guess'&&v.phase==='guess'&&v.guesser===r.me){
    const text=readGuess();
    if(text)issue('guess',[],text);
    return;
  }
  if(op==='passGuess')return confirmPass('net-');
  if(op==='skipGuess')return confirmPass('net-',true);
  if(op==='confirmPass'||op==='confirmSkip'){
    if(v.phase==='guess'&&modal==='passGuess'){
      closeSheet();issue(op==='confirmPass'?'passGuess':'skipGuess');
    }
    return;
  }
  if(op==='pick'){
    const need=v.settings.spies;
    if(r.picks.includes(id))r.picks=r.picks.filter(x=>x!==id);
    else if(need===1)r.picks=[id];
    else if(r.picks.length<need)r.picks.push(id);
    else return notice('Deselect a player to change your vote.');
    main.querySelectorAll('[data-do=net-pick]').forEach(el=>el.setAttribute('aria-pressed',r.picks.includes(el.dataset.pid)));
    $('.tally').textContent=r.picks.length+' of '+need+' selected';
    main.querySelector('.primary').disabled=r.picks.length!==need;return;
  }
  issue(op,r.picks);
}
document.addEventListener('input',e=>{
  if(room&&e.target.id==='clueWord'){
    room.draftClue=e.target.value;
    $('#clueError').textContent='';
  }
});
document.addEventListener('visibilitychange',()=>{
  if(!document.hidden&&room){
    wakeHost();
    if(!room.hosting)syncGuest(room,true);
  }
});
document.addEventListener('keydown',e=>{
  if(e.key==='Enter'&&e.target.matches('#alias,#roomKey')){
    if(e.target.id==='alias'&&$('#roomKey')&&!$('#roomKey').value)$('#roomKey').focus();
    else connectForm();
  }
});
window.addEventListener('hashchange',()=>{
  if(!room&&mode==='setup')initJoin();
});
