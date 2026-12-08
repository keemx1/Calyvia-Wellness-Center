import { statSync } from 'fs';

/**
 * Which build is running.
 *
 * The compile time is read from this file's own modified time, so it needs no
 * build argument, no environment variable and no extra build step: the code
 * that answers is the code that was compiled, and it cannot report a time
 * other than when it was built. A container serving a stale image therefore
 * cannot claim to be fresh.
 *
 * The commit is taken from whatever the host provides. Coolify exports
 * SOURCE_COMMIT for git-based deployments; the others are common elsewhere.
 * It is null rather than invented when nothing supplies one.
 */
const commit =
  process.env.SOURCE_COMMIT ||
  process.env.COOLIFY_GIT_COMMIT_SHA ||
  process.env.GIT_SHA ||
  process.env.COMMIT_SHA ||
  null;

const compiledAt = (() => {
  try {
    return statSync(__filename).mtime.toISOString();
  } catch {
    return null;
  }
})();

const startedAt = new Date().toISOString();

export const BUILD_INFO = {
  /** The commit the image was built from, when the host tells us. */
  commit,
  /** When this code was compiled. This is what proves a deploy landed. */
  compiledAt,
  /** When the process started, so a restart is visible too. */
  startedAt,
};

/** Seconds the process has been up, rounded. */
export const uptimeSeconds = (): number => Math.round(process.uptime());
