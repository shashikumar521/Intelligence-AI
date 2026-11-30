import type {
  Conversation,
  NotificationItem,
  PromptTemplate,
  SummaryRecord,
  UserProfile,
  WorkspaceDocument,
} from "../types";

import heroDarkSphereImg from "../assets/images/hero_dark_neural_sphere_1796048303338.jpg";
import aboutNeuralSculptureImg from "../assets/images/about_neural_sculpture_1796034906260.jpg";

export const HERO_SPHERE_IMG = heroDarkSphereImg;
export const ABOUT_SCULPTURE_IMG = aboutNeuralSculptureImg;

export const DEFAULT_USER: UserProfile = {
  name: "Avery Chen",
  email: "avery.chen@intelligence.ai",
  initials: "AC",
  defaultModule: "ai-chat",
  defaultThinking: "HIGH",
};

export const SEED_DOCUMENTS: WorkspaceDocument[] = [
  {
    id: "doc-internship-guidelines",
    name: "Internship_Guidelines.pdf",
    sizeLabel: "1.8 MB",
    chunkCount: 42,
    status: "Indexed",
    uploadedAt: "Today, 10:42 AM",
    mimeType: "text/plain",
    previewExcerpt:
      "Program overview, 12-week engineering onboarding milestones, mentor pairing cadence, weekly demo expectations, and final evaluation rubric.",
    contentText: `INTELLIGENCE AI — ENGINEERING INTERNSHIP GUIDELINES (2026 COHORT)

1. Program Structure & Duration
The Intelligence AI Engineering Internship runs for 12 weeks (May 18 – August 7, 2026). Each intern is paired with a Staff or Senior Software Engineer mentor and embedded directly within one of four core product squads: Core Reasoning, Document Intelligence, Workspace UX, or Infrastructure & Streaming.

2. Onboarding Milestones (Weeks 1–2)
- Week 1: Complete local development environment setup, pass security & data-privacy compliance training, and ship a first scoped pull request.
- Week 2: Review squad architecture RFCs, shadow customer discovery calls, and finalize the 10-week capstone project charter with your mentor.

3. Cadence & Evaluation
- Weekly 1:1 check-ins every Tuesday with your primary mentor focusing on unblocking, code craft, and system design trade-offs.
- Midpoint calibration in Week 6 evaluates three pillars: Technical Execution, Collaborative Ownership, and Problem Framing.
- Final Capstone Demo Day takes place in Week 12 before VP of Engineering and Product leadership. Return full-time offers are extended within 10 business days of Demo Day.

4. Equipment, Stipend & Hybrid Policy
Interns receive a $4,800/month housing stipend alongside base compensation, a provisioned MacBook Pro M4 workstation, and hybrid collaboration in San Francisco (Tuesday–Thursday in-office).`,
  },
  {
    id: "doc-customer-interviews",
    name: "Customer_Interview_Synthesis_Nov.docx",
    sizeLabel: "640 KB",
    chunkCount: 19,
    status: "Indexed",
    uploadedAt: "Nov 28, 2:10 PM",
    mimeType: "text/plain",
    previewExcerpt:
      "Synthesis of 18 enterprise research interviews highlighting document citation trust, cross-tab context fatigue, and structured prompt reuse.",
    contentText: `CUSTOMER INTERVIEW SYNTHESIS — NOVEMBER 2026 (N = 18 ENTERPRISE TEAMS)

Executive Findings:
1. Context Fragmentation Is the #1 Bottleneck (15/18 participants)
Product managers and strategy leads report switching across 4–6 separate tools for chat, PDF Q&A, meeting summarization, and prompt iteration. Re-explaining project context in each tool wastes 35–50 minutes daily.

2. Citation Trust Determines Adoption in Document AI (16/18 participants)
Analysts refuse to paste AI summaries into board decks unless every factual claim links back to a verbatim excerpt and source document name. "Confidence scores without exact quotes feel risky," noted a VP of Operations at a 400-person logistics firm.

3. Prompt Standardization Across Teams (11/18 participants)
High-performing teams want shareable structured prompt templates with explicit input variables (e.g., {{audience}}, {{document_type}}) rather than ad-hoc chat messages.

4. Latency Expectations
For interactive chat, first-token latency under 600ms via SSE streaming is perceived as instant. For multi-document deep analysis, users prefer an explicit accuracy/depth toggle rather than hidden slowdowns.`,
  },
];

