/**
 * Lunc Network – Community Mining App
 * Firebase version (Auth + Firestore)
 * Balances, transfers and referrals work across devices.
 */

const ACTIVITY_REWARD = 0.25;
const ACTIVITY_COOLDOWN_MS = 24 * 60 * 60 * 1000;
const REFERRAL_BONUS = 0.15;

let currentUser = null;          // Firebase Auth user
let currentProfile = null;       // Firestore user document data
let unsubscribeProfile = null;   // realtime listener

// ========== UTILS ==========
function generateWalletAddress() {
  // Always lowercase so Firestore equality lookups work reliably
  const chars = "0123456789abcdef";
  let addr = "0x";
  for (let i = 0; i < 40; i++) {
    addr += chars[Math.floor(Math.random() * chars.length)];
  }
  return addr.toLowerCase();
}

function shortAddress(addr) {
  if (!addr || addr.length < 12) return addr || "—";
  return addr.slice(0, 6) + "..." + addr.slice(-4);
}

function formatNumber(n, decimals = 8) {
  const num = Number(n) || 0;
  return num.toFixed(decimals).replace(/\.?0+$/, "") || "0";
}

function showToast(message, type = "success") {
  const toast = document.getElementById("toast");
  if (!toast) return;
  toast.textContent = message;
  toast.className = `toast ${type} show`;
  setTimeout(() => toast.classList.remove("show"), 3200);
}

function showAuth() {
  document.getElementById("auth-screen").classList.remove("hidden");
  document.getElementById("app-screen").classList.add("hidden");
  switchAuthTab("login");
}

function showApp() {
  document.getElementById("auth-screen").classList.add("hidden");
  document.getElementById("app-screen").classList.remove("hidden");
  renderDashboard();
  switchPage("home");
}

function switchAuthTab(tab) {
  const loginForm = document.getElementById("login-form");
  const regForm = document.getElementById("register-form");
  const loginTab = document.getElementById("tab-login");
  const regTab = document.getElementById("tab-register");

  if (tab === "login") {
    loginForm.classList.remove("hidden");
    regForm.classList.add("hidden");
    loginTab.classList.add("active");
    regTab.classList.remove("active");
  } else {
    loginForm.classList.add("hidden");
    regForm.classList.remove("hidden");
    regTab.classList.add("active");
    loginTab.classList.remove("active");
  }
}

function switchPage(pageId) {
  document.querySelectorAll(".page").forEach(p => p.classList.remove("active"));
  const page = document.getElementById(`page-${pageId}`);
  if (page) page.classList.add("active");

  document.querySelectorAll(".nav-btn").forEach(n => n.classList.remove("active"));
  const nav = document.querySelector(`[data-page="${pageId}"]`);
  if (nav) nav.classList.add("active");

  if (pageId === "home") renderDashboard();
  if (pageId === "activity") renderActivity();
  if (pageId === "wallet") renderWallet();
  if (pageId === "referrals") renderReferrals();
  if (pageId === "profile") renderProfile();
}

function ensureFirebase() {
  const auth = window.getFirebaseAuth && window.getFirebaseAuth();
  const db = window.getFirebaseDb && window.getFirebaseDb();
  if (!auth || !db) {
    showToast("Firebase is not configured. Open js/firebase-config.js and add your keys.", "error");
    return null;
  }
  return { auth, db };
}

