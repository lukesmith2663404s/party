import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously } from 'firebase/auth';
import { getDatabase, onValue, ref, runTransaction, set } from 'firebase/database';

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY, authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  databaseURL: import.meta.env.VITE_FIREBASE_DATABASE_URL, projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET, messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};
let services;

export async function firebase() {
  if (!services) {
    if (!config.apiKey || !config.databaseURL) throw new Error('Firebase is not configured. Add the VITE_FIREBASE values to .env.');
    const app = initializeApp(config); const auth = getAuth(app); await signInAnonymously(auth);
    services = { auth, database: getDatabase(app) };
  }
  return services;
}
export async function writeRoom(room) { const { database } = await firebase(); await set(ref(database, `rooms/${room.code}`), room); }
export async function setPlayer(code, player) { const { database } = await firebase(); await set(ref(database, `rooms/${code}/players/${player.uid}`), player); }
export async function subscribeRoom(code, callback) { const { database } = await firebase(); return onValue(ref(database, `rooms/${code}`), (snap) => callback(snap.val())); }
export async function startRoom(code, hostUid) {
  const { database } = await firebase();
  await runTransaction(ref(database, `rooms/${code}`), (room) => {
    if (!room || room.hostUid !== hostUid || Object.keys(room.players || {}).length < 2) return room;
    room.state = 'board'; return room;
  });
}
