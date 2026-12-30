import type { Editor } from "@tiptap/core";
import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { toast } from "sonner";
import { authStorage } from "@/lib/api/auth-storage";

// Pictures: checked, made smaller in the browser, uploaded once, and shown with their progress.
// Until the upload is finished there is only a placeholder that is never part of the text.

const TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif", "image/avif"];
export const IMAGE_ACCEPT = TYPES.join(",");
const MAX_BYTES = 10 * 1024 * 1024;
const MAX_SIDE = 1920;
const EMBED_BYTES = 150 * 1024;

/** The same picture twice is uploaded once. Holds the running upload too. */
const known = new Map<string, Promise<string>>();

async function shrink(file: File): Promise<Blob> {
  if (file.type === "image/gif" || file.size < 120 * 1024) return file; // moving or already small
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const out = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/webp", 0.86));
    return out && out.type === "image/webp" && out.size < file.size ? out : file;
  } catch {
    return file;
  }
}

function send(blob: Blob, name: string, onProgress: (part: number) => void): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/upload/image");
    const token = authStorage.getToken();
    if (token) xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => {
      let body: { url?: string; error?: string } = {};
      try { body = JSON.parse(xhr.responseText); } catch { /* not JSON */ }
      if (xhr.status === 200 && body.url) resolve(body.url);
      else reject(new Error(body.error ?? "The upload failed."));
    };
    xhr.onerror = () => reject(new Error("No connection. The picture was not uploaded."));
    const form = new FormData();
    form.append("file", blob, name);
    xhr.send(form);
  });
}

const asDataUrl = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(r.result as string);
  r.onerror = () => reject(r.error);
  r.readAsDataURL(blob);
});

export async function uploadImage(file: File, onProgress: (part: number) => void = () => {}): Promise<string> {
  if (!TYPES.includes(file.type)) throw new Error("Use a PNG, JPEG, WebP, GIF or AVIF picture.");
  if (file.size > MAX_BYTES) throw new Error("This picture is larger than 10 MB.");
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  const before = known.get(hash);
  if (before) return before;
  const job = (async () => {
    const blob = await shrink(file);
    try {
      return await send(blob, file.name.replace(/\.\w+$/, "") + (blob.type === "image/webp" ? ".webp" : `.${file.type.split("/")[1]}`), onProgress);
    } catch (e) {
      // A small picture can live inside the text itself. A large one would make the blog too heavy.
      if (blob.size > EMBED_BYTES) throw e;
      toast.message("The picture could not be uploaded, so it was placed inside the text.");
      return asDataUrl(blob);
    }
  })();
  known.set(hash, job);
  job.catch(() => known.delete(hash));
  return job;
}

// ── Placeholder in the text while a picture is on its way ─────────────────────
type Action = { add?: { id: object; pos: number }; remove?: { id: object } };
const placeholder = new PluginKey<DecorationSet>("imageUpload");
const bars = new WeakMap<object, HTMLElement>();

function box(id: object) {
  const el = document.createElement("div");
  el.className = "upload-placeholder";
  el.innerHTML = '<span>Uploading picture…</span><i><b></b></i>';
  bars.set(id, el.querySelector("b")!);
  return el;
}

export const ImageUpload = Extension.create({
  name: "imageUpload",
  addProseMirrorPlugins() {
    const editor = this.editor as Editor;
    const files = (list: FileList | undefined | null) => Array.from(list ?? []).filter((f) => f.type.startsWith("image/"));
    return [new Plugin<DecorationSet>({
      key: placeholder,
      state: {
        init: () => DecorationSet.empty,
        apply(tr, set) {
          let next = set.map(tr.mapping, tr.doc);
          const a = tr.getMeta(placeholder) as Action | undefined;
          if (a?.add) next = next.add(tr.doc, [Decoration.widget(a.add.pos, () => box(a.add!.id), { id: a.add.id, side: 1 })]);
          if (a?.remove) next = next.remove(next.find(undefined, undefined, (spec) => spec.id === a.remove!.id));
          return next;
        },
      },
      props: {
        decorations: (state) => placeholder.getState(state),
        handlePaste: (_view, event) => {
          const list = files(event.clipboardData?.files);
          // Word and Docs also offer a picture of copied text. The text is what is wanted then.
          if (!list.length || event.clipboardData?.getData("text/plain").trim()) return false;
          void insertImages(editor, list);
          return true;
        },
        handleDrop: (view, event, _slice, moved) => {
          const list = files(event.dataTransfer?.files);
          if (moved || !list.length) return false;
          event.preventDefault();
          void insertImages(editor, list, view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos);
          return true;
        },
      },
    })];
  },
});

