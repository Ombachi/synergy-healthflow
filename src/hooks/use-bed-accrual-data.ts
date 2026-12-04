import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { AccrualBed, AccrualWard } from "@/lib/bed-accrual";

/** Bed → ward → nightly rate lookup used to show running bed charges on open bills. */
export function useBedRates(bedIds: string[]) {
  const key = Array.from(new Set(bedIds)).sort().join(",");
  return useQuery({
    queryKey: ["bed-rates", key],
    enabled: key.length > 0,
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const { data: beds, error: be } = await supabase.from("beds" as never).select("id, ward_id").in("id", key.split(",") as never);
      if (be) throw be;
      const bedRows = (beds as unknown as AccrualBed[]) ?? [];
      const wardIds = Array.from(new Set(bedRows.map((b) => b.ward_id).filter(Boolean))) as string[];
      if (wardIds.length === 0) return { beds: bedRows, wards: [] as AccrualWard[] };
      const { data: wards, error: we } = await supabase.from("wards" as never).select("id, daily_bed_rate_cents").in("id", wardIds as never);
      if (we) throw we;
      return { beds: bedRows, wards: (wards as unknown as AccrualWard[]) ?? [] };
    },
  });
}
