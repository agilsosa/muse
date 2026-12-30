import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import {
  extractChatGif,
  type ParsedGif,
  type ResolvedGif,
} from "../../../worker/gif-url";
import { request } from "../../lib/api";

function resolveGif(pageUrl: string): Promise<ResolvedGif> {
  return request(`/gifs/resolve?url=${encodeURIComponent(pageUrl)}`);
}

function GifImage({
  src,
  alt,
  width,
  height,
  onError,
  onLoad,
}: {
  src: string;
  alt: string;
  width?: number | null;
  height?: number | null;
  onError: () => void;
  onLoad?: () => void;
}) {
  const aspectRatio = width && height ? `${width} / ${height}` : undefined;

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onLoad={onLoad}
      onError={onError}
      style={aspectRatio ? { aspectRatio } : undefined}
      className="mt-1.5 block max-h-44 max-w-full rounded-lg border border-subtle bg-hover object-contain"
    />
  );
}

function ResolvedGifEmbed({
  pageUrl,
  fallbackText,
  caption,
  onMediaLoad,
}: {
  pageUrl: string;
  fallbackText: string;
  caption: string;
  onMediaLoad?: () => void;
}) {
  const [failed, setFailed] = useState(false);
  const { data, isPending, isError } = useQuery({
    queryKey: ["gif-resolve", pageUrl],
    queryFn: () => resolveGif(pageUrl),
    staleTime: 24 * 60 * 60 * 1000,
    retry: false,
  });

  if (failed || isError) {
    return <p className="whitespace-pre-wrap break-words text-primary/90">{fallbackText}</p>;
  }

  return (
    <>
      {caption && <p className="whitespace-pre-wrap break-words text-primary/90">{caption}</p>}
      {isPending || !data ? (
        <div
          aria-label="Loading GIF"
          className="mt-1.5 h-28 w-44 rounded-lg border border-subtle bg-hover motion-safe:animate-pulse"
        />
      ) : (
        <GifImage
          src={data.url}
          alt={data.alt}
          width={data.width}
          height={data.height}
          onLoad={onMediaLoad}
          onError={() => setFailed(true)}
        />
      )}
    </>
  );
}

function DirectGifEmbed({
  gif,
  fallbackText,
  caption,
  onMediaLoad,
}: {
  gif: Extract<ParsedGif, { kind: "direct" }>;
  fallbackText: string;
  caption: string;
  onMediaLoad?: () => void;
}) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return <p className="whitespace-pre-wrap break-words text-primary/90">{fallbackText}</p>;
  }

  return (
    <>
      {caption && <p className="whitespace-pre-wrap break-words text-primary/90">{caption}</p>}
      <GifImage
        src={gif.imageUrl}
        alt="GIF"
        onLoad={onMediaLoad}
        onError={() => setFailed(true)}
      />
    </>
  );
}

export function RoomChatMessageContent({
  text,
  onMediaLoad,
}: {
  text: string;
  onMediaLoad?: () => void;
}) {
  const extracted = extractChatGif(text);
  if (!extracted) {
    return <p className="whitespace-pre-wrap break-words text-primary/90">{text}</p>;
  }

  if (extracted.gif.kind === "direct") {
    return (
      <DirectGifEmbed
        gif={extracted.gif}
        fallbackText={text}
        caption={extracted.caption}
        onMediaLoad={onMediaLoad}
      />
    );
  }

  return (
    <ResolvedGifEmbed
      pageUrl={extracted.gif.pageUrl}
      fallbackText={text}
      caption={extracted.caption}
      onMediaLoad={onMediaLoad}
    />
  );
}
