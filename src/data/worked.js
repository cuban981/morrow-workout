// Which muscles each move works, biggest first. The exercise's own muscle is always the main one; the rest are shown as helping.
const W = {
  pushup: 'chest shoulders triceps abs', bench: 'chest shoulders triceps', fly: 'chest shoulders', press: 'shoulders triceps traps', lateral: 'shoulders traps', front: 'shoulders chest', rearfly: 'shoulders traps back',
  curl: 'biceps forearms', overheadext: 'triceps', pushdown: 'triceps', kickback: 'triceps', dip: 'triceps chest shoulders', row: 'back biceps traps', pullup: 'back biceps forearms', shrug: 'traps forearms',
  crunch: 'abs obliques', legraise: 'abs obliques', plank: 'abs obliques shoulders', sideplank: 'obliques abs', twist: 'obliques abs', mountain: 'abs obliques shoulders quads',
  squat: 'quads glutes adductors', lunge: 'quads glutes hamstrings', sidelunge: 'adductors quads glutes', hinge: 'hamstrings glutes lowerback', bridge: 'glutes hamstrings', calf: 'calves', legcurl: 'hamstrings calves', legext: 'quads',
  superman: 'lowerback glutes back', birddog: 'lowerback glutes abs', wristcurl: 'forearms', carry: 'forearms traps obliques', abduct: 'glutes obliques', adduct: 'adductors', march: 'quads abs calves',
};
export const worked = (move, group) => ({ main: group, also: (W[move] || '').split(' ').filter((g) => g && g !== group) });
