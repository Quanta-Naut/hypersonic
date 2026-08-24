import type { SVGProps } from "react";

export type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function Icon({ size = 20, children, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      {children}
    </svg>
  );
}

export const PlayIcon = ({ size = 20, ...rest }: IconProps) => (
  <Icon size={size} fill="currentColor" stroke="none" {...rest}>
    <path d="M8 5v14l11-7z" />
  </Icon>
);

export const PauseIcon = ({ size = 20, ...rest }: IconProps) => (
  <Icon size={size} fill="currentColor" stroke="none" {...rest}>
    <path d="M6 5h4v14H6zM14 5h4v14h-4z" />
  </Icon>
);

export const NextIcon = ({ size = 20, ...rest }: IconProps) => (
  <Icon size={size} fill="currentColor" stroke="none" {...rest}>
    <path d="M5 5l10 7-10 7z" />
    <path d="M19 5v14h-2V5z" />
  </Icon>
);

export const PrevIcon = ({ size = 20, ...rest }: IconProps) => (
  <Icon size={size} fill="currentColor" stroke="none" {...rest}>
    <path d="M19 5 9 12l10 7z" />
    <path d="M7 5v14H5V5z" />
  </Icon>
);

export const SearchIcon = ({ size = 20, ...rest }: IconProps) => (
  <Icon size={size} {...rest}>
    <circle cx="11" cy="11" r="7" />
    <path d="m21 21-4.3-4.3" />
  </Icon>
);

export const MusicIcon = ({ size = 20, ...rest }: IconProps) => (
  <Icon size={size} fill="currentColor" stroke="none" {...rest}>
    <path d="M9 18V5l12-2v13" />
    <circle cx="6" cy="18" r="3" />
    <circle cx="18" cy="16" r="3" />
  </Icon>
);

export const VolumeIcon = ({ size = 20, ...rest }: IconProps) => (
  <Icon size={size} {...rest}>
    <path d="M11 5 6 9H2v6h4l5 4z" />
    <path d="M15.5 8.5a5 5 0 0 1 0 7" />
    <path d="M19 5a9 9 0 0 1 0 14" />
  </Icon>
);

export const VolumeXIcon = ({ size = 20, ...rest }: IconProps) => (
  <Icon size={size} {...rest}>
    <path d="M11 5 6 9H2v6h4l5 4z" />
    <line x1="22" x2="16" y1="9" y2="15" />
    <line x1="16" x2="22" y1="9" y2="15" />
  </Icon>
);

export const StarIcon = ({ size = 20, ...rest }: IconProps) => (
  <Icon size={size} fill="currentColor" stroke="none" {...rest}>
    <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01z" />
  </Icon>
);

export const StarOutlineIcon = ({ size = 20, ...rest }: IconProps) => (
  <Icon size={size} {...rest}>
    <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01z" />
  </Icon>
);

export const HomeIcon = ({ size = 20, ...rest }: IconProps) => (
  <Icon size={size} {...rest}>
    <path d="M3 10.5 12 3l9 7.5" />
    <path d="M5 9.5V21h14V9.5" />
  </Icon>
);

export const DiscIcon = ({ size = 20, ...rest }: IconProps) => (
  <Icon size={size} {...rest}>
    <circle cx="12" cy="12" r="9" />
    <circle cx="12" cy="12" r="2" />
  </Icon>
);

export const UsersIcon = ({ size = 20, ...rest }: IconProps) => (
  <Icon size={size} {...rest}>
    <circle cx="9" cy="8" r="3.5" />
    <path d="M2.5 20c.6-3.5 3.3-5.5 6.5-5.5s5.9 2 6.5 5.5" />
    <circle cx="17" cy="9" r="2.8" />
    <path d="M16 14.6c2.4.3 4.3 1.8 5 4.4" />
  </Icon>
);

export const ListIcon = ({ size = 20, ...rest }: IconProps) => (
  <Icon size={size} {...rest}>
    <path d="M8 6h13M8 12h13M8 18h13" />
    <path d="M3.5 6h.01M3.5 12h.01M3.5 18h.01" strokeWidth={3} />
  </Icon>
);

export const QueueIcon = ({ size = 20, ...rest }: IconProps) => (
  <Icon size={size} {...rest}>
    <path d="M3 6h10M3 12h10M3 18h6" />
    <path d="M17 9v6M20 12h-6" />
  </Icon>
);

