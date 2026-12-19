// Local room invites. QR Model 2, version 5, M correction, byte mode.
// 37x37 modules, two blocks of 43 data and 24 parity bytes each.
function inviteQR(url) {
  if (typeof url !== 'string' || /[^\x20-\x7e]/.test(url) || !url.length || url.length > 84)
    throw new RangeError('Use a room link of 1–84 printable ASCII characters.');

  // Four mode bits, eight length bits, bytes, four terminator bits.
  const data = [0x40 | (url.length >> 4)];
  let low = url.length & 15;
  for (const c of url) {
    const byte = c.charCodeAt(0);
    data.push((low << 4) | (byte >> 4));
    low = byte & 15;
  }
  data.push(low << 4);
  for (let i = 0; data.length < 86; i++) data.push(i % 2 ? 0x11 : 0xec);

  // Reed–Solomon parity over the QR code's GF(256).
  function mul(a,b) {
    let out = 0;
    for (; b; b >>= 1) {
      if (b & 1) out ^= a;
      a = (a << 1) ^ (a & 128 ? 0x11d : 0);
    }
    return out;
  }
  const poly = [1];
  for (let i = 0, alpha = 1; i < 24; i++, alpha = mul(alpha,2)) {
    poly.push(0);
    for (let j = i + 1; j > 0; j--) poly[j] ^= mul(poly[j-1],alpha);
  }
  function block(chunk) {
    const work = chunk.concat(Array(24).fill(0));
    for (let i = 0; i < 43; i++)
      for (let j = 1; j <= 24; j++) work[i+j] ^= mul(work[i],poly[j]);
    return chunk.concat(work.slice(43));
  }
  const a = block(data.slice(0,43)), b = block(data.slice(43)), bytes = [];
  for (let i = 0; i < 67; i++) bytes.push(a[i],b[i]);

  const n = 37, base = Array.from({length:n}, () => Array(n).fill(null));
  // Timing tracks, position finders with separators, alignment target.
  for (let i = 0; i < n; i++) base[i][6] = base[6][i] = 1 - i%2;
  for (const [cx,cy,r] of [[3,3,4],[33,3,4],[3,33,4],[30,30,2]]) {
    for (let y = Math.max(0,cy-r); y <= Math.min(n-1,cy+r); y++)
      for (let x = Math.max(0,cx-r); x <= Math.min(n-1,cx+r); x++) {
        const d = Math.max(Math.abs(x-cx),Math.abs(y-cy));
        base[y][x] = +(r === 4 ? d !== 2 && d !== 4 : d !== 1);
      }
  }
  // Both copies of the 15 format bits, low bit first. Level M has prefix 00.
  function format(m,mask) {
    let rem = mask << 10;
    for (let k = 12; k >= 10; k--) if (rem & (1 << k)) rem ^= 0x537 << (k-10);
    const bits = ((mask << 10) | rem) ^ 0x5412;
    for (let i = 0; i < 15; i++) {
      const bit = (bits >> i) & 1;
      if (i < 8) m[i < 6 ? i : i+1][8] = m[8][n-1-i] = bit;
      else m[8][i === 8 ? 7 : 14-i] = m[n-15+i][8] = bit;
    }
    m[n-8][8] = 1;
  }
  format(base,0);
  const path = [];
  let up = true;
  for (let x = n-1; x > 0; x -= 2, up = !up) {
    if (x === 6) x--;
    for (let i = 0; i < n; i++) {
      const y = up ? n-1-i : i;
      for (const col of [x,x-1]) if (base[y][col] === null) path.push([col,y]);
    }
  }
  const masks = [
    (x,y) => (x+y)%2, (x,y) => y%2, x => x%3, (x,y) => (x+y)%3,
    (x,y) => (Math.floor(y/2)+Math.floor(x/3))%2,
    (x,y) => x*y%2+x*y%3, (x,y) => (x*y%2+x*y%3)%2,
    (x,y) => ((x+y)%2+x*y%3)%2
  ];
  // Prefer short runs, few squares, balanced ink, and no false finders.
  function penalty(m) {
    let count = 0, score = 0;
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const c = m[y][x];
        count += c;
        if (x && y && c === m[y-1][x] && c === m[y][x-1] && c === m[y-1][x-1]) score += 3;
      }
      for (const line of [m[y],m.map(row => row[y])]) {
        let run = 0, last = -1, pattern = 0;
        for (const bit of line) {
          run = last === bit ? run+1 : 1;
          last = bit;
          score += run === 5 ? 3 : run > 5 ? 1 : 0;
          pattern = ((pattern << 1) | bit) & 2047;
          if (pattern === 0b10111010000 || pattern === 0b00001011101) score += 40;
        }
      }
    }
    return score + 10*Math.floor(Math.abs(20*count/(n*n)-10));
  }
  let best, minimum = Infinity;
  masks.forEach((mask,k) => {
    const m = base.map(row => row.slice());
    format(m,k);
    path.forEach(([x,y],i) => {
      const bit = ((bytes[i >> 3] || 0) >> (7-i%8)) & 1;
      m[y][x] = bit ^ +(mask(x,y) === 0);
    });
    const score = penalty(m);
    if (score < minimum) { best = m; minimum = score; }
  });

  // Draw runs at integer module coordinates with four blank modules per side.
  let ink = '';
  best.forEach((row,y) => {
    for (let x = 0; x < n; ) {
      if (!row[x]) { x++; continue; }
      const start = x++;
      while (x < n && row[x]) x++;
      ink += 'M'+(start+4)+' '+(y+4)+'h'+(x-start)+'v1H'+(start+4)+'z';
    }
  });
  return '<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Scan to join the room" width="180" height="180" viewBox="0 0 45 45" shape-rendering="crispEdges"><rect width="45" height="45" fill="#fff"/><path fill="#000" d="'+ink+'"/></svg>';
}
