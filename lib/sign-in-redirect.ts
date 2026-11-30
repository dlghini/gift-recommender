// Where sign-in and sign-up send someone afterwards: back where they were.
// Without this, a Google sign-up lands on the homepage.

/** Finder results kept in the tab, because their address is too long to pass along. */
export const RESUME_KEY = "gw:resume-results";

export function signInRedirect(path?: string) {
  let back = path ?? window.location.pathname + window.location.search;
  if (!path && window.location.pathname === "/wizard" && new URLSearchParams(window.location.search).has("r")) {
    back = "/wizard?resume=1";
  }
  return { forceRedirectUrl: back, signUpForceRedirectUrl: back };
}
