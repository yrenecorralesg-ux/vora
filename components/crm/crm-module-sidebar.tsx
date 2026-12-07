'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Briefcase,
  ChevronDown,
  LayoutDashboard,
  ListTodo,
  LogOut,
  Megaphone,
  Menu,
  MessageSquare,
  Package,
  PieChart,
  PlugZap,
  RefreshCw,
  Settings,
  ShoppingCart,
  Sliders,
  Sparkles,
  Store,
  TrendingUp,
  UserCheck,
  Users,
  Warehouse,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';

type NavLink = { label: string; href: string; icon: typeof Users; exact?: boolean };

export interface CrmSidebarBranding {
  primaryColor?: string;
  secondaryColor?: string;
  accentColor?: string;
  logoUrl?: string | null;
}

const CRM_LINKS: NavLink[] = [
  { label: 'Resumen', href: '', icon: LayoutDashboard, exact: true },
  { label: 'Clientes 360°', href: '/customers', icon: Users },
  { label: 'Ventas / Pipeline', href: '/sales', icon: TrendingUp },
  { label: 'Tareas', href: '/tasks', icon: ListTodo },
  { label: 'Segmentos', href: '/segments', icon: PieChart },
  { label: 'Pedidos', href: '/orders', icon: ShoppingCart },
  { label: 'Recurrentes', href: '/auto-orders', icon: RefreshCw },
  { label: 'Ferias / QR', href: '/capture', icon: Store },
  { label: 'Catálogo', href: '/products', icon: Package },
  { label: 'Conversaciones', href: '/conversations', icon: MessageSquare },
  { label: 'Campañas', href: '/campaigns', icon: Megaphone },
  { label: 'Predictivo', href: '/predictive', icon: Sparkles },
  { label: 'Integraciones', href: '/integrations', icon: PlugZap },
  { label: 'Portal Cliente', href: '/portal', icon: UserCheck },
  { label: 'Políticas CRM', href: '/settings', icon: Sliders },
];

function Brand({
  tenantName,
  branding,
}: {
  tenantName: string;
  branding?: CrmSidebarBranding;
}) {
  const secondaryColor = branding?.secondaryColor || '#1E6B4E';
  const accentColor = branding?.accentColor || '#A9BEA5';

  return (
    <div className="flex items-center gap-3 px-1 pt-1 pb-3 border-b border-white/10">
      {branding?.logoUrl ? (
        <div className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-white shadow-sm p-1">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={branding.logoUrl} alt={tenantName} className="h-full w-full object-contain" />
        </div>
      ) : (
        <div
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl text-white shadow-sm font-black text-sm uppercase"
          style={{ backgroundColor: secondaryColor }}
        >
          {tenantName.slice(0, 2).toUpperCase()}
        </div>
      )}
      <div className="flex flex-col min-w-0">
        <span className="text-base font-bold tracking-tight text-white leading-tight truncate" title={tenantName}>
          {tenantName}
        </span>
        <span className="text-[11px] font-medium truncate" style={{ color: accentColor }}>
          VORA CRM
        </span>
      </div>
    </div>
  );
}

function NavContent({
  base,
  slug,
  pathname,
  hidden,
  canAccessPos,
  canAccessWarehouse,
  canManageModules,
  branding,
  onNavigate,
}: {
  base: string;
  slug: string;
  pathname: string;
  hidden: string[];
  canAccessPos: boolean;
  canAccessWarehouse: boolean;
  canManageModules: boolean;
  branding?: CrmSidebarBranding;
  onNavigate?: () => void;
}) {
  const [crmExpanded, setCrmExpanded] = useState(true);
  const secondaryColor = branding?.secondaryColor || '#1E6B4E';
  const accentColor = branding?.accentColor || '#A9BEA5';
  const activeCrmLinks = CRM_LINKS.filter((l) => !hidden.includes(l.href));

  return (
    <nav aria-label="Módulos CRM" className="flex flex-1 flex-col gap-1.5 overflow-y-auto pr-1">
      <div className="flex flex-col">
        <button
          type="button"
          onClick={() => setCrmExpanded((prev) => !prev)}
          className="group flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold bg-white/15 text-white shadow-xs transition-all"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Briefcase className="h-4.5 w-4.5 shrink-0 transition-transform group-hover:scale-105" />
            <span className="truncate">CRM</span>
          </div>
          <ChevronDown
            className={cn(
              'h-4 w-4 shrink-0 transition-transform duration-200 text-white/70',
              crmExpanded ? 'rotate-0' : '-rotate-90',
            )}
          />
        </button>

        {crmExpanded && (
          <div
            className="ml-4 mt-1 pl-3 border-l-2 flex flex-col gap-1 max-h-[55vh] overflow-y-auto pr-1"
            style={{ borderColor: `color-mix(in srgb, ${secondaryColor} 50%, transparent)` }}
          >
            {activeCrmLinks.map(({ label, href, icon: Icon, exact }) => {
              const full = `${base}${href}`;
              const active = exact ? pathname === full : pathname === full || pathname.startsWith(`${full}/`);
              return (
                <Link
                  key={href}
                  href={full}
                  onClick={onNavigate}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold transition-all',
                    active ? 'text-white shadow-xs font-bold' : 'hover:text-white hover:bg-white/10',
                  )}
                  style={active ? { backgroundColor: secondaryColor } : { color: accentColor }}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{label}</span>
                </Link>
              );
            })}
          </div>
        )}
      </div>

      {canAccessPos && (
        <Link
          href={`/t/${slug}/pos`}
          onClick={onNavigate}
          className="mt-1 flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-semibold text-white/80 hover:bg-white/10 hover:text-white transition-all"
        >
          <Store className="h-4.5 w-4.5 shrink-0" />
          <span className="truncate">Punto de Venta</span>
        </Link>
      )}

      {canAccessWarehouse && (
        <Link
          href={`/t/${slug}/warehouse`}
          onClick={onNavigate}
          className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-semibold text-white/80 hover:bg-white/10 hover:text-white transition-all"
        >
          <Warehouse className="h-4.5 w-4.5 shrink-0" />
          <span className="truncate">Warehouse</span>
        </Link>
      )}

      {canManageModules && (
        <Link
          href={`/t/${slug}/settings`}
          onClick={onNavigate}
          className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-semibold text-white/80 hover:bg-white/10 hover:text-white transition-all"
        >
          <Settings className="h-4.5 w-4.5 shrink-0" />
          <span className="truncate">Módulos y Ajustes</span>
        </Link>
      )}
    </nav>
  );
}

