import { NextResponse } from "next/server"
import { auth } from "@/auth"

const PUBLIC_PATHS = ["/login", "/register"]

export default auth((req) => {
  const { pathname } = req.nextUrl
  const isPublic = PUBLIC_PATHS.some((p) => pathname.startsWith(p))
  const loggedIn = !!req.auth

  if (!loggedIn && !isPublic) {
    const url = new URL("/login", req.nextUrl.origin)
    if (pathname !== "/") url.searchParams.set("callbackUrl", pathname)
    return NextResponse.redirect(url)
  }
  if (loggedIn && isPublic) {
    return NextResponse.redirect(new URL("/", req.nextUrl.origin))
  }
  return NextResponse.next()
})

export const config = {
  // Skip API routes (the backend proxy handles its own auth), static files and Next internals.
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|.*\\..*).*)"],
}
