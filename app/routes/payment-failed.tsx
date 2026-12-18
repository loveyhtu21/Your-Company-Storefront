import { Link } from "react-router";
import type { Route } from "./+types/payment-failed";
import { XCircle, ArrowLeft, CreditCard } from "@phosphor-icons/react";
import { Button } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";
import { MainLayout } from "~/components/layout";
import { getBrandName } from "~/lib/seo/brand";

export function meta({ matches }: Route.MetaArgs) {
  const brand = getBrandName(matches);
  return [
    { title: `Payment Failed | ${brand}` },
    { name: "description", content: "There was an issue processing your payment" },
    { name: "robots", content: "noindex, nofollow" },
  ];
}

export async function loader() {
  return {};
}

export default function PaymentFailed() {
  return (
    <MainLayout hideHeader hideFooter>
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-background via-background to-destructive/5 p-4">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_var(--tw-gradient-stops))] from-destructive/10 via-transparent to-transparent" />

        <Card className="relative w-full max-w-xl border-border bg-card backdrop-blur-md">
          <CardContent className="flex flex-col items-center justify-center py-12 px-6">
            <div className="rounded-full bg-destructive/10 p-6 mb-6">
              <XCircle className="h-12 w-12 text-destructive" weight="fill" />
            </div>

            <h1 className="text-2xl font-semibold mb-2 text-center">
              Payment Failed
            </h1>
            <p className="text-muted-foreground text-center mb-2">
              We&apos;re sorry, but there was an issue processing your payment.
            </p>
            <p className="text-sm text-muted-foreground text-center mb-8 whitespace-nowrap">
              No charges have been made to your account. Please try again or contact support.
            </p>

            <div className="flex flex-col gap-3 w-full">
              <Button asChild className="w-full">
                <Link to="/checkout">
                  <CreditCard className="mr-2 h-4 w-4" />
                  Try Again
                </Link>
              </Button>
              
              <Button variant="outline" asChild className="w-full">
                <Link to="/cart">
                  <ArrowLeft className="mr-2 h-4 w-4" />
                  Return to Cart
                </Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </MainLayout>
  );
}
