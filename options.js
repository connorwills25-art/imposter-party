'use strict';
let homeMode='local',inviteCode='',draft=null,editingRoom=false,localMatch=null,room=null;
const duelRules='The detective sees the secret. The other player has a 50/50 chance of seeing it too or being the imposter. Trade clues, then the detective decides who’s bluffing. A right call earns 1 point. Fool the detective or guess the word after getting caught to steal it.';
function duelIntro(){
  return `<button class="row duel-intro" data-do="duelInfo">${icon('spy',42)}<span>Two-player duel<small>Detective vs suspect · How to play</small></span>${icon('chev',18)}</button>`;
}
function duelInfo(){
  openSheet('duelInfo','Two-player duel',`<div class="scroll instructions">
    <div>${icon('card',38)}<div><h3>Check your card</h3><p>One of you is randomly chosen as the detective and sees the secret. The suspect gets either the same word or the imposter card. It’s a coin flip.</p></div></div>
    <div>${icon('chat',38)}<div><h3>Trade clues</h3><p>Take turns giving one clue. The detective should test the suspect without giving away the word. The suspect tries to fool the detective, even with a real word.</p></div></div>
    <div>${icon('spy',38)}<div><h3>Trust or call the bluff?</h3><p>The detective chooses “Trust them” for the same word or “Call their bluff” for an imposter. A correct call wins the detective 1 point. A wrong call gives the suspect 1 point.</p></div></div>
    <div>${icon('trophy',38)}<div><h3>One last guess</h3><p>A caught imposter gets one guess to steal the point. If a close answer gets rejected, tap Count as correct on the result.</p></div></div>
  </div>`,playBtn('close','Got it','check'));
}
function duelCard(detective,spy,text,cat,emoji){
  const title=detective?'You’re the detective':spy?'You’re the imposter':'You know the word';
  const task=detective?'Test their clues. Do they know your word or are they bluffing?':
    spy?'Convince the detective you know the word. If caught, you get one guess.':
    'You’re the suspect. Give true but tricky clues. You win if the detective thinks you’re the imposter.';
  return `<h2>${title}</h2><div class="category">${clean(emoji)} ${clean(cat)}</div>
    <div class="reveal"><div class="kicker">${spy?(text?'Your hint':'No hint'):'Secret word'}</div>
    <strong>${clean(text)||'???'}</strong></div><p>${task}</p>`;
}
function duelDecision(label,detective,suspect,prefix=''){
  return `<section class="panel round poll-card duel-choice">${label}${icon('spy',54)}
    <div class="poll-player">${prefix?'You’re the detective':'Pass to <b>'+detective+'</b>'}</div>
    <h2>Trust or bluff?</h2><p>Did <b>${suspect}</b> see the secret word?</p>
    <p class="same-word">A wrong call gives them the point.</p></section>
    ${playBtn(prefix+'trust','Trust them','check')}${playBtn(prefix+'accuse','Call their bluff','spy')}`;
}
function ruleSummary(s){
  return s.laps+' round'+(s.laps===1?'':'s')+' · '+s.rounds+' game'+(s.rounds===1?'':'s')+(s.seconds?' · '+s.seconds+'s':'');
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
  draft={...(room?room.state.settings:prefs),twists:prefs.twists};
  openSheet('rules','Game settings','<div class="scroll game-rules"></div>',playBtn('rulesDone','Save settings','check'));
  renderRules();
}
function renderRules(){
  const el=$('.game-rules');
  const max=room?Math.max(1,Math.floor((room.state.players.length-1)/2)):maxSpies();
  draft.spies=Math.min(draft.spies,max);
  const size=room?room.state.players.length:prefs.size;
  const odds=size<2?'Need at least 2 players':draft.spies+' in '+size+' chance each game';
  const typing=editingRoom&&draft.typed;
  el.innerHTML=(editingRoom?switchControl('rTyped','Typed clues','Send clues to the whole room',typing,''):'')+ruleStep('laps','Rounds','One turn each, same word',1,30)+ruleStep('rounds','Games','New word and roles',1,30)+
    (size===2?'<p class="sample"><b>Two-player duel</b><br>The suspect has a 50% chance of being the imposter.</p>':ruleStep('spies','Imposters',odds,1,max))+
    `<div class="timer-setting"><h3>Round timer</h3><p>Everyone shares the timer. It’s a reminder, so you can finish your turns.</p>
    <div class="time-picks">${[0,30,60,90,120,180].map(s=>`<button data-do="time" data-value="${s}" aria-pressed="${draft.seconds===s}">${s?s+'s':'Off'}</button>`).join('')}</div></div>`+
    switchControl('rHints','Imposter hint','One word at the start only',draft.hints,'')+
    (typing?'<p class="sample">Twist cards pause while everyone types.</p>':switchControl('rTwists','Twist cards','A surprise rule each round',draft.twists,''))+
    (!typing&&draft.twists?'<p class="sample">For example, give the secret a terrible review in exactly three words.</p>':'')+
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
  if(a==='rTyped'&&editingRoom)draft.typed=!draft.typed;
  if(a==='rTwists')draft.twists=!draft.twists;
  if(a==='resetRules')Object.assign(draft,{...gameDefaults,spies:1,hints:true,typed:false});
  if(a==='rulesDone'){
    closeSheet();
    for(const key of ['rounds','laps','seconds','hints','twists'])prefs[key]=draft[key];
    if(editingRoom&&room){
      room.state.settings.spies=draft.spies;
      prefs.typed=!!draft.typed;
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
function gamePrefix(s,num){
  return s.rounds>1?'Game '+num+'/'+s.rounds+' · ':'';
}
function roundTitle(s,num,lap){
  return `<div class="kicker">${gamePrefix(s,num)}Round ${lap} of ${s.laps}</div>`;
}
// A round is one trip around the group. The game keeps the same cards throughout.
function turnScreen({settings,num,lap,turn,total,speaker,next,active,local=false,twist,deadline,cat,emoji,offline='',skip=false,sending=false}){
  const title=local?speaker:active?'Your turn!':speaker+'’s turn';
  const status=active?'Give one word out loud, then tap Next.':'Listen for the clue. The speaker taps Next.';
  const after=next?`Up next <b>${next}</b>`:endOfLap(total,lap,settings.laps);
  const action=active?playBtn(local?'advance':'net-advance',sending?'Passing turn…':'Next','chev',sending?'disabled':''):
    skip?playBtn('net-skipTurn','Skip offline player','chev'):'';
  return `<div class="progress"><strong>Turn ${turn+1} of ${total}</strong><span><i style="width:${100*(turn+1)/total}%"></i></span></div>
    <section class="panel round speaker-card ${active?'speaking':'listening'}">
      ${roundTitle(settings,num,lap)}
      <div class="turn-art">${icon('chat',60)}</div>
      <h2 aria-live="polite">${title}</h2>
      <div class="category">${clean(emoji)} ${clean(cat)}</div>
      ${twist?`<div class="twist-card"><div>${twistIcon()}<span>Twist card</span></div><h3>${clean(twist.title)}</h3><p>${clean(twist.rule)}</p></div>`:''}
      <p>${twist?(active?'Tap Next after your clue.':'The speaker taps Next after their clue.'):status}</p>
      ${deadline?`<div class="countdown" data-end="${deadline}">${clockText(deadline)}</div>`:''}
      <div class="up-next">${after}</div>${offline}
    </section>${action}`;
}
function endOfLap(total,lap,laps){
  if(total===2)return lap===laps?'Next up · The detective decides':'Decide now or play another round?';
  return lap===laps?'Voting is next':'Next up · Vote or keep going?';
}
function pollScreen(s,num,lap,person=''){
  const prefix=person?'':'net-';
  const duel=(room?room.view.players.length:prefs.size)===2;
  return `<section class="panel round poll-card">
    ${roundTitle(s,num,lap)}${icon('vote',62)}
    <h2>${duel?'Ready to decide?':'Vote or keep going?'}</h2>
    ${person?`<div class="poll-player">Pass to <b>${person}</b></div>`:''}
    <p>${person?'Make your choice privately.':'Choose on your own phone.'} ${duel?'If you both agree, the detective decides now. Otherwise, trade another clue.':'A majority can start voting now. A tie means another round.'}</p>
    <p class="same-word">Same word, same roles. No new hints.</p>
  </section>
  ${playBtn(prefix+'pollVote',duel?'Decide now':'Vote now','vote')}
  ${playBtn(prefix+'pollMore','Another round','repeat')}`;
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
// One list of totals throughout the session, with the latest winners marked.
const scoringRules='Everyone on the winning side gets 1 point. Pick every imposter to get 2 points total if the players win, or 1 if the imposters escape. A correct final guess gives only the imposters 1 point each.';
function scoreboard(players,awards={},spotters=[],final=false){
  const sorted=players.slice().sort((a,b)=>b.score-a.score);
  const best=sorted[0]?.score||0;
  const leaders=sorted.filter(p=>p.score===best);
  const result=final&&best?(leaders.length===1?clean(leaders[0].name)+' wins the match!':leaders.length+' players tied for first'):'';
  return `<div class="scoreboard">
    <h3>Point tally</h3>
    ${result?`<div class="match-winner">${result}</div>`: ''}
    <div class="score-scroll">${sorted.map(p=>`<div>
      <span class="score-name">${best&&p.score===best?icon('trophy',24):''}${clean(p.name)}${room&&room.me===p.id?' (you)':''}</span>
      ${awards[p.id]?`<span class="earned">${spotters.includes(p.id)?'Spotted it ':''}+${awards[p.id]}</span>`:''}
      <b>${p.score} ${p.score===1?'pt':'pts'}</b></div>`).join('')}</div></div>`;
}
function scoreSheet(){
  cover();
  const players=room?room.view?.players:currentTeam();
  if(!players)return;
  const canReset=room?room.hosting&&room.view.phase==='lobby':mode==='setup';
  const help=room?'Scores stay with this room. The host can reset them in the lobby.':'Scores stay in this tab. You can reset them from the setup screen.';
  const reset=canReset&&players.some(p=>p.score)?`<button data-do="${room?'net-':''}resetScores" class="link danger">Reset points</button>`:'';
  if(players.length===2)return openSheet('points','Scores',`<div class="scroll points-body">${scoreboard(players)}
    <p><b>One point per duel</b><br>The detective scores for a correct call. The suspect scores for fooling the detective or guessing the secret after being caught.</p>
    <p>${help}</p></div>`,playBtn('close','Done','check')+reset);
  openSheet('points','Scores',`<div class="scroll points-body">${scoreboard(players)}
    <div class="score-rules">
      <div>Win the game <b>+1</b></div>
      <div>Spot every imposter <b>+1</b></div>
    </div>
    <p>Get both for 2 points. You keep your vote point if the imposters escape. If they guess the word, only they score.</p>
    <p>${help}</p></div>`,playBtn('close','Done','check')+reset);
}
function resetPrompt(prefix){
  openSheet('resetScores','Reset all points?','<div class="scroll"><p>Everyone starts again at zero. You keep your players and settings.</p></div>',
    playBtn('close','Keep points','')+`<button class="link danger" data-do="${prefix}confirmReset">Reset points</button>`);
}
function guessForm(label,person,prefix,category,multi){
  return `<section class="panel round guess-card">${label}${icon('spy',60)}
    <h2>Last chance!</h2>
    <p class="guesser">${prefix?'You were caught.':'Pass the phone to <b>'+person+'</b>.'}</p>
    <p>Guess the secret word to ${multi?'win a point for each imposter':'steal the point'}. You get one try.</p>
    <div class="category">${clean(category)}</div>
    <label for="guessWord">Your guess</label>
    <input type="text" id="guessWord" autocomplete="off" autocapitalize="none" autocorrect="off" maxlength="80" spellcheck="false" placeholder="Type the word or phrase" enterkeyhint="done" aria-describedby="guessError">
    <div id="guessError" role="alert" class="error"></div>
    </section>${playBtn(prefix+'guess','Lock in guess','check')}${secondary(prefix+'passGuess','I don’t know')}`;
}
function readGuess(){
  const el=$('#guessWord');
  const value=el?.value.trim()||'';
  if(value.length>80||!guessKey(value)){
    $('#guessError').textContent='Enter a guess or choose “I don’t know”.';
    el?.focus();return '';
  }
  return value;
}
function confirmPass(prefix,offline=false){
  openSheet('passGuess',offline?'Skip this guess?':'Give up your guess?',
    `<div class="scroll"><p>${offline?'This imposter is offline. Skipping':'Giving up'} counts as a missed guess.</p></div>`,
    playBtn('close',offline?'Wait for them':'Keep guessing','')+
    `<button class="link danger" data-do="${prefix}${offline?'confirmSkip':'confirmPass'}">${offline?'Skip guess':'Give up guess'}</button>`);
}
function canReview(a){
  return a?.reason==='missed'&&a.guesses.some(g=>g.text);
}
function reviewGuess(a,prefix){
  if(!canReview(a))return;
  const submitted=a.guesses.filter(g=>g.text).map(g=>'“'+clean(g.text)+'”').join(', ');
  openSheet('reviewGuess','Count as correct?',`<div class="scroll approval">
    <p>Secret word <b>${clean(a.word)}</b></p>
    <p>${a.guesses.length>1?'Guesses':'Guess'} <b>${submitted}</b></p>
    <p>If everyone agrees, this will replace the points for this game with ${a.spies.length>1?'1 point for each imposter':'1 point for the imposter'}.</p></div>`,
    playBtn(prefix+'acceptGuess','Count as correct','check')+secondary('close','Keep original result'));
}
function outcomeCard(label,a,players,extra='',final=false){
  const name=id=>clean(players.find(p=>p.id===id)?.name||'Player');
  const review=canReview(a)&&(!room||room.hosting)?`<button class="link review-guess" data-do="${room?'net-':''}reviewGuess">Count as correct</button>`:'';
  const guesses=a.guesses.map(g=>`<div><span>${a.spies.length>1?name(g.id)+'’s guess':'Final guess'}</span><b>${clean(g.text)||'Passed'}</b></div>`).join('');
  const success=a.accepted?'Guess accepted!':'Correct guess!';
  if(players.length===2){
    const suspect=players.find(p=>p.id!==a.detective).id;
    const how={trusted:'The detective trusted the right person.',falseAlarm:'False alarm! Both cards had the word.',escaped:'The imposter fooled the detective.',correct:success+' The imposter steals the point.',missed:'The detective caught the bluff. The final guess missed.'};
    return `<section class="panel round result-card">${label}${icon('trophy',52)}
      <h2>${name(a.winners[0])} wins!</h2><p class="verdict">${how[a.reason]}</p>
      <div class="reveal"><div class="kicker">Secret word</div><strong>${clean(a.word)}</strong></div>
      <div class="summary"><div>Detective<b>${name(a.detective)}</b></div>
      <div>${name(suspect)}’s card<b>${a.spies.length?'Imposter':'Same word'}</b></div>
      <div>Decision<b>${a.suspects.length?'Called the bluff':'Trusted'}</b></div>${guesses}</div>${review}
      ${scoreboard(players,a.awards,[],final)}${extra}</section>`;
  }
  const multi=a.spies.length>1;
  const title=a.win?'Players win!':multi?'Imposters win!':'Imposter wins!';
  const outcome=a.reason==='correct'?success:a.reason==='missed'?(multi?'No correct guesses.':'The guess missed.'):
    a.majority?(multi?'The group missed an imposter.':'The group picked the wrong player.'):'No majority. '+(multi?'The imposters escaped.':'The imposter escaped.');
  const spotters=a.winners.filter(id=>!a.spies.includes(id)&&(a.reason==='escaped'||a.awards[id]===2));
  const awards=a.win?(spotters.length?'Players get 1 point each, plus 1 for a correct vote.':'Each regular player earns 1 point.'):spotters.length?'Each imposter and anyone who spotted them gets 1 point.':multi?'Each imposter earns 1 point.':'The imposter earns 1 point.';
  const votes=a.suspects.length?a.suspects.map(name).join(', '):'No majority';
  return `<section class="panel round result-card">${label}${icon(a.win?'trophy':'spy',52)}
    <h2>${title}</h2><p class="verdict">${outcome} ${awards}</p>
    <div class="reveal"><div class="kicker">${multi?'The imposters':'The imposter'}</div>
      <strong>${a.spies.map(name).join(', ')}</strong></div>
    <div class="summary"><div>Secret word<b>${clean(a.word)}</b></div>
      ${guesses}
      <div>Group vote<b>${votes}</b></div>
    </div>${review}${scoreboard(players,a.awards,spotters,final)}${extra}</section>`;
}
function setLocalClues(){
  round.turn=0;
  if(prefs.twists){
    const deck=TWISTS.filter(t=>t.title!==localMatch.lastTwist);
    round.twist=deck[random(deck.length)];localMatch.lastTwist=round.twist.title;
  }else round.twist=null;
  round.deadline=prefs.seconds?Date.now()+prefs.seconds*1000:0;
  screen('clues');
}
function localAdvance(){
  if(mode!=='clues')return;
  if(++round.turn<prefs.size)return screen('clues');
  if(round.lap>=prefs.laps)return screen('vote');
  round.turn=0;round.voteNow=0;
  screen('choice');
}
function localPoll(voteNow){
  if(mode!=='choice')return;
  if(voteNow)round.voteNow++;
  if(++round.turn<prefs.size)return screen('choice');
  if(round.voteNow*2>prefs.size)return screen('vote');
  round.order=shuffle(people(),[round.order]);round.lap++;setLocalClues();
}
function currentTeam(){
  const roster=new Map((localMatch?.players||[]).map(p=>[p.name,p]));
  return people().map(id=>{
    const name=prefs.names[id]||'Player '+(id+1);
    const prior=roster.get(name);
    return {id,name,score:prior?.score||0};
  });
}
function saveLocalPoints(){
  try{sessionStorage.setItem('imp.tally',JSON.stringify(localMatch.players))}catch{}
}
function loadLocalPoints(){
  try{
    const players=JSON.parse(sessionStorage.getItem('imp.tally'));
    if(Array.isArray(players)&&players.every(p=>typeof p.name==='string'&&Number.isSafeInteger(p.score)&&p.score>=0)){
      localMatch={num:0,players};
    }
  }catch{}
}
function localDuelCall(action){
  if(mode!=='vote'||prefs.size!==2||round.scored)return;
  round.guesses=[];
  const spy=round.spies.length>0;
  if(action==='trust')return localFinish(spy?'escaped':'trusted');
  if(spy)return screen('guess');
  localFinish('falseAlarm');
}
function localDecision(){
  if(mode!=='vote'||prefs.size===2||round.scored)return;
  const id=round.order[round.voter],picked=round.votes;
  if(picked.length!==prefs.spies||new Set(picked).size!==prefs.spies||
    !picked.every(i=>Number.isInteger(i)&&i>=0&&i<prefs.size&&i!==id))return;
  if(round.spies.every(i=>picked.includes(i)))round.correct.push(id);
  for(const i of picked)round.counts[i]++;
  round.votes=[];
  if(++round.voter<prefs.size)return screen('vote');
  round.ballot=resolveBallots(people(),round.counts,prefs.size,prefs.spies);
  round.guesses=[];
  if(round.ballot.majority&&round.spies.every(i=>round.ballot.suspects.includes(i)))screen('guess');
  else localFinish('escaped');
}
function guess(){
  const id=round.spies[round.guesses.length];
  return guessForm(roundTitle(prefs,localMatch.num,round.lap),player(id),'',round.emoji+' '+round.cat,round.spies.length>1);
}
function localGuess(value){
  if(mode!=='guess'||round.scored)return;
  const id=round.spies[round.guesses.length];
  round.guesses.push({id,text:value});
  if(value&&guessMatches(value,round.word,round.cat))return localFinish('correct');
  if(round.guesses.length===round.spies.length)return localFinish('missed');
  screen('guess');
}
function localAcceptGuess(){
  if(mode!=='result'||modal!=='reviewGuess'||!canReview(round.result))return;
  closeSheet();
  for(const p of localMatch.players)p.score-=round.result.awards[p.id]||0;
  round.scored=false;
  localFinish('correct',true);
}
function localFinish(reason,accepted=false){
  if(round.scored)return;
  const duel=prefs.size===2;
  const points=duel?duelResult(people(),round.detective,round.spies,reason):
    awardPoints(localMatch.players,round.spies,reason,round.correct);
  if(duel)localMatch.players[points.winners[0]].score++;
  round.scored=true;
  round.result={...round.ballot,reason,win:reason==='missed',...points,guesses:round.guesses,word:round.word,spies:round.spies,accepted};
  saveLocalPoints();
  sound('win');
  screen('result');
}
