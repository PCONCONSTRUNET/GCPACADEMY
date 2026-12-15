import { type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

export async function middleware(request: NextRequest) {
  return await updateSession(request);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|sw\\.js|OneSignalSDKWorker\\.js|manifest\\.webmanifest|membros/manifest\\.webmanifest|nadmin/manifest\\.webmanifest|images/|api/webhooks/).*)",
  ],
};
