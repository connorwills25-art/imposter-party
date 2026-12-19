'use strict';
const $=s=>document.querySelector(s), main=$('#game'), sheet=$('#sheet'), nav=$('#nav');
const clean=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm=s=>s.normalize('NFD').toLowerCase().replace(/[^\p{L}\d]/gu,'');
const count=n=>n.toLocaleString('en-AU');
const range=n=>Array.from({length:n},(_,i)=>i);
const read=(key,fallback)=>{try{return JSON.parse(localStorage.getItem('imp.v1.'+key))??fallback}catch{return fallback}};
const save=(key,value)=>{try{localStorage.setItem('imp.v1.'+key,JSON.stringify(value));return true}catch{return false}};
let prefs=read('options',{size:6,spies:1,hints:true,names:[],selected:null,sound:true});
// Keep saved names and category choices. V2 used "rounds" for separate deals.
// The storage and room fields now map to Games (rounds) and Rounds (laps).
const gameDefaults={rounds:1,laps:2,twists:false,seconds:0};
if(prefs.turnVersion!==3){
  prefs={...gameDefaults,...prefs,rounds:1,laps:prefs.laps>1?prefs.laps:2,turnVersion:3};
}
let custom=read('custom',[]), historyWords=read('used',[]), used=new Set(historyWords);
let round=null, mode='setup', modal='', selections, filter='', search='', editId=null, audio, tipTimer;
const allPacks=()=>[...custom,...PACKS];
const selectedPacks=()=>allPacks().filter(p=>!prefs.selected||prefs.selected.includes(p.id));
if(!selectedPacks().length)prefs.selected=null;
const people=()=>range(prefs.size);
const maxSpies=()=>Math.max(1,Math.floor((prefs.size-1)/2));
const player=i=>clean(prefs.names[i]||'Player '+(i+1));
const saveOptions=()=>save('options',prefs);
const playBtn=(action,label,ico='play',attr='')=>`<button class="primary" data-do="${action}" ${attr}>${ico?icon(ico,25):''}${label}</button>`;
const secondary=(action,label)=>`<button class="secondary" data-do="${action}">${label}</button>`;
function notice(text){
  clearTimeout(tipTimer);$('#notice').textContent=text;
  tipTimer=setTimeout(()=>$('#notice').textContent='',3000);
}
function sound(kind='click'){
  if(!prefs.sound)return;
  try{
    audio??=new (window.AudioContext||window.webkitAudioContext)();
    if(audio.state==='suspended')audio.resume().catch(()=>{});
    const notes=kind==='win'?[392,523,659,784]:kind==='start'?[392,587]:[480];
    notes.forEach((hz,i)=>{
      const o=audio.createOscillator(),g=audio.createGain(),t=audio.currentTime+i*.09;
      o.type='sine';o.frequency.setValueAtTime(hz,t);o.frequency.exponentialRampToValueAtTime(hz*1.18,t+.06);
      g.gain.setValueAtTime(.001,t);g.gain.exponentialRampToValueAtTime(.085,t+.01);g.gain.exponentialRampToValueAtTime(.001,t+.105);
      o.connect(g);g.connect(audio.destination);o.start(t);o.stop(t+.12);
    });
  }catch{}
}
function random(n){
  const a=new Uint32Array(1),limit=2**32-(2**32%n);
  do{crypto.getRandomValues(a)}while(a[0]>=limit);
  return a[0]%n;
}
function shuffle(list,avoid=[]){
  const a=list.slice();
  do{
    for(let i=a.length-1;i>0;i--){let j=random(i+1);[a[i],a[j]]=[a[j],a[i]]}
  }while(a.length>1&&avoid.some(other=>other&&other.join()===a.join()));
  return a;
}
// Each word stays out of the draw until the active selection runs out.
// Changing packs preserves history for packs outside the selection.
function draw(pool){
  const available=pool.map(p=>({pack:p,words:p.words.filter(w=>!used.has(norm(w[0])))})).filter(p=>p.words.length);
  let choice;
  if(!available.length){
    for(const p of pool)for(const [word] of p.words)used.delete(norm(word));
    if(historyWords.length&&pool.reduce((n,p)=>n+p.words.length,0)>1){
      const last=historyWords.at(-1);
      for(const p of pool){
        const words=p.words.filter(w=>norm(w[0])!==last);
        if(words.length)available.push({pack:p,words});
      }
    }
    if(!available.length)for(const p of pool)available.push({pack:p,words:p.words});
  }
  choice=available[random(available.length)];
  const [word,hint]=choice.words[random(choice.words.length)];
  used.add(norm(word));historyWords=[...used];save('used',historyWords);
  return {word,hint,cat:choice.pack.name,emoji:choice.pack.icon};
}
function begin(next=false){
  if(!next)localMatch={num:0,players:currentTeam()};
  localMatch.num++;
  const duel=prefs.size===2;
  // With two players, excluding both possible orders could loop forever.
  const deal=shuffle(people(),duel?[]:[round?.deal]);
  const order=shuffle(people(),duel?[]:[deal,round?.order]);
  const roles=duel?drawDuel(people()):{spies:drawSpies(people(),prefs.spies)};
  saveLocalPoints();
  round={deal,order,...roles,turn:0,lap:1,votes:[],voter:0,correct:[],counts:people().map(()=>0),...draw(selectedPacks())};
  screen('pass');
}
function header(){
  const playing=mode!=='setup';
  nav.innerHTML=`<button data-do="${playing?'quit':'sound'}" aria-label="${playing?'Leave round':prefs.sound?'Mute sound':'Enable sound'}" class="tool">${icon(playing?'x':prefs.sound?'sound':'mute',23)}</button>
    ${playing?'<img class="mini" src="logo.svg" alt="Imposter">':''}
    <div class="tools">
      ${playing||homeMode==='local'?`<button class="tool" data-do="points" aria-label="Point tally">${icon('trophy',27)}</button>`:''}
      <button class="tool rules" data-do="help" aria-label="How to play"><span>${icon('help',22)}</span><b>How to play</b></button></div>`;
}
function screen(next){
  mode=next;
  header();
  const render={setup,pass,secret,clues,choice,vote,guess,result}[mode];
  main.className=mode;
  main.innerHTML=render();
  main.focus({preventScroll:true});
  window.scrollTo(0,0);
}
function stepper(key,value,min,max,label){
  return `<div class="stepper"><button aria-label="Fewer ${label}" data-do="step" data-key="${key}" data-delta="-1" ${value<=min?'disabled':''}>${icon('minus',21)}</button><strong aria-live="polite">${value}</strong><button aria-label="More ${label}" data-do="step" data-key="${key}" data-delta="1" ${value>=max?'disabled':''}>${icon('plus',21)}</button></div>`;
}
function setup(){
  const named=people().some(i=>prefs.names[i]);
  const local=`<section aria-label="Game settings" class="panel settings">
    <div class="row"><button class="label" data-do="names">${icon('players',42)}<span>Players<small class="edit">${named?'Edit names':'Add names'} ${icon('edit',14)}</small></span></button>
      ${stepper('size',prefs.size,2,20,'players')}</div>
    ${prefs.size===2?duelIntro():`<div class="row"><div class="label">${icon('spy',42)}Imposters</div>
      ${stepper('spies',prefs.spies,1,maxSpies(),'imposters')}</div>`}
    ${categoryControl()}${optionsControl(prefs)}
    ${switchControl('twists','Twist cards','',prefs.twists,twistIcon())}
  </section>${playBtn('start',prefs.size===2?'Start duel':'Start game')}`;
  return `<div class="setup-inner">
    <h1><img class="logo" alt="Imposter" src="logo.svg"></h1>
    ${primaryMenu()}${homeMode==='local'?local:roomForm()}
    </div>`;
}
function change(key,delta){
  const wasDuel=prefs.size===2;
  if(key==='size')prefs.size=Math.min(20,Math.max(2,prefs.size+delta));
  prefs.spies=Math.max(1,Math.min(maxSpies(),prefs.spies+(key==='spies'?delta:0)));
  saveOptions();
  if(wasDuel||prefs.size===2){
    main.innerHTML=setup();
    return;
  }
  const steppers=main.querySelectorAll('.stepper');
  if(key==='size')main.querySelector('.edit').firstChild.textContent=people().some(i=>prefs.names[i])?'Edit names ':'Add names ';
  ['size','spies'].forEach((k,i)=>{
    const group=steppers[i];
    group.querySelector('strong').textContent=prefs[k];
    group.firstElementChild.disabled=prefs[k]<=(i?1:2);
    group.lastElementChild.disabled=prefs[k]>=(i?maxSpies():20);
  });
}
function progress(){
  return `<div class="progress"><strong>${gamePrefix(prefs,localMatch.num)}Card ${round.turn+1}/${prefs.size}</strong><span><i style="width:${100*(round.turn+1)/prefs.size}%"></i></span></div>`;
}
function pass(){
  const initial=round.turn===0&&people().some(i=>!prefs.names[i]);
  return `${progress()}<div class="panel identity">
    <div class="kicker">Pass the phone to</div>
    <h2>${player(round.deal[round.turn])}</h2>
    <div class="back-card"><i>?</i></div>
    <p>${initial?'Pick your player numbers before looking.':'Make sure only you can see the screen.'}</p>
    </div>${playBtn('show','Reveal my card','eye')}`;
}
function secret(){
  const id=round.deal[round.turn],spy=round.spies.includes(id);
  if(prefs.size===2)return `${progress()}<div class="panel identity private">
    <div class="kicker">${player(id)}</div>
    ${duelCard(id===round.detective,spy,spy?(prefs.hints?round.hint:''):round.word,round.cat,round.emoji)}
    </div>${playBtn('pass',round.turn===1?'Hide & start clues':'Hide & pass','lock')}`;
  return `${progress()}<div class="panel identity private">
    <div class="kicker">${player(round.deal[round.turn])}</div>
    <h2>${spy?'You’re an imposter!':'You’re a player!'}</h2>
    <div class="category">${round.emoji} ${clean(round.cat)}</div>
    <div class="reveal"><div class="kicker">${spy?(prefs.hints?'Your hint':'No hint'):'Secret word'}</div>
    <strong>${spy?(prefs.hints?clean(round.hint):'???'):clean(round.word)}</strong></div>
    <p>${spy?(prefs.hints?'Remember this hint. You only get one.':'Listen closely and blend in.'):'Remember the word for every round.'}</p>
  </div>${playBtn('pass',round.turn+1===prefs.size?'Hide & start clues':'Hide & pass','lock')}`;
}
function clues(){
  const {order,turn,lap,twist,deadline,cat,emoji}=round;
  return turnScreen({settings:prefs,num:localMatch.num,lap,turn,total:order.length,
    speaker:player(order[turn]),next:turn+1<order.length?player(order[turn+1]):'',
    active:true,local:true,twist,deadline,cat,emoji});
}
function choice(){
  return pollScreen(prefs,localMatch.num,round.lap,player(round.order[round.turn]));
}
function vote(){
  if(prefs.size===2)return duelDecision(roundTitle(prefs,localMatch.num,round.lap),player(round.detective),player(1-round.detective));
  const n=prefs.spies,id=round.order[round.voter];
  const progress=`<div class="progress"><strong>Vote ${round.voter+1} of ${prefs.size}</strong><span><i style="width:${100*(round.voter+1)/prefs.size}%"></i></span></div>`;
  return `${progress}<section class="panel round">${roundTitle(prefs,localMatch.num,round.lap)}
    <div class="poll-player">Pass to <b>${player(id)}</b></div>
    <h2>Who’s bluffing?</h2>
    <p>Choose ${n===1?'one suspect':n+' suspects'} privately. An accurate vote can earn you an extra point.</p>
    <div class="votes">${people().filter(i=>i!==id).map(i=>`<button data-do="pick" aria-pressed="false" data-id="${i}"><i>${icon('check',16)}</i><span>${player(i)}</span></button>`).join('')}</div>
    <b class="tally" aria-live="polite">0 of ${n} selected</b></section>
    ${playBtn('reveal','Lock in vote','lock','disabled')}`;
}
function pick(i){
  const v=round.votes;
  if(v.includes(i))v.splice(v.indexOf(i),1);
  else if(v.length===prefs.spies&&prefs.spies===1)v[0]=i;
  else if(v.length<prefs.spies)v.push(i);
  else {notice('Deselect a player to change your vote.');return}
  for(const b of main.querySelectorAll('[data-do=pick]'))b.setAttribute('aria-pressed',v.includes(+b.dataset.id));
  $('.tally').textContent=`${v.length} of ${prefs.spies} selected`;
  $('[data-do=reveal]').disabled=v.length!==prefs.spies;
}
function result(){
  const final=localMatch.num>=prefs.rounds;
  return outcomeCard(roundTitle(prefs,localMatch.num,round.lap),round.result,localMatch.players,'',final&&prefs.rounds>1)+
    (final?playBtn('start','Play again','repeat'):playBtn('next','Next game','play'))+
    secondary('home',final?'Game settings':'End match');
}

