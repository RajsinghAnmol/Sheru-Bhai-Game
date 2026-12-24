import React, { useRef, useState } from 'react';
import { Camera, DoorOpen, Flashlight, Footprints, Hand } from 'lucide-react';

interface MobileControlsProps {
  onJoystick: (dx: number, dy: number) => void;
  onLookDelta: (dx: number, dy: number) => void;
  onInteract: () => void;
  onFlash: () => void;
  onHide: () => void;
  onToggleTorch: () => void;
  onSprintChange: (active: boolean) => void;
  flashReady: boolean;
  torchOn: boolean;
  hiding: boolean;
  nearWardrobe: boolean;
}

export function MobileControls({
  onJoystick,
  onLookDelta,
  onInteract,
  onFlash,
  onHide,
  onToggleTorch,
  onSprintChange,
  flashReady,
  torchOn,
  hiding,
  nearWardrobe,
}: MobileControlsProps) {
  const joyZoneRef = useRef<HTMLDivElement>(null);
  const joyIdRef = useRef<number | null>(null);
  const joyCenterRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const lookIdRef = useRef<number | null>(null);
  const lookLastRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [sprintHeld, setSprintHeld] = useState(false);

  const handleJoyStart = (e: React.TouchEvent) => {
    e.stopPropagation();
    const touch = e.changedTouches[0];
    if (!joyZoneRef.current) return;
    const r = joyZoneRef.current.getBoundingClientRect();
    joyIdRef.current = touch.identifier;
    joyCenterRef.current = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  };

  const handleJoyMove = (e: React.TouchEvent) => {
    e.stopPropagation();
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === joyIdRef.current) {
        let dx = t.clientX - joyCenterRef.current.x;
        let dy = t.clientY - joyCenterRef.current.y;
        const max = 40;
        const d = Math.hypot(dx, dy);
        if (d > max) {
          dx = (dx / d) * max;
          dy = (dy / d) * max;
        }
        setKnobOffset({ x: dx, y: dy });
        onJoystick(dx / max, dy / max);
      }
    }
  };

  const handleJoyEnd = (e: React.TouchEvent) => {
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === joyIdRef.current) {
        joyIdRef.current = null;
        setKnobOffset({ x: 0, y: 0 });
        onJoystick(0, 0);
      }
    }
  };

  const handleLookStart = (e: React.TouchEvent) => {
    const t = e.changedTouches[0];
    lookIdRef.current = t.identifier;
    lookLastRef.current = { x: t.clientX, y: t.clientY };
  };

  const handleLookMove = (e: React.TouchEvent) => {
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === lookIdRef.current) {
        const dx = t.clientX - lookLastRef.current.x;
        const dy = t.clientY - lookLastRef.current.y;
        lookLastRef.current = { x: t.clientX, y: t.clientY };
        onLookDelta(dx, dy);
      }
    }
  };

  const handleLookEnd = (e: React.TouchEvent) => {
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === lookIdRef.current) {
        lookIdRef.current = null;
      }
    }
  };

  const toggleSprint = () => {
    const next = !sprintHeld;
    setSprintHeld(next);
    onSprintChange(next);
  };

  return (
    <div className="fixed inset-0 z-20 pointer-events-none select-none">
      {/* Right-side invisible touch drag-to-look area */}
      <div
        className="absolute inset-y-0 right-0 left-[38%] pointer-events-auto touch-none"
        onTouchStart={handleLookStart}
        onTouchMove={handleLookMove}
        onTouchEnd={handleLookEnd}
        onTouchCancel={handleLookEnd}
      />

      {/* Left virtual thumbstick */}
      <div
        ref={joyZoneRef}
        className="absolute bottom-6 left-5 w-28 h-28 rounded-full border-2 border-[#f5c542]/45 bg-black/40 pointer-events-auto touch-none flex items-center justify-center"
        onTouchStart={handleJoyStart}
        onTouchMove={handleJoyMove}
        onTouchEnd={handleJoyEnd}
        onTouchCancel={handleJoyEnd}
      >
        <div
          className="w-11 h-11 rounded-full bg-[#f5c542]/90 border border-[#fff2bd] shadow-lg"
          style={{
            transform: `translate(${knobOffset.x}px, ${knobOffset.y}px)`,
          }}
        />
      </div>

      {/* Right ergonomic action thumb buttons */}
      <div className="absolute bottom-6 right-4 grid grid-cols-2 gap-2.5 pointer-events-auto">
        <button
          type="button"
          onTouchStart={(e) => {
            e.preventDefault();
            onInteract();
          }}
          onClick={onInteract}
          className="w-16 h-13 rounded-xl border border-[#f5c542]/70 bg-[#12100d]/90 text-[#f5c542] flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold active:scale-95"
        >
          <Hand className="w-4 h-4" />
          Use
        </button>

        <button
          type="button"
          onTouchStart={(e) => {
            e.preventDefault();
            onFlash();
          }}
          onClick={onFlash}
          className={`w-16 h-13 rounded-xl border flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold active:scale-95 ${
            flashReady
              ? 'border-[#38bdf8]/80 bg-[#0d1822]/90 text-[#bae6fd]'
              : 'border-white/20 bg-black/60 text-white/40'
          }`}
        >
          <Camera className="w-4 h-4" />
          Flash
        </button>

        <button
          type="button"
          onTouchStart={(e) => {
            e.preventDefault();
            onHide();
          }}
          onClick={onHide}
          className={`w-16 h-13 rounded-xl border flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold active:scale-95 ${
            hiding || nearWardrobe
              ? 'border-[#f5c542] bg-[#241b0c]/95 text-[#ffe394]'
              : 'border-white/20 bg-[#12100d]/85 text-white/75'
          }`}
        >
          <DoorOpen className="w-4 h-4" />
          {hiding ? 'Exit' : 'Hide'}
        </button>

        <button
          type="button"
          onTouchStart={(e) => {
            e.preventDefault();
            onToggleTorch();
          }}
          onClick={onToggleTorch}
          className={`w-16 h-13 rounded-xl border flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold active:scale-95 ${
            torchOn
              ? 'border-[#f5c542]/70 bg-[#1a150b]/90 text-[#f5c542]'
              : 'border-white/20 bg-black/60 text-white/50'
          }`}
        >
          <Flashlight className="w-4 h-4" />
          Torch
        </button>

        <button
          type="button"
          onTouchStart={(e) => {
            e.preventDefault();
            toggleSprint();
          }}
          onClick={toggleSprint}
          className={`col-span-2 h-11 rounded-xl border flex items-center justify-center gap-1.5 text-xs font-bold active:scale-95 ${
            sprintHeld
              ? 'border-[#f5c542] bg-[#f5c542] text-[#141005]'
              : 'border-white/25 bg-[#12100d]/85 text-[#f3ead6]'
          }`}
        >
          <Footprints className="w-4 h-4" />
          {sprintHeld ? 'Sprint On' : 'Tap to Sprint'}
        </button>
      </div>
    </div>
  );
}
