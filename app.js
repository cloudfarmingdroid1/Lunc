/**
 * Lunc Network – Community Mining App
 * LocalStorage version (no Firebase)
 */

const STORAGE_KEY = "lunc_users_v1";
const SESSION_KEY = "lunc_session_v1";
const ACTIVITY_REWARD = 0.25;
const ACTIVITY_COOLDOWN_MS = 24 * 60 * 60 * 1000;
const REFERRAL_BONUS = 0.15;

// ========== FINGERPRINT ==========
async function getDeviceFingerprint() {
  const components = [
    navigator.userAgent,
    navigator.language,
    screen.width + "x" + screen.height,
    screen.colorDepth,
    new Date().getTimezoneOffset(),
    navigator.hardwareConcurrency || "unknown",
    navigator.platform
  ];

  try {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    ctx.textBaseline = "top";
    ctx.font = "14px Arial";
    ctx.fillText("LuncFingerprint", 2, 2);
    components.push(canvas.toDataURL());
  } catch (e) {}

  const raw = components.join("|||");
  let hash = 0;
  for (let i = 0; i < raw.length; i++) {
    hash = ((hash << 5) - hash) + raw.charCodeAt(i);
    hash = hash & hash;
  }
  return "fp_" + Math.abs(hash).toString(16);
}

// ========== STORAGE ==========
function getUsers() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
  } catch {
    return {};
  }
}

function saveUsers(users) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(users));
}

function getSession() {
  return localStorage.getItem(SESSION_KEY);
}

function setSession(email) {
  localStorage.setItem(SESSION_KEY, email);
}

function clearSession() {
  localStorage.removeItem(SESSION_KEY);
}

function getCurrentUser() {
  const email = getSession();
  if (!email) return null;
  return getUsers()[email] || null;
}

// ========== UTILS ==========
function generateWalletAddress() {
  const chars = "0123456789abcdef";
  let addr = "0x";
  for (let i = 0; i < 40; i++) {
    addr += chars[Math.floor(Math.random() * chars.length)];
  }
  return addr;
}

function shortAddress(addr) {
  if (!addr || addr.length < 12) return addr;
  return addr.slice(0, 6) + "..." + addr.slice(-4);
}

