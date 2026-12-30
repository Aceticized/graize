import Image from "next/image";

import { cn, avatarPalette, getInitials } from "@/lib/utils";

type AvatarSize = "xs" | "sm" | "md" | "lg" | "xl";

const SIZE_CLASSES: Record<AvatarSize, string> = {
  xs: "size-6 text-[9px]",
  sm: "size-8 text-[11px]",
  md: "size-10 text-xs",
  lg: "size-14 text-base",
  xl: "size-24 text-2xl sm:size-28 sm:text-3xl",
};

const SIZE_PIXELS: Record<AvatarSize, number> = {
  xs: 24,
  sm: 32,
  md: 40,
  lg: 56,
  xl: 112,
};

type AvatarProps = {
  profile: {
    name: string;
    username: string;
    avatar_url: string | null;
  };
  size?: AvatarSize;
  className?: string;
};

export function Avatar({ profile, size = "md", className }: AvatarProps) {
  const palette = avatarPalette(profile.username);
  const base = cn(
    "relative inline-flex shrink-0 select-none items-center justify-center overflow-hidden rounded-full font-extrabold uppercase",
    SIZE_CLASSES[size],
    className,
  );

  if (profile.avatar_url) {
    return (
      <span className={cn(base, "bg-line")}>
        <Image
          src={profile.avatar_url}
          alt={`${profile.name}'s profile picture`}
          width={SIZE_PIXELS[size]}
          height={SIZE_PIXELS[size]}
          unoptimized
          className="size-full object-cover"
        />
      </span>
    );
  }

  return (
    <span
      aria-label={`${profile.name}'s avatar`}
      role="img"
      className={cn(base, palette.bg, palette.text)}
    >
      {getInitials(profile.name)}
    </span>
  );
}
