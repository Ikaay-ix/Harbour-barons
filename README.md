# Harbour Barons: deploy with GitHub Actions

1. Create a free account at https://dash.cloudflare.com/sign-up and verify your email.
2. Open "Workers & Pages" once and choose your free workers.dev subdomain.
3. Copy your Account ID (shown on the Workers & Pages overview).
4. My Profile > API Tokens > Create Token > "Edit Cloudflare Workers" template. Select your account, create, and copy the token.
5. Create a GitHub repository. Unzip this project and push the *contents* of the harbour-barons folder to the main branch:
       git init -b main
       git add .
       git commit -m "Harbour Barons"
       git remote add origin YOUR_REPO_URL
       git push -u origin main
   Make sure the hidden .github folder is included.
6. In the repository: Settings > Secrets and variables > Actions. Add CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID.
7. Actions tab > Deploy > Run workflow. (The first push may fail because the secrets did not exist yet.)
8. The log of the last step shows your address, like https://harbour-barons.YOUR-NAME.workers.dev
9. Open it, press "Create game", and share the link. To try it alone, join from a second browser or a private window.
10. To update: edit, commit and push. Tests run first, then it deploys. A deploy briefly disconnects players; they reconnect.

Running locally is not needed. If you ever want to: install Node 22, then `npm install` and `npm run dev`.

## Free-plan limits (checked December 2026)
- Workers requests: 100,000 per day
- Workers CPU: 10 ms per request
- Durable Object requests: 100,000 per day; duration: 13,000 GB-s per day
- SQLite rows: 5 million read and 100,000 written per day; 5 GB stored in total
Daily limits reset at 00:00 UTC. Over a limit, further operations of that type fail with an error
(the game stops working until the reset); the free plan does not bill you. Workers Paid starts at $5/month.
Latest figures: https://developers.cloudflare.com/durable-objects/platform/pricing/
