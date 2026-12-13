// Where sign-in and sign-up send someone afterwards: back where they were.
// Without this, a Google sign-up lands on the homepage.

/** Finder results kept in the tab, because their address is too long to pass along. */
export const RESUME_KEY = "gw:resume-results";

/** The typed note and city for those results. Kept in the tab only, never in an address. */
export const RESUME_NOTE_KEY = "gw:resume-note";

/** The answers given so far, before there are any results. Kept in the tab only. */
export const RESUME_ANSWERS_KEY = "gw:resume-answers";

// Loading the sign-in code rebuilds the page under it. This tells the finder that
// it's being rebuilt, not opened afresh, so it picks up where the shopper was.
let finderRebuilding = false;

export function markFinderRebuild() {
  if (window.location.pathname === "/wizard") finderRebuilding = true;
}

/** True once per rebuild. */
export function takeFinderRebuild(): boolean {
  const was = finderRebuilding;
  finderRebuilding = false;
  return was;
}

export function signInRedirect(path?: string) {
  let back = path ?? window.location.pathname + window.location.search;
  if (!path && window.location.pathname === "/wizard") {
    back = new URLSearchParams(window.location.search).has("r") ? "/wizard?resume=1" : "/wizard?resume=answers";
  }
  return { forceRedirectUrl: back, signUpForceRedirectUrl: back };
}
