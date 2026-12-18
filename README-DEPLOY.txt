LEARNLIFT SECURE BACKEND DEPLOYMENT

Files:
- index.html: existing LearnLift interface updated to call /api/ai; no provider keys in browser.
- api/ai.js: Vercel serverless function; provider secrets are read only from server environment variables.

IMPORTANT HOSTING CHANGE:
Deploy this project to Vercel (not GitHub Pages). GitHub Pages serves static files only and cannot run the /api/ai serverless function.

Vercel setup:
1. Upload/push index.html and the api/ folder to a GitHub repository (keep api/ai.js at the repository root under api/).
2. Import that repository into Vercel and deploy with the default settings. No build command is required for this plain HTML + Vercel Function project.
3. In Vercel Project Settings -> Environment Variables, add:
   GROQ_API_KEY = your private Groq API key
   GEMINI_API_KEY = your private Gemini API key (optional backup)
   Add them for Production (and Preview if desired), then redeploy.
4. Test Tutor Chat and quiz generation on the Vercel deployment.
5. Keep the GitHub repository free of actual API key values. Never add keys to index.html, README, or commits.

SECURITY NOTES:
- The browser sends prompts to /api/ai; the provider keys stay on the server.
- This sample includes a basic per-function-instance request throttle (12 requests/IP/minute). Serverless instances can scale independently, so this is best-effort only, not a robust global quota. Before broad public promotion, add shared rate limiting (e.g. Redis/Upstash), bot protection, monitoring, and provider spending limits.
- This version does not implement user accounts or per-user quotas. Anyone who discovers the public endpoint may use it within the configured safeguards/provider limits.
- API provider/model availability can change. If a provider reports model-not-found or access errors, update the model identifier in api/ai.js after checking the provider's current model catalogue.
