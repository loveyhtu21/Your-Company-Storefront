# Security

## Reporting a vulnerability

Do not open a public issue for a security problem.

Use GitHub's private reporting instead: go to the **Security** tab of this repository and choose **Report a vulnerability**. That opens a report only the maintainers can see.

Tell us what you found, how to reproduce it, and what an attacker could do with it. You will get an acknowledgement, and an update once the problem is understood.

Please give us a reasonable chance to fix it before telling anyone else.

## What this repository is

This is a front end only. It holds no business logic and no customer data of its own. It reads and writes everything through the Storefront REST API using a signed request.

A problem in this code is most likely one of these:

- Something that leaks the signing secret or a session to the browser
- Something that lets one shopper see or change another shopper's cart, order, or account
- Cross-site scripting through product, store, or address content coming back from the API

A problem in the API itself, or in the backoffice, is not in this repository. Report it to the same address and say so.

## If you run a fork

The things that most often go wrong in a deployment, rather than in the code:

- **`SKUTALLY_API_SECRET_KEY` is server side only.** It signs every request. It must never be sent to the browser, and never given a `VITE_` prefix, because that publishes it
- **Give every deployment its own storefront key and secret.** Create one storefront per deployment in the backoffice, so a leak is limited to a single site
- **`SESSION_SECRET` must be a real secret**, at least 32 characters, different per deployment, and not the value from `.env.example`
- **Never commit a filled-in `.env`.** Only `.env.example`, with placeholders
- **If a secret leaks, use Regenerate keys** in the backoffice. The old pair stops working at once

Only `VITE_`-prefixed variables are safe to expose, and those are publishable keys, not secrets.
