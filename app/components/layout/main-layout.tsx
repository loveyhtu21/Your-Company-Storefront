"use client";

import { Header } from "./header";
import { Footer } from "./footer";
import { MobileBottomNav } from "./mobile-bottom-nav";
import { MobileTopBar } from "./mobile-top-bar";

interface MainLayoutProps {
  children: React.ReactNode;
  hideHeader?: boolean;
  hideFooter?: boolean;
  isMobileHeaderHidden?: boolean;
}

export function MainLayout({
  children,
  hideHeader = false,
  hideFooter = false,
  isMobileHeaderHidden = false,
}: MainLayoutProps) {
  return (
    <div className="flex min-h-screen flex-col pb-[calc(5rem+env(safe-area-inset-bottom))] lg:pb-0">
      {!hideHeader && (
        <>
          <MobileTopBar isHidden={isMobileHeaderHidden} />
          <div className="hidden lg:block">
            <Header />
          </div>
        </>
      )}
      <main className="flex-1">{children}</main>
      {!hideFooter && <Footer />}
      <MobileBottomNav />
    </div>
  );
}
