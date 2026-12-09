/**
 * Compare followers and following lists to identify:
 * - Who does NOT follow you back (following minus followers)
 * - Fans (followers minus following)
 * - Mutual connections (both follow each other)
 */
export function analyzeRelationships(followersList, followingList) {
  const followersMap = new Map();
  for (const user of followersList) {
    followersMap.set(user.username.toLowerCase(), user);
  }

  const followingMap = new Map();
  for (const user of followingList) {
    followingMap.set(user.username.toLowerCase(), user);
  }

  // Not following back = people in following who are NOT in followers
  const notFollowingBack = [];
  for (const [key, user] of followingMap.entries()) {
    if (!followersMap.has(key)) {
      notFollowingBack.push(user);
    }
  }

  // Fans = people following you who you do NOT follow back
  const fans = [];
  for (const [key, user] of followersMap.entries()) {
    if (!followingMap.has(key)) {
      fans.push(user);
    }
  }

  // Mutuals = people both following each other
  const mutuals = [];
  for (const [key, user] of followingMap.entries()) {
    if (followersMap.has(key)) {
      mutuals.push(user);
    }
  }

  // Sort alphabetically
  const sortFn = (a, b) => a.username.localeCompare(b.username);
  notFollowingBack.sort(sortFn);
  fans.sort(sortFn);
  mutuals.sort(sortFn);

  return {
    followers: followersList.sort(sortFn),
    following: followingList.sort(sortFn),
    notFollowingBack,
    fans,
    mutuals,
    stats: {
      followersCount: followersList.length,
      followingCount: followingList.length,
      notFollowingBackCount: notFollowingBack.length,
      fansCount: fans.length,
      mutualsCount: mutuals.length
    }
  };
}
