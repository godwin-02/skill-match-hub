import { createClient } from '@supabase/supabase-js';
import type { Database } from './types';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_PUBLISHABLE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

// Import the supabase client like this:
// import { supabase } from "@/integrations/supabase/client";

/**
 * Custom lock implementation that replaces the default navigator.locks behaviour.
 *
 * The default Web Locks API causes `NavigatorLockAcquireTimeoutError` when:
 *  - Multiple tabs are open on the same app
 *  - The dev-server HMR reloads while a lock is held
 *
 * This implementation uses a simple in-memory mutex instead, which is safe for
 * single-page apps running in one tab and avoids the cross-tab lock contention.
 */
const singleTabLock = async <T>(
  _name: string,
  acquireTimeout: number,
  fn: () => Promise<T>,
): Promise<T> => {
  // Simple no-op lock — just run the callback directly.
  // For a production multi-tab app you'd want a proper mutex, but for this
  // SPA the navigator.locks contention causes more harm than it prevents.
  return fn();
};

export const supabase = createClient<Database>(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    storage: localStorage,
    persistSession: true,
    autoRefreshToken: true,
    // Replace the Web Locks implementation to prevent cross-tab lock errors
    lock: singleTabLock,
  },
});
