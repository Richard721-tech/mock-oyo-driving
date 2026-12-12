// One Firebase connection for every page (login, services, account, admin).
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-app.js";
import { getAuth, connectAuthEmulator } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-auth.js";
import { getFirestore, connectFirestoreEmulator } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-firestore.js";

const firebaseConfig = {
    apiKey: "AIzaSyAtXQq87Af81kSvLLf3w-_-HSGso9ckvAQ",
    authDomain: "nigeria-driving-cbt-mock-test.firebaseapp.com",
    projectId: "nigeria-driving-cbt-mock-test",
    storageBucket: "nigeria-driving-cbt-mock-test.firebasestorage.app",
    messagingSenderId: "200032467860",
    appId: "1:200032467860:web:d604d53d2b0dfeaa862d81",
    measurementId: "G-DF5DXRRQFE",
};

// Testing on this computer only: open a page on localhost with ?emulator=1 and it
// talks to the local Firebase emulators instead of the real project. On the live
// site (github.io) this can never switch on.
const local = ["localhost", "127.0.0.1"].includes(location.hostname);
let emu = false;
try {
    if (local && new URLSearchParams(location.search).has("emulator")) sessionStorage.setItem("emulator", "1");
    emu = local && sessionStorage.getItem("emulator") === "1";
} catch { /* storage blocked */ }
export const EMULATOR = emu;

export const app = initializeApp(EMULATOR ? { ...firebaseConfig, projectId: "demo-oyo" } : firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
if (EMULATOR) {
    connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
    connectFirestoreEmulator(db, "127.0.0.1", 8080);
}