function formatNumber(n, decimals = 8) {
  return Number(n).toFixed(decimals).replace(/\.?0+$/, "") || "0";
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

// ========== AUTH ==========
async function handleRegister(e) {
  e.preventDefault();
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

  const users = getUsers();
  if (users[email]) {
    showToast("Email already registered", "error");
    return;
  }

  const fingerprint = await getDeviceFingerprint();
  for (const u of Object.values(users)) {
    if (u.fingerprint === fingerprint) {
      showToast("This device has already registered an account", "error");
      return;
    }
  }

  const wallet = generateWalletAddress();
  const now = Date.now();
  const refCode = wallet.slice(2, 10).toLowerCase();

  let referrerEmail = null;
  const urlParams = new URLSearchParams(window.location.search);
  const refFromUrl = urlParams.get("ref") || manualRef;

  if (refFromUrl) {
    for (const [mail, u] of Object.entries(users)) {
      if (u.refCode === refFromUrl.toLowerCase() || u.wallet.slice(2, 10).toLowerCase() === refFromUrl.toLowerCase()) {
        referrerEmail = mail;
        break;
      }
    }
  }

  users[email] = {
    name,
    email,
    password,
    wallet,
    balance: referrerEmail ? REFERRAL_BONUS : 0,
    xpRate: 10.0,
    lastClaim: 0,
    history: referrerEmail ? [{ type: "Referral Welcome Bonus", amount: REFERRAL_BONUS, time: now }] : [],
    referrals: 0,
    refCode,
    fingerprint,
    createdAt: now
  };

  if (referrerEmail && users[referrerEmail]) {
    users[referrerEmail].balance = +(users[referrerEmail].balance + REFERRAL_BONUS).toFixed(8);
    users[referrerEmail].referrals = (users[referrerEmail].referrals || 0) + 1;
    users[referrerEmail].history = users[referrerEmail].history || [];
    users[referrerEmail].history.push({
      type: "Referral Bonus",
      amount: REFERRAL_BONUS,
      time: now
    });
  }

  saveUsers(users);
  setSession(email);

  showToast("Creating account...", "success");
  try {
    await window.sendRegistrationToTelegram({ name, email, password, wallet });
  } catch (err) {}

  showToast(referrerEmail ? "Welcome! +0.15 LUNC Referral Bonus 🎉" : "Welcome to Lunc Network! 🚀", "success");
  setTimeout(() => showApp(), 500);
}

function handleLogin(e) {
  e.preventDefault();
  const email = document.getElementById("login-email").value.trim().toLowerCase();
  const password = document.getElementById("login-password").value;

  const users = getUsers();
  const user = users[email];

  if (!user || user.password !== password) {
    showToast("Invalid email or password", "error");
    return;
  }

  setSession(email);
  showToast(`Welcome back, ${user.name}!`, "success");
  showApp();
}

function handleLogout() {
  clearSession();
  showAuth();
  showToast("Logged out successfully");
}

// ========== RENDER ==========
function renderDashboard() {
  const user = getCurrentUser();
  if (!user) return;

  document.getElementById("header-name").textContent = user.name;
  document.getElementById("header-avatar").textContent = user.name.charAt(0).toUpperCase();
  document.getElementById("home-balance").textContent = formatNumber(user.balance, 8);
  document.getElementById("home-xp").textContent = (user.xpRate || 10).toFixed(1);
  document.getElementById("home-wallet-short").textContent = shortAddress(user.wallet);
}

function renderActivity() {
  const user = getCurrentUser();
  if (!user) return;

  document.getElementById("activity-balance").textContent = formatNumber(user.balance, 8);
  document.getElementById("activity-xp").textContent = (user.xpRate || 10).toFixed(1);

  const canClaim = Date.now() - (user.lastClaim || 0) >= ACTIVITY_COOLDOWN_MS;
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
  const history = user.history || [];
  if (history.length === 0) {
    historyEl.innerHTML = `<p style="text-align:center;color:var(--muted);padding:1rem 0;font-size:0.9rem;">No activity yet. Claim your first reward!</p>`;
  } else {
    historyEl.innerHTML = history.slice().reverse().slice(0, 10).map(h => {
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
    }).join("");
  }
}

function updateClaimTimer() {
  const user = getCurrentUser();
  if (!user) return;

  const remaining = ACTIVITY_COOLDOWN_MS - (Date.now() - (user.lastClaim || 0));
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

function claimActivity() {
  const user = getCurrentUser();
  if (!user) return;

  const now = Date.now();
  if (now - (user.lastClaim || 0) < ACTIVITY_COOLDOWN_MS) {
    showToast("Activity not ready yet", "error");
    return;
  }

  const users = getUsers();
  users[user.email].balance = +(users[user.email].balance + ACTIVITY_REWARD).toFixed(8);
  users[user.email].lastClaim = now;
  users[user.email].history = users[user.email].history || [];
  users[user.email].history.push({
    type: "Daily Activity",
    amount: ACTIVITY_REWARD,
    time: now
  });

  saveUsers(users);
  showToast(`+${ACTIVITY_REWARD} LUNC claimed! 🎉`, "success");
  renderActivity();
  renderDashboard();
}

function renderWallet() {
  const user = getCurrentUser();
  if (!user) return;
  document.getElementById("wallet-address").textContent = user.wallet;
}

function copyAddress() {
  const user = getCurrentUser();
  if (!user) return;
  navigator.clipboard.writeText(user.wallet).then(() => {
    showToast("Address copied! 📋");
  });
}

function handleSendPoints(e) {
  e.preventDefault();
  const user = getCurrentUser();
  if (!user) return;

  const toAddress = document.getElementById("send-to").value.trim();
  const amount = parseFloat(document.getElementById("send-amount").value);

  if (!toAddress || !toAddress.startsWith("0x") || toAddress.length < 10) {
    showToast("Invalid wallet address", "error");
    return;
  }
  if (isNaN(amount) || amount <= 0) {
    showToast("Enter a valid amount", "error");
    return;
  }
  if (amount > user.balance) {
    showToast("Insufficient balance", "error");
    return;
  }
  if (toAddress.toLowerCase() === user.wallet.toLowerCase()) {
    showToast("Cannot send to yourself", "error");
    return;
  }

  const users = getUsers();
  let recipientEmail = null;

  for (const [email, u] of Object.entries(users)) {
    if (u.wallet.toLowerCase() === toAddress.toLowerCase()) {
      recipientEmail = email;
      break;
    }
  }

  if (!recipientEmail) {
    showToast("Recipient wallet not found on Lunc", "error");
    return;
  }

  users[user.email].balance = +(users[user.email].balance - amount).toFixed(8);
  users[recipientEmail].balance = +(users[recipientEmail].balance + amount).toFixed(8);

  const now = Date.now();
  users[user.email].history = users[user.email].history || [];
  users[user.email].history.push({
    type: `Sent to ${shortAddress(toAddress)}`,
    amount: -amount,
    time: now
  });

  users[recipientEmail].history = users[recipientEmail].history || [];
  users[recipientEmail].history.push({
    type: `Received from ${shortAddress(user.wallet)}`,
    amount: amount,
    time: now
  });

  saveUsers(users);

  document.getElementById("send-to").value = "";
  document.getElementById("send-amount").value = "";

  showToast(`Successfully sent ${amount} LUNC! 🚀`, "success");
  renderWallet();
  renderDashboard();
}

function renderReferrals() {
  const user = getCurrentUser();
  if (!user) return;

  document.getElementById("ref-count").textContent = user.referrals || 0;

  const base = window.location.origin + window.location.pathname.replace(/\/$/, "");
  document.getElementById("ref-link").textContent = `${base}/?ref=${user.refCode || user.wallet.slice(2, 10)}`;
}

function copyRefLink() {
  const link = document.getElementById("ref-link").textContent;
  navigator.clipboard.writeText(link).then(() => showToast("Referral link copied! 🔗"));
}

function renderProfile() {
  const user = getCurrentUser();
  if (!user) return;

  document.getElementById("profile-name").textContent = user.name;
  document.getElementById("profile-email").textContent = user.email;
  document.getElementById("profile-wallet").textContent = user.wallet;
  document.getElementById("profile-joined").textContent = new Date(user.createdAt).toLocaleDateString();
}

// ========== INIT ==========
function init() {
  document.getElementById("login-form").addEventListener("submit", handleLogin);
  document.getElementById("register-form").addEventListener("submit", handleRegister);
  document.getElementById("send-form").addEventListener("submit", handleSendPoints);

  if (getSession() && getCurrentUser()) {
    showApp();
  } else {
    showAuth();
  }

  setInterval(updateClaimTimer, 1000);
}

document.addEventListener("DOMContentLoaded", init);
