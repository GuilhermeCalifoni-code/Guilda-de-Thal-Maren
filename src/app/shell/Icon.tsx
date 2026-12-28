import type { ReactNode } from "react";
const paths: Record<string, ReactNode> = {
  home: <path d="m3 10 9-7 9 7v10h-6v-6H9v6H3Z" />,
  missions: (
    <>
      <path d="M6 3h14l-2 3v15H4V7l2-4Z" />
      <path d="M8 9h6m-6 4h6m-6 4h4" />
    </>
  ),
  characters: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21v-2a8 8 0 0 1 16 0v2" />
    </>
  ),
  market: (
    <>
      <path d="M3 9h18l-2-6H5Z M5 9v12h14V9m-10 4h6v8" />
    </>
  ),
  library: <path d="M3 4h7v16H3ZM14 4h6v16h-6M6 8h1m10 0h1" />,
  rumors: (
    <>
      <path d="M4 4h16v13H9l-5 4Z" />
      <path d="M8 8h8m-8 4h6" />
    </>
  ),
  archive: (
    <>
      <rect x="3" y="3" width="18" height="5" rx="1" />
      <path d="M5 8v13h14V8m-10 5h6" />
    </>
  ),
  notifications: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="m3 7 9 6 9-6" />
    </>
  ),
  shield: (
    <>
      <path d="m12 3 8 3v6c0 5-4 8-8 10-4-2-8-5-8-10V6Z" />
      <path d="m9 12 2 2 4-4" />
    </>
  ),
  music: (
    <>
      <path d="M9 18V5l11-2v13" />
      <circle cx="6.5" cy="18" r="2.5" />
      <circle cx="17.5" cy="16" r="2.5" />
    </>
  ),
  menu: <path d="M3 6h18M3 12h18M3 18h18" />,
  logout: <path d="M10 3H4v18h6m4-14 5 5-5 5m-5-5h10" />,
  arrow: <path d="M4 12h15m-6-6 6 6-6 6" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 6v6l4 2" />
    </>
  ),
  calendar: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M7 3v4m10-4v4M3 10h18" />
    </>
  ),
};
export function ShellIcon({
  name,
  size = 24,
}: {
  name: string;
  size?: number;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name] || paths.home}
    </svg>
  );
}
