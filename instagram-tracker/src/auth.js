import fs from 'fs';
import path from 'path';
import prompts from 'prompts';
import { logger } from './logger.js';

/**
 * Handle dismissing common post-login dialogs (e.g. "Save Your Login Info?", "Turn on Notifications")
 */
export async function dismissPostLoginModals(page) {
  try {
    // 1. "Save Your Login Info" modal -> click "Not now" or "Save info"
    const notNowSave = page.locator('button:has-text("Not now"), div[role="button"]:has-text("Not now"), button:has-text("Save info")');
    if (await notNowSave.first().isVisible({ timeout: 4000 }).catch(() => false)) {
      await notNowSave.first().click().catch(() => {});
      await page.waitForTimeout(1000);
    }

    // 2. "Turn on Notifications" modal -> click "Not now"
    const notNowNotif = page.locator('button:has-text("Not Now"), button:has-text("Not now"), div[role="button"]:has-text("Not Now")');
    if (await notNowNotif.first().isVisible({ timeout: 3000 }).catch(() => false)) {
      await notNowNotif.first().click().catch(() => {});
      await page.waitForTimeout(1000);
    }
  } catch (err) {
    // Non-critical, continue
  }
}

/**
 * Handle cookie consent dialogs if present
 */
export async function dismissCookieConsent(page) {
  try {
    const consentButtons = page.locator(
      'button:has-text("Allow all cookies"), button:has-text("Only allow essential cookies"), button:has-text("Decline optional cookies"), button:has-text("Accept All")'
    );
    if (await consentButtons.first().isVisible({ timeout: 2500 }).catch(() => false)) {
      await consentButtons.first().click().catch(() => {});
      await page.waitForTimeout(1000);
    }
  } catch {
    // Ignore if not present
  }
}

/**
 * Extract the authenticated username from current page
 */
