import NextAuth from 'next-auth'

import authConfig from '@/shared/auth/config'
import { getLoginPath } from '@/shared/lib/auth-redirect'

const { auth } = NextAuth(authConfig)

function isPublicAuthRoute(pathname: string): boolean {
  return (
    pathname === '/login' ||
    pathname === '/forgot-password' ||
    pathname.startsWith('/reset-password/') ||
    pathname.startsWith('/verify-email/') ||
    pathname.startsWith('/invite/')
  )
}

export default auth((req) => {
  const isLoggedIn = !!req.auth
  const { pathname } = req.nextUrl

  // A signed-in visit to /login is redirected by the login page itself: only
  // the Node runtime can tell a revoked session from an active one, and a
  // redirect here would loop with a page that rejected the session.

  if (!isPublicAuthRoute(pathname) && !isLoggedIn) {
    // A Server Action request cannot follow a redirect to an HTML page; a
    // plain 401 lets the client classify it as an expired session.
    if (req.headers.has('next-action')) {
      return new Response(null, { status: 401 })
    }
    return Response.redirect(new URL(getLoginPath(req.nextUrl), req.nextUrl))
  }
})

// The cron route checks CRON_SECRET itself and has no session; app icons are
// fetched without cookies. Icon names end in `$` so look-alike paths such as
// `/icon.svgx` stay behind auth.
export const config = {
  matcher: [
    '/((?!api/auth|api/webhooks/resend|api/cron/|_next/static|_next/image|favicon.ico|icon\\.svg$|apple-icon\\.png$).*)',
  ],
}
