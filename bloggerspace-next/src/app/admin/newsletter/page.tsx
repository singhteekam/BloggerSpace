"use client";

import { useState, useMemo, useRef } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { isAxiosError } from "axios";
import { toast } from "sonner";
import { Mail, Search, CheckSquare, Square, Send, Users, History, BellRing } from "lucide-react";
import { useRequireAdmin } from "@/hooks/use-require-admin";
import { adminApi, type UserItem, type Delivery, type NewsletterBatch } from "@/lib/api/admin";

// The composer only needs these fields per recipient (lightweight endpoint).
type NewsletterRecipient = Pick<UserItem, "_id" | "fullName" | "userName" | "email" | "newsletterOptIn">;
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { LoadError, loadFailed } from "@/components/ui/load-error";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { TipTapEditor } from "@/components/editor/tiptap-editor";
import { formatDate } from "@/lib/utils/html";
import { useUnsaved } from "@/components/admin/editorial/context";

export default function AdminNewsletterPage() {
  const { user, isLoading: authLoading } = useRequireAdmin();
  if (authLoading) return <PageSkeleton />;
  if (!user) return null;
  return <NewsletterComposer adminId={user._id} />;
}

const emptyList: NewsletterRecipient[] = [];

function useDelivery(adminId: string) {
  const [progress, setProgress] = useState<Delivery>();
  const cache = useQueryClient();
  const busy = useRef(false);
  const mutation = useMutation({
    retry: false,
    mutationFn: async (first: NewsletterBatch) => {
      let payload = first;

      for (;;) {
        const { data } = await adminApi.sendNewsletter(adminId, payload);
        if (!(data.offset > payload.offset && data.offset <= data.total)) throw new Error("Unconfirmed batch");
        setProgress(data);
        if (data.done || data.pause) return data;
        payload = { requestId: first.requestId, offset: data.offset };
      }
    },
    onError: (err) => toast.error(isAxiosError(err) && err.response?.data?.message || "Delivery uncertain. Check History before resending."),
    onSettled: () => {
      busy.current = false;
      void cache.invalidateQueries({ queryKey: ["newsletter-history", adminId] });
    },
  });
  function start(payload: NewsletterBatch, finished?: () => void) {
    if (busy.current) return;
    busy.current = true;
    setProgress(undefined);
    mutation.mutate(payload, {onSuccess: () => finished?.()});
  }
  return {start, progress, pending: mutation.isPending, error: mutation.isError};
}

type Sending = ReturnType<typeof useDelivery>;

function NewsletterComposer({ adminId }: { adminId: string }) {
  const sending = useDelivery(adminId);
  const { progress, pending, error } = sending;
  useUnsaved(pending, "Sending is in progress. Leaving may interrupt delivery. Leave anyway?");
  return (
    <main className="mx-auto max-w-4xl px-6 py-12">
      <div className="mb-8 flex items-center gap-3">
        <div className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <Mail className="size-5" />
        </div>
        <div>
          <h1 className="font-serif text-2xl font-semibold tracking-tight">Newsletter</h1>
          <p className="text-sm text-muted-foreground">Compose and send an email to selected users.</p>
        </div>
      </div>
      {(pending || progress || error) && <div role="status" className="mb-5 space-y-1 rounded-xl border bg-muted/40 p-4 text-sm">
        {pending && <p>Sending in groups of 10. Keep this page open.</p>}
        {progress && <p>{progress.offset} of {progress.total} processed · {progress.sentCount} accepted by mail server · {progress.failedCount} failed · {progress.skippedCount} skipped · Admin copy {progress.adminCopy}</p>}
        {error && <p>Check History before resending. The last delivery may be unconfirmed.</p>}
        {!pending && !error && progress && !progress.done && <p>Paused after an unsuccessful group. Check mail settings before continuing in History.</p>}
      </div>}
      <Tabs defaultValue="compose">
        <TabsList className="mb-6">
          <TabsTrigger disabled={pending} value="compose"><Mail className="size-3.5 mr-1.5" />Compose</TabsTrigger>
          <TabsTrigger disabled={pending} value="history"><History className="size-3.5 mr-1.5" />History</TabsTrigger>
        </TabsList>
        <TabsContent value="compose" forceMount className="data-[state=inactive]:hidden"><ComposeTab sending={sending} adminId={adminId} /></TabsContent>
        <TabsContent value="history"><HistoryTab sending={sending} adminId={adminId} /></TabsContent>
      </Tabs>
    </main>
  );
}

