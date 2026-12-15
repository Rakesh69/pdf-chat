import NextAuth from "next-auth"
import Credentials from "next-auth/providers/credentials"

const BACKEND_URL = process.env.BACKEND_URL ?? "http://localhost:8000"
const SESSION_DAYS = 7

export const { handlers, auth, signIn, signOut } = NextAuth({
  session: { strategy: "jwt", maxAge: SESSION_DAYS * 24 * 60 * 60 },
  pages: { signIn: "/login" },
  providers: [
    Credentials({
      credentials: { email: {}, password: {} },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) return null
        try {
          const res = await fetch(`${BACKEND_URL}/api/auth/login`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ email: credentials.email, password: credentials.password }),
            cache: "no-store",
          })
          if (!res.ok) return null
          const data = await res.json()
          return {
            id: data.user.id,
            email: data.user.email,
            name: data.user.name,
            accessToken: data.access_token,
          }
        } catch {
          return null
        }
      },
    }),
  ],
  callbacks: {
    jwt({ token, user }) {
      if (user) {
        token.accessToken = (user as { accessToken?: string }).accessToken
        token.uid = user.id
      }
      return token
    },
    session({ session, token }) {
      // NOTE: the backend access token intentionally stays in the encrypted JWT cookie only.
      // It is read server-side by the /api/backend proxy and never exposed to the browser.
      if (session.user && token.uid) session.user.id = token.uid as string
      return session
    },
  },
})
