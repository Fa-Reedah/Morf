# Deploying Morf (free tier)

Frontend on Vercel, backend on Render, database on Neon. Each step uses your own accounts, so it has to be done by you.

## 1. Database (Neon)
1. Create a project at neon.tech and copy the connection string.
2. Change the beginning so it reads `postgresql+psycopg://...` (replace `postgresql://`). Keep `?sslmode=require`.
   This is your `DATABASE_URL`.

## 2. Backend (Render)
1. Push this repo to GitHub, then in Render choose New > Blueprint and select the repo. It reads `render.yaml`.
2. Fill the secret values when asked:
   - `DATABASE_URL`: from step 1.
   - `JWT_SECRET`: 32+ random characters. `python -c "import secrets; print(secrets.token_urlsafe(48))"`
   - `ENCRYPTION_KEY`: `python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"`
     Keep it. Losing it makes every stored GitHub token unreadable.
   - `GEMINI_API_KEY`: from Google AI Studio.
   - `CORS_ORIGINS`: your Vercel URL, e.g. `https://morf.vercel.app` (no trailing slash). Set after step 3, then redeploy.
3. The app refuses to start in production with a default or short `JWT_SECRET` or a missing `ENCRYPTION_KEY`. Read the Render log if it fails.
4. Note the service URL, e.g. `https://morf-api.onrender.com`.

## 3. Frontend (Vercel)
1. Import the repo, set Root Directory to `frontend`.
2. Add environment variable `VITE_API_URL` = the Render URL from step 2 (no trailing slash).
3. Deploy. Routes use `#/...`, so no rewrite rules are needed.

## Limits of the free setup
- Render free services sleep after 15 minutes idle. The first request afterwards takes about a minute.
- The Render disk is temporary. Site workspaces live in `/tmp` and are wiped on every restart or redeploy.
  Morf re-clones GitHub-connected sites automatically. Uploaded zip and pasted HTML sites cannot be
  recovered: the user sees a message asking them to upload again. A paid persistent disk fixes this.
- Morf needs `git` on the host. Render's Python runtime should have it, but this has not been verified. If a clone fails with "git not found", switch the service to a Docker runtime.
- Neon free databases scale to zero. The first query after idle is slower.
- The preview uses signed links to the backend, so it works without extra setup.

## Checklist after deploy
1. Open the Vercel URL, sign up, sign in.
2. Connect a GitHub repo and open the editor.
3. Send one AI edit, check Preview, then Reset.
