/** Demo data wipes its own organisations first, so it only ever runs against a local database. `rft_school_review` is for scripts/check.ts. */
export function assertLocalDatabase(uri: string | undefined): string {
  const { hostname, pathname } = new URL(uri ?? "");
  if (!["127.0.0.1", "localhost"].includes(hostname) || !["/rft_school", "/rft_school_review"].includes(pathname)) throw new Error("Demo data only runs on the local rft_school database");
  return uri!;
}
