"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { CheckCircle2, CircleAlert, CircleDashed, Copy, ExternalLink, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Panel } from "@/components/admin/kit";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiMessage } from "@/lib/api/content";
import { editorialApi, formatTime, type Preset } from "@/lib/api/editorial";
import { SureButton, TabLink, useAction } from "./context";
import type { PanelProps } from "./studio";

const DOMAINS = [
  new URL(process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:5000").hostname, "react.dev", "developer.mozilla.org", "nodejs.org", "expressjs.com", "www.mongodb.com", "mongoosejs.com", "nextjs.org",
  "www.typescriptlang.org", "docs.oracle.com", "docs.spring.io", "spring.io", "en.cppreference.com", "cheatsheetseries.owasp.org", "docs.python.org",
];
const link = "font-medium text-primary underline underline-offset-2";

export function Connections({ state, live }: PanelProps) {
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <ul className="space-y-3">{[...state.presets].sort((a, b) => Number(b.connected) - Number(a.connected)).map((p) => <li key={`${p.id}-${p.addedAt}`}><Card preset={p} ready={state.ready} busy={Boolean(live.run)} isDefault={p.id === state.settings.preset} /></li>)}</ul>
      <div className="space-y-4 text-sm">
        <Panel title="Websites the cloud environment must allow">
          <p className="text-muted-foreground">If a run ends with “Claude never reached the site”, the first line is missing in the network settings of the environment <b className="font-medium text-foreground">BloggerSpace Editorial</b>.</p>
          <code className="my-3 block select-all whitespace-pre-wrap break-all rounded-lg bg-muted p-3 text-xs">{DOMAINS.join("\n")}</code>
          <Button size="sm" className="h-10" variant="outline" onClick={() => navigator.clipboard.writeText(DOMAINS.join("\n")).then(() => toast.success("Copied."), () => toast.error("The browser did not allow copying."))}><Copy /> Copy the list</Button>
        </Panel>
        <Panel>
          <details><summary className="cursor-pointer font-semibold">How to connect another preset</summary>
            <ol className="mt-3 list-decimal space-y-3 pl-5 marker:text-muted-foreground">
              <li>Open <a className={link} href="https://claude.ai/code/routines" target="_blank" rel="noreferrer">your scheduled tasks</a>, choose the one named <b>BloggerSpace Editorial</b> with the name of the preset, then Edit.</li>
              <li>Select the environment <b>BloggerSpace Editorial</b>. If it does not exist yet, create it with <b>Custom</b> network access and the list above, and keep the default package managers.</li>
              <li>Add a trigger of type <b>API</b>, save, and press <b>Generate token</b>. It is shown once.</li>
              <li>Paste the address and the token here, then press <b>Test connection</b>.</li>
            </ol>
          </details>
        </Panel>
        <p className="px-1 text-xs text-muted-foreground">A token can only start its own task. It is stored encrypted on the server and never shown again. All presets use your Claude plan, none needs API billing.</p>
      </div>
    </div>
  );
}

