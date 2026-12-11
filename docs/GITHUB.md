# GitHub connection record

- Repository: https://github.com/kulvirk222-cpu/zingtok-web (branch `main`)
- Local commit prepared: `3ef61e9` "ZingTok: Supabase-only web app with report/block, backend migrations, docs"
- Status: PUSHED. Branch `main` now contains the full project. The earlier 403 was fixed by giving the token
  Contents = Read and write on this repository.

## Pushing again later
1. Use a token with Contents = Read and write on this repository.
2. From the repo folder, pass the token in memory only:
   `git -c http.extraheader="Authorization: Basic $(printf 'x-access-token:%s' "$TOKEN" | base64 -w0)" push`

## Security

- The token was pasted into a chat. Revoke it after use and keep only a short-lived one.
- Never commit tokens. Keep them in a password manager or environment variable, not in files.
