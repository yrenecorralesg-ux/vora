'use client';

import React from 'react';
import { KeyRound } from 'lucide-react';
import { usePos } from './pos-context';
import { UserProfilePanel } from '@/components/user-profile-panel';
import { Button } from '@/components/ui/button';

export function PosViewProfile() {
  const {
    activeTenantSlug,
    reloadStaff,
    showNotification,
    setIsOperatorModalOpen,
    me,
  } = usePos();

  return (
    <div className="space-y-4">
      <UserProfilePanel
        slug={activeTenantSlug}
        onSaved={async (profile) => {
          await reloadStaff();
          showNotification(
            'Perfil actualizado',
            `Tu nombre ahora aparece como ${profile.full_name} en caja, ventas y reportes.`,
            'success',
          );
        }}
        extraHeaderAction={
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setIsOperatorModalOpen(true)}
            className="h-9 gap-1.5 rounded-xl border-[#DCE3DF] bg-white px-3 text-xs font-semibold text-[#111827] hover:bg-[#F6F5F0]"
          >
            <KeyRound className="h-3.5 w-3.5 text-[#1E6B4E]" />
            <span>{me?.has_pin ? 'Gestionar mi PIN POS' : 'Configurar PIN POS'}</span>
          </Button>
        }
      />
    </div>
  );
}
