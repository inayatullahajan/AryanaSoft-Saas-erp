import { createClient } from "@supabase/supabase-js";
// Publishable key is safe in the browser: the database's row level security protects the data.
export const supabase = createClient(
  "https://xbaomeepwkxatjuufiak.supabase.co",
  "sb_publishable_ipE7sB-OPIJ2atvsROOwwg_RMhfdiHC",
  { global: { fetch: tracked } },
);

// One loading bar for the whole app: shown while any request takes longer than a moment.
let pending = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
async function tracked(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  if (pending++ === 0) timer = setTimeout(() => document.body.classList.add("loading"), 200);
  try {
    return await fetch(input, init);
  } finally {
    if (--pending === 0) { clearTimeout(timer); document.body.classList.remove("loading"); }
  }
}
