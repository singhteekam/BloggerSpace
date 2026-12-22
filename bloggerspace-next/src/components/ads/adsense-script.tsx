import { ADSENSE_SCRIPT_SRC } from "@/lib/constants/adsense";

/**
 * Loads AdSense. Render it ONLY from pages that carry real publisher content
 * (home, published articles, article listings that have results). Never from a
 * layout: login, dashboard, admin, error, empty and 404 screens must not load it.
 *
 * A plain async <script> is hoisted into <head> and de-duplicated by React, so
 * it is in the server HTML (AdSense can see it) and never loads twice.
 *
 * After a client-side navigation the script stays in memory. The ad-free areas
 * must therefore also be listed under AdSense → Auto ads → Page exclusions.
 */
export function AdSenseScript() {
  return <script async src={ADSENSE_SCRIPT_SRC} crossOrigin="anonymous" />;
}
