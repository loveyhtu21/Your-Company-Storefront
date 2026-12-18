import { Form, useActionData, useNavigation, Link, useSubmit } from "react-router";
import type { Route } from "./+types/signup";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import {
  User,
  Envelope,
  Phone,
  Buildings,
  ArrowRight,
  SpinnerGap,
} from "@phosphor-icons/react";
import { getBrandLogoUrl, getBrandStoreName } from "~/lib/brand";
import { redirect } from "react-router";
import { useState, useEffect, useRef, useCallback, lazy, Suspense } from "react";
import { useTheme } from "next-themes";
import {
  renderRecaptcha,
  getRecaptchaResponse,
  resetRecaptcha,
  isRecaptchaEnabled,
} from "~/lib/recaptcha";
import { verifyRecaptcha } from "~/lib/recaptcha.server";
import { getBrandName } from "~/lib/seo/brand";
import { restRequest, toApiErrorInfo } from "~/lib/rest/client.server";

const PhoneInput = lazy(() =>
  import("react-phone-input-2").then((mod) => ({
    default: mod.default,
  }))
);

export function meta({ matches }: Route.MetaArgs) {
  const brand = getBrandName(matches);
  return [
    { title: `Create Account | ${brand}` },
    { name: "description", content: "Create a new account" },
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
  const firstName = formData.get("firstName") as string;
  const lastName = formData.get("lastName") as string;
  const email = formData.get("email") as string;
  const phone = formData.get("phone") as string;
  const businessName = formData.get("businessName") as string;
  const recaptchaToken = formData.get("recaptchaToken") as string;

  // Verify reCAPTCHA token before processing the form
  const recaptchaResult = await verifyRecaptcha(recaptchaToken);
  if (!recaptchaResult.success) {
    return { error: recaptchaResult.error || "reCAPTCHA verification failed. Please try again." };
  }

  // Validation
  if (!firstName?.trim()) {
    return { error: "First name is required" };
  }
  if (!lastName?.trim()) {
    return { error: "Last name is required" };
  }
  if (!email?.includes("@")) {
    return { error: "Please enter a valid email address" };
  }
  // Phone validation - optional but must be valid if provided
  if (phone && phone.trim() && phone.replace(/\D/g, "").length < 10) {
    return { error: "Invalid phone number. Please enter at least 10 digits" };
  }

  // Storefront REST API: POST /auth/registrations. It creates the customer
  // (and the company, with a business name) and emails the sign-in code, so no
  // separate "send code" request is needed.
  const result = await restRequest<unknown>("POST", "/auth/registrations", {
    body: {
      first_name: firstName.trim(),
      last_name: lastName.trim(),
      email: email.trim(),
      phone: phone?.trim() ? `+${phone.trim().replace(/^\+/, "")}` : null,
      business_name: businessName?.trim() || null,
    },
  });

  if (result.error) {
    if (result.error.code === "rate_limited") {
      return { error: "Too many sign-up attempts. Please wait a minute and try again." };
    }
    // 422 validation_failed carries the reason, e.g. "Email has already been taken".
    return { error: result.error.message, apiError: toApiErrorInfo(result.error, "POST /auth/registrations") };
  }

  // Anything but an error means the request was accepted and the sign-in code
  // is on its way, so the next screen is always code entry. The success body
  // differs by API version: it carries the new customer, or only
  // `{ status: "accepted" }` where registration deliberately does not reveal
  // whether the email was already taken. The verify screen needs just the
  // email, so neither shape is read here.
  return redirect(`/verify/${encodeURIComponent(email.trim())}?redirect=${encodeURIComponent(redirectTo)}`);
}

export default function Signup({ loaderData }: Route.ComponentProps) {
  const { account, redirectTo } = loaderData;
  const actionData = useActionData<typeof action>();
  const navigation = useNavigation();
  const submit = useSubmit();
  const isSubmitting = navigation.state === "submitting";
  const [phone, setPhone] = useState("");
  const [phoneError, setPhoneError] = useState("");
  const [isClient, setIsClient] = useState(false);
  const [recaptchaError, setRecaptchaError] = useState("");
  const formRef = useRef<HTMLFormElement>(null);
  const recaptchaRef = useRef<HTMLDivElement>(null);
  const widgetIdRef = useRef<number | null>(null);

  // Use next-themes to get the current theme (consistent with the rest of the app)
  const { resolvedTheme } = useTheme();
  const theme: "light" | "dark" = resolvedTheme === "light" ? "light" : "dark";

  useEffect(() => {
    import("react-phone-input-2/lib/style.css");
    setIsClient(true);
  }, []);

  // Render the reCAPTCHA v2 checkbox widget once the client is ready
  // Re-renders when theme changes
  useEffect(() => {
    if (!isClient || !isRecaptchaEnabled() || !recaptchaRef.current) return;

    // Clear any existing widget to allow re-render with new theme
    if (widgetIdRef.current !== null) {
      resetRecaptcha(widgetIdRef.current);
      widgetIdRef.current = null;
      // Clear the container to remove old iframe
      recaptchaRef.current.innerHTML = "";
    }

    let cancelled = false;

    renderRecaptcha(recaptchaRef.current, {
      theme,
    })
      .then((id) => {
        if (!cancelled) widgetIdRef.current = id;
      })
      .catch((err) => {
        if (!cancelled) console.error("[Signup] Failed to render reCAPTCHA:", err);
      });

    return () => {
      cancelled = true;
    };
  }, [isClient, theme]);

  // Reset the widget after a failed submission so the user can retry
  useEffect(() => {
    if (actionData?.error && widgetIdRef.current !== null) {
      resetRecaptcha(widgetIdRef.current);
    }
  }, [actionData]);

  const handleSubmit = useCallback(
    (e: React.FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      setRecaptchaError("");

      // Validate phone number before submitting
      if (phone && phone.replace(/\D/g, "").length > 0 && phone.replace(/\D/g, "").length < 10) {
        setPhoneError("Invalid phone number. Please enter at least 10 digits");
        return;
      }

      // If reCAPTCHA is enabled, require the user to solve it first
      const token = isRecaptchaEnabled()
        ? getRecaptchaResponse(widgetIdRef.current ?? undefined)
        : "";

      if (isRecaptchaEnabled() && !token) {
        setRecaptchaError("Please complete the reCAPTCHA verification.");
        return;
      }

      const form = e.currentTarget;
      const formData = new FormData(form);
      if (token) {
        formData.set("recaptchaToken", token);
      }

      submit(formData, { method: "post" });
    },
    [submit, phone]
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
            <Link to="/" aria-label="Go to homepage">
              <img
                src={account.logoUrl}
                alt={account.name}
                className="h-12 w-auto mx-auto mb-4 object-contain"
              />
            </Link>
          ) : (
            <h2 className="text-primary mb-4">
              {account.name}
            </h2>
          )}

          <CardTitle className="lg:text-2xl text-xl">Create an account</CardTitle>
          <p className="text-muted-foreground mt-1 leading-6 mb-2">
            Join us to access exclusive pricing
          </p>
        </CardHeader>

        <CardContent>
          <Form method="post" className="space-y-4" onSubmit={handleSubmit} ref={formRef}>
            {/* Error Message */}
            {(recaptchaError || actionData?.error) && (
              <div className="rounded-lg border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive">
                {recaptchaError || actionData?.error}
              </div>
            )}

            {/* Name Fields */}
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="firstName">First name</Label>
                <div className="relative">
                  <User className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="firstName"
                    name="firstName"
                    type="text"
                    placeholder="John"
                    required
                    autoComplete="given-name"
                    autoFocus
                    className="pl-10 bg-background/50"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="lastName">Last name</Label>
                <Input
                  id="lastName"
                  name="lastName"
                  type="text"
                  placeholder="Doe"
                  required
                  autoComplete="family-name"
                  className="bg-background/50"
                />
              </div>
            </div>

            {/* Email */}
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
                  className="pl-10 bg-background/50"
                />
              </div>
            </div>

            {/* Phone */}
            <div className="space-y-2">
              <Label htmlFor="phone">
                Phone number <span className="text-muted-foreground text-xs">(optional)</span>
              </Label>
              <div className="relative phone-input-wrapper">
                <input type="hidden" name="phone" value={phone} />
                {isClient ? (
                  <Suspense
                    fallback={
                      <Input
                        placeholder="Phone number"
                        className="bg-background/50"
                        disabled
                      />
                    }
                  >
                    <PhoneInput
                      country={"us"}
                      value={phone}
                      onChange={(value: string) => {
                        setPhone(value);
                        // Validate phone number on change
                        if (value && value.replace(/\D/g, "").length > 0 && value.replace(/\D/g, "").length < 10) {
                          setPhoneError("Invalid phone number");
                        } else {
                          setPhoneError("");
                        }
                      }}
                      inputProps={{
                        id: "phone",
                        autoComplete: "tel",
                      }}
                      containerClass="phone-input-container"
                      inputClass="phone-input-field"
                      buttonClass="phone-input-button"
                      dropdownClass="phone-input-dropdown"
                    />
                  </Suspense>
                ) : (
                  <Input
                    placeholder="Phone number"
                    className="bg-background/50"
                    disabled
                  />
                )}
                {phoneError && (
                  <p className="text-xs text-destructive mt-1">{phoneError}</p>
                )}
              </div>
            </div>

            {/* Business Name */}
            <div className="space-y-2">
              <Label htmlFor="businessName">
                Business name <span className="text-muted-foreground text-xs">(optional)</span>
              </Label>
              <div className="relative">
                <Buildings className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="businessName"
                  name="businessName"
                  type="text"
                  placeholder="Acme Corporation"
                  autoComplete="organization"
                  className="pl-10 bg-background/50"
                />
              </div>
              {/* mt-0 + leading-5: this <p> is not the first child of the
                  space-y-2, so app.css gives it a 24px top margin, and
                  Tailwind v4 compiles space-y-* inside :where() (zero
                  specificity) so the intended 8px loses. leading-7 on 12px
                  text also boxed it at 28px tall. */}
              <p className="mt-0 text-xs leading-5 text-muted-foreground">
                Enter your business name to create a company account
              </p>
            </div>

            {/* reCAPTCHA v2 checkbox widget */}
            {isRecaptchaEnabled() && (
              <div className="flex justify-center">
                <div ref={recaptchaRef} />
              </div>
            )}

            {/* Submit Button */}
            <Button
              type="submit"
              size="lg"
              className="w-full group"
              disabled={isSubmitting || !!phoneError}
            >
              {isSubmitting ? (
                <>
                  <SpinnerGap className="mr-2 h-4 w-4 animate-spin" />
                  Creating account...
                </>
              ) : (
                <>
                  Create Account
                  <ArrowRight className="ml-2 h-4 w-4 transition-transform group-hover:translate-x-1" />
                </>
              )}
            </Button>
          </Form>

          {/* Sign In Link */}
          <div className="mt-4 text-center text-sm">
            <span className="text-muted-foreground">
              Already have an account?{" "}
            </span>
            <Link
              to={`/login?redirect=${encodeURIComponent(redirectTo)}`}
              className="font-medium text-foreground hover:underline"
            >
              Sign in
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
