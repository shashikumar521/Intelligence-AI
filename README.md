# Intelligence AI
### One Platform. Limitless Intelligence.

An integrated AI platform bringing intelligent conversations, document intelligence, smart summarization, content analysis, and prompt engineering into one unified workspace.

---

## About the Project

**Intelligence AI** is an AI-powered web application designed to combine multiple artificial intelligence capabilities into a single platform.

The project brings together concepts from Large Language Models (LLMs), Generative AI, Prompt Engineering, and Retrieval-Augmented Generation (RAG) to provide users with a smarter way to interact with information, process documents, and improve productivity.

Instead of switching between multiple AI tools, users can access different AI capabilities through one unified interface.

## Key Features

### 1. AI Conversations
- AI-powered conversational interface.
- Context-aware responses.
- Multi-turn conversation support.
- Conversation history management.
- LLM-powered text generation.

### 2. Document Intelligence
- Upload and process supported documents.
- Extract and divide document content into chunks.
- Generate vector embeddings.
- Perform semantic search.
- Ask questions about uploaded documents.
- Generate context-aware answers using RAG.
- Provide relevant source references.

### 3. Smart Summarization
- Generate summaries from text and supported documents.
- Extract important information.
- Convert lengthy content into concise summaries.
- Improve information understanding and productivity.

### 4. Content Analysis
- Analyze user-provided text.
- Identify important information.
- Generate structured insights.
- Support AI-powered content understanding.

### 5. Prompt Engineering
- Zero-shot prompting.
- Few-shot prompting.
- Structured prompting.
- Prompt testing and experimentation.
- Structured AI response generation.

## Technology Stack

| Category | Technology |
|---|---|
| Frontend | React.js, TypeScript |
| Build Tool | Vite |
| Styling | Tailwind CSS |
| Backend | Node.js, Express.js |
| LLM Provider | Groq API |
| Embedding Model | Cloudflare BGE-M3 |
| Database | Neon PostgreSQL |
| Vector Search | pgvector |
| Document Storage | Vercel Blob |
| Version Control | Git and GitHub |
| Deployment Target | Vercel |

## System Architecture

Intelligence AI follows a modular architecture in which the frontend communicates with backend APIs, and the backend connects to the required AI services and storage systems.

```text
                USER
                  |
                  v
        INTELLIGENCE AI FRONTEND
           React + TypeScript
                  |
                  v
          NODE.JS BACKEND
                  |
       +----------+----------+
       |          |          |
       v          v          v
     GROQ      CLOUDFLARE   NEON DB
      API       BGE-M3     PostgreSQL
       |          |          |
       v          v          v
   Text       Embeddings   Vector Data
Generation                 & Metadata
                  |
                  v
             VERCEL BLOB
           Document Storage
```

### AI Processing Workflow

**Conversational AI:**

User Input → Backend API → Groq LLM → AI Response

**Document Intelligence (RAG):**

Document Upload → Text Extraction → Chunking → Embedding Generation → Vector Storage → Semantic Retrieval → Groq Response

**Smart Summarization:**

Text or Document → Content Processing → Groq API → Generated Summary

## AI Technologies

### Groq
Groq is used as the Large Language Model inference provider for text generation, conversational responses, summarization, and content analysis.

### Cloudflare Workers AI
Cloudflare BGE-M3 is used to generate vector embeddings for semantic search and document retrieval.

### Neon PostgreSQL
Neon provides PostgreSQL database infrastructure, with pgvector intended for storing and searching document embeddings.

### Vercel Blob
Vercel Blob is intended for document file storage.

## Getting Started

Follow these steps to set up the project locally.

### Prerequisites

- Node.js
- npm
- Git
- GitHub account
- Groq API credentials
- Cloudflare Workers AI credentials
- Neon PostgreSQL database

### 1. Clone the Repository

```bash
git clone https://github.com/shashikumar521/Intelligence-AI.git
```

### 2. Navigate to the Project Directory

```bash
cd Intelligence-AI
```

### 3. Install Dependencies

```bash
npm install
```

If the project uses separate frontend and backend packages, install dependencies in their respective directories according to the project structure.

