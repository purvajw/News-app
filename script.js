// ==========================================
// 1. SUPABASE CONFIG & APP SETTINGS
// ==========================================

const SUPABASE_CONFIG = {
  url: "https://ywyoazjjqfvlrfwoanjs.supabase.co",
  anonKey: "sb_publishable_eVDadsD4kZoP7JyVGcZslg_N7IcBwME"
};

const supabaseClient = window.supabase.createClient(
  SUPABASE_CONFIG.url,
  SUPABASE_CONFIG.anonKey
);

// Supabase Edge Function URL (your GNews API key stays secret on the server)
const NEWS_FUNCTION_URL = `${SUPABASE_CONFIG.url}/functions/v1/super-task`;

const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const categoryCache = new Map(); // category -> { articles, timestamp }

const THEME_KEY = "theme";
const FOLLOWED_KEY = "followedSources";
const PAGE_SIZE = 10;

// App state
let allArticles = [];
let savedArticles = [];
let currentCategory = "all";
let currentUser = null;
let authMode = "signin";
let visibleCount = PAGE_SIZE;

// ==========================================
// 2. GRAB HTML ELEMENTS
// ==========================================

// Auth modal & top-right header controls
const authView = document.getElementById("auth-view");
const authTitle = document.getElementById("auth-title");
const authSubmitBtn = document.getElementById("auth-submit-btn");
const loginForm = document.getElementById("login-form");
const nameFieldGroup = document.getElementById("name-field-group");
const usernameInput = document.getElementById("username-input");
const emailInput = document.getElementById("email-input");
const passwordInput = document.getElementById("password-input");
const authError = document.getElementById("auth-error");

// Forgot password & Reset modal elements
const forgotPasswordBtn = document.getElementById("forgot-password-btn");
const resetView = document.getElementById("reset-view");
const resetForm = document.getElementById("reset-form");
const newPasswordInput = document.getElementById("new-password-input");
const resetSubmitBtn = document.getElementById("reset-submit-btn");
const resetMessage = document.getElementById("reset-message");
const closeResetBtn = document.getElementById("close-reset-btn");

const loggedOutControls = document.getElementById("logged-out-controls");
const loggedInControls = document.getElementById("logged-in-controls");
const openRegisterBtn = document.getElementById("open-register-btn");
const openSigninBtn = document.getElementById("open-signin-btn");
const closeAuthBtn = document.getElementById("close-auth-btn");
const welcomeText = document.getElementById("welcome-text");
const logoutBtn = document.getElementById("logout-btn");

// News feed controls
const newsContainer = document.getElementById("news-container");
const categoryButtons = document.querySelectorAll(".cat-btn[data-category]");
const sourceButtons = document.querySelectorAll(".source-btn");
const searchInput = document.getElementById("search-input");
const themeToggle = document.getElementById("theme-toggle");
const savedTabBtn = document.querySelector('[data-category="saved"]');
const loadMoreBtn = document.getElementById("load-more-btn");

// ==========================================
// 3. SAFE LOCALSTORAGE HELPERS
// ==========================================

function readStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeStorage(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota or privacy-mode errors
  }
}

// ==========================================
// 4. DARK MODE
// ==========================================

if (themeToggle) {
  const savedTheme = readStorage(THEME_KEY, "light");
  if (savedTheme === "dark") {
    document.body.classList.add("dark");
    themeToggle.textContent = "Light Mode";
  }

  themeToggle.addEventListener("click", () => {
    const isDark = document.body.classList.toggle("dark");
    themeToggle.textContent = isDark ? "Light Mode" : "Dark Mode";
    writeStorage(THEME_KEY, isDark ? "dark" : "light");
  });
}



// ==========================================
// 5. DYNAMIC FOLLOW / UNFOLLOW SOURCES
// ==========================================

const sourceFiltersContainer = document.getElementById("source-filters");
let followedSources = readStorage(FOLLOWED_KEY, []);
if (!Array.isArray(followedSources)) {
  followedSources = [];
}

