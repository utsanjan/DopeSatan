import fs from 'fs';
import path from 'path';
import chalk from 'chalk';
import { logger } from './logger.js';

export function saveResults(analysisResult, outputDir, targetUsername) {
  fs.mkdirSync(outputDir, { recursive: true });

  const timestamp = new Date().toISOString();
  const { followers, following, notFollowingBack, fans, mutuals, stats } = analysisResult;

  // 1. Text file: Not Following Back (Clean list with URLs)
  const notFollowingTextPath = path.join(outputDir, 'not_following_back.txt');
  const textContent = [
    `# Instagram Accounts Not Following You Back`,
    `# Account: @${targetUsername}`,
    `# Generated at: ${timestamp}`,
    `# Total Not Following Back: ${notFollowingBack.length}`,
    ``,
    ...notFollowingBack.map((u, i) => `${i + 1}. @${u.username}${u.fullName ? ` (${u.fullName})` : ''} - ${u.url}`)
  ].join('\n');
  fs.writeFileSync(notFollowingTextPath, textContent, 'utf-8');

  // 2. JSON files
  const notFollowingJsonPath = path.join(outputDir, 'not_following_back.json');
  fs.writeFileSync(notFollowingJsonPath, JSON.stringify(notFollowingBack, null, 2), 'utf-8');

  const followersJsonPath = path.join(outputDir, 'all_followers.json');
  fs.writeFileSync(followersJsonPath, JSON.stringify(followers, null, 2), 'utf-8');

  const followingJsonPath = path.join(outputDir, 'all_following.json');
  fs.writeFileSync(followingJsonPath, JSON.stringify(following, null, 2), 'utf-8');

  // 3. CSV file for Excel / Sheets
  const csvPath = path.join(outputDir, 'not_following_back.csv');
  const csvLines = [
    'Index,Username,Full Name,Is Verified,Profile URL',
    ...notFollowingBack.map((u, i) =>
      `${i + 1},"${u.username}","${(u.fullName || '').replace(/"/g, '""')}",${u.isVerified ? 'Yes' : 'No'},"${u.url}"`
    )
  ];
  fs.writeFileSync(csvPath, csvLines.join('\n'), 'utf-8');

  // 4. Summary Report
  const summaryPath = path.join(outputDir, 'summary_report.json');
  fs.writeFileSync(
    summaryPath,
    JSON.stringify(
      {
        account: targetUsername,
        generatedAt: timestamp,
        stats,
        filesGenerated: [
          'not_following_back.txt',
          'not_following_back.json',
          'not_following_back.csv',
          'all_followers.json',
          'all_following.json'
        ]
      },
      null,
      2
    ),
    'utf-8'
  );

  // Print results
  logger.printTable(stats);

  logger.success('Output files generated successfully in: ' + outputDir);
  console.log(chalk.cyan('  📄 not_following_back.txt') + chalk.gray(' - Simple text list with clickable URLs'));
  console.log(chalk.cyan('  📄 not_following_back.csv') + chalk.gray(' - Formatted spreadsheet for Excel/Sheets'));
  console.log(chalk.cyan('  📄 not_following_back.json') + chalk.gray(' - Structured data with full details'));
  console.log(chalk.cyan('  📄 all_followers.json') + chalk.gray(' - Complete followers backup'));
  console.log(chalk.cyan('  📄 all_following.json') + chalk.gray(' - Complete following backup'));
  console.log(chalk.cyan('  📄 summary_report.json') + chalk.gray(' - High-level metrics\n'));

  // If there are accounts not following back, preview top 15 in console
  if (notFollowingBack.length > 0) {
    console.log(chalk.bold.yellow(`\n👀 Preview of Accounts Not Following Back (showing up to 15 of ${notFollowingBack.length}):`));
    notFollowingBack.slice(0, 15).forEach((u, i) => {
      console.log(`  ${chalk.gray((i + 1 + '.').padEnd(4))} ${chalk.bold.white('@' + u.username.padEnd(25))} ${chalk.blue(u.url)}`);
    });
    if (notFollowingBack.length > 15) {
      console.log(chalk.gray(`  ... and ${notFollowingBack.length - 15} more listed in ${notFollowingTextPath}`));
    }
    console.log('');
  }
}
