"use client";

import { useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { toast } from "sonner";
import { Loader2, Shuffle } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { generateCouponCode, normalizeCouponCode } from "@/lib/coupons";
import { STORE_TIME_ZONE } from "@/lib/store-hours";

const MAX_NOTE = 200;

type Errors = { code?: string; benefit?: string; uses?: string; expires?: string };

/** Today in Cartagena as YYYY-MM-DD (the format of <input type="date">). */
const todayInShop = () => new Date().toLocaleDateString("en-CA", { timeZone: STORE_TIME_ZONE });

// Creates a coupon with the browser client; RLS (is_admin()) and the table's
// CHECKs are the real guard, this only gives quick, specific messages.
export default function CouponForm() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [percent, setPercent] = useState("");
  const [freeShipping, setFreeShipping] = useState(false);
  const [maxUses, setMaxUses] = useState("1");
  const [unlimited, setUnlimited] = useState(false);
  const [expires, setExpires] = useState("");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const normalized = normalizeCouponCode(code);
    const pct = percent.trim() === "" ? 0 : Number(percent);
    const uses = Number(maxUses);
    const next: Errors = {};
    if (!normalized) next.code = "Usa de 4 a 32 letras (sin tildes ni ñ), números o guiones.";
    if (!Number.isInteger(pct) || pct < 0 || pct > 100) next.benefit = "El porcentaje va de 0 a 100, sin decimales.";
    else if (pct === 0 && !freeShipping) next.benefit = "Pon un porcentaje mayor que 0 o marca «Envío gratis».";
    if (!unlimited && (!Number.isInteger(uses) || uses < 1)) next.uses = "Pon 1 o más usos, o marca «Sin límite».";
    if (expires && expires < todayInShop()) next.expires = "La fecha de vencimiento ya pasó";
    setErrors(next);
    if (Object.keys(next).length > 0 || !normalized) return;

    setSaving(true);
    const { error } = await createClient()
      .from("coupons")
      .insert({
        code: normalized,
        percent: pct,
        free_shipping: freeShipping,
        max_uses: unlimited ? null : uses,
        // End of that day in Cartagena (UTC-5 all year).
        expires_at: expires ? `${expires}T23:59:59-05:00` : null,
        note: note.trim().slice(0, MAX_NOTE) || null,
      });
    setSaving(false);

    if (error) {
      if (error.code === "23505") return setErrors({ code: "Ese código ya existe." });
      toast.error(`No se guardó (${error.message}). Revisa tu sesión e inténtalo de nuevo.`);
      return;
    }
    toast.success(`Cupón ${normalized} creado`);
    setCode("");
    setPercent("");
    setFreeShipping(false);
    setMaxUses("1");
    setUnlimited(false);
    setExpires("");
    setNote("");
    router.refresh();
  };

  const err = (id: string, msg?: string) =>
    msg && (
      <p id={id} role="alert" className="adm-error mt-1">
        {msg}
      </p>
    );

  return (
    <form onSubmit={submit} noValidate aria-labelledby="coupon-form-title" className="adm-card flex flex-col gap-5 p-5 sm:p-6">
      <h2 id="coupon-form-title" className="text-lg font-semibold">Nuevo cupón</h2>

      <div>
        <label htmlFor="coupon-code" className="adm-lbl mb-1.5 block">
          Código *
        </label>
        <div className="flex flex-wrap gap-2">
          <input
            id="coupon-code"
            type="text"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={40}
            placeholder="Ej.: CROOKI25"
            value={code}
            onChange={(e) => {
              setCode(e.target.value.toUpperCase());
              setErrors((p) => ({ ...p, code: undefined }));
            }}
            aria-invalid={errors.code ? true : undefined}
            aria-describedby={errors.code ? "coupon-code-error" : "coupon-code-hint"}
            className="adm-input min-w-0 flex-1 basis-48 font-mono uppercase"
          />
          <button
            type="button"
            className="adm-btn"
            onClick={() => {
              setCode(generateCouponCode());
              setErrors((p) => ({ ...p, code: undefined }));
            }}
          >
            <Shuffle aria-hidden="true" className="h-4 w-4" />
            Generar
          </button>
        </div>
        {errors.code ? (
          err("coupon-code-error", errors.code)
        ) : (
          <p id="coupon-code-hint" className="adm-help mt-1">
            El cliente lo escribe en el pago. Letras, números y guiones.
          </p>
        )}
      </div>

      <fieldset aria-describedby={errors.benefit ? "coupon-benefit-error" : undefined}>
        <legend className="adm-lbl mb-1.5">Beneficio *</legend>
        <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
          <div>
            <label htmlFor="coupon-percent" className="adm-sub mb-1 block">
              Descuento en productos (%)
            </label>
            <input
              id="coupon-percent"
              type="text"
              inputMode="numeric"
              placeholder="0"
              value={percent}
              onChange={(e) => {
                setPercent(e.target.value.replace(/\D/g, "").slice(0, 3));
                setErrors((p) => ({ ...p, benefit: undefined }));
              }}
              aria-invalid={errors.benefit ? true : undefined}
              aria-describedby={errors.benefit ? "coupon-benefit-error" : undefined}
              className="adm-input w-28"
            />
          </div>
          <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={freeShipping}
              onChange={(e) => {
                setFreeShipping(e.target.checked);
                setErrors((p) => ({ ...p, benefit: undefined }));
              }}
              className="h-5 w-5"
            />
            Envío gratis
          </label>
        </div>
        {errors.benefit ? (
          err("coupon-benefit-error", errors.benefit)
        ) : (
          <p className="adm-help mt-1">El envío gratis solo aplica en zonas con tarifa fija.</p>
        )}
      </fieldset>

      <div className="flex flex-wrap gap-x-6 gap-y-5">
        <div>
          <label htmlFor="coupon-uses" className="adm-lbl mb-1.5 block">
            Usos máximos
          </label>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <input
              id="coupon-uses"
              type="text"
              inputMode="numeric"
              value={unlimited ? "" : maxUses}
              disabled={unlimited}
              onChange={(e) => {
                setMaxUses(e.target.value.replace(/\D/g, "").slice(0, 6));
                setErrors((p) => ({ ...p, uses: undefined }));
              }}
              aria-invalid={errors.uses ? true : undefined}
              aria-describedby={errors.uses ? "coupon-uses-error" : undefined}
              className="adm-input w-28"
            />
            <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={unlimited}
                onChange={(e) => {
                  setUnlimited(e.target.checked);
                  setErrors((p) => ({ ...p, uses: undefined }));
                }}
                className="h-5 w-5"
              />
              Sin límite
            </label>
          </div>
          {err("coupon-uses-error", errors.uses)}
        </div>

        <div>
          <label htmlFor="coupon-expires" className="adm-lbl mb-1.5 block">
            Vence (opcional)
          </label>
          <input
            id="coupon-expires"
            type="date"
            min={todayInShop()}
            value={expires}
            onChange={(e) => {
              setExpires(e.target.value);
              setErrors((p) => ({ ...p, expires: undefined }));
            }}
            aria-invalid={errors.expires ? true : undefined}
            aria-describedby={errors.expires ? "coupon-expires-error" : "coupon-expires-hint"}
            className="adm-input"
          />
          {errors.expires ? (
            err("coupon-expires-error", errors.expires)
          ) : (
            <p id="coupon-expires-hint" className="adm-help mt-1">
              Sirve hasta las 11:59 p. m. de ese día.
            </p>
          )}
        </div>
      </div>

      <div>
        <label htmlFor="coupon-note" className="adm-lbl mb-1.5 block">
          Nota (opcional)
        </label>
        <input
          id="coupon-note"
          type="text"
          maxLength={MAX_NOTE}
          placeholder="Ej.: Para el sorteo de Instagram"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          aria-describedby="coupon-note-hint"
          className="adm-input"
        />
        <p id="coupon-note-hint" className="adm-help mt-1">
          Solo se ve aquí.
        </p>
      </div>

      <button type="submit" disabled={saving} className="adm-btn adm-btn-primary self-start">
        {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
        {saving ? "Guardando…" : "Crear cupón"}
      </button>
    </form>
  );
}
