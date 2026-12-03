import React, { useEffect, useRef, useState } from 'react';
import { ShieldCheck, Volume2, VolumeX } from 'lucide-react';
import { soundFx } from '../lib/soundFx';
import type { GamePhase } from '../types';

interface FlightCanvasProps {
  phase: GamePhase;
  roundNumber: number;
  currentMultiplier: number;
  waitingEndsAt: number;
  flightElapsedMs: number;
  serverSeedHash: string;
  lastCrashMultiplier: number | null;
}

export const FlightCanvas: React.FC<FlightCanvasProps> = ({
  phase,
  roundNumber,
  currentMultiplier,
  waitingEndsAt,
  flightElapsedMs,
  serverSeedHash,
  lastCrashMultiplier,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [soundOn, setSoundOn] = useState(false);
  const [countdownPct, setCountdownPct] = useState(100);

  // Sync live state to refs for smooth 60fps requestAnimationFrame loop
  const stateRef = useRef({
    phase,
    currentMultiplier,
    flightElapsedMs,
    lastCrashAtMs: 0,
    prevPhase: phase,
    sunAngle: 0,
    propellerAngle: 0,
    localFlightStart: Date.now(),
  });

  useEffect(() => {
    const s = stateRef.current;
    if (s.prevPhase !== phase) {
      if (phase === 'flying') {
        s.localFlightStart = Date.now() - flightElapsedMs;
        soundFx.startFlightEngine();
      } else if (phase === 'crashed') {
        s.lastCrashAtMs = Date.now();
        soundFx.playCrash();
      } else {
        soundFx.stopFlightEngine();
      }
      s.prevPhase = phase;
    }
    if (phase === 'flying') {
      soundFx.updateFlightPitch(currentMultiplier);
    }
    s.phase = phase;
    s.currentMultiplier = currentMultiplier;
    s.flightElapsedMs = flightElapsedMs;
  }, [phase, currentMultiplier, flightElapsedMs]);

  useEffect(() => {
    return () => {
      soundFx.stopFlightEngine();
    };
  }, []);

  // Countdown bar updater during waiting phase
  useEffect(() => {
    if (phase !== 'waiting') {
      setCountdownPct(0);
      return;
    }
    const interval = setInterval(() => {
      const remaining = Math.max(0, waitingEndsAt - Date.now());
      setCountdownPct(Math.min(100, (remaining / 5500) * 100));
    }, 30);
    return () => clearInterval(interval);
  }, [phase, waitingEndsAt]);

  // 60fps HTML5 Canvas animation loop
  useEffect(() => {
    let rafId = 0;

    const drawPlane = (
      ctx: CanvasRenderingContext2D,
      x: number,
      y: number,
      angleRad: number,
      propPhase: number
    ) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angleRad);

      // Subtle red glow behind aircraft
      const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 46);
      glow.addColorStop(0, 'rgba(229, 9, 20, 0.38)');
      glow.addColorStop(1, 'rgba(229, 9, 20, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, 46, 0, Math.PI * 2);
      ctx.fill();

      // Tail stabilizer
      ctx.fillStyle = '#B80710';
      ctx.beginPath();
      ctx.moveTo(-24, -2);
      ctx.lineTo(-34, -15);
      ctx.lineTo(-20, -14);
      ctx.lineTo(-14, -2);
      ctx.closePath();
      ctx.fill();

      // Main fuselage (crimson red)
      ctx.fillStyle = '#E50914';
      ctx.beginPath();
      ctx.moveTo(-26, 2);
      ctx.quadraticCurveTo(-8, -9, 22, -5);
      ctx.quadraticCurveTo(30, -2, 30, 3);
      ctx.quadraticCurveTo(18, 9, -22, 6);
      ctx.closePath();
      ctx.fill();

      // White racing stripe on fuselage
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-18, 2.5);
      ctx.lineTo(18, 0.5);
      ctx.stroke();

      // Cockpit canopy
      ctx.fillStyle = '#E2E8F0';
      ctx.beginPath();
      ctx.moveTo(0, -6);
      ctx.quadraticCurveTo(9, -12, 16, -4);
      ctx.closePath();
      ctx.fill();

      // Lower wing & landing wheel strut
      ctx.fillStyle = '#FF2A36';
      ctx.beginPath();
      ctx.moveTo(-4, 1);
      ctx.lineTo(10, 1);
      ctx.lineTo(4, 10);
      ctx.lineTo(-9, 9);
      ctx.closePath();
      ctx.fill();

      // Nose cone
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(29, 0.5, 3.2, 0, Math.PI * 2);
      ctx.fill();

      // Spinning propeller blade blur
      const bladeLen = 14 * (0.45 + 0.55 * Math.abs(Math.sin(propPhase)));
      ctx.strokeStyle = 'rgba(255,255,255,0.88)';
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(31, -bladeLen);
      ctx.lineTo(31, bladeLen);
      ctx.stroke();

      ctx.restore();
    };

    const render = () => {
      const canvas = canvasRef.current;
      const container = containerRef.current;
      if (canvas && container) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const w = container.clientWidth;
        const h = container.clientHeight;
        if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
          canvas.width = Math.floor(w * dpr);
          canvas.height = Math.floor(h * dpr);
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.save();
          ctx.scale(dpr, dpr);

          // Deep slate radar stage background
          ctx.fillStyle = '#0F172A';
          ctx.fillRect(0, 0, w, h);

          const s = stateRef.current;
          s.sunAngle += s.phase === 'flying' ? 0.0045 : 0.0015;
          s.propellerAngle += 0.55;

          // 2. Signature Spribe rotating radial sunbeams from bottom-left origin
          const originX = 48;
          const originY = h - 36;
          ctx.save();
          ctx.translate(originX, originY);
          ctx.rotate(s.sunAngle);
          const rayCount = 18;
          const maxRadius = Math.hypot(w, h) * 1.2;
          for (let i = 0; i < rayCount; i++) {
            const a0 = (i * Math.PI * 2) / rayCount;
            const a1 = a0 + Math.PI / rayCount;
            ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 255, 255, 0.018)' : 'rgba(0, 0, 0, 0)';
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.arc(0, 0, maxRadius, a0, a1);
            ctx.closePath();
            ctx.fill();
          }
          ctx.restore();

          // 3. Subtle grid axes (left & bottom telemetry rails)
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(originX, 16);
          ctx.lineTo(originX, originY);
          ctx.lineTo(w - 16, originY);
          ctx.stroke();

          // Axis tick dots
          ctx.fillStyle = 'rgba(148, 163, 184, 0.45)';
          for (let i = 1; i <= 5; i++) {
            const ty = originY - ((originY - 30) * i) / 5;
            ctx.beginPath();
            ctx.arc(originX - 8, ty, 2, 0, Math.PI * 2);
            ctx.fill();
          }
          for (let i = 1; i <= 7; i++) {
            const tx = originX + ((w - originX - 30) * i) / 7;
            ctx.beginPath();
            ctx.arc(tx, originY + 10, 2, 0, Math.PI * 2);
            ctx.fill();
          }

          // 4. Flight curve & plane rendering
          if (s.phase === 'flying') {
            const elapsedSec = Math.max(0.05, (Date.now() - s.localFlightStart) / 1000);
            // Smooth progress along X/Y up to ~8s, then gently oscillates/cruises at upper-right altitude
            const rawProgress = Math.min(1, elapsedSec / 7.5);
            const cruiseOscY = elapsedSec > 7.5 ? Math.sin((elapsedSec - 7.5) * 1.9) * 14 : 0;
            const cruiseOscX = elapsedSec > 7.5 ? Math.cos((elapsedSec - 7.5) * 1.3) * 8 : 0;

            const endX = originX + (w - originX - 96) * Math.pow(rawProgress, 0.85) + cruiseOscX;
            const endY = originY - (originY - 72) * Math.pow(rawProgress, 1.35) + cruiseOscY;

            // Control point creates signature upward sweeping exponential curve
            const cpX = originX + (endX - originX) * 0.58;
            const cpY = originY - (originY - endY) * 0.14;

            // Translucent crimson area fill under flight curve
            const areaGrad = ctx.createLinearGradient(0, endY, 0, originY);
            areaGrad.addColorStop(0, 'rgba(229, 9, 20, 0.36)');
            areaGrad.addColorStop(1, 'rgba(229, 9, 20, 0.02)');

            ctx.fillStyle = areaGrad;
            ctx.beginPath();
            ctx.moveTo(originX, originY);
            ctx.quadraticCurveTo(cpX, cpY, endX, endY);
            ctx.lineTo(endX, originY);
            ctx.closePath();
            ctx.fill();

            // Glowing crimson flight line
            ctx.strokeStyle = '#E50914';
            ctx.lineWidth = 3.5;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(originX, originY);
            ctx.quadraticCurveTo(cpX, cpY, endX, endY);
            ctx.stroke();

            // Compute tangent angle at curve end for realistic aircraft pitch
            const dx = endX - cpX;
            const dy = endY - cpY;
            const angle = Math.max(-0.48, Math.min(-0.08, Math.atan2(dy, dx)));
            drawPlane(ctx, endX, endY, angle, s.propellerAngle);
          } else if (s.phase === 'crashed') {
            // Plane zooms off top-right after crash
            const sinceCrashSec = (Date.now() - s.lastCrashAtMs) / 1000;
            if (sinceCrashSec < 1.2) {
              const flyX = w - 96 + sinceCrashSec * 360;
              const flyY = 72 - sinceCrashSec * 190;
              drawPlane(ctx, flyX, flyY, -0.45, s.propellerAngle);
            }
          } else {
            // Waiting phase: parked red plane idling at runway origin
            drawPlane(ctx, originX + 18, originY - 12, -0.06, s.propellerAngle * 0.4);
          }

          ctx.restore();
        }
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const toggleSound = () => {
    const next = !soundOn;
    soundFx.setEnabled(next);
    setSoundOn(next);
  };

  const displayMult = phase === 'crashed' && lastCrashMultiplier ? lastCrashMultiplier : currentMultiplier;

  return (
    <div
      ref={containerRef}
      className="relative w-full h-[235px] sm:h-[360px] rounded-2xl overflow-hidden border border-slate-200 shadow-md bg-[#0F172A] select-none"
    >
      <canvas ref={canvasRef} className="w-full h-full block" />

      {/* Top Overlay Controls: Round ID & Audio Toggle */}
      <div className="absolute top-2.5 sm:top-3 left-3 sm:left-4 right-3 sm:right-4 flex items-center justify-between pointer-events-none">
        <div className="inline-flex items-center gap-2 text-xs text-slate-400 bg-[#12141B]/80 backdrop-blur px-2.5 py-1.5 rounded-md border border-white/[0.07]">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
          <span className="font-mono tabular-nums">Round #{roundNumber}</span>
          {serverSeedHash && (
            <span className="hidden sm:inline text-slate-500 font-mono">
              · Hash {serverSeedHash.slice(0, 10)}...
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={toggleSound}
          className="pointer-events-auto min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-[#12141B]/85 hover:bg-[#1C1F2A] border border-white/10 text-slate-300 hover:text-white transition-colors cursor-pointer"
          aria-label={soundOn ? 'Mute game audio' : 'Enable game audio'}
          title={soundOn ? 'Mute game audio' : 'Enable game audio'}
        >
          {soundOn ? <Volume2 className="w-4 h-4 text-emerald-400" /> : <VolumeX className="w-4 h-4" />}
        </button>
      </div>

      {/* Center Multiplier / Phase HUD */}
      <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none px-4">
        {phase === 'waiting' && (
          <div className="flex flex-col items-center text-center max-w-xs w-full">
            <span className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-300 mb-2">
              Waiting for next round
            </span>
            <div className="w-full h-2 bg-white/10 rounded-full overflow-hidden mb-2">
              <div
                className="h-full bg-[#E50914] transition-[width] duration-75"
                style={{ width: `${countdownPct}%` }}
              />
            </div>
            <span className="text-xs text-slate-400 font-mono tabular-nums">
              Place your bets ({(countdownPct * 0.055).toFixed(1)}s)
            </span>
          </div>
        )}

        {phase === 'flying' && (
          <div className="flex flex-col items-center">
            <div
              className="font-mono text-5xl sm:text-7xl font-extrabold tracking-tight text-white tabular-nums"
              style={{ textShadow: '0 4px 28px rgba(0,0,0,0.85)' }}
            >
              {displayMult.toFixed(2)}x
            </div>
          </div>
        )}

        {phase === 'crashed' && (
          <div className="flex flex-col items-center text-center">
            <span className="text-base sm:text-xl font-display font-bold tracking-wider uppercase text-white mb-1 drop-shadow">
              Flew Away!
            </span>
            <div
              className="font-mono text-5xl sm:text-7xl font-extrabold tracking-tight text-[#E50914] tabular-nums"
              style={{ textShadow: '0 4px 28px rgba(229,9,20,0.35)' }}
            >
              {displayMult.toFixed(2)}x
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
