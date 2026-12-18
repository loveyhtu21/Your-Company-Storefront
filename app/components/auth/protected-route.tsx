"use client";

import { useEffect } from "react";
import { useNavigate, useLocation } from "react-router";
import { useAuth } from "~/components/providers";
import { SpinnerGap } from "@phosphor-icons/react";

interface ProtectedRouteProps {
  children: React.ReactNode;
  fallback?: React.ReactNode;
}

/**
 * Client-side route protection
 * For server-side protection, use requireAuth() in loaders
 */
export function ProtectedRoute({ children, fallback }: ProtectedRouteProps) {
  const { isAuthenticated, isLoading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      const redirectTo = encodeURIComponent(location.pathname + location.search);
      navigate(`/login?redirect=${redirectTo}`);
    }
  }, [isAuthenticated, isLoading, navigate, location]);

  if (isLoading) {
    return (
      fallback || (
        <div className="flex min-h-screen items-center justify-center">
          <SpinnerGap className="h-8 w-8 animate-spin text-primary" />
        </div>
      )
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <SpinnerGap className="h-8 w-8 animate-spin text-primary" />
        <span className="ml-3 text-muted-foreground">Redirecting to login...</span>
      </div>
    );
  }

  return <>{children}</>;
}
