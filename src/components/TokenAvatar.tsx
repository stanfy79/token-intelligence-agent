import { useEffect, useState } from "react";
import { cn } from "../lib/utils";

const SIZE_CLASSES = {
  xs: "h-5 w-5 rounded-md text-[10px]",
  sm: "h-7 w-7 rounded-lg text-xs",
  md: "h-10 w-10 rounded-xl text-sm",
  lg: "h-12 w-12 rounded-xl text-lg",
} as const;

/**
 * Renders the fetched CoinGecko token logo when available, falling back
 * smoothly to symbol/name initials if missing or if the image fails to load.
 */
export default function TokenAvatar({
  src,
  symbol,
  name,
  size = "md",
  className,
}: {
  src?: string | null;
  symbol?: string | null;
  name?: string | null;
  size?: keyof typeof SIZE_CLASSES;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const fallbackChars = size === "lg" ? 1 : 2;
  const label = (symbol ?? name ?? "?").trim().slice(0, fallbackChars).toUpperCase() || "?";
  const showImage = Boolean(src && !failed);

  return (
    <div
      className={cn(
        "relative flex shrink-0 items-center justify-center overflow-hidden border border-line bg-panel-2 font-bold text-ink shadow-xs",
        SIZE_CLASSES[size],
        className,
      )}
    >
      {showImage ? (
        <img
          src={src!}
          alt={`${name ?? symbol ?? "Token"} icon`}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <span aria-hidden="true">{label}</span>
      )}
    </div>
  );
}

