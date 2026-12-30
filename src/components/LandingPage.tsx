import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  FileText,
  Layers,
  MessageSquare,
  ShieldCheck,
  Target,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { SmartImage } from './ui/SmartImage.tsx';

interface PublicProjectPreview {
  id: number;
  title: string;
  summary: string;
  businessCategory: string;
  websiteType: string;
  budgetLabel: string;
  deliveryTimeline: string;
  requiredSkills: string[];
  preferredTechStack: string[];
  designAtmosphere: string;
  publishedAt: string | null;
}

const DISCOVERY_MODULES = [
  { code: 'A', title: 'Business & Objectives', detail: 'Purpose, audience, sector, and current site baseline.' },
  { code: 'B', title: 'Website Category', detail: 'E-commerce, SaaS, booking platform, portfolio, or custom build.' },
  { code: 'C', title: 'Visual Direction', detail: 'Color palette, dark or light mode, typography, and references.' },
  { code: 'D', title: 'Core Functionality', detail: 'Auth, dashboards, payments, search, chat, APIs, and CMS.' },
  { code: 'E', title: 'Technical Stack', detail: 'Frontend, backend, hosting, SEO, performance, or guided recommendation.' },
  { code: 'F', title: 'Content Readiness', detail: 'Copy, photography, logos, product descriptions, and asset creation.' },
  { code: 'G', title: 'Budget & Timeline', detail: 'Investment range, delivery target, urgency, and ongoing support.' },
  { code: 'H', title: 'Additional Scope', detail: 'Conflict checks, edge cases, and final customer confirmation.' },
];

const FAQ_ITEMS = [
  {
    q: 'Do I need technical knowledge to describe my website?',
    a: 'No. During the AI Project Consultant interview, you can choose "recommend what is best for me" on any technical question. The consultant translates goals into clear specifications in plain language.',
  },
  {
    q: 'What is included in the generated Project Requirement Document?',
    a: 'Every completed Webora RAG interview compiles into both a structured plain-text (.TXT) document and a formatted multi-page PDF containing business objectives, page structure, color palette, functional scope, technical architecture, budget, timeline, attachments, and the full discovery transcript.',
  },
  {
    q: 'Are my direct contact details visible to every freelancer?',
    a: 'No. Public listings keep your email, phone number, and personal name private. Contact details unlock strictly when you shortlist or accept a freelancer’s proposal.',
  },
  {
    q: 'How are compatibility match percentages calculated?',
    a: 'Scores are calculated server-side from actual criteria: required skills overlap, preferred technologies, project category alignment, budget compatibility, years of experience, and current availability.',
  },
];

