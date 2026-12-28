import React, { useCallback, useEffect, useRef, useState } from 'react';
import { MessageSquare, Send } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { useAuth } from '../context/AuthContext.tsx';
import type { ConversationSummary, DirectMessage } from '../types.ts';

interface MessagingCenterProps {
  initialConversationId?: number | null;
}

export const MessagingCenter: React.FC<MessagingCenterProps> = ({ initialConversationId }) => {
  const { user, subscribeWs } = useAuth();
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(initialConversationId ?? null);
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [loadingList, setLoadingList] = useState(true);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const loadConversations = useCallback(async () => {
    try {
      const res = await authFetch('/api/conversations');
      if (res.ok) {
        const json = await res.json();
        const rows = (json.conversations ?? []) as ConversationSummary[];
        setConversations(rows);
        if (!selectedId && rows.length > 0) {
          setSelectedId(initialConversationId ?? rows[0].id);
        }
      }
    } catch {
      setError('Unable to load conversations.');
    } finally {
      setLoadingList(false);
    }
  }, [initialConversationId, selectedId]);

  useEffect(() => {
    loadConversations();
  }, [loadConversations]);

  useEffect(() => {
    if (initialConversationId) setSelectedId(initialConversationId);
  }, [initialConversationId]);

  useEffect(() => {
    if (!selectedId) {
      setMessages([]);
      return;
    }
    let active = true;
    setLoadingMsgs(true);
    authFetch(`/api/conversations/${selectedId}/messages`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('load failed'))))
      .then((json) => {
        if (!active) return;
        setMessages(json.messages ?? []);
        setConversations((prev) =>
          prev.map((c) => (c.id === selectedId ? { ...c, unreadCount: 0 } : c)),
        );
      })
      .catch(() => {
        if (active) setError('Unable to load messages for this conversation.');
      })
      .finally(() => {
        if (active) setLoadingMsgs(false);
      });
    return () => {
      active = false;
    };
  }, [selectedId]);

  // Real-time WebSocket message sync
  useEffect(() => {
    return subscribeWs((event) => {
      if (event.type === 'message:created' && event.data) {
        const payload = event.data as { conversationId: number; message: DirectMessage };
        if (payload.conversationId === selectedId) {
          setMessages((prev) =>
            prev.some((m) => m.id === payload.message.id) ? prev : [...prev, payload.message],
          );
        }
        loadConversations();
      }
    });
  }, [selectedId, subscribeWs, loadConversations]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId || !draft.trim()) return;
    setSending(true);
    setError(null);
    const body = draft.trim();
    setDraft('');
    try {
      const res = await authFetch(`/api/conversations/${selectedId}/messages`, {
        method: 'POST',
        body: JSON.stringify({ body }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Failed to send message.');
      setMessages((prev) =>
        prev.some((m) => m.id === json.message.id) ? prev : [...prev, json.message],
      );
      loadConversations();
    } catch (err) {
      setDraft(body);
      setError(err instanceof Error ? err.message : 'Unable to send message.');
    } finally {
      setSending(false);
    }
  };

  const selectedConv = conversations.find((c) => c.id === selectedId) ?? null;

  return (
    <div className="bg-white border border-[#E3E9F2] rounded-xl overflow-hidden grid grid-cols-1 md:grid-cols-12 min-h-[540px]">
      {/* Thread list */}
      <aside className="md:col-span-4 border-b md:border-b-0 md:border-r border-[#E3E9F2] flex flex-col">
        <div className="px-5 py-4 border-b border-[#E3E9F2]">
          <h2 className="font-display text-base font-bold text-[#101D35]">Conversations</h2>
          <p className="text-xs text-[#78869B]">Project-specific chat rooms</p>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-[#E3E9F2]">
          {loadingList ? (
            <div className="p-5 space-y-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-14 rounded-lg bg-[#F5F7FB] animate-pulse" />
              ))}
            </div>
          ) : conversations.length === 0 ? (
            <div className="p-8 text-center">
              <MessageSquare className="w-7 h-7 text-[#78869B] mx-auto mb-2" />
              <p className="text-sm font-medium text-[#101D35]">No conversations yet</p>
              <p className="mt-1 text-xs text-[#78869B]">
                Messages start automatically when a proposal is submitted or shortlisted.
              </p>
            </div>
          ) : (
            conversations.map((conv) => {
              const active = conv.id === selectedId;
              return (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => setSelectedId(conv.id)}
                  className={`w-full text-left px-5 py-4 transition-colors cursor-pointer ${
                    active ? 'bg-[#F5F7FB]' : 'hover:bg-[#F5F7FB]/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-[#101D35] truncate">
                      {conv.participant?.displayName || 'Participant'}
                    </p>
                    {conv.unreadCount > 0 && (
                      <span className="font-mono text-[11px] font-semibold text-[#315EAB] tabular-nums">
                        {conv.unreadCount} new
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-[#315EAB] truncate">
                    {conv.project?.title || 'Project'}
                  </p>
                  {conv.lastMessage && (
                    <p className="mt-1 text-xs text-[#78869B] truncate">{conv.lastMessage.body}</p>
                  )}
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Active thread */}
      <section className="md:col-span-8 flex flex-col">
        {selectedConv ? (
          <>
            <div className="px-6 py-4 border-b border-[#E3E9F2] flex items-center justify-between">
              <div>
                <p className="font-display text-sm font-bold text-[#101D35]">
                  {selectedConv.participant?.displayName || 'Participant'}
                </p>
                <p className="text-xs text-[#78869B]">
                  {selectedConv.project?.title || 'Project room'} ·{' '}
                  {selectedConv.participant?.role || 'member'}
                </p>
              </div>
            </div>

            {error && (
              <div className="mx-6 mt-3 p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
                {error}
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-6 space-y-4 max-h-[420px]">
              {loadingMsgs ? (
                <div className="space-y-3">
                  <div className="h-12 w-2/3 rounded-lg bg-[#F5F7FB] animate-pulse" />
                  <div className="h-12 w-1/2 ml-auto rounded-lg bg-[#E3E9F2] animate-pulse" />
                </div>
              ) : messages.length === 0 ? (
                <p className="text-xs text-[#78869B] text-center py-8">
                  Start the conversation about scope, milestones, or questions.
                </p>
              ) : (
                messages.map((msg) => {
                  const mine = msg.senderUserId === user?.id;
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}
                    >
                      <div
                        className={`max-w-[82%] px-4 py-2.5 rounded-xl text-sm whitespace-pre-wrap leading-relaxed ${
                          mine
                            ? 'bg-[#101D35] text-white'
                            : 'bg-[#F5F7FB] text-[#17243A] border border-[#E3E9F2]'
                        }`}
                      >
                        {msg.body}
                      </div>
                      <span className="mt-1 text-[11px] text-[#78869B] tabular-nums">
                        {new Date(msg.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                  );
                })
              )}
              <div ref={bottomRef} />
            </div>

            <form
              onSubmit={handleSend}
              className="p-4 border-t border-[#E3E9F2] flex items-center gap-3 bg-[#F5F7FB]/50"
            >
              <input
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Write a message..."
                className="flex-1 px-4 py-2.5 text-sm bg-white border border-[#E3E9F2] rounded-lg focus:outline-none focus:border-[#315EAB]"
              />
              <button
                type="submit"
                disabled={sending || !draft.trim()}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#315EAB] hover:bg-[#254B8C] rounded-lg disabled:opacity-50 cursor-pointer"
              >
                <Send className="w-4 h-4" />
                Send
              </button>
            </form>
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center p-8 text-center">
            <div>
              <MessageSquare className="w-8 h-8 text-[#78869B] mx-auto mb-3" />
              <p className="text-sm font-medium text-[#101D35]">Select a conversation</p>
              <p className="mt-1 text-xs text-[#78869B]">
                Choose a project chat room on the left to read or send messages.
              </p>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
