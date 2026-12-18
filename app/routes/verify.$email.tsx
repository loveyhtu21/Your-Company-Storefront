import { Form, useActionData, useNavigation, Link, useLoaderData } from "react-router";
import type { Route } from "./+types/verify.$email";
import { Button } from "~/components/ui/button";
import { Label } from "~/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { ArrowLeft, ArrowRight, SpinnerGap } from "@phosphor-icons/react";
import { getBrandLogoUrl, getBrandStoreName } from "~/lib/brand";
import { redirect } from "react-router";
import { createSession } from "~/lib/session.server";
import { useRef, useState, useCallback, useEffect } from "react";
import { useAuthStore } from "~/lib/stores";
import { cn } from "~/lib/utils";
import { getBrandName } from "~/lib/seo/brand";
import { restRequest, toApiErrorInfo } from "~/lib/rest/client.server";
import { sessionDataFrom } from "~/lib/rest/shopper.server";
import type { RestSession } from "~/lib/rest/types";

export function meta({ matches }: Route.MetaArgs) {
  const brand = getBrandName(matches);
  return [
    { title: `Verify Code | ${brand}` },
    { name: "description", content: "Enter your verification code" },
    { name: "robots", content: "noindex, nofollow" },
  ];
}

export async function loader({ params, request }: Route.LoaderArgs) {
  const url = new URL(request.url);
  const redirectTo = url.searchParams.get("redirect") || "/products";

  // Name and logo come from brand.config.ts: this screen renders with no API
  // call, so a store whose API is down can still show its sign-in page.
  return {
    email: decodeURIComponent(params.email),
    redirectTo,
    account: {
      name: getBrandStoreName(),
      logoUrl: getBrandLogoUrl(),
    },
  };
}

export async function action({ request, params }: Route.ActionArgs) {
  const formData = await request.formData();
  const intent = formData.get("intent");
  const email = decodeURIComponent(params.email);
  const url = new URL(request.url);
  const redirectTo = url.searchParams.get("redirect") || "/products";

  // Resend code: Storefront REST API, POST /auth/codes. It answers 202
  // whether or not the email is a customer, so the message stays neutral.
  if (intent === "resend") {
    const result = await restRequest("POST", "/auth/codes", { body: { email } });

    if (result.error) {
      if (result.error.code === "rate_limited") {
        return { error: "Too many codes requested. Please wait a few minutes and try again." };
      }
      return { error: "Something went wrong. Please try again." };
    }

    return { success: "If an account exists for this email, a new code has been sent." };
  }

  // Verify code
  const code = formData.get("code") as string;

  if (!code || code.length !== 6) {
    return { error: "Please enter a 6-digit code" };
  }

  // Sign in: Storefront REST API, POST /auth/sessions.
  const result = await restRequest<RestSession>("POST", "/auth/sessions", { body: { email, code } });

  if (result.error) {
    if (result.error.code === "rate_limited") {
      return { error: "Too many attempts. Please wait a few minutes and try again." };
    }
    if (result.error.status === 401 || result.error.status === 422) {
      // Wrong code and unknown email answer the same; so does this message.
      return { error: "Invalid or expired code. Please try again." };
    }
    return { error: "Something went wrong. Please try again.", apiError: toApiErrorInfo(result.error, "POST /auth/sessions") };
  }

  const signInData = result.data;

  if (signInData?.access_token && signInData?.customer) {
    // Session cookie: the REST tokens. On sign-in, originalUserId =
    // customer.id and activeContactId = null (personal account).
    const sessionCookie = await createSession(
      sessionDataFrom(signInData, { originalUserId: signInData.customer.id, activeContactId: null })
    );

    // Return user data for client-side store sync
    return redirect(redirectTo, {
      headers: {
        "Set-Cookie": sessionCookie,
      },
    });
  }

  return { error: "Invalid verification code" };
}

const CODE_LENGTH = 6;

