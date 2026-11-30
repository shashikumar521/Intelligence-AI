import type {
  PromptTemplate,
  UserProfile,
} from "../types";

import heroDarkSphereImg from "../assets/images/hero_dark_neural_sphere_1796048303338.jpg";
import aboutNeuralSculptureImg from "../assets/images/about_neural_sculpture_1796034906260.jpg";

export const HERO_SPHERE_IMG = heroDarkSphereImg;
export const ABOUT_SCULPTURE_IMG = aboutNeuralSculptureImg;

export const DEFAULT_USER: UserProfile = {
  name: "Workspace Guest",
  email: "guest@workspace.local",
  initials: "WG",
  isGuest: true,
  defaultModule: "ai-chat",
  defaultThinking: "HIGH",
};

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
        input:
          "Production SSE stream drops every 30 seconds behind our corporate proxy.",
        output:
          "Team: Infrastructure | Priority: P1 | Next Step: Verify X-Accel-Buffering: no header and keepalive interval.",
      },
      {
        id: "ex-2",
        input: "Can we export our Q3 roadmap summary as a Markdown file?",
        output:
          "Team: Workspace UX | Priority: P3 | Next Step: Add copy/export Markdown action in Summarizer panel.",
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
