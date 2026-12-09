import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');

// Load environment variables
dotenv.config({ path: path.join(projectRoot, '.env') });

function parseArgs() {
  const args = process.argv.slice(2);
  const config = {
    headless: process.env.HEADLESS === 'true',
    username: process.env.IG_USERNAME || null,
    password: process.env.IG_PASSWORD || null,
    targetUser: process.env.IG_TARGET_USER || null,
    scrollDelay: parseInt(process.env.SCROLL_DELAY || '1200', 10),
    useSso: false,
    loginOnly: false,
    forceReauth: false
  };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--headless') config.headless = true;
    if (arg === '--headed' || arg === '--no-headless') config.headless = false;
    if (arg === '--sso') config.useSso = true;
    if (arg === '--login-only') config.loginOnly = true;
    if (arg === '--reset' || arg === '--reauth') config.forceReauth = true;
    if (arg === '--username' || arg === '-u') config.username = args[++i];
    if (arg === '--password' || arg === '-p') config.password = args[++i];
    if (arg === '--target' || arg === '-t') config.targetUser = args[++i];
    if (arg === '--delay') config.scrollDelay = parseInt(args[++i], 10);
  }

  return config;
}

export const config = {
  ...parseArgs(),
  projectRoot,
  authDir: path.join(projectRoot, '.auth'),
  authFile: path.join(projectRoot, '.auth', 'session.json'),
  outputDir: path.join(projectRoot, 'output')
};
