// ==========================================
// 1. SETTINGS & DATA
// ==========================================

// BBC News RSS feed URLs (one for each category button)
const rssFeeds = [
  { source: "BBC", category: "technology", url: "https://feeds.bbci.co.uk/news/technology/rss.xml" },
  { source: "BBC", category: "business", url: "https://feeds.bbci.co.uk/news/business/rss.xml" },
  { source: "BBC", category: "sports", url: "https://feeds.bbci.co.uk/sport/rss.xml" },
  { source: "The Hindu", category: "technology", url: "https://www.thehindu.com/sci-tech/technology/feeder/default.rss" },
  { source: "The Hindu", category: "business", url: "https://www.thehindu.com/business/feeder/default.rss" },
  { source: "The Hindu", category: "sports", url: "https://www.thehindu.com/sport/feeder/default.rss" },
  { source: "Times of India", category: "technology", url: "https://timesofindia.indiatimes.com/rssfeeds/66949542.cms" },
  { source: "Times of India", category: "business", url: "https://timesofindia.indiatimes.com/rssfeeds/1898055.cms" },
  { source: "Times of India", category: "sports", url: "https://timesofindia.indiatimes.com/rssfeeds/4719148.cms" }
];


// Free API that converts RSS XML into easy-to-read JSON
const RSS2JSON_URL = "https://api.rss2json.com/v1/api.json?rss_url=";

// Names ("keys") we use when saving data in the browser's localStorage
const BOOKMARKS_KEY = "bookmarkedNews";
const THEME_KEY = "theme";
const USER_KEY = "newsAppUser";

// Store downloaded headlines here so filtering and searching stay fast
let allArticles = [];
let currentCategory = "all";

const loadMoreBtn = document.getElementById("load-more-btn");
const PAGE_SIZE = 10;
let visibleCount = PAGE_SIZE;

// Clicking "Load more" adds 10 more headlines to the visible limit
if (loadMoreBtn) {
  loadMoreBtn.addEventListener("click", () => {
    visibleCount += PAGE_SIZE;
    displayNews(currentCategory);
  });
}


// ==========================================
// 2. GRAB HTML ELEMENTS
// ==========================================

// Sign-in screen elements
const authView = document.getElementById("auth-view");
const appView = document.getElementById("app-view");
const loginForm = document.getElementById("login-form");
const usernameInput = document.getElementById("username-input");
const passwordInput = document.getElementById("password-input");
const authError = document.getElementById("auth-error");
const welcomeText = document.getElementById("welcome-text");
const logoutBtn = document.getElementById("logout-btn");

// News app elements
const newsContainer = document.getElementById("news-container");
const categoryButtons = document.querySelectorAll(".cat-btn");
const searchInput = document.getElementById("search-input");
const themeToggle = document.getElementById("theme-toggle");
const savedTabBtn = document.querySelector('[data-category="saved"]');

// ==========================================
// 3. SAFE LOCALSTORAGE HELPERS
// ==========================================

// Read data from localStorage without crashing if data is corrupted
function readStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

// Save data to localStorage safely (converted to a text string with JSON.stringify)
function writeStorage(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore errors in strict privacy mode or if storage is full
  }
}

const FOLLOWED_KEY = "followedSources";
const sourceButtons = document.querySelectorAll(".source-btn");

// Default: follow all 3 newspapers on first visit
let followedSources = readStorage(FOLLOWED_KEY, ["BBC", "The Hindu", "Times of India"]);
if (!Array.isArray(followedSources)) {
  followedSources = ["BBC", "The Hindu", "Times of India"];
}

// Keep button highlights in sync with followedSources
function updateSourceButtons() {
  sourceButtons.forEach((btn) => {
    const source = btn.getAttribute("data-source");
    btn.classList.toggle("active", followedSources.includes(source));
  });
}

// Follow or unfollow when a newspaper button is clicked
sourceButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    const source = btn.getAttribute("data-source");
    if (followedSources.includes(source)) {
      followedSources = followedSources.filter((s) => s !== source);
    } else {
      followedSources.push(source);
    }
    writeStorage(FOLLOWED_KEY, followedSources);
    updateSourceButtons();
    displayNews(currentCategory);
  });
});

// Sync buttons when the page loads
updateSourceButtons();


// ==========================================
// 4. BOOKMARKS (SAVED ARTICLES)
// ==========================================

// Load saved article objects from localStorage (or start with an empty list)
let savedArticles = readStorage(BOOKMARKS_KEY, []);
if (!Array.isArray(savedArticles)) {
  savedArticles = [];
}

// Update the "Saved" button text to show how many articles are bookmarked
function updateSavedCount() {
  if (!savedTabBtn) return;
  const count = savedArticles.length;
  savedTabBtn.textContent = count > 0 ? `Saved (${count})` : "Saved";
}