// Secondary screens share a native modal so focus stays within the active controls.
function openSheet(key,title,content,footer=''){
  modal=key;
  sheet.innerHTML=`<div class="sheet-head"><h2 id="sheetTitle">${title}</h2><button data-do="close" class="close" aria-label="Close">${icon('x')}</button></div>${content}${footer?'<div class="sheet-foot">'+footer+'</div>':''}`;
  if(!sheet.open)sheet.showModal();
  sheet.scrollTop=0;
  sheet.querySelector('.close').focus({preventScroll:true});
}
function closeSheet(){sheet.close();modal=''}
function dismiss(){if(modal==='custom')return categorySheet();closeSheet()}
function help(){
  if(room?.view?.players.length===2||(!room&&homeMode==='local'&&prefs.size===2))return duelInfo();
  const rule=(ico,label,text)=>`<div>${icon(ico,42)}<div><h3>${label}</h3><p>${text}</p></div></div>`;
  openSheet('help','How to play',`<div class="scroll instructions">
    ${rule('players','Choose how to play','Pass one phone between 2–20 friends, or host a room. Friends join with the QR, link or code. Keep the host tab open. Playing apart? The host can switch on Typed clues in the lobby.')}
    ${rule('spy','Two-player duel',duelRules)}
    ${rule('card','Read your card once','Players see the same secret word. Imposters get the category and, if enabled, one hint at the start. Keep your role until the vote. Everyone has the same chance with each new word. You can be the imposter twice in a row.')}
    ${rule('chat','Take turns','Say your clue and tap Next, or type it and tap Send clue. Everyone in the room sees typed clues. Never give away the secret.')}
    ${rule('repeat','Vote or keep going','After everyone gives a clue, choose privately. A majority can start voting early. Otherwise, the same group goes again in a new order. The last round goes straight to voting.')}
    ${rule('vote','Catch the imposter','Everyone votes privately, including when you pass one phone around. Each imposter needs more than half the votes to be caught. If any escape, the imposters win.')}
    ${rule('spy','One last guess','Each caught imposter gets one try. One correct guess wins it for the imposters. Short answers like “wontons” for “fried wontons” count. If a good answer is missed, tap Count as correct on the result.')}
    ${rule('trophy','Keep score',scoringRules+' Tap the trophy for totals.')}
    </div>`,playBtn('close','Got it','check'))
}
function names(){
  openSheet('names','Player names',`<div class="scroll"><p>Leave a name blank to use the player number.</p>
    <div class="name-grid">${people().map(i=>`<label><span>${i+1}</span><input type="text" maxlength="18" aria-label="Player ${i+1} name" placeholder="Player ${i+1}" autocomplete="off" value="${clean(prefs.names[i]||'')}" enterkeyhint="${i+1===prefs.size?'done':'next'}"></label>`).join('')}</div>
    <button class="link" data-do="clearNames">Clear names</button><div class="error" role="alert"></div></div>`,playBtn('saveNames','Save names','check'));
}
function saveNames(){
  const inputs=[...sheet.querySelectorAll('input')],newNames=inputs.map(el=>el.value.trim().replace(/\s+/g,' '));
  const seen=new Set();
  for(const [i,name] of newNames.entries()){
    const k=(name||'Player '+(i+1)).toLowerCase();
    const reserved=/^player ([1-9]|1\d|20)$/.exec(k);
    if(seen.has(k)||(reserved&&Number(reserved[1])!==i+1)){
      const error=reserved?'Use your own player number or choose a nickname.':'Give each player a different name.';
      inputs[i].focus();inputs[i].setCustomValidity(error);inputs[i].reportValidity();
      inputs[i].setCustomValidity('');$('.error').textContent=error;return;
    }
    seen.add(k);
  }
  prefs.names=newNames;saveOptions();closeSheet();screen('setup');
}
const quick=['Foods','Animals','Fruits','Movies','Sports','Jobs','Countries','Everyday Objects','Clothing','TV Shows','Drinks','Hobbies'];
function categorySheet(reset=false){
  if(reset){selections=new Set(selectedPacks().map(p=>p.id));filter='All';search=''}
  const facets=['All','Quick mix',...(custom.length?['My packs']:[]),...new Set(PACKS.map(p=>p.group))];
  if(!facets.includes(filter))filter='All';
  openSheet('packs','Categories',`<div class="pack-top">
    <label class="search">${icon('search',21)}<input autocomplete="off" aria-label="Search categories" placeholder="Search categories" type="search" value="${clean(search)}"></label>
    <div class="facets">${facets.map(f=>`<button data-do="filter" aria-pressed="${f===filter}">${f}</button>`).join('')}</div>
    <div class="pick-tools"><button class="link" data-do="allPacks">Select all</button><button class="link" data-do="clearPacks">Clear</button><button class="link" data-do="custom">${icon('plus',17)} New pack</button></div></div>
    <div class="scroll pack-list"></div>`,`<div class="pack-total" aria-live="polite"></div>${playBtn('apply','Done','check')}`);
  sheet.querySelector('[aria-pressed=true]').scrollIntoView({block:'nearest',inline:'nearest'});
  fillList();
}
function filtered(){
  return allPacks().filter(p=>(filter==='All'||p.group===filter||filter==='Quick mix'&&quick.includes(p.name))&&norm(p.name).includes(norm(search)));
}
function fillList(){
  const list=filtered(),el=$('.pack-list');
  el.innerHTML=(filter!=='All'||search.trim())&&list.length?`<button data-do="only" class="only">${list.length===1?'Use only this category':'Use just these '+list.length+' categories'}</button>`:'';
  el.innerHTML+=list.map(p=>`<div class="pack-line"><button data-do="select" data-pack="${p.id}" aria-pressed="${selections.has(p.id)}"><span class="emoji">${p.icon}</span><span class="pack-name">${clean(p.name)}<small>${p.words.length} words</small></span><i>${icon('check',16)}</i></button>${p.group==='My packs'?`<button class="editpack" aria-label="Edit ${clean(p.name)}" data-do="custom" data-pack="${p.id}">${icon('edit',20)}</button>`:''}</div>`).join('')||'<p>No matches. Try another category or make a new pack.</p>';
  el.scrollTop=0;
  updateChecks();
}
function updateChecks(){
  sheet.querySelectorAll('[data-do=select]').forEach(b=>b.setAttribute('aria-pressed',selections.has(b.dataset.pack)));
  const n=selections.size, w=allPacks().reduce((s,p)=>s+(selections.has(p.id)?p.words.length:0),0);
  $('.pack-total').textContent=n===allPacks().length?'All categories · Tap one to start a mix':n?n+(n===1?' category':' categories')+' · '+count(w)+' words':'Choose at least one category';
  $('[data-do=apply]').disabled=!n;
}
function selectPack(id){
  if(selections.size===allPacks().length)selections=new Set([id]);
  else if(selections.has(id))selections.delete(id);else selections.add(id);
  updateChecks();
}
function apply(){
  if(!selections.size)return;
  prefs.selected=selections.size===allPacks().length?null:[...selections];saveOptions();closeSheet();refreshSettings();
}
function customSheet(id){
  editId=id||null;
  const p=custom.find(a=>a.id===id);
  openSheet('custom',p?'Edit pack':'New pack',`<div class="scroll custom">
    <label>Category name<input id="title" type="text" maxlength="32" placeholder="Our inside jokes" value="${clean(p?.name||'')}"></label>
    <label>Answers and hints<p>Add at least two lines. Put a comma between each answer and its one-word hint.</p>
      <textarea id="pairs" autocomplete="off" rows="7" placeholder="Beach trip, Sunburn&#10;Grandma, Biscuits&#10;Family dog, Zoomies">${clean(p?.words.map(w=>w.join(', ')).join('\n')||'')}</textarea></label>
    <p>Saved on this device. Everyone who plays here can use this pack.</p>
    <div class="error" role="alert"></div>${p?'<button class="link danger" data-do="deletePack">Delete pack</button>':''}
    </div>`,playBtn('savePack','Save & select','check'));
}
function savePack(){
  const name=$('#title').value.trim(), entries=$('#pairs').value.split('\n'), seen=new Set(), words=[];
  const fail=t=>{$('.error').textContent=t;$('.error').scrollIntoView({block:'nearest'})};
  if(!norm(name))return fail('Give the category a name.');
  if(allPacks().some(p=>p.id!==editId&&norm(p.name)===norm(name)))return fail('That category already exists.');
  for(const [i,line] of entries.entries()){
    if(!line.trim())continue;
    const sep=line.lastIndexOf(','),w=line.slice(0,sep).trim(),h=line.slice(sep+1).trim();
    if(sep<1||!norm(w)||w.length>50||!/^[\p{L}]{1,22}$/u.test(h))return fail(`Line ${i+1} needs an answer, a comma and one hint word. Keep answers under 51 characters.`);
    if(norm(w).includes(norm(h))||norm(h).includes(norm(w)))return fail(`Choose a less obvious hint on line ${i+1}.`);
    if(seen.has(norm(w)))return fail(`Line ${i+1} repeats an answer.`);
    words.push([w,h]);seen.add(norm(w));
  }
  if(words.length<2)return fail('Add at least two different answers.');
  const id=editId||'local-'+Date.now();
  const next=[{id,icon:'✨',group:'My packs',name,words},...custom.filter(p=>p.id!==id)];
  const saved=save('custom',next);
  custom=next;selections=new Set([id]);apply();
  if(!saved)notice('Storage unavailable. Your pack works until you close or reload the game.');
}
function deletePack(b){
  if(b.dataset.confirm!=='yes'){b.textContent='Tap again to delete';b.dataset.confirm='yes';return}
  const next=custom.filter(p=>p.id!==editId);
  if(!save('custom',next)&&read('custom',[]).some(p=>p.id===editId)){$('.error').textContent='Couldn’t save changes.';return}
  custom=next;selections.delete(editId);
  if(prefs.selected)prefs.selected=prefs.selected.filter(id=>id!==editId);
  if(!prefs.selected?.length)prefs.selected=null;
  saveOptions();refreshSettings();categorySheet();
}
function cover(){
  if(mode==='secret')screen('pass');
  if(room?.shown){room.shown=false;paintRoom()}
}
let protectedUntil=0;
function handle(b){
  const {do:action,key,delta,id,pack}=b.dataset;
  if((action==='show'||action==='pass')&&performance.now()<protectedUntil)return;
  if(action!=='sound')sound(action==='start'?'start':'click');
  if(['rules','tab','twists','ruleStep','time','rHints','rTyped','rTwists','resetRules','rulesDone'].includes(action))return handleRules(b);
  if(action.startsWith('net-'))return roomAction(b);
  if(room&&action==='quit'){cover();return askLeave()}
  switch(action){
    case 'sound':prefs.sound=!prefs.sound;saveOptions();header();sound();break;
    case 'help':cover();help();break;
    case 'duelInfo':duelInfo();break;
    case 'points':scoreSheet();break;
    case 'resetScores':if(mode==='setup')resetPrompt('');break;
    case 'confirmReset':
      if(mode==='setup'&&modal==='resetScores'){
        localMatch={num:0,players:currentTeam().map(p=>({...p,score:0}))};
        saveLocalPoints();closeSheet();notice('Points reset');
      }break;
    case 'close':dismiss();break;
    case 'step':change(key,+delta);break;
    case 'hint':prefs.hints=!prefs.hints;saveOptions();b.setAttribute('aria-checked',prefs.hints);b.querySelector('i').innerHTML=prefs.hints?icon('check',16):'';break;
    case 'names':names();break;
    case 'saveNames':saveNames();break;
    case 'clearNames':sheet.querySelectorAll('input').forEach(el=>el.value='');break;
    case 'packs':categorySheet(true);break;
    case 'filter':filter=b.textContent;sheet.querySelectorAll('[data-do=filter]').forEach(f=>f.setAttribute('aria-pressed',f===b));b.scrollIntoView({block:'nearest',inline:'nearest'});fillList();break;
    case 'only':selections=new Set(filtered().map(p=>p.id));updateChecks();break;
    case 'select':selectPack(pack);break;
    case 'allPacks':selections=new Set(allPacks().map(p=>p.id));updateChecks();break;
    case 'clearPacks':selections.clear();updateChecks();break;
    case 'custom':customSheet(pack);break;
    case 'savePack':savePack();break;
    case 'deletePack':deletePack(b);break;
    case 'apply':apply();break;
    case 'next':begin(true);protectedUntil=performance.now()+400;break;
    case 'start':begin();protectedUntil=performance.now()+400;break;
    case 'show':screen('secret');protectedUntil=performance.now()+380;break;
    case 'pass':
      if(++round.turn===prefs.size)setLocalClues();else screen('pass');
      protectedUntil=performance.now()+520;break;
    case 'advance':localAdvance();break;
    case 'pollVote':case 'pollMore':localPoll(action==='pollVote');break;
    case 'pick':pick(+id);break;
    case 'trust':case 'accuse':localDuelCall(action);break;
    case 'reviewGuess':if(mode==='result')reviewGuess(round.result,'');break;
    case 'acceptGuess':localAcceptGuess();break;
    case 'reveal':localDecision();break;
    case 'guess':{
      const value=readGuess();
      if(value)localGuess(value);
      break;
    }
    case 'passGuess':confirmPass('');break;
    case 'confirmPass':if(modal==='passGuess'){closeSheet();localGuess('')}break;
    case 'quit':
      if(mode==='result'){handle({dataset:{do:'home'}});return}
      cover();openSheet('quit','Leave round?',`<div class="scroll"><p>You’ll lose this unfinished game. Your points will stay in this tab.</p></div>`,playBtn('close','Keep playing','')+'<button class="link danger" data-do="home">Leave round</button>');break;
    case 'home':if(mode==='result'&&localMatch.num<prefs.rounds){openSheet('end','End match?','<div class="scroll"><p>Your points will carry over.</p></div>',playBtn('close','Keep playing','')+'<button class="link danger" data-do="end">End match</button>');break}
    case 'end':closeSheet();screen('setup');break;
  }
}
document.addEventListener('keydown',e=>{
  if(e.key==='Enter'&&!e.isComposing&&e.target?.id==='clueWord'&&!e.repeat){
    e.preventDefault();
    if(!modal)main.querySelector('[data-do="net-clue"]')?.click();
  }
  if(e.key==='Enter'&&!e.isComposing&&e.target?.id==='guessWord'&&!e.repeat){
    e.preventDefault();
    if(!modal)main.querySelector('[data-do="guess"],[data-do="net-guess"]')?.click();
  }
});
document.addEventListener('click',e=>{
  const b=e.target.closest('button[data-do]');
  if(!b||b.disabled)return;
  if(['advance','pollVote','pollMore','reveal','trust','accuse','net-trust','net-accuse','net-advance','net-pollVote','net-pollMore','net-skipTurn'].includes(b.dataset.do)){
    if(performance.now()<protectedUntil)return;
    protectedUntil=performance.now()+370;
  }
  handle(b);
});
sheet.addEventListener('cancel',e=>{e.preventDefault();dismiss()});
sheet.addEventListener('input',e=>{if(e.target.type==='search'){search=e.target.value;fillList()}});
sheet.addEventListener('keydown',e=>{
  if(e.key==='Enter'&&modal==='names'&&e.target.tagName==='INPUT'){
    e.preventDefault();
    const inputs=[...sheet.querySelectorAll('input')],next=inputs[inputs.indexOf(e.target)+1];
    if(next)next.focus();else saveNames();
  }
});
document.addEventListener('visibilitychange',()=>{if(document.hidden)cover()});
window.addEventListener('blur',cover);
window.addEventListener('pagehide',cover);
loadLocalPoints();
if(typeof location!=='undefined'){
  setInterval(tickClock,250);
  initJoin();
}else screen('setup');