export const SEED_CONVERSATIONS: Conversation[] = [
  {
    id: "conv-sse-architecture",
    title: "Groq SSE streaming architecture review",
    updatedAt: "Today, 9:15 AM",
    messages: [
      {
        id: "msg-1",
        role: "user",
        text: "Review our Express SSE streaming route pattern for low-latency Groq token delivery and highlight backpressure or error-handling edge cases.",
        timestamp: "9:12 AM",
      },
      {
        id: "msg-2",
        role: "model",
        text: `Here is a focused review of an Express Server-Sent Events (SSE) streaming route for Groq token delivery:

### 1. Required Response Headers
Set these headers before flushing the first chunk so proxies and browsers do not buffer the stream:
- \`Content-Type: text/event-stream\`
- \`Cache-Control: no-cache, no-transform\`
- \`Connection: keep-alive\`
- \`X-Accel-Buffering: no\`

### 2. Client Disconnect & Abort Handling
Always listen to \`req.on('close', ...)\` and wire an \`AbortController\` into the upstream Groq fetch stream. Otherwise, if the user closes the tab mid-generation, the server continues consuming upstream tokens.

### 3. Mid-Stream Error Framing
Once HTTP status \`200\` and headers are sent, emit an explicit SSE error frame (\`data: {"error": "..."}\\n\\n\`) and close the stream cleanly so the UI surfaces the failure instead of hanging.`,
        timestamp: "9:15 AM",
      },
    ],
  },
];

export const SEED_SUMMARIES: SummaryRecord[] = [
  {
    id: "sum-q3-roadmap",
    title: "Q3 Product Roadmap Brief — Executive Summary",
    sourcePreview:
      "Q3 strategic roadmap covering unified workspace navigation, source-grounded RAG citations, and structured prompt templates.",
    executiveSummary:
      "Q3 focuses on unifying Intelligence AI from isolated single-purpose utilities into one cohesive workspace. Priority investments target source-grounded citation verification in Document Intelligence, sub-second Groq SSE chat streaming, and reusable variable-driven templates in Prompt Studio.",
    keyTakeaways: [
      "Unify Chat, Document AI, Summarizer, and Content Analysis under a single sidebar workspace.",
      "Require verbatim source excerpts on all Document Intelligence answers via Cloudflare BGE-M3 + pgvector.",
      "Introduce zero-shot, few-shot, and structured Prompt Studio templates for repeatable team workflows.",
      "Maintain strict separation between embedding generation and Groq text generation.",
      "Store uploaded documents securely in Private Vercel Blob storage.",
      "Target 35% reduction in cross-tool context switching for active pilot teams.",
    ],
    actionItems: [
      "Finalize Document Intelligence citation schema before Q3 sprint 2.",
      "Roll out SSE streaming error recovery across the chat client.",
      "Publish starter templates in Prompt Studio for Product, Engineering, and Research.",
    ],
    originalWordCount: 1420,
    summaryWordCount: 148,
    lengthMode: "balanced",
    createdAt: "Yesterday, 4:50 PM",
  },
];

