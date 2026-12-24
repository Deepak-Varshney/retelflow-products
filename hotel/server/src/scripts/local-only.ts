/** Demo data wipes its own database first, so it only ever runs against a local one. */
export function assertLocalDatabase(uri: string | undefined): string {
  const { hostname, pathname } = new URL(uri ?? "");
  if (!["127.0.0.1", "localhost"].includes(hostname) || !["/rft_hotel", "/rft_hotel_review"].includes(pathname)) throw new Error("Demo data only runs on the local rft_hotel or rft_hotel_review database");
  return uri!;
}

/** The live check writes a lot of test records, so it never runs against a database anyone works in. */
export function assertReviewDatabase(uri: string | undefined): string {
  const { hostname, pathname } = new URL(uri ?? "");
  if (!["127.0.0.1", "localhost"].includes(hostname) || !pathname.endsWith("_review")) throw new Error("The check only runs on a local database whose name ends in _review");
  return uri!;
}
