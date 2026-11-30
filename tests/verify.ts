import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import {
  chunkExtractedPages,
  DocumentParseError,
  MAX_UPLOAD_BYTES,
  parseUploadedDocument,
} from "../server/services/documentParser.ts";

// Configure test-only provider env BEFORE importing createApiApp so env checks pass
// (External Groq/Cloudflare HTTP calls are intercepted below for deterministic local verification)
process.env.GROQ_API_KEY = process.env.GROQ_API_KEY || "test-groq-key";
process.env.GROQ_MODEL = process.env.GROQ_MODEL || "llama-3.3-70b-versatile";
process.env.CLOUDFLARE_ACCOUNT_ID =
  process.env.CLOUDFLARE_ACCOUNT_ID || "test-cf-account";
process.env.CLOUDFLARE_API_TOKEN =
  process.env.CLOUDFLARE_API_TOKEN || "test-cf-token";
process.env.CLOUDFLARE_EMBEDDING_MODEL =
  process.env.CLOUDFLARE_EMBEDDING_MODEL || "@cf/baai/bge-m3";
process.env.SESSION_SECRET =
  process.env.SESSION_SECRET || "test-session-secret-0123456789abcdef";

/**
 * Generates a valid PDF 1.4 buffer with 1 or more pages of real Helvetica text streams.
 * Pass `[""]` to create a valid textless/blank PDF (simulating an image-only scan without OCR).
 */
