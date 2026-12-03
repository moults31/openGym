/* The family/social mode's switch (docs/SOCIAL.md). SOCIAL=on is the master switch and is off by
 * default: with it off there are no routes, no config block and no trace in the app.
 *
 * This is a fork feature for a private, trusted instance. Everyone with an account on the server
 * is a peer: there are no friend requests and no per-person grants. Do not turn it on where the
 * people with accounts do not already trust each other with their training summaries. */

const ON = /^(1|true|yes|on)$/i;

export function socialConfig(env = process.env) {
  return {
    on: ON.test(String(env.SOCIAL || '').trim()),
    feedDays: Math.max(1, Math.min(365, +(env.SOCIAL_FEED_DAYS || 90) || 90)),
    maxRoutines: 50,
    maxSchedules: 10,
    maxMembers: 20,
    maxShares: 200,
    historyEntries: 100,
    historyChanges: 50,
    shareDays: 30,
  };
}

/** The block GET /api/config hands a signed-in session. */
export const publicSocialConfig = c => ({ on: true, feedDays: c.feedDays });
