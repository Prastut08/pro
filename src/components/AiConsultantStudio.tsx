import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Download,
  Eye,
  FileText,
  Globe,
  Paperclip,
  Send,
  Trash2,
  Upload,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type {
  ChatMessageEntry,
  GeneratedPdfMeta,
  ProjectAttachment,
  ProjectBriefData,
  ProjectRecord,
} from '../types.ts';

interface AiConsultantStudioProps {
  projectId: number;
  onBack: () => void;
  onProjectUpdated: () => void;
}

const SECTION_CODES = [
  'A. Basic Project Information',
  'B. Website Type',
  'C. Visual Design & Branding',
  'D. Website Functionality',
  'E. Technical Requirements',
  'F. Content Requirements',
  'G. Budget & Timeline',
  'H. Additional Requirements',
];

export const AiConsultantStudio: React.FC<AiConsultantStudioProps> = ({
  projectId,
  onBack,
  onProjectUpdated,
}) => {
  const [project, setProject] = useState<ProjectRecord | null>(null);
  const [conversation, setConversation] = useState<ChatMessageEntry[]>([]);
  const [brief, setBrief] = useState<ProjectBriefData>({});
  const [completedSections, setCompletedSections] = useState<string[]>([]);
  const [attachments, setAttachments] = useState<ProjectAttachment[]>([]);
  const [pdfs, setPdfs] = useState<GeneratedPdfMeta[]>([]);
  const [activeTab, setActiveTab] = useState<'chat' | 'brief' | 'files'>('chat');
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [savingBrief, setSavingBrief] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [readyForConfirmation, setReadyForConfirmation] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [previewPdfId, setPreviewPdfId] = useState<number | null>(null);
  const [previewPdfUrl, setPreviewPdfUrl] = useState<string | null>(null);
  const [uploadCategory, setUploadCategory] = useState<'reference' | 'logo' | 'screenshot' | 'document'>('reference');

  const bottomRef = useRef<HTMLDivElement | null>(null);

  const loadProjectState = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch(`/api/projects/${projectId}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Failed to load project.');
      setProject(json.project);
      setAttachments(json.attachments ?? []);
      setPdfs(json.pdfs ?? []);
      const req = json.requirements;
      if (req) {
        setBrief(req.data ?? {});
        setCompletedSections(req.completedSections ?? []);
        const msgs = (req.aiConversation ?? []) as ChatMessageEntry[];
        setConversation(msgs);
        if (msgs.length === 0) {
          // Initialize real Gemini opening greeting
          const startRes = await authFetch(`/api/projects/${projectId}/consultant/start`, {
            method: 'POST',
          });
          const startJson = await startRes.json();
          if (startRes.ok) {
            setConversation(startJson.conversation ?? []);
            setBrief(startJson.data ?? req.data ?? {});
            setCompletedSections(startJson.completedSections ?? []);
            setProject((prev) =>
              prev ? { ...prev, interviewProgress: startJson.progress ?? prev.interviewProgress } : prev,
            );
          } else {
            setError(startJson.error ?? 'AI consultant could not start.');
          }
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load project workspace.');
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    loadProjectState();
  }, [loadProjectState]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [conversation.length, sending]);

  useEffect(() => {
    return () => {
      if (previewPdfUrl) URL.revokeObjectURL(previewPdfUrl);
    };
  }, [previewPdfUrl]);

  const sendMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    setSending(true);
    setError(null);
    setNotice(null);
    setInput('');
    const optimisticUser: ChatMessageEntry = {
      id: `temp-${Date.now()}`,
      role: 'user',
      content: trimmed,
      timestamp: new Date().toISOString(),
    };
    setConversation((prev) => [...prev, optimisticUser]);

    try {
      const res = await authFetch(`/api/projects/${projectId}/consultant/message`, {
        method: 'POST',
        body: JSON.stringify({ message: trimmed }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'AI consultant request failed.');
      setConversation(json.conversation ?? []);
      setBrief(json.data ?? {});
      setCompletedSections(json.completedSections ?? []);
      setReadyForConfirmation(Boolean(json.readyForConfirmation));
      setProject((prev) =>
        prev
          ? {
              ...prev,
              interviewProgress: json.progress ?? prev.interviewProgress,
              interviewComplete: Boolean(json.readyForConfirmation) || prev.interviewComplete,
              title: json.data?.projectName || prev.title,
            }
          : prev,
      );
      onProjectUpdated();
    } catch (err) {
      setConversation((prev) => prev.filter((m) => m.id !== optimisticUser.id));
      setInput(trimmed);
      setError(err instanceof Error ? err.message : 'Could not reach the AI consultant.');
    } finally {
      setSending(false);
    }
  };

  const handleSaveBriefEdits = async () => {
    setSavingBrief(true);
    setError(null);
    setNotice(null);
    try {
      const res = await authFetch(`/api/projects/${projectId}/requirements`, {
        method: 'PUT',
        body: JSON.stringify({ data: brief }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Unable to save edits.');
      setProject(json.project);
      setBrief(json.data);
      setNotice('Brief edits saved. Regenerate the PDF whenever ready.');
      onProjectUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save changes.');
    } finally {
      setSavingBrief(false);
    }
  };

  const handleUploadAttachment = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp', 'application/pdf'].includes(file.type)) {
      setError('Please upload a PNG, JPEG, WebP image or PDF document.');
      return;
    }
    if (file.size > 4.2 * 1024 * 1024) {
      setError('File must be smaller than 4 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        setError(null);
        const res = await authFetch(`/api/projects/${projectId}/attachments`, {
          method: 'POST',
          body: JSON.stringify({
            fileName: file.name,
            mimeType: file.type,
            category: uploadCategory,
            dataUrl: String(reader.result ?? ''),
          }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error ?? 'Upload failed.');
        setAttachments((prev) => [json.attachment, ...prev]);
        setNotice(`Attached "${file.name}". The consultant will reference it in your PDF.`);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to upload file.');
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleDeleteAttachment = async (attachmentId: number) => {
    const res = await authFetch(`/api/projects/${projectId}/attachments/${attachmentId}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      setAttachments((prev) => prev.filter((a) => a.id !== attachmentId));
    }
  };

  const handleGeneratePdf = async () => {
    setGeneratingPdf(true);
    setError(null);
    setNotice(null);
    try {
      // Save any pending edits first
      await authFetch(`/api/projects/${projectId}/requirements`, {
        method: 'PUT',
        body: JSON.stringify({ data: { ...brief, confirmedByCustomer: true } }),
      });

      const res = await authFetch(`/api/projects/${projectId}/pdf/generate`, {
        method: 'POST',
        body: JSON.stringify({ summaryNote: 'Customer-confirmed Project Requirement Document' }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Could not generate PDF.');
      setPdfs((prev) => [json.pdf, ...prev]);
      setProject((prev) =>
        prev ? { ...prev, interviewComplete: true, interviewProgress: 100 } : prev,
      );
      setNotice(`Generated ${json.pdf.fileName} (Version ${json.pdf.version}).`);
      onProjectUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PDF generation failed.');
    } finally {
      setGeneratingPdf(false);
    }
  };

  const handlePreviewPdf = async (pdf: GeneratedPdfMeta) => {
    try {
      setError(null);
      const res = await authFetch(`/api/pdfs/${pdf.id}/download?inline=1`);
      if (!res.ok) throw new Error('Unable to load PDF preview.');
      const blob = await res.blob();
      if (previewPdfUrl) URL.revokeObjectURL(previewPdfUrl);
      const url = URL.createObjectURL(blob);
      setPreviewPdfId(pdf.id);
      setPreviewPdfUrl(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Preview unavailable.');
    }
  };

  const handleDownloadPdf = async (pdf: GeneratedPdfMeta) => {
    try {
      const res = await authFetch(`/api/pdfs/${pdf.id}/download`);
      if (!res.ok) throw new Error('Unable to download PDF.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = pdf.fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Download failed.');
    }
  };

  const handlePublish = async () => {
    if (!project) return;
    setPublishing(true);
    setError(null);
    try {
      const nextStatus = project.status === 'published' ? 'draft' : 'published';
      const res = await authFetch(`/api/projects/${projectId}/publish`, {
        method: 'POST',
        body: JSON.stringify({ status: nextStatus, visibility: 'public' }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Status update failed.');
      setProject(json.project);
      setNotice(
        nextStatus === 'published'
          ? 'Project published! Eligible freelancers can now discover and apply.'
          : 'Project moved back to draft.',
      );
      onProjectUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update visibility.');
    } finally {
      setPublishing(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-white border border-[#E3E9F2] rounded-xl p-10 space-y-4">
        <div className="h-6 w-1/3 bg-[#F5F7FB] rounded animate-pulse" />
        <div className="h-64 w-full bg-[#F5F7FB] rounded animate-pulse" />
      </div>
    );
  }

  if (!project) {
    return (
      <div className="bg-white border border-[#E3E9F2] rounded-xl p-10 text-center">
        <p className="text-sm text-[#52627A]">{error || 'Project could not be loaded.'}</p>
        <button
          type="button"
          onClick={onBack}
          className="mt-4 px-4 py-2 text-sm font-semibold text-white bg-[#101D35] rounded-lg cursor-pointer"
        >
          Back to Projects
        </button>
      </div>
    );
  }

  const lastAssistantMsg = [...conversation].reverse().find((m) => m.role === 'assistant');

  return (
    <div className="space-y-5">
      {/* Studio Top Bar */}
      <div className="bg-white border border-[#E3E9F2] rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={onBack}
            className="p-2 rounded-lg border border-[#E3E9F2] text-[#101D35] hover:bg-[#F5F7FB] cursor-pointer"
            aria-label="Back to projects"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h2 className="font-display text-lg font-bold text-[#101D35]">{project.title}</h2>
            <p className="text-xs text-[#78869B]">
              {project.websiteType} · {project.status} · Discovery progress{' '}
              <span className="font-mono text-[#101D35] tabular-nums">
                {project.interviewProgress}%
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleGeneratePdf}
            disabled={generatingPdf}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#101D35] bg-[#F5F7FB] border border-[#E3E9F2] hover:border-[#315EAB] rounded-lg disabled:opacity-60 cursor-pointer"
          >
            <FileText className="w-4 h-4 text-[#315EAB]" />
            {generatingPdf
              ? 'Generating PDF...'
              : pdfs.length > 0
                ? 'Regenerate PRD PDF'
                : 'Generate PRD PDF'}
          </button>

          <button
            type="button"
            onClick={handlePublish}
            disabled={publishing}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-colors disabled:opacity-60 cursor-pointer ${
              project.status === 'published'
                ? 'bg-white text-[#101D35] border border-[#E3E9F2] hover:bg-[#F5F7FB]'
                : 'bg-[#101D35] text-white hover:bg-[#1A2D4F]'
            }`}
          >
            <Globe className="w-4 h-4" />
            {project.status === 'published' ? 'Unpublish' : 'Publish to Freelancers'}
          </button>
        </div>
      </div>

      {/* Progress Track */}
      <div className="bg-white border border-[#E3E9F2] rounded-xl px-5 py-3.5">
        <div className="flex items-center justify-between text-xs mb-2">
          <span className="font-medium text-[#17243A]">Interview Coverage (Sections A–H)</span>
          <span className="font-mono font-semibold text-[#315EAB] tabular-nums">
            {project.interviewProgress}% complete
          </span>
        </div>
        <div className="h-1.5 bg-[#E3E9F2] rounded-full overflow-hidden">
          <div
            className="h-full bg-[#315EAB] transition-all duration-300"
            style={{ width: `${project.interviewProgress}%` }}
          />
        </div>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-[11px]">
          {SECTION_CODES.map((sec) => {
            const done = completedSections.some((c) => c.startsWith(sec.slice(0, 2)));
            return (
              <span
                key={sec}
                className={done ? 'text-[#101D35] font-semibold' : 'text-[#78869B]'}
              >
                {done ? '✓ ' : ''}
                {sec}
              </span>
            );
          })}
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
          {error}
        </div>
      )}
      {notice && (
        <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
          {notice}
        </div>
      )}

      {readyForConfirmation && pdfs.length === 0 && (
        <div className="p-4 rounded-xl bg-[#EEF3FB] border border-[#315EAB]/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-[#315EAB] shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-[#101D35]">
                Ready for final confirmation
              </p>
              <p className="text-xs text-[#52627A]">
                Review or edit your structured brief, then confirm to generate the agency-grade PDF.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleGeneratePdf}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#315EAB] hover:bg-[#254B8C] rounded-lg whitespace-nowrap cursor-pointer"
          >
            Confirm & Generate PDF
          </button>
        </div>
      )}

      {/* Main Mobile-Friendly Segmented Switch */}
      <div className="flex lg:hidden items-center gap-1 p-1 bg-[#E3E9F2]/60 rounded-lg">
        {(['chat', 'brief', 'files'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setActiveTab(tab)}
            className={`flex-1 py-2 text-xs font-semibold rounded-md capitalize cursor-pointer ${
              activeTab === tab ? 'bg-white text-[#101D35] shadow-xs' : 'text-[#52627A]'
            }`}
          >
            {tab === 'chat' ? 'AI Interview' : tab === 'brief' ? 'Edit Brief' : `PDFs & Files (${pdfs.length + attachments.length})`}
          </button>
        ))}
      </div>

      {/* Split-Pane Studio */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Conversational AI Consultant */}
        <section
          className={`lg:col-span-7 bg-white border border-[#E3E9F2] rounded-xl flex flex-col min-h-[560px] max-h-[720px] ${
            activeTab !== 'chat' ? 'hidden lg:flex' : 'flex'
          }`}
        >
          <div className="px-5 py-3.5 border-b border-[#E3E9F2] flex items-center justify-between">
            <div>
              <h3 className="font-display text-sm font-bold text-[#101D35]">
                AI Project Consultant
              </h3>
              <p className="text-xs text-[#78869B]">
                Conversational discovery · Remembers every answer
              </p>
            </div>
            <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[#E3E9F2] text-xs font-medium text-[#101D35] hover:bg-[#F5F7FB] cursor-pointer">
              <Paperclip className="w-3.5 h-3.5 text-[#315EAB]" />
              Attach File
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,application/pdf"
                className="hidden"
                onChange={handleUploadAttachment}
              />
            </label>
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-5">
            {conversation.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                >
                  {!isUser && msg.category && (
                    <span className="text-[11px] font-medium text-[#315EAB] mb-1">
                      {msg.category}
                    </span>
                  )}
                  <div
                    className={`max-w-[88%] rounded-xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                      isUser
                        ? 'bg-[#101D35] text-white'
                        : 'bg-[#F5F7FB] text-[#17243A] border border-[#E3E9F2]'
                    }`}
                  >
                    {msg.content}
                  </div>
                </div>
              );
            })}

            {sending && (
              <div className="flex items-start">
                <div className="bg-[#F5F7FB] border border-[#E3E9F2] rounded-xl px-4 py-3 text-xs text-[#78869B]">
                  Drafting next discovery question...
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {/* Contextual Quick Replies from Gemini */}
          {lastAssistantMsg?.suggestedOptions &&
            lastAssistantMsg.suggestedOptions.length > 0 &&
            !sending && (
              <div className="px-5 pt-2 pb-1 flex flex-wrap gap-2">
                {lastAssistantMsg.suggestedOptions.map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => sendMessage(opt)}
                    className="px-3 py-1.5 text-xs font-medium rounded-md border border-[#E3E9F2] bg-white hover:border-[#315EAB] hover:text-[#315EAB] text-[#17243A] transition-colors cursor-pointer"
                  >
                    {opt}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() =>
                    sendMessage("I'm not sure — please recommend what's best for my website.")
                  }
                  className="px-3 py-1.5 text-xs font-medium rounded-md border border-[#315EAB]/30 bg-[#EEF3FB] text-[#315EAB] hover:bg-[#315EAB] hover:text-white transition-colors cursor-pointer"
                >
                  Recommend what’s best
                </button>
              </div>
            )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage(input);
            }}
            className="p-4 border-t border-[#E3E9F2] flex items-end gap-2.5 bg-[#F5F7FB]/60"
          >
            <textarea
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  sendMessage(input);
                }
              }}
              placeholder="Answer in your own words — ask for recommendations anytime..."
              className="flex-1 px-3.5 py-2.5 text-sm bg-white border border-[#E3E9F2] rounded-lg focus:outline-none focus:border-[#315EAB] resize-none"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-white bg-[#315EAB] hover:bg-[#254B8C] rounded-lg disabled:opacity-50 cursor-pointer shrink-0"
            >
              <Send className="w-4 h-4" />
              Send
            </button>
          </form>
        </section>

        {/* Right: Structured Brief Editor + PDF Archive + Reference Files */}
        <aside className="lg:col-span-5 space-y-5">
          {/* Structured Editable Brief */}
          <div
            className={`bg-white border border-[#E3E9F2] rounded-xl p-5 space-y-4 ${
              activeTab === 'chat' ? 'hidden lg:block' : activeTab === 'brief' ? 'block' : 'hidden lg:block'
            }`}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-[#101D35]">
                Structured Project Brief
              </h3>
              <button
                type="button"
                onClick={handleSaveBriefEdits}
                disabled={savingBrief}
                className="text-xs font-semibold text-[#315EAB] hover:underline disabled:opacity-50 cursor-pointer"
              >
                {savingBrief ? 'Saving...' : 'Save edits'}
              </button>
            </div>

            {brief.openConflicts && brief.openConflicts.length > 0 && (
              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
                <div className="flex items-center gap-1.5 font-semibold">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  Scope considerations to verify
                </div>
                {brief.openConflicts.map((c, i) => (
                  <p key={i}>· {c}</p>
                ))}
              </div>
            )}

            <div className="space-y-3 text-xs max-h-[360px] overflow-y-auto pr-1">
              <div>
                <label className="block font-semibold text-[#78869B] mb-1">Project Name</label>
                <input
                  value={brief.projectName ?? project.title}
                  onChange={(e) => setBrief((b) => ({ ...b, projectName: e.target.value }))}
                  className="w-full px-3 py-2 text-xs border border-[#E3E9F2] rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold text-[#78869B] mb-1">Website Type</label>
                  <input
                    value={brief.websiteType ?? project.websiteType}
                    onChange={(e) => setBrief((b) => ({ ...b, websiteType: e.target.value }))}
                    className="w-full px-3 py-2 text-xs border border-[#E3E9F2] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#78869B] mb-1">Industry</label>
                  <input
                    value={brief.industry ?? project.businessCategory}
                    onChange={(e) => setBrief((b) => ({ ...b, industry: e.target.value }))}
                    className="w-full px-3 py-2 text-xs border border-[#E3E9F2] rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-[#78869B] mb-1">Purpose / Goal</label>
                <textarea
                  rows={2}
                  value={brief.businessPurpose ?? ''}
                  onChange={(e) => setBrief((b) => ({ ...b, businessPurpose: e.target.value }))}
                  className="w-full px-3 py-2 text-xs border border-[#E3E9F2] rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#78869B] mb-1">Target Audience</label>
                <input
                  value={brief.targetAudience ?? ''}
                  onChange={(e) => setBrief((b) => ({ ...b, targetAudience: e.target.value }))}
                  className="w-full px-3 py-2 text-xs border border-[#E3E9F2] rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold text-[#78869B] mb-1">Primary Color</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={brief.primaryColor || '#101D35'}
                      onChange={(e) => setBrief((b) => ({ ...b, primaryColor: e.target.value }))}
                      className="w-8 h-8 border border-[#E3E9F2] rounded cursor-pointer"
                    />
                    <input
                      value={brief.primaryColor || '#101D35'}
                      onChange={(e) => setBrief((b) => ({ ...b, primaryColor: e.target.value }))}
                      className="w-full px-2.5 py-1.5 font-mono text-xs border border-[#E3E9F2] rounded-lg"
                    />
                  </div>
                </div>
                <div>
                  <label className="block font-semibold text-[#78869B] mb-1">Secondary Color</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={brief.secondaryColor || '#315EAB'}
                      onChange={(e) => setBrief((b) => ({ ...b, secondaryColor: e.target.value }))}
                      className="w-8 h-8 border border-[#E3E9F2] rounded cursor-pointer"
                    />
                    <input
                      value={brief.secondaryColor || '#315EAB'}
                      onChange={(e) => setBrief((b) => ({ ...b, secondaryColor: e.target.value }))}
                      className="w-full px-2.5 py-1.5 font-mono text-xs border border-[#E3E9F2] rounded-lg"
                    />
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold text-[#78869B] mb-1">Budget Range</label>
                  <input
                    value={brief.budgetLabel ?? project.budgetLabel}
                    onChange={(e) => setBrief((b) => ({ ...b, budgetLabel: e.target.value }))}
                    placeholder="$5,000 – $10,000"
                    className="w-full px-3 py-2 text-xs border border-[#E3E9F2] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#78869B] mb-1">Timeline</label>
                  <input
                    value={brief.deliveryTimeline ?? project.deliveryTimeline}
                    onChange={(e) => setBrief((b) => ({ ...b, deliveryTimeline: e.target.value }))}
                    placeholder="6–8 weeks"
                    className="w-full px-3 py-2 text-xs border border-[#E3E9F2] rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-[#78869B] mb-1">
                  Core Features (comma-separated)
                </label>
                <input
                  value={(brief.features ?? []).join(', ')}
                  onChange={(e) =>
                    setBrief((b) => ({
                      ...b,
                      features: e.target.value
                        .split(',')
                        .map((s) => s.trim())
                        .filter(Boolean),
                    }))
                  }
                  className="w-full px-3 py-2 text-xs border border-[#E3E9F2] rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#78869B] mb-1">
                  Additional Notes
                </label>
                <textarea
                  rows={2}
                  value={brief.additionalNotes ?? ''}
                  onChange={(e) => setBrief((b) => ({ ...b, additionalNotes: e.target.value }))}
                  className="w-full px-3 py-2 text-xs border border-[#E3E9F2] rounded-lg"
                />
              </div>
            </div>
          </div>

          {/* Generated PDFs */}
          <div
            className={`bg-white border border-[#E3E9F2] rounded-xl p-5 space-y-3 ${
              activeTab === 'chat' ? 'hidden lg:block' : activeTab === 'files' ? 'block' : 'hidden lg:block'
            }`}
          >
            <h3 className="font-display text-sm font-bold text-[#101D35]">
              Project Requirement PDFs
            </h3>
            {pdfs.length === 0 ? (
              <p className="text-xs text-[#78869B]">
                No PDF generated yet. Complete or confirm your brief and click Generate PRD PDF.
              </p>
            ) : (
              <div className="divide-y divide-[#E3E9F2]">
                {pdfs.map((pdf) => (
                  <div key={pdf.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#101D35] truncate">
                        v{pdf.version} · {pdf.fileName}
                      </p>
                      <p className="text-[11px] text-[#78869B] tabular-nums">
                        {new Date(pdf.createdAt).toLocaleDateString()} ·{' '}
                        {Math.max(1, Math.round((pdf.sizeBytes ?? 1024) / 1024))} KB
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handlePreviewPdf(pdf)}
                        className="p-1.5 rounded-md border border-[#E3E9F2] hover:border-[#315EAB] text-[#101D35] cursor-pointer"
                        title="Preview PDF"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownloadPdf(pdf)}
                        className="p-1.5 rounded-md border border-[#E3E9F2] hover:border-[#315EAB] text-[#101D35] cursor-pointer"
                        title="Download PDF"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Reference Attachments */}
          <div
            className={`bg-white border border-[#E3E9F2] rounded-xl p-5 space-y-3 ${
              activeTab === 'chat' ? 'hidden lg:block' : activeTab === 'files' ? 'block' : 'hidden lg:block'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-sm font-bold text-[#101D35]">Reference Files</h3>
              <select
                value={uploadCategory}
                onChange={(e) =>
                  setUploadCategory(
                    e.target.value as 'reference' | 'logo' | 'screenshot' | 'document',
                  )
                }
                className="text-xs border border-[#E3E9F2] rounded-md px-2 py-1 bg-white"
              >
                <option value="reference">Reference</option>
                <option value="logo">Logo</option>
                <option value="screenshot">Screenshot</option>
                <option value="document">Document</option>
              </select>
            </div>
            <label className="w-full py-2.5 border border-dashed border-[#CBD5E1] hover:border-[#315EAB] rounded-lg flex items-center justify-center gap-2 text-xs font-medium text-[#52627A] cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              Upload logo, screenshot, or PDF
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,application/pdf"
                className="hidden"
                onChange={handleUploadAttachment}
              />
            </label>
            {attachments.length > 0 && (
              <div className="divide-y divide-[#E3E9F2]">
                {attachments.map((att) => (
                  <div key={att.id} className="py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-[#101D35] truncate">{att.fileName}</p>
                      <p className="text-[11px] text-[#78869B]">
                        {att.category} · {Math.max(1, Math.round(att.sizeBytes / 1024))} KB
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteAttachment(att.id)}
                      className="p-1 text-[#78869B] hover:text-red-600 cursor-pointer"
                      aria-label={`Remove ${att.fileName}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Inline PDF Preview Modal */}
      {previewPdfId && previewPdfUrl && (
        <div className="fixed inset-0 z-50 bg-[#101D35]/70 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl w-full max-w-4xl h-[86vh] flex flex-col overflow-hidden border border-[#E3E9F2]">
            <div className="px-5 py-3.5 border-b border-[#E3E9F2] flex items-center justify-between">
              <p className="font-display text-sm font-bold text-[#101D35]">
                Project Requirement Document Preview
              </p>
              <button
                type="button"
                onClick={() => {
                  setPreviewPdfId(null);
                  if (previewPdfUrl) URL.revokeObjectURL(previewPdfUrl);
                  setPreviewPdfUrl(null);
                }}
                className="px-3 py-1.5 text-xs font-semibold text-[#101D35] border border-[#E3E9F2] rounded-md hover:bg-[#F5F7FB] cursor-pointer"
              >
                Close
              </button>
            </div>
            <iframe
              src={previewPdfUrl}
              title="Project Requirement Document PDF Preview"
              className="flex-1 w-full"
            />
          </div>
        </div>
      )}
    </div>
  );
};