export async function detectLoggedInUsername(page) {
  try {
    // Check navigation profile link
    const profileLink = await page.evaluate(() => {
      const links = Array.from(document.querySelectorAll('a[href]'));
      const excluded = ['/explore/', '/reels/', '/direct/', '/stories/', '/your_activity/', '/accounts/'];
      for (const a of links) {
        const href = a.getAttribute('href');
        if (
          href &&
          href.startsWith('/') &&
          !excluded.some(p => href.includes(p)) &&
          (a.querySelector('svg[aria-label="Profile"], img[alt*="profile picture"]') ||
           (a.innerText || '').toLowerCase().includes('profile'))
        ) {
          const clean = href.replace(/\//g, '').trim();
          if (clean && !clean.includes('?')) return clean;
        }
      }
      return null;
    });

    if (profileLink) return profileLink;

    // Check localStorage / cookies for ds_user_id or username
    const cookies = await page.context().cookies('https://www.instagram.com');
    const userCookie = cookies.find(c => c.name === 'ds_user_id');
    if (userCookie && userCookie.value) {
      const detected = await page.evaluate(async (userId) => {
        try {
          const match = document.cookie.match(/csrftoken=([^;]+)/);
          const res = await fetch(`/api/v1/users/${userId}/info/`, {
            headers: {
              'X-IG-App-ID': '936619743392459',
              'X-Requested-With': 'XMLHttpRequest',
              'X-CSRFToken': match ? match[1] : ''
            },
            credentials: 'include'
          });
          if (res.ok) {
            const data = await res.json();
            return data.user?.username;
          }
        } catch {}
        return null;
      }, userCookie.value).catch(() => null);

      if (detected) return detected;
    }
  } catch (err) {
    // fallback
  }

  return null;
}

/**
 * Check if existing saved session in .auth/session.json is still valid
 */
export async function restoreSession(browser, config) {
  if (config.forceReauth || !fs.existsSync(config.authFile)) {
    return null;
  }

  const spinner = logger.spinner('Checking saved session...');
  try {
    const context = await browser.newContext({
      storageState: config.authFile,
      viewport: { width: 1280, height: 800 },
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36'
    });

    const page = await context.newPage();
    await page.goto('https://www.instagram.com/', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(2500);

    // If redirected to login, session is expired
    if (page.url().includes('/accounts/login/')) {
      spinner.warn('Saved session has expired.');
      await context.close();
      return null;
    }

    // Check if sessionid cookie exists
    const cookies = await context.cookies('https://www.instagram.com');
    const hasSession = cookies.some(c => c.name === 'sessionid');

    if (!hasSession) {
      spinner.warn('Saved session has expired or is invalid.');
      await context.close();
      return null;
    }

    await dismissPostLoginModals(page);
    const username = await detectLoggedInUsername(page);
    spinner.succeed(`Restored active session${username ? ` for @${username}` : ''}!`);
    return { context, page, username };
  } catch (err) {
    spinner.warn(`Could not restore saved session: ${err.message}`);
    return null;
  }
}

/**
 * Polling loop that reliably tracks login progress, 2FA challenge screens, 
 * Facebook SSO redirects, and detects successful authentication.
 */
export async function waitForLoginCompletion(context, page, spinner, timeoutMs = 600000) {
  const start = Date.now();
  let lastState = '';

  while (Date.now() - start < timeoutMs) {
    if (page.isClosed()) {
      throw new Error('Browser window was closed by the user.');
    }

    let currentUrl = '';
    try {
      currentUrl = page.url();
    } catch {
      await new Promise(r => setTimeout(r, 1000));
      continue;
    }

    // Check if currently on 2FA / Security challenge screen
    const is2Fa = currentUrl.includes('two_factor') || 
                  currentUrl.includes('challenge') ||
                  currentUrl.includes('checkpoint');

    if (is2Fa && lastState !== '2fa') {
      lastState = '2fa';
      if (spinner) {
        spinner.text = '🔑 2FA / Security code detected! Please enter the OTP code in the opened browser window...';
      }
    } else if (currentUrl.includes('facebook.com') && lastState !== 'facebook') {
      lastState = 'facebook';
      if (spinner) {
        spinner.text = '🌐 Facebook SSO in progress... Please authorize in the browser window...';
      }
    } else if (currentUrl.includes('/accounts/login') && !is2Fa && lastState !== 'login') {
      lastState = 'login';
      if (spinner) {
        spinner.text = 'Waiting for login completion in the browser...';
      }
    }

    // 1. Check cookies for authenticated sessionid
    let hasSessionId = false;
    try {
      const cookies = await context.cookies('https://www.instagram.com');
      hasSessionId = cookies.some(c => c.name === 'sessionid' && c.value && c.value.length > 5);
    } catch {}

    // If sessionid cookie is present and not stuck on 2FA / challenge page
    if (hasSessionId && !is2Fa) {
      const isLoginPath = currentUrl.includes('/accounts/login') && !currentUrl.includes('/onetap');
      if (!isLoginPath && !currentUrl.includes('facebook.com')) {
        return true;
      }
    }

    // 2. Secondary check: presence of home / search / messages navigation
    try {
      const hasHomeNav = await page.evaluate(() => {
        return !!(
          document.querySelector('svg[aria-label="Home"]') ||
          document.querySelector('svg[aria-label="Messages"]') ||
          document.querySelector('svg[aria-label="Search"]') ||
          document.querySelector('a[href*="/explore/"]') ||
          document.querySelector('a[href*="/direct/inbox/"]')
        );
      }).catch(() => false);

      if (hasHomeNav) {
        return true;
      }
    } catch {}

    await new Promise(r => setTimeout(r, 1000));
  }

  throw new Error('Login timed out after 10 minutes. Please run the script again.');
}

/**
 * Perform login either via SSO (interactive browser) or Username & Password
 */
export async function performLogin(browser, config) {
  let mode = config.useSso ? 'sso' : null;

  if (!mode) {
    // If credentials are provided in .env / CLI, default to credentials, otherwise prompt
    if (config.username && config.password) {
      mode = 'credentials';
    } else {
      const response = await prompts({
        type: 'select',
        name: 'loginMethod',
        message: 'How would you like to log in to Instagram?',
        choices: [
          { title: '🌐 Interactive Browser / SSO (Facebook, Google, or Manual with 2FA support)', value: 'sso' },
          { title: '🔑 Username & Password (automated input)', value: 'credentials' }
        ],
        initial: 0
      });

      mode = response.loginMethod || 'sso';
    }
  }

  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36'
  });

  const page = await context.newPage();
  await page.goto('https://www.instagram.com/accounts/login/', { waitUntil: 'domcontentloaded' });
  await dismissCookieConsent(page);

  if (mode === 'sso') {
    logger.info('Please use the opened browser window to complete your login.');
    logger.info('You can click "Log in with Facebook", use SSO, or enter your credentials.');
    logger.info('If 2FA is enabled, enter your OTP code in the browser window.');

    const spinner = logger.spinner('Waiting for login completion...');

    await waitForLoginCompletion(context, page, spinner, 600000);

    await page.waitForTimeout(3000);
    await dismissPostLoginModals(page);
    spinner.succeed('Login detected successfully!');
  } else {
    // Credentials mode
    let username = config.username;
    let password = config.password;

    if (!username || !password) {
      const creds = await prompts([
        {
          type: 'text',
          name: 'username',
          message: 'Enter your Instagram username or email:',
          validate: value => (value.length > 0 ? true : 'Username is required')
        },
        {
          type: 'password',
          name: 'password',
          message: 'Enter your Instagram password:',
          validate: value => (value.length > 0 ? true : 'Password is required')
        }
      ]);

      username = creds.username;
      password = creds.password;
    }

    const spinner = logger.spinner('Entering credentials...');

    // Fill inputs
    const usernameInput = page.locator('input[name="username"]');
    const passwordInput = page.locator('input[name="password"]');

    await usernameInput.waitFor({ state: 'visible', timeout: 30000 });
    await usernameInput.fill(username);
    await page.waitForTimeout(400);

    await passwordInput.fill(password);
    await page.waitForTimeout(400);

    const submitBtn = page.locator('button[type="submit"]');
    await submitBtn.click();

    spinner.text = 'Waiting for authentication...';

    await page.waitForTimeout(2000);
    const errorMsg = page.locator('#slfErrorAlert, p[role="alert"]');
    if (await errorMsg.isVisible().catch(() => false)) {
      const text = await errorMsg.innerText().catch(() => 'Invalid credentials');
      spinner.fail(`Login failed: ${text}`);
      throw new Error(`Authentication error: ${text}`);
    }

    // Wait for login or 2FA completion
    await waitForLoginCompletion(context, page, spinner, 600000);

    await page.waitForTimeout(3000);
    await dismissPostLoginModals(page);
    spinner.succeed('Logged in successfully!');
  }

  // Save session state to disk
  fs.mkdirSync(config.authDir, { recursive: true });
  await context.storageState({ path: config.authFile });
  logger.success(`Session saved to ${path.relative(config.projectRoot, config.authFile)}`);

  const detectedUser = await detectLoggedInUsername(page);
  return { context, page, username: detectedUser || config.username };
}
