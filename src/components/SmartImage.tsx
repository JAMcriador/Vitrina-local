import React, { useEffect, useState } from "react";
import { isMediaRef, resolveMediaUrl } from "../lib/storage";

interface SmartImageProps {
  src: string;
  alt: string;
  className?: string;
  fallback?: React.ReactNode;
}

export const SmartImage: React.FC<SmartImageProps> = ({
  src,
  alt,
  className = "",
  fallback = null,
}) => {
  const [resolvedSrc, setResolvedSrc] = useState<string>(() =>
    src && !isMediaRef(src) ? src : ""
  );
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    setFailed(false);

    if (!src) {
      setResolvedSrc("");
      return;
    }

    if (!isMediaRef(src)) {
      setResolvedSrc(src);
      return;
    }

    resolveMediaUrl(src).then((url) => {
      if (!active) return;
      if (url) {
        setResolvedSrc(url);
      } else {
        setFailed(true);
      }
    });

    return () => {
      active = false;
    };
  }, [src]);

  if (!src || failed || !resolvedSrc) {
    return <>{fallback}</>;
  }

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};
