// Movement library. Directions are for the figure's left side (+x), mirrored to the right.
// Body frame: x out, y up, z forward. `g` tips the whole body (90 = face down, -90 = face up).
// p = torso lean, c = chest curl, hd = head tilt, tw = torso twist, sb = side bend, ua/fa/th/sh = limb directions,
// *R overrides the right side, ft = foot pitch, clav = shoulder lift, anchor = what stays put.
// How this body stands. figure.js tunes the leg and arm directions to the body's own width, so these arrays change in place.
export const N = { g: 0, p: 0, c: 0, hd: 0, tw: 0, sb: 0, ua: [.24, -1, .02], fa: [.16, -1, .22], th: [.05, -1, .02], sh: [.03, -1, -.03], ft: 0, hand: 0, clav: 0, anchor: 'feet' };
const mv = (label, base, A, B, o = {}) => ({ label, a: { ...N, ...base, ...A }, b: { ...N, ...base, ...B }, beat: 1500, ...o });
const sup = { g: -90, anchor: 'back', ua: [.35, -1, 0], fa: [.2, -1, .1], ft: 90 };

export const POSES = {
  stand: mv('Standing', {}, {}, {}),
  pushup: mv('Push-up', { hand: 78, ft: 60, anchor: 'hands', th: [.06, -1, 0], sh: [.02, -1, 0], hd: -12 }, { g: 70, ua: [.25, .28, 1], fa: [.05, .06, 1] }, { g: 86, ua: [.85, -.25, -.12], fa: [-.02, .3, 1] }, { floor: 1 }),
  bench: mv('Press, lying on a bench', { ...sup, th: [.32, -1, -.02], sh: [.05, -.12, -1] }, { ua: [.18, .1, 1], fa: [-.02, .02, 1] }, { ua: [.9, -.35, -.25], fa: [.02, .05, 1] }, { bench: 1, load: 'db' }),
  fly: mv('Fly', { ...sup, th: [.32, -1, -.02], sh: [.05, -.12, -1] }, { ua: [.15, .1, 1], fa: [-.12, .02, 1] }, { ua: [1, .05, .05], fa: [.75, .05, .6] }, { bench: 1, load: 'db' }),
  press: mv('Overhead press', {}, { ua: [.75, -.6, .35], fa: [.02, 1, .1] }, { ua: [.25, 1, .05], fa: [-.1, 1, 0] }, { load: 'db' }),
  lateral: mv('Lateral raise', { p: 6 }, {}, { ua: [1, .02, .15], fa: [1, .02, .3] }, { load: 'db' }),
  front: mv('Front raise', {}, {}, { ua: [.12, .05, 1], fa: [.02, .08, 1] }, { load: 'db' }),
  rearfly: mv('Rear-delt raise', { p: 68, th: [.08, -1, .4], sh: [.03, -1, -.45], hd: -30 }, { ua: [.1, -1, .05], fa: [.02, -1, .1] }, { ua: [1, .05, .15], fa: [1, -.12, .25] }, { load: 'db' }),
  curl: mv('Curl', {}, { ua: [.2, -1, 0], fa: [.14, -1, .25] }, { ua: [.18, -1, .12], fa: [.05, .85, .75] }, { load: 'db' }),
  overheadext: mv('Overhead triceps extension', {}, { ua: [.18, 1, .12], fa: [-.1, 1, 0] }, { ua: [.2, 1, .22], fa: [-.12, -.75, -.7] }, { load: 'db' }),
  pushdown: mv('Triceps pushdown', { p: 10 }, { ua: [.15, -1, .02], fa: [-.02, .35, 1] }, { ua: [.15, -1, -.05], fa: [.05, -1, .12] }, {}),
  kickback: mv('Triceps kickback', { p: 60, th: [.08, -1, .35], sh: [.03, -1, -.42], hd: -25, ua: [.15, .02, -1] }, { fa: [.03, -1, .1] }, { fa: [.05, .02, -1] }, { load: 'db' }),
  dip: mv('Dip', { anchor: 'hands', th: [.08, -.9, .45], sh: [.02, -.6, -.8], p: 12 }, { ua: [.22, -1, -.05], fa: [.02, -1, .03] }, { ua: [.4, -.25, -1], fa: [.0, -1, .06] }, { bars: 1 }),
  row: mv('Row', { p: 58, th: [.08, -1, .38], sh: [.03, -1, -.45], hd: -28 }, { ua: [.1, -1, .15], fa: [.03, -1, .1] }, { ua: [.4, .15, -1], fa: [.02, -1, .15] }, { load: 'db' }),
  pullup: mv('Pull-up', { anchor: 'hands', th: [.05, -1, .05], sh: [.02, -1, -.35], ft: 35 }, { ua: [.42, 1, .08], fa: [.05, 1, .08], clav: 14 }, { ua: [.75, -.7, .1], fa: [.02, 1, .16], p: -8 }, { bar: 1 }),
  shrug: mv('Shrug', {}, {}, { clav: 20 }, { load: 'db', beat: 1100 }),
  crunch: mv('Crunch', { ...sup, th: [.12, -.55, .85], sh: [.04, -.7, -.75] }, { ua: [.8, .55, .25], fa: [-.7, .7, .2] }, { c: 34, hd: 14, ua: [.8, .45, .45], fa: [-.7, .6, .5] }, { floor: 1 }),
  legraise: mv('Leg raise', { ...sup, ua: [.3, -1, -.05], fa: [.15, -1, -.05], ft: 40 }, { th: [.05, -1, .06], sh: [.02, -1, .06] }, { th: [.05, -.08, 1], sh: [.02, -.02, 1] }, { floor: 1 }),
  plank: mv('Plank', { g: 84, anchor: 'elbows', ua: [.12, .1, 1], fa: [-.12, 1, .06], th: [.05, -1, 0], sh: [.02, -1, 0], ft: 55, hd: -8 }, {}, { c: 3 }, { floor: 1, beat: 2200 }),
  sideplank: mv('Side bend', { sb: 0 }, { sb: -14, ua: [.2, -1, 0] }, { sb: 16 }, { load: 'db' }),
  twist: mv('Rotation', { ua: [.25, -.35, .9], fa: [-.45, .1, .9], th: [.14, -1, .12], sh: [.05, -1, -.12] }, { tw: -48 }, { tw: 48 }, { beat: 1300 }),
  mountain: mv('Mountain climber', { hand: 78, g: 74, ft: 60, anchor: 'hands', ua: [.2, .26, 1], fa: [.05, .05, 1], hd: -14 }, { th: [.08, -.1, 1], sh: [.02, -1, -.25], thR: [.05, -1, 0], shR: [.02, -1, 0] }, { th: [.05, -1, 0], sh: [.02, -1, 0], thR: [.08, -.1, 1], shR: [.02, -1, -.25] }, { floor: 1, beat: 700 }),
  squat: mv('Squat', { th: [.16, -1, .05], sh: [.05, -1, -.05] }, { ua: [.3, -.8, .5], fa: [-.25, .3, 1] }, { p: 34, hd: -20, th: [.5, -.12, 1], sh: [.12, -1, -.52], ua: [.3, -.6, .8], fa: [-.25, .35, 1] }, {}),
  lunge: mv('Lunge', { anchor: 'frontfoot' }, { th: [.08, -1, .5], sh: [.02, -1, -.12], thR: [.06, -1, -.38], shR: [.02, -1, -.62], ftR: 38 }, { th: [.08, -.1, 1], sh: [.02, -1, -.06], thR: [.06, -1, -.12], shR: [.02, -.1, -1], ftR: 62 }, { load: 'db' }),
  sidelunge: mv('Side lunge', { th: [.35, -1, 0], sh: [.32, -1, 0], anchor: 'feet', ua: [.25, -.7, .6], fa: [-.3, .2, 1] }, {}, { p: 32, th: [.62, -.35, .8], sh: [.05, -1, -.5], thR: [.85, -.75, .1], shR: [.85, -.75, .05] }, {}),
  hinge: mv('Hip hinge', { ua: [.12, -1, .1], fa: [.05, -1, .08] }, {}, { p: 72, hd: -28, th: [.08, -1, .36], sh: [.03, -1, -.2] }, { load: 'bb' }),
  bridge: mv('Hip thrust', { ...sup, anchor: 'shoulders', ft: 90 }, { th: [.14, -.62, .78], sh: [.04, -.45, -1] }, { g: -112, ft: 112, hd: 20, th: [.14, -1, .1], sh: [.04, .32, -1] }, { floor: 1 }),
  calf: mv('Calf raise', { anchor: 'toes' }, {}, { ft: 38 }, { beat: 1100 }),
  legcurl: mv('Leg curl', { g: 90, anchor: 'belly', ua: [.8, .55, .2], fa: [-.6, .75, .2], ft: 40 }, { sh: [.02, -1, -.05] }, { sh: [.02, .1, -1] }, { bench: 1 }),
  legext: mv('Leg extension', { anchor: 'root', p: -6, th: [.14, -.05, 1], ua: [.25, -1, -.15], fa: [.02, -1, .1] }, { sh: [.03, -1, -.1] }, { sh: [.03, -.03, 1] }, { seat: 1 }),
  superman: mv('Back extension', { g: 90, anchor: 'belly', ft: 60, ua: [.35, 1, .02], fa: [.1, 1, .02] }, {}, { c: -20, hd: -16, th: [.08, -1, -.24], sh: [.02, -1, -.24], ua: [.35, 1, -.4], fa: [.1, 1, -.4] }, { floor: 1 }),
  birddog: mv('Bird dog', { g: 90, anchor: 'root', th: [.08, 0, 1], sh: [.02, -1, 0], ft: 60, ua: [.08, .05, 1], fa: [.0, .02, 1], hd: -14 }, {}, { ua: [.12, 1, .02], fa: [0, 1, 0], thR: [.05, -1, -.02], shR: [.02, -1, 0] }, { floor: 1 }),
  wristcurl: mv('Wrist curl', { ua: [.12, -1, .06], fa: [.02, -.02, 1] }, { hand: 35 }, { hand: -45 }, { load: 'db', beat: 1000 }),
  carry: mv('Loaded carry', {}, { th: [.05, -1, .32], sh: [.02, -1, .1], thR: [.05, -1, -.25], shR: [.02, -1, -.45], ftR: 25 }, { th: [.05, -1, -.25], sh: [.02, -1, -.45], thR: [.05, -1, .32], shR: [.02, -1, .1], ft: 25 }, { load: 'db', beat: 900 }),
  abduct: mv('Side leg raise', { anchor: 'rightfoot', ua: [.5, -.8, .1], fa: [-.6, -.5, .5] }, {}, { th: [.68, -1, 0], sh: [.62, -1, 0], thR: N.th, shR: N.sh }, {}),
  adduct: mv('Leg squeeze', { anchor: 'root', p: -6, ua: [.25, -1, -.15], fa: [.02, -1, .1], sh: [.03, -1, -.05] }, { th: [.75, -.05, 1] }, { th: [.06, -.05, 1] }, { seat: 1 }),
  jack: mv('Jumping jack', {}, {}, { ua: [.55, 1, 0], fa: [.1, 1, .05], th: [.36, -1, 0], sh: [.34, -1, 0] }, { beat: 550 }),
  march: mv('High knees', {}, { th: [.08, -.05, 1], sh: [.02, -1, -.1], thR: N.th, shR: N.sh, uaR: [.18, -.8, .6], faR: [0, .6, .8], ua: [.18, -.8, -.6], fa: [.02, -.2, 1] }, { thR: [.08, -.05, 1], shR: [.02, -1, -.1], ua: [.18, -.8, .6], fa: [0, .6, .8], uaR: [.18, -.8, -.6], faR: [.02, -.2, 1] }, { beat: 600 }),
  armcircle: mv('Arm circles', {}, { ua: [1, .3, .3], fa: [1, .3, .3] }, { ua: [1, -.3, -.3], fa: [1, -.3, -.3] }, { beat: 700 }),
  catcow: mv('Cat-cow', { hand: 78, g: 90, anchor: 'root', th: [.08, 0, 1], sh: [.02, -1, 0], ft: 60, ua: [.08, .05, 1], fa: [0, .02, 1] }, { c: 22, hd: 24 }, { c: -16, hd: -24 }, { floor: 1, beat: 2000 }),
  // stretches: b is the held position
  chestopen: mv('Chest opener', {}, { ua: [1, .15, .1], fa: [.9, .5, .1] }, { ua: [1, .15, -.55], fa: [.8, .6, -.3], c: -8 }, { beat: 2400 }),
  crossarm: mv('Cross-body arm stretch', {}, {}, { ua: [-.55, .05, 1], fa: [-1, .02, .45], uaR: [.35, -.35, .9], faR: [-.5, .8, .5] }, { beat: 2400 }),
  overheadbend: mv('Overhead side reach', { ua: [.12, 1, .02], fa: [-.15, 1, 0], uaR: [.3, -1, 0], faR: [-.2, -.6, .5] }, {}, { sb: -24 }, { beat: 2400 }),
  tricepstretch: mv('Overhead triceps stretch', { uaR: [.25, .95, .25], faR: [-1, .1, -.2] }, { ua: [.3, 1, .1], fa: [.05, 1, 0] }, { ua: [.12, 1, .08], fa: [-.25, -1, -.4] }, { beat: 2400 }),
  forwardfold: mv('Forward fold', {}, {}, { p: 98, c: 18, hd: 12, ua: [.1, -1, .15], fa: [.05, -1, .1], th: [.05, -1, .14], sh: [.03, -1, -.1] }, { beat: 2600 }),
  quadstretch: mv('Standing quad stretch', { anchor: 'leftfoot' }, {}, { thR: [.04, -1, -.05], shR: [.02, .75, -.7], ftR: 50, uaR: [.15, -.85, -.55], faR: [.0, -.6, -.75] }, { beat: 2400 }),
  child: mv("Child's pose", { g: 90, anchor: 'root', ft: 80 }, { th: [.1, 0, 1], sh: [.02, -1, 0], ua: [.1, .1, 1], fa: [0, .05, 1] }, { g: 98, c: 12, th: [.25, .85, .75], sh: [-.02, -1, .08], ua: [.12, 1, .3], fa: [.02, 1, .1] }, { floor: 1, beat: 2600 }),
  cobra: mv('Cobra', { hand: 78, g: 90, anchor: 'belly', ft: 80 }, { ua: [.6, .1, -.1], fa: [-.1, .75, .6] }, { c: -34, hd: -18, ua: [.3, .1, 1], fa: [.05, .35, 1] }, { floor: 1, beat: 2600 }),
  calfstretch: mv('Calf stretch', { anchor: 'frontfoot' }, {}, { p: 12, ua: [.2, .05, 1], fa: [0, .2, 1], th: [.06, -.8, .7], sh: [.02, -1, -.2], thR: [.05, -1, -.5], shR: [.02, -1, -.55] }, { beat: 2400 }),
  hipflexor: mv('Kneeling hip-flexor stretch', { anchor: 'frontfoot' }, { th: [.08, -.05, 1], sh: [.02, -1, -.02], thR: [.05, -1, -.1], shR: [.02, -.08, -1], ftR: 70 }, { th: [.08, -.15, 1], sh: [.02, -1, -.35], thR: [.05, -1, -.62], shR: [.02, -.08, -1], ftR: 70, p: -6 }, { floor: 1, beat: 2400 }),
  figure4: mv('Figure-four stretch', { ...sup, sh: [.04, -.6, -.8] }, { th: [.12, -.6, .8] }, { th: [.15, .15, 1], sh: [.02, -.8, .35], thR: [.7, .05, .8], shR: [-1, -.1, .25], ua: [.25, -.8, .6], fa: [-.05, -.3, 1] }, { floor: 1, beat: 2400 }),
  butterfly: mv('Butterfly stretch', { anchor: 'root', ua: [.2, -1, .3], fa: [-.12, -.7, .7] }, { th: [.7, .25, .8], sh: [-.75, -.35, .2] }, { th: [1, -.02, .55], sh: [-.95, -.12, .12], p: 8 }, { floor: 1, beat: 2400 }),
  neckstretch: mv('Neck stretch', {}, {}, { hs: 28 }, { beat: 2400 }),
  wriststretch: mv('Wrist stretch', { ua: [.1, -.25, 1], fa: [-.04, .05, 1] }, {}, { hand: -55, uaR: [.2, -.5, .85], faR: [-.45, .3, .9] }, { beat: 2400 }),
};

// Poses used by the scan guide and the scan self-test
export const SCAN_POSES = {
  front: { a: { ...N, ua: [.62, -1, .02], fa: [.55, -1, .1], th: [.2, -1, .02], sh: [.16, -1, -.03] }, b: { ...N, ua: [.62, -1, .02], fa: [.55, -1, .1], th: [.2, -1, .02], sh: [.16, -1, -.03] } },
  side: { a: { ...N, ua: [.06, .06, 1], fa: [0, .06, 1] }, b: { ...N, ua: [.06, .06, 1], fa: [0, .06, 1] } },
};
