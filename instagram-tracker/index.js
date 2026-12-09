import { chromium } from 'playwright';
import prompts from 'prompts';
import { config } from './src/config.js';
import { logger } from './src/logger.js';
import { restoreSession, performLogin } from './src/auth.js';
import { getProfileStats, scrapeUserList } from './src/scraper.js';
import { analyzeRelationships } from './src/analyzer.js';
import { saveResults } from './src/exporter.js';

async function main() {
  logger.banner();

  // Launch Playwright Chromium
  logger.info(`Launching browser (Headless: ${config.headless ? 'YES' : 'NO'})...`);
  const browser = await chromium.launch({
    headless: config.headless,
    args: [
      '--disable-blink-features=AutomationControlled',
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-infobars'
    ]
  });

  // Handle Ctrl+C gracefully
  process.on('SIGINT', async () => {
    logger.warn('\nScript interrupted by user. Closing browser...');
    await browser.close().catch(() => {});
    process.exit(0);
  });

  try {
    let auth = await restoreSession(browser, config);

    if (!auth) {
      logger.info('Authenticating with Instagram...');
      auth = await performLogin(browser, config);
    }

    const { page, context } = auth;
    let targetUser = config.targetUser || auth.username;

    if (config.loginOnly) {
      logger.success('Login session saved successfully! Exiting (--login-only).');
      await context.close();
      await browser.close();
      return;
    }

    if (!targetUser) {
      const input = await prompts({
        type: 'text',
        name: 'target',
        message: 'Enter your Instagram username to analyze:',
        validate: val => (val.trim().length > 0 ? true : 'Username cannot be empty')
      });
      targetUser = input.target.trim();
    }

    targetUser = targetUser.replace('@', '').trim();
    logger.info(`Analyzing Instagram profile: @${targetUser}`);

    // Fetch profile targets
    const spinner = logger.spinner(`Loading @${targetUser} profile...`);
    const targets = await getProfileStats(page, targetUser);
    spinner.succeed(
      `Profile loaded: ~${targets.followersTarget} followers, ~${targets.followingTarget} following detected.`
    );

    logger.divider();

    // 1. Scrape Followers
    logger.info('Step 1/2: Collecting Followers list...');
    const followers = await scrapeUserList(
      page,
      'followers',
      targets.followersTarget,
      config.scrollDelay,
      targets.userId
    );

    await page.waitForTimeout(2000);

    // 2. Scrape Following
    logger.info('Step 2/2: Collecting Following list...');
    const following = await scrapeUserList(
      page,
      'following',
      targets.followingTarget,
      config.scrollDelay,
      targets.userId
    );

    logger.divider();

    // 3. Analyze differences
    const spinnerAnalysis = logger.spinner('Analyzing relationship graph...');
    const analysis = analyzeRelationships(followers, following);
    spinnerAnalysis.succeed('Analysis complete!');

    // 4. Save and present outputs
    saveResults(analysis, config.outputDir, targetUser);

    await context.close();
    await browser.close();
    logger.success('All tasks finished successfully. Enjoy!');
  } catch (err) {
    logger.error(`Execution failed: ${err.message}`);
    await browser.close().catch(() => {});
    process.exit(1);
  }
}

main();
