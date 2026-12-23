"use client";

import { useState } from "react";
import { CheckCircle2, ExternalLink, Loader2 } from "lucide-react";
import { Panel } from "@/components/admin/kit";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { editorialApi, formatTime, type Preset, type StudioState } from "@/lib/api/editorial";
import { useAction } from "./studio";

const DOMAINS = [
  new URL(process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:5000").hostname, "react.dev", "developer.mozilla.org", "nodejs.org", "expressjs.com", "www.mongodb.com", "mongoosejs.com", "nextjs.org",
  "www.typescriptlang.org", "en.cppreference.com", "cheatsheetseries.owasp.org", "docs.python.org",
];

export function Connection({ data }: { data: StudioState }) {
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <Panel title="How to connect" className="text-sm">
        <ol className="list-decimal space-y-3 pl-5 marker:text-muted-foreground">
          <li>Open <a className="font-medium text-primary underline underline-offset-2" href="https://claude.ai/code" target="_blank" rel="noreferrer">claude.ai/code</a> and create a cloud environment named <b>BloggerSpace Editorial</b> with <b>Custom</b> network access. Allow these domains and keep the default package managers:
            <code className="mt-2 block select-all whitespace-pre-wrap break-all rounded-lg bg-muted p-3 text-xs">{DOMAINS.join("\n")}</code>
          </li>
          <li>Open <a className="font-medium text-primary underline underline-offset-2" href="https://claude.ai/code/routines" target="_blank" rel="noreferrer">your scheduled tasks</a>, choose <b>BloggerSpace Editorial - Balanced</b>, then Edit. Select the new environment.</li>
          <li>In the same form add a trigger of type <b>API</b>, save, and press <b>Generate token</b>. It is shown once.</li>
          <li>Paste the address and the token here.</li>
        </ol>
        <p className="mt-4 text-muted-foreground">The token can only start this one task. It is stored encrypted on the server and is never shown again. The other presets are connected the same way, whenever you want them.</p>
      </Panel>
      <div className="space-y-3">{data.presets.map((p) => <Card key={`${p.id}-${p.addedAt}`} preset={p} ready={data.ready} />)}</div>
    </div>
  );
}

function Card({ preset: p, ready }: { preset: Preset; ready: boolean }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ url: "", token: "", label: "", model: "", effort: "" });
  const field = (key: keyof typeof f, label: string, props?: React.ComponentProps<typeof Input>) => (
    <div className="space-y-1.5"><Label htmlFor={`${p.id}-${key}`}>{label}</Label><Input id={`${p.id}-${key}`} value={f[key]} onChange={(e) => setF({ ...f, [key]: e.target.value })} className="h-10 rounded-lg" autoComplete="off" spellCheck={false} {...props} /></div>
  );
  const connect = useAction(() => editorialApi.connect(p.id, f), () => { setF({ url: "", token: "", label: "", model: "", effort: "" }); setOpen(false); });
  const disconnect = useAction(() => editorialApi.disconnect(p.id));

  return (
    <Panel>
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1 basis-48">
          <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">{p.label}{p.connected ? <Badge variant="success"><CheckCircle2 className="size-3" /> Connected</Badge> : <Badge variant="outline">Not connected</Badge>}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">{p.model ? `${p.model}, ${p.effort || "default"} effort. ` : ""}{p.use}.{p.connected && ` Last start: ${formatTime(p.lastOkAt)}.`}</p>
          {p.lastError && <p className="mt-1 break-words text-xs text-destructive">{p.lastError}</p>}
        </div>
        {p.connected && <Button size="sm" variant="ghost" disabled={disconnect.isPending} onClick={() => disconnect.mutate(undefined)}>Disconnect</Button>}
        <Button size="sm" variant="outline" disabled={!ready} aria-expanded={open} onClick={() => setOpen(!open)}>{p.connected ? "Replace key" : "Connect"}</Button>
      </div>
      {open && (
        <form className="mt-4 space-y-3 border-t border-border pt-4" onSubmit={(e) => { e.preventDefault(); connect.mutate(undefined); }}>
          {field("url", "Address of the API trigger", { placeholder: "https://api.anthropic.com/v1/claude_code/routines/trig_…/fire", required: true })}
          {field("token", "Token", { type: "password", autoComplete: "new-password", required: true })}
          {p.id === "CUSTOM" && <>{field("label", "Name")}{field("model", "Model of that task", { placeholder: "Sonnet 5.6", required: true })}{field("effort", "Effort", { placeholder: "medium" })}</>}
          <div className="flex items-center gap-3"><Button size="sm" disabled={connect.isPending || !f.url || !f.token}>{connect.isPending && <Loader2 className="animate-spin" />} Save connection</Button><a href="https://claude.ai/code/routines" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">Open scheduled tasks <ExternalLink className="size-3" /></a></div>
        </form>
      )}
    </Panel>
  );
}