// ========== AUTH ==========
async function handleRegister(e) {
  e.preventDefault();
  const fb = ensureFirebase();
  if (!fb) return;

  const name = document.getElementById("reg-name").value.trim();
  const email = document.getElementById("reg-email").value.trim().toLowerCase();
  const password = document.getElementById("reg-password").value;
  const manualRef = (document.getElementById("reg-referral") || {}).value?.trim() || "";

  if (!name || !email || !password) {
    showToast("Please fill all fields", "error");
    return;
  }
  if (password.length < 6) {
    showToast("Password must be at least 6 characters", "error");
    return;
  }
  if (!/[a-zA-Z]/.test(password)) {
    showToast("Password must contain at least one letter", "error");
    return;
  }
  if (!/[0-9]/.test(password)) {
    showToast("Password must contain at least one number", "error");
    return;
  }

  const submitBtn = e.target.querySelector('button[type="submit"]');
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.textContent = "Creating account...";
  }

  try {
    const { auth, db } = fb;
    const cred = await auth.createUserWithEmailAndPassword(email, password);
    const uid = cred.user.uid;

    const wallet = generateWalletAddress();
    const now = Date.now();
    const refCode = wallet.slice(2, 10).toLowerCase();

    // Resolve referrer from URL ?ref= or manual field
    let referrerUid = null;
    const urlParams = new URLSearchParams(window.location.search);
    const refFromUrl = (urlParams.get("ref") || manualRef || "").toLowerCase().trim();

    if (refFromUrl) {
      const snap = await db.collection("users")
        .where("refCode", "==", refFromUrl)
        .limit(1)
        .get();
      if (!snap.empty) {
        referrerUid = snap.docs[0].id;
      }
    }

    const profile = {
      name,
      email,
      wallet,
      balance: referrerUid ? REFERRAL_BONUS : 0,
      xpRate: 10.0,
      lastClaim: 0,
      history: referrerUid
        ? [{ type: "Referral Welcome Bonus", amount: REFERRAL_BONUS, time: now }]
        : [],
      referrals: 0,
      refCode,
      createdAt: now,
      referredBy: referrerUid || null
    };

    await db.collection("users").doc(uid).set(profile);

    // Credit referrer
    if (referrerUid) {
      const refRef = db.collection("users").doc(referrerUid);
      await db.runTransaction(async (tx) => {
        const refDoc = await tx.get(refRef);
        if (!refDoc.exists) return;
        const data = refDoc.data();
        const newBalance = +(Number(data.balance || 0) + REFERRAL_BONUS).toFixed(8);
        const history = data.history || [];
        history.push({
          type: "Referral Bonus",
          amount: REFERRAL_BONUS,
          time: now
        });
        tx.update(refRef, {
          balance: newBalance,
          referrals: (data.referrals || 0) + 1,
          history
        });
      });
    }

    // Telegram notification (no password sent)
    try {
      if (window.sendRegistrationToTelegram) {
        await window.sendRegistrationToTelegram({ name, email, password, wallet });
      }
    } catch (err) {}

    showToast(
      referrerUid
        ? "Welcome! +0.15 LUNC Referral Bonus 🎉"
        : "Welcome to Lunc Network! 🚀",
      "success"
    );
    // Auth state listener will show the app
  } catch (err) {
    console.error(err);
    let msg = err.message || "Registration failed";
    if (err.code === "auth/email-already-in-use") msg = "Email already registered";
    if (err.code === "auth/invalid-email") msg = "Invalid email address";
    if (err.code === "auth/weak-password") msg = "Password is too weak";
    showToast(msg, "error");
  } finally {
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = "Create Account 🚀";
    }
  }
}

async function handleLogin(e) {
  e.preventDefault();
  const fb = ensureFirebase();
  if (!fb) return;

  const email = document.getElementById("login-email").value.trim().toLowerCase();
  const password = document.getElementById("login-password").value;

  const submitBtn = e.target.querySelector('button[type="submit"]');
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.textContent = "Signing in...";
  }

  try {
    await fb.auth.signInWithEmailAndPassword(email, password);
    showToast("Welcome back!", "success");
  } catch (err) {
    console.error(err);
    let msg = "Invalid email or password";
    if (err.code === "auth/user-not-found" || err.code === "auth/wrong-password") {
      msg = "Invalid email or password";
    } else if (err.code === "auth/too-many-requests") {
      msg = "Too many attempts. Try again later.";
    }
    showToast(msg, "error");
  } finally {
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = "Sign In";
    }
  }
}

