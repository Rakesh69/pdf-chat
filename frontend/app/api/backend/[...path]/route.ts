import type { NextRequest } from "next/server"
import { getToken } from "next-auth/jwt"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

const BACKEND_URL = process.env.BACKEND_URL ?? "http://localhost:8000"
// Endpoints that may be called without a session.
const PUBLIC = new Set(["auth/register"])

/**
 * Authenticated proxy to the FastAPI backend.
 * The browser never sees the backend JWT: it lives in the encrypted Auth.js session cookie
 * and is attached here, server-side. Bodies and responses are streamed (uploads, SSE chat).
 */
async function proxy(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params
  const joined = path.join("/")
  const secure = (req.headers.get("x-forwarded-proto") ?? req.nextUrl.protocol.replace(":", "")) === "https"
  // The backend JWT lives only inside the encrypted Auth.js cookie; read it server-side.
  const token = await getToken({ req, secret: process.env.AUTH_SECRET, secureCookie: secure })
  const accessToken = token?.accessToken

  if (!accessToken && !PUBLIC.has(joined)) {
    return Response.json({ detail: "Not authenticated" }, { status: 401 })
  }

  const headers = new Headers()
  const contentType = req.headers.get("content-type")
  if (contentType) headers.set("content-type", contentType)
  if (accessToken) headers.set("authorization", `Bearer ${accessToken}`)

  const hasBody = req.method !== "GET" && req.method !== "HEAD"
  let upstream: Response
  try {
    upstream = await fetch(`${BACKEND_URL}/api/${joined}${req.nextUrl.search}`, {
      method: req.method,
      headers,
      body: hasBody ? req.body : undefined,
      signal: req.signal,
      cache: "no-store",
      redirect: "manual",
      // required by Node's fetch when streaming a request body
      ...({ duplex: "half" } as object),
    })
  } catch {
    return Response.json({ detail: "The backend is unreachable. Is the API running?" }, { status: 502 })
  }

  const out = new Headers()
  for (const h of ["content-type", "content-disposition", "cache-control", "x-accel-buffering"]) {
    const v = upstream.headers.get(h)
    if (v) out.set(h, v)
  }
  return new Response(upstream.body, { status: upstream.status, headers: out })
}

export { proxy as GET, proxy as POST, proxy as PATCH, proxy as PUT, proxy as DELETE }
