/* Only the account cookie and the student's address cross to the server. */
export function studentHeaders(incoming: Pick<Headers, "get">): Headers {
  const forwarded = new Headers();
  for (const name of ["cookie", "x-forwarded-for"]) {
    const value = incoming.get(name);
    if (value) forwarded.set(name, value);
  }
  return forwarded;
}
