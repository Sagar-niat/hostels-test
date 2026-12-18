import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@shared/contexts/AuthContext';
import { isSupabaseConfigured, supabase } from '@shared/lib/supabase';
import { PREVIEW_RESIDENTS } from '@shared/lib/previewData';
import type { Resident } from '@shared/types/database';

export function useResidentContext() {
  const { user, activeTenant, isPreviewMode } = useAuth();

  return useQuery({
    queryKey: ['resident_self', user?.id, activeTenant?.id, isPreviewMode],
    enabled: Boolean((isSupabaseConfigured || isPreviewMode) && user?.id && activeTenant?.id),
    queryFn: async () => {
      if (isPreviewMode) {
        return PREVIEW_RESIDENTS[0];
      }
      const { data, error } = await supabase
        .from('residents')
        .select(
          '*, guardians(*), allocations:resident_allocations(*, room:rooms(id, room_number, building_id), bed:beds(id, bed_label))',
        )
        .eq('tenant_id', activeTenant!.id)
        .eq('user_id', user!.id)
        .maybeSingle();

      if (error) throw error;
      return (data as unknown as Resident | null) ?? null;
    },
  });
}
