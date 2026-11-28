import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { DEMO_MODE } from "@/lib/shop";

/**
 * Server-only Supabase client using the service-role key.
 * The key is read from SUPABASE_SERVICE_ROLE_KEY (never NEXT_PUBLIC_*), and this
 * module can't be bundled into client code because of the "server-only" import.
 */
let client: SupabaseClient | null = null;

export function productionConfigured(): boolean {
  return (
    !DEMO_MODE &&
    !!process.env.NEXT_PUBLIC_SUPABASE_URL &&
    !!process.env.SUPABASE_SERVICE_ROLE_KEY &&
    !!process.env.BOOKING_IP_SALT
  );
}

export function serviceClient(): SupabaseClient {
  if (!productionConfigured()) throw new Error("Production mode is not configured.");
  client ??= createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return client;
}
