"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { apiMessage } from "@/lib/api/content";
import { editorialApi, type Options, type PresetId } from "@/lib/api/editorial";
import { Check, Choice, OptionFields, PresetPicker } from "./options";

export type ImproveRequest = { ids: string[]; action?: string; paragraph?: string };

/** Adds articles to the private queue. The result is a draft that a person reads. */
export function ImproveDialog({ request, onClose, onDone }: { request: ImproveRequest; onClose: () => void; onDone?: () => void }) {
  const qc = useQueryClient();
  const { data, error } = useQuery({ queryKey: ["editorial", "state"], queryFn: editorialApi.state });
  const [action, setAction] = useState(request.action ?? "IMPROVE");
  const [paragraph, setParagraph] = useState(request.paragraph ?? "");
  const [chosen, setPreset] = useState<PresetId | null>(null);
  const [edited, setOptions] = useState<Options | null>(null);
  const [startNow, setStartNow] = useState(true);
  const preset = chosen ?? data?.settings.preset ?? "BALANCED";
  const options = edited ?? data?.settings.options;
  const connected = data?.presets.find((p) => p.id === preset)?.available ?? false;
  const n = request.ids.length;

  const add = useMutation({
    mutationFn: () => editorialApi.addJobs({ ids: request.ids, action, preset, options, paragraph, startNow: startNow && connected && !data?.run, priority: n === 1 ? 50 : 10 }),
    onSuccess: (r) => {
      toast.success(r.message, r.skipped.length ? { description: r.skipped.slice(0, 5).map((s) => `${s.slug}: ${s.why}`).join("\n") } : undefined);
      qc.invalidateQueries({ queryKey: ["editorial"] });
      qc.invalidateQueries({ queryKey: ["content"] });
      onDone?.();
      onClose();
    },
    onError: (e) => toast.error(apiMessage(e)),
  });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] max-w-2xl overflow-y-auto">
        <DialogHeader><DialogTitle>{n === 1 ? "Improve this article" : `Improve ${n} articles`}</DialogTitle><DialogDescription>Claude writes a private draft. Visitors see no change until you approve and publish it yourself.</DialogDescription></DialogHeader>
        {error ? <p role="alert" className="text-sm text-destructive">{apiMessage(error)}</p> : !data || !options ? <Skeleton className="h-72 w-full" /> : (
          <div className="space-y-5">
            <Choice label="Task" value={action} onChange={setAction} options={Object.entries(data.choices.actions).filter(([k]) => n === 1 || k !== "PARAGRAPH")} />
            {action === "PARAGRAPH" && <div className="space-y-1.5"><Label htmlFor="passage">Passage to improve</Label><Textarea id="passage" rows={4} value={paragraph} onChange={(e) => setParagraph(e.target.value)} placeholder="Paste the paragraph from the article." /></div>}
            <PresetPicker presets={data.presets} value={preset} onChange={setPreset} />
            <details className="rounded-lg border border-border p-3"><summary className="cursor-pointer text-sm font-medium">Writing settings</summary><div className="pt-4"><OptionFields options={options} choices={data.choices} onChange={setOptions} /></div></details>
            {!connected ? <p className="rounded-lg bg-warning/10 px-3 py-2 text-sm">This preset is not connected to Claude yet, so the {n === 1 ? "article waits" : "articles wait"} in the queue. <Link className="font-medium text-primary underline underline-offset-2" href="/admin/ai-editorial?tab=connection">Connect it</Link></p>
              : data.run ? <p className="rounded-lg bg-muted px-3 py-2 text-sm">Claude is working on another run. This starts after it.</p>
                : <Check label="Start now" checked={startNow} onChange={setStartNow} />}
          </div>
        )}
        <DialogFooter>
          <Button variant="ghost" size="sm" onClick={onClose}>Cancel</Button>
          <Button size="sm" disabled={!data || add.isPending || (action === "PARAGRAPH" && paragraph.trim().length < 20)} onClick={() => add.mutate()}>{add.isPending ? <Loader2 className="animate-spin" /> : <Sparkles />} Add to queue</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
