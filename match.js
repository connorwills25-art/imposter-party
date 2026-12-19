'use strict';

// Sample without replacement within a game. Each new word starts a fresh draw.
function drawSpies(ids, n) {
  return shuffle(ids).slice(0,n);
}

// The detective always knows the word. The other card is an independent coin flip.
function drawDuel(ids) {
  const detective = drawSpies(ids,1)[0];
  return {detective, spies:random(2) === 1 ? ids.filter(id => id !== detective) : []};
}

function duelResult(ids, detective, spies, reason) {
  const suspect = ids.find(id => id !== detective);
  const win = reason === 'trusted' || reason === 'missed';
  const winner = win ? detective : suspect;
  const accused = reason !== 'trusted' && reason !== 'escaped';
  return {detective, spies:spies.slice(), reason, win, winners:[winner], awards:{[winner]:1},
    suspects:accused ? [suspect] : [], majority:false, counts:{}};
}

// The winning team scores one each. A successful last guess cancels vote credit.
function scoringAwards(ids, spies, reason, correct = []) {
  const team = new Set(spies);
  const accurate = new Set(correct);
  const awards = {};
  for (const id of ids) {
    const spy = team.has(id);
    const won = spy ? reason !== 'missed' : reason === 'missed';
    const spotted = !spy && reason !== 'correct' && accurate.has(id);
    const points = Number(won) + Number(spotted);
    if (points) awards[id] = points;
  }
  return awards;
}

function awardPoints(players, spies, reason, correct) {
  const ids = players.map(p => p.id);
  const awards = scoringAwards(ids,spies,reason,correct);
  for (const p of players) p.score += awards[p.id] || 0;
  return {awards, winners:ids.filter(id => awards[id])};
}