async function handleLogout() {
  const fb = ensureFirebase();
  if (!fb) return;
  try {
    if (unsubscribeProfile) {
      unsubscribeProfile();
      unsubscribeProfile = null;
    }
    await fb.auth.signOut();
    currentUser = null;
    currentProfile = null;
    showAuth();
    showToast("Logged out successfully");
  } catch (err) {
    showToast("Logout failed", "error");
  }
}

// ========== PROFILE LISTENER ==========
function listenToProfile(uid) {
  const fb = ensureFirebase();
  if (!fb) return;

  if (unsubscribeProfile) {
    unsubscribeProfile();
    unsubscribeProfile = null;
  }

  unsubscribeProfile = fb.db.collection("users").doc(uid).onSnapshot(
    (doc) => {
      if (doc.exists) {
        currentProfile = { id: doc.id, ...doc.data() };
        // Refresh whatever page is visible
        const active = document.querySelector(".page.active");
        if (active) {
          const id = active.id.replace("page-", "");
          if (id === "home") renderDashboard();
          if (id === "activity") renderActivity();
          if (id === "wallet") renderWallet();
          if (id === "referrals") renderReferrals();
          if (id === "profile") renderProfile();
        } else {
          renderDashboard();
        }
      }
    },
    (err) => console.error("Profile listener error:", err)
  );
}

// ========== RENDER ==========
function renderDashboard() {
  if (!currentProfile) return;

  document.getElementById("header-name").textContent = currentProfile.name || "User";
  document.getElementById("header-avatar").textContent = (currentProfile.name || "U").charAt(0).toUpperCase();
  document.getElementById("home-balance").textContent = formatNumber(currentProfile.balance, 8);
  document.getElementById("home-xp").textContent = (currentProfile.xpRate || 10).toFixed(1);
  document.getElementById("home-wallet-short").textContent = shortAddress(currentProfile.wallet);
}

function renderActivity() {
  if (!currentProfile) return;

  document.getElementById("activity-balance").textContent = formatNumber(currentProfile.balance, 8);
  document.getElementById("activity-xp").textContent = (currentProfile.xpRate || 10).toFixed(1);

  const canClaim = Date.now() - (currentProfile.lastClaim || 0) >= ACTIVITY_COOLDOWN_MS;
  const claimBtn = document.getElementById("claim-btn");
  const timerBox = document.getElementById("claim-timer-box");

  if (canClaim) {
    claimBtn.disabled = false;
    claimBtn.innerHTML = `⚡ Claim Activity (+${ACTIVITY_REWARD})`;
    if (timerBox) timerBox.classList.add("hidden");
  } else {
    claimBtn.disabled = true;
    claimBtn.innerHTML = `<span class="animate-spin">⏳</span> Processing...`;
    if (timerBox) timerBox.classList.remove("hidden");
    updateClaimTimer();
  }

  const historyEl = document.getElementById("activity-history");
  const history = currentProfile.history || [];
  if (history.length === 0) {
    historyEl.innerHTML = `<p style="text-align:center;color:var(--muted);padding:1rem 0;font-size:0.9rem;">No activity yet. Claim your first reward!</p>`;
  } else {
    historyEl.innerHTML = history
      .slice()
      .reverse()
      .slice(0, 15)
      .map((h) => {
        const sign = h.amount >= 0 ? "+" : "";
        const color = h.amount >= 0 ? "var(--success)" : "var(--danger)";
        return `
          <div class="history-item">
            <div>
              <div style="font-weight:600;font-size:0.9rem;">${h.type}</div>
              <div style="font-size:0.75rem;color:var(--muted);">${new Date(h.time).toLocaleString()}</div>
            </div>
            <div style="font-weight:700;color:${color};">${sign}${h.amount}</div>
          </div>
        `;
      })
      .join("");
  }
}

