import { NextResponse } from "next/server";

import { isLocalBackend } from "@/lib/backend";
import { readLocalAvatar } from "@/lib/local/avatar";

const CONTENT_TYPES: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

type AvatarRouteContext = {
  params: Promise<{ userId: string; fileName: string }>;
};

export async function GET(_request: Request, context: AvatarRouteContext) {
  if (!isLocalBackend()) {
    return new NextResponse("Not found", { status: 404 });
  }

  const { userId, fileName } = await context.params;
  const file = await readLocalAvatar(userId, fileName);

  if (!file) {
    return new NextResponse("Not found", { status: 404 });
  }

  const extension = fileName.split(".").pop()?.toLowerCase() ?? "";
  const contentType = CONTENT_TYPES[extension] ?? "application/octet-stream";

  return new NextResponse(new Uint8Array(file), {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Content-Length": String(file.byteLength),
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
