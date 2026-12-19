'use strict';

// This state belongs on the host. Peers receive only their own roomView.
function roomEngine(state, action, actor, options) {
  const {phase, players, settings} = state;
  if (!action || action.seq !== state.seq || !Number.isSafeInteger(action.seq)) return false;
  const host = actor === 'p0';
  if (!players.some(p => p.id === actor && p.online)) return false;
  if (!host && !['ready','advance','pollVote','pollMore','vote'].includes(action.type)) return false;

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
    for (const player of players) player.score = 0;
    state.num = 0;
    for (const key of ['drawn','spies','ready','voted','counts','lap','order','turn','twist','chosen','voteNow','tie','result']) {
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
    state.spies = shuffle(ids).slice(0, spies);
    state.ready = [];
    state.lap = 0;
    delete state.result;
    delete state.tie;
    delete state.counts;
    delete state.voted;
    return enter('cards');
  }
  function clueLap() {
    state.lap++;
    state.turn = 0;
    state.order = shuffle(ids, state.order ? [state.order] : []);
    const twists = settings.twists ? TWISTS.filter(t => t.title !== state.twist?.title) : [];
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
  function score(suspects) {
    const accused = new Set(suspects), spies = new Set(state.spies);
    const win = state.spies.every(id => accused.has(id));
    for (const p of players) if (spies.has(p.id) !== win) p.score++;
    state.result = {spies:state.spies.slice(), suspects, word:state.drawn.word,
      win, counts:state.counts};
    delete state.tie;
    return enter('result');
  }
  function resolve() {
    const counts = state.counts;
    const ranked = ids.slice().sort((a,b) => counts[b] - counts[a]);
    const cutoff = counts[ranked[settings.spies - 1]];
    const fixed = ranked.filter(id => counts[id] > cutoff);
    const tied = ranked.filter(id => counts[id] === cutoff);
    const need = settings.spies - fixed.length;
    if (tied.length === need) return score(fixed.concat(tied));
    state.tie = {ids:tied, need, fixed};
    return enter('tie');
  }

  switch (action.type) {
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
      return phase === 'clues' && actor === state.order[state.turn] && endTurn();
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
      // Keep the turnout list and aggregate totals, never a voter-to-picks mapping.
      state.voted.push(actor);
      for (const id of action.ids) state.counts[id]++;
      return state.voted.length === players.length ? resolve() : true;
    case 'finish':
      return phase === 'vote' && state.voted.length > 0 && allOnlineDone(state.voted) && resolve();
    case 'tieBreak':
      if (phase !== 'tie' || !validPicks(state.tie.need, new Set(state.tie.ids))) return false;
      return score(state.tie.fixed.concat(action.ids));
    default:
      return false;
  }
}

// Explicit allowlists prevent transport fields and private data leaking to peers.
function roomView(state, actor) {
  const {phase, seq, num, settings, players} = state;
  const {rounds, laps, seconds, spies, hints, twists, category} = settings;
  const view = {
    phase, seq, num, settings:{rounds,laps,seconds,spies,hints,twists,category},
    players:players.map(({id,name,online,score}) => ({id,name,online,score})),
    lap:state.lap || 0, ready:phase === 'cards' ? state.ready.slice() : [],
    turn:phase === 'clues' ? state.turn : 0,
    chosen:phase === 'choice' ? state.chosen.slice() : [],
    voted:phase === 'vote' ? state.voted.slice() : [],
    order:phase === 'clues' ? state.order.slice() : [],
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
  if (phase === 'clues' && state.twist) {
    const {title,rule} = state.twist;
    view.twist = {title,rule};
  }
  if (phase === 'tie') view.tie = {ids:state.tie.ids.slice(), need:state.tie.need};
  if (phase === 'result') {
    const result = state.result;
    view.result = {spies:result.spies.slice(), suspects:result.suspects.slice(), word,
      win:result.win, counts:{...result.counts}};
  }
  return view;
}