export const ShuffleIcon = ({ size = 20, ...rest }: IconProps) => (
  <Icon size={size} {...rest}>
    <path d="M2 18h1.4c1.3 0 2.5-.6 3.3-1.7l6.1-8.6c.8-1.1 2-1.7 3.3-1.7H22" />
    <path d="m18 2 4 4-4 4" />
    <path d="M2 6h1.9c1.5 0 2.9.9 3.6 2.2" />
    <path d="M22 18h-5.9c-1.4 0-2.6-.7-3.3-1.8l-.5-.8" />
    <path d="m18 14 4 4-4 4" />
  </Icon>
);

export const LogoutIcon = ({ size = 20, ...rest }: IconProps) => (
  <Icon size={size} {...rest}>
    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
    <path d="m16 17 5-5-5-5" />
    <path d="M21 12H9" />
  </Icon>
);

export const SunIcon = ({ size = 20, ...rest }: IconProps) => (
  <Icon size={size} {...rest}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
  </Icon>
);

export const MoonIcon = ({ size = 20, ...rest }: IconProps) => (
  <Icon size={size} {...rest}>
    <path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z" />
  </Icon>
);

export const XIcon = ({ size = 20, ...rest }: IconProps) => (
  <Icon size={size} {...rest}>
    <path d="M18 6 6 18M6 6l12 12" />
  </Icon>
);

export const ClockIcon = ({ size = 20, ...rest }: IconProps) => (
  <Icon size={size} {...rest}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </Icon>
);

export const HeartIcon = ({ size = 20, ...rest }: IconProps) => (
  <Icon size={size} {...rest}>
    <path d="M12 21s-7.5-4.7-9.5-9A5.2 5.2 0 0 1 12 6.6 5.2 5.2 0 0 1 21.5 12c-2 4.3-9.5 9-9.5 9z" />
  </Icon>
);

export const HeartOutlineIcon = ({ size = 20, ...rest }: IconProps) => (
  <Icon size={size} {...rest}>
    <path d="M12 21s-7.5-4.7-9.5-9A5.2 5.2 0 0 1 12 6.6 5.2 5.2 0 0 1 21.5 12c-2 4.3-9.5 9-9.5 9z" />
  </Icon>
);

export const ChevronLeftIcon = ({ size = 20, ...rest }: IconProps) => (
  <Icon size={size} {...rest}>
    <path d="m15 18-6-6 6-6" />
  </Icon>
);

export const ChevronRightIcon = ({ size = 20, ...rest }: IconProps) => (
  <Icon size={size} {...rest}>
    <path d="m9 18 6-6-6-6" />
  </Icon>
);

export const ChevronDownIcon = ({ size = 20, ...rest }: IconProps) => (
  <Icon size={size} {...rest}>
    <path d="m6 9 6 6 6-6" />
  </Icon>
);

export const ChevronUpIcon = ({ size = 20, ...rest }: IconProps) => (
  <Icon size={size} {...rest}>
    <path d="m6 15 6-6 6 6" />
  </Icon>
);

export const MoreVerticalIcon = ({ size = 20, ...rest }: IconProps) => (
  <Icon size={size} {...rest}>
    <circle cx="12" cy="5" r="1.6" fill="currentColor" stroke="none" />
    <circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none" />
    <circle cx="12" cy="19" r="1.6" fill="currentColor" stroke="none" />
  </Icon>
);

export const PlusIcon = ({ size = 20, ...rest }: IconProps) => (
  <Icon size={size} {...rest}>
    <path d="M12 5v14M5 12h14" />
  </Icon>
);

export const PencilIcon = ({ size = 20, ...rest }: IconProps) => (
  <Icon size={size} {...rest}>
    <path d="M4 20h4L19.5 8.5a2.1 2.1 0 0 0-3-3L5 17z" />
    <path d="m14.5 6.5 3 3" />
  </Icon>
);

export const TrashIcon = ({ size = 20, ...rest }: IconProps) => (
  <Icon size={size} {...rest}>
    <path d="M3 6h18" />
    <path d="M8 6V4h8v2" />
    <path d="M6 6l1 14h10l1-14" />
    <path d="M10 11v6M14 11v6" />
  </Icon>
);

export const CopyIcon = ({ size = 20, ...rest }: IconProps) => (
  <Icon size={size} {...rest}>
    <rect x="9" y="9" width="12" height="12" rx="2" />
    <path d="M5 15V5a2 2 0 0 1 2-2h10" />
  </Icon>
);

export const DownloadIcon = ({ size = 20, ...rest }: IconProps) => (
  <Icon size={size} {...rest}>
    <path d="M12 3v12" />
    <path d="m6 11 6 6 6-6" />
    <path d="M5 21h14" />
  </Icon>
);

