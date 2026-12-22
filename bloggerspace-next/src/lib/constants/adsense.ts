/**
 * AdSense identity: the ONE place the publisher ID is written in code.
 *
 * It is a public value (it is visible in the page source and in /ads.txt), so it
 * is a constant and not an environment variable: a wrong env value on one host
 * must never be able to serve another account's ID. `public/ads.txt` must carry
 * the same digits; `test/adsense.test.mjs` fails if they ever differ.
 */
export const ADSENSE_CLIENT_ID = "ca-pub-8423788364292375";

export const ADSENSE_SCRIPT_SRC = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_CLIENT_ID}`;
