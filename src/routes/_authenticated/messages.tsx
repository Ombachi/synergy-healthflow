import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Download, MessageSquare, Paperclip, Plus, Send, FileText, Image as ImageIcon, User, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { displayFileName, formatRoleLabel, isImageAttachment, isPdfAttachment, pickableContacts } from "@/lib/message-display";
import { UNREAD_MESSAGES_KEY, useUnreadMessages } from "@/hooks/use-unread-messages";
import { groupThreadsByContact, type ParticipantRow } from "@/lib/message-threads";

export const Route = createFileRoute("/_authenticated/messages")({
  // The open conversation lives in the page address so a refresh returns to it.
  validateSearch: (search: Record<string, unknown>): { c?: string } => {
    const c = search["c"];
    return typeof c === "string" && c ? { c: c.slice(0, 80) } : {};
  },
  head: () => ({ meta: [{ title: "Messages — Litu Vault" }, { name: "description", content: "Messages workspace in Litu Vault, scoped to your active facility." }, { property: "og:title", content: "Messages — Litu Vault" }, { property: "og:description", content: "Messages workspace in Litu Vault, scoped to your active facility." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: Messages,
});

interface Thread { id: string; subject: string; updated_at: string; created_by: string }
interface Message { id: string; thread_id: string; sender_id: string; body: string; created_at: string }
interface Directory { id: string; full_name: string | null; role: string }
interface Attachment { id: string; message_id: string; file_path: string; file_name: string; mime_type: string | null; size_bytes: number | null }

const MAX_SIZE = 10 * 1024 * 1024;
const ALLOWED = /^(application\/pdf|image\/(png|jpe?g|gif|webp)|text\/.*)$/;

function Messages() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const meId = user?.id ?? "";
  const { c: activeKey } = Route.useSearch();
  const navigate = Route.useNavigate();
  const setActiveKey = (key: string | null) => { void navigate({ to: ".", search: key ? { c: key } : {}, replace: true }); };
  const [body, setBody] = useState("");
  const [pending, setPending] = useState<File | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [subject, setSubject] = useState("");
  const [pickedIds, setPickedIds] = useState<string[]>([]);
  const [viewing, setViewing] = useState<{ attachment: Attachment; url: string } | null>(null);

  const threads = useQuery({ queryKey: ["threads"], queryFn: async () => {
    const { data, error } = await supabase.from("message_threads" as never).select("id, subject, updated_at, created_by").order("updated_at", { ascending: false });
    if (error) throw error; return (data as unknown as Thread[]) ?? [];
  }});

  const threadIdsKey = (threads.data ?? []).map((t) => t.id).sort().join(",");
  const participants = useQuery({ queryKey: ["thread-participants", threadIdsKey], enabled: threadIdsKey.length > 0, queryFn: async () => {
    const { data, error } = await supabase.from("thread_participants" as never).select("thread_id, user_id").in("thread_id", threadIdsKey.split(",") as never);
    if (error) throw error; return (data as unknown as ParticipantRow[]) ?? [];
  }});

  // One conversation per person: every 1-on-1 thread with the same contact is shown as a single history.
  const conversations = useMemo(() => {
    const rows: ParticipantRow[] = [
      ...(participants.data ?? []),
      ...(threads.data ?? []).map((t) => ({ thread_id: t.id, user_id: t.created_by })),
    ];
    return groupThreadsByContact(threads.data ?? [], rows, meId);
  }, [threads.data, participants.data, meId]);
  const activeConv = conversations.find((c) => c.key === activeKey) ?? null;
  const activeThreadIds = activeConv?.threadIds ?? [];
  const activeThreadsKey = [...activeThreadIds].sort().join(",");
  const replyThreadId = activeThreadIds[0] ?? null;

  const messages = useQuery({ queryKey: ["messages", activeThreadsKey], enabled: activeThreadIds.length > 0, queryFn: async () => {
    const { data, error } = await supabase.from("messages" as never).select("id, thread_id, sender_id, body, created_at").in("thread_id", activeThreadIds as never).order("created_at");
    if (error) throw error; return (data as unknown as Message[]) ?? [];
  }});

  // Opening a conversation marks it read, which clears its unread badge here and on the Messages menu icon.
  const unread = useUnreadMessages();
  const loadedCount = messages.data?.length ?? -1;
  useEffect(() => {
    if (!meId || !activeThreadsKey || loadedCount < 0) return;
    void supabase.from("thread_participants" as never)
      .update({ last_read_at: new Date().toISOString() } as never)
      .eq("user_id", meId).in("thread_id", activeThreadsKey.split(",") as never)
      .then(() => { void qc.invalidateQueries({ queryKey: [UNREAD_MESSAGES_KEY] }); });
  }, [meId, activeThreadsKey, loadedCount, qc]);

  const msgIds = messages.data?.map((m) => m.id) ?? [];
  const attachments = useQuery({ queryKey: ["att", activeThreadsKey, msgIds.join(",")], enabled: msgIds.length > 0, queryFn: async () => {
    const { data, error } = await supabase.from("message_attachments" as never).select("*").in("message_id", msgIds as never);
    if (error) throw error; return (data as unknown as Attachment[]) ?? [];
  }});

  const directory = useQuery({ queryKey: ["directory"], queryFn: async () => {
    const { data, error } = await supabase.rpc("list_messageable_users" as never);
    if (error) throw error; return (data as unknown as Directory[]) ?? [];
  }});

  // Names: the staff directory first, then profiles, then the patient register for people who are not staff.
  const peopleIds = Array.from(new Set([
    ...conversations.flatMap((c) => c.contactIds),
    ...(messages.data ?? []).map((m) => m.sender_id),
  ])).filter((id) => id && id !== meId).sort();
  const peopleKey = peopleIds.join(",");
  const profiles = useQuery({ queryKey: ["msg-profiles", peopleKey], enabled: peopleIds.length > 0, queryFn: async () => {
    const { data, error } = await supabase.from("profiles" as never).select("id, full_name").in("id", peopleIds as never);
    if (error) throw error; return (data as unknown as { id: string; full_name: string | null }[]) ?? [];
  }});
  const patientPeople = useQuery({ queryKey: ["msg-patients", peopleKey], enabled: peopleIds.length > 0, queryFn: async () => {
    const { data, error } = await supabase.from("patients" as never).select("user_id, full_name").in("user_id", peopleIds as never);
    if (error) return [];
    return (data as unknown as { user_id: string; full_name: string | null }[]) ?? [];
  }});
  const personOf = (id: string) => {
    if (id === meId) return { name: "You", role: "" };
    const entry = directory.data?.find((d) => d.id === id);
    const patient = patientPeople.data?.find((x) => x.user_id === id);
    const name = entry?.full_name ?? profiles.data?.find((x) => x.id === id)?.full_name ?? patient?.full_name ?? (patient ? "Patient" : "Unknown contact");
    const role = entry && !["patient", "athlete"].includes(entry.role) ? formatRoleLabel(entry.role) : patient || entry ? "Patient" : "";
    return { name, role };
  };
  const titleOf = (c: (typeof conversations)[number]) => {
    const only = c.kind === "direct" ? c.contactIds[0] : undefined;
    return only ? personOf(only).name : c.subject;
  };

  // Short-lived signed links for inline image previews (private bucket).
  const imagePaths = (attachments.data ?? []).filter(isImageAttachment).map((a) => a.file_path).sort();
  const thumbs = useQuery({ queryKey: ["att-thumbs", imagePaths.join(",")], enabled: imagePaths.length > 0, staleTime: 30 * 60 * 1000, queryFn: async () => {
    const { data, error } = await supabase.storage.from("message-attachments").createSignedUrls(imagePaths, 3600);
    if (error) throw error;
    const map: Record<string, string> = {};
    for (const row of data ?? []) if (row.path && row.signedUrl) map[row.path] = row.signedUrl;
    return map;
  }});

  useEffect(() => {
    if (!meId) return;
    const ch = supabase.channel(`msg-${meId}-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, () => {
        void qc.invalidateQueries({ queryKey: ["messages"] });
        void qc.invalidateQueries({ queryKey: ["threads"] });
      })
      .subscribe();
    return () => { void supabase.removeChannel(ch); };
  }, [meId, qc]);

  const send = useMutation({
    mutationFn: async () => {
      if (!replyThreadId || (!body.trim() && !pending)) return;
      if (pending && pending.size > MAX_SIZE) throw new Error("Attachments can be at most 10 MB.");
      if (pending && !ALLOWED.test(pending.type)) throw new Error("Only PDFs, images and text files can be attached.");
      const { data: m, error } = await supabase.from("messages" as never).insert({
        thread_id: replyThreadId, sender_id: user!.id, body: body.trim() || (pending ? `📎 ${pending.name}` : ""),
      } as never).select("id").single();
      if (error) throw error;
      const msgId = (m as { id: string }).id;

      if (pending) {
        const path = `${user!.id}/${msgId}/${pending.name}`;
        const { error: upErr } = await supabase.storage.from("message-attachments").upload(path, pending, { contentType: pending.type });
        if (upErr) throw upErr;
        const { error: aErr } = await supabase.from("message_attachments" as never).insert({
          message_id: msgId, file_path: path, file_name: pending.name,
          mime_type: pending.type, size_bytes: pending.size, uploaded_by: user!.id,
        } as never);
        if (aErr) throw aErr;
      }
    },
    onSuccess: () => { setBody(""); setPending(null); if (fileRef.current) fileRef.current.value = ""; void qc.invalidateQueries({ queryKey: ["messages"] }); void qc.invalidateQueries({ queryKey: ["att"] }); void qc.invalidateQueries({ queryKey: ["threads"] }); },
    onError: (e: Error) => toast.error(e.message),
  });

  const createThread = useMutation({
    mutationFn: async () => {
      if (pickedIds.length === 0) throw new Error("Choose who to message.");
      const only = pickedIds.length === 1 ? pickedIds[0] : undefined;
      // A chat with this person already exists: continue it instead of starting a second one.
      const existing = only ? conversations.find((c) => c.key === `user:${only}`) : undefined;
      if (existing) return existing.key;
      if (!only && !subject.trim()) throw new Error("Give the group conversation a name.");
      const { data: t, error } = await supabase.from("message_threads" as never).insert({ subject: subject.trim() || "Direct message", created_by: user!.id } as never).select("id").single();
      if (error) throw error;
      const threadId = (t as { id: string }).id;
      const rows = [{ thread_id: threadId, user_id: user!.id }, ...pickedIds.map((id) => ({ thread_id: threadId, user_id: id }))];
      const { error: pErr } = await supabase.from("thread_participants" as never).insert(rows as never);
      if (pErr) throw pErr;
      return only ? `user:${only}` : `thread:${threadId}`;
    },
    onSuccess: (key) => { setOpen(false); setSubject(""); setPickedIds([]); setActiveKey(key); void qc.invalidateQueries({ queryKey: ["threads"] }); void qc.invalidateQueries({ queryKey: ["thread-participants"] }); },
    onError: (e: Error) => toast.error(e.message),
  });

  // Opens the file inside the app; a new browser tab opened after a wait is blocked by most browsers.
  async function openAttachment(a: Attachment) {
    const { data, error } = await supabase.storage.from("message-attachments").createSignedUrl(a.file_path, 3600);
    if (error || !data?.signedUrl) { toast.error("This attachment could not be opened. It may have been removed."); return; }
    setViewing({ attachment: a, url: data.signedUrl });
  }

  const subjectOfThread = (id: string) => threads.data?.find((t) => t.id === id)?.subject ?? "";

  return (
    <div className="flex h-[calc(100vh-7rem)] gap-4">
      <div className="flex w-72 shrink-0 flex-col rounded-lg border bg-card">
        <div className="flex items-center justify-between border-b px-3 py-2">
          <div className="text-sm font-medium">Conversations</div>
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild><Button size="sm" variant="ghost" aria-label="New conversation"><Plus className="h-4 w-4" /></Button></DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>New conversation</DialogTitle></DialogHeader>
              <div className="space-y-3">
                <div>
                  <Label>Send to</Label>
                  <div className="mt-1 max-h-56 space-y-1 overflow-auto rounded border p-2">
                    {pickableContacts(directory.data ?? [], meId).map((d) => (
                      <label key={d.id} className="flex items-center gap-2 rounded px-1 py-1 text-sm hover:bg-accent">
                        <input type="checkbox" checked={pickedIds.includes(d.id)}
                          onChange={(e) => setPickedIds((prev) => e.target.checked ? [...prev, d.id] : prev.filter((x) => x !== d.id))} />
                        <span>{d.full_name ?? "Unnamed account"}</span>
                        <span className="ml-auto text-xs text-muted-foreground">{formatRoleLabel(d.role)}</span>
                      </label>
                    ))}
                  </div>
                </div>
                {pickedIds.length > 1
                  ? <div><Label htmlFor="msg-group-name">Group name</Label><Input id="msg-group-name" maxLength={120} value={subject} onChange={(e) => setSubject(e.target.value)} /></div>
                  : <p className="text-xs text-muted-foreground">Messages with one person are kept in a single conversation under their name.</p>}
              </div>
              <DialogFooter><Button onClick={() => createThread.mutate()} disabled={createThread.isPending || pickedIds.length === 0}>{pickedIds.length > 1 ? "Start group" : "Open conversation"}</Button></DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
        <div className="flex-1 divide-y overflow-auto">
          {threads.isError && <div role="alert" className="p-4 text-sm text-destructive">Conversations could not be loaded.</div>}
          {threads.data && conversations.length === 0 && <div className="p-4 text-sm text-muted-foreground">No conversations.</div>}
          {conversations.map((c) => {
            const only = c.kind === "direct" ? c.contactIds[0] : undefined;
            const role = only ? personOf(only).role : `${c.contactIds.length + 1} people`;
            const unreadCount = c.threadIds.reduce((sum, id) => sum + (unread.byThread[id] ?? 0), 0);
            return (
              <button key={c.key} onClick={() => setActiveKey(c.key)}
                className={`flex w-full items-start gap-2 px-3 py-2 text-left text-sm hover:bg-accent ${activeKey === c.key ? "bg-accent" : ""}`}>
                {only ? <User className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" /> : <Users className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />}
                <span className="min-w-0 flex-1">
                  <span className={`block truncate ${unreadCount > 0 ? "font-semibold" : "font-medium"}`}>{titleOf(c)}</span>
                  <span className="block truncate text-xs text-muted-foreground">{role ? `${role} · ` : ""}{new Date(c.updated_at).toLocaleString("en-GB")}</span>
                </span>
                {unreadCount > 0 && <span aria-label={`${unreadCount} unread`} className="mt-0.5 shrink-0 rounded-full bg-destructive px-1.5 py-0.5 text-[10px] font-semibold text-destructive-foreground">{unreadCount > 99 ? "99+" : unreadCount}</span>}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex min-w-0 flex-1 flex-col rounded-lg border bg-card">
        {!activeConv ? (
          <div className="flex flex-1 flex-col items-center justify-center text-muted-foreground">
            <MessageSquare className="mb-2 h-8 w-8" /> Select a conversation
          </div>
        ) : (
          <>
            <div className="border-b px-4 py-2">
              <div className="truncate font-medium">{titleOf(activeConv)}</div>
              <div className="truncate text-xs text-muted-foreground">
                {activeConv.kind === "direct" ? (personOf(activeConv.contactIds[0] ?? "").role || "Direct conversation") : activeConv.contactIds.map((id) => personOf(id).name).join(", ")}
              </div>
            </div>
            <div className="flex-1 space-y-3 overflow-auto p-4">
              {messages.isError && <p role="alert" className="text-sm text-destructive">Messages could not be loaded.</p>}
              {messages.data?.map((m, i) => {
                const atts = attachments.data?.filter((a) => a.message_id === m.id) ?? [];
                const mine = m.sender_id === user?.id;
                const who = personOf(m.sender_id);
                const newTopic = activeThreadIds.length > 1 && messages.data?.[i - 1]?.thread_id !== m.thread_id;
                return (
                  <div key={m.id} className="space-y-3">
                    {newTopic && subjectOfThread(m.thread_id) && <div className="text-center text-[11px] text-muted-foreground">— {subjectOfThread(m.thread_id)} —</div>}
                    <div className={`max-w-[75%] rounded-lg px-3 py-2 text-sm ${mine ? "ml-auto bg-primary text-primary-foreground" : "bg-muted"}`}>
                      <div className={`mb-0.5 text-[11px] font-semibold ${mine ? "text-primary-foreground/80" : "text-foreground/80"}`}>
                        {who.name}{who.role && <span className="font-normal opacity-80"> · {who.role}</span>}
                      </div>
                      {m.body && <div className="whitespace-pre-wrap break-words">{m.body}</div>}
                      {atts.map((a) => {
                        const thumb = isImageAttachment(a) ? thumbs.data?.[a.file_path] : undefined;
                        return thumb ? (
                          <button key={a.id} type="button" onClick={() => setViewing({ attachment: a, url: thumb })} className="mt-2 block overflow-hidden rounded border border-border/50" title={`Open ${a.file_name}`}>
                            <img src={thumb} alt={a.file_name} loading="lazy" className="max-h-48 max-w-[240px] object-cover" />
                          </button>
                        ) : (
                          <button key={a.id} type="button" onClick={() => void openAttachment(a)}
                            className={`mt-2 flex items-center gap-2 rounded border px-2 py-1 text-xs ${mine ? "border-primary-foreground/30 hover:bg-primary-foreground/10" : "border-border hover:bg-background"}`}>
                            {isImageAttachment(a) ? <ImageIcon className="h-3.5 w-3.5" /> : <FileText className="h-3.5 w-3.5" />}
                            <span className="max-w-[200px] truncate">{displayFileName(a.file_name)}</span>
                            <span className="opacity-70">{a.size_bytes ? `${Math.round(a.size_bytes / 1024)}KB` : ""}</span>
                          </button>
                        );
                      })}
                      <div className="mt-1 text-[10px] opacity-70">{new Date(m.created_at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</div>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="space-y-2 border-t p-3">
              {pending && (
                <div className="flex items-center justify-between rounded border bg-muted/50 px-2 py-1 text-xs">
                  <span>📎 {pending.name} ({Math.round(pending.size / 1024)}KB)</span>
                  <button className="text-destructive" aria-label="Remove attachment" onClick={() => { setPending(null); if (fileRef.current) fileRef.current.value = ""; }}>×</button>
                </div>
              )}
              <div className="flex items-end gap-2">
                <input ref={fileRef} type="file" className="hidden" accept=".pdf,image/*,text/*"
                  onChange={(e) => setPending(e.target.files?.[0] ?? null)} />
                <Button size="icon" variant="outline" onClick={() => fileRef.current?.click()} title="Attach file"><Paperclip className="h-4 w-4" /></Button>
                <Textarea rows={2} placeholder="Type a message..." value={body} onChange={(e) => setBody(e.target.value)} />
                <Button onClick={() => send.mutate()} disabled={send.isPending || (!body.trim() && !pending)} aria-label="Send message"><Send className="h-4 w-4" /></Button>
              </div>
            </div>
          </>
        )}
      </div>

      <Dialog open={viewing !== null} onOpenChange={(v) => { if (!v) setViewing(null); }}>
        <DialogContent className="max-h-[92vh] w-[calc(100vw-2rem)] max-w-3xl grid-cols-[minmax(0,1fr)] overflow-y-auto">
          <DialogHeader className="min-w-0 pr-8"><DialogTitle className="truncate text-base" title={viewing?.attachment.file_name}>{viewing ? displayFileName(viewing.attachment.file_name) : ""}</DialogTitle></DialogHeader>
          {viewing && (isImageAttachment(viewing.attachment)
            ? <img src={viewing.url} alt={viewing.attachment.file_name} className="mx-auto block h-auto max-h-[65vh] w-auto max-w-full rounded object-contain" />
            : isPdfAttachment(viewing.attachment)
              ? <iframe src={viewing.url} title={viewing.attachment.file_name} className="h-[65vh] w-full rounded border" />
              : <p className="text-sm text-muted-foreground">This file type has no preview. Download it to open it.</p>)}
          <DialogFooter>
            {viewing && <Button asChild variant="outline"><a href={viewing.url} target="_blank" rel="noreferrer" download={viewing.attachment.file_name}><Download /> Download</a></Button>}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
