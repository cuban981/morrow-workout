// What each exercise needs. The first thing listed is what is in use when someone says the machine is taken.
// Dumbbell exercises not listed need only dumbbells, and bodyweight ones not listed need nothing.
const K = {
  'Decline push-up': 'a step', 'Incline push-up': 'a table or step', 'Pull-up': 'pull-up bar', 'Chin-up': 'pull-up bar', 'Dead hang': 'pull-up bar', 'Towel door row': 'a towel and a solid door', 'Towel curl': 'a towel', 'Backpack curl': 'a loaded backpack', 'Towel wring': 'a towel', 'Chair dip': 'a sturdy chair', 'Step-up': 'a step', 'Sliding leg curl': 'a smooth floor',
  'Dumbbell bench press': 'bench, dumbbells', 'Dumbbell fly': 'bench, dumbbells', 'One-arm row': 'bench, dumbbells', 'Weighted crunch': 'dumbbells',
  'Barbell bench press': 'bench press rack, barbell', 'Incline press': 'bench, barbell or dumbbells', 'Barbell squat': 'squat rack, barbell', 'Barbell hip thrust': 'barbell, bench',
  'Barbell overhead press': 'barbell', 'Barbell shrug': 'barbell', 'Barbell row': 'barbell', Deadlift: 'barbell', 'Barbell curl': 'barbell', 'Barbell hold': 'barbell', 'Reverse curl': 'barbell', 'Barbell Romanian deadlift': 'barbell',
  'Cable fly': 'cable machine', 'Cable side raise': 'cable machine', 'Face pull': 'cable machine', 'High cable row': 'cable machine', 'Cable curl': 'cable machine', 'Rope pushdown': 'cable machine', 'Cable crunch': 'cable machine', 'Cable woodchop': 'cable machine', 'Cable kickback': 'cable machine',
  'Lat pulldown': 'pulldown machine', 'Seated cable row': 'cable row machine', 'Back extension bench': 'back extension bench', 'Bar dip': 'dip bars', 'Suitcase carry': 'a heavy weight', 'Hanging knee raise': 'pull-up bar',
  'Leg press': 'leg press machine', 'Leg extension': 'leg extension machine', 'Adductor machine': 'adductor machine', 'Leg curl': 'leg curl machine', 'Standing calf machine': 'calf machine',
};
const HOME = /^a (step|table|towel|sturdy|smooth|loaded)/; // things found at home, so they still count as no equipment
export const kitOf = (name, tier) => (K[name] || (tier === 'db' ? 'dumbbells' : '')).split(', ').filter(Boolean);
export const noGear = (kit) => kit.every((k) => HOME.test(k));
// Exercises whose figure movement isn't the closest guide to what they feel like.
export const LIKE = { 'Leg press': 'squat', 'Leg curl': 'legcurl', 'Sliding leg curl': 'legcurl', 'Barbell hold': 'carry', 'Dead hang': 'carry', 'Suitcase carry': 'sideplank' };