export default function VerifyEmail({ loaderData }: Route.ComponentProps) {
  const { email, account, redirectTo } = loaderData;
  const actionData = useActionData<typeof action>();
  const navigation = useNavigation();
  const isSubmitting = navigation.state === "submitting";
  const isLoading = navigation.state === "loading";
  const isProcessing = isSubmitting || isLoading;

  const [digits, setDigits] = useState<string[]>(Array(CODE_LENGTH).fill(""));
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    if (!isProcessing) {
      if (progress > 0) {
        setProgress(100);
        const reset = setTimeout(() => setProgress(0), 300);
        return () => clearTimeout(reset);
      }
      return;
    }

    if (isLoading) {
      setProgress(95);
      return;
    }

    setProgress(10);
    const timers = [
      setTimeout(() => setProgress(25), 200),
      setTimeout(() => setProgress(45), 600),
      setTimeout(() => setProgress(60), 1200),
      setTimeout(() => setProgress(75), 2000),
      setTimeout(() => setProgress(85), 3500),
      setTimeout(() => setProgress(90), 5000),
    ];

    return () => timers.forEach(clearTimeout);
  }, [isSubmitting, isLoading]);

  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);

  const code = digits.join("");

  const focusInput = useCallback((index: number) => {
    inputRefs.current[index]?.focus();
  }, []);

  const handleChange = useCallback(
    (index: number, value: string) => {
      // Only accept digits
      const cleaned = value.replace(/\D/g, "");

      // Multi-character input (e.g. browser autofill for one-time-code)
      if (cleaned.length > 1) {
        const next = Array(CODE_LENGTH).fill("");
        for (let i = 0; i < Math.min(cleaned.length, CODE_LENGTH); i++) {
          next[i] = cleaned[i];
        }
        setDigits(next);
        focusInput(Math.min(cleaned.length, CODE_LENGTH - 1));
        return;
      }

      // Single digit input
      setDigits((prev) => {
        const next = [...prev];
        next[index] = cleaned;
        return next;
      });
      if (cleaned && index < CODE_LENGTH - 1) {
        focusInput(index + 1);
      }
    },
    [focusInput],
  );

  const handleKeyDown = useCallback(
    (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === "Backspace") {
        if (!digits[index] && index > 0) {
          focusInput(index - 1);
          setDigits((prev) => {
            const next = [...prev];
            next[index - 1] = "";
            return next;
          });
        } else {
          setDigits((prev) => {
            const next = [...prev];
            next[index] = "";
            return next;
          });
        }
      } else if (e.key === "ArrowLeft" && index > 0) {
        focusInput(index - 1);
      } else if (e.key === "ArrowRight" && index < CODE_LENGTH - 1) {
        focusInput(index + 1);
      }
    },
    [digits, focusInput],
  );

  const handlePaste = useCallback(
    (e: React.ClipboardEvent) => {
      e.preventDefault();
      const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, CODE_LENGTH);
      if (!pasted) return;
      const next = Array(CODE_LENGTH).fill("");
      for (let i = 0; i < pasted.length; i++) next[i] = pasted[i];
      setDigits(next);
      focusInput(Math.min(pasted.length, CODE_LENGTH - 1));
    },
    [focusInput],
  );

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-background via-background to-primary/5 p-4">
      {/* Background decoration */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_var(--tw-gradient-stops))] from-primary/10 via-transparent to-transparent" />

      <Card className="relative w-full max-w-md gap-4 border-border bg-card backdrop-blur-md animate-fade-in-up">
        {/* gap-0 + mb-4/mt-1: the login card's header rhythm (16px above the
            heading, 4px for the title/subtitle pair) — see login.tsx; keep the
            three auth pages in step. */}
        <CardHeader className="text-center gap-0">
          {/* Logo */}
          {account?.logoUrl ? (
            <img
              src={account.logoUrl}
              alt={account.name}
              className="h-12 w-auto mx-auto mb-4 object-contain"
            />
          ) : (
            <h2 className="text-primary mb-4">
              {account.name}
            </h2>
          )}

          <CardTitle className="text-2xl">Check your email</CardTitle>
          <p className="text-muted-foreground mt-1 leading-6">
            If an account exists for{" "}
            <span className="font-medium text-foreground">{email}</span>, we've
            sent a 6-digit code. Enter it below to sign in.
          </p>
        </CardHeader>

        <CardContent>
          <Form method="post" className="space-y-6">
            {/* Success Message */}
            {actionData?.success && (
              <div className="rounded-lg border border-primary/50 bg-primary/10 p-3 text-sm text-primary">
                {actionData.success}
              </div>
            )}

            {/* Error Message */}
            {actionData?.error && (
              <div className="rounded-lg border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive">
                {actionData.error}
              </div>
            )}

            {/* Code Input — individual digit boxes */}
            <div className="space-y-2">
              <Label id="verification-code-label">Verification code</Label>
              <input type="hidden" name="code" value={code} readOnly />
              <div
                className="flex justify-center gap-2"
                onPaste={handlePaste}
                role="group"
                aria-labelledby="verification-code-label"
              >
                {digits.map((digit, i) => (
                  <input
                    key={i}
                    ref={(el) => { inputRefs.current[i] = el; }}
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={1}
                    aria-label={`Digit ${i + 1} of ${digits.length}`}
                    autoFocus={i === 0}
                    autoComplete={i === 0 ? "one-time-code" : "off"}
                    value={digit}
                    onChange={(e) => handleChange(i, e.target.value)}
                    onKeyDown={(e) => handleKeyDown(i, e)}
                    className={cn(
                      "h-14 w-12 rounded-lg border border-input bg-background/50 text-center text-2xl font-mono shadow-xs",
                      "outline-none transition-all",
                      "focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]",
                    )}
                  />
                ))}
              </div>
            </div>

            {/* Submit Button */}
            <div className="space-y-3">
              <Button
                type="submit"
                size="lg"
                className="w-full group"
                disabled={isProcessing}
              >
                {isProcessing ? (
                  <>
                    <SpinnerGap className="mr-2 h-4 w-4 animate-spin" />
                    Verifying...
                  </>
                ) : (
                  <>
                    Sign In
                    <ArrowRight className="ml-2 h-4 w-4 transition-transform group-hover:translate-x-1" />
                  </>
                )}
              </Button>

              {/* Progress Bar */}
              {isProcessing && (
                <div className="w-full rounded-full bg-muted h-2 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-primary transition-all duration-500 ease-out"
                    style={{ width: `${progress}%` }}
                  />
                </div>
              )}
            </div>
          </Form>

          {/* Resend Code */}
          <Form method="post" className="mt-4">
            <input type="hidden" name="intent" value="resend" />
            <Button
              type="submit"
              variant="ghost"
              size="sm"
              className="w-full"
              disabled={isProcessing}
            >
              Didn't receive a code? Resend
            </Button>
          </Form>

          {/* Back to Login */}
          <div className="mt-6 text-center">
            <Link
              to={`/login?redirect=${encodeURIComponent(redirectTo)}`}
              className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
            >
              <ArrowLeft className="h-4 w-4" />
              Use a different email
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
