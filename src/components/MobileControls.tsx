import { ArrowUp } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

export interface MobileInputState {
  moveX: number; // -1..1
  moveY: number; // -1..1 (up is -1 on screen, forward is +1 in game)
  jumpPressed: boolean;
  cameraYawDelta: number;
}

interface MobileControlsProps {
  inputRef: React.MutableRefObject<MobileInputState>;
  onRotateCameraStep?: () => void;
  hideCameraButton?: boolean;
  hideJumpButton?: boolean;
}

export function MobileControls({
  inputRef,
  hideJumpButton = false,
}: MobileControlsProps) {
  const baseRef = useRef<HTMLDivElement>(null);
  const knobRef = useRef<HTMLDivElement>(null);
  const activePointerId = useRef<number | null>(null);
  const [jumpActive, setJumpActive] = useState(false);
  const [isPortrait, setIsPortrait] = useState(() =>
    typeof window !== 'undefined' ? window.innerHeight > window.innerWidth : false
  );

  useEffect(() => {
    const updateOrientation = () => {
      setIsPortrait(window.innerHeight > window.innerWidth);
    };
    window.addEventListener('resize', updateOrientation);
    window.addEventListener('orientationchange', updateOrientation);
    return () => {
      window.removeEventListener('resize', updateOrientation);
      window.removeEventListener('orientationchange', updateOrientation);
    };
  }, []);

  const maxRadius = isPortrait ? 42 : 46;

  // Move o botão do joystick direto no DOM: sem re-render do React a cada toque (mais fluido no celular)
  const setKnob = (x: number, y: number) => {
    if (knobRef.current) knobRef.current.style.transform = `translate3d(${x}px, ${y}px, 0)`;
  };
  const deadzone = 0.1;

  const updateStick = (clientX: number, clientY: number) => {
    const el = baseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;

    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);

    if (dist > maxRadius) {
      dx = (dx / dist) * maxRadius;
      dy = (dy / dist) * maxRadius;
    }

    setKnob(dx, dy);

    const normX = dx / maxRadius;
    const normY = -dy / maxRadius; // up on screen = +1 forward
    const mag = Math.hypot(normX, normY);

    if (mag < deadzone) {
      inputRef.current.moveX = 0;
      inputRef.current.moveY = 0;
    } else {
      const scaled = (mag - deadzone) / (1 - deadzone);
      inputRef.current.moveX = (normX / mag) * Math.min(1, scaled);
      inputRef.current.moveY = (normY / mag) * Math.min(1, scaled);
    }
  };

  const resetStick = () => {
    activePointerId.current = null;
    setKnob(0, 0);
    inputRef.current.moveX = 0;
    inputRef.current.moveY = 0;
  };

  return (
    <>
      {/* Left: Virtual Analog Joystick in Mandatory Bottom Safe Zone (left: 16px, bottom: calc(108px + safe-area)) */}
      <div
        ref={baseRef}
        onPointerDown={(e) => {
          e.stopPropagation();
          if (activePointerId.current !== null) return;
          activePointerId.current = e.pointerId;
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          updateStick(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (activePointerId.current !== e.pointerId) return;
          updateStick(e.clientX, e.clientY);
        }}
        onPointerUp={(e) => {
          if (activePointerId.current === e.pointerId) {
            resetStick();
          }
        }}
        onPointerCancel={(e) => {
          if (activePointerId.current === e.pointerId) {
            resetStick();
          }
        }}
        onLostPointerCapture={(e) => {
          if (activePointerId.current === e.pointerId) {
            resetStick();
          }
        }}
        style={{
          bottom: 'calc(108px + env(safe-area-inset-bottom))',
          left: '16px',
        }}
        className={`pointer-events-auto touch-none-select fixed z-50 flex items-center justify-center rounded-full border-2 border-white/25 bg-slate-950/50 shadow-lg ${
          isPortrait ? 'h-[124px] w-[124px]' : 'h-[132px] w-[132px]'
        }`}
        aria-label="Joystick virtual de movimento"
      >
        <div className="pointer-events-none absolute inset-4 rounded-full border border-white/10" />
        <div
          ref={knobRef}
          className={`pointer-events-none rounded-full border-2 border-white/80 bg-white/90 shadow-md will-change-transform ${
            isPortrait ? 'h-12 w-12' : 'h-[52px] w-[52px]'
          }`}
        />
      </div>

      {/* Right: Isolated High-Contrast JUMP Button (right: 16px, bottom: calc(108px + safe-area)) */}
      {!hideJumpButton && (
        <button
          type="button"
          onPointerDown={(e) => {
            e.stopPropagation();
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            inputRef.current.jumpPressed = true;
            setJumpActive(true);
          }}
          onPointerUp={(e) => {
            e.stopPropagation();
            inputRef.current.jumpPressed = false;
            setJumpActive(false);
          }}
          onPointerCancel={() => {
            inputRef.current.jumpPressed = false;
            setJumpActive(false);
          }}
          onLostPointerCapture={() => {
            inputRef.current.jumpPressed = false;
            setJumpActive(false);
          }}
          onContextMenu={(e) => e.preventDefault()}
          style={{
            bottom: 'calc(108px + env(safe-area-inset-bottom))',
            right: '16px',
          }}
          className={`pointer-events-auto touch-none-select fixed z-[60] flex flex-col items-center justify-center rounded-full text-emerald-950 transition-transform duration-75 ${
            isPortrait ? 'h-[80px] w-[80px]' : 'h-[84px] w-[84px]'
          } ${jumpActive ? 'translate-y-[3px] bg-emerald-400 shadow-[0_2px_0_#149152]' : 'bg-emerald-400 shadow-[0_6px_0_#149152]'}`}
          aria-label="Pular"
        >
          <ArrowUp className="h-7 w-7 stroke-[3]" />
          <span className="font-display text-sm font-extrabold leading-none">Pular</span>
        </button>
      )}
    </>
  );
}

