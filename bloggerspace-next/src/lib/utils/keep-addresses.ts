/**
 * Cloudflare, which stands in front of the site, replaces every mail address in a page by
 * "[email protected]" and a script. Readers without the script lose the address (also
 * git@github.com inside code), and React finds other text than it rendered. Between these two
 * comments Cloudflare leaves the HTML alone. React cannot write comments, so this is for HTML strings.
 */
export const keepAddresses = (html: string) => `<!--email_off-->${html}<!--/email_off-->`;
