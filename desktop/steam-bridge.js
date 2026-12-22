'use strict';

/**
 * Optional Steamworks adapter (for W5 Steam integration via steamworks.js).
 * Runs as a safe no-op when steamworks.js or Steam client is unavailable so
 * offline development and CI tests never fail.
 */

const ENDING_ACHIEVEMENT_MAP = {
  burnout: 'ACH_ENDING_BURNOUT',
  freedom: 'ACH_ENDING_FREEDOM',
  manager: 'ACH_ENDING_MANAGER',
  ontime: 'ACH_ENDING_ONTIME',
  firehero: 'ACH_ENDING_FIREHERO',
  survivor: 'ACH_ENDING_SURVIVOR',
};

function createSteamBridge() {
  let client = null;
  let active = false;

  try {
    // Lazy-require so dev/CI environments without steamworks.js still work
    const steamworks = require('steamworks.js');
    const appId = process.env.STEAM_APP_ID ? Number(process.env.STEAM_APP_ID) : undefined;
    client = appId ? steamworks.init(appId) : steamworks.init();
    active = Boolean(client);
  } catch {
    active = false;
  }

  return {
    isActive() {
      return active;
    },

    unlockAchievement(id) {
      if (!active || !id) return false;
      try {
        return Boolean(client.achievement.activate(id));
      } catch {
        return false;
      }
    },

    syncProfileAchievements(profile) {
      if (!active || !profile || !Array.isArray(profile.unlockedEndings)) return [];
      const unlocked = [];
      for (const endingId of profile.unlockedEndings) {
        const achId = ENDING_ACHIEVEMENT_MAP[endingId];
        if (achId && this.unlockAchievement(achId)) {
          unlocked.push(achId);
        }
      }
      return unlocked;
    },
  };
}

module.exports = {
  ENDING_ACHIEVEMENT_MAP,
  createSteamBridge,
};
