import React, { useState, useEffect, useRef } from 'react';
import {
  collection,
  query,
  orderBy,
  limit,
  onSnapshot,
} from 'firebase/firestore';
import { Send, MessageSquare, Pencil, Trash2, Check, X, Search } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import {
  deleteChatMessage,
  editChatMessage,
  mapMessageDoc,
  sendChatMessage,
} from '../lib/firestoreService.ts';
import { EmptyState, useToast } from '../components/ui/Primitives.tsx';
import { getInitials } from '../lib/assets.ts';
import type { WorkspaceData } from '../hooks/useWorkspaceData.ts';
import type { ChatMessageRecord, UserProfile } from '../types/domain.ts';

export function MessagesPage({
  user,
  data,
}: {
  user: UserProfile;
  data: WorkspaceData;
}) {
  const { notify } = useToast();
  const [activeGroupId, setActiveGroupId] = useState<string>('');
  const [messages, setMessages] = useState<ChatMessageRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const endRef = useRef<HTMLDivElement>(null);

  const resolvedGroupId =
    activeGroupId && data.groupsById.has(activeGroupId)
      ? activeGroupId
      : data.groups[0]?.id ?? '';
  const activeGroup = resolvedGroupId ? data.groupsById.get(resolvedGroupId) ?? null : null;

  // Real-time Firestore listener scoped solely to the active chat room
  useEffect(() => {
    if (!resolvedGroupId) {
      setMessages([]);
      return;
    }

    setLoading(true);
    const msgQ = query(
      collection(db, 'groups', resolvedGroupId, 'messages'),
      orderBy('createdAt', 'asc'),
      limit(100),
    );

    const unsub = onSnapshot(
      msgQ,
      (snap) => {
        setMessages(
          snap.docs.map((d) => mapMessageDoc(d.id, d.data() as Record<string, unknown>)),
        );
        setLoading(false);
      },
      (err) => {
        setLoading(false);
        handleFirestoreError(err, OperationType.LIST, `groups/${resolvedGroupId}/messages`);
      },
    );

    return unsub;
  }, [resolvedGroupId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroup || !draft.trim()) return;
    setSending(true);
    try {
      await sendChatMessage({ group: activeGroup, sender: user, text: draft });
      setDraft('');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Message failed to send.', 'error');
    } finally {
      setSending(false);
    }
  };

  const handleSaveEdit = async (messageId: string) => {
    if (!activeGroup || !editDraft.trim()) return;
    try {
      await editChatMessage({ groupId: activeGroup.id, messageId, text: editDraft });
      setEditingId(null);
      setEditDraft('');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not edit message.', 'error');
    }
  };

  const handleDelete = async (messageId: string) => {
    if (!activeGroup) return;
    try {
      await deleteChatMessage(activeGroup.id, messageId);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not delete message.', 'error');
    }
  };

  if (data.groups.length === 0) {
    return (
      <EmptyState
        icon={MessageSquare}
        title="No group channels yet"
        description="Create or join a group to start real-time expense discussions with members."
      />
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight">Group messages</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Real-time synchronized chat restricted to verified group members.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111820] overflow-hidden min-h-[560px]">
        {/* Group Channels List */}
        <aside className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
            Channels ({data.groups.length})
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800/60 max-h-56 lg:max-h-[520px] overflow-y-auto">
            {data.groups.map((g) => {
              const active = g.id === activeGroup?.id;
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setActiveGroupId(g.id)}
                  className={`w-full text-left px-4 py-3.5 transition-colors ${
                    active
                      ? 'bg-[#0F6B4D]/8 text-[#0F6B4D] dark:bg-[#1FA879]/12 dark:text-[#5BE0B2]'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <p className="font-medium text-sm truncate">{g.name}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {g.type} · {(data.membersByGroup[g.id] ?? []).length} members
                  </p>
                </button>
              );
            })}
          </div>
        </aside>

        {/* Conversation Pane */}
        <div className="lg:col-span-8 flex flex-col min-h-[420px]">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-display text-sm font-semibold truncate">{activeGroup?.name}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Live sync · max 2,000 characters per message
              </p>
            </div>
            <div className="relative w-full sm:w-52">
              <Search className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search messages..."
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1117] pl-8 pr-2.5 py-1.5 text-xs focus:border-[#0F6B4D] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-4 max-h-[400px]">
            {loading ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">Loading messages...</p>
            ) : messages.length === 0 ? (
              <div className="py-16 text-center text-sm text-slate-500 dark:text-slate-400">
                No messages in {activeGroup?.name} yet. Send the first note below.
              </div>
            ) : (
              messages
                .filter((msg) => {
                  const q = searchQuery.trim().toLowerCase();
                  if (!q) return true;
                  return msg.text.toLowerCase().includes(q) || msg.senderName.toLowerCase().includes(q);
                })
                .map((msg) => {
                const isMine = msg.senderUid === user.uid;
                const isEditing = editingId === msg.id;
                return (
                  <div
                    key={msg.id}
                    className={`flex gap-3 ${isMine ? 'flex-row-reverse' : 'flex-row'}`}
                  >
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                      {getInitials(msg.senderName)}
                    </div>
                    <div className={`max-w-[75%] ${isMine ? 'items-end' : 'items-start'} flex flex-col`}>
                      <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                        <span className="font-medium text-slate-700 dark:text-slate-300">
                          {isMine ? 'You' : msg.senderName}
                        </span>
                        <span className="font-mono tabular-nums">
                          {new Date(msg.createdAtMs).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                        {msg.edited && !msg.deleted && <span>edited</span>}
                      </div>

                      {isEditing ? (
                        <div className="flex items-center gap-1.5 w-full">
                          <input
                            type="text"
                            maxLength={2000}
                            value={editDraft}
                            onChange={(e) => setEditDraft(e.target.value)}
                            className="flex-1 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#0B1117] px-3 py-1.5 text-sm"
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveEdit(msg.id)}
                            className="p-1.5 rounded-md bg-[#0F6B4D] text-white"
                            aria-label="Save edit"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700"
                            aria-label="Cancel edit"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div
                          className={`group relative rounded-lg px-3.5 py-2 text-sm leading-relaxed break-words ${
                            msg.deleted
                              ? 'italic text-slate-400 border border-dashed border-slate-200 dark:border-slate-800'
                              : isMine
                                ? 'bg-[#0F6B4D] text-white dark:bg-[#1FA879] dark:text-[#0B1117]'
                                : 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-slate-100'
                          }`}
                        >
                          {msg.text}
                          {isMine && !msg.deleted && (
                            <span className="hidden group-hover:inline-flex items-center gap-1 ml-2 align-middle opacity-90">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingId(msg.id);
                                  setEditDraft(msg.text);
                                }}
                                aria-label="Edit message"
                                className="hover:opacity-100 opacity-75"
                              >
                                <Pencil className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDelete(msg.id)}
                                aria-label="Delete message"
                                className="hover:opacity-100 opacity-75"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
            <div ref={endRef} />
          </div>

          <form
            onSubmit={handleSend}
            className="border-t border-slate-200 dark:border-slate-800 p-4 flex items-center gap-2.5"
          >
            <input
              type="text"
              maxLength={2000}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={`Message ${activeGroup?.name ?? 'group'}...`}
              className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1117] px-3.5 py-2.5 text-sm focus:border-[#0F6B4D] focus:outline-none"
            />
            <button
              type="submit"
              disabled={sending || !draft.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F6B4D] dark:bg-[#1FA879] px-4 py-2.5 text-sm font-medium text-white dark:text-[#0B1117] hover:opacity-90 disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
              <span className="hidden sm:inline">Send</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
