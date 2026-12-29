import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = "https://kgmsepilpayhtzklejjg.supabase.co";
// Publishable keys are intended for browser use. Row access is protected by Supabase RLS.
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_OvuKS_Q8wyP5s5tqeBd16A_CqJtaGJS";

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: true
  }
});