// The picture viewer and the code window. Fetched only when a reader opens one of them.
import { button, el } from "./dom";

function modal(title: string, kind: string) {
  const opener = document.activeElement as HTMLElement | null;
  const dialog = el("dialog", `rd-panel rd-${kind}`);
  dialog.setAttribute("aria-label", title);
  const bar = el("div", "rd-bar");
  const actions = el("div", "rd-actions");
  const close = button("×", () => dialog.close(), "Close");
  close.classList.add("rd-close");
  bar.append(el("strong", "rd-label", title), actions, close);
  dialog.append(bar);
  dialog.addEventListener("close", () => { dialog.remove(); opener?.focus?.({ preventScroll: true }); }, { once: true });
  dialog.addEventListener("click", (e) => { if (e.target === dialog) dialog.close(); });
  document.body.append(dialog);
  return { dialog, actions };
}

export function openImage(img: HTMLImageElement) {
  const { dialog, actions } = modal("Picture", "gallery");
  const well = el("div", "rd-well");
  const image = el("img");
  image.alt = img.alt;
  const note = el("div", "rd-caption", img.closest("figure")?.querySelector("figcaption")?.textContent || img.alt);
  let zoom = 1, fitWidth = 0;
  const scale = (to: number) => {
    if (!image.naturalWidth || !well.clientWidth) return;
    const oldW = image.clientWidth || 1, oldH = image.clientHeight || 1;
    const cx = (well.scrollLeft + Math.min(well.clientWidth, oldW) / 2) / oldW;
    const cy = (well.scrollTop + Math.min(well.clientHeight, oldH) / 2) / oldH;
    fitWidth = Math.min(image.naturalWidth, well.clientWidth, (well.clientHeight * image.naturalWidth) / image.naturalHeight);
    zoom = Math.max(1, Math.min(Math.max(6, image.naturalWidth / fitWidth), to));
    image.style.width = `${fitWidth * zoom}px`;
    image.style.cursor = zoom > 1 ? "zoom-out" : "zoom-in";
    well.scrollLeft = image.clientWidth * cx - well.clientWidth / 2;
    well.scrollTop = image.clientHeight * cy - well.clientHeight / 2;
  };
  actions.append(
    button("−", () => scale(zoom / 1.5), "Zoom out"), button("+", () => scale(zoom * 1.5), "Zoom in"),
    button("1:1", () => scale(image.naturalWidth / (fitWidth || 1)), "Actual size"), button("Fit", () => scale(1)),
  );
  image.onload = () => scale(1);
  image.onerror = () => { note.textContent = "This picture could not be loaded."; };
  image.onclick = () => scale(zoom > 1 ? 1 : 2);
  well.append(image);
  dialog.append(well, note);
  dialog.addEventListener("keydown", (e) => {
    if (e.key === "+" || e.key === "=") scale(zoom * 1.5);
    if (e.key === "-") scale(zoom / 1.5);
    if (e.key === "0") scale(1);
  });
  dialog.showModal();
  const observer = new ResizeObserver(() => scale(zoom));
  observer.observe(well);
  dialog.addEventListener("close", () => observer.disconnect(), { once: true });
  // The same address the page shows already: nothing larger is downloaded.
  image.src = img.currentSrc || img.src;
  return dialog;
}

export function openCode(source: string, language: string, runnable: boolean) {
  const { dialog, actions } = modal(runnable ? `Try ${language}` : language, "playground");
  const field = el("textarea", "rd-source");
  field.setAttribute("aria-label", runnable ? "Example code, your own copy" : "Code");
  field.spellcheck = false;
  field.setAttribute("autocorrect", "off");
  field.setAttribute("autocapitalize", "off");
  field.value = source;
  field.readOnly = !runnable;
  dialog.append(field);
  if (runnable) {
    const output = el("pre", "rd-output", "Press Run to see what it prints. Your changes stay in this window.");
    output.setAttribute("role", "status");
    let abort: AbortController | undefined;
    const run = button("Run", async () => {
      if (abort) { stop(); output.textContent = "Stopped."; return; }
      const attempt = (abort = new AbortController());
      run.textContent = "Stop";
      output.textContent = "Running…";
      try {
        const { runJS } = await import("./run-js");
        const text = await runJS(field.value, attempt.signal);
        if (abort === attempt) output.textContent = text;
      } catch {
        if (abort === attempt) output.textContent = "Isolated execution is not available.";
      } finally {
        if (abort === attempt) { abort = undefined; run.textContent = "Run"; }
      }
    });
    const stop = () => { abort?.abort(); abort = undefined; run.textContent = "Run"; };
    run.classList.add("rd-primary");
    actions.append(button("Reset", () => { stop(); field.value = source; output.textContent = "Example restored."; }), run);
    field.addEventListener("input", () => { stop(); output.textContent = "Code changed. Run it to see the new result."; });
    field.addEventListener("keydown", (e) => { if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); run.click(); } });
    dialog.addEventListener("close", stop, { once: true });
    dialog.append(el("div", "rd-out-label", "Output"), output);
  }
  dialog.showModal();
  return dialog;
}
