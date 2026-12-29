// Adds reading tools to blog HTML that is on the screen: the public page and the editor's preview.
// Nothing is written back: the stored blog stays as it is.
import { button, el } from "./dom";

type Options = {
  /** May this code block be run? Only JavaScript is ever offered. */
  canRun?: (block: Element) => boolean;
  /** The preview has no listener for its Copy buttons of its own. */
  copy?: boolean;
};

const dialogs = () => import("./dialogs");

export function mountReader(root: HTMLElement, { canRun = () => false, copy = false }: Options = {}) {
  const doc = root.ownerDocument;
  const undo: (() => void)[] = [];
  let open: HTMLDialogElement | undefined;
  const listen = (node: Element, type: string, fn: (e: Event) => void) => {
    node.addEventListener(type, fn);
    undo.push(() => node.removeEventListener(type, fn));
  };

  for (const img of root.querySelectorAll("img")) {
    // A linked picture keeps being a link.
    if (img.closest("a,button") || img.getAttribute("aria-hidden") === "true") continue;
    img.classList.add("rd-zoom");
    img.setAttribute("role", "button");
    img.tabIndex = 0;
    img.setAttribute("aria-label", img.alt ? `Enlarge picture: ${img.alt}` : "Enlarge picture");
    const show = () => void dialogs().then((d) => { open = d.openImage(img); });
    listen(img, "click", show);
    listen(img, "keydown", (e) => {
      const key = (e as KeyboardEvent).key;
      if (key === "Enter" || key === " ") { e.preventDefault(); show(); }
    });
    undo.push(() => { img.classList.remove("rd-zoom"); for (const name of ["role", "tabindex", "aria-label"]) img.removeAttribute(name); });
  }

  for (const block of root.querySelectorAll(".code-block")) {
    const head = block.querySelector(".code-head");
    const code = block.querySelector("pre code");
    const copyButton = head?.querySelector("[data-copy-code]");
    const source = code?.textContent ?? "";
    if (!head || !copyButton || !source.trim()) continue;
    const language = head.querySelector("span")?.textContent || "Code";
    const runnable = language === "JavaScript" && source.length <= 24000 && canRun(block);
    const more = button(runnable ? "Try code" : "Expand", () => void dialogs().then((d) => { open = d.openCode(source, language, runnable); }), undefined, doc);
    more.className = runnable ? "rd-try" : "";
    const actions = el("span", "rd-head-actions", "", doc);
    copyButton.before(actions);
    actions.append(more, copyButton);
    undo.push(() => { actions.before(copyButton); actions.remove(); });
    if (copy) listen(copyButton, "click", () => void navigator.clipboard.writeText(source).then(() => { copyButton.textContent = "Copied"; }, () => {}));
  }

  return () => {
    if (open?.open) open.close();
    for (const fn of undo.reverse()) fn();
  };
}
