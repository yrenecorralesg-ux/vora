import Link from 'next/link';
import { Briefcase } from 'lucide-react';
import { isSuperAdmin, requireSession } from '@/lib/auth';
import { getSupabaseServerClient } from '@/lib/supabase-server';
import { getTenantSession } from '@/lib/tenant-session';
import { isFullCrossModuleRole } from '@/lib/role-modules';

export const dynamic = 'force-dynamic';

const REASONS = {
  inactive: {
    title: 'VORA CRM no está activo para esta empresa',
    text: 'El módulo VORA CRM — Gestión Comercial debe estar contratado y activado para la empresa.',
  },
  setup: {
    title: 'VORA CRM no pudo prepararse',
    text: 'No se pudo inicializar la configuración del CRM. Verifica que las migraciones de CRM estén aplicadas en la base de datos.',
  },
  suspended: {
    title: 'La operación de la empresa está suspendida',
    text: 'Mientras la empresa esté suspendida o cancelada no se puede operar el CRM.',
  },
} as const;

export default async function CrmInactivePage({
  params,
  searchParams,
}: {
  params: { slug: string };
  searchParams: { reason?: string };
}) {
  const reason = REASONS[(searchParams.reason as keyof typeof REASONS) ?? 'inactive'] ?? REASONS.inactive;
  const session = getSupabaseServerClient();
  const user = await requireSession(session);
  const admin = user ? await isSuperAdmin(user.id, session) : false;
  const tenantSession = await getTenantSession(params.slug);
  const canOpenSettings = admin || isFullCrossModuleRole(tenantSession?.role);

  return (
    <div className="mx-auto max-w-lg rounded-2xl border border-[#E4E0D6] bg-white p-8 text-center">
      <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#285C49]/10 text-[#285C49]">
        <Briefcase className="h-6 w-6" />
      </div>
      <h1 className="text-lg font-bold text-[#1B3D2F]">{reason.title}</h1>
      <p className="mt-2 text-[13px] text-slate-600">{reason.text}</p>
      {admin ? (
        <ol className="mt-4 list-decimal space-y-1 pl-5 text-left text-[13px] text-slate-600">
          <li>
            Aplica en Supabase (SQL Editor), en orden: <code className="text-[11px]">20261207000000_vora_crm_module.sql</code> y{' '}
            <code className="text-[11px]">20261207010000_crm_core_schema.sql</code>.
          </li>
          <li>En el gestor de la empresa, contrata y activa “VORA CRM — Gestión Comercial”.</li>
        </ol>
      ) : (
        <p className="mt-4 text-[13px] text-slate-600">
          Pide al administrador de la empresa o a VORA Core que habilite el módulo CRM.
        </p>
      )}
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        {canOpenSettings ? (
          <Link href={`/t/${params.slug}/settings`} className="inline-flex h-9 items-center rounded-xl border border-[#E7E2D7] px-4 text-[13px]">
            Ir a Módulos y Ajustes
          </Link>
        ) : (
          <Link href={`/t/${params.slug}/login`} className="inline-flex h-9 items-center rounded-xl border border-[#E7E2D7] px-4 text-[13px]">
            Volver al acceso
          </Link>
        )}
        {admin && (
          <Link href="/admin/tenants" className="inline-flex h-9 items-center rounded-xl bg-[#285C49] px-4 text-[13px] font-semibold text-white">
            Abrir el gestor
          </Link>
        )}
      </div>
    </div>
  );
}