export const InfoIcon = ({ size = 20, ...rest }: IconProps) => (
  <Icon size={size} {...rest}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 11v5" />
    <circle cx="12" cy="8" r="0.5" fill="currentColor" stroke="none" />
  </Icon>
);

export const SparklesIcon = ({ size = 20, ...rest }: IconProps) => (
  <Icon size={size} {...rest}>
    <path d="M12 3c.4 3.6 1.4 5.6 5 6-3.6.4-4.6 2.4-5 6-.4-3.6-1.4-5.6-5-6 3.6-.4 4.6-2.4 5-6z" />
    <path d="M19 13c.3 2 1 3.2 3 3.5-2 .3-2.7 1.5-3 3.5-.3-2-1-3.2-3-3.5 2-.3 2.7-1.5 3-3.5z" />
  </Icon>
);

export const SettingsIcon = ({ size = 20, ...rest }: IconProps) => (
  <Icon size={size} {...rest}>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3h.1a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5h.1a1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9v.1a1.7 1.7 0 0 0 1.5 1h.1a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
  </Icon>
);

export const LibraryIcon = ({ size = 20, ...rest }: IconProps) => (
  <Icon size={size} {...rest}>
    <path d="M4 4h5v16H4zM15 4h5v16h-5z" />
    <path d="M9 5h6M9 17h6" />
  </Icon>
);

export const TagIcon = ({ size = 20, ...rest }: IconProps) => (
  <Icon size={size} {...rest}>
    <path d="M3 3h8l10 10-8 8L3 11z" />
    <circle cx="8" cy="8" r="1.6" />
  </Icon>
);

export const WifiIcon = ({ size = 20, ...rest }: IconProps) => (
  <Icon size={size} {...rest}>
    <path d="M2 9a15 15 0 0 1 20 0" />
    <path d="M5.5 12.5a10 10 0 0 1 13 0" />
    <path d="M9 16a5 5 0 0 1 6 0" />
    <circle cx="12" cy="19" r="1.2" fill="currentColor" stroke="none" />
  </Icon>
);

export const WifiOffIcon = ({ size = 20, ...rest }: IconProps) => (
  <Icon size={size} {...rest}>
    <path d="M2 2l20 20" />
    <path d="M8.5 16.5a5 5 0 0 1 7 0" />
    <path d="M5 12a10 10 0 0 1 10-3.5" />
    <path d="M19 12a15 15 0 0 0-4.5-3.6" />
    <path d="M2 9a15 15 0 0 1 4-3" />
  </Icon>
);

export const LyricsIcon = ({ size = 20, ...rest }: IconProps) => (
  <Icon size={size} {...rest}>
    <path d="M4 4h16v12H9l-4 4z" />
    <path d="M8 9h8M8 12h5" />
  </Icon>
);

export const ExpandIcon = ({ size = 20, ...rest }: IconProps) => (
  <Icon size={size} {...rest}>
    <path d="M9 3H3v6M15 3h6v6M9 21H3v-6M15 21h6v-6" />
  </Icon>
);

export const RepeatIcon = ({ size = 20, ...rest }: IconProps) => (
  <Icon size={size} {...rest}>
    <path d="M17 2l4 4-4 4" />
    <path d="M3 11V9a4 4 0 0 1 4-4h14" />
    <path d="m7 22-4-4 4-4" />
    <path d="M21 13v2a4 4 0 0 1-4 4H3" />
  </Icon>
);

export const RepeatOneIcon = ({ size = 20, ...rest }: IconProps) => (
  <Icon size={size} {...rest}>
    <path d="M17 2l4 4-4 4" />
    <path d="M3 11V9a4 4 0 0 1 4-4h14" />
    <path d="m7 22-4-4 4-4" />
    <path d="M21 13v2a4 4 0 0 1-4 4H3" />
    <path d="M11 10v4M9.5 10.5 11 10l1.5.5" />
  </Icon>
);

export const ArrowRightIcon = ({ size = 20, ...rest }: IconProps) => (
  <Icon size={size} {...rest}>
    <path d="M5 12h14" />
    <path d="m13 6 6 6-6 6" />
  </Icon>
);

export const RefreshCwIcon = ({ size = 20, ...rest }: IconProps) => (
  <Icon size={size} {...rest}>
    <path d="M21 12a9 9 0 1 1-2.6-6.4" />
    <path d="M21 3v7h-7" />
    <path d="M3 12a9 9 0 1 0 2.6 6.4" />
    <path d="M3 21v-7h7" />
  </Icon>
);