export const SEED_PROMPT_TEMPLATES: PromptTemplate[] = [
  {
    id: "tpl-arch-review",
    name: "Technical Architecture Reviewer",
    description:
      "Structured prompt evaluating scalability, failure modes, and operational simplicity.",
    promptingMode: "structured",
    systemInstruction:
      "You are a principal distributed systems architect. Be concrete, constructive, and prioritize operational simplicity over unnecessary complexity.",
    userPrompt: `Review the following architecture proposal for {{system_name}} targeting {{scale_target}}:

{{architecture_notes}}

Provide:
1. Core strengths
2. Top 3 failure modes or bottlenecks
3. Concrete simplifications`,
    outputFormat: "markdown",
    thinkingLevel: "HIGH",
  },
  {
    id: "tpl-fewshot-triage",
    name: "Few-Shot Support Triage Classifier",
    description:
      "Few-shot prompting with input/output demonstrations for consistent ticket routing.",
    promptingMode: "few-shot",
    systemInstruction:
      "Classify support requests into Team, Priority (P1-P3), and Actionable Next Step based on the provided examples.",
    fewShotExamples: [
      {
        id: "ex-1",
        input: "Production SSE stream drops every 30 seconds behind our corporate proxy.",
        output: "Team: Infrastructure | Priority: P1 | Next Step: Verify X-Accel-Buffering: no header and keepalive interval.",
      },
      {
        id: "ex-2",
        input: "Can we export our Q3 roadmap summary as a Markdown file?",
        output: "Team: Workspace UX | Priority: P3 | Next Step: Add copy/export Markdown action in Summarizer panel.",
      },
    ],
    userPrompt: `Classify this incoming request from {{account_tier}} tier:

"{{feedback_text}}"`,
    outputFormat: "plain",
    thinkingLevel: "LOW",
  },
  {
    id: "tpl-feedback-json",
    name: "Zero-Shot Feedback JSON Extractor",
    description:
      "Zero-shot JSON extraction converting unstructured feedback into typed fields.",
    promptingMode: "zero-shot",
    systemInstruction:
      "Return strictly valid JSON with keys: category, urgency (low|medium|high), sentiment, summary, recommendedOwner.",
    userPrompt: `Extract structured triage metadata from this {{account_tier}} feedback:

"{{feedback_text}}"`,
    outputFormat: "json",
    thinkingLevel: "LOW",
  },
];

export const SEED_NOTIFICATIONS: NotificationItem[] = [
  {
    id: "notif-1",
    title: "Internship_Guidelines.pdf indexed",
    subtitle: "42 chunks ready for source-grounded Q&A · 14m ago",
    type: "success",
  },
  {
    id: "notif-2",
    title: "Executive summary generated",
    subtitle: "Q3 Product Roadmap Brief · 2h ago",
    type: "indigo",
  },
];

export const SAMPLE_SUMMARIZER_TEXT = `Q3 PRODUCT ROADMAP BRIEF — INTELLIGENCE AI WORKSPACE

Over the past two quarters, enterprise teams adopted Intelligence AI primarily for ad-hoc chat queries and isolated text summarization. However, field interviews with 18 customer organizations revealed a recurring operational friction: analysts and product leaders spend up to 45 minutes a day copying context between standalone chat threads, PDF readers, and prompt scratchpads.

To solve this, our Q3 roadmap centers on three core pillars:
1. Unified Workspace Continuity: Users should move seamlessly from summarizing a brief or analyzing customer interviews to asking follow-up questions in AI Chat without losing context. Every generated summary and indexed document will live in one searchable activity timeline.
2. Source-Grounded Document Intelligence: Enterprise buyers will not rely on opaque answers. Every response in Document Intelligence must surface verbatim excerpts, document names, and confidence indicators so teams can audit claims before sharing them with stakeholders.
3. Repeatable Prompt Engineering: Individual experimentation should compound into team assets. Prompt Studio introduces zero-shot, few-shot, and structured templates with explicit variables, adjustable reasoning depth, and JSON output modes so teams can standardize recurring analyses.

Success Metrics for Q3:
- Reduce average cross-module context switching time by 35% among pilot teams.
- Achieve 95%+ citation verification satisfaction across Document Intelligence sessions.
- Keep median first-token streaming latency under 600ms for standard workspace queries.`;
