// Hair and facial hair styles, and where on the head they grow. Lengths are in figure units: the whole body is 17 tall, so 1 is about 10 cm.
// len: short hair standing on the scalp. top/sides: how that length is shared. line: how far the hairline has moved back. shade: how much colour shows on the scalp.
// strands: long hair (hair.js). end: where it stops, measured up from the shoulder. vol: fullness. curl: size of the waves. tight: how close together they are.
const S = (o) => ({ len: 0.1, top: 1, sides: 1, line: 0, bald: 0, mohawk: 0, rows: 0, shade: 1, freq: 9, curl: 0, ...o });
export const HAIR = {
  none: S({ len: 0, shade: 0 }), shaved: S({ len: 0, shade: 0.35 }), bald: S({ len: 0.07, shade: 0.8, bald: 1, freq: 12 }), thin: S({ len: 0.13, shade: 0.75, line: 0.6, freq: 10 }),
  buzz: S({ len: 0.05, shade: 0.9, freq: 14 }), crew: S({ len: 0.22, sides: 0.35, freq: 10, curl: 0.1 }), fade: S({ len: 0.3, sides: 0.07, freq: 10, curl: 0.3 }), short: S({ len: 0.2, freq: 8, curl: 0.2 }), swept: S({ len: 0.42, sides: 0.4, freq: 7, curl: 0.12 }), mohawk: S({ len: 0.6, sides: 0.06, mohawk: 1, freq: 9, curl: 0.3 }),
  curly: S({ len: 0.45, freq: 11, curl: 1 }), curlyfade: S({ len: 0.5, sides: 0.08, freq: 11, curl: 1 }), twists: S({ len: 0.42, freq: 7, curl: 1.6 }), afro: S({ len: 0.9, freq: 11, curl: 1 }), bigafro: S({ len: 1.35, freq: 10, curl: 1 }), rows: S({ len: 0.1, rows: 1, freq: 16, curl: 0.5 }),
  bob: S({ strands: 'loose', end: 1.15, vol: 0.35, wave: 0.015, tight: 2 }), curlybob: S({ len: 0.3, curl: 1, freq: 11, strands: 'loose', end: 1.0, vol: 0.75, wave: 0.12, tight: 6.5 }), bangs: S({ strands: 'loose', end: -0.4, vol: 0.3, wave: 0.02, tight: 2, bangs: 1 }), medium: S({ strands: 'loose', end: 0.15, vol: 0.35, wave: 0.03, tight: 2.2 }),
  long: S({ strands: 'loose', end: -1.3, vol: 0.28, wave: 0.02, tight: 2 }), wavy: S({ len: 0.14, strands: 'loose', end: -1.4, vol: 0.48, wave: 0.075, tight: 3.6 }), waves: S({ len: 0.26, curl: 0.8, freq: 11, strands: 'loose', end: -1.5, vol: 0.8, wave: 0.12, tight: 6 }), verylong: S({ strands: 'loose', end: -3.6, vol: 0.32, wave: 0.03, tight: 2 }),
  tied: S({ len: 0.07, strands: 'pony', wave: 0.02 }), curlypony: S({ len: 0.1, curl: 0.6, freq: 11, strands: 'pony', wave: 0.13 }), bun: S({ len: 0.07, strands: 'bun' }), topbun: S({ len: 0.07, strands: 'topbun' }), puff: S({ len: 0.1, curl: 0.8, freq: 12, strands: 'puff' }),
  braids: S({ len: 0.07, strands: 'braids', end: -1.9, vol: 0.34 }), twobraids: S({ len: 0.07, strands: 'twobraids', end: -2.0 }), shortlocs: S({ len: 0.16, curl: 1, strands: 'locs', end: 0.9, vol: 0.5 }), locs: S({ len: 0.12, curl: 1, strands: 'locs', end: -1.5, vol: 0.42 }),
};
export const HAIR_GROUPS = [
  ['Very short or none', [['none', 'Bald'], ['shaved', 'Shaved'], ['bald', 'Bald on top'], ['thin', 'Receding'], ['buzz', 'Buzz cut']]],
  ['Short', [['crew', 'Crew cut'], ['fade', 'Fade'], ['short', 'Short'], ['swept', 'Swept up'], ['curly', 'Short curly'], ['curlyfade', 'Curly top fade'], ['twists', 'Short twists'], ['mohawk', 'Mohawk'], ['rows', 'Cornrows'], ['afro', 'Afro'], ['bigafro', 'Big afro']]],
  ['Medium and long', [['bob', 'Bob'], ['curlybob', 'Curly bob'], ['medium', 'Shoulder length'], ['bangs', 'Long with bangs'], ['long', 'Long straight'], ['wavy', 'Long wavy'], ['waves', 'Long curly'], ['verylong', 'Extra long']]],
  ['Tied, braids and locs', [['tied', 'Ponytail'], ['curlypony', 'Curly ponytail'], ['bun', 'Low bun'], ['topbun', 'Top bun'], ['puff', 'Afro puff'], ['braids', 'Box braids'], ['twobraids', 'Two braids'], ['shortlocs', 'Short locs'], ['locs', 'Long locs']]],
];
// zones: how densely the moustache, chin, jaw and sideburns grow (0 to 1). len: length for each.
const B = (zones, len, o = {}) => ({ zones, len: Array.isArray(len) ? len : zones.map((z) => (z ? len : 0)), freq: 14, curl: 0.5, ...o });
export const BEARD = {
  none: B([0, 0, 0, 0], 0), shadow: B([0.35, 0.35, 0.35, 0.3], 0), stubble: B([0.62, 0.62, 0.62, 0.5], 0), moustache: B([1, 0, 0, 0], 0.09), bigmoustache: B([1, 0, 0, 0], 0.17), goatee: B([0, 1, 0, 0], 0.15), circle: B([1, 1, 0, 0], 0.1), stubblegoatee: B([1, 1, 0.5, 0.4], [0.1, 0.13, 0, 0]),
  strap: B([0, 0.9, 1, 1], 0.05), chops: B([0, 0, 0.9, 1], [0, 0, 0.13, 0.13]), short: B([1, 1, 1, 0.9], [0.07, 0.09, 0.08, 0.05]), full: B([1, 1, 1, 1], [0.12, 0.22, 0.18, 0.1]), long: B([1, 1, 1, 1], [0.14, 0.5, 0.34, 0.12]), verylong: B([1, 1, 1, 1], [0.15, 0.95, 0.5, 0.13]),
};
export const BEARDS = [['none', 'None'], ['shadow', 'Shadow'], ['stubble', 'Stubble'], ['moustache', 'Mustache'], ['bigmoustache', 'Thick mustache'], ['goatee', 'Goatee'], ['circle', 'Goatee and mustache'], ['stubblegoatee', 'Goatee with stubble'], ['strap', 'Chin strap'], ['chops', 'Sideburns'], ['short', 'Short beard'], ['full', 'Full beard'], ['long', 'Long beard'], ['verylong', 'Extra long beard']];
export const COLORS = [['#0d0a09', 'Black'], ['#17120f', 'Soft black'], ['#2a1a12', 'Darkest brown'], ['#3b2618', 'Dark brown'], ['#5a3a22', 'Brown'], ['#7a4f2b', 'Light brown'], ['#7c2f1a', 'Auburn'], ['#a8481f', 'Red'], ['#9a7444', 'Dark blond'], ['#c79a5b', 'Blond'], ['#e0c48e', 'Light blond'], ['#55524f', 'Dark gray'], ['#8a8a8a', 'Gray'], ['#e6e2da', 'White'], ['#8c1f4a', 'Burgundy'], ['#d6487e', 'Pink'], ['#3a5fae', 'Blue'], ['#5b3a8c', 'Purple']];

