import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseClient } from "../../../../lib/supabase/server";

export async function GET(request: NextRequest) {
  const appUrl = process.env.APP_URL;

  if (!appUrl) {
    return NextResponse.json({ error: "Falta configurar APP_URL." }, { status: 503 });
  }

  const code = request.nextUrl.searchParams.get("code");

  if (code) {
    const supabase = await createSupabaseClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);

    if (!error) {
      return NextResponse.redirect(new URL("/mi-cuenta?estado=google", appUrl));
    }
  }

  return NextResponse.redirect(new URL("/acceso?estado=google-error", appUrl));
}
