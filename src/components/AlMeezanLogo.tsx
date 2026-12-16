interface AlMeezanLogoProps {
  className?: string;
}

/**
 * Custom vector emblem combining a balanced precision engineering scale (الميزان)
 * with 3D isometric architectural projection lines in warm gold (#C59B4E)
 * and technical cyan (#38BDF8).
 */
export function AlMeezanLogo({ className = 'w-10 h-10' }: AlMeezanLogoProps) {
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* 3D Isometric Architectural Frame */}
      <path
        d="M24 4L41.32 14V34L24 44L6.68 34V14L24 4Z"
        stroke="#38BDF8"
        strokeWidth="1.5"
        strokeOpacity="0.45"
      />
      <path
        d="M24 4V16M6.68 14L17 20M41.32 14L31 20"
        stroke="#38BDF8"
        strokeWidth="1.25"
        strokeOpacity="0.65"
        strokeLinecap="round"
      />

      {/* Precision Central Mast & Fulcrum */}
      <path
        d="M24 11V36"
        stroke="#C59B4E"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M17 36H31"
        stroke="#C59B4E"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <polygon
        points="24,8.5 26.5,12 21.5,12"
        fill="#38BDF8"
      />

      {/* Balanced Scale Beam */}
      <path
        d="M11.5 19.5H36.5"
        stroke="#C59B4E"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle cx="24" cy="19.5" r="2.25" fill="#090D16" stroke="#C59B4E" strokeWidth="1.75" />

      {/* Left Isometric Scale Pan (3D Cube Tray) */}
      <path
        d="M12.5 19.5L9.5 27.5M12.5 19.5L15.5 27.5"
        stroke="#38BDF8"
        strokeWidth="1.25"
        strokeLinecap="round"
      />
      <path
        d="M8.5 27.5H16.5L15 30.5H10L8.5 27.5Z"
        fill="#C59B4E"
        fillOpacity="0.22"
        stroke="#C59B4E"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />

      {/* Right Isometric Scale Pan (3D Cube Tray) */}
      <path
        d="M35.5 19.5L32.5 27.5M35.5 19.5L38.5 27.5"
        stroke="#38BDF8"
        strokeWidth="1.25"
        strokeLinecap="round"
      />
      <path
        d="M31.5 27.5H39.5L38 30.5H33L31.5 27.5Z"
        fill="#38BDF8"
        fillOpacity="0.18"
        stroke="#38BDF8"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}
