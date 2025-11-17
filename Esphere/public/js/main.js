// public/js/main.js
// Auth & UI helper for EstateSphere frontend

const API_BASE = ""; // empty means same origin; your backend is at http://localhost:5000
// If necessary use: const API_BASE = "http://localhost:5000";

function getToken() {
  return localStorage.getItem("authToken");
}
function getUserName() {
  return localStorage.getItem("loggedUser");
}
function setAuth(user, token) {
  localStorage.setItem("authToken", token);
  localStorage.setItem("loggedUser", user);
  initAuthUI();
}
function clearAuth() {
  localStorage.removeItem("authToken");
  localStorage.removeItem("loggedUser");
  initAuthUI();
}

// Add Authorization header if token exists
function authHeaders() {
  const token = getToken();
  const headers = { "Content-Type": "application/json" };
  if (token) headers["Authorization"] = "Bearer " + token;
  return headers;
}

// Initialize navbar / auth UI elements
function initAuthUI() {
  const user = getUserName();
  const authButtons = document.getElementById && document.getElementById("authButtons");
  const welcomeUser = document.getElementById && document.getElementById("welcomeUser");
  const usernameDisplay = document.getElementById && document.getElementById("usernameDisplay");

  if (authButtons && welcomeUser && usernameDisplay) {
    if (user) {
      authButtons.classList.add("d-none");
      welcomeUser.classList.remove("d-none");
      usernameDisplay.textContent = "Welcome, " + user;
    } else {
      authButtons.classList.remove("d-none");
      welcomeUser.classList.add("d-none");
      usernameDisplay.textContent = "";
    }
  }
}

// Require auth on protected pages. If not authenticated, redirect to login.
function requireAuth(redirectTo = "login.html") {
  if (!getToken()) {
    // If on the page already, redirect
    window.location.href = redirectTo;
    return false;
  }
  return true;
}

// Logout handler (attach to logout button)
function hookLogoutBtn() {
  const logoutBtn = document.getElementById && document.getElementById("logoutBtn");
  if (logoutBtn) {
    logoutBtn.addEventListener("click", () => {
      clearAuth();
      alert("You have logged out!");
      window.location.href = "index.html";
    });
  }
}

// Try to fetch properties from backend. If fails, call fallbackRenderer
async function loadProperties(rendererCallback) {
  try {
    const res = await fetch((API_BASE || "") + "/properties", { headers: authHeaders() });
    if (!res.ok) throw new Error("No API or non-200");
    const data = await res.json();
    if (Array.isArray(data)) {
      rendererCallback(data);
      return;
    }
    if (data.properties && Array.isArray(data.properties)) {
      rendererCallback(data.properties);
      return;
    }
    throw new Error("Unexpected payload");
  } catch (err) {
    // backend might not have /properties - fallback to built-in sample data
    console.warn("Could not fetch properties from backend:", err.message);
    rendererCallback(null); // caller will handle fallback
  }
}

// Submit property listing to backend (sellers.html)
async function submitProperty(formData) {
  try {
    const res = await fetch((API_BASE || "") + "/properties", {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify(formData),
    });
    if (!res.ok) {
      const txt = await res.text();
      throw new Error(txt || "Server error");
    }
    const data = await res.json();
    return { success: true, data };
  } catch (err) {
    return { success: false, error: err.message || "Network error" };
  }
}

document.addEventListener("DOMContentLoaded", () => {
  initAuthUI();
  hookLogoutBtn();
});