function Card({ preset: p, ready, busy, isDefault }: { preset: Preset; ready: boolean; busy: boolean; isDefault: boolean }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ url: "", token: "", label: "", model: "", effort: "" });
  const field = (key: keyof typeof f, label: string, props?: React.ComponentProps<typeof Input>) => (
    <div className="space-y-1.5"><Label htmlFor={`${p.id}-${key}`}>{label}</Label><Input id={`${p.id}-${key}`} value={f[key]} onChange={(e) => setF({ ...f, [key]: e.target.value })} className="h-11 rounded-lg" autoComplete="off" spellCheck={false} {...props} /></div>
  );
  const connect = useAction(() => editorialApi.connect(p.id, f), () => { setF({ url: "", token: "", label: "", model: "", effort: "" }); setOpen(false); });
  const disconnect = useAction(() => editorialApi.disconnect(p.id));
  const test = useAction(() => editorialApi.testRun(p.id));
  const check = useMutation({ mutationFn: () => editorialApi.check(p.id), onError: (e) => toast.error(apiMessage(e)) });

  return (
    <Panel className="space-y-3">
      <div>
        <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">{p.label}
          {/* A saved key is not proof. Only a call from Claude is. */}
          {!p.connected ? <Badge variant="outline">Not connected</Badge> : p.lastContactAt ? <Badge variant="success"><CheckCircle2 className="size-3" /> Works</Badge> : <Badge variant="warning">Key saved, not proven</Badge>}
          {isDefault && <Badge variant="secondary">Default</Badge>}
        </p>
        <p className="mt-0.5 text-sm text-muted-foreground">{p.model ? `${p.model}, ${p.effort || "default"} effort. ` : ""}{p.use}.</p>
        {p.connected && <p className="mt-1 text-xs text-muted-foreground">Last start accepted: {formatTime(p.lastOkAt)}. Last contact: {formatTime(p.lastContactAt)}.</p>}
        {p.lastError && <p className="mt-1 break-words text-xs text-destructive">{p.lastError}</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        {p.connected && <Button size="sm" className="h-10" disabled={busy || test.isPending} onClick={() => test.mutate(undefined)}>{test.isPending && <Loader2 className="animate-spin" />} Test connection</Button>}
        {p.connected && <Button size="sm" className="h-10" variant="outline" disabled={check.isPending} onClick={() => check.mutate()}>{check.isPending && <Loader2 className="animate-spin" />} Check settings</Button>}
        <Button size="sm" className="h-10" variant={p.connected ? "ghost" : "outline"} disabled={!ready} aria-expanded={open} onClick={() => setOpen(!open)}>{p.connected ? "Replace key" : "Connect"}</Button>
        {p.connected && <SureButton size="sm" className="h-10" variant="ghost" sure="Yes, disconnect" pending={disconnect.isPending} onSure={() => disconnect.mutate(undefined)}>Disconnect</SureButton>}
      </div>
      {test.isSuccess && <p className="text-xs text-muted-foreground">Claude starts, says hello and stops. No blog is touched. Watch it on the <TabLink to="overview" className={link}>Overview</TabLink>. It uses a very small part of your plan.</p>}
      {check.data && <ul className="space-y-2 border-t border-border pt-3 text-sm">{check.data.checks.map((c) => { const Icon = c.ok ? CheckCircle2 : c.ok === false ? CircleAlert : CircleDashed; return <li key={c.label} className="flex gap-2.5"><Icon aria-hidden="true" className={`mt-0.5 size-4 shrink-0 ${c.ok ? "text-success" : c.ok === false ? "text-warning" : "text-muted-foreground"}`} /><span className="min-w-0"><span className="font-medium">{c.label}</span><span className="block break-words text-muted-foreground">{c.detail}</span></span></li>; })}</ul>}
      {open && (
        <form className="space-y-3 border-t border-border pt-4" onSubmit={(e) => { e.preventDefault(); connect.mutate(undefined); }}>
          {field("url", "Address of the API trigger", { placeholder: "https://api.anthropic.com/v1/claude_code/routines/trig_…/fire", required: true })}
          {field("token", "Token", { type: "password", autoComplete: "new-password", required: true })}
          {p.id === "CUSTOM" && <>{field("label", "Name")}{field("model", "Model of that task", { placeholder: "Sonnet 5.6", required: true })}{field("effort", "Effort", { placeholder: "medium" })}</>}
          <div className="flex flex-wrap items-center gap-3"><Button size="sm" className="h-10" disabled={connect.isPending || !f.url || !f.token}>{connect.isPending && <Loader2 className="animate-spin" />} Save connection</Button><a href="https://claude.ai/code/routines" target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center gap-1 text-xs font-medium text-primary hover:underline">Open scheduled tasks <ExternalLink className="size-3" /></a></div>
        </form>
      )}
    </Panel>
  );
}
