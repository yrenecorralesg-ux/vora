import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

/** Shape of the cookies @supabase/ssr passes to `setAll` (same as its `SetAllCookies` parameter). */
type SupabaseCookieToSet = { name: string; value: string; options: CookieOptions };

export async function POST(request: NextRequest) {
  let body: { email?: unknown; password?: unknown };

  try {
    body = (await request.json()) as { email?: unknown; password?: unknown };
  } catch {
    return NextResponse.json({ error: 'Datos de acceso inválidos.' }, { status: 400 });
  }

  if (typeof body.email !== 'string' || typeof body.password !== 'string') {
    return NextResponse.json({ error: 'Datos de acceso inválidos.' }, { status: 400 });
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    return NextResponse.json(
      { error: 'Configuración de autenticación incompleta.' },
      { status: 503 },
    );
  }

  const cookiesToSet: Array<{
    name: string;
    value: string;
    options?: Record<string, unknown>;
  }> = [];
  const supabase = createServerClient(
    supabaseUrl,
    supabaseAnonKey,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(nextCookies: SupabaseCookieToSet[]) {
          cookiesToSet.push(...nextCookies);
        },
      },
      global: {
        fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 8000);
          try {
            return await fetch(input, { ...init, signal: controller.signal });
          } finally {
            clearTimeout(timer);
          }
        },
      },
    },
  );

  let data: Awaited<ReturnType<typeof supabase.auth.signInWithPassword>>['data'] | null = null;
  let error: Awaited<ReturnType<typeof supabase.auth.signInWithPassword>>['error'] | null = null;
  try {
    const result = await supabase.auth.signInWithPassword({
      email: body.email.trim(),
      password: body.password,
    });
    data = result.data;
    error = result.error;
  } catch (err) {
    console.error('[auth/login] Unexpected auth error:', err);
    return NextResponse.json(
      { error: 'No se pudo conectar con el servicio de autenticación.' },
      { status: 503 },
    );
  }

  if (error || !data?.session) {
    console.error('[auth/login] Supabase auth error:', error?.message || 'No session');
    const isNetworkError =
      error?.name === 'AuthRetryableFetchError' ||
      error?.status === 0 ||
      /fetch failed|abort|timeout/i.test(error?.message || '');
    if (isNetworkError) {
      return NextResponse.json(
        { error: 'Servicio de autenticación no disponible. Verifica Supabase.' },
        { status: 503 },
      );
    }
    return NextResponse.json(
      { error: error?.message || 'Email o contraseña incorrectos.' },
      { status: 401 },
    );
  }

  const response = NextResponse.json({ session: data.session });
  cookiesToSet.forEach(({ name, value, options }) => {
    response.cookies.set(name, value, options);
  });
  return response;
}
