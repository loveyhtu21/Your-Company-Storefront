import { useEffect, useRef, useCallback } from "react";
import Intercom, { update, shutdown } from "@intercom/messenger-js-sdk";

interface IntercomUser {
  id: string;
  email: string;
  firstName?: string;
  lastName?: string;
}

interface IntercomProps {
  appId: string;
  user?: IntercomUser | null;
  userHash?: string | null;
}

/**
 * Intercom Messenger integration using the official SDK
 * @see https://www.npmjs.com/package/@intercom/messenger-js-sdk
 *
 * Features:
 * - Uses @intercom/messenger-js-sdk (recommended by Intercom)
 * - Identifies logged-in users with Identity Verification (HMAC)
 * - Auto-updates when user changes
 * - Properly handles logout/user switching
 */
export function IntercomProvider({ appId, user, userHash }: IntercomProps) {
  const isInitialized = useRef(false);
  const previousUserId = useRef<string | null>(null);

  // Initialize Intercom on first mount
  useEffect(() => {
    if (!appId || isInitialized.current) return;

    const name = user
      ? [user.firstName, user.lastName].filter(Boolean).join(" ") || undefined
      : undefined;

    Intercom({
      app_id: appId,
      ...(user && {
        user_id: user.id,
        email: user.email,
        name,
        ...(userHash && { user_hash: userHash }),
      }),
    });

    isInitialized.current = true;
    previousUserId.current = user?.id ?? null;
  }, [appId, user, userHash]);

  // Handle user changes (login, logout, user switch)
  useEffect(() => {
    if (!isInitialized.current) return;

    const currentUserId = user?.id ?? null;

    // User changed - shutdown and reinitialize for new user context
    if (previousUserId.current !== currentUserId) {
      shutdown();

      const name = user
        ? [user.firstName, user.lastName].filter(Boolean).join(" ") || undefined
        : undefined;

      Intercom({
        app_id: appId,
        ...(user && {
          user_id: user.id,
          email: user.email,
          name,
          ...(userHash && { user_hash: userHash }),
        }),
      });

      previousUserId.current = currentUserId;
    } else if (user) {
      // Same user, just update data
      const name = [user.firstName, user.lastName].filter(Boolean).join(" ") || undefined;

      update({
        user_id: user.id,
        email: user.email,
        name,
        ...(userHash && { user_hash: userHash }),
      });
    }
  }, [appId, user, userHash]);

  return null;
}

/**
 * Hook to programmatically control Intercom Messenger
 */
export function useIntercom() {
  const show = useCallback(async () => {
    const { show } = await import("@intercom/messenger-js-sdk");
    show();
  }, []);

  const hide = useCallback(async () => {
    const { hide } = await import("@intercom/messenger-js-sdk");
    hide();
  }, []);

  const showMessages = useCallback(async () => {
    const { showMessages } = await import("@intercom/messenger-js-sdk");
    showMessages();
  }, []);

  const showNewMessage = useCallback(async (message?: string) => {
    const { showNewMessage } = await import("@intercom/messenger-js-sdk");
    showNewMessage(message ?? "");
  }, []);

  const trackEvent = useCallback(
    async (eventName: string, metadata?: Record<string, unknown>) => {
      const { trackEvent } = await import("@intercom/messenger-js-sdk");
      trackEvent(eventName, metadata);
    },
    []
  );

  const updateUser = useCallback(async (data: Record<string, unknown>) => {
    const { update } = await import("@intercom/messenger-js-sdk");
    update(data);
  }, []);

  const shutdownIntercom = useCallback(async () => {
    const { shutdown } = await import("@intercom/messenger-js-sdk");
    shutdown();
  }, []);

  return {
    show,
    hide,
    showMessages,
    showNewMessage,
    trackEvent,
    update: updateUser,
    shutdown: shutdownIntercom,
  };
}

// Re-export for backwards compatibility
export { IntercomProvider as Intercom };
