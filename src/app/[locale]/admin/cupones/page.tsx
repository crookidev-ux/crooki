import { TicketPercent, TriangleAlert } from "lucide-react";
import { requireAdmin } from "@/lib/admin-auth";
import CouponForm from "@/components/admin/CouponForm";
import CouponActiveToggle from "@/components/admin/CouponActiveToggle";
import { EmptyState, PageHeader } from "@/components/admin/ui";
import { couponBenefitLabel } from "@/lib/coupons";
import { isMissingTable } from "@/lib/missing-table";

type CouponUsageRow = {
  id: string;
  code: string;
  percent: number;
  free_shipping: boolean;
  max_uses: number | null;
  active: boolean;
  expires_at: string | null;
  note: string | null;
  uses: number;
};

const dateFmt = new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "short", year: "numeric", timeZone: "America/Bogota" });

export default async function AdminCouponsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const { supabase } = await requireAdmin(locale);

  const { data, error } = await supabase
    .from("coupon_usage")
    .select("id, code, percent, free_shipping, max_uses, active, expires_at, note, uses")
    .order("created_at", { ascending: false })
    .limit(200);
  if (error && !isMissingTable(error)) throw error;
  const coupons = (data as CouponUsageRow[] | null) ?? [];

  return (
    <div className="adm-page flex flex-col gap-6">
      <PageHeader
        crumbs={[{ label: "Sitio web" }, { label: "Cupones" }]}
        title="Cupones"
        description="Descuento en los productos, envío gratis o ambos. Un pedido cancelado o un pago en línea abandonado devuelve su uso al cupón. Los cupones no se borran: se desactivan."
      />

      {error ? (
        <div className="adm-alert warn" role="alert">
          <TriangleAlert aria-hidden="true" className="mt-0.5 h-[18px] w-[18px] shrink-0" />
          <div>
            <b>No se pudo leer la lista de cupones.</b>
            Revisa que la migración <code>20261204000000_coupons.sql</code> esté aplicada en Supabase.
          </div>
        </div>
      ) : (
        <CouponForm />
      )}

      <section className="adm-card overflow-hidden" aria-labelledby="coupons-list">
        <div className="adm-card-h">
          <h2 id="coupons-list">Cupones creados</h2>
          <span className="adm-sub">
            {coupons.length} cupón{coupons.length === 1 ? "" : "es"}
          </span>
        </div>
        {coupons.length === 0 ? (
          <EmptyState icon={TicketPercent}>Aún no hay cupones.</EmptyState>
        ) : (
          <ul>
            {coupons.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-[color:var(--adm-line-2)] px-5 py-3 last:border-b-0">
                <div className="min-w-0 flex-1 basis-56">
                  <p className="break-all font-mono font-semibold">{c.code}</p>
                  <p className="adm-sub">
                    {couponBenefitLabel({ percent: c.percent, freeShipping: c.free_shipping })}
                    {" · "}usos {c.uses} / {c.max_uses ?? "∞"}
                    {" · "}vence {c.expires_at ? dateFmt.format(new Date(c.expires_at)) : "—"}
                  </p>
                  {c.note && <p className="adm-sub break-words">{c.note}</p>}
                </div>
                <CouponActiveToggle id={c.id} code={c.code} initialActive={c.active} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
