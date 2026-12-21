import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { authorizeTenantApi } from '@/lib/tenant-api-auth';
import { getSupabaseServiceClient } from '@/lib/supabase-server';
import { setTenantSessionCookie } from '@/lib/tenant-session';
import { extractUserProfileFromAuthUser } from '@/lib/user-profile';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const updateProfileSchema = z.object({
  first_name: z.string().trim().min(1, 'El nombre es obligatorio.').max(80),
  last_name: z.string().trim().max(80).optional().default(''),
  phone: z.string().trim().max(40).optional().default(''),
  document_number: z.string().trim().max(40).optional().default(''),
  job_title: z.string().trim().max(80).optional().default(''),
  notes: z.string().trim().max(300).optional().default(''),
});

const changePasswordSchema = z.object({
  action: z.literal('change_password'),
  current_password: z.string().min(1, 'Ingresa tu contraseña actual.'),
  new_password: z
    .string()
    .min(6, 'La nueva contraseña debe tener al menos 6 caracteres.')
    .max(128),
});

export async function GET(
  _req: NextRequest,
  { params }: { params: { slug: string } },
) {
  const auth = await authorizeTenantApi(params.slug);
  if (!auth.ok) return auth.response;

  const service = getSupabaseServiceClient();
  const { tenantId, userId, role, email } = auth.access;

  const [userRes, tenantRes, pinRes] = await Promise.all([
    service.auth.admin.getUserById(userId),
    service
      .from('tenants')
      .select('commercial_name')
      .eq('id', tenantId)
      .maybeSingle(),
    service
      .from('pos_staff_pins')
      .select('auth_user_id')
      .eq('tenant_id', tenantId)
      .eq('auth_user_id', userId)
      .maybeSingle(),
  ]);

  const profile = extractUserProfileFromAuthUser(userRes.data?.user ?? null, {
    userId,
    email,
    role,
    tenantName: tenantRes.data?.commercial_name || params.slug,
    hasPosPin: Boolean(pinRes.data),
  });

  return NextResponse.json({ ok: true, profile });
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: { slug: string } },
) {
  const auth = await authorizeTenantApi(params.slug);
  if (!auth.ok) return auth.response;

  const raw = await req.json().catch(() => null);
  const parsed = updateProfileSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message || 'Datos de perfil inválidos.' },
      { status: 400 },
    );
  }

  const service = getSupabaseServiceClient();
  const { tenantId, userId, role, email } = auth.access;
  const d = parsed.data;
  const fullName = [d.first_name, d.last_name].filter(Boolean).join(' ').trim();

  const [userRes, tenantRes, pinRes] = await Promise.all([
    service.auth.admin.getUserById(userId),
    service
      .from('tenants')
      .select('commercial_name')
      .eq('id', tenantId)
      .maybeSingle(),
    service
      .from('pos_staff_pins')
      .select('auth_user_id')
      .eq('tenant_id', tenantId)
      .eq('auth_user_id', userId)
      .maybeSingle(),
  ]);

  if (userRes.error || !userRes.data?.user) {
    return NextResponse.json(
      { ok: false, error: 'No se pudo cargar tu cuenta de usuario.' },
      { status: 404 },
    );
  }

  const existingMeta = (userRes.data.user.user_metadata ?? {}) as Record<string, unknown>;
  const nextMetadata: Record<string, unknown> = {
    ...existingMeta,
    first_name: d.first_name,
    last_name: d.last_name,
    full_name: fullName,
    name: fullName,
    phone: d.phone,
    document_number: d.document_number,
    job_title: d.job_title,
    profile_notes: d.notes,
  };

  const { data: updatedRes, error: updateErr } = await service.auth.admin.updateUserById(userId, {
    user_metadata: nextMetadata,
  });

  if (updateErr || !updatedRes?.user) {
    return NextResponse.json(
      { ok: false, error: updateErr?.message || 'No se pudo actualizar el perfil.' },
      { status: 500 },
    );
  }

  const profile = extractUserProfileFromAuthUser(updatedRes.user, {
    userId,
    email: updatedRes.user.email ?? email,
    role,
    tenantName: tenantRes.data?.commercial_name || params.slug,
    hasPosPin: Boolean(pinRes.data),
  });

  const response = NextResponse.json({ ok: true, profile });
  setTenantSessionCookie(response, params.slug, {
    userId,
    email: profile.email || email || '',
    name: profile.full_name,
    role,
    tenantId,
    slug: params.slug,
  });

  return response;
}

export async function POST(
  req: NextRequest,
  { params }: { params: { slug: string } },
) {
  const auth = await authorizeTenantApi(params.slug);
  if (!auth.ok) return auth.response;

  const raw = await req.json().catch(() => null);
  const parsed = changePasswordSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message || 'Solicitud inválida.' },
      { status: 400 },
    );
  }

  const service = getSupabaseServiceClient();
  const { userId } = auth.access;
  const { data: userRes, error: userErr } = await service.auth.admin.getUserById(userId);
  const userEmail = userRes?.user?.email;
  if (userErr || !userEmail) {
    return NextResponse.json(
      { ok: false, error: 'No se pudo verificar el correo de tu cuenta.' },
      { status: 400 },
    );
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseAnonKey) {
    return NextResponse.json(
      { ok: false, error: 'Servicio de autenticación no disponible.' },
      { status: 500 },
    );
  }

  const verifier = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error: signInErr } = await verifier.auth.signInWithPassword({
    email: userEmail,
    password: parsed.data.current_password,
  });
  if (signInErr) {
    return NextResponse.json(
      { ok: false, error: 'La contraseña actual es incorrecta.' },
      { status: 401 },
    );
  }

  const { error: pwdErr } = await service.auth.admin.updateUserById(userId, {
    password: parsed.data.new_password,
  });
  if (pwdErr) {
    return NextResponse.json(
      { ok: false, error: pwdErr.message || 'No se pudo actualizar la contraseña.' },
      { status: 500 },
    );
  }

  return NextResponse.json({ ok: true, message: 'Contraseña actualizada correctamente.' });
}