function ComposeTab({ adminId, sending }: { adminId: string; sending: Sending }) {
  const [search, setSearch] = useState("");
  const [selection, setSelected] = useState<Set<string> | null>(null);
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  useUnsaved(!sending.pending && !!(subject.trim() || message.replace(/<(?!img)[^>]*>/g, "").trim()), "This newsletter is not sent or saved yet. Leave this page?");

  // Composer needs the full recipient list (for select-all + subscriber
  // preselect), so use the lightweight all-recipients endpoint, not the
  // paginated team-users list.
  const recipientsQuery = useQuery({
    queryKey: ["newsletter-recipients", adminId],
    queryFn: () => adminApi.getNewsletterRecipients(adminId).then((r) => r.data),
  });
  const { data: users = emptyList, isLoading } = recipientsQuery;

  const subscriberCount = useMemo(() => users.filter((u) => u.newsletterOptIn).length, [users]);

  const selected = selection ?? new Set(users.filter(u => u.newsletterOptIn).map(u => u.email));

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return users.filter((u) => {
      if (!u.newsletterOptIn) return false;
      if (!q) return true;
      return (
        u.fullName?.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.userName?.toLowerCase().includes(q)
      );
    });
  }, [users, search]);

  const allFilteredSelected =
    filtered.length > 0 && filtered.every((u) => selected.has(u.email));

  const toggleUser = (email: string) => {
    setSelected((prev) => {
      const next = new Set(prev ?? selected);
      if (next.has(email)) next.delete(email);
      else next.add(email);
      return next;
    });
  };

  const toggleAll = () => {
    if (allFilteredSelected) {
      setSelected((prev) => {
        const next = new Set(prev ?? selected);
        filtered.forEach((u) => next.delete(u.email));
        return next;
      });
    } else {
      setSelected((prev) => {
        const next = new Set(prev ?? selected);
        filtered.forEach((u) => next.add(u.email));
        return next;
      });
    }
  };

  function send() {
    if (sending.error && !window.confirm("A previous delivery is uncertain. Have you checked History and confirmed a new send is necessary?")) return;
    if (!window.confirm("Send this newsletter to " + selected.size + " subscribers?")) return;
    const requestId = Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, "0")).join("");
    sending.start({requestId, offset: 0, subject, message, selectedUsers: [...selected].map(value => ({value}))}, () => {
      setSubject("");
      setMessage("");
      setSelected(new Set());
    });
  }

  const canSend = selected.size > 0 && subject.trim() && message.replace(/<(?!img)[^>]*>/g, "").trim();

  return (
      <div inert={sending.pending} className="grid gap-8 lg:grid-cols-2">
        {/* Left — recipient selector */}
        <div className="min-w-0 space-y-4">
          <div className="flex items-center justify-between">
            <Label className="text-sm font-medium">
              Recipients
              {selected.size > 0 && (
                <Badge variant="secondary" className="ml-2">
                  {selected.size} selected
                </Badge>
              )}
            </Label>
            <button
              onClick={toggleAll}
              className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-primary transition-colors"
            >
              {allFilteredSelected ? (
                <CheckSquare className="size-3.5" />
              ) : (
                <Square className="size-3.5" />
              )}
              {allFilteredSelected ? "Deselect all" : "Select all"}
            </button>
          </div>

          {/* Search */}
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
            <Input
              placeholder="Search users…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-8"
            />
          </div>

          {/* Subscribed-only filter */}
          <div className="flex items-center justify-between rounded-md border border-border bg-muted/30 px-3 py-2">
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <BellRing className="size-3.5 text-primary" />
              <span className="font-medium text-foreground">{subscriberCount}</span> subscribed
            </span>
            <span className="text-xs text-muted-foreground">Opted-in members only</span>
          </div>

          {/* User list */}
          <div className="max-h-80 overflow-y-auto rounded-md border divide-y divide-border">
            {loadFailed(recipientsQuery) ? (
              <LoadError query={recipientsQuery} what="the recipients" className="m-2 border-0" />
            ) : isLoading ? (
              Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="flex items-center gap-3 px-3 py-2.5">
                  <Skeleton className="size-4 rounded" />
                  <div className="space-y-1 flex-1">
                    <Skeleton className="h-3 w-32" />
                    <Skeleton className="h-3 w-48" />
                  </div>
                </div>
              ))
            ) : filtered.length === 0 ? (
              <div className="flex flex-col items-center gap-2 py-10 text-center text-sm text-muted-foreground">
                <Users className="size-5" />
                {search ? "No users match your search." : "No users found."}
              </div>
            ) : (
              filtered.map((u) => (
                <UserRow
                  key={u._id}
                  user={u}
                  checked={selected.has(u.email)}
                  onToggle={() => toggleUser(u.email)}
                />
              ))
            )}
          </div>

          <p className="text-xs text-muted-foreground">
            {users.length} total user{users.length !== 1 ? "s" : ""}
          </p>
        </div>

        {/* Right — compose */}
        <div className="min-w-0 space-y-5">
          <div className="space-y-1.5">
            <Label htmlFor="subject">Subject *</Label>
            <Input
              id="subject" maxLength={250}
              placeholder="Email subject…"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label>Message *</Label>
            <TipTapEditor
              content={message}
              onChange={setMessage}
              placeholder="Write your newsletter content here…"
              minHeight="280px"
            />
            <p className="text-xs text-muted-foreground">
              Rich text — formatted as HTML in the email.
            </p>
          </div>

          <Separator />

          <div className="flex items-center justify-between">
            <p className="text-sm text-muted-foreground">
              {selected.size > 0
                ? `Selected ${selected.size} recipient${selected.size !== 1 ? "s" : ""}`
                : "Select recipients to send"}
            </p>
            <Button
              onClick={send}
              disabled={!canSend || sending.pending}
              busy={sending.pending} busyLabel="Sending…">
              <Send className="size-4" />
              Send newsletter
            </Button>
          </div>
        </div>
      </div>
  );
}

