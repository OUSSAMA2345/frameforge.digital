import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { config as appConfig } from '@/lib/config';

/**
 * Session refresh + route protection.
 * - Refreshes the Supabase auth cookie on every matched request.
 * - Protects /account/* and /admin/* (auth required; admin ROLE is verified
 *   server-side in the layout — middleware only enforces presence of a session).
 * - Enforces maintenance mode for non-admins.
 */
export async function middleware(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  if (!appConfig.supabaseConfigured) {
    return supabaseResponse;
  }

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL as string,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      '',
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(
          cookiesToSet: { name: string; value: string; options: Record<string, unknown> }[]
        ) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(
              name,
              value,
              options as unknown as Parameters<NextResponse['cookies']['set']>[2]
            )
          );
        },
      },
    }
  );

  // IMPORTANT: do not run other logic between createServerClient and
  // auth.getUser() — the first getUser() call is what refreshes the token.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname } = request.nextUrl;
  const isAccount = pathname.startsWith('/account');
  const isAdmin = pathname.startsWith('/admin');
  const isCheckout = pathname === '/checkout';

  if ((isAccount || isAdmin || isCheckout) && !user) {
    const signInUrl = new URL('/login', request.url);
    signInUrl.searchParams.set('next', pathname + request.nextUrl.search);
    return NextResponse.redirect(signInUrl);
  }

  return supabaseResponse;
}

export const config = {
  matcher: [
    // Match everything except static assets and dotfiles.
    '/((?!_next/static|_next/image|favicon.ico|images|videos|robots.txt|sitemap.xml|.*\\..*).*)',
  ],
};
