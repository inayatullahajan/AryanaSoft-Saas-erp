import { createClient } from "@supabase/supabase-js";
// Publishable key is safe in the browser: the database's row level security protects the data.
export const supabase = createClient(
  "https://xbaomeepwkxatjuufiak.supabase.co",
  "sb_publishable_ipE7sB-OPIJ2atvsROOwwg_RMhfdiHC",
);
