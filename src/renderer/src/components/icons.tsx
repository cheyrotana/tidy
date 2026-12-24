const svg = (d: React.ReactNode, size = 16) =>
  function Icon(): React.JSX.Element {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className="shrink-0"
      >
        {d}
      </svg>
    )
  }

export const HomeIcon = svg(<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" />)
export const SparkleIcon = svg(
  <path d="M12 3l1.9 5.6L19.5 10.5l-5.6 1.9L12 18l-1.9-5.6L4.5 10.5l5.6-1.9zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z" />
)
export const DriveIcon = svg(
  <>
    <path d="M5 4h14l2 10v5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-5z" />
    <path d="M3 14h18M16.5 17h.01" />
  </>
)
export const InboxIcon = svg(
  <>
    <path d="M22 12h-6l-2 3h-4l-2-3H2" />
    <path d="M5.5 5.1L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.5-6.9A2 2 0 0 0 16.7 4H7.3a2 2 0 0 0-1.8 1.1z" />
  </>
)
export const RulesIcon = svg(<path d="M4 6h16M7 12h10M10 18h4" />)
export const SettingsIcon = svg(
  <>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
  </>
)
export const FolderIcon = svg(
  <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
)
export const UndoIcon = svg(<path d="M9 14L4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3" />)
export const TrashIcon = svg(<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14" />)
export const ArrowIcon = svg(<path d="M5 12h14M13 6l6 6-6 6" />)
export const CheckIcon = svg(<path d="M5 12l5 5 9-11" />)
export const PauseIcon = svg(<path d="M9 5v14M15 5v14" />)
export const PlayIcon = svg(<path d="M7 5l12 7-12 7z" />)
export const CopyIcon = svg(
  <>
    <rect x="9" y="9" width="12" height="12" rx="2" />
    <path d="M5 15V5a2 2 0 0 1 2-2h8" />
  </>
)
export const AlertIcon = svg(
  <path d="M12 8v5M12 17h.01M10.3 3.9L2 18a2 2 0 0 0 1.7 3h16.6a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
)
export const EditIcon = svg(<path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" />)
export const BackIcon = svg(<path d="M15 6l-6 6 6 6" />)
export const DownloadIcon = svg(<path d="M12 4v11M7 10l5 5 5-5M5 20h14" />)
export const OpenIcon = svg(<path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6" />)
export const HelpIcon = svg(
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17h.01" />
  </>
)
export const SearchIcon = svg(
  <>
    <circle cx="11" cy="11" r="6.5" />
    <path d="M16 16l4.5 4.5" />
  </>
)
export const MoveIcon = svg(
  <>
    <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
    <path d="M10 13h6M13 10l3 3-3 3" />
  </>
)
export const UpIcon = svg(<path d="M6 15l6-6 6 6" />)
export const DownIcon = svg(<path d="M6 9l6 6 6-6" />)
export const PlusIcon = svg(<path d="M12 5v14M5 12h14" />)
export const XIcon = svg(<path d="M6 6l12 12M18 6L6 18" />)
export const EyeIcon = svg(
  <>
    <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
    <circle cx="12" cy="12" r="3" />
  </>
)
export const RefreshIcon = svg(<path d="M20 11a8 8 0 1 0-2 6M20 5v6h-6" />)
export const NextIcon = svg(<path d="M9 6l6 6-6 6" />)
export const LastSortIcon = svg(<path d="M3 12a9 9 0 1 0 2.6-6.4L3 8M3 3v5h5M12 7.5V12l3 2" />)
export const UndoAllIcon = svg(<path d="M12 14L7 9l5-5M7 14L2 9l5-5M7 9h9a5 5 0 0 1 0 10h-3" />)
export const GripIcon = svg(
  <path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" strokeWidth="3" />
)
