/** Text typed into a plain box, as safe HTML with its line breaks. */
export function textToHtml(text: string): string {
  const esc = text.trim().replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return esc.split(/\n{2,}/).map((p) => `<p>${p.replace(/\n/g, "<br>")}</p>`).join("");
}

/** The reverse, for editing and for short previews. Browser only. Nothing in the text is loaded or run. */
export function htmlToPlain(html: string): string {
  const doc = new DOMParser().parseFromString(html.replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|li|h\d|blockquote|pre|tr)>/gi, "$&\n\n"), "text/html");
  return (doc.body.textContent ?? "").replace(/\n{3,}/g, "\n\n").trim();
}