export async function insertImages(editor: Editor, files: File[], at?: number) {
  for (const file of files) {
    const id = {};
    const pos = at ?? editor.state.selection.to;
    editor.view.dispatch(editor.state.tr.setMeta(placeholder, { add: { id, pos } } satisfies Action).setMeta("addToHistory", false));
    const where = () => placeholder.getState(editor.state)?.find(undefined, undefined, (spec) => spec.id === id)[0]?.from;
    const drop = () => { if (!editor.isDestroyed) editor.view.dispatch(editor.state.tr.setMeta(placeholder, { remove: { id } } satisfies Action).setMeta("addToHistory", false)); };
    try {
      const src = await uploadImage(file, (part) => { const bar = bars.get(id); if (bar) bar.style.width = `${Math.round(part * 100)}%`; });
      const target = editor.isDestroyed ? undefined : where();
      drop();
      if (target !== undefined) editor.chain().insertContentAt(target, { type: "image", attrs: { src, alt: "" } }).run();
    } catch (e) {
      drop();
      toast.error((e as Error).message);
    }
  }
}

/** Pictures that came inside pasted text are uploaded too, so the blog stays light. */
export async function uploadEmbeddedImages(editor: Editor) {
  const found: string[] = [];
  editor.state.doc.descendants((n) => { if (n.type.name === "image" && /^data:image\//.test(n.attrs.src ?? "") && n.attrs.src.length > 60_000) found.push(n.attrs.src); });
  for (const src of new Set(found)) {
    try {
      const blob = await (await fetch(src)).blob();
      const url = await uploadImage(new File([blob], "pasted", { type: blob.type }));
      if (editor.isDestroyed || url.startsWith("data:")) continue;
      const tr = editor.state.tr;
      editor.state.doc.descendants((n, pos) => { if (n.type.name === "image" && n.attrs.src === src) tr.setNodeMarkup(pos, undefined, { ...n.attrs, src: url }); });
      if (tr.docChanged) editor.view.dispatch(tr);
    } catch { /* it stays inside the text */ }
  }
}

// Covers must stay out of blog list payloads. Compress before upload, never
// store a data URL in MongoDB, and reuse the existing member upload endpoint.
const uploadedCovers = new Map<string, Promise<string>>();
export async function uploadCover(file: Blob) {
  if (!TYPES.includes(file.type) || file.size > MAX_BYTES) throw new Error("Choose a supported picture up to 10 MB.");
  const source = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    if (source.width * source.height > 40000000) throw new Error("Choose a picture under 40 megapixels.");
    const canvas = document.createElement("canvas");
    let scale = Math.min(1, 1200 / source.width, 960 / source.height);
    for (const quality of [0.84, 0.76, 0.7, 0.66]) {
      canvas.width = Math.max(1, Math.round(source.width * scale));
      canvas.height = Math.max(1, Math.round(source.height * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) break;
      ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
      const out = await new Promise<Blob | null>(done => canvas.toBlob(done, "image/webp", quality));
      if (!out || out.type !== "image/webp") throw new Error("This browser cannot export WebP. Use an illustration or another browser.");
      if (out.size <= 180 * 1024) {
        const key = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", await out.arrayBuffer()))).join(".");
        const existing = uploadedCovers.get(key);
        if (existing) return existing;
        const job = send(out, "cover.webp", () => {});
        uploadedCovers.set(key, job);
        job.catch(() => uploadedCovers.delete(key));
        return job;
      }
      scale *= 0.8;
    }
    throw new Error("Choose a simpler image or crop this one before uploading.");
  } finally { source.close(); }
}
