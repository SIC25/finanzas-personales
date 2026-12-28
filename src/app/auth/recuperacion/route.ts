import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseClient } from "../../../lib/supabase/server";

export async function GET(request:NextRequest){
  const appUrl=process.env.APP_URL;
  if(!appUrl) return new Response("Configura APP_URL",{status:500});
  const code=request.nextUrl.searchParams.get("code");
  if(code){
    const supabase=await createSupabaseClient();
    const {error}=await supabase.auth.exchangeCodeForSession(code);
    if(!error)return NextResponse.redirect(new URL("/recuperar?modo=nueva",appUrl));
  }
  return NextResponse.redirect(new URL("/recuperar?estado=invalido",appUrl));
}
