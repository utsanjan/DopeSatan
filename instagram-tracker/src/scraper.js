import { logger } from './logger.js';
import { dismissPostLoginModals } from './auth.js';

/**
 * Parses numeric text from Instagram profile stats (e.g., "1,245", "10.5K", "1M")
 */
export function parseCount(text) {
  if (!text) return 0;
  const cleaned = String(text).replace(/,/g, '').trim().toUpperCase();
  if (cleaned.endsWith('K')) {
    return Math.round(parseFloat(cleaned.replace('K', '')) * 1000);
  }
  if (cleaned.endsWith('M')) {
    return Math.round(parseFloat(cleaned.replace('M', '')) * 1000000);
  }
  const match = cleaned.match(/\d+/);
  return match ? parseInt(match[0], 10) : 0;
}

/**
 * Scrapes profile stats (Followers count, Following count, and numeric User ID)
 */
export async function getProfileStats(page, targetUsername) {
  const url = `https://www.instagram.com/${targetUsername}/`;

  if (!page.url().includes(`instagram.com/${targetUsername}`)) {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
  }

  // Dismiss any overlay popups
  await dismissPostLoginModals(page).catch(() => {});

  // Wait for header/profile content to mount
  await page.waitForSelector('header, main, [role="main"]', { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(2500);

  const stats = await page.evaluate(() => {
    let followersCount = null;
    let followingCount = null;
    let userId = null;

    // Check meta tags for numeric user ID
    const metaId = document.querySelector('meta[property="instapp:owner_user_id"], meta[property="al:ios:url"]');
    if (metaId) {
      const content = metaId.getAttribute('content') || '';
      const match = content.match(/\d{5,}/);
      if (match) userId = match[0];
    }

    const header = document.querySelector('header') || document.body;
    const elements = header.querySelectorAll('a, button, li, div[role="button"]');

    for (const el of elements) {
      const text = (el.innerText || '').trim();
      const titleSpan = el.querySelector('span[title]') || (el.getAttribute('title') ? el : null);
      const titleVal = titleSpan ? titleSpan.getAttribute('title') : null;

      // Match followers
      if (/followers?/i.test(text) && !followersCount) {
        if (titleVal) {
          followersCount = titleVal;
        } else {
          const m = text.match(/([\d.,]+[KkMm]?)\s*followers?/i);
          if (m) followersCount = m[1];
        }
      }

      // Match following
      if (/following/i.test(text) && !followingCount) {
        if (titleVal) {
          followingCount = titleVal;
        } else {
          const m = text.match(/([\d.,]+[KkMm]?)\s*following/i);
          if (m) followingCount = m[1];
        }
      }
    }

    return { followersCount, followingCount, userId };
  });

  // If userId was not found in page meta, check cookies if viewing own profile
  let userId = stats.userId;
  if (!userId) {
    try {
      const cookies = await page.context().cookies('https://www.instagram.com');
      const dsUser = cookies.find(c => c.name === 'ds_user_id');
      if (dsUser && dsUser.value) {
        userId = dsUser.value;
      }
    } catch {}
  }

  return {
    followersTarget: parseCount(stats.followersCount),
    followingTarget: parseCount(stats.followingCount),
    userId
  };
}

/**
 * Attempt to query follower or following list directly via authenticated internal API
 */
export async function tryFetchViaAPI(page, userId, listType, targetCount, spinner) {
  const isFollowers = listType === 'followers';
  const label = isFollowers ? 'Followers' : 'Following';
  const endpoint = isFollowers ? 'followers' : 'following';

  try {
    const userMap = new Map();
    let maxId = '';
    let hasMore = true;

    while (hasMore) {
      const result = await page.evaluate(async ({ userId, endpoint, maxId }) => {
        try {
          const match = document.cookie.match(/csrftoken=([^;]+)/);
          const csrftoken = match ? match[1] : '';

          const url = `/api/v1/friendships/${userId}/${endpoint}/?count=50${maxId ? `&max_id=${encodeURIComponent(maxId)}` : ''}`;
          const res = await fetch(url, {
            headers: {
              'X-IG-App-ID': '936619743392459',
              'X-Requested-With': 'XMLHttpRequest',
              'X-CSRFToken': csrftoken
            },
            credentials: 'include'
          });

          if (res.ok) {
            const data = await res.json();
            return {
              users: data.users || [],
              nextMaxId: data.next_max_id || null,
              status: 'ok'
            };
          } else {
            return { status: 'error', code: res.status };
          }
        } catch (err) {
          return { status: 'error', message: err.message };
        }
      }, { userId, endpoint, maxId });

      if (!result || result.status !== 'ok' || !Array.isArray(result.users) || result.users.length === 0) {
        // If first attempt fails, abort to modal scroller
        if (userMap.size === 0) return null;
        break;
      }

      for (const u of result.users) {
        if (u.username) {
          userMap.set(u.username.toLowerCase(), {
            username: u.username,
            fullName: u.full_name || '',
            isVerified: !!u.is_verified,
            isPrivate: !!u.is_private,
            profilePicUrl: u.profile_pic_url || '',
            url: `https://www.instagram.com/${u.username}/`
          });
        }
      }

      const current = userMap.size;
      const targetStr = targetCount > 0 ? ` / ~${targetCount}` : '';
      if (spinner) {
        spinner.text = `Fetching ${label} via API... (${current}${targetStr} collected)`;
      }

      if (targetCount > 0 && current >= targetCount) {
        break;
      }

      if (!result.nextMaxId) {
        hasMore = false;
      } else {
        maxId = result.nextMaxId;
        // Human-like pacing delay
        await page.waitForTimeout(800 + Math.floor(Math.random() * 400));
      }
    }

    if (userMap.size > 0) {
      return Array.from(userMap.values());
    }
  } catch {
    // Fallback to modal scraper
  }

  return null;
}

/**
 * Finds the scrollable element inside the Instagram modal dialog
 */
async function getModalScrollContainer(page) {
  return await page.evaluateHandle(() => {
    const dialog = document.querySelector('div[role="dialog"]');
    if (!dialog) return null;

    // Search for scrollable child with overflow
    const all = dialog.querySelectorAll('*');
    for (const el of all) {
      const style = window.getComputedStyle(el);
      const isScrollable = (style.overflowY === 'auto' || style.overflowY === 'scroll');
      if (isScrollable && el.scrollHeight > el.clientHeight) {
        return el;
      }
    }

    // Fallback: look for ul or known Instagram scroll containers
    const list = dialog.querySelector('div[class*="_aano"], div[style*="overflow"], ul, [role="list"]');
    if (list) return list;

    return dialog;
  });
}

/**
 * Extracts visible usernames and links directly from the modal DOM
 */
async function extractUsernamesFromDOM(page) {
  return await page.evaluate(() => {
    const dialog = document.querySelector('div[role="dialog"]');
    if (!dialog) return [];

    const users = [];
    const links = dialog.querySelectorAll('a[role="link"], a[href^="/"]');
    const ignored = new Set(['explore', 'reels', 'direct', 'stories', 'accounts', 'legal', 'about']);

    for (const link of links) {
      const href = link.getAttribute('href');
      if (!href) continue;
      const clean = href.replace(/\//g, '').trim();
      if (clean && !ignored.has(clean) && !clean.includes('?')) {
        const spans = link.querySelectorAll('span');
        let fullName = '';
        for (const span of spans) {
          if (span.innerText && span.innerText !== clean) {
            fullName = span.innerText;
            break;
          }
        }

        users.push({
          username: clean,
          fullName: fullName || clean,
          url: `https://www.instagram.com/${clean}/`
        });
      }
    }
    return users;
  });
}

/**
 * Core scraper method to retrieve followers or following list
 */
export async function scrapeUserList(page, listType, targetCount = 0, scrollDelay = 1200, userId = null) {
  const isFollowers = listType === 'followers';
  const label = isFollowers ? 'Followers' : 'Following';

  const spinner = logger.spinner(`Starting collection of ${label}...`);

  // 1. Try API Acceleration if user ID is known
  if (userId) {
    spinner.text = `Querying ${label} API...`;
    const apiUsers = await tryFetchViaAPI(page, userId, listType, targetCount, spinner);
    if (apiUsers && apiUsers.length > 0) {
      spinner.succeed(`Finished collecting ${label}: ${apiUsers.length} accounts found (via API).`);
      return apiUsers;
    }
    spinner.text = `API query unavailable, opening browser modal...`;
  }

  // 2. Browser Modal Scroller Fallback
  const userMap = new Map();

  // Network Response Interceptor for live requests
  const responseHandler = async (response) => {
    try {
      const url = response.url();
      if (
        url.includes('/api/v1/friendships/') ||
        url.includes('graphql') ||
        url.includes('/api/v1/users/')
      ) {
        const contentType = response.headers()['content-type'] || '';
        if (contentType.includes('application/json')) {
          const json = await response.json().catch(() => null);
          if (!json) return;

          // Pattern A: REST API friendships endpoint { users: [...] }
          if (Array.isArray(json.users)) {
            for (const u of json.users) {
              if (u.username) {
                userMap.set(u.username.toLowerCase(), {
                  username: u.username,
                  fullName: u.full_name || '',
                  isVerified: !!u.is_verified,
                  isPrivate: !!u.is_private,
                  profilePicUrl: u.profile_pic_url || '',
                  url: `https://www.instagram.com/${u.username}/`
                });
              }
            }
          }

          // Pattern B: GraphQL edge queries
          const edges =
            json.data?.user?.edge_followed_by?.edges ||
            json.data?.user?.edge_follow?.edges ||
            [];
          if (Array.isArray(edges)) {
            for (const edge of edges) {
              const node = edge.node;
              if (node && node.username) {
                userMap.set(node.username.toLowerCase(), {
                  username: node.username,
                  fullName: node.full_name || '',
                  isVerified: !!node.is_verified,
                  isPrivate: !!node.is_private,
                  profilePicUrl: node.profile_pic_url || '',
                  url: `https://www.instagram.com/${node.username}/`
                });
              }
            }
          }
        }
      }
    } catch {}
  };

  page.on('response', responseHandler);

  try {
    const triggerSelectors = isFollowers
      ? [
          'header a:has-text("follower")',
          'header li:has-text("follower")',
          'a[href*="followers"]',
          'button:has-text("follower")',
          '[role="button"]:has-text("follower")',
          'li:has-text("follower")'
        ]
      : [
          'header a:has-text("following")',
          'header li:has-text("following")',
          'a[href*="following"]',
          'button:has-text("following")',
          '[role="button"]:has-text("following")',
          'li:has-text("following")'
        ];

    let dialogOpened = await page.locator('div[role="dialog"]').isVisible().catch(() => false);

    if (!dialogOpened) {
      for (const selector of triggerSelectors) {
        const loc = page.locator(selector).first();
        if (await loc.isVisible({ timeout: 1500 }).catch(() => false)) {
          await loc.click({ force: true }).catch(() => {});
          dialogOpened = await page.locator('div[role="dialog"]').isVisible({ timeout: 3500 }).catch(() => false);
          if (dialogOpened) break;
        }
      }
    }

    // If still not opened, dispatch click directly in DOM
    if (!dialogOpened) {
      await page.evaluate((isFollowers) => {
        const header = document.querySelector('header');
        if (!header) return;
        const term = isFollowers ? 'follower' : 'following';
        const items = header.querySelectorAll('a, button, li, div[role="button"]');
        for (const item of items) {
          if ((item.innerText || '').toLowerCase().includes(term)) {
            const clickable = item.querySelector('a, button') || item;
            clickable.click();
            break;
          }
        }
      }, isFollowers);

      dialogOpened = await page.locator('div[role="dialog"]').isVisible({ timeout: 6000 }).catch(() => false);
    }

    if (!dialogOpened) {
      throw new Error(`Could not open ${label} modal dialog on the profile page.`);
    }

    await page.waitForTimeout(2000);
    const scrollContainerHandle = await getModalScrollContainer(page);

    let consecutiveStalls = 0;
    let lastCount = 0;
    const maxStalls = 6;

    spinner.text = `Scraping ${label}... (0 collected)`;

    while (consecutiveStalls < maxStalls) {
      // 1. Collect visible DOM nodes
      const domUsers = await extractUsernamesFromDOM(page);
      for (const u of domUsers) {
        if (!userMap.has(u.username.toLowerCase())) {
          userMap.set(u.username.toLowerCase(), {
            username: u.username,
            fullName: u.fullName,
            isVerified: false,
            isPrivate: false,
            profilePicUrl: '',
            url: u.url
          });
        }
      }

      const currentCount = userMap.size;
      const targetStr = targetCount > 0 ? ` / ~${targetCount}` : '';
      spinner.text = `Scraping ${label}... (${currentCount}${targetStr} collected)`;

      if (targetCount > 0 && currentCount >= targetCount) {
        break;
      }

      if (currentCount === lastCount) {
        consecutiveStalls++;
      } else {
        consecutiveStalls = 0;
      }
      lastCount = currentCount;

      // Scroll container down
      await page.evaluate((container) => {
        if (container && container.scrollBy) {
          container.scrollBy(0, 900);
        } else {
          window.scrollBy(0, 900);
        }
      }, scrollContainerHandle);

      // Human-like jitter delay
      const jitter = Math.floor(Math.random() * 300);
      await page.waitForTimeout(scrollDelay + jitter);
    }

    spinner.succeed(`Finished collecting ${label}: ${userMap.size} accounts found.`);
  } catch (err) {
    spinner.fail(`Error while collecting ${label}: ${err.message}`);
    throw err;
  } finally {
    page.off('response', responseHandler);

    // Close the dialog
    try {
      const closeBtn = page.locator('div[role="dialog"] button:has(svg[aria-label="Close"]), div[role="dialog"] svg[aria-label="Close"]').first();
      if (await closeBtn.isVisible({ timeout: 1500 }).catch(() => false)) {
        await closeBtn.click().catch(() => {});
      } else {
        await page.keyboard.press('Escape');
      }
      await page.waitForTimeout(1000);
    } catch {}
  }

  return Array.from(userMap.values());
}
