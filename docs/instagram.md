# Posting to Instagram (optional)

You only need this for `posting.mode` `approve` or `autopost`. In `queue` mode you download each reel from the
tracker and post it yourself, with the trending sound you want.

Reel Autopilot posts through Meta's official Instagram Graph API, with a direct (resumable) upload, so your video
never needs a public URL.

1. Make your Instagram account a **Professional** account (Creator or Business).
2. Create an app at developers.facebook.com and add **Instagram** (Instagram API with Instagram Login). Give it the
   `instagram_business_basic` and `instagram_business_content_publish` permissions.
3. Generate a long-lived access token for your account and note your Instagram user ID.
4. Put both in your **workspace** `.env` (never in the settings file, never in git):

   ```
   IG_USER_ID=1784...
   IG_ACCESS_TOKEN=IG...
   ```

   A Facebook Login Page token (starts with `EA`) works too; Reel Autopilot picks the right API host from the token.
5. `reelauto post <id>` without `--live` is a dry run: it shows what would happen and sends nothing.

Notes:

- Reels posted through the API can't use Instagram's licensed music. Reel Autopilot never adds music anyway (only
  its own voice-over and two CC0 sound effects). For a trending sound, post by hand from the app.
- Long-lived tokens expire after about 60 days. A failed post is written to `failures.log` in your workspace.
- Instagram caps how many posts an account can publish through the API in 24 hours; see Meta's content publishing docs for the current number.