function HistoryTab({ adminId, sending }: { adminId: string; sending: Sending }) {
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ["newsletter-history", adminId, page],
    queryFn: () => adminApi.getNewsletterHistory(adminId, page).then((r) => r.data),
  });
  const { data, isLoading } = query;

  const newsletters = data?.newsletters ?? [];
  const totalPages = data?.pages ?? 1;

  if (loadFailed(query)) return <LoadError query={query} what="the sent newsletters" />;
  if (isLoading) return (
    <div className="space-y-3" role="status" aria-busy="true" aria-label="Loading">
      {[0,1,2,3].map((i) => <Skeleton key={i} className="h-20 rounded-xl" />)}
    </div>
  );

  if (newsletters.length === 0) return (
    <div className="flex flex-col items-center gap-3 py-20 text-center text-muted-foreground">
      <History className="size-8" />
      <p className="text-sm">No newsletters sent yet.</p>
    </div>
  );

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">{data?.total ?? 0} newsletter records</p>
      <div className="divide-y divide-border rounded-xl border">
        {newsletters.map((n) => (
          <div key={n._id} className="px-4 py-3 space-y-1">
            <div className="flex items-start justify-between gap-4">
              <p className="font-medium text-sm">{n.subject}</p>
              <Badge variant="secondary" className="shrink-0 text-xs">
                {n.recipientCount} recipient{n.recipientCount !== 1 ? "s" : ""}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">{formatDate(n.sentAt)}</p>
            {n.delivery && <div className="space-y-2 text-sm">
              <p>{n.sentCount} accepted by mail server · {n.failedCount} failed · {n.skippedCount} skipped · Admin copy {n.adminCopy}</p>
              {n.delivery === "processing" && <p>Sending or unconfirmed. Check before resending.</p>}
              {n.delivery === "ready" && typeof n.offset === "number" && n.sentBy === adminId &&
                <Button variant="outline" size="sm" disabled={sending.pending}
                  onClick={() => { if (window.confirm("Continue with the remaining groups?")) sending.start({requestId:n._id, offset:n.offset!, resume:true}); }}>
                  Continue unsent groups ({n.recipientCount - n.offset!})
                </Button>}
              {!!n.failedEmails?.length && <details><summary>Failed addresses</summary>
                <p className="wrap-anywhere">{n.failedEmails.join(", ")}</p></details>}
            </div>}
            {n.recipients.length > 0 && (
              <p className="text-xs text-muted-foreground truncate">
                To: {n.recipients.slice(0, 3).map((r) => r.email).join(", ")}
                {n.recipients.length > 3 && ` +${n.recipients.length - 3} more`}
              </p>
            )}
          </div>
        ))}
      </div>
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2 pt-2">
          <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Prev</Button>
          <span className="text-xs text-muted-foreground">{page} / {totalPages}</span>
          <Button size="sm" variant="outline" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>Next</Button>
        </div>
      )}
    </div>
  );
}

function UserRow({
  user,
  checked,
  onToggle,
}: {
  user: NewsletterRecipient;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      onClick={onToggle}
      className="flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-muted/50"
    >
      {checked ? (
        <CheckSquare className="size-4 shrink-0 text-primary" />
      ) : (
        <Square className="size-4 shrink-0 text-muted-foreground" />
      )}
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 truncate text-sm font-medium">
          {user.fullName ?? user.userName ?? "—"}
          {user.newsletterOptIn && (
            <Badge variant="secondary" className="gap-0.5 px-1.5 py-0 text-[10px] text-primary">
              <BellRing className="size-2.5" />
              Subscribed
            </Badge>
          )}
        </p>
        <p className="truncate text-xs text-muted-foreground">{user.email}</p>
      </div>
    </button>
  );
}

function PageSkeleton() {
  return (
    <main className="mx-auto max-w-4xl px-6 py-12 space-y-6" aria-busy="true">
      <span role="status" className="sr-only">Loading</span>
      <Skeleton className="h-10 w-64" />
      <div className="grid gap-8 lg:grid-cols-2">
        <Skeleton className="h-96 rounded-xl" />
        <Skeleton className="h-96 rounded-xl" />
      </div>
    </main>
  );
}