export function CrmModuleSidebar({
  slug,
  tenantName,
  hidden = [],
  canAccessPos = false,
  canAccessWarehouse = false,
  canManageModules = false,
  branding,
}: {
  slug: string;
  tenantName: string;
  hidden?: string[];
  canAccessPos?: boolean;
  canAccessWarehouse?: boolean;
  canManageModules?: boolean;
  branding?: CrmSidebarBranding;
}) {
  const pathname = usePathname() ?? '';
  const base = `/t/${slug}/crm`;
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [pathname]);

  const primaryBg = branding?.primaryColor || '#144D37';
  const secondaryColor = branding?.secondaryColor || '#1E6B4E';

  const handleLogout = async () => {
    try {
      await fetch(`/api/t/${slug}/logout`, { method: 'POST' });
    } catch {
      // Ignorar error de red en logout local
    }
    window.location.href = `/t/${slug}/login`;
  };

  return (
    <>
      <aside
        className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col justify-between border-r border-white/10 p-4 text-white shadow-xl md:flex print:hidden z-20"
        style={{
          backgroundColor: primaryBg,
          borderColor: `color-mix(in srgb, ${secondaryColor} 25%, transparent)`,
        }}
      >
        <div className="flex flex-col gap-5 overflow-hidden">
          <Brand tenantName={tenantName} branding={branding} />
          <NavContent
            base={base}
            slug={slug}
            pathname={pathname}
            hidden={hidden}
            canAccessPos={canAccessPos}
            canAccessWarehouse={canAccessWarehouse}
            canManageModules={canManageModules}
            branding={branding}
          />
        </div>

        <div className="border-t border-white/10 pt-3">
          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-[#F87171] transition hover:bg-[#B91C1C]/20 hover:text-white"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            <span>Cerrar sesión</span>
          </button>
        </div>
      </aside>

      <div
        className="sticky top-0 z-30 flex items-center justify-between px-4 py-3 text-white md:hidden print:hidden border-b border-white/10"
        style={{ backgroundColor: primaryBg }}
      >
        <div className="flex items-center gap-3">
          <button
            type="button"
            aria-label="Abrir menú CRM"
            onClick={() => setOpen(true)}
            className="rounded-lg p-1.5 hover:bg-white/10"
          >
            <Menu className="h-5 w-5" />
          </button>
          <span className="truncate font-bold">{tenantName}</span>
        </div>
        <span
          className="text-[10px] uppercase tracking-wider font-semibold"
          style={{ color: branding?.accentColor || '#A9BEA5' }}
        >
          CRM
        </span>
      </div>

      {open && (
        <div className="fixed inset-0 z-50 md:hidden">
          <button
            type="button"
            aria-label="Cerrar menú"
            className="absolute inset-0 bg-black/50"
            onClick={() => setOpen(false)}
          />
          <aside
            className="absolute inset-y-0 left-0 flex w-64 flex-col justify-between p-4 text-white shadow-xl"
            style={{ backgroundColor: primaryBg }}
          >
            <div className="flex flex-col gap-5 overflow-hidden">
              <div className="flex items-center justify-between">
                <Brand tenantName={tenantName} branding={branding} />
                <button
                  type="button"
                  aria-label="Cerrar menú"
                  onClick={() => setOpen(false)}
                  className="rounded-lg p-1.5 hover:bg-white/10"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <NavContent
                base={base}
                slug={slug}
                pathname={pathname}
                hidden={hidden}
                canAccessPos={canAccessPos}
                canAccessWarehouse={canAccessWarehouse}
                canManageModules={canManageModules}
                branding={branding}
                onNavigate={() => setOpen(false)}
              />
            </div>
            <div className="border-t border-white/10 pt-3">
              <button
                type="button"
                onClick={handleLogout}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-[#F87171] transition hover:bg-[#B91C1C]/20 hover:text-white"
              >
                <LogOut className="h-4 w-4 shrink-0" />
                <span>Cerrar sesión</span>
              </button>
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
