'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUpFromLine,
  BarChart2,
  BarChart3,
  Boxes,
  Briefcase,
  ChevronDown,
  ClipboardCheck,
  FileSpreadsheet,
  History,
  LayoutDashboard,
  ListTodo,
  LogOut,
  Megaphone,
  Menu,
  MessageSquare,
  Package,
  PieChart,
  Receipt,
  RefreshCw,
  ScanBarcode,
  Settings,
  ShoppingBag,
  ShoppingCart,
  Sliders,
  Store,
  TrendingUp,
  Undo2,
  UserCheck,
  UserCircle2,
  Users,
  Warehouse,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatCrmRole } from '@/lib/crm/catalog';

type NavLink = {
  label: string;
  href: string;
  icon: typeof Users;
  exact?: boolean;
  group: 'operacion' | 'crecimiento' | 'gestion';
};

export interface CrmSidebarBranding {
  primaryColor?: string;
  secondaryColor?: string;
  accentColor?: string;
  logoUrl?: string | null;
}

const CRM_LINKS: NavLink[] = [
  // Grupo 1: Operación Comercial Diaria
  { label: 'Resumen', href: '', icon: LayoutDashboard, exact: true, group: 'operacion' },
  { label: 'Clientes', href: '/customers', icon: Users, group: 'operacion' },
  { label: 'Pedidos', href: '/orders', icon: ShoppingCart, group: 'operacion' },
  { label: 'Ventas', href: '/sales', icon: TrendingUp, group: 'operacion' },
  { label: 'Seguimiento', href: '/tasks', icon: ListTodo, group: 'operacion' },
  { label: 'Captura en feria', href: '/capture', icon: Store, group: 'operacion' },

  // Grupo 2: Fidelización, Canales y Analítica
  { label: 'Pedidos automáticos', href: '/auto-orders', icon: RefreshCw, group: 'crecimiento' },
  { label: 'Segmentos', href: '/segments', icon: PieChart, group: 'crecimiento' },
  { label: 'Conversaciones', href: '/conversations', icon: MessageSquare, group: 'crecimiento' },
  { label: 'Campañas', href: '/campaigns', icon: Megaphone, group: 'crecimiento' },
  { label: 'Reportes', href: '/reports', icon: BarChart3, group: 'crecimiento' },

  // Grupo 3: Catálogo y Configuración
  { label: 'Productos', href: '/products', icon: Package, group: 'gestion' },
  { label: 'Configuración', href: '/settings', icon: Sliders, group: 'gestion' },
];

const POS_SUBMODULES = [
  { label: 'Caja y Terminal', href: '/pos', icon: Store },
  { label: 'Ventas', href: '/pos', icon: Receipt },
  { label: 'Productos', href: '/pos', icon: Package },
  { label: 'Clientes', href: '/pos', icon: Users },
  { label: 'Reportes', href: '/pos', icon: BarChart2 },
  { label: 'Personal & Roles', href: '/pos', icon: UserCheck },
  { label: 'Configuración', href: '/pos', icon: Settings },
];

const WAREHOUSE_SUBMODULES = [
  { label: 'Dashboard', href: '', icon: LayoutDashboard },
  { label: 'Catálogo', href: '/catalog', icon: Package },
  { label: 'Stock y alertas', href: '/stock', icon: Boxes },
  { label: 'Entradas', href: '/receipts', icon: ArrowDownToLine },
  { label: 'Salidas', href: '/issues', icon: ArrowUpFromLine },
  { label: 'Ajustes', href: '/adjustments', icon: ClipboardCheck },
  { label: 'Devoluciones', href: '/returns', icon: Undo2 },
  { label: 'Transferencias', href: '/transfers', icon: ArrowLeftRight },
  { label: 'Kardex', href: '/kardex', icon: History },
  { label: 'Escaneo', href: '/scan', icon: ScanBarcode },
  { label: 'Almacenes', href: '/warehouses', icon: Warehouse },
  { label: 'Importaciones', href: '/imports', icon: FileSpreadsheet },
  { label: 'Reportes', href: '/reports', icon: BarChart2 },
  { label: 'Integración POS', href: '/pos', icon: ShoppingCart },
  { label: 'Configuración', href: '/settings', icon: Settings },
];