function buildPdfBuffer(pages: string[]): Buffer {
  const objects: string[] = [];

  // 1: Catalog, 2: Pages, 3: Font
  const pageObjIds: number[] = [];
  const contentObjIds: number[] = [];
  let nextObjId = 4;
  for (let i = 0; i < pages.length; i++) {
    pageObjIds.push(nextObjId++);
    contentObjIds.push(nextObjId++);
  }

  objects.push(`1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`);
  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjIds
      .map((id) => `${id} 0 R`)
      .join(" ")}] /Count ${pages.length} >>\nendobj\n`
  );
  objects.push(
    `3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n`
  );

  for (let i = 0; i < pages.length; i++) {
    const pageId = pageObjIds[i];
    const contentId = contentObjIds[i];
    const rawText = pages[i];
    const escaped = rawText
      .replace(/\\/g, "\\\\")
      .replace(/\(/g, "\\(")
      .replace(/\)/g, "\\)");

    const streamBody = rawText.trim()
      ? `BT\n/F1 12 Tf\n72 720 Td\n(${escaped}) Tj\nET\n`
      : `q\nQ\n`;

    objects.push(
      `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`
    );
    objects.push(
      `${contentId} 0 obj\n<< /Length ${Buffer.byteLength(
        streamBody,
        "utf8"
      )} >>\nstream\n${streamBody}endstream\nendobj\n`
    );
  }

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, "utf8"));
    pdf += obj;
  }

  const xrefOffset = Buffer.byteLength(pdf, "utf8");
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return Buffer.from(pdf, "utf8");
}

/**
 * Deterministic 1024-dimensional unit vector from text tokens for testing real cosine RAG search.
 */
function deterministicEmbedding(text: string): number[] {
  const vec = new Array<number>(1024).fill(0);
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 2);

  for (const tok of tokens) {
    let h = 2166136261;
    for (let i = 0; i < tok.length; i++) {
      h ^= tok.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    const idx = Math.abs(h) % 1024;
    vec[idx] += 1;
  }

  const norm = Math.sqrt(vec.reduce((sum, v) => sum + v * v, 0)) || 1;
  return vec.map((v) => v / norm);
}

async function runTests() {
  let passed = 0;
  async function test(name: string, fn: () => Promise<void>) {
    try {
      await fn();
      passed += 1;
      console.log(`  PASS  ${name}`);
    } catch (err) {
      console.error(`  FAIL  ${name}`);
      throw err;
    }
  }

  console.log("1. PDF & Document Parser Verification");

  const twoPagePdf = buildPdfBuffer([
    "Quarterly Financial Report Q3 2026. Total revenue grew 42 percent year over year to 18.4 million dollars with 94 percent enterprise retention.",
    "Project Atlas Roadmap. Phase two launches on November 15 2026 under engineering lead Maya Chen with full multi-region pgvector replication.",
  ]);
  const scannedBlankPdf = buildPdfBuffer([""]);
  const fakePdf = Buffer.from("This is actually plain text pretending to be PDF");
  const corruptedPdf = Buffer.from("%PDF-1.7\n<< corrupted xref and broken streams >>\n");
  const encryptedPdf = (() => {
    const o1 = "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n";
    const o2 = "2 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\n";
    const o3 =
      "3 0 obj\n<< /Filter /Standard /V 1 /R 2 /O <0000000000000000000000000000000000000000000000000000000000000000> /U <0000000000000000000000000000000000000000000000000000000000000000> /P -4 >>\nendobj\n";
    let p = "%PDF-1.4\n";
    const off1 = Buffer.byteLength(p);
    p += o1;
    const off2 = Buffer.byteLength(p);
    p += o2;
    const off3 = Buffer.byteLength(p);
    p += o3;
    const xref = Buffer.byteLength(p);
    p += `xref\n0 4\n0000000000 65535 f \n${String(off1).padStart(10, "0")} 00000 n \n${String(off2).padStart(10, "0")} 00000 n \n${String(off3).padStart(10, "0")} 00000 n \ntrailer\n<< /Size 4 /Root 1 0 R /Encrypt 3 0 R /ID [<0123456789abcdef> <0123456789abcdef>] >>\nstartxref\n${xref}\n%%EOF\n`;
    return Buffer.from(p, "utf8");
  })();

  await test("extracts multi-page PDF text and preserves page numbers in chunks", async () => {
    const parsed = await parseUploadedDocument({
      fileName: "Q3_Atlas_Report.pdf",
      mimeType: "application/pdf",
      buffer: twoPagePdf,
    });
    assert.equal(parsed.fileType, "pdf");
    assert.equal(parsed.pageCount, 2);
    assert.equal(parsed.pages.length, 2);
    assert.match(parsed.pages[0].text, /42 percent/i);
    assert.match(parsed.pages[1].text, /Project Atlas/i);

    const chunks = chunkExtractedPages(parsed.pages);
    assert.ok(chunks.length >= 2);
    assert.equal(chunks[0].pageNumber, 1);
    assert.equal(chunks[chunks.length - 1].pageNumber, 2);
  });

  await test("rejects scanned / image-only PDF without OCR cleanly (422 SCANNED_PDF_NO_OCR)", async () => {
    await assert.rejects(
      () =>
        parseUploadedDocument({
          fileName: "scanned_invoice.pdf",
          mimeType: "application/pdf",
          buffer: scannedBlankPdf,
        }),
      (err: unknown) => {
        assert.ok(err instanceof DocumentParseError);
        assert.equal(err.code, "SCANNED_PDF_NO_OCR");
        assert.equal(err.statusCode, 422);
        return true;
      }
    );
  });

  await test("rejects spoofed PDF missing %PDF- magic bytes (400 INVALID_PDF_SIGNATURE)", async () => {
    await assert.rejects(
      () =>
        parseUploadedDocument({
          fileName: "spoofed.pdf",
          mimeType: "application/pdf",
          buffer: fakePdf,
        }),
      (err: unknown) => {
        assert.ok(err instanceof DocumentParseError);
        assert.equal(err.code, "INVALID_PDF_SIGNATURE");
        assert.equal(err.statusCode, 400);
        return true;
      }
    );
  });

  await test("rejects corrupted PDF gracefully (422 CORRUPTED_PDF)", async () => {
    await assert.rejects(
      () =>
        parseUploadedDocument({
          fileName: "broken.pdf",
          mimeType: "application/pdf",
          buffer: corruptedPdf,
        }),
      (err: unknown) => {
        assert.ok(err instanceof DocumentParseError);
        assert.equal(err.code, "CORRUPTED_PDF");
        assert.equal(err.statusCode, 422);
        return true;
      }
    );
  });

  await test("rejects password-protected / encrypted PDF gracefully (422 ENCRYPTED_PDF)", async () => {
    await assert.rejects(
      () =>
        parseUploadedDocument({
          fileName: "locked.pdf",
          mimeType: "application/pdf",
          buffer: encryptedPdf,
        }),
      (err: unknown) => {
        assert.ok(err instanceof DocumentParseError);
        assert.equal(err.code, "ENCRYPTED_PDF");
        assert.equal(err.statusCode, 422);
        return true;
      }
    );
  });

  await test("rejects binary file renamed to .txt and oversized files (>4 MB)", async () => {
    await assert.rejects(
      () =>
        parseUploadedDocument({
          fileName: "binary.txt",
          mimeType: "text/plain",
          buffer: Buffer.from([0x4d, 0x5a, 0x00, 0x00, 0x03, 0x00]),
        }),
      (err: unknown) => {
        assert.ok(err instanceof DocumentParseError);
        assert.equal(err.code, "BINARY_FILE_REJECTED");
        return true;
      }
    );

    await assert.rejects(
      () =>
        parseUploadedDocument({
          fileName: "huge.txt",
          mimeType: "text/plain",
          buffer: Buffer.alloc(MAX_UPLOAD_BYTES + 10, 0x61),
        }),
      (err: unknown) => {
        assert.ok(err instanceof DocumentParseError);
        assert.equal(err.code, "FILE_TOO_LARGE");
        assert.equal(err.statusCode, 413);
        return true;
      }
    );
  });

  await test("parses UTF-8 .md, .csv, .json, and .txt files cleanly", async () => {
    for (const [filename, mimeType, body] of [
      ["notes.md", "text/markdown", "# Heading\n\nBody details here."],
      ["metrics.csv", "text/csv", "quarter,revenue\nQ3,18.4M"],
      ["config.json", "application/json", '{"service":"intelligence-ai"}'],
      ["readme.txt", "text/plain", "Plain text document content."],
    ] as const) {
      const parsed = await parseUploadedDocument({
        fileName: filename,
        mimeType,
        buffer: Buffer.from(body, "utf8"),
      });
      assert.ok(parsed.fullText.length > 0);
      assert.equal(parsed.pageCount, null);
    }
  });

  console.log("\n2. Full Express Backend & API End-to-End Verification");

  // Intercept ONLY upstream Groq & Cloudflare HTTP calls while letting local HTTP pass through
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;

    if (url.startsWith("https://api.cloudflare.com/")) {
      const body = JSON.parse(String(init?.body || "{}")) as { text?: string[] };
      const texts = body.text || [];
      const data = texts.map((t) => deterministicEmbedding(t));
      return new Response(
        JSON.stringify({
          success: true,
          result: { data, shape: [data.length, 1024] },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (url.startsWith("https://api.groq.com/")) {
      const body = JSON.parse(String(init?.body || "{}")) as {
        stream?: boolean;
        messages?: Array<{ role: string; content: string }>;
        response_format?: { type?: string };
      };
      const allContent = (body.messages || []).map((m) => m.content).join("\n");

      if (body.stream) {
        const encoder = new TextEncoder();
        const stream = new ReadableStream({
          start(controller) {
            const chunks = [
              `data: ${JSON.stringify({ choices: [{ delta: { content: "Hello from " } }] })}\n\n`,
              `data: ${JSON.stringify({ choices: [{ delta: { content: "Intelligence AI streaming." } }] })}\n\n`,
              "data: [DONE]\n\n",
            ];
            for (const c of chunks) {
              controller.enqueue(encoder.encode(c));
            }
            controller.close();
          },
        });
        return new Response(stream, {
          status: 200,
          headers: { "Content-Type": "text/event-stream" },
        });
      }

      if (allContent.includes("retrieval-augmented Document Intelligence")) {
        const hasRevenue = allContent.includes("42 percent");
        const payload = hasRevenue
          ? {
              answer:
                "According to Q3_Atlas_Report.pdf (Page 1), total revenue grew 42 percent year over year to 18.4 million dollars.",
              confidence: "High",
              citations: [
                {
                  documentName: "Q3_Atlas_Report.pdf",
                  excerpt:
                    "Total revenue grew 42 percent year over year to 18.4 million dollars",
                  relevanceNote: "Directly answers Q3 revenue growth.",
                  pageNumber: 1,
                },
                {
                  // Deliberately inject a fabricated citation to verify server-side citation filter strips it!
                  documentName: "Hallucinated_Doc.pdf",
                  excerpt: "Fabricated quote that does not exist.",
                  relevanceNote: "Fake",
                  pageNumber: 99,
                },
              ],
              followUpQuestions: ["When does Project Atlas phase two launch?"],
            }
          : {
              answer:
                "The selected documents do not contain information answering that question.",
              confidence: "Not Found",
              citations: [],
              followUpQuestions: [],
            };
        return new Response(
          JSON.stringify({
            choices: [{ message: { content: JSON.stringify(payload) } }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      if (allContent.includes("executiveSummary") && allContent.includes("keyTakeaways")) {
        const payload = {
          title: "Q3 Financial & Atlas Executive Brief",
          executiveSummary:
            "Revenue grew 42% YoY to $18.4M with 94% retention while Project Atlas prepares for November launch.",
          keyTakeaways: [
            "Revenue expanded 42% year over year to $18.4M",
            "Enterprise retention reached 94%",
          ],
          actionItems: [
            "Complete Project Atlas multi-region pgvector validation before November 15",
          ],
        };
        return new Response(
          JSON.stringify({
            choices: [{ message: { content: JSON.stringify(payload) } }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      if (allContent.includes("sentimentLabel") && allContent.includes("readingAudience")) {
        const payload = {
          overview:
            "Enterprise customer feedback highlights strong adoption of SSE chat and citation verification, with a request for shared templates.",
          sentimentLabel: "Positive",
          sentimentRationale: "High team satisfaction and 8x seat expansion intent.",
          readingAudience: "Product Leadership",
          themes: [
            {
              name: "Grounded Document Citations",
              evidence: "Analysts value exact excerpts before compliance reviews.",
            },
          ],
          entities: [{ name: "Intelligence AI", category: "Product" }],
          recommendations: ["Prioritize shared variable prompt templates next quarter."],
        };
        return new Response(
          JSON.stringify({
            choices: [{ message: { content: JSON.stringify(payload) } }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      if (body.response_format?.type === "json_object") {
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({ status: "ok", mode: "json" }),
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      return new Response(
        JSON.stringify({
          choices: [{ message: { content: "## Prompt Studio Output\n\nVerified execution." } }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    return originalFetch(input, init);
  }) as typeof fetch;

  const { createApiApp } = await import("../server/app.ts");
  const app = createApiApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;

  const extractCookie = (res: Response): string => {
    const raw = res.headers.get("set-cookie") || "";
    return raw.split(";")[0] || "";
  };

  try {
    await test("GET /api/health, /api/status, and unknown /api/* return JSON (no HTML 404)", async () => {
      const healthRes = await originalFetch(`${baseUrl}/api/health`);
      assert.equal(healthRes.status, 200);
      const health = (await healthRes.json()) as { status: string; pdfSupport: boolean };
      assert.equal(health.status, "ok");
      assert.equal(health.pdfSupport, true);

      const statusRes = await originalFetch(`${baseUrl}/api/status`);
      assert.equal(statusRes.status, 200);
      const status = (await statusRes.json()) as { groq: { configured: boolean } };
      assert.equal(status.groq.configured, true);

      const missingRes = await originalFetch(`${baseUrl}/api/does-not-exist`);
      assert.equal(missingRes.status, 404);
      const missingJson = (await missingRes.json()) as { code: string };
      assert.equal(missingJson.code, "API_ROUTE_NOT_FOUND");
    });

    let guestCookie = "";
    let guestUserId = "";

    await test("Guest session creates HttpOnly cookie and restores identical session on refresh", async () => {
      const res = await originalFetch(`${baseUrl}/api/auth/guest`, {
        method: "POST",
        headers: { "X-Requested-With": "XMLHttpRequest" },
      });
      assert.equal(res.status, 200);
      const setCookie = res.headers.get("set-cookie") || "";
      assert.match(setCookie, /iai_session=/);
      assert.match(setCookie, /HttpOnly/i);
      guestCookie = extractCookie(res);
      const data = (await res.json()) as { user: { id: string; isGuest: boolean } };
      assert.equal(data.user.isGuest, true);
      guestUserId = data.user.id;

      // Simulate page refresh using only cookie
      const restoreRes = await originalFetch(`${baseUrl}/api/auth/session`, {
        headers: { Cookie: guestCookie },
      });
      assert.equal(restoreRes.status, 200);
      const restored = (await restoreRes.json()) as { authenticated: boolean; user: { id: string } };
      assert.equal(restored.authenticated, true);
      assert.equal(restored.user.id, guestUserId);
    });

    let accountAToken = "";
    let accountACookie = "";
    let accountBToken = "";

    await test("Account registration, duplicate check (409), wrong password (401), login, CSRF & profile update", async () => {
      const regRes = await originalFetch(`${baseUrl}/api/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Requested-With": "XMLHttpRequest" },
        body: JSON.stringify({
          email: "alice@example.com",
          password: "SecurePassword123!",
          name: "Alice Rivera",
        }),
      });
      assert.equal(regRes.status, 201);
      accountACookie = extractCookie(regRes);
      const regData = (await regRes.json()) as { token: string; user: { email: string } };
      assert.equal(regData.user.email, "alice@example.com");
      accountAToken = regData.token;

      // Duplicate email -> 409
      const dupRes = await originalFetch(`${baseUrl}/api/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Requested-With": "XMLHttpRequest" },
        body: JSON.stringify({
          email: "alice@example.com",
          password: "SecurePassword123!",
          name: "Alice Duplicate",
        }),
      });
      assert.equal(dupRes.status, 409);

      // Wrong password -> 401
      const badLogin = await originalFetch(`${baseUrl}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Requested-With": "XMLHttpRequest" },
        body: JSON.stringify({ email: "alice@example.com", password: "WrongPassword!" }),
      });
      assert.equal(badLogin.status, 401);

      // Cross-origin cookie mutation without X-Requested-With -> 403 CSRF
      const csrfRes = await originalFetch(`${baseUrl}/api/auth/profile`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Cookie: accountACookie,
          Origin: "https://evil.example.net",
        },
        body: JSON.stringify({ name: "Hijacked" }),
      });
      assert.equal(csrfRes.status, 403);

      // Legitimate profile update
      const patchRes = await originalFetch(`${baseUrl}/api/auth/profile`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accountAToken}`,
        },
        body: JSON.stringify({
          name: "Alice R.",
          defaultModule: "document-intelligence",
          defaultThinking: "HIGH",
        }),
      });
      assert.equal(patchRes.status, 200);

      const meRes = await originalFetch(`${baseUrl}/api/auth/me`, {
        headers: { Cookie: accountACookie },
      });
      assert.equal(meRes.status, 200);
      const me = (await meRes.json()) as { user: { name: string; defaultModule: string; defaultThinking: string } };
      assert.equal(me.user.name, "Alice R.");
      assert.equal(me.user.defaultModule, "document-intelligence");
      assert.equal(me.user.defaultThinking, "HIGH");

      // Register Account B for isolation tests
      const regB = await originalFetch(`${baseUrl}/api/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Requested-With": "XMLHttpRequest" },
        body: JSON.stringify({
          email: "bob@example.com",
          password: "AnotherPassword123!",
          name: "Bob Chen",
        }),
      });
      assert.equal(regB.status, 201);
      accountBToken = ((await regB.json()) as { token: string }).token;
    });

    const convId = "conv-test-1";
    const userMsgId = "msg-user-1";

    await test("AI Chat streams SSE tokens, persists across refresh, and never duplicates user messages", async () => {
      const chatRes = await originalFetch(`${baseUrl}/api/chat/stream`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accountAToken}`,
        },
        body: JSON.stringify({
          conversationId: convId,
          conversationTitle: "Architecture Check",
          userMessageId: userMsgId,
          assistantMessageId: "msg-ai-1",
          message: "Explain SSE streaming.",
          history: [],
          thinkingLevel: "HIGH",
          systemInstruction: "Be concise and technical.",
        }),
      });
      assert.equal(chatRes.status, 200);
      assert.match(chatRes.headers.get("content-type") || "", /text\/event-stream/);
      const sseBody = await chatRes.text();
      assert.match(sseBody, /Hello from /);
      assert.match(sseBody, /Intelligence AI streaming\./);
      assert.match(sseBody, /"done":true/);

      // Re-submit with the exact same userMessageId (simulating retry) -> must NOT duplicate user message!
      const retryRes = await originalFetch(`${baseUrl}/api/chat/stream`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accountAToken}`,
        },
        body: JSON.stringify({
          conversationId: convId,
          conversationTitle: "Architecture Check",
          userMessageId: userMsgId,
          assistantMessageId: "msg-ai-1",
          message: "Explain SSE streaming.",
          history: [],
          thinkingLevel: "MEDIUM",
        }),
      });
      assert.equal(retryRes.status, 200);
      await retryRes.text();

      // Simulate page refresh using only HttpOnly cookie
      const convsRes = await originalFetch(`${baseUrl}/api/conversations`, {
        headers: { Cookie: accountACookie },
      });
      assert.equal(convsRes.status, 200);
      const convsData = (await convsRes.json()) as {
        conversations: Array<{ id: string; messages: Array<{ id: string; role: string; text: string }> }>;
      };
      const found = convsData.conversations.find((c) => c.id === convId);
      assert.ok(found, "Conversation should survive refresh");
      const userMsgs = found.messages.filter((m) => m.role === "user");
      assert.equal(userMsgs.length, 1, "User message must be stored exactly once");
      assert.equal(found.messages.length, 2, "Conversation should have 1 user + 1 assistant message");
    });

    let summaryId = "";
    await test("AI Summarizer validates empty input, supports lengths/formats & long text, persists, and deletes", async () => {
      const emptyRes = await originalFetch(`${baseUrl}/api/summarize`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${accountAToken}` },
        body: JSON.stringify({ text: "   " }),
      });
      assert.equal(emptyRes.status, 400);

      const sumRes = await originalFetch(`${baseUrl}/api/summarize`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${accountAToken}` },
        body: JSON.stringify({
          text: "Quarterly Financial Report Q3 2026. ".repeat(900), // >30,000 chars long doc test
          length: "comprehensive",
          format: "action-items",
        }),
      });
      assert.equal(sumRes.status, 200);
      const sum = (await sumRes.json()) as {
        id: string;
        executiveSummary: string;
        keyTakeaways: string[];
        actionItems: string[];
      };
      assert.ok(sum.id);
      assert.ok(sum.executiveSummary.length > 0);
      assert.ok(sum.keyTakeaways.length > 0);
      assert.ok(sum.actionItems.length > 0);
      summaryId = sum.id;

      const listRes = await originalFetch(`${baseUrl}/api/summaries`, {
        headers: { Authorization: `Bearer ${accountAToken}` },
      });
      assert.equal(listRes.status, 200);
      const list = (await listRes.json()) as { summaries: Array<{ id: string }> };
      assert.ok(list.summaries.some((s) => s.id === summaryId));
    });

    let pdfDocId = "";
    await test("PDF multipart upload, extraction, BGE-M3 ingestion, grounded Q&A with page citation, no hallucinated citations, and reprocess", async () => {
      // 1. Extract endpoint with 2-page PDF
      const extractForm = new FormData();
      extractForm.append(
        "file",
        new Blob([twoPagePdf], { type: "application/pdf" }),
        "Q3_Atlas_Report.pdf"
      );
      const extractRes = await originalFetch(`${baseUrl}/api/documents/extract`, {
        method: "POST",
        headers: { Authorization: `Bearer ${accountAToken}` },
        body: extractForm,
      });
      assert.equal(extractRes.status, 200);
      const extracted = (await extractRes.json()) as { fileType: string; pageCount: number };
      assert.equal(extracted.fileType, "pdf");
      assert.equal(extracted.pageCount, 2);

      // 2. Scanned PDF rejected with 422 SCANNED_PDF_NO_OCR
      const scannedForm = new FormData();
      scannedForm.append(
        "file",
        new Blob([scannedBlankPdf], { type: "application/pdf" }),
        "scan_only.pdf"
      );
      const scannedRes = await originalFetch(`${baseUrl}/api/documents/ingest`, {
        method: "POST",
        headers: { Authorization: `Bearer ${accountAToken}` },
        body: scannedForm,
      });
      assert.equal(scannedRes.status, 422);
      const scannedErr = (await scannedRes.json()) as { code: string };
      assert.equal(scannedErr.code, "SCANNED_PDF_NO_OCR");

      // 3. Real 2-page PDF ingest
      const ingestForm = new FormData();
      ingestForm.append(
        "file",
        new Blob([twoPagePdf], { type: "application/pdf" }),
        "Q3_Atlas_Report.pdf"
      );
      const ingestRes = await originalFetch(`${baseUrl}/api/documents/ingest`, {
        method: "POST",
        headers: { Authorization: `Bearer ${accountAToken}` },
        body: ingestForm,
      });
      assert.equal(ingestRes.status, 200);
      const ingested = (await ingestRes.json()) as {
        id: string;
        fileType: string;
        pageCount: number;
        chunkCount: number;
        dimensions: number;
      };
      assert.equal(ingested.fileType, "pdf");
      assert.equal(ingested.pageCount, 2);
      assert.ok(ingested.chunkCount >= 2);
      assert.equal(ingested.dimensions, 1024);
      pdfDocId = ingested.id;

      // 4. Relevant RAG Q&A -> verifies page citation AND verifies server strips fabricated citation!
      const askRes = await originalFetch(`${baseUrl}/api/document/ask`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${accountAToken}` },
        body: JSON.stringify({
          question: "What was Q3 2026 total revenue growth?",
          documents: [{ id: pdfDocId, name: "Q3_Atlas_Report.pdf", storedInPgVector: true }],
        }),
      });
      assert.equal(askRes.status, 200);
      const ans = (await askRes.json()) as {
        confidence: string;
        citations: Array<{ documentName: string; pageNumber?: number | null }>;
      };
      assert.equal(ans.confidence, "High");
      assert.equal(ans.citations.length, 1, "Fabricated citation must be stripped by server verification");
      assert.equal(ans.citations[0].documentName, "Q3_Atlas_Report.pdf");
      assert.equal(ans.citations[0].pageNumber, 1);

      // 5. Completely unrelated question -> Not Found, zero citations
      const unrelatedRes = await originalFetch(`${baseUrl}/api/document/ask`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${accountAToken}` },
        body: JSON.stringify({
          question: "What is the boiling point of liquid helium on Jupiter?",
          documents: [{ id: pdfDocId, name: "Q3_Atlas_Report.pdf", storedInPgVector: true }],
        }),
      });
      assert.equal(unrelatedRes.status, 200);
      const unrelated = (await unrelatedRes.json()) as {
        confidence: string;
        citations: unknown[];
      };
      assert.equal(unrelated.confidence, "Not Found");
      assert.equal(unrelated.citations.length, 0);

      // 6. Reprocess document
      const reprocessRes = await originalFetch(
        `${baseUrl}/api/documents/${encodeURIComponent(pdfDocId)}/reprocess`,
        { method: "POST", headers: { Authorization: `Bearer ${accountAToken}` } }
      );
      assert.equal(reprocessRes.status, 200);
      const reprocessed = (await reprocessRes.json()) as { chunkCount: number; pageCount: number };
      assert.ok(reprocessed.chunkCount >= 2);
      assert.equal(reprocessed.pageCount, 2);
    });

    let analysisId = "";
    let promptId = "";

    await test("Content Analysis, Prompt Studio, Global Search, Notifications & Insights work end-to-end", async () => {
      // Content Analysis
      const anaRes = await originalFetch(`${baseUrl}/api/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${accountAToken}` },
        body: JSON.stringify({
          text: "Customers praised Intelligence AI SSE streaming and citation accuracy.",
          focus: "Sentiment & Tone",
        }),
      });
      assert.equal(anaRes.status, 200);
      const ana = (await anaRes.json()) as { id: string; sentimentLabel: string };
      assert.ok(ana.id);
      assert.equal(ana.sentimentLabel, "Positive");
      analysisId = ana.id;

      // Prompt Studio Run (JSON mode) + Save Template
      const runJsonRes = await originalFetch(`${baseUrl}/api/prompt/run`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${accountAToken}` },
        body: JSON.stringify({
          systemInstruction: "Return strict summary",
          userPrompt: "Return status",
          outputFormat: "json",
          thinkingLevel: "LOW",
        }),
      });
      assert.equal(runJsonRes.status, 200);
      const runJson = (await runJsonRes.json()) as { output: string };
      assert.doesNotThrow(() => JSON.parse(runJson.output));

      const saveTplRes = await originalFetch(`${baseUrl}/api/prompts`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${accountAToken}` },
        body: JSON.stringify({
          name: "Atlas Release Checklist",
          description: "Release readiness verification prompt",
          promptingMode: "structured",
          systemInstruction: "Be thorough",
          userPrompt: "Verify {{service}} deployment.",
          outputFormat: "markdown",
          thinkingLevel: "MEDIUM",
        }),
      });
      assert.equal(saveTplRes.status, 201);
      promptId = ((await saveTplRes.json()) as { prompt: { id: string } }).prompt.id;

      // Global Search
      const searchRes = await originalFetch(`${baseUrl}/api/search?q=Atlas`, {
        headers: { Authorization: `Bearer ${accountAToken}` },
      });
      assert.equal(searchRes.status, 200);
      const searchData = (await searchRes.json()) as {
        results: Array<{ category: string; id: string }>;
      };
      assert.ok(searchData.results.some((r) => r.category === "document" && r.id === pdfDocId));
      assert.ok(searchData.results.some((r) => r.category === "prompt" && r.id === promptId));

      // Insights
      const insightsRes = await originalFetch(`${baseUrl}/api/insights`, {
        headers: { Authorization: `Bearer ${accountAToken}` },
      });
      assert.equal(insightsRes.status, 200);
      const insights = (await insightsRes.json()) as {
        totalConversations: number;
        totalDocuments: number;
        totalSummaries: number;
        analysesCount: number;
      };
      assert.equal(insights.totalConversations, 1);
      assert.equal(insights.totalDocuments, 1);
      assert.equal(insights.totalSummaries, 1);
      assert.equal(insights.analysesCount, 1);

      // Notifications
      const notifsRes = await originalFetch(`${baseUrl}/api/notifications`, {
        headers: { Authorization: `Bearer ${accountAToken}` },
      });
      assert.equal(notifsRes.status, 200);
      const notifs = (await notifsRes.json()) as { notifications: Array<{ id: string }> };
      assert.ok(notifs.notifications.length >= 2);
      const readAllRes = await originalFetch(`${baseUrl}/api/notifications/read-all`, {
        method: "POST",
        headers: { Authorization: `Bearer ${accountAToken}` },
      });
      assert.equal(readAllRes.status, 200);
    });

    await test("Strict multi-account & guest isolation prevents cross-user reads, search, reprocess, and deletes", async () => {
      for (const endpoint of [
        "/api/conversations",
        "/api/documents",
        "/api/summaries",
        "/api/analyses",
        "/api/prompts",
        "/api/notifications",
      ]) {
        const resB = await originalFetch(`${baseUrl}${endpoint}`, {
          headers: { Authorization: `Bearer ${accountBToken}` },
        });
        assert.equal(resB.status, 200);
        const jsonB = (await resB.json()) as Record<string, unknown[]>;
        const arr = Object.values(jsonB)[0];
        assert.equal(arr.length, 0, `Account B must see 0 records from Account A on ${endpoint}`);

        const resGuest = await originalFetch(`${baseUrl}${endpoint}`, {
          headers: { Cookie: guestCookie },
        });
        assert.equal(resGuest.status, 200);
        const jsonG = (await resGuest.json()) as Record<string, unknown[]>;
        const arrG = Object.values(jsonG)[0];
        assert.equal(arrG.length, 0, `Guest must see 0 records from Account A on ${endpoint}`);
      }

      // Cross-account mutation attempts must return 404
      assert.equal(
        (
          await originalFetch(`${baseUrl}/api/documents/${pdfDocId}`, {
            method: "DELETE",
            headers: { Authorization: `Bearer ${accountBToken}` },
          })
        ).status,
        404
      );
      assert.equal(
        (
          await originalFetch(`${baseUrl}/api/documents/${pdfDocId}/reprocess`, {
            method: "POST",
            headers: { Authorization: `Bearer ${accountBToken}` },
          })
        ).status,
        404
      );
      assert.equal(
        (
          await originalFetch(`${baseUrl}/api/conversations/${convId}`, {
            method: "DELETE",
            headers: { Authorization: `Bearer ${accountBToken}` },
          })
        ).status,
        404
      );
      assert.equal(
        (
          await originalFetch(`${baseUrl}/api/summaries/${summaryId}`, {
            method: "DELETE",
            headers: { Authorization: `Bearer ${accountBToken}` },
          })
        ).status,
        404
      );
      assert.equal(
        (
          await originalFetch(`${baseUrl}/api/analyses/${analysisId}`, {
            method: "DELETE",
            headers: { Authorization: `Bearer ${accountBToken}` },
          })
        ).status,
        404
      );
      assert.equal(
        (
          await originalFetch(`${baseUrl}/api/prompts/${promptId}`, {
            method: "DELETE",
            headers: { Authorization: `Bearer ${accountBToken}` },
          })
        ).status,
        404
      );
    });

    await test("Owner deletes resources cleanly and logout clears HttpOnly session cookie", async () => {
      assert.equal(
        (
          await originalFetch(`${baseUrl}/api/documents/${pdfDocId}`, {
            method: "DELETE",
            headers: { Authorization: `Bearer ${accountAToken}` },
          })
        ).status,
        200
      );
      assert.equal(
        (
          await originalFetch(`${baseUrl}/api/conversations/${convId}`, {
            method: "DELETE",
            headers: { Authorization: `Bearer ${accountAToken}` },
          })
        ).status,
        200
      );
      assert.equal(
        (
          await originalFetch(`${baseUrl}/api/summaries/${summaryId}`, {
            method: "DELETE",
            headers: { Authorization: `Bearer ${accountAToken}` },
          })
        ).status,
        200
      );
      assert.equal(
        (
          await originalFetch(`${baseUrl}/api/analyses/${analysisId}`, {
            method: "DELETE",
            headers: { Authorization: `Bearer ${accountAToken}` },
          })
        ).status,
        200
      );
      assert.equal(
        (
          await originalFetch(`${baseUrl}/api/prompts/${promptId}`, {
            method: "DELETE",
            headers: { Authorization: `Bearer ${accountAToken}` },
          })
        ).status,
        200
      );

      const logoutRes = await originalFetch(`${baseUrl}/api/auth/logout`, {
        method: "POST",
        headers: { Cookie: accountACookie, "X-Requested-With": "XMLHttpRequest" },
      });
      assert.equal(logoutRes.status, 200);
      assert.match(logoutRes.headers.get("set-cookie") || "", /Max-Age=0/i);
    });

    console.log(`\nAll ${passed} verification suites passed.`);
  } finally {
    globalThis.fetch = originalFetch;
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

runTests().catch((err) => {
  console.error("Verification failed:", err);
  process.exit(1);
});
