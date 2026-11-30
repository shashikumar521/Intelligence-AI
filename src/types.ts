export type AppRoute = "home" | "workspace" | "privacy-security";

export type WorkspaceSection =
  | "overview"
  | "ai-chat"
  | "document-intelligence"
  | "ai-summarizer"
  | "content-analysis"
  | "prompt-studio"
  | "conversation-history"
  | "settings";

export type ThinkingDepth = "LOW" | "MEDIUM" | "HIGH";

export interface ChatMessage {
  id: string;
  role: "user" | "model";
  text: string;
  timestamp: string;
}

export interface Conversation {
  id: string;
  title: string;
  messages: ChatMessage[];
  updatedAt: string;
  systemInstruction?: string;
}

export interface WorkspaceDocument {
  id: string;
  name: string;
  sizeLabel: string;
  chunkCount: number;
  status: "Indexed" | "Processing";
  uploadedAt: string;
  mimeType: string;
  fileType?: string;
  pageCount?: number | null;
  contentText?: string;
  blobPathname?: string;
  storedInPgVector?: boolean;
  previewExcerpt: string;
}

export interface SummaryRecord {
  id: string;
  title: string;
  sourcePreview: string;
  executiveSummary: string;
  keyTakeaways: string[];
  actionItems: string[];
  originalWordCount: number;
  summaryWordCount: number;
  lengthMode: "concise" | "balanced" | "comprehensive";
  createdAt: string;
}

export interface AnalysisRecord {
  id: string;
  title: string;
  focus?: string;
  overview: string;
  sentimentLabel: string;
  sentimentRationale: string;
  readingAudience: string;
  themes: Array<{ name: string; evidence: string }>;
  entities: Array<{ name: string; category: string }>;
  recommendations: string[];
  createdAt: string;
}

export interface FewShotExample {
  id: string;
  input: string;
  output: string;
}

export interface PromptTemplate {
  id: string;
  name: string;
  description: string;
  promptingMode: "zero-shot" | "few-shot" | "structured";
  systemInstruction: string;
  userPrompt: string;
  fewShotExamples?: FewShotExample[];
  outputFormat: "markdown" | "json" | "plain";
  thinkingLevel: ThinkingDepth;
  isCustom?: boolean;
}

export interface WorkspaceActivityItem {
  id: string;
  title: string;
  subtitle: string;
  category: "conversation" | "document" | "summary";
  statusLabel?: string;
  timestamp: string;
  targetSection: WorkspaceSection;
  targetId?: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  subtitle: string;
  type: "success" | "indigo" | "error";
  read: boolean;
  createdAt: string;
  targetSection?: WorkspaceSection | null;
  targetId?: string | null;
}

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  variant: "success" | "info" | "error";
}

export interface UserProfile {
  id?: string;
  name: string;
  email: string;
  initials: string;
  isGuest?: boolean;
  defaultModule: WorkspaceSection;
  defaultThinking: ThinkingDepth;
}

export interface WorkspaceInsights {
  totalConversations: number;
  totalMessages: number;
  totalDocuments: number;
  totalChunks: number;
  totalSummaries: number;
  analysesCount: number;
}

export interface IntegrationStatus {
  valid: boolean;
  missing: string[];
  configured: string[];
  groq: { configured: boolean; model: string };
  cloudflareEmbeddings: {
    configured: boolean;
    model: string;
    dimensions: number;
  };
  database: {
    configured: boolean;
    engine: string;
    inMemoryFallback?: boolean;
  };
  blobStorage: { configured: boolean; provider: string };
}
