"use client";

function resolveEmbedUrl(rawUrl: string): { type: "iframe" | "video"; src: string } | null {
  const url = rawUrl.trim();
  if (!url) return null;

  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./, "").toLowerCase();

    if (host === "youtu.be") {
      const id = parsed.pathname.split("/").filter(Boolean)[0];
      if (id) return { type: "iframe", src: `https://www.youtube.com/embed/${id}?rel=0` };
    }

    if (host === "youtube.com" || host === "m.youtube.com") {
      if (parsed.pathname.startsWith("/embed/")) {
        return { type: "iframe", src: url };
      }
      if (parsed.pathname.startsWith("/shorts/")) {
        const id = parsed.pathname.split("/")[2];
        if (id) return { type: "iframe", src: `https://www.youtube.com/embed/${id}?rel=0` };
      }
      const v = parsed.searchParams.get("v");
      if (v) return { type: "iframe", src: `https://www.youtube.com/embed/${v}?rel=0` };
    }

    if (host === "vimeo.com" || host === "player.vimeo.com") {
      const id = parsed.pathname.split("/").filter(Boolean).pop();
      if (id && /^\d+$/.test(id)) {
        return { type: "iframe", src: `https://player.vimeo.com/video/${id}` };
      }
    }
  } catch {
    // URL relativa ou data URL: trata como vídeo direto
  }

  return { type: "video", src: url };
}

interface PresentationVideoPlayerProps {
  url: string;
  title?: string;
}

export function PresentationVideoPlayer({
  url,
  title = "Vídeo de apresentação",
}: PresentationVideoPlayerProps) {
  const resolved = resolveEmbedUrl(url);
  if (!resolved) return null;

  return (
    <div className="relative w-full aspect-video rounded-2xl overflow-hidden bg-zinc-950 border border-zinc-200/80 shadow-lg">
      {resolved.type === "iframe" ? (
        <iframe
          src={resolved.src}
          title={title}
          className="absolute inset-0 w-full h-full border-0"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          allowFullScreen
        />
      ) : (
        <video
          src={resolved.src}
          controls
          playsInline
          preload="metadata"
          className="w-full h-full object-contain bg-black"
        />
      )}
    </div>
  );
}
