# Setting up reCAPTCHA

> Protect the storefront's sign-up form with Google reCAPTCHA: create the keys in Google's console, set two environment variables, check it works.

The storefront uses **reCAPTCHA v2, the "I'm not a robot" checkbox**, on the sign-up page. A shopper ticks the box, Google answers with a token, and the storefront's server checks that token with Google before it creates the account. Keys made for any other reCAPTCHA type (v3, invisible) do not work with it.

---

## What you need

- A Google account. The keys belong to it, so use a shared company account rather than a personal one.
- Every domain the storefront is served from, for example `shop.example.com`, plus `localhost` if you test locally.

## 1. Open the reCAPTCHA console

Go to [google.com/recaptcha/admin/create](https://www.google.com/recaptcha/admin/create) and sign in. If you already have sites there, the **+** at the top opens the same form.

![The reCAPTCHA console's Register a new site form](images/recaptcha/recaptcha-01-register.png)

## 2. Fill in the form

| Field | What to enter |
|---|---|
| **Label** | A name you will recognise later, for example `Acme storefront`. Only you see it. |
| **reCAPTCHA type** | **Challenge (v2)**, then **"I'm not a robot" Checkbox** (the console says **tickbox** when your Google account uses UK English). Not Score based (v3), and not Invisible. |
| **Domains** | One per line, without `https://`, a path or a port: `shop.example.com`. Add `localhost` for local testing, and the preview or Workers address if you test there. A subdomain is covered by its parent, so `example.com` also covers `shop.example.com`. |
| **Google Cloud Platform** | Pick a project or let Google create one. Nothing else in the storefront uses it. |

![reCAPTCHA type set to Challenge (v2), "I'm not a robot" tickbox, with the domains filled in](images/recaptcha/recaptcha-02-type-and-domains.png)

Tick **I agree to the Google Cloud Terms of Service** (Submit stays greyed out until you do; leave the nonprofit box unticked unless it applies), then click **Submit**.

## 3. Copy the two keys

Google shows two keys. Copy both now: you can find them again later under the site's **Settings → reCAPTCHA keys**.

| Key | Goes in | Who sees it |
|---|---|---|
| **Site key** | `VITE_GOOGLE_RECAPTCHA_SITE_KEY` | Public. It is built into the page and shoppers' browsers send it to Google. |
| **Secret key** | `GOOGLE_RECAPTCHA_SECRET_KEY` | **Server side only.** Never put it in a `VITE_` variable, in the page, or in the repository. |

![The site key and secret key shown after submitting, both blurred here](images/recaptcha/recaptcha-03-keys.png)

## 4. Set the environment

```bash
VITE_GOOGLE_RECAPTCHA_SITE_KEY=6Lc...your-site-key
GOOGLE_RECAPTCHA_SECRET_KEY=6Lc...your-secret-key
```

- **Locally:** in the storefront's `.env`, then restart `pnpm dev`.
- **Deployed:** the secret key is a runtime secret (Cloudflare: `wrangler secret put GOOGLE_RECAPTCHA_SECRET_KEY` or the dashboard; Vercel: Environment Variables). The site key is a **build** variable, because `VITE_` values are built into the page: set it where the build runs, then redeploy.

Set both, or neither:

| Site key | Secret key | What happens on sign-up |
|---|---|---|
| set | set | The checkbox shows and every sign-up is checked with Google. |
| not set | not set | No checkbox and no check. Fine for local development, not for production. |
| not set | set | **Every sign-up fails**: no checkbox means no token, and the server refuses a sign-up without one. |
| set | not set | The checkbox shows, but the server skips the check and logs `GOOGLE_RECAPTCHA_SECRET_KEY is not set`. Bots get through. |

## 5. Check it works

1. Open the storefront's **Sign up** page. The "I'm not a robot" box appears above the button.
2. Submit without ticking it: the page asks you to complete the reCAPTCHA.
3. Tick it and submit: the account is created.

![The storefront's sign-up page with the "I'm not a robot" checkbox](images/recaptcha/recaptcha-04-signup.png)

If the box shows **"ERROR for site owner: Invalid domain for site key"**, the address you are on is not in the domains list from step 2. Add it in the console under **Settings**. It takes effect within a few minutes.

## Troubleshooting

| What you see | Why | Fix |
|---|---|---|
| No checkbox on the sign-up page | `VITE_GOOGLE_RECAPTCHA_SITE_KEY` was not set when the page was built | Set it, then rebuild or restart `pnpm dev` |
| "Invalid site key" in the box | The site key is mistyped, was deleted in the console, or is one of Google's old public test keys, which it no longer accepts | Copy the site key again from the console |
| "Invalid domain for site key" in the box | The current host is not on the key's domain list | Add the domain in the console |
| "Invalid key type" in the box | The key is v3 or invisible | Create a new **v2 "I'm not a robot" Checkbox** key |
| Sign-up says "reCAPTCHA verification failed" | The secret key does not belong to the same site as the site key, or it was mistyped | Copy both keys from the same site in the console again |
| Every sign-up fails and no checkbox shows | Secret key set, site key not set | Set the site key, or remove both |

## Before going live

- [ ] The key type is **Challenge (v2), "I'm not a robot" Checkbox**
- [ ] The production domain is on the key's domain list
- [ ] Both variables are set in production, the site key at build time
- [ ] The secret key appears nowhere in the repository or the page source
- [ ] A test sign-up on the production address succeeds with the box ticked, and fails without it