### 4. Configure Environment Variables

Create a `.env` file in the appropriate backend environment directory.

Add the following configuration:

```env
# Groq Configuration
GROQ_API_KEY=your_groq_api_key
GROQ_MODEL=your_groq_model

# Cloudflare Configuration
CLOUDFLARE_ACCOUNT_ID=your_cloudflare_account_id
CLOUDFLARE_API_TOKEN=your_cloudflare_api_token
CLOUDFLARE_EMBEDDING_MODEL=@cf/baai/bge-m3

# Neon PostgreSQL
DATABASE_URL=your_neon_database_url

# Vercel Blob (when configured)
BLOB_READ_WRITE_TOKEN=your_blob_read_write_token
```

**Important:** Replace the placeholder values with your own credentials. Never upload your actual `.env` file or API keys to GitHub.

### 5. Run the Application

Use the development scripts configured in the project's `package.json`.

For a standard Vite frontend, the command is:

```bash
npm run dev
```

If the backend runs separately, start it using the backend's configured development script.

## Project Structure

The following is an illustrative structure for the integrated application. Actual directories may differ based on implementation.

```text
Intelligence-AI/
│
├── public/
│   ├── assets/
│   └── favicon/
│
├── src/
│   ├── components/
│   ├── pages/
│   ├── layouts/
│   ├── hooks/
│   ├── services/
│   ├── contexts/
│   ├── styles/
│   └── App.tsx
│
├── server/
│   ├── routes/
│   ├── controllers/
│   ├── services/
│   ├── database/
│   └── middleware/
│
├── .env.example
├── .gitignore
├── package.json
├── tsconfig.json
├── vite.config.ts
└── README.md
```

## Security

Security is an important part of the project.

- Store API keys in environment variables.
- Keep sensitive credentials on the backend.
- Never expose private API keys in frontend code.
- Exclude `.env` files from Git.
- Validate uploaded files before processing.
- Use authenticated access for private documents.
- Apply appropriate database access controls.

## Development Status

Intelligence AI is currently under development.

The project is being developed by integrating concepts and functionalities from four individual AI internship projects.

| Module | Source Project |
|---|---|
| AI Conversations | Nexora AI |
| Prompt Engineering | Prompt Engineering AI-2 |
| Document Intelligence | DocuMind |
| Smart Summarization | Briefly AI |

Integration, testing, and deployment are ongoing. Individual feature availability depends on the current implementation.

## Original Project Repositories

The integrated platform builds upon the learning and development work completed in these projects:

1. **Nexora AI:** https://github.com/shashikumar521/Nexora-AI
2. **Prompt Engineering:** https://github.com/shashikumar521/prompt-engineering-ai2
3. **DocuMind:** https://github.com/shashikumar521/DocuMind
4. **Briefly AI:** https://github.com/shashikumar521/Briefly-AI

## Future Improvements

- Complete integration of all AI modules.
- Improve conversational memory and context management.
- Enhance document retrieval accuracy.
- Improve document processing capabilities.
- Expand summarization and content analysis options.
- Complete application testing.
- Configure production database and document storage.
- Deploy the application using Vercel.
- Improve performance, accessibility, and mobile responsiveness.

## Learning Outcomes

This project demonstrates practical learning and application of:

- Large Language Model integration.
- Generative AI application development.
- Prompt Engineering techniques.
- Retrieval-Augmented Generation.
- Text extraction and document processing.
- Vector embeddings and semantic search.
- PostgreSQL and vector databases.
- Full-stack web development.
- API integration and backend development.

## Author

**Sudarsi Shashi Kumar**

Computer Science and Engineering Student  
Marwadi University

- GitHub: https://github.com/shashikumar521
- LinkedIn: https://www.linkedin.com/in/sudarsi-shashi-kumar/

---

## Acknowledgement

This project is part of my Artificial Intelligence internship learning journey. It represents my practical exploration of Generative AI, Large Language Models, Prompt Engineering, RAG systems, and full-stack AI application development.

---

**Intelligence AI — One Platform. Limitless Intelligence.**
