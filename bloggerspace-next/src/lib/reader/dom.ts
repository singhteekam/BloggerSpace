export function el<K extends keyof HTMLElementTagNameMap>(type: K, className = "", text = "", doc: Document = document) {
  const node = doc.createElement(type);
  node.className = className;
  node.textContent = text;
  return node;
}

export function button(label: string, action: () => void, title?: string, doc: Document = document) {
  const b = el("button", "rd-control", label, doc);
  b.type = "button";
  if (title) { b.title = title; b.setAttribute("aria-label", title); }
  b.addEventListener("click", action);
  return b;
}