export const LandingPage: React.FC = () => {
  const { user, navigate } = useAuth();
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [publishedProjects, setPublishedProjects] = useState<PublicProjectPreview[]>([]);
  const [stats, setStats] = useState({ publishedProjects: 0, registeredFreelancers: 0 });
  const [loadingProjects, setLoadingProjects] = useState(true);

  useEffect(() => {
    let active = true;
    fetch('/api/public/projects')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setPublishedProjects(data.projects ?? []);
        if (data.stats) setStats(data.stats);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingProjects(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handlePrimaryAction = () => {
    if (!user) {
      const el = document.getElementById('choose-path');
      el?.scrollIntoView({ behavior: 'smooth' });
      return;
    }
    if (user.role === 'freelancer') navigate('/freelancer');
    else if (user.role === 'admin') navigate('/admin');
    else navigate('/customer');
  };

  return (
    <div className="min-h-screen bg-[#F5F7FB] text-[#17243A]">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 glass-bar border-b border-[#E2E8F0]">
        <div className="max-w-[1200px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              navigate('/');
            }}
            className="font-display text-lg font-bold tracking-tight text-[#101D35] whitespace-nowrap shrink-0"
          >
            BriefReady
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#78869B]">
            <a href="#choose-path" className="hover:text-[#101D35] transition-colors whitespace-nowrap shrink-0">
              Get Started
            </a>
            <a href="#how-it-works" className="hover:text-[#101D35] transition-colors whitespace-nowrap shrink-0">
              How It Works
            </a>
            <a href="#consultant" className="hover:text-[#101D35] transition-colors whitespace-nowrap shrink-0">
              AI Consultant
            </a>
            <a href="#projects" className="hover:text-[#101D35] transition-colors whitespace-nowrap shrink-0">
              Open Projects
            </a>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={handlePrimaryAction}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#101D35] rounded-lg hover:bg-[#1A2D4F] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {user ? 'Open Dashboard' : 'Choose Path'}
            </button>
          </div>
        </div>
      </header>

      <main>
        {/* Hero Split Section */}
        <section className="max-w-[1200px] mx-auto px-6 pt-14 pb-16 lg:pt-20 lg:pb-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <div className="inline-flex items-center gap-2 self-start px-3 py-1 rounded-full bg-[#EEF3FB] border border-[#315EAB]/20 text-[11px] font-semibold tracking-wide text-[#315EAB] mb-5">
                <span className="w-1.5 h-1.5 rounded-full bg-[#315EAB]" />
                Powered by Webora RAG · 917 Requirement Docs
              </div>
              <h1
                className="font-display font-bold tracking-tight text-[#101D35] text-balance leading-[1.06]"
                style={{ fontSize: 'clamp(2.35rem, 3.9vw, 3.55rem)' }}
              >
                Your Vision. The Right Developer. One Perfect Connection.
              </h1>
              <p className="mt-6 text-base md:text-lg leading-relaxed text-[#52627A] max-w-xl">
                Chat with the Webora RAG AI Consultant to capture every detail, export a clean
                structured <span className="font-mono text-sm font-medium text-[#101D35]">.TXT</span> or PDF
                requirement document, and connect with vetted developers.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => navigate('/auth/customer')}
                  className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-[#315EAB] rounded-lg hover:bg-[#254B8C] transition-colors whitespace-nowrap cursor-pointer"
                >
                  Start a Project Brief
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/auth/freelancer')}
                  className="px-6 py-3 text-sm font-semibold text-[#101D35] bg-white border border-[#E3E9F2] rounded-lg hover:border-[#315EAB]/40 transition-colors whitespace-nowrap cursor-pointer"
                >
                  Browse as Freelancer
                </button>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="relative h-72 sm:h-96 lg:h-full min-h-[340px] rounded-xl overflow-hidden border border-[#E3E9F2] bg-white">
                <SmartImage
                  src="/src/assets/images/hero_studio_collab_1798476499132.jpg"
                  alt="Modern architectural product studio with laptop and printed website blueprints"
                  className="w-full h-full object-cover"
                  fallbackLabel="BriefReady Digital Studio"
                />
              </div>
            </div>
          </div>

          {/* Full-width concise platform strip directly beneath hero split */}
          <div className="mt-12 pt-8 border-t border-[#E3E9F2] grid grid-cols-2 lg:grid-cols-4 gap-8">
            <div>
              <p className="font-mono text-2xl font-semibold text-[#101D35] tabular-nums">8</p>
              <p className="mt-1 text-sm text-[#78869B]">Structured discovery categories</p>
            </div>
            <div>
              <p className="font-mono text-2xl font-semibold text-[#101D35] tabular-nums">PDF</p>
              <p className="mt-1 text-sm text-[#78869B]">Agency-grade specification output</p>
            </div>
            <div>
              <p className="font-mono text-2xl font-semibold text-[#101D35] tabular-nums">
                {stats.publishedProjects}
              </p>
              <p className="mt-1 text-sm text-[#78869B]">Live published project briefs</p>
            </div>
            <div>
              <p className="font-mono text-2xl font-semibold text-[#101D35] tabular-nums">
                {stats.registeredFreelancers}
              </p>
              <p className="mt-1 text-sm text-[#78869B]">Verified developer profiles</p>
            </div>
          </div>
        </section>

        {/* First Major Interaction: Role Selection */}
        <section id="choose-path" className="bg-white border-y border-[#E3E9F2] py-20">
          <div className="max-w-[1200px] mx-auto px-6">
            <div className="max-w-2xl mb-12">
              <h2 className="font-display text-3xl md:text-4xl font-bold tracking-tight text-[#101D35] text-balance">
                What brings you here today?
              </h2>
              <p className="mt-3 text-base text-[#52627A]">
                Select your role to enter a tailored workspace with dedicated onboarding, permissions,
                and tools built specifically for your side of the project.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-stretch">
              {/* OPTION 1: Customer */}
              <button
                type="button"
                onClick={() => navigate('/auth/customer')}
                className="group text-left bg-[#F5F7FB] border border-[#E3E9F2] rounded-xl overflow-hidden flex flex-col hover:border-[#315EAB] transition-colors cursor-pointer"
              >
                <div className="h-56 overflow-hidden bg-[#E3E9F2]">
                  <SmartImage
                    src="/src/assets/images/role_customer_vision_1798476498258.jpg"
                    alt="Founder workspace with color swatches and website specification folder"
                    className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                    fallbackLabel="Customer Workspace"
                  />
                </div>
                <div className="p-8 flex-1 flex flex-col">
                  <p className="text-xs font-semibold tracking-wide text-[#315EAB]">Option 1</p>
                  <h3 className="mt-2 font-display text-2xl font-bold text-[#101D35]">
                    I Want a Website
                  </h3>
                  <p className="mt-2 text-sm text-[#52627A] leading-relaxed flex-1">
                    Turn your idea into a digital experience. Work with our AI Project Consultant to
                    generate a downloadable requirement document and review matched developer proposals.
                  </p>
                  <span className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-[#315EAB] group-hover:translate-x-0.5 transition-transform">
                    Continue as Customer
                    <ArrowRight className="w-4 h-4" />
                  </span>
                </div>
              </button>

              {/* OPTION 2: Freelancer */}
              <button
                type="button"
                onClick={() => navigate('/auth/freelancer')}
                className="group text-left bg-[#F5F7FB] border border-[#E3E9F2] rounded-xl overflow-hidden flex flex-col hover:border-[#101D35] transition-colors cursor-pointer"
              >
                <div className="h-56 overflow-hidden bg-[#E3E9F2]">
                  <SmartImage
                    src="/src/assets/images/role_freelancer_craft_1798476498612.jpg"
                    alt="Developer reviewing crisp website wireframes on a minimalist studio display"
                    className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                    fallbackLabel="Freelancer Workspace"
                  />
                </div>
                <div className="p-8 flex-1 flex flex-col">
                  <p className="text-xs font-semibold tracking-wide text-[#101D35]">Option 2</p>
                  <h3 className="mt-2 font-display text-2xl font-bold text-[#101D35]">
                    I’m a Freelancer
                  </h3>
                  <p className="mt-2 text-sm text-[#52627A] leading-relaxed flex-1">
                    Discover exciting projects and find your next client. Scroll a curated feed ranked
                    by real skill, stack, and budget compatibility — with complete PDF specs attached.
                  </p>
                  <span className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-[#101D35] group-hover:translate-x-0.5 transition-transform">
                    Continue as Freelancer
                    <ArrowRight className="w-4 h-4" />
                  </span>
                </div>
              </button>
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section id="how-it-works" className="max-w-[1200px] mx-auto px-6 py-20">
          <div className="max-w-2xl mb-14">
            <h2 className="font-display text-3xl font-bold tracking-tight text-[#101D35]">
              How BriefReady connects ideas to execution
            </h2>
            <p className="mt-3 text-base text-[#52627A]">
              No vague one-line briefs. Every project starts with structured discovery before a single
              proposal is written.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-10">
            {[
              {
                num: '01',
                title: 'Guided Discovery Interview',
                body: 'Our AI consultant interviews founders across business goals, design direction, technical features, content readiness, and budget — remembering every prior answer.',
                icon: MessageSquare,
              },
              {
                num: '02',
                title: 'Automated Requirement PDF',
                body: 'Once confirmed, the platform compiles a polished multi-page Project Requirement Document with color swatches, page structure, and attachment indexes.',
                icon: FileText,
              },
              {
                num: '03',
                title: 'Matched Proposals & Chat',
                body: 'Freelancers discover briefs scored against their real skills and stack, submit transparent proposals, and collaborate inside project-specific chat rooms.',
                icon: Target,
              },
            ].map((step) => {
              const Icon = step.icon;
              return (
                <div key={step.num} className="border-t border-[#101D35]/15 pt-6">
                  <div className="flex items-center justify-between text-[#315EAB] mb-5">
                    <span className="font-mono text-sm font-medium tabular-nums">{step.num}.</span>
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="font-display text-xl font-bold text-[#101D35]">{step.title}</h3>
                  <p className="mt-3 text-sm leading-relaxed text-[#52627A]">{step.body}</p>
                </div>
              );
            })}
          </div>
        </section>

        {/* AI Project Consultant Showcase */}
        <section id="consultant" className="bg-[#101D35] text-white py-20">
          <div className="max-w-[1200px] mx-auto px-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
              <div className="lg:col-span-5">
                <p className="text-xs font-semibold tracking-wider text-[#5B8DEF] mb-3">
                  Core Platform Capability
                </p>
                <h2 className="font-display text-3xl md:text-4xl font-bold tracking-tight text-balance">
                  An AI consultant that thinks like a technical director
                </h2>
                <p className="mt-4 text-sm md:text-base text-[#CBD5E1] leading-relaxed">
                  Instead of presenting an empty form, BriefReady conducts an adaptive conversation —
                  translating business goals into developer-ready scope, flagging budget or timeline
                  conflicts, and allowing you to edit any answer before exporting your PDF.
                </p>

                <div className="mt-8 rounded-xl overflow-hidden border border-white/15">
                  <SmartImage
                    src="/src/assets/images/consultant_blueprint_1798476499089.jpg"
                    alt="Minimalist architectural specification dossier with deep navy linen notebook and blue color chips"
                    className="w-full h-52 object-cover"
                    fallbackLabel="Specification Dossier"
                  />
                </div>
              </div>

              <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-6">
                {DISCOVERY_MODULES.map((mod) => (
                  <div key={mod.code} className="border-t border-white/15 pt-4">
                    <div className="flex items-baseline gap-2.5">
                      <span className="font-mono text-xs text-[#5B8DEF]">{mod.code}.</span>
                      <h3 className="font-display text-base font-semibold text-white">
                        {mod.title}
                      </h3>
                    </div>
                    <p className="mt-1.5 text-sm text-[#94A3B8] leading-relaxed">{mod.detail}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Two-Sided Benefits */}
        <section className="max-w-[1200px] mx-auto px-6 py-20">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-12">
            <div className="bg-white border border-[#E3E9F2] rounded-xl p-8">
              <div className="flex items-center gap-3 text-[#315EAB] mb-4">
                <ShieldCheck className="w-5 h-5" />
                <span className="text-xs font-semibold tracking-wide">For Customers</span>
              </div>
              <h3 className="font-display text-2xl font-bold text-[#101D35]">
                Clarity before commitment
              </h3>
              <ul className="mt-6 space-y-3 text-sm text-[#52627A]">
                <li className="border-b border-[#E3E9F2] pb-3">
                  Complete structured interviews even if you do not know technical terminology.
                </li>
                <li className="border-b border-[#E3E9F2] pb-3">
                  Upload logos, inspiration screenshots, and documents right alongside your brief.
                </li>
                <li className="border-b border-[#E3E9F2] pb-3">
                  Keep contact information private until you shortlist or accept a developer.
                </li>
                <li>Download, edit, and regenerate versioned Project Requirement PDFs anytime.</li>
              </ul>
            </div>

            <div className="bg-white border border-[#E3E9F2] rounded-xl p-8">
              <div className="flex items-center gap-3 text-[#101D35] mb-4">
                <Layers className="w-5 h-5" />
                <span className="text-xs font-semibold tracking-wide">For Freelancers</span>
              </div>
              <h3 className="font-display text-2xl font-bold text-[#101D35]">
                Scoped briefs worth bidding on
              </h3>
              <ul className="mt-6 space-y-3 text-sm text-[#52627A]">
                <li className="border-b border-[#E3E9F2] pb-3">
                  Browse a crisp, mobile-ready discovery feed sorted by real compatibility scores.
                </li>
                <li className="border-b border-[#E3E9F2] pb-3">
                  Read complete PDF specifications and design preferences before sending a quote.
                </li>
                <li className="border-b border-[#E3E9F2] pb-3">
                  Showcase uploaded portfolio pieces, GitHub links, and preferred technology stacks.
                </li>
                <li>Message clients directly in dedicated project rooms with live updates.</li>
              </ul>
            </div>
          </div>
        </section>

        {/* Live Published Projects Preview (Real DB records only — no fake data) */}
        <section id="projects" className="bg-white border-y border-[#E3E9F2] py-20">
          <div className="max-w-[1200px] mx-auto px-6">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
              <div>
                <h2 className="font-display text-3xl font-bold tracking-tight text-[#101D35]">
                  Live Project Briefs
                </h2>
                <p className="mt-2 text-sm text-[#52627A]">
                  Real published specifications created through the BriefReady AI Project Consultant.
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate('/auth/freelancer')}
                className="inline-flex items-center gap-2 text-sm font-semibold text-[#315EAB] hover:text-[#254B8C] whitespace-nowrap cursor-pointer"
              >
                Open Developer Feed
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            {loadingProjects ? (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {[1, 2, 3].map((n) => (
                  <div key={n} className="h-52 rounded-xl bg-[#F5F7FB] border border-[#E3E9F2] animate-pulse" />
                ))}
              </div>
            ) : publishedProjects.length === 0 ? (
              <div className="bg-[#F5F7FB] border border-[#E3E9F2] rounded-xl p-12 text-center">
                <FileText className="w-8 h-8 text-[#78869B] mx-auto mb-3" />
                <h3 className="font-display text-lg font-semibold text-[#101D35]">
                  No public briefs published yet
                </h3>
                <p className="mt-2 text-sm text-[#52627A] max-w-md mx-auto">
                  Start the first guided AI discovery interview to generate a structured PDF brief
                  and publish it for matched freelancers.
                </p>
                <button
                  type="button"
                  onClick={() => navigate('/auth/customer')}
                  className="mt-6 px-5 py-2.5 text-sm font-semibold text-white bg-[#101D35] rounded-lg hover:bg-[#1A2D4F] transition-colors cursor-pointer"
                >
                  Create the First Project
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {publishedProjects.map((project) => (
                  <article
                    key={project.id}
                    className="bg-[#F5F7FB] border border-[#E3E9F2] rounded-xl p-6 flex flex-col justify-between"
                  >
                    <div>
                      <p className="text-xs text-[#78869B]">
                        {project.businessCategory} · {project.websiteType}
                      </p>
                      <h3 className="mt-2 font-display text-lg font-bold text-[#101D35] line-clamp-2">
                        {project.title}
                      </h3>
                      <p className="mt-2 text-sm text-[#52627A] line-clamp-3">
                        {project.summary || 'Structured project specification ready for review.'}
                      </p>
                    </div>
                    <div className="mt-6 pt-4 border-t border-[#E3E9F2] flex items-center justify-between text-xs">
                      <span className="font-mono font-medium text-[#101D35] tabular-nums">
                        {project.budgetLabel}
                      </span>
                      <span className="text-[#78869B]">{project.deliveryTimeline}</span>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* FAQ + Product Perspective */}
        <section className="max-w-[1200px] mx-auto px-6 py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
            <div className="lg:col-span-5">
              <div className="bg-white border border-[#E3E9F2] rounded-xl p-8">
                <div className="flex items-center gap-4 mb-5">
                  <SmartImage
                    src="/src/assets/images/founder_portrait_1798476500776.jpg"
                    alt="BriefReady design lead portrait"
                    className="w-12 h-12 rounded-full object-cover object-top"
                    fallbackLabel="DL"
                  />
                  <div>
                    <p className="font-display text-sm font-bold text-[#101D35]">Nadia Verma</p>
                    <p className="text-xs text-[#78869B]">Product Architecture · BriefReady</p>
                  </div>
                </div>
                <blockquote className="text-sm leading-relaxed text-[#17243A]">
                  “Most web builds stall in week two because the original brief left out user roles,
                  content ownership, or realistic scope. Turning discovery into a versioned
                  specification before developers bid removes guesswork for both sides.”
                </blockquote>
              </div>
            </div>

            <div className="lg:col-span-7">
              <h2 className="font-display text-2xl font-bold text-[#101D35] mb-6">
                Frequently Asked Questions
              </h2>
              <div className="divide-y divide-[#E3E9F2] border-y border-[#E3E9F2]">
                {FAQ_ITEMS.map((item, idx) => {
                  const isOpen = openFaq === idx;
                  return (
                    <div key={item.q}>
                      <button
                        type="button"
                        onClick={() => setOpenFaq(isOpen ? null : idx)}
                        className="w-full py-5 flex items-center justify-between gap-4 text-left cursor-pointer"
                      >
                        <span className="font-display text-sm md:text-base font-semibold text-[#101D35]">
                          {item.q}
                        </span>
                        <ChevronDown
                          className={`w-4 h-4 text-[#78869B] shrink-0 transition-transform ${
                            isOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </button>
                      {isOpen && (
                        <p className="pb-5 text-sm leading-relaxed text-[#52627A] pr-6">{item.a}</p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* Bottom CTA */}
        <section className="max-w-[1200px] mx-auto px-6 pb-20">
          <div className="bg-[#101D35] text-white rounded-2xl p-10 md:p-14 flex flex-col md:flex-row items-start md:items-center justify-between gap-8">
            <div className="max-w-xl">
              <h2 className="font-display text-3xl font-bold tracking-tight text-balance">
                Ready to turn your next website idea into a build-ready brief?
              </h2>
              <p className="mt-3 text-sm text-[#CBD5E1]">
                Create your dedicated customer or freelancer workspace in under two minutes.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => navigate('/auth/customer')}
                className="px-5 py-3 text-sm font-semibold bg-[#315EAB] hover:bg-[#5B8DEF] text-white rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                Continue as Customer
              </button>
              <button
                type="button"
                onClick={() => navigate('/auth/freelancer')}
                className="px-5 py-3 text-sm font-semibold bg-white/10 hover:bg-white/20 text-white border border-white/20 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                Continue as Freelancer
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-[#E3E9F2] bg-white">
        <div className="max-w-[1200px] mx-auto px-6 py-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div>
            <p className="font-display text-base font-bold text-[#101D35]">BriefReady</p>
            <p className="mt-1 text-xs text-[#78869B]">
              Structured website discovery and vetted developer matchmaking.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-6 text-xs font-medium text-[#78869B]">
            <button
              type="button"
              onClick={() => navigate('/auth/customer')}
              className="hover:text-[#101D35] cursor-pointer"
            >
              For Customers
            </button>
            <button
              type="button"
              onClick={() => navigate('/auth/freelancer')}
              className="hover:text-[#101D35] cursor-pointer"
            >
              For Freelancers
            </button>
            <button
              type="button"
              onClick={() => navigate('/admin')}
              className="hover:text-[#101D35] cursor-pointer"
            >
              Admin Console
            </button>
            <span>© {new Date().getFullYear()} BriefReady</span>
          </div>
        </div>
      </footer>
    </div>
  );
};