function renderSourceButtons() {
  if (!sourceFiltersContainer) return;
  sourceFiltersContainer.textContent = "";

  // Collect unique source names from the loaded articles
  const availableSources = [...new Set(allArticles.map((a) => a.source))].sort();

  if (availableSources.length === 0) return;

  const label = document.createElement("span");
  label.textContent = "Follow: ";
  label.style.marginRight = "6px";
  sourceFiltersContainer.appendChild(label);

  availableSources.forEach((source) => {
    const btn = document.createElement("button");
    btn.className = followedSources.includes(source) ? "source-btn active" : "source-btn";
    btn.textContent = source;
    btn.addEventListener("click", () => {
      if (followedSources.includes(source)) {
        followedSources = followedSources.filter((s) => s !== source);
      } else {
        followedSources.push(source);
      }
      writeStorage(FOLLOWED_KEY, followedSources);
      renderSourceButtons();
      visibleCount = PAGE_SIZE;
      displayNews(currentCategory);
    });
    sourceFiltersContainer.appendChild(btn);
  });
}









// ==========================================
// 6. SUPABASE AUTH (REGISTER, SIGN IN, RESET, LOG OUT)
// ==========================================

function openAuthModal(mode) {
  authMode = mode;
  const isRegister = mode === "register";

  if (authTitle) authTitle.textContent = isRegister ? "Register" : "Sign In";
  if (authSubmitBtn) authSubmitBtn.textContent = isRegister ? "Create Account" : "Sign In";
  if (nameFieldGroup) nameFieldGroup.classList.toggle("hidden", !isRegister);
  if (usernameInput) usernameInput.required = isRegister;
  if (forgotPasswordBtn) forgotPasswordBtn.classList.toggle("hidden", isRegister);
  if (authError) {
    authError.classList.remove("reset-success");
    authError.textContent = "";
  }
  if (authView) authView.classList.remove("hidden");
}

if (openRegisterBtn) {
  openRegisterBtn.addEventListener("click", () => openAuthModal("register"));
}

if (openSigninBtn) {
  openSigninBtn.addEventListener("click", () => openAuthModal("signin"));
}

if (closeAuthBtn) {
  closeAuthBtn.addEventListener("click", () => {
    if (authView) authView.classList.add("hidden");
  });
}

function updateAuthUI(user) {
  currentUser = user;
  if (authView) authView.classList.add("hidden");

  if (user) {
    const displayName = user.user_metadata?.full_name || user.email;
    if (loggedOutControls) loggedOutControls.classList.add("hidden");
    if (loggedInControls) loggedInControls.classList.remove("hidden");
    if (welcomeText) welcomeText.textContent = displayName;
    loadSavedArticles();
  } else {
    if (loggedOutControls) loggedOutControls.classList.remove("hidden");
    if (loggedInControls) loggedInControls.classList.add("hidden");
    if (welcomeText) welcomeText.textContent = "";

    savedArticles = [];
    updateSavedCount();

    // If user logs out while on the Saved tab, send them back to All
    if (currentCategory === "saved") {
      currentCategory = "all";
      categoryButtons.forEach((btn) => {
        btn.classList.toggle("active", btn.getAttribute("data-category") === "all");
      });
    }
    displayNews(currentCategory);
  }
}

if (loginForm) {
  loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (authError) {
      authError.classList.remove("reset-success");
      authError.textContent = "";
    }

    const name = usernameInput.value.trim();
    const email = emailInput.value.trim();
    const password = passwordInput.value;

    if (authMode === "register" && !name) {
      authError.textContent = "Please enter your name.";
      return;
    }

    if (password.length < 8) {
      authError.textContent = "Password must be at least 8 characters.";
      return;
    }

    authSubmitBtn.disabled = true;

    try {
      if (authMode === "register") {
        const { data, error } = await supabaseClient.auth.signUp({
          email,
          password,
          options: { data: { full_name: name } }
        });

        if (error) {
          authError.textContent = error.message;
          return;
        }

        if (!data.session) {
          authError.classList.add("reset-success");
          authError.textContent =
            "Account created! Please check your email to confirm, then sign in.";
          return;
        }

        loginForm.reset();
        updateAuthUI(data.user);
      } else {
        const { data, error } = await supabaseClient.auth.signInWithPassword({
          email,
          password
        });

        if (error) {
          authError.textContent = "Invalid email or password. Please try again.";
          return;
        }

        loginForm.reset();
        updateAuthUI(data.user);
      }
    } finally {
      authSubmitBtn.disabled = false;
    }
  });
}

