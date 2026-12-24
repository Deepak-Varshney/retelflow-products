export const ACCESS_COOKIE = "rft_hospital_at";
export const REFRESH_COOKIE = "rft_hospital_rt";

export const cookieOptions = (maxAge: number) => ({
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production" && process.env.INSECURE_COOKIES !== "true",
  path: "/",
  maxAge,
});
