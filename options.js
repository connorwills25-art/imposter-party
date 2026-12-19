'use strict';
let homeMode='local',inviteCode='',draft=null,editingRoom=false,localMatch=null,room=null;
function ruleSummary(s){
  return s.rounds+' round'+(s.rounds===1?'':'s')+' · '+s.laps+' clue'+(s.laps===1?'':'s')+' each'+(s.seconds?' · '+s.seconds+'s':'');
}
function primaryMenu(){
  return `<div class="modes" role="group" aria-label="Play mode">${[['local','One phone'],['host','Host room'],['join','Join room']].map(([k,label])=>`<button data-do="tab" data-key="${k}" aria-pressed="${homeMode===k}">${label}</button>`).join('')}</div>`;
}
function categoryControl(){
  const selected=selectedPacks(),n=selected.length,words=selected.reduce((s,p)=>s+p.words.length,0);
  const title=n===allPacks().length?'All '+n:n===1?selected[0].name:n+' selected';
  return `<button class="row" data-do="packs"><span class="label">${icon('packs',42)}<span>Categories<small>${count(words)} words</small></span></span>
    <span class="select-value"><b>${clean(title)}</b>${icon('chev',18)}</span></button>`;
}
function optionsControl(s){
  return `<button class="row" data-do="rules"><span class="label">${icon('card',42)}<span>Game settings<small>${ruleSummary(s)}</small></span></span>
    <span class="select-value">${icon('chev',18)}</span></button>`;
}
function twistIcon(){
  return '<svg aria-hidden="true" width="42" height="42" viewBox="0 0 48 48" stroke="currentColor" stroke-width="3" stroke-linejoin="round"><path fill="#b794ff" d="M25 3L30 15L43 10L38 23L46 31L32 33L27 45L19 35L5 39L9 26L2 17L16 16Z"/><path fill="#ffe257" d="M26 10L13 26H23L21 38L35 21H25Z"/></svg>';
}
function switchControl(action,title,desc,on,art){
  return `<button class="row" data-do="${action}" role="switch" aria-checked="${on}"><span class="label">${art}<span>${title}${desc?'<small>'+desc+'</small>':''}</span></span><span class="switch"><i>${on?icon('check',16):''}</i></span></button>`;
}
function ruleStep(key,label,desc,min,max){
  return `<div class="row"><span class="label"><span>${label}<small>${desc}</small></span></span>${stepper(key,draft[key],min,max,label.toLowerCase()).replaceAll('data-do="step"','data-do="ruleStep"')}</div>`;
}
function ruleSheet(){
  editingRoom=!!room;
  draft={...(room?room.state.settings:prefs)};
  openSheet('rules','Game settings','<div class="scroll game-rules"></div>',playBtn('rulesDone','Save settings','check'));
  renderRules();
}
function renderRules(){
  const el=$('.game-rules');
  const max=room?Math.max(1,Math.floor((room.state.players.length-1)/2)):maxSpies();
  draft.spies=Math.min(draft.spies,max);
  el.innerHTML=ruleStep('rounds','Rounds','A new word each round',1,30)+ruleStep('laps','Clues each','Before each vote',1,5)+
    ruleStep('spies','Imposters',room&&max===1?'Add 5 players for two':'Fewer than half',1,max)+
    `<div class="timer-setting"><h3>Clue timer</h3><p>For the whole group each time around. Keep playing when it rings if you need longer.</p>
    <div class="time-picks">${[0,30,60,90,120,180].map(s=>`<button data-do="time" data-value="${s}" aria-pressed="${draft.seconds===s}">${s?s+'s':'Off'}</button>`).join('')}</div></div>`+
    switchControl('rHints','Imposter hint','One word to help them bluff',draft.hints,'')+
    switchControl('rTwists','Twist cards','Surprise rules for every clue lap',draft.twists,'')+
    (draft.twists?'<p class="sample">For example, give the secret a terrible review in exactly three words.</p>':'')+
    '<button class="link" data-do="resetRules">Reset to defaults</button>';
}
function handleRules(b){
  const {do:a,key,delta,value}=b.dataset;
  if(a==='rules')return ruleSheet();
  if(a==='tab'){homeMode=key;inviteCode='';clearRoomURL();screen('setup');return}
  if(a==='twists'){
    prefs.twists=!prefs.twists;saveOptions();main.innerHTML=setup();return;
  }
  if(!draft||modal!=='rules')return;
  if(a==='ruleStep')draft[key]+=Number(delta);
  if(a==='time')draft.seconds=Number(value);
  if(a==='rHints')draft.hints=!draft.hints;
  if(a==='rTwists')draft.twists=!draft.twists;
  if(a==='resetRules')Object.assign(draft,{rounds:3,laps:1,spies:1,seconds:0,hints:true,twists:false});
  if(a==='rulesDone'){
    closeSheet();
    for(const key of ['rounds','laps','seconds','hints','twists'])prefs[key]=draft[key];
    if(editingRoom&&room){
      room.state.settings.spies=draft.spies;
      saveOptions();refreshSettings();
    }else{
      prefs.spies=draft.spies;saveOptions();screen('setup');
    }
    draft=null;
    return;
  }
  renderRules();
}
function refreshSettings(){
  if(room&&room.hosting){
    refreshLobby();
  }else screen('setup');
}
function clueInfo(twist,deadline){
  return (twist?`<div class="twist-card"><div>${twistIcon()}<span>Twist card</span></div><h3>${clean(twist.title)}</h3><p>${clean(twist.rule)}</p></div>`:'<p>Give one clue each in this order. Don’t say the secret word or repeat a clue.</p>')+
    (deadline?`<div class="countdown" data-end="${deadline}">${clockText(deadline)}</div>`:'');
}
function clockText(end){
  const t=Math.max(0,Math.ceil((end-Date.now())/1000));
  return t?Math.floor(t/60)+':'+String(t%60).padStart(2,'0')+' remaining':'Time’s up!';
}
function tickClock(){
  const el=$('.countdown');
  if(!el||!el.dataset?.end)return;
  const end=+el.dataset.end,next=clockText(end);
  if(el.textContent!==next){
    el.textContent=next;
    if(end<=Date.now()){el.classList.add('expired');sound('start')}
  }
}
function scoreboard(players,final){
  const sorted=players.slice().sort((a,b)=>b.score-a.score);
  const winners=sorted.filter(p=>p.score===sorted[0].score);
  return `<div class="scoreboard"><h3>${final?'Final scores':'Scores'}</h3>
    ${final?`<p class="champion">${winners.length===players.length?'Everyone tied!':winners.map(p=>clean(p.name)).join(' & ')+(winners.length>1?' tie for first!':' wins the match!')}</p>`:''}
    <div class="score-scroll">${sorted.map((p,i)=>`<div><span>${i===0||p.score===sorted[0].score?'🏆 ':''}${clean(p.name)}</span><b>${p.score}</b></div>`).join('')}</div></div>`;
}
function setLocalClues(){
  if(prefs.twists){
    const deck=TWISTS.filter(t=>t.title!==localMatch.lastTwist);
    round.twist=deck[random(deck.length)];localMatch.lastTwist=round.twist.title;
  }else round.twist=null;
  round.deadline=prefs.seconds?Date.now()+prefs.seconds*1000:0;
  screen('clues');
}
function localNext(){
  round.order=shuffle(people(),[round.order]);round.votes=[];round.lap++;setLocalClues();
}
function localFinish(){
  if(round.scored)return;
  const win=round.spies.every(i=>round.votes.includes(i));round.scored=true;
  localMatch.players.forEach((p,i)=>{if(win!==round.spies.includes(i))p.score++});
  screen('result');
}
