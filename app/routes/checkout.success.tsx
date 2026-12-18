import { Link, useLocation } from "react-router";
import { CheckCircle, ArrowLeft, Package } from "@phosphor-icons/react";
import { Button } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";
import { MainLayout } from "~/components/layout";
import { getBrandName } from "~/lib/seo/brand";

export function meta({ matches }: { matches: any[] }) {
  const brand = getBrandName(matches);
  return [
    { title: `Order Confirmed | ${brand}` },
    { name: "description", content: "Your order has been placed successfully" },
    { name: "robots", content: "noindex, nofollow" },
  ];
}

export default function CheckoutSuccess() {
  const location = useLocation();
  
  // Get orderId from URL query params
  const searchParams = new URLSearchParams(location.search);
  const orderId = searchParams.get("orderId");

  return (
    <MainLayout hideHeader hideFooter>
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-background via-background to-primary/5 p-4">
        {/* Background decoration */}
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_var(--tw-gradient-stops))] from-primary/10 via-transparent to-transparent" />

        <Card className="relative w-full max-w-md border-border bg-card backdrop-blur-md">
          <CardContent className="flex flex-col items-center justify-center py-12">
            {/* Success Icon */}
            <div className="rounded-full bg-green-500/10 p-6 mb-6">
              <CheckCircle className="h-12 w-12 text-green-700 dark:text-green-400" weight="fill" />
            </div>

            {/* Success Message */}
            <h2 className="text-xl font-medium mb-2 text-center">
              Order Placed Successfully!
            </h2>
            <p className="text-muted-foreground text-center mb-6">
              Thank you for your purchase. Your order has been confirmed.
            </p>

            {/* Order Details */}
            {orderId && (
              <div className="w-full p-4 rounded-lg bg-muted border border-border mb-6">
                <div className="flex items-center gap-3">
                  <Package className="h-5 w-5 text-muted-foreground" />
                  <div>
                    <p className="text-sm text-muted-foreground">Order Number</p>
                    <p className="font-semibold">{orderId.slice(0, 8)}</p>
                  </div>
                </div>
              </div>
            )}

            {/* Actions */}
            <div className="flex flex-col gap-3 w-full">
              <Button asChild className="w-full">
                <Link to="/products">
                  Continue Shopping
                </Link>
              </Button>
              
              <Button variant="outline" asChild className="w-full">
                <Link to="/orders">
                  <Package className="mr-2 h-4 w-4" />
                  See Orders
                </Link>
              </Button>
            </div>

            {/* Additional Info */}
            <p className="text-xs text-muted-foreground text-center mt-6">
              A confirmation email has been sent with your order details.
            </p>
          </CardContent>
        </Card>
      </div>
    </MainLayout>
  );
}
