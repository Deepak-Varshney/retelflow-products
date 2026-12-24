import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE, cookieOptions, REFRESH_COOKIE } from "@/lib/cookies";
import { PUBLIC_PATHS } from "@/lib/public-paths";

const API_URL = process.env.API_URL || "http://localhost:5102/api";
const OPEN = ["/login", "/logout", ...PUBLIC_PATHS];

/** Keeps the session alive and sends signed-out visitors to the login page. */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const refreshToken = request.cookies.get(REFRESH_COOKIE)?.value;
  const signedIn = request.cookies.has(ACCESS_COOKIE);

  if (pathname === "/login" && signedIn) return NextResponse.redirect(new URL("/", request.url));
  if (OPEN.some((path) => pathname === path || pathname.startsWith(`${path}/`)) || signedIn) return NextResponse.next();
  if (!refreshToken) return NextResponse.redirect(new URL("/login", request.url));

  const res = await fetch(`${API_URL}/auth/refresh`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refreshToken }),
    cache: "no-store",
  }).catch(() => null);
  if (res?.status === 401) return NextResponse.redirect(new URL("/logout", request.url));
  if (!res?.ok) return new NextResponse("The server is not responding. Refresh this page in a moment.", { status: 503 });

  const { data } = await res.json();
  request.cookies.set(ACCESS_COOKIE, data.accessToken);
  const response = NextResponse.next({ request });
  response.cookies.set(ACCESS_COOKIE, data.accessToken, cookieOptions(data.accessExpiresIn - 60));
  return response;
}

export const config = { matcher: ["/((?!_next/static|_next/image|.*\\.(?:png|svg|ico|jpg|webp|webmanifest)$).*)"] };
