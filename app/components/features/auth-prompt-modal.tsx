import { Link } from "react-router";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { Button } from "~/components/ui/button";
import { SignIn, UserPlus, MapPin } from "@phosphor-icons/react";

interface AuthPromptModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Title for the modal */
  title?: string;
  /** Description explaining why sign in is needed */
  description?: string;
  /** URL to redirect to after successful login/signup */
  redirectTo?: string;
}

/**
 * Modal prompting unauthenticated users to sign in or create an account
 * Used when a feature requires authentication (e.g., adding shipping address)
 */
export function AuthPromptModal({
  isOpen,
  onClose,
  title = "Sign in to continue",
  description = "Create an account or sign in to add a shipping address and enjoy faster checkout.",
  redirectTo = "/products",
}: AuthPromptModalProps) {
  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      {/* sm: prefix required — a bare max-w-* is tailwind-merged over
          DialogContent's max-w-[calc(100%-2rem)] and costs the mobile gutter. */}
      <DialogContent className="sm:max-w-md p-4 lg:p-6">
        <DialogHeader className="text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-primary/10">
            <MapPin className="h-8 w-8 text-primary" weight="fill" />
          </div>
          <DialogTitle className="font-display text-xl">{title}</DialogTitle>
          <DialogDescription className="mt-0 text-base">
            {description}
          </DialogDescription>
        </DialogHeader>

        <div className="mt-2 space-y-3">
          <Button asChild className="w-full" size="lg">
            <Link to={`/login?redirect=${encodeURIComponent(redirectTo)}`} onClick={onClose}>
              <SignIn className="mr-2 h-5 w-5" />
              Sign In
            </Link>
          </Button>

          <Button asChild variant="outline" className="w-full" size="lg">
            <Link to={`/signup?redirect=${encodeURIComponent(redirectTo)}`} onClick={onClose}>
              <UserPlus className="mr-2 h-5 w-5" />
              Create Account
            </Link>
          </Button>
        </div>

        <p className="mt-2 text-center text-sm text-muted-foreground">
          Creating an account lets you save addresses, track orders, and checkout faster.
        </p>
      </DialogContent>
    </Dialog>
  );
}
