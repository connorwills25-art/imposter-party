// The menu illustrations are drawn at 48 units so they stay crisp at any size.
const drawings={
 players:`<path fill="#439cf8" d="M3 35q0-10 11-10t11 10v3q-11 4-22 0Z"/><circle cx="14" cy="17" r="8" fill="#69c5ff"/><path fill="#59b3ff" d="M15 39q0-14 14-14t15 14v2q-14 5-29 0Z"/><path fill="#89d6ff" d="M19 16a10 10 0 1 0 20 0 10 10 0 1 0-20 0Z"/><path d="M25 13q1-2 4-2M21 36q1-3 4-4" stroke="white" stroke-width="2.7"/>`,
 spy:`<path fill="#fa5765" d="M5 24Q3 12 7 5L18 11Q24 9 30 11L41 5Q45 13 43 24L46 23L43 29L46 31Q42 41 24 42Q6 41 2 31L5 29L2 23Z"/><path d="M4 20Q8 15 17 18L24 20 31 18Q40 15 44 20Q44 37 24 30Q4 37 4 20Z" fill="#29213f" stroke="none"/><path fill="white" stroke="none" d="M9 21L21 24Q12 32 9 21ZM39 21L27 24Q36 32 39 21Z"/><path d="M21 35Q24 37 27 35" stroke-width="2.1"/>`,
 packs:`<g transform="rotate(-16 24 27)"><rect x="6" y="8" width="24" height="32" fill="#65daba" rx="4"/></g><rect x="12" y="6" width="25" height="33" rx="4" fill="#ff7d87"/><g transform="rotate(13 30 26)"><rect x="17" y="10" width="25" height="33" rx="4" fill="#ffda45"/><path d="M29.5 18L32 23L38 24L34 28L35 34L29.5 31L24 34L25 28L21 24L27 23Z" fill="#fffdf0" stroke-width="2.1"/></g>`,
 hint:`<path fill="#ffdb46" d="M17 33Q16 29 13 26C4 17 12 5 24 5S44 18 35 26Q31 30 31 33Z"/><path fill="#89bbfa" d="M17 33H31V38Q24 49 17 38Z"/><path d="M24 33V23L20 19M24 23L28 19M4 10L2 8M44 10L46 8M5 26L2 28M43 26L46 28"/><path stroke="#fff" d="M16 16Q17 12 21 11"/>`,
 card:`<rect x="4" y="8" width="40" height="32" rx="7" fill="#a688ff"/><circle cx="16" cy="20" r="5" fill="#fff7e2"/><path d="M9 32Q16 20 23 32M29 19H38M29 26H36"/>`,
 chat:`<path fill="#6adcf0" d="M39 34Q46 30 45 20Q44 6 24 6T3 20Q3 31 12 34L10 43Q18 41 23 36Q32 37 39 34Z"/><path d="M13 21H14M23 21H24M33 21H34" stroke-width="5"/>`,
 vote:`<path fill="#fe9ec6" d="M5 19H43V42H5Z"/><path d="M11 24H37"/><path d="M15 24L10 10 32 3 39 24Z" fill="#fff8e9"/><path d="M18 15L23 18 28 10"/>`,
 trophy:`<path d="M11 11H3Q3 26 16 25M37 11H45Q45 26 32 25" fill="#ffae35"/><path fill="#ffce39" d="M10 6H38Q38 26 27 30V37H35V43H13V37H21V30Q10 26 10 6Z"/><path d="M17 12L18 19" stroke="white"/>`
};
const strokes={
 plus:'M5 12H19M12 5V19',minus:'M5 12H19',x:'M6 6L18 18M6 18L18 6',
 check:'M4 12L10 18 20 6',chev:'M9 5L16 12 9 19',help:'M9 9a3 3 0 1 1 4 3c-1 .4-1 1-1 1.5M12 17h.01',
 sound:'M3 9H7L12 5V19L7 15H3ZM16 8Q20 12 16 16M19 5Q26 12 19 19',
 mute:'M3 9H7L12 5V19L7 15H3ZM16 9L22 15M22 9L16 15',
 edit:'M5 14L15 4Q17 2 20 5Q22 7 20 9L10 19 4 20ZM14 5L19 10',
 search:'M17 10A7 7 0 1 1 3 10A7 7 0 1 1 17 10M15 15L21 21',
 eye:'M2 12Q12-3 22 12Q12 27 2 12ZM15 12A3 3 0 1 1 9 12A3 3 0 1 1 15 12',
 lock:'M7 10V8A5 5 0 0 1 17 8V10M4 10H20V21H4ZM12 15V17',
 play:'M6 4Q6 2 8 3L21 11Q22 12 21 13L8 21Q6 22 6 20Z',
 repeat:'M20 7V2M20 7H15M20 7A9 9 0 1 0 21 15',home:'M3 11L12 3 21 11V21H15V14H9V21H3Z'
};
function icon(key,size=24){
 const art=drawings[key];
 return '<svg aria-hidden="true" focusable="false" width="'+size+'" height="'+size+'" viewBox="0 0 '+(art?'48 48':'24 24')+'" fill="none" stroke="currentColor" stroke-width="'+(art?'3':'2.65')+'" stroke-linecap="round" stroke-linejoin="round">'+(art||'<path d="'+strokes[key]+'" '+(key==='play'?'fill="currentColor"':'')+'/>')+'</svg>';
}
