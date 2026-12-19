"use client";

import { useEffect, useRef, useState } from "react";
import Eyebrow from "./Eyebrow";
import Icon, { IconName } from "./Icon";
import Text from "./Text";

interface ExhibitImageProps {
  src: string;
  /** Describes the diagram. Shown as copy when the image fails. */
  alt: string;
  icon: IconName;
}

/**
 * The exhibit's image, with a designed fallback. A browser draws a
 * failed image as its raw alt text inside the empty frame; this swaps
 * in a panel that carries the same description as readable copy.
 */
export default function ExhibitImage({ src, alt, icon }: ExhibitImageProps) {
  const [failed, setFailed] = useState(false);
  const image = useRef<HTMLImageElement>(null);

  // An image can fail before React attaches onError. decode() rejects
  // for one that already has, including an SVG, whose natural size
  // cannot tell a broken file from one with no intrinsic dimensions.
  useEffect(() => {
    const img = image.current;
    if (!img?.complete || typeof img.decode !== "function") return;
    img.decode().catch(() => setFailed(true));
  }, []);

  if (failed) {
    return (
      <div className="rounded-xl border border-line/60 bg-surface/60 px-5 py-6 sm:px-8 sm:py-8">
        <div className="flex items-center gap-3">
          <span
            aria-hidden
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line/50 bg-white/4 text-muted"
          >
            <Icon name={icon} size={18} />
          </span>
          <Eyebrow>Diagram unavailable</Eyebrow>
        </div>
        <Text variant="small" className="mt-4 max-w-prose">
          {alt}
        </Text>
      </div>
    );
  }

  return (
    // Plain img: exhibit aspect ratios vary per diagram.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      ref={image}
      src={src}
      alt={alt}
      onError={() => setFailed(true)}
      className="w-full rounded-xl border border-line/60"
    />
  );
}
