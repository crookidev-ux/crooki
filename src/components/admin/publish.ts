import { toast } from "sonner";
import { revalidateStore } from "@/app/[locale]/admin/actions";

const PAGES = ["/", "/menu", "/merch", "/navidad", "/en", "/en/menu", "/en/merch", "/en/navidad"];

/**
 * Call after every admin write that customers can see. The shop pages are
 * cached: without this the change takes up to 5 minutes to show.
 */
export async function publishToStore(): Promise<void> {
  const ok = await revalidateStore().catch(() => false);
  if (!ok) {
    toast.warning("Se guardó. La tienda puede tardar unos 5 minutos en mostrarlo.");
    return;
  }
  // The first visit after a save still gets the old copy and starts the new
  // one: let that visit be ours. No cookies, so it cannot change the language.
  for (const page of PAGES) fetch(page, { credentials: "omit", cache: "no-store" }).catch(() => {});
}