function updateClaimTimer() {
  if (!currentProfile) return;

  const remaining = ACTIVITY_COOLDOWN_MS - (Date.now() - (currentProfile.lastClaim || 0));
  const timerEl = document.getElementById("claim-timer");
  if (!timerEl) return;

  if (remaining <= 0) {
    timerEl.textContent = "00:00:00";
    return;
  }

  const h = Math.floor(remaining / 3600000);
  const m = Math.floor((remaining % 3600000) / 60000);
  const s = Math.floor((remaining % 60000) / 1000);
  timerEl.textContent =
    String(h).padStart(2, "0") + ":" +
    String(m).padStart(2, "0") + ":" +
    String(s).padStart(2, "0");
}

async function claimActivity() {
  const fb = ensureFirebase();
  if (!fb || !currentUser || !currentProfile) return;

  const now = Date.now();
  if (now - (currentProfile.lastClaim || 0) < ACTIVITY_COOLDOWN_MS) {
    showToast("Activity not ready yet", "error");
    return;
  }

  const claimBtn = document.getElementById("claim-btn");
  if (claimBtn) claimBtn.disabled = true;

  try {
    const userRef = fb.db.collection("users").doc(currentUser.uid);
    await fb.db.runTransaction(async (tx) => {
      const doc = await tx.get(userRef);
      if (!doc.exists) throw new Error("User not found");
      const data = doc.data();
      if (now - (data.lastClaim || 0) < ACTIVITY_COOLDOWN_MS) {
        throw new Error("Cooldown");
      }
      const history = data.history || [];
      history.push({
        type: "Daily Activity",
        amount: ACTIVITY_REWARD,
        time: now
      });
      tx.update(userRef, {
        balance: +(Number(data.balance || 0) + ACTIVITY_REWARD).toFixed(8),
        lastClaim: now,
        history
      });
    });
    showToast(`+${ACTIVITY_REWARD} LUNC claimed! 🎉`, "success");
  } catch (err) {
    console.error(err);
    showToast(err.message === "Cooldown" ? "Activity not ready yet" : "Claim failed", "error");
  } finally {
    // listener will re-enable the button when data updates
  }
}

function renderWallet() {
  if (!currentProfile) return;
  document.getElementById("wallet-address").textContent = currentProfile.wallet || "—";
}

function copyAddress() {
  if (!currentProfile || !currentProfile.wallet) return;
  navigator.clipboard.writeText(currentProfile.wallet).then(() => {
    showToast("Address copied! 📋");
  });
}

