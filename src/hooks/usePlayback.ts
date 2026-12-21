import { useCallback, useEffect, useRef, useState } from 'react';

export function usePlayback(totalTimeSec: number) {
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<0.5 | 1 | 2>(1);
  const lastFrameRef = useRef<number | null>(null);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(() =>
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setPrefersReducedMotion(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Clamp playhead when trajectory duration shrinks
  useEffect(() => {
    setCurrentTime((prev) => (prev > totalTimeSec ? totalTimeSec : prev));
  }, [totalTimeSec]);

  useEffect(() => {
    if (!isPlaying || totalTimeSec <= 0) {
      lastFrameRef.current = null;
      return;
    }

    let rafId = 0;
    const step = (now: number) => {
      if (lastFrameRef.current === null) {
        lastFrameRef.current = now;
      }
      const dt = Math.min(0.1, (now - lastFrameRef.current) / 1000) * playbackRate;
      lastFrameRef.current = now;

      setCurrentTime((prev) => {
        const next = prev + dt;
        if (next >= totalTimeSec) {
          setIsPlaying(false);
          return totalTimeSec;
        }
        return next;
      });

      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, playbackRate, totalTimeSec]);

  const togglePlay = useCallback(() => {
    if (totalTimeSec <= 0) return;
    if (prefersReducedMotion && !isPlaying) {
      // Honor reduced-motion by stepping smoothly to midpoint/end without rapid animation
      setCurrentTime((prev) => (prev >= totalTimeSec - 0.05 ? 0 : totalTimeSec));
      return;
    }
    setIsPlaying((playing) => {
      if (!playing) {
        setCurrentTime((prev) => (prev >= totalTimeSec - 0.02 ? 0 : prev));
      }
      return !playing;
    });
  }, [isPlaying, prefersReducedMotion, totalTimeSec]);

  const reset = useCallback(() => {
    setIsPlaying(false);
    setCurrentTime(0);
  }, []);

  const seek = useCallback(
    (timeSec: number) => {
      setIsPlaying(false);
      setCurrentTime(Math.max(0, Math.min(totalTimeSec, timeSec)));
    },
    [totalTimeSec],
  );

  return {
    currentTime,
    isPlaying,
    playbackRate,
    setPlaybackRate,
    togglePlay,
    reset,
    seek,
    prefersReducedMotion,
  };
}