// Send Supabase password reset email
if (forgotPasswordBtn) {
  forgotPasswordBtn.addEventListener("click", async () => {
    const email = emailInput.value.trim();
    if (!email) {
      authError.classList.remove("reset-success");
      authError.textContent =
        "Enter your email address above first, then click Forgot password?.";
      return;
    }

    forgotPasswordBtn.disabled = true;
    try {
      const redirectTo = window.location.origin + window.location.pathname;
      const { error } = await supabaseClient.auth.resetPasswordForEmail(email, {
        redirectTo
      });

      if (error) {
        authError.classList.remove("reset-success");
        authError.textContent = error.message;
      } else {
        authError.classList.add("reset-success");
        authError.textContent = "Password reset link sent! Check your email inbox.";
      }
    } finally {
      forgotPasswordBtn.disabled = false;
    }
  });
}

// Listen for password recovery links and sign-in events
supabaseClient.auth.onAuthStateChange((event, session) => {
  if (event === "PASSWORD_RECOVERY") {
    if (authView) authView.classList.add("hidden");
    if (resetMessage) {
      resetMessage.classList.remove("reset-success");
      resetMessage.textContent = "";
    }
    if (resetView) resetView.classList.remove("hidden");
  } else if (event === "SIGNED_IN" && session?.user) {
    updateAuthUI(session.user);
  }
});

// Handle setting a new password from the recovery modal
if (resetForm) {
  resetForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    resetMessage.classList.remove("reset-success");
    resetMessage.textContent = "";

    const newPassword = newPasswordInput.value;
    if (newPassword.length < 8) {
      resetMessage.textContent = "Password must be at least 8 characters.";
      return;
    }

    resetSubmitBtn.disabled = true;
    try {
      const { error } = await supabaseClient.auth.updateUser({
        password: newPassword
      });

      if (error) {
        resetMessage.textContent = error.message;
      } else {
        resetMessage.classList.add("reset-success");
        resetMessage.textContent = "Password updated! You are now signed in.";
        resetForm.reset();
      }
    } finally {
      resetSubmitBtn.disabled = false;
    }
  });
}

if (closeResetBtn) {
  closeResetBtn.addEventListener("click", () => {
    if (resetView) resetView.classList.add("hidden");
  });
}

if (logoutBtn) {
  logoutBtn.addEventListener("click", async () => {
    await supabaseClient.auth.signOut();
    updateAuthUI(null);
  });
}

async function initAuth() {
  const { data } = await supabaseClient.auth.getSession();
  updateAuthUI(data.session?.user || null);
}

// ==========================================
// 7. SUPABASE SAVED ARTICLES (PER USER)
// ==========================================

function updateSavedCount() {
  if (!savedTabBtn) return;
  const count = savedArticles.length;
  savedTabBtn.textContent = count > 0 ? `Saved (${count})` : "Saved";
}

function isArticleSaved(url) {
  return Boolean(url) && savedArticles.some((item) => item.url === url);
}

async function loadSavedArticles() {
  if (!currentUser) {
    savedArticles = [];
    updateSavedCount();
    displayNews(currentCategory);
    return;
  }

  const { data, error } = await supabaseClient
    .from("saved_articles")
    .select("title, source, category, url, image")
    .eq("user_id", currentUser.id)
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Failed to load saved articles:", error.message);
    return;
  }

  savedArticles = data || [];
  updateSavedCount();
  displayNews(currentCategory);
}

async function toggleBookmark(article, buttonEl) {
  if (!article.url) return;

  // Ask logged-out users to sign in first
  if (!currentUser) {
    openAuthModal("signin");
    if (authError) authError.textContent = "Please sign in to save articles.";
    return;
  }

  // Disable button while request runs to prevent double-click duplicates
  if (buttonEl) buttonEl.disabled = true;

  try {
    if (isArticleSaved(article.url)) {
      const { error } = await supabaseClient
        .from("saved_articles")
        .delete()
        .eq("user_id", currentUser.id)
        .eq("url", article.url);

      if (error) {
        alert("Could not remove bookmark. Please try again.");
        console.error("Failed to remove bookmark:", error.message);
        return;
      }

      savedArticles = savedArticles.filter((item) => item.url !== article.url);
    } else {
      const newRow = {
        user_id: currentUser.id,
        title: article.title,
        source: article.source,
        category: article.category,
        url: article.url,
        image: article.image || null
      };

      const { error } = await supabaseClient
        .from("saved_articles")
        .insert(newRow);

      if (error) {
        alert("Could not save bookmark. Please try again.");
        console.error("Failed to save bookmark:", error.message);
        return;
      }

      savedArticles.unshift(newRow);
    }

    updateSavedCount();
    displayNews(currentCategory);
  } finally {
    if (buttonEl) buttonEl.disabled = false;
  }
}

