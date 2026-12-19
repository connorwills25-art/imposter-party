'use strict';

// Keep role history on the host. A new arrival starts alongside the least-dealt player.
function fairSpies(players, n) {
  let base = Infinity;
  for (const p of players) if (Number.isSafeInteger(p.deals)) base = Math.min(base, p.deals);
  for (const p of players) if (!Number.isSafeInteger(p.deals)) p.deals = isFinite(base) ? base : 0;
  // Shuffle first so equally experienced candidates have an equal chance.
  const pool = shuffle(players).sort((a,b) => Number(!!a.lastSpy) - Number(!!b.lastSpy) || a.deals - b.deals);
  const chosen = pool.slice(0,n);
  // Occasionally allow a one-deal lead, so the last unseen role isn't a giveaway.
  // Never substitute someone from the previous game or two ahead of the minimum.
  const alternate = pool[n];
  if (alternate && !alternate.lastSpy && alternate.deals === pool[0].deals + 1 && random(4) === 1) {
    chosen[0] = alternate;
  }
  const selected = new Set(chosen.map(p => p.id));
  for (const p of players) {
    p.lastSpy = selected.has(p.id);
    if (p.lastSpy) p.deals++;
  }
  return shuffle([...selected]);
}

function scoringIds(ids, spies, reason, correct = []) {
  const team = new Set(spies);
  const accurate = new Set(correct);
  return ids.filter(id => reason === 'missed' ? !team.has(id) :
    team.has(id) || (reason === 'escaped' && accurate.has(id)));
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
  if (!host && !['ready','advance','clue','pollVote','pollMore','vote','guess','passGuess'].includes(action.type)) return false;

  const ids = players.map(p => p.id);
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
    for (const key of ['drawn','spies','ready','voted','counts','correct','clues','lap','order','turn','twist','chosen','voteNow','guesses','ballot','result']) {
      delete state[key];
    }
  }
  function deal(fresh) {
    const {rounds, laps, seconds, spies} = settings;
    if (ids.length < 3 || roster.size !== ids.length || !players.every(p => p.online) ||
        ![rounds,laps,seconds,spies].every(Number.isSafeInteger) ||
        rounds < 1 || laps < 1 || seconds < 0 || spies < 1 || spies * 2 >= ids.length) return false;
    const drawn = options.draw();
    if (!drawn || !['word','hint','cat','emoji'].every(k => typeof drawn[k] === 'string') || !drawn.word) return false;
    if (fresh) reset();
    state.num++;
    state.drawn = drawn;
    state.spies = fairSpies(players, spies);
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
    state.counts = Object.fromEntries(ids.map(id => [id,0]));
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
    const win = reason === 'missed';
    const winners = scoringIds(ids,state.spies,reason,state.correct);
    const recipients = new Set(winners);
    for (const p of players) if (recipients.has(p.id)) p.score++;
    delete state.correct;
    state.result = {spies:state.spies.slice(), ...state.ballot, word:state.drawn.word,
      win, counts:state.counts, reason, guesses:state.guesses, winners};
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
    if (text && guessKey(text) === guessKey(state.drawn.word)) return score('correct');
    return state.guesses.length === settings.spies ? score('missed') : enter('guess');
  }

  switch (action.type) {
    case 'resetScores':
      if (phase !== 'lobby') return false;
      for (const p of players) {
        p.score = 0;
        p.deals = 0;
        p.lastSpy = false;
      }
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
    case 'vote':
      if (phase !== 'vote' || state.voted.includes(actor) ||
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
      guesses:result.guesses.map(({id,text})=>({id,text})), winners:result.winners.slice()};
  }
  return view;
}
