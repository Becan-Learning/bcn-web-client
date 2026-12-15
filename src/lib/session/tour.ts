/* "Has seen the tour" per account on this device: there is no field on the server for this, so it is kept in `localStorage` under a key that includes the account id
   (two students on one browser do not inherit what the other saw). Storage may throw (private mode, blocked site data): reading counts as
   "has not seen" and writing is dropped, and "once" holds within the current page through the component's state. */

export const tourKey = (accountId: string) => `becan:session-tour:${accountId}`;

export function hasSeenTour(accountId: string): boolean {
  try {
    return localStorage.getItem(tourKey(accountId)) === "1";
  } catch {
    return false;
  }
}

export function markTourSeen(accountId: string): void {
  try {
    localStorage.setItem(tourKey(accountId), "1");
  } catch {
    /* Storage is blocked — the tour is shown once on this page only. */
  }
}
