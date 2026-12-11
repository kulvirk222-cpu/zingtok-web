# GitHub connection record

- Repository: https://github.com/kulvirk222-cpu/zingtok-web (branch `main`)
- Local commit prepared: `3ef61e9` "ZingTok: Supabase-only web app with report/block, backend migrations, docs"
- Status: NOT YET PUSHED. The token supplied on this date could read the repo but got HTTP 403 on push.
  Cause: the token lacks "Contents: Read and write" on this repository.

## To finish the push
1. GitHub > Settings > Developer settings > Fine-grained tokens: edit the token, or make a new one, with
   Repository access = `zingtok-web` and Repository permissions > Contents = Read and write.
2. Run from the repo folder (token is passed in memory, never saved):
   `git -c http.extraheader="Authorization: Basic $(printf 'x-access-token:%s' "$TOKEN" | base64 -w0)" push -u origin main`

## Security
- The token was pasted into a chat. Revoke it after use and keep only a short-lived one.
- Never commit tokens. Keep them in a password manager or environment variable, not in files.
