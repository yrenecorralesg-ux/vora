export const USER_ROLE_LABELS: Record<string, string> = {
  super_admin: 'Super Administrador',
  tenant_admin: 'Administrador de Empresa',
  pos_store_admin: 'Administrador de Tienda',
  pos_supervisor: 'Supervisor de Caja',
  pos_cashier: 'Cajero(a)',
  pos_sales_rep: 'Asesor de Venta',
  pos_auditor: 'Auditor POS',
  wh_manager: 'Administrador de Almacén',
  wh_supervisor: 'Supervisor de Almacén',
  wh_clerk: 'Almacenista',
  wh_scanner: 'Operador de Escaneo',
  wh_auditor: 'Auditor de Almacén',
  crm_admin: 'Administrador CRM',
  crm_supervisor: 'Supervisor CRM',
  crm_advisor: 'Asesor Comercial CRM',
  crm_client: 'Cliente (Portal)',
  member: 'Miembro',
};

export function formatUserRoleLabel(role: string | null | undefined): string {
  if (!role) return 'Usuario';
  return USER_ROLE_LABELS[role] ?? role;
}

export interface UserProfileData {
  id: string;
  email: string;
  role: string;
  role_label: string;
  tenant_name: string;
  first_name: string;
  last_name: string;
  full_name: string;
  phone: string;
  document_number: string;
  job_title: string;
  notes: string;
  created_at: string | null;
  has_pos_pin?: boolean;
}

export function getUserInitials(name: string | null | undefined, email?: string | null): string {
  const source = (name || email || 'US').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase() || 'US';
}

export function splitFullName(fullName: string): { firstName: string; lastName: string } {
  const clean = fullName.trim().replace(/\s+/g, ' ');
  if (!clean) return { firstName: '', lastName: '' };
  const idx = clean.indexOf(' ');
  if (idx === -1) return { firstName: clean, lastName: '' };
  return {
    firstName: clean.slice(0, idx).trim(),
    lastName: clean.slice(idx + 1).trim(),
  };
}

export function extractUserProfileFromAuthUser(
  authUser: {
    id: string;
    email?: string | null;
    created_at?: string | null;
    user_metadata?: Record<string, unknown> | null;
  } | null,
  extra: {
    userId: string;
    email?: string | null;
    role: string;
    tenantName: string;
    hasPosPin?: boolean;
  },
): UserProfileData {
  const meta = (authUser?.user_metadata ?? {}) as Record<string, unknown>;
  const email = (authUser?.email ?? extra.email ?? '').trim();
  const rawFull =
    (typeof meta.full_name === 'string' && meta.full_name.trim()) ||
    (typeof meta.name === 'string' && meta.name.trim()) ||
    (email ? email.split('@')[0] : 'Usuario');

  const metaFirst = typeof meta.first_name === 'string' ? meta.first_name.trim() : '';
  const metaLast = typeof meta.last_name === 'string' ? meta.last_name.trim() : '';

  let firstName = metaFirst;
  let lastName = metaLast;
  if (!firstName && !lastName) {
    const split = splitFullName(rawFull);
    firstName = split.firstName;
    lastName = split.lastName;
  }
  const fullName = [firstName, lastName].filter(Boolean).join(' ').trim() || rawFull;

  return {
    id: authUser?.id ?? extra.userId,
    email,
    role: extra.role,
    role_label: formatUserRoleLabel(extra.role),
    tenant_name: extra.tenantName,
    first_name: firstName,
    last_name: lastName,
    full_name: fullName,
    phone: typeof meta.phone === 'string' ? meta.phone.trim() : '',
    document_number:
      typeof meta.document_number === 'string' ? meta.document_number.trim() : '',
    job_title: typeof meta.job_title === 'string' ? meta.job_title.trim() : '',
    notes: typeof meta.profile_notes === 'string' ? meta.profile_notes.trim() : '',
    created_at: authUser?.created_at ?? null,
    has_pos_pin: extra.hasPosPin,
  };
}
