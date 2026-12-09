import chalk from 'chalk';
import ora from 'ora';

export const logger = {
  banner() {
    console.log(chalk.bold.magenta('\n======================================================'));
    console.log(chalk.bold.cyan('  📸 INSTAGRAM FOLLOWER & UNFOLLOWER TRACKER (PLAYWRIGHT)'));
    console.log(chalk.bold.magenta('======================================================\n'));
  },

  info(msg) {
    console.log(chalk.blue('ℹ ') + chalk.white(msg));
  },

  success(msg) {
    console.log(chalk.green('✔ ') + chalk.bold.green(msg));
  },

  warn(msg) {
    console.log(chalk.yellow('⚠ ') + chalk.yellow(msg));
  },

  error(msg) {
    console.log(chalk.red('✖ ') + chalk.bold.red(msg));
  },

  spinner(text) {
    return ora({
      text,
      color: 'magenta',
      spinner: 'dots'
    }).start();
  },

  divider() {
    console.log(chalk.gray('──────────────────────────────────────────────────────'));
  },

  printTable(stats) {
    console.log('\n' + chalk.bold.underline.cyan('📊 SUMMARY ANALYSIS REPORT'));
    console.log(chalk.gray('┌───────────────────────────────────────────┬────────────┐'));
    console.log(chalk.gray('│ ') + chalk.bold.white('METRIC'.padEnd(41)) + chalk.gray(' │ ') + chalk.bold.white('COUNT'.padStart(10)) + chalk.gray(' │'));
    console.log(chalk.gray('├───────────────────────────────────────────┼────────────┤'));
    
    const rows = [
      ['Total Followers (People following you)', stats.followersCount],
      ['Total Following (People you follow)', stats.followingCount],
      ['Mutual Connections (Follow each other)', stats.mutualsCount],
      ['⚠️  NOT FOLLOWING YOU BACK (Your Following)', stats.notFollowingBackCount],
      ['⭐ Fans (Follow you, but you don\'t follow)', stats.fansCount]
    ];

    rows.forEach(([label, value]) => {
      const isAlert = label.includes('NOT FOLLOWING');
      const valColor = isAlert ? chalk.bold.red : chalk.bold.green;
      console.log(
        chalk.gray('│ ') +
        (isAlert ? chalk.bold.yellow(label.padEnd(41)) : chalk.white(label.padEnd(41))) +
        chalk.gray(' │ ') +
        valColor(String(value).padStart(10)) +
        chalk.gray(' │')
      );
    });

    console.log(chalk.gray('└───────────────────────────────────────────┴────────────┘\n'));
  }
};
