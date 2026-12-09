"use server";

import { redirect } from "next/navigation";
import { createSupabaseClient } from "../../lib/supabase/server";

export async function continuarConGoogle() {
  const appUrl = process.env.APP_URL;
  if (!appUrl) redirect("/acceso?estado=google-error");

  const supabase = await createSupabaseClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: new URL("/auth/google/callback", appUrl).href,
      skipBrowserRedirect: true,
    },
  });

  if (error || !data.url) redirect("/acceso?estado=google-error");

  redirect(data.url);
}