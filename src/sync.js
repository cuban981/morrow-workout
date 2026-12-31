// Optional account and sync. Each section is one document under users/{uid}/state, merged inside a transaction.
import { firebaseConfig } from './config.js';
import { store, merge, SETTINGS, COLLECTIONS } from './store.js';
const ALL = [...SETTINGS, ...COLLECTIONS];
let fb, user = null, status = 'off', timer; const dirty = new Set(), subs = new Set();
const emit = (s) => { if (s) status = s; for (const f of subs) f(); };
export const sync = { enabled: !!firebaseConfig, get user() { return user; }, get status() { return status; }, onChange: (f) => subs.add(f) };

async function load() {
  return (fb ||= (async () => {
    const [app, auth, fs] = await Promise.all([import('firebase/app'), import('firebase/auth'), import('firebase/firestore/lite')]);
    const a = app.initializeApp(firebaseConfig), au = auth.getAuth(a), db = fs.getFirestore(a);
    const host = globalThis.__MORROW_EMULATOR__; if (host) { auth.connectAuthEmulator(au, `http://${host}:9099`, { disableWarnings: true }); fs.connectFirestoreEmulator(db, host, 8080); }
    return { auth, fs, au, db };
  })());
}
export async function startSync() {
  if (!sync.enabled) return;
  const { auth, au } = await load();
  auth.onAuthStateChanged(au, (u) => {
    user = u ? { uid: u.uid, email: u.email } : null; if (!u) return emit('signed-out');
    const owner = store.local('owner'); if (owner && owner !== u.uid) store.clear(); // never mix two people's data
    store.local('owner', u.uid); emit('syncing'); ALL.forEach((k) => dirty.add(k)); flush();
  });
  store.onChange((k, remote) => { if (!remote && user && ALL.includes(k)) { dirty.add(k); clearTimeout(timer); timer = setTimeout(flush, 1200); } });
  const again = () => { if (user && document.visibilityState === 'visible') { ALL.forEach((k) => dirty.add(k)); flush(); } };
  document.addEventListener('visibilitychange', again); addEventListener('online', again); setInterval(again, 120000);
}
let running = false;
async function flush() {
  if (running || !user || !dirty.size) return; running = true; emit('syncing');
  const { fs, db } = await load(), me = user.uid;
  try {
    while (dirty.size && user?.uid === me) {
      const k = dirty.values().next().value; dirty.delete(k);
      try {
        const ref = fs.doc(db, 'users', me, 'state', k); let remote;
        await fs.runTransaction(db, async (tx) => {
          const s = await tx.get(ref); remote = s.exists() ? JSON.parse(s.data().json) : null;
          const next = JSON.stringify(merge(k, store.raw(k), remote));
          if (!remote || next !== JSON.stringify(remote)) tx.set(ref, { json: next, at: Date.now() });
        });
        if (remote && user?.uid === me) store.merge(k, remote);
      } catch (e) { dirty.add(k); throw e; }
    }
    emit('synced');
  } catch (e) { console.warn('sync', e.code || e.message); emit(navigator.onLine ? 'error' : 'offline'); clearTimeout(timer); timer = setTimeout(flush, 30000); }
  running = false; if (dirty.size && status === 'synced') flush();
}
const no = 'That email and password do not match.';
const say = { 'auth/invalid-credential': no, 'auth/wrong-password': no, 'auth/user-not-found': no, 'auth/email-already-in-use': 'There is already an account with that email. Sign in instead.', 'auth/weak-password': 'Use at least 8 characters.', 'auth/invalid-email': 'Check the email address.', 'auth/too-many-requests': 'Too many tries. Wait a few minutes.', 'auth/network-request-failed': 'No connection. Try again when you are online.', 'auth/requires-recent-login': 'Sign out, sign in again, then delete the account.', 'auth/operation-not-allowed': 'Email sign-in is not switched on in Firebase yet.' };
const run = (f) => async (...a) => { const x = await load(); try { return await f(x, ...a); } catch (e) { throw new Error(say[e.code] || 'Something went wrong. Please try again.'); } };
export const signUp = run(({ auth, au }, email, pw) => auth.createUserWithEmailAndPassword(au, email, pw));
export const signIn = run(({ auth, au }, email, pw) => auth.signInWithEmailAndPassword(au, email, pw));
export const resetPassword = run(({ auth, au }, email) => auth.sendPasswordResetEmail(au, email));
export const signOut = run(async ({ auth, au }, wipe) => { await flush(); await auth.signOut(au); if (wipe) store.clear(); });
export const deleteAccount = run(async ({ auth, fs, au, db }, pw) => {
  const u = au.currentUser; await auth.reauthenticateWithCredential(u, auth.EmailAuthProvider.credential(u.email, pw));
  user = null; dirty.clear(); for (const k of ALL) await fs.deleteDoc(fs.doc(db, 'users', u.uid, 'state', k)); await auth.deleteUser(u); store.local('owner', null);
});
