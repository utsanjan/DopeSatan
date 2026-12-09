# 📸 Instagram Follower & Unfollower Tracker (Playwright)

A high-performance, resilient automation tool built with **Playwright** to extract your Instagram followers and following, perform relational difference analysis, and pinpoint **every account that does not follow you back**.

---

## ✨ Features

- 🔐 **Dual Login Modes**:
  - **Interactive SSO / Browser Login**: Open browser to click "Log in with Facebook", use Google SSO, or complete 2FA challenges manually.
  - **Automated Credentials**: Input username & password via interactive prompt, CLI arguments, or `.env`.
- 💾 **Persistent Session Caching**: Once you log in, your session is securely cached in `.auth/session.json`. Future runs auto-resume without re-authenticating, avoiding Instagram bot detection and security lockouts!
- ⚡ **Resilient Dual-Layer Scraper**:
  - **Network Interception**: Intercepts Instagram's internal GraphQL and REST API batches (`/api/v1/friendships/`) for exact, complete user data (usernames, full names, verification badges).
  - **Dynamic Container Discovery**: Locates modal scroll containers by computed layout rather than fragile, constantly changing obfuscated CSS classes.
  - **DOM Fallback**: Redundantly scrapes visible handles to ensure 100% capture rate.
- 📊 **Detailed Relational Graph**:
  - **Not Following You Back** (people you follow who don't follow you back)
  - **Fans** (people who follow you whom you don't follow back)
  - **Mutual Connections** (people who follow each other)
- 📁 **Comprehensive Output Formats**:
  - `output/not_following_back.txt`: Clean, clickable list of handles with profile URLs.
  - `output/not_following_back.csv`: Formatted spreadsheet ready for Excel or Google Sheets.
  - `output/not_following_back.json`: Structured array with full metadata.
  - `output/all_followers.json`: Backup of all your followers.
  - `output/all_following.json`: Backup of all your following.
  - `output/summary_report.json`: High-level metrics report.

---

## 🚀 Quick Start

### 1. Navigate to the project directory
```bash
cd instagram-tracker
```

### 2. Install dependencies (already installed)
```bash
npm install
npx playwright install chromium
```

### 3. Run the script
```bash
npm start
```

Upon launching:
1. You will be prompted to choose your login mode:
   - **Interactive Browser / SSO** (opens a Chromium window where you can log in with Facebook, SSO, or 2FA)
   - **Username & Password** (prompts for credentials and fills them automatically)
2. The script will navigate to your profile, display your follower/following count, and collect both lists.
3. It will compute the difference and export all results into the `output/` directory!

---

## 🛠️ Configuration & CLI Options

You can run the script with command-line flags or configure a `.env` file:

```bash
# Run with interactive SSO mode directly
npm start -- --sso

# Run with credentials passed directly
npm start -- -u "your_username" -p "your_password"

# Analyze a specific profile (must be public or you must follow them)
npm start -- --target "target_username"

# Run in headless mode (background, no browser window)
npm start -- --headless

# Force re-authentication (clears existing session and logs in again)
npm start -- --reset

# Save login session only (does not scrape)
npm start -- --login-only

# Adjust scroll pacing (in milliseconds, default is 1200)
npm start -- --delay 1500
```

### `.env` File (Optional)

Copy `.env.example` to `.env`:
```bash
cp .env.example .env
```

Edit `.env`:
```env
IG_USERNAME=your_username
IG_PASSWORD=your_password
IG_TARGET_USER=your_username
HEADLESS=false
SCROLL_DELAY=1200
```

---

## 📂 Output Files

All results are saved in the `output/` directory:

| File | Description |
|---|---|
| `output/not_following_back.txt` | Clean, line-by-line list with links (`https://www.instagram.com/<username>`) |
| `output/not_following_back.csv` | CSV format with columns: Index, Username, Full Name, Is Verified, Profile URL |
| `output/not_following_back.json` | JSON format with complete metadata |
| `output/all_followers.json` | Complete archive of your followers |
| `output/all_following.json` | Complete archive of your following |
| `output/summary_report.json` | Summary stats with timestamp and metric breakdown |

---

## 🛡️ Best Practices & Safety Tips

1. **Avoid Rapid Scraping**: The default scroll delay is set to `1200ms` with random jitter. If you have over 1,000 followers, consider setting `--delay 1800` or `--delay 2000` to respect Instagram's rate limits.
2. **Session Persistence**: Do not delete `.auth/session.json` unless your session expires. Reusing the saved session avoids repeated logins that can trigger Instagram's security checkpoints.
3. **Headful Mode**: Running in headed mode (`HEADLESS=false`, default) is significantly safer as it mimics real user behavior and allows you to seamlessly solve any 2FA or CAPTCHA challenges.