// Where hair grows, as smooth lines on the base head (aBase), the same for every body. 0 outside, 1 well inside.
export const GROW = `
  uniform vec4 uCut, uBz, uBl; uniform vec3 uCut2; // uCut: line, bald on top, mohawk, rows. uCut2: top, sides, 0. uBz, uBl: beard zones and lengths
  float edgeN(vec3 p){ return (fract(sin(dot(floor(p*46.),vec3(12.9,78.2,37.7)))*43758.5)-.5); }
  float scalpAt(vec3 p){
    float a=atan(abs(p.x),p.z-.45)*57.3; // 0 in front, 90 at the ear, 180 behind
    float y=a<30.?mix(8.63,8.61,a/30.):a<50.?mix(8.61,8.48,(a-30.)/20.):a<66.?mix(8.48,8.24,(a-50.)/16.):a<80.?mix(8.24,7.94,(a-66.)/14.):a<92.?mix(7.94,7.72,(a-80.)/12.):a<120.?mix(7.72,7.66,(a-92.)/28.):mix(7.66,7.22,min(1.,(a-120.)/45.));
    float front=1.-smoothstep(50.,84.,a); y+=uCut.x*front*(.16+.30*smoothstep(8.,34.,a)*(1.-smoothstep(52.,80.,a)));
    float in1=smoothstep(-.045,.075,p.y-y+edgeN(p)*.05);
    in1*=mix(1.,(1.-smoothstep(8.30,8.56,p.y+.25*(p.z-.3)))*smoothstep(66.,84.,a),uCut.y);
    return in1; }
  float scalpLen(vec3 p){ float h=smoothstep(8.15,8.85,p.y+.10*(p.z-.4)); float l=mix(uCut2.y,uCut2.x,h); return mix(l,mix(uCut2.y,uCut2.x*(.6+.4*smoothstep(8.5,9.,p.y)),1.-smoothstep(.16,.27,abs(p.x))),uCut.z); }
  float rowsAt(vec3 p){ return mix(1.,smoothstep(.06,.17,abs(fract(atan(p.x,p.y-7.7)*4.2+.5)-.5)),uCut.w); }
  vec4 beardAt(vec3 p){ float x=abs(p.x), n=edgeN(p)*.035; // moustache, chin, jaw, sideburns
    float m=(1.-smoothstep(.29,.36,x+n))*smoothstep(7.325,7.37,p.y+.10*smoothstep(.16,.34,x)+n)*step(7.2,p.y)*smoothstep(1.,1.15,p.z);
    float drop=(1.-smoothstep(.34,.40,x+n))*smoothstep(.21,.25,x)*(1.-smoothstep(7.36,7.42,p.y))*step(7.05,p.y); // joins moustache and chin
    float c=(1.-smoothstep(.27,.36,x+n))*(1.-smoothstep(7.13,7.19,p.y+n-.05*(1.-smoothstep(.0,.07,x))));
    float cheek=7.30+(x-.34)*1.25; float j=smoothstep(.27,.36,x+n)*(1.-smoothstep(-.03,.06,p.y-min(cheek,7.52)+n)); float b=smoothstep(.45,.53,x+n)*smoothstep(7.44,7.54,p.y)*(1.-smoothstep(-.03,.06,p.y-cheek+n));
    return vec4(m,max(c,drop*min(1.,2.*min(uBz.x,uBz.y))),j,b); }
  float beardAmt(vec3 p){ vec4 g=beardAt(p), z=g*uBz; return min(z.x+z.y+z.z+z.w,max(max(uBz.x*step(.01,g.x),uBz.y*step(.01,g.y)),max(uBz.z*step(.01,g.z),uBz.w*step(.01,g.w)))); }
  float beardLen(vec3 p){ vec4 z=beardAt(p); float s=z.x+z.y+z.z+z.w; return s<.01?0.:dot(z,uBl)/s; }
`;