// Validate the text only. Testing it against the secret would give the role away.
function clueText(raw) {
  if (typeof raw !== 'string') return '';
  const value = raw.replace(/[\u0000-\u001f\u007f-\u009f\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g,' ')
    .replace(/\s+/g,' ').trim();
  return value.length <= 60 && /[^\s\p{Cf}\p{M}]/u.test(value) ? value : '';
}

function guessKey(raw) {
  if (typeof raw !== 'string') return '';
  return raw.normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
}

// Accept familiar short forms without allowing arbitrary fragments of a word.
const answerAliases = {
  mcdonalds:['maccas','mickeyds'], kfc:['kentuckyfriedchicken'],
  hungryjacks:['hjs'], guzmanygomez:['gyg'], halalsnackpack:['hsp'],
  chickenparmigiana:['chickenparmi','chickenparma','parmi','parma'],
  macandcheese:['macaroniandcheese','maccheese'], frenchfries:['fries','chips'],
  hotchips:['fries','chips'], fishandchips:['fishnchips','fishchips'],
  bubbletea:['boba','bobatea'], barbecue:['bbq'], barbeque:['bbq'],
  softdrink:['soda','fizzydrink'], fairyfloss:['cottoncandy','candyfloss'],
  springrolls:['springroll'], baobuns:['bao'], wontonsoup:['wonton','wontons'],
  dumplings:['dumpling'], tomyumsoup:['tomyum'], eggfriedrice:['friedrice'],
  koreanfriedchicken:['friedchicken'], koreanbarbecue:['koreanbbq','kbbq'],
  chickennuggets:['nuggets','nugget','nugs'], chickentenders:['tenders','tender'],
  icecreamsundae:['sundae'],
  chocolatechipcookies:['chocchipcookies','chocchipcookie','cookies','cookie'],
  hotchocolate:['hotcocoa','hotchoc'], doughnut:['donut'], doughnuts:['donuts'],
  avocadotoast:['avotoast','smashedavo'], orangejuice:['oj'], cocacola:['coke'],
  television:['tv'], mobilephone:['phone','cellphone'], smartphone:['phone'],
  headphones:['headset'], refrigerator:['fridge'], aeroplane:['airplane','plane'],
  bicycle:['bike'], motorbike:['motorcycle'], football:['soccer'], soccer:['football'],
  unitedstatesofamerica:['usa','us','america','unitedstates'], unitedstates:['usa','us','america'],
  unitedkingdom:['uk'], newyorkcity:['nyc','newyork'], newzealand:['nz'], losangeles:['la'],
  sydneyoperahouse:['operahouse'], greatwallofchina:['greatwall'],
  worldwari:['ww1','wwi','worldwar1','firstworldwar'],worldwarii:['ww2','wwii','worldwar2','secondworldwar'],
  stephencurry:['steph','stephcurry'], lebronjames:['lebron','bron'],
  shaquilleoneal:['shaq'], kevindurant:['kd'], michaeljordan:['mj'],
  kobebryant:['kobe'], giannisantetokounmpo:['giannis'], victorwembanyama:['wemby'],
  cristianoronaldo:['cr7','ronaldo'], lionelmessi:['messi'], manchesterunited:['manutd','manunited'],
  manchestercity:['mancity'], parissaintgermain:['psg'], goldenstatewarriors:['goldenstate'],
  losangeleslakers:['lalakers'], losangelesclippers:['laclippers']
};
function answerForms(word,category){
  const raw=word.normalize('NFKD').toLowerCase().replace(/\p{M}/gu,'').replace(/['’]/g,'').replace(/&/g,' and ');
  const tokens=(raw.match(/[\p{L}\p{N}]+/gu)||[]);
  const forms=new Set([guessKey(word),tokens.join('')]);
  if(tokens.length>1&&['the','a','an'].includes(tokens[0]))tokens.shift();
  const full=tokens.join('');
  forms.add(full);
  if(Object.hasOwn(answerAliases,full))for(const alias of answerAliases[full])forms.add(alias);
  // Remove cooking methods or other optional modifiers, never just take the last word.
  const optional=/^(deep|freshly|fried|roast|roasted|baked|grilled|boiled|steamed|scrambled|poached|mashed|toasted|battered|crispy|crunchy|spicy|crumbed|dried|sliced|frozen|iced|fresh|stuffed|loaded|double|triple|giant|mini|wild|plain|homemade)$/;
  while(tokens.length>1&&optional.test(tokens[0])){
    tokens.shift();
    const core=tokens.join('');
    if(!/^(cream|water|food|drink|meal|dish|sauce|ball|bar|red|blue|green|black|white|west|fault|dipping|alaska)$/.test(core))forms.add(core);
  }
  if(tokens.length>1){
    const last=tokens.at(-1);
    const people=/^(NBA Players|Footballers|Sports Stars|Actors|Celebrities|Music Artists|Historical Figures)$/;
    if(people.test(category)&&last.length>=4&&!/^(smith|jones|james|brown|johnson|williams|jackson|lee|roberts)$/.test(last))forms.add(last);
    if(category==='Sports Teams'&&last.length>=4&&!/^(united|city|madrid|milan|sox|germain)$/.test(last))forms.add(last);
    if(/^(burgers?|pizzas?|cookies?|nuggets?|wontons?|dumplings?|cheeseburgers?|schnitzels?|croissants?|smoothies?|milkshakes?|omelettes?|muffins?|donuts?|doughnuts?|sandwich(es)?|kebabs?|pancakes?|nachos|fries|chips|tacos?|noodles|prawns|meatballs|cupcakes?|pretzels?|ribs|wings|brownies|biscuits?|bagels?|salmon|mousse|sundaes?|popcorn|cheesecakes?|puddings?|burritos?|steaks?|spaghetti|sushi|waffles?|tigers?|elephants?|penguins?|dolphins?|sharks?|pandas?|kangaroos?|crocodiles?|parrots?|turtles?)$/.test(last))forms.add(last);
  }
  forms.delete('');
  return forms;
}
function guessMatches(guess,word,category=''){
  const raw=guessKey(guess),secret=guessKey(word);
  if(!raw||!secret)return false;
  if(raw===secret)return true;
  const input=guessKey(guess.trim().replace(/^(?:(?:i think (?:it is|it's)|it is|it's|my guess is)\s+)?(?:(?:the|a|an|some)\s+)?/i,'').replace(/^deep[ -]+fried\s+/i,'fried ').replace(/&/g,' and '));
  if(!input)return false;
  const forms=answerForms(word,category);
  if(forms.has(raw)||forms.has(input))return true;
  const singular=s=>s.length<4?s:s.endsWith('ies')&&s.length>4?s.slice(0,-3)+'y':
    /(?:ch|sh|ss|x|zz|to)es$/.test(s)?s.slice(0,-2):/[^siu]s$/.test(s)?s.slice(0,-1):s;
  for(const form of forms){
    if(Math.min(input.length,form.length)<3)continue;
    if(singular(input)===singular(form)||form+'s'===input||input+'s'===form)return true;
    // One transposition or one extra/missing letter on longer answers.
    if(Math.min(input.length,form.length)<6||Math.abs(input.length-form.length)>1||/\d/.test(input+form)||/\b(?:i{1,3}|iv|v|vi{1,3})$/i.test(word))continue;
    const [a,b]=input.length>form.length?[input,form]:[form,input];
    let i=0;
    while(i<b.length&&a[i]===b[i])i++;
    if(a.length!==b.length){
      if(a.slice(i+1)===b.slice(i))return true;
    }else if(a[i]===b[i+1]&&a[i+1]===b[i]&&a.slice(i+2)===b.slice(i+2))return true;
  }
  return false;
}

// A strict majority is required for every suspect.
function resolveBallots(ids, counts, ballots, n) {
  if (!Number.isSafeInteger(ballots) || ballots < 1 || !Number.isSafeInteger(n) || n < 1)
    return {suspects:[], majority:false};
  const ranked = ids.filter(id => counts[id] * 2 > ballots).sort((a,b) => counts[b] - counts[a]);
  const tied = ranked.length > n && counts[ranked[n-1]] === counts[ranked[n]];
  const suspects = tied ? ranked.filter(id => counts[id] > counts[ranked[n]]) : ranked.slice(0,n);
  return {suspects, majority:suspects.length === n};
}

// This state belongs on the host. Peers receive only their own roomView.
function roomEngine(state, action, actor, options) {
  const {phase, players, settings} = state;
  if (!action || action.seq !== state.seq || !Number.isSafeInteger(action.seq)) return false;
  const host = actor === 'p0';
  if (!players.some(p => p.id === actor && p.online)) return false;
  if (!host && !['ready','advance','clue','pollVote','pollMore','vote','trust','accuse','guess','passGuess'].includes(action.type)) return false;

  const ids = players.map(p => p.id);
  const duel = ids.length === 2;
  // Both phones are needed for a duel. Never act on the other person's behalf.
  if (duel && ['skip','skipTurn','finishPoll','finish','skipGuess'].includes(action.type)) return false;
  const roster = new Set(ids);
  const allOnlineDone = done => {
    const seen = new Set(done);
    return players.every(p => !p.online || seen.has(p.id));
  };
  function validPicks(n, allowed, exclude) {
    const picks = action.ids;
    return Array.isArray(picks) && picks.length === n && new Set(picks).size === n &&
      picks.every(id => id !== exclude && allowed.has(id));
  }
  function enter(next) {
    state.phase = next;
    state.seq++;
    if (next !== 'clues') state.deadline = 0;
    return true;
  }
  function reset() {
    state.num = 0;
    for (const key of ['drawn','detective','spies','ready','voted','counts','correct','clues','lap','order','turn','twist','chosen','voteNow','guesses','ballot','result']) {
      delete state[key];
    }
  }
  function deal(fresh) {
    const {rounds, laps, seconds, spies} = settings;
    if (ids.length < 2 || roster.size !== ids.length || !players.every(p => p.online) ||
        ![rounds,laps,seconds,spies].every(Number.isSafeInteger) ||
        rounds < 1 || laps < 1 || seconds < 0 || spies < 1 || (duel ? spies !== 1 : spies * 2 >= ids.length)) return false;
    const drawn = options.draw();
    if (!drawn || !['word','hint','cat','emoji'].every(k => typeof drawn[k] === 'string') || !drawn.word) return false;
    if (fresh) reset();
    state.num++;
    state.drawn = drawn;
    if (duel) Object.assign(state,drawDuel(ids));
    else state.spies = drawSpies(ids, spies);
    state.ready = [];
    state.clues = [];
    state.correct = [];
    state.lap = 0;
    delete state.result;
    delete state.guesses;
    delete state.ballot;
    delete state.counts;
    delete state.voted;
    return enter('cards');
  }
  function clueLap() {
    state.lap++;
    state.turn = 0;
    state.order = shuffle(ids, state.order ? [state.order] : []);
    const twists = settings.twists && !settings.typed ? TWISTS.filter(t => t.title !== state.twist?.title) : [];
    state.twist = twists.length ? twists[random(twists.length)] : null;
    state.deadline = settings.seconds ? options.now + settings.seconds * 1000 : 0;
    return enter('clues');
  }
  function openVote() {
    state.voted = [];
    if (!duel) state.counts = Object.fromEntries(ids.map(id => [id,0]));
    return enter('vote');
  }
  function endTurn() {
    if (state.turn + 1 < state.order.length) {
      state.turn++;
      // A separate sequence per speaker prevents a late or repeated Next.
      return enter('clues');
    }
    if (state.lap >= settings.laps) return openVote();
    state.chosen = [];
    state.voteNow = 0;
    return enter('choice');
  }
  function resolvePoll() {
    // A tie gives the group another round with the same word and roles.
    const vote = state.voteNow * 2 > state.chosen.length;
    delete state.chosen;
    delete state.voteNow;
    return vote ? openVote() : clueLap();
  }
  function score(reason) {
    if (duel) {
      const outcome = duelResult(ids,state.detective,state.spies,reason);
      players.find(p => p.id === outcome.winners[0]).score++;
      state.result = {...outcome, word:state.drawn.word, guesses:state.guesses};
      return enter('result');
    }
    const win = reason === 'missed';
    const points = awardPoints(players,state.spies,reason,state.correct);
    delete state.correct;
    state.result = {spies:state.spies.slice(), ...state.ballot, word:state.drawn.word,
      win, counts:state.counts, reason, guesses:state.guesses, ...points};
    return enter('result');
  }
  function resolve() {
    state.ballot = resolveBallots(ids,state.counts,state.voted.length,settings.spies);
    state.guesses = [];
    const caught = state.ballot.majority && state.spies.every(id => state.ballot.suspects.includes(id));
    return caught ? enter('guess') : score('escaped');
  }
  function submitGuess() {
    if (phase !== 'guess') return false;
    const id = state.spies[state.guesses.length];
    if (action.type === 'skipGuess') {
      if (!players.some(p => p.id === id && !p.online)) return false;
    } else if (id !== actor) return false;
    let text = '';
    if (action.type === 'guess') {
      if (typeof action.text !== 'string') return false;
      text = action.text.trim();
      if (text.length > 80 || !guessKey(text)) return false;
    }
    state.guesses.push({id,text});
    if (text && guessMatches(text,state.drawn.word,state.drawn.cat)) return score('correct');
    return state.guesses.length === settings.spies ? score('missed') : enter('guess');
  }

  switch (action.type) {
    case 'resetScores':
      if (phase !== 'lobby') return false;
      for (const p of players) p.score = 0;
      return enter('lobby');
    case 'lobby':
      if (phase === 'lobby') return false;
      reset();
      return enter('lobby');
    case 'start':
      return phase === 'lobby' && deal(true);
    case 'next':
      return phase === 'result' && state.num < settings.rounds && deal(false);
    case 'rematch':
      return phase === 'result' && state.num === settings.rounds && deal(true);
    case 'acceptGuess':
      if (phase !== 'result' || state.result.reason !== 'missed' ||
          !state.result.guesses.some(g => g.text)) return false;
      // Reverse this word's awards only, then reuse the normal successful-guess path.
      for (const p of players) p.score -= state.result.awards[p.id] || 0;
      score('correct');
      state.result.accepted = true;
      return true;
    case 'ready':
      if (phase !== 'cards' || state.ready.includes(actor)) return false;
      state.ready.push(actor);
      return state.ready.length === players.length ? clueLap() : true;
    case 'skip':
      return phase === 'cards' && allOnlineDone(state.ready) && clueLap();
    case 'advance':
      return !settings.typed && phase === 'clues' && actor === state.order[state.turn] && endTurn();
    case 'clue': {
      if (!settings.typed || phase !== 'clues' || actor !== state.order[state.turn]) return false;
      const text = clueText(action.text);
      if (!text) return false;
      state.clues.push({id:actor,lap:state.lap,text});
      if (state.clues.length > 100) state.clues.shift();
      return endTurn();
    }
    case 'skipTurn':
      return phase === 'clues' &&
        players.some(p => p.id === state.order[state.turn] && !p.online) && endTurn();
    case 'pollVote':
    case 'pollMore':
      if (phase !== 'choice' || state.chosen.includes(actor)) return false;
      state.chosen.push(actor);
      if (action.type === 'pollVote') state.voteNow++;
      return state.chosen.length === players.length ? resolvePoll() : true;
    case 'finishPoll':
      return phase === 'choice' && allOnlineDone(state.chosen) && resolvePoll();
    case 'trust':
    case 'accuse':
      if (!duel || phase !== 'vote' || actor !== state.detective) return false;
      state.guesses = [];
      if (action.type === 'trust') return score(state.spies.length ? 'escaped' : 'trusted');
      return state.spies.length ? enter('guess') : score('falseAlarm');
    case 'vote':
      if (duel || phase !== 'vote' || state.voted.includes(actor) ||
          !validPicks(settings.spies, roster, actor)) return false;
      // Only the host keeps track of exact catches. Never retain a ballot.
      state.voted.push(actor);
      if (state.spies.every(id => action.ids.includes(id))) state.correct.push(actor);
      for (const id of action.ids) state.counts[id]++;
      return state.voted.length === players.length ? resolve() : true;
    case 'finish':
      return phase === 'vote' && state.voted.length > 0 && allOnlineDone(state.voted) && resolve();
    case 'guess':
    case 'passGuess':
    case 'skipGuess':
      return submitGuess();
    default:
      return false;
  }
}

// Explicit allowlists prevent transport fields and private data leaking to peers.
function roomView(state, actor) {
  const {phase, seq, num, settings, players} = state;
  const {rounds, laps, seconds, spies, hints, twists, category} = settings;
  const typed = !!settings.typed;
  const view = {
    phase, seq, num, settings:{rounds,laps,seconds,spies,hints,typed,twists:!typed && twists,category},
    players:players.map(({id,name,online,score}) => ({id,name,online,score})),
    lap:state.lap || 0, ready:phase === 'cards' ? state.ready.slice() : [],
    turn:phase === 'clues' ? state.turn : 0,
    chosen:phase === 'choice' ? state.chosen.slice() : [],
    voted:phase === 'vote' ? state.voted.slice() : [],
    order:phase === 'clues' ? state.order.slice() : [],
    clues:typed && phase !== 'cards' && phase !== 'lobby' ?
      state.clues.slice(-100).map(({id,lap,text}) => ({id,lap,text})) : [],
    twist:null, deadline:phase === 'clues' ? state.deadline : 0
  };
  if (phase === 'lobby') return view;
  if (players.length === 2) view.detective = state.detective;
  const {word,hint,cat,emoji} = state.drawn;
  view.cat = cat;
  view.emoji = emoji;
  if (phase === 'cards' && !state.ready.includes(actor) && players.some(p => p.id === actor)) {
    const spy = state.spies.includes(actor);
    view.card = {spy, text:spy ? (hints ? hint : '') : word};
  }
  if (phase === 'clues' && !typed && state.twist) {
    const {title,rule} = state.twist;
    view.twist = {title,rule};
  }
  if (phase === 'guess') {
    view.guesser = state.spies[state.guesses.length];
    view.caught = state.spies.slice();
  }
  if (phase === 'result') {
    const result = state.result;
    view.result = {spies:result.spies.slice(), suspects:result.suspects.slice(), word,
      win:result.win, counts:{...result.counts}, reason:result.reason, majority:result.majority,
      guesses:result.guesses.map(({id,text})=>({id,text})), winners:result.winners.slice(), awards:{...result.awards}};
    if (players.length === 2) view.result.detective = result.detective;
    if (result.accepted) view.result.accepted = true;
  }
  return view;
}
