let pending: Promise<void> = Promise.resolve();

/* The save response resets the cookie; sign-out waits for the response so the account does not end up signed in again. */
export function runSettingsAuthMutation<T>(mutation: () => Promise<T>): Promise<T> {
  const result = pending.then(mutation);
  pending = result.then(() => undefined, () => undefined);
  return result;
}
