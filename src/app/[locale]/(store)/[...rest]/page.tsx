import { notFound } from "next/navigation";

// Unknown URLs: the root layout lives in [locale], so without this route the
// 404 would lose the site's language, styles, header and footer. Never cached (endless URLs).
export const dynamic = "force-dynamic";

export default function UnknownPage() {
  notFound();
}
