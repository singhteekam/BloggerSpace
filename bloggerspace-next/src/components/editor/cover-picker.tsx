"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, ImagePlus, Monitor, Smartphone } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ART, coverLook, isCoverPhoto, TINTS, type CoverSubject } from "@/lib/blogs/look";
import { Art, BlogCover } from "@/components/blog/blog-cover";
import { topics } from "./cover-topics";
import { cn } from "@/lib/utils/cn";

type Props = { blog: CoverSubject; content: string; change: (cover: string) => void; disabled?: boolean };
const types = "image/webp,image/jpeg,image/png,image/avif,image/gif";
const modes = ["Auto", "Illustrations", "Blog images", "Upload"] as const;

const motifNames = Object.values(topics).flatMap(names => names.split(" "));
const groups: Record<string, string[]> = {
  Originals: ART,
  ...Object.fromEntries(Object.entries(topics).map(([category, names]) =>
    [category, names.split(" ").map(name => "topic-" + (motifNames.indexOf(name) + 1))])),
};
function labelFor(id: string) {
  return id.startsWith("topic-") ? motifNames[Number(id.slice(6)) - 1].replace(/([a-z])([A-Z])/g, "$1 $2") : id;
}

export function CoverPicker(props: Props) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const { blog } = props;
  return <Dialog open={open} onOpenChange={next => { if (!busy) setOpen(next); }}>
    <DialogTrigger type="button" disabled={props.disabled} className="group flex w-full items-center gap-4 rounded-xl border border-border bg-card p-3 text-left transition-colors enabled:hover:border-primary focus-visible:ring-2 focus-visible:ring-ring">
      <BlogCover blog={blog} className="w-24 shrink-0 rounded-lg sm:w-32" />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">Blog cover</span>
        <span className="block text-xs leading-5 text-muted-foreground">{!blog.cover ? "Auto · Based on title and category" : isCoverPhoto(blog.cover) ? "Custom photo" : "Custom illustration"}</span>
      </span>
      {!props.disabled && <span className="inline-flex shrink-0 items-center gap-1.5 text-sm font-semibold text-primary"><ImagePlus className="size-4" />Change</span>}
    </DialogTrigger>
    {open && <Picker {...props} busy={busy} setBusy={setBusy} close={() => setOpen(false)} />}
  </Dialog>;
}

// Parse into a template only while the chooser is open. No network work on typing.
function bodyPictures(html: string) {
  const t = document.createElement("template");
  t.innerHTML = html;
  return [...new Set(Array.from(t.content.querySelectorAll("img[src]"), img => img.getAttribute("src") || ""))]
    .filter(src => isCoverPhoto(src) || /^data:image\/(jpeg|webp|png|gif|avif);base64,/i.test(src));
}

