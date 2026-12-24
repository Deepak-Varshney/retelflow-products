/** Demo data wipes its own database first, so it only ever runs against a local one. */
export function assertLocalDatabase(uri: string | undefined): string {
  const { hostname, pathname } = new URL(uri ?? "");
  if (!["127.0.0.1", "localhost"].includes(hostname) || !/^\/rft_hospital(_review)?$/.test(pathname))
    throw new Error("Demo data only runs on the local rft_hospital or rft_hospital_review database");
  return uri!;
}
