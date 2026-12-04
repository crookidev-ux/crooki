"use client";

import { useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/client";
import { toast } from "sonner";
import { Switch } from "./controls";

// Per-row switch on the admin coupon list. Coupons are never deleted, only
// turned off; the checkout stops accepting an inactive code.
export default function CouponActiveToggle({ id, code, initialActive }: { id: string; code: string; initialActive: boolean }) {
  const router = useRouter();
  const [active, setActive] = useState(initialActive);
  const [saving, setSaving] = useState(false);

  const handleToggle = async (next: boolean) => {
    if (saving) return;
    setActive(next);
    setSaving(true);

    const supabase = createClient();
    const { data, error } = await supabase.from("coupons").update({ active: next }).eq("id", id).select("id");

    if (error || !data?.length) {
      setActive(!next);
      toast.error(error ? `Error: ${error.message}` : "No se guardó: revisa tu sesión.");
    } else {
      toast.success(next ? `Cupón ${code} activo` : `Cupón ${code} desactivado`);
      router.refresh();
    }
    setSaving(false);
  };

  return (
    <span className="inline-flex items-center gap-2">
      <Switch checked={active} onChange={handleToggle} disabled={saving} label={`Cupón activo: ${code}`} />
      <span className="adm-sub w-16" aria-hidden="true">
        {active ? "Activo" : "Inactivo"}
      </span>
    </span>
  );
}
