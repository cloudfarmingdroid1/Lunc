/**
 * Firebase Configuration – Lunc Network
 * Project: luncnetwork-e3938
 */

const firebaseConfig = {
  apiKey: "AIzaSyAgVy24INOiqK0gXQgxiDAgaUtt8I0_oxg",
  authDomain: "luncnetwork-e3938.firebaseapp.com",
  projectId: "luncnetwork-e3938",
  storageBucket: "luncnetwork-e3938.firebasestorage.app",
  messagingSenderId: "85819446692",
  appId: "1:85819446692:web:bac134d8d397415a5bdd31"
};

// Initialize only if real keys are present
let app = null;
let auth = null;
let db = null;

function initFirebase() {
  if (!firebaseConfig.apiKey || firebaseConfig.apiKey === "YOUR_API_KEY") {
    console.warn("Firebase is not configured. Edit js/firebase-config.js with your project keys.");
    return false;
  }
  try {
    app = firebase.initializeApp(firebaseConfig);
    auth = firebase.auth();
    db = firebase.firestore();
    return true;
  } catch (err) {
    console.error("Firebase init error:", err);
    return false;
  }
}

window.firebaseConfigReady = initFirebase;
window.getFirebaseAuth = () => auth;
window.getFirebaseDb = () => db;
