import { Form, useActionData, useNavigation, Link } from "react-router";
import type { Route } from "./+types/login";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Envelope, ArrowRight, SpinnerGap } from "@phosphor-icons/react";
import { getBrandLogoUrl, getBrandStoreName } from "~/lib/brand";
import { redirect } from "react-router";
import { getBrandName } from "~/lib/seo/brand";
import { restRequest } from "~/lib/rest/client.server";

export function meta({ matches }: Route.MetaArgs) {
  const brand = getBrandName(matches);
  return [
    { title: `Sign In | ${brand}` },
    { name: "description", content: "Sign in to your account" },
    { name: "robots", content: "noindex, nofollow" },
  ];
}

export async function loader({ request }: Route.LoaderArgs) {
  const url = new URL(request.url);
  const redirectTo = url.searchParams.get("redirect") || "/products";

  // Name and logo come from brand.config.ts: this screen renders with no API
  // call, so a store whose API is down can still show its sign-in page.
  return {
    redirectTo,
    account: {
      name: getBrandStoreName(),
      logoUrl: getBrandLogoUrl(),
    },
  };
}

export async function action({ request }: Route.ActionArgs) {
  const url = new URL(request.url);
  const redirectTo = url.searchParams.get("redirect") || "/products";

  const formData = await request.formData();
  const email = formData.get("email") as string;

  if (!email || !email.includes("@")) {
    return { error: "Please enter a valid email address" };
  }

  // Storefront REST API: POST /auth/codes. It answers 202 whether or not the
  // email belongs to a customer, so a known and an unknown email are
  // indistinguishable here too; the verify page shows a neutral "if an account
  // exists, we sent a code" message.
  const result = await restRequest("POST", "/auth/codes", { body: { email: email.trim() } });

  if (result.error) {
    if (result.error.code === "rate_limited") {
      return { error: "Too many attempts. Please wait a few minutes and try again." };
    }
    return { error: "Something went wrong. Please try again." };
  }

  return redirect(`/verify/${encodeURIComponent(email)}?redirect=${encodeURIComponent(redirectTo)}`);
}

export default function Login({ loaderData }: Route.ComponentProps) {
  const { account, redirectTo } = loaderData;
  const actionData = useActionData<typeof action>();
  const navigation = useNavigation();
  const isSubmitting = navigation.state === "submitting";

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-background via-background to-primary/5 p-4">
      {/* Background decoration */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_var(--tw-gradient-stops))] from-primary/10 via-transparent to-transparent" />

      <Card className="relative w-full max-w-md gap-4 border-border bg-card backdrop-blur-md animate-fade-in-up">
        {/* gap-0 so the margins below are the whole story: the header's own
            gap-1.5 stacked onto them and left the card with three different
            rhythm values. Now: 16px above the heading, 4px for the
            title/subtitle pair, and the card's gap-4 to the form. leading-6
            on the subtitle drops the global `p` rule's leading-7, whose half
            leading padded both sides of it. Signup and verify share this
            header — keep the three in step. */}
        <CardHeader className="text-center gap-0">
          {/* Logo */}
          {account?.logoUrl ? (
            <Link to="/" aria-label="Go to homepage">
              <img
                src={account.logoUrl}
                alt={account.name}
                className="h-12 w-auto mx-auto mb-4 object-contain"
              />
            </Link>
          ) : (
            <h2 className="text-primary mb-4 text-2xl font-bold">
              {account.name}
            </h2>
          )}

          <CardTitle className="lg:text-2xl text-xl">Welcome back</CardTitle>
          <p className="text-muted-foreground mt-1 leading-6 mb-2">
            Enter your email to receive a sign-in code
          </p>
        </CardHeader>

        <CardContent>
          <Form method="post" className="space-y-6">
            {/* Error Message */}
            {actionData?.error && (
              <div className="rounded-lg border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive">
                {actionData.error}
              </div>
            )}

            {/* Email Input */}
            <div className="space-y-2">
              <Label htmlFor="email">Email address</Label>
              <div className="relative">
                <Envelope className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="email"
                  name="email"
                  type="email"
                  placeholder="you@example.com"
                  required
                  autoComplete="email"
                  autoFocus
                  className="pl-10 bg-background/50"
                />
              </div>
            </div>

            {/* Submit Button */}
            <Button
              type="submit"
              size="lg"
              className="w-full group"
              disabled={isSubmitting}
            >
              {isSubmitting ? (
                <>
                  <SpinnerGap className="mr-2 h-4 w-4 animate-spin" />
                  Sending code...
                </>
              ) : (
                <>
                  Continue
                  <ArrowRight className="ml-2 h-4 w-4 transition-transform group-hover:translate-x-1" />
                </>
              )}
            </Button>
          </Form>

          {/* Sign Up Link */}
          <div className="mt-4 text-center text-sm">
            <span className="text-muted-foreground">
              Don't have an account?{" "}
            </span>
            <Link
              to={`/signup?redirect=${encodeURIComponent(redirectTo)}`}
              className="font-medium text-foreground hover:underline"
            >
              Create one
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