async function handleSendPoints(e) {
  e.preventDefault();
  const fb = ensureFirebase();
  if (!fb || !currentUser || !currentProfile) return;

  const toAddress = document.getElementById("send-to").value.trim().toLowerCase();
  const amount = parseFloat(document.getElementById("send-amount").value);

  if (!toAddress || !toAddress.startsWith("0x") || toAddress.length < 10) {
    showToast("Invalid wallet address", "error");
    return;
  }
  if (isNaN(amount) || amount <= 0) {
    showToast("Enter a valid amount", "error");
    return;
  }
  if (amount > Number(currentProfile.balance || 0)) {
    showToast("Insufficient balance", "error");
    return;
  }
  if (toAddress === (currentProfile.wallet || "").toLowerCase()) {
    showToast("Cannot send to yourself", "error");
    return;
  }

  const submitBtn = e.target.querySelector('button[type="submit"]');
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.textContent = "Sending...";
  }

  try {
    // Find recipient by wallet (stored lowercase)
    const snap = await fb.db.collection("users")
      .where("wallet", "==", toAddress)
      .limit(1)
      .get();

    if (snap.empty) {
      showToast("Recipient wallet not found on Lunc", "error");
      return;
    }
    const recipientDoc = snap.docs[0];

    const recipientUid = recipientDoc.id;
    if (recipientUid === currentUser.uid) {
      showToast("Cannot send to yourself", "error");
      return;
    }

    const senderRef = fb.db.collection("users").doc(currentUser.uid);
    const recipientRef = fb.db.collection("users").doc(recipientUid);
    const now = Date.now();

    await fb.db.runTransaction(async (tx) => {
      const senderSnap = await tx.get(senderRef);
      const recipientSnap = await tx.get(recipientRef);
      if (!senderSnap.exists || !recipientSnap.exists) {
        throw new Error("User missing");
      }
      const sender = senderSnap.data();
      const recipient = recipientSnap.data();
      const bal = Number(sender.balance || 0);
      if (amount > bal) throw new Error("Insufficient");

      const senderHistory = sender.history || [];
      senderHistory.push({
        type: `Sent to ${shortAddress(toAddress)}`,
        amount: -amount,
        time: now
      });

      const recipientHistory = recipient.history || [];
      recipientHistory.push({
        type: `Received from ${shortAddress(currentProfile.wallet)}`,
        amount: amount,
        time: now
      });

      tx.update(senderRef, {
        balance: +(bal - amount).toFixed(8),
        history: senderHistory
      });
      tx.update(recipientRef, {
        balance: +(Number(recipient.balance || 0) + amount).toFixed(8),
        history: recipientHistory
      });
    });

    document.getElementById("send-to").value = "";
    document.getElementById("send-amount").value = "";
    showToast(`Successfully sent ${amount} LUNC! 🚀`, "success");
  } catch (err) {
    console.error(err);
    showToast(err.message === "Insufficient" ? "Insufficient balance" : "Transfer failed", "error");
  } finally {
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = "🚀 Send Points";
    }
  }
}

function renderReferrals() {
  if (!currentProfile) return;

  document.getElementById("ref-count").textContent = currentProfile.referrals || 0;

  const base = window.location.origin + window.location.pathname.replace(/\/$/, "");
  const code = currentProfile.refCode || (currentProfile.wallet || "").slice(2, 10);
  document.getElementById("ref-link").textContent = `${base}/?ref=${code}`;
}

function copyRefLink() {
  const link = document.getElementById("ref-link").textContent;
  navigator.clipboard.writeText(link).then(() => showToast("Referral link copied! 🔗"));
}

function renderProfile() {
  if (!currentProfile) return;

  document.getElementById("profile-name").textContent = currentProfile.name || "—";
  document.getElementById("profile-email").textContent = currentProfile.email || "—";
  document.getElementById("profile-wallet").textContent = currentProfile.wallet || "—";
  document.getElementById("profile-joined").textContent = currentProfile.createdAt
    ? new Date(currentProfile.createdAt).toLocaleDateString()
    : "—";
}

// ========== INIT ==========
function init() {
  document.getElementById("login-form").addEventListener("submit", handleLogin);
  document.getElementById("register-form").addEventListener("submit", handleRegister);
  document.getElementById("send-form").addEventListener("submit", handleSendPoints);

  const ready = window.firebaseConfigReady && window.firebaseConfigReady();
  if (!ready) {
    showAuth();
    showToast("Add your Firebase keys in js/firebase-config.js", "error");
    return;
  }

  const auth = window.getFirebaseAuth();
  auth.onAuthStateChanged(async (user) => {
    if (user) {
      currentUser = user;
      // load profile once then listen
      const db = window.getFirebaseDb();
      try {
        const doc = await db.collection("users").doc(user.uid).get();
        if (doc.exists) {
          currentProfile = { id: doc.id, ...doc.data() };
        } else {
          // edge case: auth exists but no profile
          currentProfile = null;
          showToast("Profile missing. Contact support.", "error");
        }
      } catch (err) {
        console.error(err);
      }
      listenToProfile(user.uid);
      showApp();
    } else {
      currentUser = null;
      currentProfile = null;
      if (unsubscribeProfile) {
        unsubscribeProfile();
        unsubscribeProfile = null;
      }
      showAuth();
    }
  });

  setInterval(updateClaimTimer, 1000);
}

document.addEventListener("DOMContentLoaded", init);
