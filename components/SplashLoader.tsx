// Purpose: Full-screen interactive Googly Eyes intro inspired by Spline's multi-character layout, recolored in the Piplet mint-forest palette with screen-space mouse-tracking eyes and "Piplet." centered only.

"use client";

import { useEffect, useRef, useState } from "react";

let introDismissedThisLoad = false;

interface EyeProps {
  cx: number;
  cy: number;
  r: number;
  pupilR?: number;
  maxMove?: number;
  pointer: { x: number; y: number };
}

function TrackEye({
  cx,
  cy,
  r,
  pupilR = r * 0.52,
  maxMove = r - pupilR - 2,
  pointer,
}: EyeProps) {
  const dx = pointer.x - cx;
  const dy = pointer.y - cy;
  const dist = Math.hypot(dx, dy) || 1;
  const travel = Math.min(maxMove, dist * 0.08 + Math.min(maxMove, dist / 22));
  const px = cx + (dx / dist) * Math.min(maxMove, travel);
  const py = cy + (dy / dist) * Math.min(maxMove, travel);

  return (
    <g>
      <circle cx={cx} cy={cy} r={r} fill="#FFFFFF" />
      <circle
        cx={px}
        cy={py}
        r={pupilR}
        fill="#013237"
        style={{ transition: "cx 55ms ease-out, cy 55ms ease-out" }}
      />
    </g>
  );
}

interface SplashLoaderProps {
  forceShow?: boolean;
  onComplete: () => void;
}