const CLIENT_LINKS: Array<{ label: string; href: string; icon: typeof Users }> = [
  { label: 'Mi Portal', href: '/portal', icon: LayoutDashboard },
  { label: 'Hacer pedido', href: '/portal#catalogo', icon: ShoppingBag },
  { label: 'Compras automáticas', href: '/portal#recurrentes', icon: RefreshCw },
  { label: 'Mis pedidos', href: '/portal#pedidos', icon: ShoppingCart },
];

const GROUP_TITLES: Record<NavLink['group'], string> = {
  operacion: 'Comercial',
  crecimiento: 'Canales y retención',
  gestion: 'Catálogo y ajustes',
};

function Brand({
  tenantName,
  userRole,
  branding,
}: {
  tenantName: string;
  userRole?: string;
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
        <span className="text-sm font-bold tracking-tight text-white leading-tight truncate" title={tenantName}>
          {tenantName}
        </span>
        <span className="text-[11px] font-medium truncate" style={{ color: accentColor }}>
          {userRole ? formatCrmRole(userRole) : 'VORA CRM'}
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
  isClientRole,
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
  isClientRole: boolean;
  canAccessPos: boolean;
  canAccessWarehouse: boolean;
  canManageModules: boolean;
  branding?: CrmSidebarBranding;
  onNavigate?: () => void;
}) {
  const router = useRouter();
  const [crmExpanded, setCrmExpanded] = useState(true);
  const [posExpanded, setPosExpanded] = useState(false);
  const [whExpanded, setWhExpanded] = useState(false);

  const secondaryColor = branding?.secondaryColor || '#1E6B4E';
  const accentColor = branding?.accentColor || '#A9BEA5';

  const visibleLinks = CRM_LINKS.filter((l) => !hidden.includes(l.href));

  useEffect(() => {
    if (isClientRole) return;
    const t = setTimeout(() => {
      visibleLinks.forEach((l) => {
        try {
          router.prefetch(`${base}${l.href}`);
        } catch {
          // ignore
        }
      });
    }, 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, isClientRole]);

  if (isClientRole) {
    return (
      <nav aria-label="Portal de clientes" className="flex flex-1 flex-col gap-1.5 overflow-y-auto pr-1">
        {CLIENT_LINKS.map(({ label, href, icon: Icon }) => {
          const full = `${base}${href}`;
          const active = pathname === `${base}/portal` && href === '/portal';
          return (
            <Link
              key={href}
              href={full}
              onClick={onNavigate}
              className={cn(
                'flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-semibold transition-all',
                active ? 'text-white shadow-xs font-bold' : 'hover:text-white hover:bg-white/10',
              )}
              style={active ? { backgroundColor: secondaryColor } : { color: accentColor }}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="truncate">{label}</span>
            </Link>
          );
        })}
      </nav>
    );
  }

  const groups: Array<NavLink['group']> = ['operacion', 'crecimiento', 'gestion'];

  return (
    <nav aria-label="Módulos y Submódulos" className="flex flex-1 flex-col gap-1.5 overflow-y-auto pr-1">
      {/* Módulo Principal 1: CRM (activo y desplegable) */}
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
            className="ml-4 mt-1 pl-3 border-l-2 flex flex-col gap-2.5 max-h-[52vh] overflow-y-auto pr-1"
            style={{ borderColor: `color-mix(in srgb, ${secondaryColor} 50%, transparent)` }}
          >
            {groups.map((grp) => {
              const items = visibleLinks.filter((l) => l.group === grp);
              if (items.length === 0) return null;
              return (
                <div key={grp} className="space-y-0.5">
                  <p className="px-2.5 pt-1 text-[9.5px] font-bold uppercase tracking-[0.15em] text-white/45">
                    {GROUP_TITLES[grp]}
                  </p>
                  <div className="flex flex-col gap-0.5">
                    {items.map(({ label, href, icon: Icon, exact }) => {
                      const full = `${base}${href}`;
                      const active = exact
                        ? pathname === full
                        : pathname === full ||
                          pathname.startsWith(`${full}/`) ||
                          (href === '/segments' && pathname.startsWith(`${base}/predictive`)) ||
                          (href === '/settings' && pathname.startsWith(`${base}/integrations`));
                      return (
                        <Link
                          key={href}
                          href={full}
                          onMouseEnter={() => router.prefetch(full)}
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
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Módulo Principal 2: Punto de Venta (desplegable, solo si activo y con acceso) */}
      {canAccessPos && (
        <div className="flex flex-col mt-1">
          <button
            type="button"
            onClick={() => setPosExpanded((prev) => !prev)}
            className="group flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-white/80 hover:bg-white/10 hover:text-white transition-all"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Store className="h-4.5 w-4.5 shrink-0 transition-transform group-hover:scale-105" />
              <span className="truncate">Punto de Venta</span>
            </div>
            <ChevronDown
              className={cn(
                'h-4 w-4 shrink-0 transition-transform duration-200 text-white/70',
                posExpanded ? 'rotate-0' : '-rotate-90',
              )}
            />
          </button>

          {posExpanded && (
            <div
              className="ml-4 mt-1 pl-3 border-l-2 flex flex-col gap-1"
              style={{ borderColor: `color-mix(in srgb, ${secondaryColor} 50%, transparent)` }}
            >
              {POS_SUBMODULES.map((item, idx) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={`${item.label}-${idx}`}
                    href={`/t/${slug}${item.href}`}
                    onClick={onNavigate}
                    className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-white/75 hover:bg-white/10 hover:text-white transition-all"
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Módulo Principal 3: Warehouse (desplegable, solo si activo y con acceso) */}
      {canAccessWarehouse && (
        <div className="flex flex-col mt-1">
          <button
            type="button"
            onClick={() => setWhExpanded((prev) => !prev)}
            className="group flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-white/80 hover:bg-white/10 hover:text-white transition-all"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Warehouse className="h-4.5 w-4.5 shrink-0 transition-transform group-hover:scale-105" />
              <span className="truncate">Warehouse</span>
            </div>
            <ChevronDown
              className={cn(
                'h-4 w-4 shrink-0 transition-transform duration-200 text-white/70',
                whExpanded ? 'rotate-0' : '-rotate-90',
              )}
            />
          </button>

          {whExpanded && (
            <div
              className="ml-4 mt-1 pl-3 border-l-2 flex flex-col gap-1 max-h-[360px] overflow-y-auto pr-1"
              style={{ borderColor: `color-mix(in srgb, ${secondaryColor} 50%, transparent)` }}
            >
              {WAREHOUSE_SUBMODULES.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href || 'wh-home'}
                    href={`/t/${slug}/warehouse${item.href}`}
                    onClick={onNavigate}
                    className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-white/75 hover:bg-white/10 hover:text-white transition-all"
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      )}

      {canManageModules && (
        <Link
          href={`/t/${slug}/settings`}
          onClick={onNavigate}
          className="mt-1 flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-semibold text-white/80 hover:bg-white/10 hover:text-white transition-all"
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
  userRole,
  hidden = [],
  canAccessPos = false,
  canAccessWarehouse = false,
  canManageModules = false,
  branding,
}: {
  slug: string;
  tenantName: string;
  userRole?: string;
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

  const isClientRole = userRole === 'crm_client';
  const primaryBg = branding?.primaryColor || '#144D37';
  const secondaryColor = branding?.secondaryColor || '#1E6B4E';

  const handleLogout = async () => {
    try {
      await fetch(`/api/t/${slug}/logout`, { method: 'POST' });
    } catch {
      // Ignorar error de red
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
        <div className="flex flex-1 flex-col gap-5 overflow-hidden">
          <Brand tenantName={tenantName} userRole={userRole} branding={branding} />
          <NavContent
            base={base}
            slug={slug}
            pathname={pathname}
            hidden={hidden}
            isClientRole={isClientRole}
            canAccessPos={canAccessPos}
            canAccessWarehouse={canAccessWarehouse}
            canManageModules={canManageModules}
            branding={branding}
          />
        </div>

        <div className="border-t border-white/10 pt-3 space-y-1">
          <Link
            href={`/t/${slug}/profile`}
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-white/85 transition hover:bg-white/10 hover:text-white"
          >
            <UserCircle2 className="h-4 w-4 shrink-0" />
            <span>Mi perfil</span>
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-[#FCA5A5] transition hover:bg-[#B91C1C]/20 hover:text-white"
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
            <div className="flex flex-1 flex-col gap-5 overflow-hidden">
              <div className="flex items-center justify-between">
                <Brand tenantName={tenantName} userRole={userRole} branding={branding} />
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
                isClientRole={isClientRole}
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
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-[#FCA5A5] transition hover:bg-[#B91C1C]/20 hover:text-white"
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