// ==========================================
// 8. HELPERS & FETCHING GNEWS VIA EDGE FUNCTION
// ==========================================

function getSafeUrl(url) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:"
      ? parsed.href
      : null;
  } catch {
    return null;
  }
}

function formatTimeAgo(dateString) {
  if (!dateString) return "";
  const published = new Date(dateString);
  if (Number.isNaN(published.getTime())) return "";

  const seconds = Math.floor((Date.now() - published.getTime()) / 1000);
  if (seconds < 60) return "Just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

function showMessage(text, isError = false, showRetry = false) {
  newsContainer.textContent = "";

  const box = document.createElement("div");
  box.className = isError ? "status-message error" : "status-message";

  const paragraph = document.createElement("p");
  paragraph.textContent = text;
  box.appendChild(paragraph);

  if (showRetry) {
    const retryBtn = document.createElement("button");
    retryBtn.id = "retry-btn";
    retryBtn.className = "cat-btn";
    retryBtn.style.marginTop = "12px";
    retryBtn.textContent = "Retry";
    retryBtn.addEventListener("click", () => loadNews(currentCategory));
    box.appendChild(retryBtn);
  }

  newsContainer.appendChild(box);
}

async function fetchCategoryFeed(category) {
  const cached = categoryCache.get(category);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
    return cached.articles;
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 8000);

  try {
    const apiCategory = category === "all" || category === "following" ? "general" : category;
    const response = await fetch(
      `${NEWS_FUNCTION_URL}?category=${encodeURIComponent(apiCategory)}`,
      {
        headers: {
          apikey: SUPABASE_CONFIG.anonKey,
          Authorization: `Bearer ${SUPABASE_CONFIG.anonKey}`
        },
        signal: controller.signal
      }
    );

    if (response.status === 429) {
      const limitError = new Error("Daily news limit reached. Please try again tomorrow.");
      limitError.code = "RATE_LIMIT";
      throw limitError;
    }

    if (!response.ok) {
      throw new Error(`HTTP error ${response.status}`);
    }

    const data = await response.json();
    if (!Array.isArray(data.articles)) {
      throw new Error("Invalid news response.");
    }

    const articles = data.articles.map((item) => ({
      title: item.title || "Untitled article",
      source: item.source || "GNews",
      category: category === "all" || category === "following" ? item.category || "general" : category,
      url: getSafeUrl(item.url),
      image: getSafeUrl(item.image),
      publishedAt: item.publishedAt || null
    }));

    categoryCache.set(category, {
      articles,
      timestamp: Date.now()
    });

    return articles;
  } finally {
    clearTimeout(timeoutId);
  }
}

function deduplicateArticles(articles) {
  const seenUrls = new Set();
  return articles.filter((article) => {
    if (!article.url) return true;
    if (seenUrls.has(article.url)) return false;
    seenUrls.add(article.url);
    return true;
  });
}

async function loadNews(selectedCategory = currentCategory) {
  // Saved tab uses Supabase bookmarks, no API call needed
  if (selectedCategory === "saved") {
    renderSourceButtons();
    displayNews(selectedCategory);
    return;
  }

  showMessage("Loading latest news headlines...");

  try {
    const articles = await fetchCategoryFeed(selectedCategory);
    allArticles = deduplicateArticles(articles);

    if (allArticles.length === 0) {
      showMessage("The news feed is currently empty. Please try again later.", false, true);
      return;
    }

    displayNews(selectedCategory);
  } catch (err) {
    if (!navigator.onLine) {
      showMessage(
        "You appear to be offline. Check your connection and try again.",
        true,
        true
      );
    } else if (err.code === "RATE_LIMIT") {
      showMessage(
        "Daily news limit reached. Please try again tomorrow.",
        true,
        true
      );
    } else {
      showMessage("Could not load news right now. Please try again.", true, true);
    }
  }
}

// ==========================================
// 9. DISPLAYING HEADLINES & LOAD MORE
// ==========================================

