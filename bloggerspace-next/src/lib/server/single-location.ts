import { ServerResponse } from "node:http";

/**
 * A response has one Location. Next.js 16.2 sets it while rendering a cached page
 * that redirects, then appends the same header again from the new cache entry, so
 * the first request for a merged blog's old address carried two. Browsers and the
 * CDN read them as "/blogs/new,/blogs/new", which does not exist.
 */
export function keepOneLocation() {
  const append = ServerResponse.prototype.appendHeader;
  ServerResponse.prototype.appendHeader = function (name, value) {
    return name.toLowerCase() === "location" ? this.setHeader(name, value) : append.call(this, name, value);
  };
}
