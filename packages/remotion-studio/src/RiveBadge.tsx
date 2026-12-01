import React, {useEffect, useRef} from 'react';
import {Rive} from '@rive-app/canvas';
import {useCurrentFrame, useVideoConfig} from 'remotion';

interface RiveBadgeProps {
  riveSrc?: string;
  emotion: string;
  accentColor: string;
}

/**
 * Renders a Rive state-machine canvas when a .riv file is provided,
 * and falls back cleanly to a zero-cost deterministic state pill otherwise.
 */
export const RiveBadge: React.FC<RiveBadgeProps> = ({
  riveSrc,
  emotion,
  accentColor,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();

  useEffect(() => {
    if (!riveSrc || !canvasRef.current) {
      return;
    }
    let active = true;
    let instance: Rive | null = null;
    try {
      instance = new Rive({
        src: riveSrc,
        canvas: canvasRef.current,
        autoplay: true,
        onLoad: () => {
          if (active && instance) {
            instance.resizeDrawingSurfaceToCanvas();
          }
        },
      });
    } catch {
      // Fallback visual stays visible underneath
    }
    return () => {
      active = false;
      instance?.cleanup();
    };
  }, [riveSrc]);

  const pulse = 0.72 + 0.28 * Math.sin((frame / Math.max(fps, 1)) * Math.PI * 3);

  return (
    <div
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 10,
        padding: '8px 14px',
        borderRadius: 999,
        background: 'rgba(15, 23, 42, 0.78)',
        border: `1.5px solid ${accentColor}`,
        color: '#F8FAFC',
        fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, sans-serif',
        fontSize: 16,
        fontWeight: 700,
        letterSpacing: '0.06em',
        textTransform: 'uppercase',
      }}
    >
      {riveSrc ? (
        <canvas
          ref={canvasRef}
          width={28}
          height={28}
          style={{width: 28, height: 28, borderRadius: '50%'}}
        />
      ) : (
        <span
          style={{
            width: 12,
            height: 12,
            borderRadius: '50%',
            backgroundColor: accentColor,
            opacity: pulse,
            boxShadow: `0 0 12px ${accentColor}`,
          }}
        />
      )}
      <span>STATE · {emotion}</span>
    </div>
  );
};
