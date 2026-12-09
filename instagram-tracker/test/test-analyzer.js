import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { analyzeRelationships } from '../src/analyzer.js';
import { saveResults } from '../src/exporter.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const testOutputDir = path.join(__dirname, 'mock_output');

// Mock data
const mockFollowers = [
  { username: 'alice', fullName: 'Alice Wonderland', isVerified: true, isPrivate: false, url: 'https://www.instagram.com/alice/' },
  { username: 'bob', fullName: 'Bob Builder', isVerified: false, isPrivate: false, url: 'https://www.instagram.com/bob/' },
  { username: 'carol', fullName: 'Carol Danvers', isVerified: false, isPrivate: true, url: 'https://www.instagram.com/carol/' },
  { username: 'dave', fullName: 'Dave Bowman', isVerified: false, isPrivate: false, url: 'https://www.instagram.com/dave/' }
];

const mockFollowing = [
  { username: 'bob', fullName: 'Bob Builder', isVerified: false, isPrivate: false, url: 'https://www.instagram.com/bob/' },
  { username: 'carol', fullName: 'Carol Danvers', isVerified: false, isPrivate: true, url: 'https://www.instagram.com/carol/' },
  { username: 'eve', fullName: 'Eve Hacker', isVerified: false, isPrivate: false, url: 'https://www.instagram.com/eve/' },
  { username: 'frank', fullName: 'Frank Castle', isVerified: true, isPrivate: false, url: 'https://www.instagram.com/frank/' }
];

console.log('Testing Relationship Analyzer...');
const analysis = analyzeRelationships(mockFollowers, mockFollowing);

// Verifications
console.assert(analysis.stats.followersCount === 4, 'Followers count mismatch');
console.assert(analysis.stats.followingCount === 4, 'Following count mismatch');
console.assert(analysis.stats.mutualsCount === 2, 'Mutuals count mismatch (bob, carol)');
console.assert(analysis.stats.notFollowingBackCount === 2, 'Not following back count mismatch (eve, frank)');
console.assert(analysis.stats.fansCount === 2, 'Fans count mismatch (alice, dave)');

console.log('Analyzer passed all assertions!');

console.log('Testing Exporter...');
saveResults(analysis, testOutputDir, 'test_user');

// Verify files created
const expectedFiles = [
  'not_following_back.txt',
  'not_following_back.json',
  'not_following_back.csv',
  'all_followers.json',
  'all_following.json',
  'summary_report.json'
];

for (const file of expectedFiles) {
  const filePath = path.join(testOutputDir, file);
  if (!fs.existsSync(filePath)) {
    throw new Error(`Expected file not created: ${file}`);
  }
}

console.log('Exporter passed! All files verified.');

// Clean up mock output
fs.rmSync(testOutputDir, { recursive: true, force: true });
console.log('Test completed successfully and mock files cleaned up.');