// Check if an article is already in our savedArticles list
function isArticleSaved(url) {
  return Boolean(url) && savedArticles.some((item) => item.url === url);
}

// Add or remove an article from bookmarks when the user clicks "Save" / "Saved"
function toggleBookmark(article) {
  if (!article.url) return;

  if (isArticleSaved(article.url)) {
    // Keep every saved article EXCEPT the one we just clicked
    savedArticles = savedArticles.filter((item) => item.url !== article.url);
  } else {
    // Save the full article object so it never vanishes if it leaves the RSS feed
    savedArticles.push({
      title: article.title,
      source: article.source,
      category: article.category,
      url: article.url,
      image: article.image
    });
  }

  writeStorage(BOOKMARKS_KEY, savedArticles);
  updateSavedCount();
  displayNews(currentCategory);
}

// ==========================================
// 5. DARK MODE
// ==========================================

if (themeToggle) {
  // Check if the user chose dark mode on a previous visit
  const savedTheme = readStorage(THEME_KEY, "light");
  if (savedTheme === "dark") {
    document.body.classList.add("dark");
    themeToggle.textContent = "Light Mode";
  }

  // Switch between light and dark mode on click
  themeToggle.addEventListener("click", () => {
    const isDark = document.body.classList.toggle("dark");
    themeToggle.textContent = isDark ? "Light Mode" : "Dark Mode";
    writeStorage(THEME_KEY, isDark ? "dark" : "light");
  });
}

// ==========================================
// 6. SIGN-IN & LOG-OUT
// ==========================================

// Show either the sign-in card or the main news app depending on saved user data
function updateAuthUI() {
  const user = readStorage(USER_KEY, null);

  if (user && user.name) {
    // User is signed in: hide login screen, show news app
    authView.classList.add("hidden");
    appView.classList.remove("hidden");
    welcomeText.textContent = `Hi, ${user.name}`;
    updateSavedCount();
    loadNews();
  } else {
    // User is not signed in: show login screen, hide news app
    authView.classList.remove("hidden");
    appView.classList.add("hidden");
  }
}

// Run when the user clicks "Sign In"
if (loginForm) {
  loginForm.addEventListener("submit", (event) => {
    event.preventDefault(); // Stop the browser from reloading the page

    const name = usernameInput.value.trim();
    const password = passwordInput.value.trim();

    // Basic check: require a name and at least a 4-character password
    if (!name || password.length < 4) {
      authError.textContent = "Please enter your name and a password (at least 4 characters).";
      return;
    }

    authError.textContent = "";

    // Save to localStorage (for learning/demo only—never do this for real passwords!)
    writeStorage(USER_KEY, { name, password });

    // Clear the inputs and open the news app
    loginForm.reset();
    updateAuthUI();
  });
}

// Run when the user clicks "Log out"
if (logoutBtn) {
  logoutBtn.addEventListener("click", () => {
    try {
      localStorage.removeItem(USER_KEY);
    } catch {
      // Ignore storage errors
    }
    updateAuthUI();
  });
}

// ==========================================
// 7. HELPER FUNCTIONS (URL CHECK & MESSAGES)
// ==========================================

// Make sure a link is a real http:// or https:// web address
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

// Show a loading, empty, or error message safely using textContent
function showMessage(text, isError = false, showRetry = false) {
  newsContainer.textContent = ""; // Clear old content

  const box = document.createElement("div");
  box.className = isError ? "status-message error" : "status-message";

  const paragraph = document.createElement("p");
  paragraph.textContent = text; // textContent prevents HTML/script injection (XSS)
  box.appendChild(paragraph);

  if (showRetry) {
    const retryBtn = document.createElement("button");
    retryBtn.id = "retry-btn";
    retryBtn.className = "cat-btn";
    retryBtn.style.marginTop = "12px";
    retryBtn.textContent = "Retry";
    retryBtn.addEventListener("click", loadNews);
    box.appendChild(retryBtn);
  }

  newsContainer.appendChild(box);
}

// ==========================================
// 8. FETCHING LIVE NEWS FROM BBC RSS FEEDS
// ==========================================

// Download one category feed with an 8-second timeout
async function fetchCategoryFeed(source, category, feedUrl) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 8000);

  try {
    const apiUrl = RSS2JSON_URL + encodeURIComponent(feedUrl);
    const response = await fetch(apiUrl, { signal: controller.signal });

    if (!response.ok) {
      throw new Error(`HTTP error ${response.status}`);
    }

    const data = await response.json();

    if (data.status !== "ok" || !Array.isArray(data.items)) {
      throw new Error("Could not convert RSS feed.");
    }

    // Turn each RSS item into a clean, consistent object
    return data.items.map((item) => ({
      title: item.title || "Untitled article",
      source: source, // Use exact name: "BBC", "The Hindu", or "Times of India"
      category: category,
      url: getSafeUrl(item.link),
      image: getSafeUrl(item.thumbnail || item.enclosure?.link)
    }));
  } finally {
    // Always stop the timeout timer once the request finishes
    clearTimeout(timeoutId);
  }
}

