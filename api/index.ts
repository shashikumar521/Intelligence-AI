import { createApiApp } from "../server/app.ts";

// Singleton Express app exported as default for Vercel Serverless Functions
const app = createApiApp();

export default app;
