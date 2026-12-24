import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  ChevronRight,
  Flashlight,
  Map as MapIcon,
  Pause,
  Play,
  Skull,
  Smartphone,
  Volume2,
  VolumeX,
  ZoomIn,
} from 'lucide-react';
import { MobileControls } from './components/MobileControls';
import { CUTSCENE, MISSIONS, SHERU_SCARE_IMG, formatTime } from './game/constants';
import { HudSnapshot, SheruGameEngine } from './game/engine';

const INITIAL_SNAP: HudSnapshot = {
  mode: 'disclaimer',
  selectedMission: 0,
  elapsed: 0,
  stamina: 100,
  flashCd: 0,
  torchOn: true,
  hiding: false,
  nearWardrobe: false,
  pointerLocked: false,
  danger: 0,
  objTitle: 'Black Money Audit',
  objMain: '',
  objSub: '',
  prompt: '',
  subtitle: '',
  won: false,
  muted: false,
  highGfx: true,
  brightness: 100,
  showMinimap: false,
  showcaseHorror: false,
  showcaseZoom: false,
  sheruDist: 30,
  sheruChasing: false,
  exitReady: false,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<SheruGameEngine | null>(null);
  const minimapRef = useRef<HTMLCanvasElement>(null);

  const [snap, setSnap] = useState<HudSnapshot>(INITIAL_SNAP);
  const [cutIdx, setCutIdx] = useState(0);
  const [flashWhite, setFlashWhite] = useState(false);
  const [isTouch, setIsTouch] = useState(false);
  const [isPortraitPhone, setIsPortraitPhone] = useState(false);
  const [hideRotateTip, setHideRotateTip] = useState(false);

  const showcaseTouchX = useRef<number | null>(null);

  useEffect(() => {
    const check = () => {
      const touch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
      setIsTouch(touch);
      setIsPortraitPhone(touch && window.innerHeight > window.innerWidth && window.innerWidth < 640);
    };
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const engine = new SheruGameEngine(mount, (nextSnap) => {
      setSnap(nextSnap);
    });
    engine.onFlashFx = () => {
      setFlashWhite(true);
      window.setTimeout(() => setFlashWhite(false), 95);
    };
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    engineRef.current?.setMinimapCanvas(minimapRef.current);
  }, [snap.showMinimap, snap.mode]);

  const handleStartCutscene = () => {
    setCutIdx(0);
    engineRef.current?.startCutscene();
  };

  const handleNextCutscene = () => {
    const next = cutIdx + 1;
    if (next >= CUTSCENE.length) {
      engineRef.current?.startGame();
    } else {
      setCutIdx(next);
      engineRef.current?.speakCutsceneLine(next);
    }
  };

  const dangerOpacity =
    snap.mode === 'playing' && snap.danger > 0.05 ? Math.min(0.88, snap.danger * 0.92) : 0;

  return (
    <div
      className="relative w-screen h-screen overflow-hidden bg-[#050304] text-[#f6f2e9]"
      onTouchStart={(e) => {
        if (snap.mode === 'menu') showcaseTouchX.current = e.changedTouches[0].clientX;
      }}
      onTouchMove={(e) => {
        if (snap.mode === 'menu' && showcaseTouchX.current !== null) {
          const cx = e.changedTouches[0].clientX;
          engineRef.current?.addLookDelta(cx - showcaseTouchX.current, 0);
          showcaseTouchX.current = cx;
        }
      }}
      onTouchEnd={() => {
        showcaseTouchX.current = null;
      }}
    >
      {/* Isolated WebGL Mount */}
      <div ref={mountRef} className="fixed inset-0 z-0" />

      {/* GPU-Composited Danger / Horror Vignette (no expensive box-shadow repaints!) */}
      <div
        className="fixed inset-0 z-10 pointer-events-none"
        style={{
          background:
            'radial-gradient(circle at center, transparent 42%, rgba(0, 0, 0, 0.58) 100%)',
        }}
      />
      <div
        className="fixed inset-0 z-10 pointer-events-none transition-opacity duration-150 will-change-[opacity]"
        style={{
          opacity: dangerOpacity,
          background:
            'radial-gradient(circle at center, transparent 36%, rgba(195, 14, 14, 0.78) 100%)',
        }}
      />

      {/* Wardrobe Slats */}
      {snap.mode === 'playing' && snap.hiding && (
        <div className="fixed inset-0 z-10 pointer-events-none wardrobe-slats" />
      )}

      {/* Camera Flash Burst */}
      <div
        className={`fixed inset-0 z-50 pointer-events-none bg-white transition-opacity duration-200 ${
          flashWhite ? 'opacity-90' : 'opacity-0'
        }`}
      />

      {/* ==================== FULL-SCREEN TERRIFYING JUMPSCARE ==================== */}
      {snap.mode === 'jumpscare' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black overflow-hidden">
          <img
            src={SHERU_SCARE_IMG}
            alt="Sheru Bhai jumpscare"
            className="w-full h-full object-cover scale-115 animate-bounce"
            style={{
              filter: 'contrast(1.32) saturate(1.28) brightness(1.06)',
              animationDuration: '0.11s',
            }}
          />
          <div
            className="fixed inset-0 pointer-events-none"
            style={{
              background:
                'radial-gradient(circle, rgba(220,20,20,0.12) 25%, rgba(165,0,0,0.74) 100%)',
            }}
          />
          <div
            className="fixed bottom-12 left-1/2 -translate-x-1/2 text-center font-bold text-2xl sm:text-4xl text-[#ffd56b] tracking-wider uppercase drop-shadow-[0_4px_20px_rgba(0,0,0,1)]"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Tadban Tadban! Khel Khatam!
          </div>
        </div>
      )}

      {/* ==================== DISCLAIMER SCREEN (Atmospheric Horror Poster!) ==================== */}
      {snap.mode === 'disclaimer' && (
        <div className="fixed inset-0 z-30 flex items-center justify-center p-5 bg-[#060405] overflow-hidden">
          <img
            src={SHERU_SCARE_IMG}
            alt="Sheru Bhai"
            className="fixed inset-0 w-full h-full object-cover object-top opacity-42 scale-105"
          />
          <div className="fixed inset-0 bg-gradient-to-t from-[#060405] via-[#060405]/72 to-[#060405]/55" />

          <div className="relative z-10 w-full max-w-lg text-center">
            <div className="text-[11px] font-semibold tracking-[0.22em] text-[#e85d4a]">
              Survival Horror-Comedy · Headphone Recommended
            </div>
            <h1
              className="mt-2 text-4xl sm:text-6xl font-bold text-[#f5c542] tracking-wide drop-shadow-[0_6px_30px_rgba(0,0,0,0.95)]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Sheru Ki Raat
            </h1>
            <p className="mt-1 text-sm italic text-[#e8dec9]">
              "Arban tarban... million, grazillion, trillion dollar."
            </p>
            <div className="mt-2 text-xs font-semibold tracking-[0.16em] text-[#ffe394]">
              Made by Anmol Raj Singh
            </div>

            <div className="mt-6 rounded-xl border border-[#f5c542]/35 bg-[#0c090a]/92 p-6 shadow-2xl text-center">
              <p className="text-sm leading-relaxed text-[#dfd5c2]">
                <strong className="text-[#f5c542]">Warning:</strong>{' '}
                <em>Sheru Ki Raat</em> contains loud roars, spoken dialogues, sudden jumpscares, and
                flashing lights inside the dark 12-wing <strong className="text-white">Sheru Mahal</strong>.
                Works seamlessly on both phone and PC.
              </p>
              <button
                type="button"
                onClick={() => engineRef.current?.enterStudioMenu()}
                className="mt-5 inline-flex items-center justify-center gap-2 rounded-lg bg-[#f5c542] px-6 py-3 text-sm font-bold text-[#140f04] hover:bg-[#ffd466] transition-colors cursor-pointer"
              >
                Enter Sheru Mahal
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== HORROR CORRIDOR SHOWCASE MENU ==================== */}
      {snap.mode === 'menu' && (
        <>
          <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-4 sm:p-8 lg:flex-row lg:items-center lg:bg-gradient-to-r lg:from-[#080506]/95 lg:via-[#080506]/65 lg:to-transparent">
            <div className="pointer-events-auto w-full max-w-[435px] max-h-[82vh] overflow-y-auto rounded-xl border border-[#f5c542]/35 bg-[#0b0809]/92 p-4 sm:p-5 shadow-2xl">
              <div className="text-[11px] font-semibold tracking-[0.14em] text-[#ffe394]">
                Made by Anmol Raj Singh
              </div>
              <h1
                className="mt-1 text-2xl sm:text-3xl font-bold text-[#f5c542]"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Sheru Ki Raat
              </h1>
              <p className="text-xs sm:text-sm text-[#d4cab7] mt-0.5">
                You asked one question too many. Now escape before he catches you.
              </p>

              <div className="mt-4 text-[11px] font-semibold text-[#f5c542] tracking-wider">
                Select Mission
              </div>
              <div className="mt-2 grid gap-2">
                {MISSIONS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => engineRef.current?.selectMission(m.id)}
                    className={`w-full text-left rounded-lg border px-3 py-2.5 transition-colors cursor-pointer ${
                      snap.selectedMission === m.id
                        ? 'border-[#f5c542] bg-[#f5c542]/16'
                        : 'border-white/12 bg-white/[0.04] hover:border-[#f5c542]/50'
                    }`}
                  >
                    <div className="text-xs sm:text-sm font-bold text-[#f5c542]">{m.title}</div>
                    <div className="text-[11px] sm:text-xs text-[#d0c7b6] mt-0.5">{m.desc}</div>
                  </button>
                ))}
              </div>

              {!isTouch && (
                <div className="mt-4 grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px] text-[#d5cbb8] border-t border-white/10 pt-3">
                  <div><span className="font-mono text-[#f5c542] font-bold mr-1.5">WASD</span>Move</div>
                  <div><span className="font-mono text-[#f5c542] font-bold mr-1.5">Mouse</span>Look / Drag</div>
                  <div><span className="font-mono text-[#f5c542] font-bold mr-1.5">Shift</span>Sprint</div>
                  <div><span className="font-mono text-[#f5c542] font-bold mr-1.5">E</span>Interact</div>
                  <div><span className="font-mono text-[#f5c542] font-bold mr-1.5">F</span>Camera Flash</div>
                  <div><span className="font-mono text-[#f5c542] font-bold mr-1.5">H</span>Hide in Closet</div>
                  <div><span className="font-mono text-[#f5c542] font-bold mr-1.5">T</span>Torch On/Off</div>
                  <div><span className="font-mono text-[#f5c542] font-bold mr-1.5">M / Esc</span>Map &amp; Pause</div>
                </div>
              )}

              <div className="mt-4 flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={handleStartCutscene}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#f5c542] px-5 py-2.5 text-sm font-bold text-[#140f04] hover:bg-[#ffd466] transition-colors cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  Start Interview
                </button>
                <button
                  type="button"
                  onClick={() => engineRef.current?.startGame()}
                  className="inline-flex items-center justify-center rounded-lg border border-[#f5c542]/45 bg-white/[0.06] px-4 py-2.5 text-sm font-semibold text-[#f3ead6] hover:bg-white/[0.12] transition-colors cursor-pointer"
                >
                  Skip Intro
                </button>
              </div>
            </div>

            <div className="hidden lg:block self-start text-right rounded-lg border border-[#f5c542]/30 bg-[#0b0809]/88 px-4 py-2.5 text-xs">
              <div className="font-bold text-[#f5c542] tracking-wide">
                Sheru Bhai · Live Horror Boss
              </div>
              <div className="text-[#c9c0ae] mt-0.5">
                Boss Walk · Side &amp; Back Views · Horror Chase Lunge
              </div>
              <div className="text-[#9e9688] mt-0.5">Drag to spin 360° around Sheru Bhai</div>
            </div>
          </div>

          <div className="fixed bottom-4 right-4 z-30 flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => engineRef.current?.speakSampleDialogue()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#e05242]/60 bg-[#1a0a0a]/92 px-3 py-2 text-xs font-semibold text-[#ffd7cf] hover:border-[#ff6b57] cursor-pointer whitespace-nowrap"
            >
              <Volume2 className="w-3.5 h-3.5 text-[#ff6b57]" />
              Arban Tarban Voice
            </button>
            <button
              type="button"
              onClick={() => engineRef.current?.toggleShowcaseHorror()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#f5c542]/45 bg-[#100c0d]/92 px-3 py-2 text-xs font-semibold text-[#f3ead6] hover:border-[#f5c542] cursor-pointer whitespace-nowrap"
            >
              <Skull className="w-3.5 h-3.5 text-[#ef4444]" />
              {snap.showcaseHorror ? 'Calm Boss Look' : 'Horror Chase Look'}
            </button>
            <button
              type="button"
              onClick={() => engineRef.current?.toggleShowcaseZoom()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#f5c542]/45 bg-[#100c0d]/92 px-3 py-2 text-xs font-semibold text-[#f3ead6] hover:border-[#f5c542] cursor-pointer whitespace-nowrap"
            >
              <ZoomIn className="w-3.5 h-3.5 text-[#f5c542]" />
              {snap.showcaseZoom ? 'Full Body' : 'Face Close-Up'}
            </button>
          </div>
          {snap.subtitle && (
            <div className="fixed bottom-16 left-1/2 -translate-x-1/2 z-30 max-w-[90vw] rounded-lg border border-[#e05242]/50 bg-black/90 px-4 py-2 text-center text-xs sm:text-sm font-semibold text-[#ffe8ba]">
              {snap.subtitle}
            </div>
          )}
        </>
      )}

      {/* ==================== INTRO CUTSCENE ==================== */}
      {snap.mode === 'cutscene' && (
        <div className="fixed inset-0 z-30 flex items-end justify-center p-4 sm:p-8 bg-gradient-to-t from-black/92 via-black/35 to-transparent">
          <div className="w-full max-w-2xl rounded-xl border border-[#f5c542]/70 bg-[#0d090a]/96 p-5 sm:p-6 shadow-2xl">
            <div className="text-xs font-bold tracking-wider text-[#f5c542]">
              {CUTSCENE[cutIdx].speaker}
            </div>
            <p className="mt-2.5 text-base sm:text-lg leading-relaxed text-[#f6f2e9]">
              {CUTSCENE[cutIdx].line}
            </p>
            <div className="mt-5 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => engineRef.current?.startGame()}
                className="rounded-lg border border-white/20 bg-white/[0.06] px-4 py-2 text-xs sm:text-sm font-semibold text-[#f3ead6] hover:bg-white/[0.12] cursor-pointer"
              >
                Skip Intro
              </button>
              <span className="hidden sm:inline text-[11px] font-semibold text-[#ffe394]">
                Made by Anmol Raj Singh
              </span>
              <button
                type="button"
                onClick={handleNextCutscene}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#f5c542] px-5 py-2 text-xs sm:text-sm font-bold text-[#140f04] hover:bg-[#ffd466] cursor-pointer"
              >
                {cutIdx + 1 >= CUTSCENE.length ? 'Run!' : 'Next'}
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== ACTIVE GAMEPLAY HUD ==================== */}
      {snap.mode === 'playing' && (
        <>
          <div className="fixed inset-0 z-10 pointer-events-none film-scanlines" />

          {/* Optional portrait phone landscape recommendation (like mankiraat.com!) */}
          {isPortraitPhone && !hideRotateTip && (
            <div className="fixed top-2 left-1/2 -translate-x-1/2 z-40 flex items-center gap-2 rounded-lg border border-[#f5c542]/50 bg-[#0d0a08]/95 px-3 py-1.5 text-[11px] text-[#ffe394]">
              <Smartphone className="w-3.5 h-3.5 rotate-90" />
              <span>Rotate sideways for best view</span>
              <button
                type="button"
                onClick={() => setHideRotateTip(true)}
                className="ml-1 text-white/60 hover:text-white cursor-pointer"
              >
                ×
              </button>
            </div>
          )}

          <div className="fixed inset-0 z-20 pointer-events-none">
            {/* Top Left REC + Objective */}
            <div className="absolute top-3 left-3 sm:top-4 sm:left-4 max-w-[270px] sm:max-w-[330px]">
              <div className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-black/78 px-3 py-1.5 font-mono text-xs sm:text-sm font-semibold tabular-nums">
                <span className="text-[#ef4444]">REC</span>
                <span className="text-white/40">·</span>
                <span>{formatTime(snap.elapsed)}</span>
              </div>

              <div className="mt-2 rounded-lg border border-[#f5c542]/40 bg-[#0c0908]/88 px-3 py-2">
                <div className="text-[10px] font-bold tracking-wider text-[#f5c542]">
                  {snap.objTitle}
                </div>
                <div className="text-xs sm:text-sm font-semibold text-white mt-0.5 leading-snug">
                  {snap.objMain}
                </div>
                <div className="hidden sm:block text-[11px] text-[#c7beae] mt-0.5">
                  {snap.objSub}
                </div>
              </div>
            </div>

            {/* Top Center Credit (desktop) */}
            <div className="hidden md:block absolute top-4 left-1/2 -translate-x-1/2 rounded-lg border border-[#f5c542]/30 bg-black/75 px-3.5 py-1.5 font-mono text-[11px] font-semibold tracking-wider text-[#ffe394] whitespace-nowrap">
              Made by Anmol Raj Singh
            </div>

            {/* Top Right Actions */}
            <div className="absolute top-3 right-3 sm:top-4 sm:right-4 flex items-center gap-2 pointer-events-auto">
              <button
                type="button"
                onClick={() => engineRef.current?.toggleMute()}
                aria-label={snap.muted ? 'Unmute audio' : 'Mute audio'}
                className="inline-flex items-center justify-center rounded-lg border border-[#f5c542]/40 bg-black/80 p-2 text-white hover:border-[#f5c542] cursor-pointer"
              >
                {snap.muted ? <VolumeX className="w-4 h-4 text-white/60" /> : <Volume2 className="w-4 h-4 text-[#f5c542]" />}
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.toggleMinimap()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#f5c542]/40 bg-black/80 px-2.5 py-2 text-xs font-semibold text-white hover:border-[#f5c542] cursor-pointer"
              >
                <MapIcon className="w-3.5 h-3.5 text-[#f5c542]" />
                <span className="hidden sm:inline">Map</span>
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.pauseGame()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#f5c542]/40 bg-black/80 px-2.5 py-2 text-xs font-semibold text-white hover:border-[#f5c542] cursor-pointer"
              >
                <Pause className="w-3.5 h-3.5 text-[#f5c542]" />
                <span className="hidden sm:inline">Pause</span>
              </button>
            </div>

            {/* Minimap */}
            {snap.showMinimap && (
              <div className="absolute top-14 right-3 sm:top-16 sm:right-4 rounded-lg border border-[#f5c542]/45 bg-[#09080a]/94 p-1.5">
                <canvas ref={minimapRef} width={168} height={168} className="block w-36 h-36 sm:w-[168px] sm:h-[168px]" />
                <div className="mt-1 flex items-center justify-between text-[10px] text-[#c7beae] px-0.5">
                  <span>You: Blue</span>
                  <span>Sheru: Red</span>
                </div>
              </div>
            )}

            {/* Center Crosshair */}
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full border-2 border-white/80" />

            {/* Interact Prompt */}
            {snap.prompt && (
              <div className="absolute top-[57%] left-1/2 -translate-x-1/2 rounded-lg border border-[#f5c542] bg-[#0e0c08]/94 px-4 py-1.5 text-xs sm:text-sm font-bold text-[#f5c542] whitespace-nowrap shadow-xl">
                {snap.prompt}
              </div>
            )}

            {/* Spoken Dialogue Subtitles */}
            {snap.subtitle && (
              <div className="absolute bottom-36 sm:bottom-24 left-1/2 -translate-x-1/2 max-w-[90vw] rounded-lg border border-[#e05242]/50 bg-black/90 px-4 py-2 text-center text-xs sm:text-sm font-semibold text-[#ffe8ba]">
                {snap.subtitle}
              </div>
            )}

            {/* Bottom Bars */}
            <div className={`absolute ${isTouch ? 'top-28 left-3' : 'bottom-4 left-4'} w-44 sm:w-56 rounded-lg border border-white/15 bg-black/78 p-2.5`}>
              <div className="flex justify-between text-[10px] font-semibold text-[#e6dfd2] tabular-nums mb-1">
                <span>Stamina</span>
                <span>{Math.round(snap.stamina)}%</span>
              </div>
              <div className="h-1.5 rounded-full bg-white/15 overflow-hidden mb-2">
                <div
                  className="h-full bg-[#f5c542] transition-all duration-75"
                  style={{ width: `${snap.stamina}%` }}
                />
              </div>
              <div className="flex justify-between text-[10px] font-semibold text-[#e6dfd2] tabular-nums mb-1">
                <span>Camera Flash</span>
                <span>{snap.flashCd <= 0 ? 'Ready' : `${Math.ceil(snap.flashCd)}s`}</span>
              </div>
              <div className="h-1.5 rounded-full bg-white/15 overflow-hidden">
                <div
                  className="h-full bg-[#38bdf8] transition-all duration-75"
                  style={{ width: `${Math.max(0, 100 - (snap.flashCd / 8) * 100)}%` }}
                />
              </div>
            </div>

            {/* PC Bottom-Right Key Hints */}
            {!isTouch && (
              <div className="absolute bottom-4 right-4 flex items-center gap-2 text-[11px] font-medium">
                <span className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 bg-black/78 ${snap.torchOn ? 'border-[#f5c542]/70 text-[#f5c542]' : 'border-white/20 text-white/60'}`}>
                  <Flashlight className="w-3.5 h-3.5" /> T · Torch {snap.torchOn ? 'On' : 'Off'}
                </span>
                <span className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 bg-black/78 ${snap.flashCd <= 0 ? 'border-[#38bdf8]/70 text-[#bae6fd]' : 'border-white/20 text-white/50'}`}>
                  <Camera className="w-3.5 h-3.5" /> F · Flash
                </span>
                <span className={`rounded-md border px-2.5 py-1.5 bg-black/78 ${snap.nearWardrobe || snap.hiding ? 'border-[#f5c542] text-[#f5c542]' : 'border-white/20 text-white/65'}`}>
                  H · {snap.hiding ? 'Exit' : 'Hide'}
                </span>
                {!snap.pointerLocked && (
                  <span className="rounded-md border border-white/20 bg-black/78 px-2.5 py-1.5 text-white/75">
                    Click or drag to look
                  </span>
                )}
              </div>
            )}
          </div>

          {isTouch && (
            <MobileControls
              onJoystick={(dx, dy) => engineRef.current?.setJoystick(dx, dy)}
              onLookDelta={(dx, dy) => engineRef.current?.addLookDelta(dx, dy)}
              onInteract={() => engineRef.current?.triggerInteract()}
              onFlash={() => engineRef.current?.triggerFlash()}
              onHide={() => engineRef.current?.triggerHide()}
              onToggleTorch={() => engineRef.current?.toggleTorch()}
              onSprintChange={(active) => engineRef.current?.setMobileSprint(active)}
              flashReady={snap.flashCd <= 0}
              torchOn={snap.torchOn}
              hiding={snap.hiding}
              nearWardrobe={snap.nearWardrobe}
            />
          )}
        </>
      )}

      {/* ==================== PAUSE MODAL ==================== */}
      {snap.mode === 'paused' && (
        <div className="fixed inset-0 z-30 flex items-center justify-center p-5 bg-black/86">
          <div className="w-full max-w-md rounded-xl border border-[#f5c542]/45 bg-[#0e0b0c] p-6 shadow-2xl text-center">
            <h2
              className="text-2xl font-bold text-[#f5c542]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Interview Paused
            </h2>
            <p className="mt-1 text-xs text-[#cfc6b6]">
              Sheru Bhai is stalking inside Sheru Mahal.
            </p>

            <div className="mt-5 text-left">
              <div className="flex justify-between text-xs text-[#e6dfd2] mb-1.5 tabular-nums">
                <span>Brightness</span>
                <span>{snap.brightness}%</span>
              </div>
              <input
                type="range"
                min={65}
                max={200}
                value={snap.brightness}
                onChange={(e) => engineRef.current?.setBrightness(Number(e.target.value))}
                className="w-full accent-[#f5c542]"
              />
            </div>

            <div className="mt-4 flex items-center justify-between text-xs">
              <span className="text-[#e6dfd2]">Graphics Quality</span>
              <button
                type="button"
                onClick={() => engineRef.current?.toggleGraphics()}
                className="rounded-lg border border-[#f5c542]/45 bg-white/[0.06] px-3 py-1.5 font-semibold text-[#f5c542] cursor-pointer"
              >
                {snap.highGfx ? 'Ultra (Shadows + Sharp)' : 'Fast (Smooth Mobile)'}
              </button>
            </div>

            <div className="mt-6 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => engineRef.current?.resumeGame()}
                className="rounded-lg bg-[#f5c542] px-5 py-2.5 text-sm font-bold text-[#140f04] hover:bg-[#ffd466] cursor-pointer"
              >
                Resume
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.returnToMenu()}
                className="rounded-lg border border-[#f5c542]/45 bg-white/[0.06] px-4 py-2.5 text-sm font-semibold text-[#f3ead6] hover:bg-white/[0.12] cursor-pointer"
              >
                Main Menu
              </button>
            </div>
            <div className="mt-4 text-[11px] font-semibold tracking-wider text-[#ffe394]">
              Made by Anmol Raj Singh
            </div>
          </div>
        </div>
      )}

      {/* ==================== END SCREEN ==================== */}
      {snap.mode === 'ended' && (
        <div className="fixed inset-0 z-30 flex items-center justify-center p-5 bg-black/90">
          <div className="w-full max-w-md rounded-xl border border-[#f5c542]/45 bg-[#0e0b0c] p-6 shadow-2xl text-center">
            <div className="text-xs font-bold tracking-[0.16em] text-[#f5c542]">
              {snap.won ? 'Escaped' : 'Caught by Sheru Bhai'}
            </div>
            <h1
              className="mt-2 text-2xl sm:text-3xl font-bold text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {snap.won ? 'Breaking News: You Escaped!' : 'Sheru Bhai Caught You!'}
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-[#dfd5c0]">
              {snap.won
                ? 'You survived the dark 12-wing Sheru Mahal and exposed Sheru Bhai!'
                : '"Tadban tadban! Camera aur mic dono yahin chhod de!"'}
            </p>
            <div className="mt-3 font-mono text-sm font-semibold text-[#f5c542] tabular-nums">
              Time · {formatTime(snap.elapsed)}
            </div>
            <div className="mt-6 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => engineRef.current?.startGame()}
                className="rounded-lg bg-[#f5c542] px-5 py-2.5 text-sm font-bold text-[#140f04] hover:bg-[#ffd466] cursor-pointer"
              >
                Play Again
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.returnToMenu()}
                className="rounded-lg border border-[#f5c542]/45 bg-white/[0.06] px-4 py-2.5 text-sm font-semibold text-[#f3ead6] hover:bg-white/[0.12] cursor-pointer"
              >
                Showcase Menu
              </button>
            </div>
            <div className="mt-4 text-[11px] font-semibold tracking-wider text-[#ffe394]">
              Made by Anmol Raj Singh
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