export function SplashLoader({ forceShow = false, onComplete }: SplashLoaderProps) {
  const [exiting, setExiting] = useState(false);
  const [clickCount, setClickCount] = useState(0);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [pointer, setPointer] = useState({ x: 600, y: 360 });

  useEffect(() => {
    if (!forceShow && introDismissedThisLoad) {
      onComplete();
    }
  }, [forceShow, onComplete]);

  useEffect(() => {
    let rafId = 0;

    const updateFromClient = (clientX: number, clientY: number) => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const el = svgRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) return;
        const viewW = 1200;
        const viewH = 720;
        const scale = Math.max(rect.width / viewW, rect.height / viewH);
        const offsetX = (rect.width - viewW * scale) / 2;
        const offsetY = (rect.height - viewH * scale) / 2;
        const vx = (clientX - rect.left - offsetX) / scale;
        const vy = (clientY - rect.top - offsetY) / scale;
        setPointer({ x: vx, y: vy });
      });
    };

    const handleMouseMove = (e: MouseEvent) => updateFromClient(e.clientX, e.clientY);
    const handleTouchMove = (e: TouchEvent) => {
      const t = e.touches[0];
      if (t) updateFromClient(t.clientX, t.clientY);
    };

    window.addEventListener("mousemove", handleMouseMove, { passive: true });
    window.addEventListener("touchmove", handleTouchMove, { passive: true });
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("touchmove", handleTouchMove);
    };
  }, []);

  const handleEnter = () => {
    introDismissedThisLoad = true;
    setExiting(true);
    setTimeout(onComplete, 420);
  };

  const handleClick = () => {
    if (clickCount + 1 >= 2) {
      handleEnter();
    } else {
      setClickCount(1);
    }
  };

  return (
    <div
      onClick={handleClick}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " " || e.key === "Escape") {
          handleEnter();
        }
      }}
      aria-label="Enter Piplet (click twice)"
      className={`fixed inset-0 z-50 overflow-hidden bg-[#013237] select-none cursor-pointer ${
        exiting ? "animate-splash-exit" : ""
      }`}
    >
      <div className="pointer-events-none absolute -top-28 -left-28 h-[420px] w-[420px] rounded-full bg-[#4CA771]/20 blur-3xl animate-float-slow" />
      <div
        className="pointer-events-none absolute -right-24 -bottom-24 h-[460px] w-[460px] rounded-full bg-[#C0E6BA]/12 blur-3xl animate-float-slow"
        style={{ animationDelay: "1.5s" }}
      />

      <svg
        ref={svgRef}
        viewBox="0 0 1200 720"
        preserveAspectRatio="xMidYMid slice"
        className="h-full w-full"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="pillGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#4CA771" />
            <stop offset="100%" stopColor="#C0E6BA" />
          </linearGradient>
          <linearGradient id="ghostGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#4CA771" />
            <stop offset="100%" stopColor="#1f7a67" />
          </linearGradient>
          <linearGradient id="jellyGrad" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#4CA771" />
            <stop offset="100%" stopColor="#EAF9E7" />
          </linearGradient>
          <linearGradient id="sunGrad" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#EAF9E7" />
            <stop offset="100%" stopColor="#C0E6BA" />
          </linearGradient>
          <linearGradient id="flowerGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#C0E6BA" />
            <stop offset="100%" stopColor="#4CA771" />
          </linearGradient>
        </defs>

        <g className="animate-float-slow" style={{ transformOrigin: "105px 575px" }}>
          <path d="M105 545 L114 567 L138 569 L120 584 L125 608 L105 595 L85 608 L90 584 L72 569 L96 567 Z" fill="#4CA771" />
        </g>
        <g className="animate-float-slow" style={{ animationDelay: "0.7s", transformOrigin: "692px 62px" }}>
          <path d="M692 34 L700 54 L722 56 L705 70 L710 91 L692 79 L674 91 L679 70 L662 56 L684 54 Z" fill="#C0E6BA" />
        </g>
        <g className="animate-float-slow" style={{ animationDelay: "1.4s", transformOrigin: "875px 465px" }}>
          <path d="M875 440 L882 458 L901 460 L886 472 L891 490 L875 480 L859 490 L864 472 L849 460 L868 458 Z" fill="#4CA771" opacity="0.9" />
        </g>
        <g className="animate-float-slow" style={{ animationDelay: "0.4s", transformOrigin: "340px 325px" }}>
          <path d="M340 296 L348 318 L370 326 L348 334 L340 356 L332 334 L310 326 L332 318 Z" fill="#C0E6BA" opacity="0.7" />
        </g>
        <g className="animate-float-slow" style={{ animationDelay: "1.9s", transformOrigin: "1055px 258px" }}>
          <path d="M1055 236 L1061 251 L1076 257 L1061 263 L1055 278 L1049 263 L1034 257 L1049 251 Z" fill="#EAF9E7" />
        </g>
        <g className="animate-float-slow" style={{ animationDelay: "1.1s", transformOrigin: "1010px 410px" }}>
          <path d="M1010 388 L1016 403 L1031 409 L1016 415 L1010 430 L1004 415 L989 409 L1004 403 Z" fill="#4CA771" opacity="0.65" />
        </g>
        <path d="M235 480 L240 493 L253 498 L240 503 L235 516 L230 503 L217 498 L230 493 Z" fill="#C0E6BA" opacity="0.45" />
        <path d="M475 452 L480 465 L493 470 L480 475 L475 488 L470 475 L457 470 L470 465 Z" fill="#4CA771" opacity="0.55" />
        <path d="M1110 118 L1114 129 L1125 133 L1114 137 L1110 148 L1106 137 L1095 133 L1106 129 Z" fill="#C0E6BA" opacity="0.45" />

        <g>
          <g transform="translate(360, 82) rotate(148)">
            <rect x="-92" y="-120" width="184" height="310" rx="92" fill="url(#pillGrad)" />
            <circle cx="-94" cy="40" r="24" fill="#EAF9E7" />
            <circle cx="94" cy="40" r="24" fill="#EAF9E7" />
            <ellipse cx="0" cy="40" rx="58" ry="62" fill="#EAF9E7" opacity="0.88" />
            <path d="M-20 74 Q0 62 20 74" stroke="#013237" strokeWidth="4.5" strokeLinecap="round" fill="none" />
            <circle cx="-10" cy="58" r="2.8" fill="#013237" />
            <circle cx="10" cy="58" r="2.8" fill="#013237" />
          </g>
          <TrackEye cx={416} cy={145} r={27} pupilR={14} pointer={pointer} />
          <TrackEye cx={462} cy={118} r={27} pupilR={14} pointer={pointer} />
        </g>

        <g>
          <path
            d="M845 215 C840 278, 882 298, 938 292"
            stroke="#4CA771"
            strokeWidth="12"
            strokeLinecap="round"
            fill="none"
          />
          <g transform="translate(838, 128) rotate(-10)">
            <circle cx="-46" cy="-42" r="56" fill="url(#flowerGrad)" />
            <circle cx="44" cy="-38" r="56" fill="url(#flowerGrad)" />
            <circle cx="-42" cy="42" r="56" fill="url(#flowerGrad)" />
            <circle cx="46" cy="40" r="56" fill="url(#flowerGrad)" />
            <circle cx="0" cy="0" r="64" fill="url(#flowerGrad)" />
            <line x1="-38" y1="22" x2="36" y2="20" stroke="#013237" strokeWidth="5" strokeLinecap="round" />
          </g>
          <TrackEye cx={794} cy={114} r={27} pupilR={13} pointer={pointer} />
          <TrackEye cx={878} cy={114} r={27} pupilR={13} pointer={pointer} />
          <circle cx={794} cy={114} r={28} fill="none" stroke="#013237" strokeWidth="3.5" />
          <circle cx={878} cy={114} r={28} fill="none" stroke="#013237" strokeWidth="3.5" />
          <line x1={822} y1={114} x2={850} y2={114} stroke="#013237" strokeWidth="3.5" />
        </g>

        <g>
          <path
            d="M542 222 A42 42 0 1 1 600 222 A42 42 0 1 1 658 222 A42 42 0 1 1 600 278 A42 42 0 1 1 542 222 Z"
            fill="#FFFFFF"
          />
          <TrackEye cx={568} cy={248} r={34} pupilR={18} maxMove={14} pointer={pointer} />
          <TrackEye cx={632} cy={248} r={34} pupilR={18} maxMove={14} pointer={pointer} />
        </g>

        <g>
          <polygon
            points="170,665 370,455 495,720"
            fill="#021f22"
            stroke="#4CA771"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          <g>
            <path d="M294 612 Q342 560 398 594 Q352 642 294 612 Z" fill="#EAF9E7" />
            <TrackEye cx={346} cy={598} r={19} pupilR={12} maxMove={7} pointer={pointer} />
          </g>

          <g transform="translate(344, 466) rotate(-22)">
            <rect x="-78" y="-82" width="156" height="162" rx="76" fill="url(#ghostGrad)" />
            <rect x="-78" y="0" width="156" height="80" rx="28" fill="url(#ghostGrad)" />
          </g>
          <TrackEye cx={320} cy={456} r={30} pupilR={15} pointer={pointer} />
          <TrackEye cx={374} cy={476} r={30} pupilR={15} pointer={pointer} />
        </g>

        <g>
          <circle cx="600" cy="765" r="245" fill="url(#sunGrad)" />
          <circle cx="445" cy="645" r="48" fill="#4CA771" opacity="0.55" />
          <circle cx="755" cy="645" r="48" fill="#4CA771" opacity="0.55" />
          <path
            d="M522 652 Q600 718 678 652"
            stroke="#013237"
            strokeWidth="9"
            strokeLinecap="round"
            fill="none"
          />
          <TrackEye cx={524} cy={596} r={54} pupilR={26} maxMove={22} pointer={pointer} />
          <TrackEye cx={676} cy={596} r={54} pupilR={26} maxMove={22} pointer={pointer} />
        </g>

        <g>
          <g transform="translate(946, 488) rotate(-18)">
            <rect x="-76" y="-88" width="152" height="176" rx="68" fill="url(#jellyGrad)" />
          </g>
          <TrackEye cx={936} cy={462} r={29} pupilR={14} pointer={pointer} />
          <TrackEye cx={956} cy={514} r={29} pupilR={14} pointer={pointer} />
        </g>
      </svg>

      <div className="pointer-events-none absolute inset-0 flex items-center justify-center px-6">
        <h1 className="animate-pop-in text-center text-4xl font-medium tracking-wide text-[#EAF9E7] drop-shadow-[0_6px_28px_rgba(1,50,55,0.65)] sm:text-5xl md:text-6xl">
          Piplet<span className="text-[#4CA771]">.</span>
        </h1>
      </div>

      <span className="pointer-events-none absolute right-6 bottom-5 rounded-full border border-[#EAF9E7]/20 bg-[#013237]/70 px-3 py-1 text-[11px] font-normal tracking-wide text-[#EAF9E7]/75 backdrop-blur-sm">
        {clickCount === 0
          ? "Click twice to enter →"
          : "Click once more to enter →"}
      </span>
    </div>
  );
}