function displayNews(selectedCategory) {
  newsContainer.textContent = "";
  const keyword = searchInput ? searchInput.value.trim().toLowerCase() : "";

  const sourceList = selectedCategory === "saved" ? savedArticles : allArticles;

  const filteredArticles = sourceList.filter((article) => {
    const isFollowed = followedSources.includes(article.source);
    const matchesCategory =
      selectedCategory === "all" ||
      selectedCategory === "saved" ||
      (selectedCategory === "following" && isFollowed) ||
      article.category === selectedCategory;
    const matchesKeyword = article.title.toLowerCase().includes(keyword);
    return matchesCategory && matchesKeyword;
  });

  if (filteredArticles.length === 0) {
    if (loadMoreBtn) loadMoreBtn.classList.add("hidden");

    if (selectedCategory === "following" && followedSources.length === 0) {
      showMessage("You are not following any newspapers. Click a source above to follow.");
    } else if (selectedCategory === "saved" && !currentUser) {
      showMessage("Please sign in to view your saved articles.");
    } else if (selectedCategory === "saved" && !keyword) {
      showMessage('No saved articles yet. Click "Save" on any headline to bookmark it.');
    } else if (keyword) {
      showMessage(`No headlines match "${keyword}".`);
    } else {
      showMessage("No headlines available in this category right now.");
    }
    return;
  }

  const articlesToShow = filteredArticles.slice(0, visibleCount);

  if (loadMoreBtn) {
    const hasMore = filteredArticles.length > visibleCount;
    loadMoreBtn.classList.toggle("hidden", !hasMore);
  }

  articlesToShow.forEach((article) => {
    const card = document.createElement("article");
    card.className = "news-card";

    if (article.image) {
      const img = document.createElement("img");
      img.src = article.image;
      img.alt = "";
      img.className = "news-thumb";
      img.addEventListener("error", () => img.remove());
      card.appendChild(img);
    }

    const meta = document.createElement("div");
    meta.className = "news-meta";

    const sourceSpan = document.createElement("span");
    sourceSpan.className = "news-source";
    sourceSpan.textContent = article.source;

    const categorySpan = document.createElement("span");
    categorySpan.textContent = article.category;

    meta.appendChild(sourceSpan);
    meta.appendChild(categorySpan);

    const timeAgoText = formatTimeAgo(article.publishedAt);
    if (timeAgoText) {
      const timeSpan = document.createElement("span");
      timeSpan.className = "news-time";
      timeSpan.textContent = timeAgoText;
      meta.appendChild(timeSpan);
    }

    card.appendChild(meta);

    const heading = document.createElement("h2");
    heading.textContent = article.title;
    card.appendChild(heading);

    const actions = document.createElement("div");
    actions.className = "card-actions";

    if (article.url) {
      const link = document.createElement("a");
      link.href = article.url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.className = "read-more";
      link.textContent = "Read more →";
      actions.appendChild(link);

      const saved = isArticleSaved(article.url);
      const bookmarkBtn = document.createElement("button");
      bookmarkBtn.className = saved ? "bookmark-btn saved" : "bookmark-btn";
      bookmarkBtn.textContent = saved ? "Saved" : "Save";
      bookmarkBtn.addEventListener("click", () => toggleBookmark(article, bookmarkBtn));
      actions.appendChild(bookmarkBtn);
    } else {
      const unavailable = document.createElement("span");
      unavailable.className = "read-more";
      unavailable.style.color = "#888";
      unavailable.textContent = "Link unavailable";
      actions.appendChild(unavailable);
    }

    card.appendChild(actions);
    newsContainer.appendChild(card);
  });
}

// ==========================================
// 10. EVENT LISTENERS, STARTUP & PWA SERVICE WORKER
// ==========================================

categoryButtons.forEach((button) => {
  button.addEventListener("click", () => {
    categoryButtons.forEach((btn) => btn.classList.remove("active"));
    button.classList.add("active");
    currentCategory = button.getAttribute("data-category");
    visibleCount = PAGE_SIZE;
    loadNews(currentCategory);
  });
});

if (searchInput) {
  searchInput.addEventListener("input", () => {
    visibleCount = PAGE_SIZE;
    displayNews(currentCategory);
  });
}

if (loadMoreBtn) {
  loadMoreBtn.addEventListener("click", () => {
    visibleCount += PAGE_SIZE;
    displayNews(currentCategory);
  });
}

// Start the app
initAuth();
updateSavedCount();
loadNews();

// Register service worker for PWA installability
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch((err) => {
      console.warn("Service worker registration failed:", err);
    });
  });
}