function Picker({ blog, content, change, busy, setBusy, close }: Props & { busy: boolean; setBusy: (busy: boolean) => void; close: () => void }) {
  const [choice, choose] = useState(blog.cover ?? "");
  const [file, setFile] = useState<File>();
  const [phone, setPhone] = useState(false);
  const [error, setError] = useState("");
  const photos = useMemo(() => bodyPictures(content), [content]);
  const [mode, setMode] = useState<typeof modes[number]>(!choice ? "Auto" : isCoverPhoto(choice) ? photos.includes(choice) ? "Blog images" : "Upload" : "Illustrations");
  const { art, tint } = coverLook({ ...blog, cover: choice });
  const [group, setGroup] = useState(() => Object.keys(groups).find(g => groups[g].includes(art)) || "Originals");
  const local = choice.startsWith("blob:") || choice.startsWith("data:");
  useEffect(() => () => { if (choice.startsWith("blob:")) URL.revokeObjectURL(choice); }, [choice]);
  function pick(next: string, incoming?: File) {
    setError("");
    setFile(incoming);
    choose(next);
  }
  async function apply() {
    if (busy) return;
    setBusy(true);
    try {
      let cover = choice;
      if (local) {
        const { uploadCover } = await import("./image-upload");
        cover = await uploadCover(file ?? await (await fetch(choice)).blob());
        if (!isCoverPhoto(cover)) throw new Error("Unexpected image address. Choose an illustration or try again.");
      }
      change(cover);
      close();
    } catch (e) { setError(e instanceof Error ? e.message : "Upload failed. Try again."); }
    finally { setBusy(false); }
  }
  const crop = phone ? "aspect-[2/1] max-w-[min(18rem,44dvh)]" : "aspect-[12/5] max-w-[53dvh]";
  return <DialogContent hideClose={busy} className="flex max-h-[94dvh] [@media(max-height:520px)]:[&>div:nth-child(2)]:hidden w-[96vw] max-w-2xl flex-col gap-0 overflow-hidden p-0">
    <div className="shrink-0 px-4 py-4 sm:px-6">
      <DialogTitle className="font-serif text-2xl">Blog cover</DialogTitle>
      <DialogDescription className="mt-1 text-sm">Choose what readers see above your blog and on its cards.</DialogDescription>
    </div>
    <div className="shrink-0 bg-muted px-4 py-3 sm:px-6">
      <div className={cn("mx-auto overflow-hidden rounded-xl", crop)}>
        {local ?
          // eslint-disable-next-line @next/next/no-img-element
          <img alt="Selected cover" className="size-full object-cover" src={choice} />
          : <BlogCover blog={{ ...blog, cover: choice }} whole className="size-full aspect-auto" />}
      </div>
      <div className="mt-2 flex justify-center gap-1">
        {([["Desktop", Monitor], ["Phone", Smartphone]] as const).map(([name, Icon]) =>
          <button type="button" key={name} aria-pressed={phone === (name === "Phone")} onClick={() => setPhone(name === "Phone")}
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium aria-pressed:bg-card aria-pressed:text-primary aria-pressed:shadow-sm">
            <Icon className="size-4" />{name}</button>)}
      </div>
    </div>
    <div inert={busy} className="min-h-0 min-w-0 shrink overflow-y-auto overscroll-contain px-4 pb-4 sm:px-6">
      <div className="sticky top-0 z-10 mb-3 flex flex-wrap gap-x-3 border-b border-border bg-card sm:gap-x-5">
        {modes.map(name => <button type="button" key={name} onClick={() => {
          setMode(name);
          if (name === "Auto") pick("");
          if (name === "Illustrations" && mode !== name) pick(art + ":" + tint);
        }} aria-pressed={mode === name} className="min-h-11 border-b-2 border-transparent text-xs font-semibold text-muted-foreground aria-pressed:border-primary aria-pressed:text-primary sm:text-sm">{name}</button>)}
      </div>
      {mode === "Auto" && <p className="text-sm leading-6 text-muted-foreground">The illustration updates with your title and category. No picture upload needed.</p>}
      {mode === "Illustrations" && <>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-1">
          <select aria-label="Illustration collection" value={group} onChange={e => setGroup(e.target.value)}
            className="min-h-10 rounded-lg border border-border bg-background px-2 text-base text-foreground">
            {Object.entries(groups).map(([name, designs]) =>
              <option key={name} value={name}>{name} ({designs.length})</option>)}
          </select>
          <span className="text-xs text-muted-foreground">{ART.length + motifNames.length} designs</span>
        </div>
        <div className="mb-3 flex flex-wrap items-center gap-1.5" role="group" aria-label="Background colour">
          {TINTS.map(t => <button type="button" key={t} title={t} aria-label={t} aria-pressed={t === tint}
            className={cn("grid size-8 place-items-center rounded-full border border-black/10 bg-[var(--bg)] text-[var(--t)] aria-pressed:outline-2 aria-pressed:outline-offset-2 aria-pressed:outline-primary", "tint-" + t)}
            onClick={() => pick(art + ":" + t)}>{t === tint && <Check className="size-4" />}</button>)}
        </div>
        <div role="group" aria-label="Illustrations" className="grid grid-cols-3 gap-2 sm:grid-cols-5">
          {groups[group].map(name => <button key={name} type="button" title={labelFor(name)} aria-label={labelFor(name)} aria-pressed={name === art}
            className="rounded-lg p-0.5 hover:ring-1 aria-pressed:ring-2 aria-pressed:ring-primary"
            onClick={() => pick(name + ":" + tint)}><Art art={name} tint={tint} className="rounded-md" /></button>)}
        </div>
      </>}
      {mode === "Blog images" && (photos.length ?
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">{photos.map((src, i) =>
          <button key={i} type="button" aria-label={`Picture ${i + 1}`} aria-pressed={choice === src} onClick={() => pick(src)} className="aspect-video overflow-hidden rounded-lg aria-pressed:ring-2 aria-pressed:ring-primary aria-pressed:ring-offset-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img alt="" src={src} loading="lazy" className="size-full object-cover" />
          </button>)}</div>
        : <p className="text-sm text-muted-foreground">Insert a picture into the blog first, or upload a cover. External image links are excluded.</p>)}
      {mode === "Upload" && <label className="flex cursor-pointer flex-col items-center gap-1.5 rounded-lg border border-dashed border-primary/60 px-3 py-5 text-center text-sm focus-within:ring-2">
        <ImagePlus className="size-5 text-primary" /><strong className="text-primary">{file?.name || "Choose a photo"}</strong>
        <span className="text-xs text-muted-foreground">JPG, PNG, WebP, AVIF or GIF up to 10 MB. Saved as a still WebP up to 180 KB.</span>
        <input type="file" aria-label="Upload cover" className="sr-only" accept={types} onChange={e => {
          const next = e.currentTarget.files?.[0];
          e.currentTarget.value = "";
          if (!next) return;
          if (!types.split(",").includes(next.type) || next.size > 10485760) { setError("Choose a supported picture up to 10 MB."); return; }
          pick(URL.createObjectURL(next), next);
        }} />
      </label>}
    </div>
    {error && <p role="alert" className="px-4 pb-2 text-sm text-destructive">{error}</p>}
    <div className="relative z-10 flex shrink-0 justify-end bg-card gap-2 border-t border-border p-3 sm:px-6">
      <Button type="button" disabled={busy} variant="ghost" onClick={close}>Cancel</Button>
      <Button type="button" disabled={(mode === "Upload" && !file && !isCoverPhoto(choice)) || (mode === "Blog images" && !photos.includes(choice))} busy={busy} busyLabel={local ? "Uploading…" : "Saving…"} onClick={apply}>{local ? "Upload and use" : "Use cover"}</Button>
    </div>
  </DialogContent>;
}