// Remove duplicate stories (e.g., an article listed in both Tech and Business)
function deduplicateArticles(articles) {
  const seenUrls = new Set();
  return articles.filter((article) => {
    if (!article.url) return true;
    if (seenUrls.has(article.url)) return false;
    seenUrls.add(article.url);
    return true;
  });
}

// Fetch all 3 BBC feeds at the same time
async function loadNews() {
  showMessage("Loading latest BBC News headlines...");

   const feedPromises = rssFeeds.map((feed) =>
    fetchCategoryFeed(feed.source, feed.category, feed.url)
  );


  // Promise.allSettled waits for all feeds without throwing away the ones that succeed
  const results = await Promise.allSettled(feedPromises);

  const loadedArticles = results
    .filter((result) => result.status === "fulfilled")
    .flatMap((result) => result.value);

  const failedCount = results.filter((result) => result.status === "rejected").length;

  allArticles = deduplicateArticles(loadedArticles);
  console.log("Loaded articles:", allArticles.length, allArticles);


  // Show an error/empty message only if nothing loaded at all
  if (allArticles.length === 0) {
    if (!navigator.onLine) {
      showMessage(
        "You appear to be offline. Check your connection and try again.",
        true,
        true
      );
    } else if (failedCount === results.length) {
      showMessage(
        "Could not load news right now. The feed server may be down or slow.",
        true,
        true
      );
    } else {
      showMessage(
        "The news feed is currently empty. Please try again later.",
        false,
        true
      );
    }
    return;
  }

  displayNews(currentCategory);
}

// ==========================================
// 9. DISPLAYING HEADLINES ON THE PAGE
// ==========================================

function displayNews(selectedCategory) {
  newsContainer.textContent = ""; // Wipe previous cards
  const keyword = searchInput.value.trim().toLowerCase();

  // If on the "Saved" tab, search inside savedArticles; otherwise search allArticles
  const sourceList = selectedCategory === "saved" ? savedArticles : allArticles;

  // Keep only articles matching both the selected category and the search keyword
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

  // Show a helpful message if nothing matches
  if (filteredArticles.length === 0) {
    if (selectedCategory === "following" && followedSources.length === 0) {
      showMessage("You are not following any newspapers. Click BBC, The Hindu, or Times of India above to follow.");
    } else if (selectedCategory === "saved" && !keyword) {
      showMessage('No saved articles yet. Click "Save" on any headline to bookmark it.');
    } else if (keyword) {
      showMessage(`No headlines match "${keyword}".`);
    } else {
      showMessage("No headlines available in this category right now.");
    }
  if (loadMoreBtn) loadMoreBtn.classList.add("hidden");
    return;
  }

  // Build one card element for each matching article
  const articlesToShow = filteredArticles.slice(0, visibleCount);

if (loadMoreBtn) {
  const hasMore = filteredArticles.length > visibleCount;
  loadMoreBtn.classList.toggle("hidden", !hasMore);
}

  filteredArticles.forEach((article) => {
    const card = document.createElement("article");
    card.className = "news-card";

    // Optional thumbnail image (automatically removed if it fails to load)
    if (article.image) {
      const img = document.createElement("img");
      img.src = article.image;
      img.alt = "";
      img.className = "news-thumb";
      img.addEventListener("error", () => img.remove());
      card.appendChild(img);
    }

    // Top row: news source and category label
    const meta = document.createElement("div");
    meta.className = "news-meta";

    const sourceSpan = document.createElement("span");
    sourceSpan.className = "news-source";
    sourceSpan.textContent = article.source;

    const categorySpan = document.createElement("span");
    categorySpan.textContent = article.category;

    meta.appendChild(sourceSpan);
    meta.appendChild(categorySpan);
    card.appendChild(meta);

    // Article headline
    const heading = document.createElement("h2");
    heading.textContent = article.title;
    card.appendChild(heading);

    // Bottom row: "Read more" link and "Save / Saved" button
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
      bookmarkBtn.addEventListener("click", () => toggleBookmark(article));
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
// 10. EVENT LISTENERS & STARTUP
// ==========================================

// Category button clicks
categoryButtons.forEach((button) => {
  button.addEventListener("click", () => {
    categoryButtons.forEach((btn) => btn.classList.remove("active"));
    button.classList.add("active");
    currentCategory = button.getAttribute("data-category");
    visibleCount = PAGE_SIZE;
    displayNews(currentCategory);
  });
});

// Live search filtering as the user types
if (searchInput) {
  searchInput.addEventListener("input", () => {
    displayNews(currentCategory);
  });
}

// Kick off the app: check if someone is already signed in
updateAuthUI();
