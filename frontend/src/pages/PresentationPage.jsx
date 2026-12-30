import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import confetti from 'canvas-confetti';
import {
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  RotateCcw,
  Shuffle,
  Sparkles,
  Volume2,
  VolumeX,
  Maximize2,
  Minimize2,
  LogOut,
  RefreshCw,
  Dices,
  Timer,
  Loader2,
  Radio,
  HeartHandshake,
  Sun,
  Moon,
} from 'lucide-react';
import { BackgroundCanvas } from '../components/BackgroundCanvas.jsx';
import { GlowingEnvelope } from '../components/GlowingEnvelope.jsx';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';
import { useFullscreen } from '../hooks/useFullscreen.js';
import { useAmbientAudio } from '../hooks/useAmbientAudio.js';
import { api } from '../services/api.js';

const DEFAULT_DISPLAY_SECONDS = 60; // 1 minute per message

function formatTimer(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function fireSubtleConfetti(intensity = 'normal') {
  const colors = ['#7c3aed', '#a855f7', '#ec4899', '#f472b6', '#f59e0b'];
  if (intensity === 'finale') {
    confetti({ particleCount: 90, spread: 88, origin: { y: 0.6 }, colors, gravity: 0.78 });
    setTimeout(() => {
      confetti({ particleCount: 50, angle: 60, spread: 60, origin: { x: 0.1, y: 0.7 }, colors });
      confetti({ particleCount: 50, angle: 120, spread: 60, origin: { x: 0.9, y: 0.7 }, colors });
    }, 320);
    return;
  }
  confetti({
    particleCount: 48,
    spread: 68,
    startVelocity: 32,
    origin: { y: 0.58 },
    colors,
    scalar: 0.9,
  });
}

function shuffleLocal(list) {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function PresentationPage() {
  useDocumentTitle('SECRET BOX — Live Reveal');
  const navigate = useNavigate();
  const { isFullscreen, enterFullscreen, exitFullscreen, toggleFullscreen } = useFullscreen();
  const { enabled: musicEnabled, toggle: toggleMusic, stopAudio } = useAmbientAudio();

  const [mode, setMode] = useState('intro');
  const [deck, setDeck] = useState([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [seenIds, setSeenIds] = useState(() => new Set());
  const [isPaused, setIsPaused] = useState(false);

  const [displaySeconds, setDisplaySeconds] = useState(DEFAULT_DISPLAY_SECONDS);
  const [timeLeft, setTimeLeft] = useState(DEFAULT_DISPLAY_SECONDS);

  const [stage, setStage] = useState('sealed');
  const [typedCount, setTypedCount] = useState(0);

  const [syncNotice, setSyncNotice] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [availableCount, setAvailableCount] = useState(null);
  const [error, setError] = useState('');
  const [projectorTheme, setProjectorTheme] = useState(() => {
    try {
      return localStorage.getItem('secret_box_projector_theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  const isDark = projectorTheme === 'dark';

  const toggleProjectorTheme = useCallback(() => {
    setProjectorTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      try {
        localStorage.setItem('secret_box_projector_theme', next);
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const confettiFiredForIdRef = useRef(null);
  const markedViewedRef = useRef(new Set());
  const deckRef = useRef(deck);
  deckRef.current = deck;
  const currentMessage = deck[currentIndex] || null;

  const showTransientNotice = useCallback((text) => {
    setSyncNotice(text);
    setTimeout(() => {
      setSyncNotice((prev) => (prev === text ? '' : prev));
    }, 3200);
  }, []);

  const resetRevealState = useCallback(() => {
    confettiFiredForIdRef.current = null;
    setTypedCount(0);
    setIsPaused(false);
    setTimeLeft(displaySeconds);
    setStage('sealed');
  }, [displaySeconds]);

  // Automatically mark a message as viewed in DB once it is revealed on screen
  useEffect(() => {
    if (mode !== 'playing' || stage !== 'revealed' || !currentMessage) return;
    if (currentMessage.isViewed || markedViewedRef.current.has(currentMessage.id)) return;
    markedViewedRef.current.add(currentMessage.id);
    api.updateMessage(currentMessage.id, { isViewed: true }).catch(() => {});
  }, [mode, stage, currentMessage]);

  useEffect(() => {
    let mounted = true;
    const loadCount = () => {
      api
        .getLiveCount()
        .then((res) => {
          if (mounted && typeof res?.count === 'number') setAvailableCount(res.count);
        })
        .catch(() => {});
    };
    loadCount();
    const interval = setInterval(loadCount, 5000);
    return () => {
      mounted = false;
      clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    return () => {
      stopAudio();
    };
  }, [stopAudio]);

  const startPresentation = async () => {
    setError('');
    setMode('loading');
    await enterFullscreen();
    try {
      const res = await api.getLiveMessages();
      const list = Array.isArray(res?.data) ? res.data : [];
      if (list.length === 0) {
        setDeck([]);
        setMode('waiting');
        return;
      }
      setDeck(list);
      setCurrentIndex(0);
      setSeenIds(new Set([list[0].id]));
      resetRevealState();
      setMode('playing');
    } catch (err) {
      setError(err.message || 'Unable to load messages.');
      setMode('intro');
    }
  };

  const syncLiveUpdates = useCallback(
    async (manual = false) => {
      if (mode !== 'playing' && mode !== 'waiting' && mode !== 'ending') return;
      if (manual) setSyncing(true);
      try {
        const res = await api.getLiveMessages();
        const serverMessages = Array.isArray(res?.data) ? res.data : [];
        const serverMap = new Map(serverMessages.map((m) => [m.id, m]));
        setAvailableCount(serverMessages.length);

        const prevDeck = deckRef.current;

        if (mode === 'waiting') {
          if (serverMessages.length > 0) {
            setDeck(serverMessages);
            setCurrentIndex(0);
            setSeenIds(new Set([serverMessages[0].id]));
            resetRevealState();
            setMode('playing');
            showTransientNotice('New secret arrived!');
          } else if (manual) {
            showTransientNotice('Waiting for the first secret...');
          }
          return;
        }

        const currentId = prevDeck[currentIndex]?.id;
        const updated = [];
        let removedCount = 0;

        for (const item of prevDeck) {
          if (serverMap.has(item.id)) {
            updated.push(serverMap.get(item.id));
          } else if (mode === 'playing' && item.id === currentId) {
            // Keep the currently revealed message on screen until its timer finishes
            // (it is no longer in serverMap because it was just auto-marked viewed).
            updated.push({ ...item, isViewed: true });
          } else if (item.isViewed && markedViewedRef.current.has(item.id)) {
            // Keep messages already shown earlier in this session so Previous still works
            updated.push(item);
          } else {
            removedCount += 1;
          }
        }

        const existingIds = new Set(updated.map((m) => m.id));
        const brandNew = serverMessages.filter((m) => !existingIds.has(m.id));
        const nextDeck = [...updated, ...brandNew];

        setDeck(nextDeck);

        if (nextDeck.length === 0) {
          setCurrentIndex(0);
          setMode('waiting');
          return;
        }

        if (mode === 'ending' && brandNew.length > 0) {
          setCurrentIndex(updated.length);
          setSeenIds((prev) => {
            const next = new Set(prev);
            next.add(brandNew[0].id);
            return next;
          });
          resetRevealState();
          setMode('playing');
          showTransientNotice(`+${brandNew.length} new secret${brandNew.length > 1 ? 's' : ''}!`);
          return;
        }

        if (currentId) {
          const newIdx = nextDeck.findIndex((m) => m.id === currentId);
          if (newIdx !== -1 && newIdx !== currentIndex) {
            setCurrentIndex(newIdx);
          } else if (newIdx === -1) {
            setCurrentIndex(Math.min(currentIndex, nextDeck.length - 1));
            resetRevealState();
          }
        }

        if (brandNew.length > 0) {
          showTransientNotice(`+${brandNew.length} new secret${brandNew.length > 1 ? 's' : ''} queued`);
        } else if (removedCount > 0) {
          showTransientNotice(`Synced (${removedCount} removed).`);
        } else if (manual) {
          showTransientNotice(brandNew.length === 0 ? 'No new unviewed messages.' : 'Up to date.');
        }
      } catch {
        if (manual) showTransientNotice('Could not refresh right now.');
      } finally {
        if (manual) setSyncing(false);
      }
    },
    [mode, currentIndex, resetRevealState, showTransientNotice]
  );

  useEffect(() => {
    if (mode !== 'playing' && mode !== 'waiting' && mode !== 'ending') return undefined;
    const interval = setInterval(() => syncLiveUpdates(false), 5000);
    return () => clearInterval(interval);
  }, [mode, syncLiveUpdates]);

  useEffect(() => {
    if (mode !== 'playing' || isPaused || stage !== 'sealed' || !currentMessage) return undefined;
    const timer = setTimeout(() => setStage('opening'), 950);
    return () => clearTimeout(timer);
  }, [mode, isPaused, stage, currentMessage]);

  useEffect(() => {
    if (mode !== 'playing' || isPaused || stage !== 'opening' || !currentMessage) return undefined;
    const timer = setTimeout(() => setStage('revealed'), 900);
    return () => clearTimeout(timer);
  }, [mode, isPaused, stage, currentMessage]);

  useEffect(() => {
    if (mode !== 'playing' || isPaused || stage !== 'revealed' || !currentMessage) return undefined;
    const total = currentMessage.messageText.length;

    if (typedCount < total) {
      const step = total > 240 ? 3 : total > 120 ? 2 : 1;
      const delay = total > 240 ? 16 : total > 120 ? 20 : 26;
      const timer = setTimeout(() => setTypedCount((p) => Math.min(total, p + step)), delay);
      return () => clearTimeout(timer);
    }

    if (currentMessage.isSpecial && confettiFiredForIdRef.current !== currentMessage.id) {
      confettiFiredForIdRef.current = currentMessage.id;
      fireSubtleConfetti('normal');
    }

    return undefined;
  }, [mode, isPaused, stage, currentMessage, typedCount]);

  useEffect(() => {
    if (
      mode !== 'playing' ||
      isPaused ||
      stage !== 'revealed' ||
      !currentMessage ||
      displaySeconds <= 0 ||
      typedCount < currentMessage.messageText.length
    ) {
      return undefined;
    }

    if (timeLeft <= 0) {
      if (currentIndex + 1 < deck.length) {
        const nextIdx = currentIndex + 1;
        setCurrentIndex(nextIdx);
        const nextMsg = deck[nextIdx];
        if (nextMsg) {
          setSeenIds((prev) => {
            const next = new Set(prev);
            next.add(nextMsg.id);
            return next;
          });
        }
        resetRevealState();
      } else {
        setMode('ending');
      }
      return undefined;
    }

    const tick = setTimeout(() => setTimeLeft((p) => Math.max(0, p - 1)), 1000);
    return () => clearTimeout(tick);
  }, [
    mode,
    isPaused,
    stage,
    currentMessage,
    displaySeconds,
    typedCount,
    timeLeft,
    currentIndex,
    deck,
    resetRevealState,
  ]);

  useEffect(() => {
    if (mode === 'ending') fireSubtleConfetti('finale');
  }, [mode]);

  const goToIndex = useCallback(
    (index) => {
      if (deck.length === 0) {
        setMode('waiting');
        return;
      }
      if (index >= deck.length) {
        setMode('ending');
        return;
      }
      const bounded = Math.max(0, index);
      setCurrentIndex(bounded);
      const target = deck[bounded];
      if (target) {
        setSeenIds((prev) => {
          const next = new Set(prev);
          next.add(target.id);
          return next;
        });
      }
      resetRevealState();
    },
    [deck, resetRevealState]
  );

  const handleNext = useCallback(() => {
    if (mode !== 'playing') return;
    if (stage === 'sealed') {
      setStage('opening');
      return;
    }
    if (stage === 'opening') {
      setStage('revealed');
      return;
    }
    if (stage === 'revealed' && currentMessage && typedCount < currentMessage.messageText.length) {
      setTypedCount(currentMessage.messageText.length);
      return;
    }
    goToIndex(currentIndex + 1);
  }, [mode, stage, currentMessage, typedCount, currentIndex, goToIndex]);

  const handlePrev = useCallback(() => {
    if (mode === 'ending' && deck.length > 0) {
      setMode('playing');
      goToIndex(deck.length - 1);
      return;
    }
    if (currentIndex > 0) goToIndex(currentIndex - 1);
  }, [mode, deck.length, currentIndex, goToIndex]);

  const handleTogglePause = useCallback(() => {
    if (mode !== 'playing') return;
    setIsPaused((p) => !p);
  }, [mode]);

  const handleCycleDuration = useCallback(() => {
    setDisplaySeconds((prev) => {
      const next = prev === 60 ? 30 : prev === 30 ? 0 : 60;
      setTimeLeft(next);
      return next;
    });
  }, []);

  const handleShuffle = useCallback(() => {
    if (deck.length < 2) return;
    const shuffled = shuffleLocal(deck);
    setDeck(shuffled);
    setCurrentIndex(0);
    setSeenIds(new Set([shuffled[0].id]));
    resetRevealState();
    setMode('playing');
    showTransientNotice('Messages shuffled!');
  }, [deck, resetRevealState, showTransientNotice]);

  const handleRandomSurprise = useCallback(async () => {
    try {
      const res = await api.getRandomLive(Array.from(seenIds));
      const pick = res?.data;
      if (!pick) {
        showTransientNotice('No messages yet.');
        return;
      }
      const prevDeck = deckRef.current;
      const existingIdx = prevDeck.findIndex((m) => m.id === pick.id);
      if (existingIdx !== -1) {
        setCurrentIndex(existingIdx);
      } else {
        const nextDeck = [...prevDeck, pick];
        setDeck(nextDeck);
        setCurrentIndex(nextDeck.length - 1);
      }
      setSeenIds((prev) => {
        const next = new Set(prev);
        next.add(pick.id);
        return next;
      });
      resetRevealState();
      setMode('playing');
      showTransientNotice('Random surprise!');
    } catch {
      showTransientNotice('Could not pick a surprise.');
    }
  }, [seenIds, resetRevealState, showTransientNotice]);

  const handleRestart = useCallback(() => {
    if (deck.length === 0) {
      setMode('waiting');
      return;
    }
    setCurrentIndex(0);
    setSeenIds(new Set([deck[0].id]));
    resetRevealState();
    setMode('playing');
  }, [deck, resetRevealState]);

  const handleExit = useCallback(async () => {
    stopAudio();
    await exitFullscreen();
    navigate('/admin');
  }, [stopAudio, exitFullscreen, navigate]);

  useEffect(() => {
    const onKeyDown = (e) => {
      const target = e.target;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handlePrev();
      } else if (e.key === ' ' || e.code === 'Space') {
        if (mode === 'playing') {
          e.preventDefault();
          handleTogglePause();
        }
      } else if (e.key === 'Escape') {
        if (!document.fullscreenElement) {
          e.preventDefault();
          handleExit();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode, handleNext, handlePrev, handleTogglePause, handleExit]);

  const remainingInQueue = Math.max(0, deck.length - (currentIndex + 1));
  const timerProgress =
    displaySeconds > 0
      ? Math.min(100, Math.max(0, ((displaySeconds - timeLeft) / displaySeconds) * 100))
      : 0;

  return (
    <div
      className={`relative flex min-h-screen flex-col justify-between overflow-hidden select-none transition-colors duration-300 ${
        isDark
          ? 'bg-neutral-950 text-white'
          : 'bg-white text-black'
      }`}
    >
      {isDark ? (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 bg-[radial-gradient(circle_at_top,_rgba(139,92,246,0.18),_transparent_55%)]"
        />
      ) : (
        <BackgroundCanvas intensity="cinema" />
      )}

      {(mode === 'playing' || mode === 'waiting' || mode === 'ending') && (
        <header className="relative z-20 flex items-center justify-between px-5 py-4 sm:px-8">
          <div className="flex items-center gap-3">
            <span
              className={`font-display text-sm font-semibold tracking-[0.2em] sm:text-base ${
                isDark ? 'text-white' : 'text-black'
              }`}
            >
              SECRET BOX
            </span>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium ${
                isDark
                  ? 'border-emerald-400/30 bg-emerald-500/15 text-emerald-300'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-700'
              }`}
            >
              <Radio className="h-3 w-3 animate-pulse" />
              Live Sync
            </span>
            {mode === 'playing' && (
              <span
                className={`rounded-full border px-3 py-1 font-mono text-xs ${
                  isDark
                    ? 'border-white/20 bg-white/10 text-white'
                    : 'border-neutral-300 bg-neutral-100 text-black'
                }`}
              >
                {currentIndex + 1} / {deck.length}
              </span>
            )}
            {mode === 'playing' && remainingInQueue > 0 && (
              <span
                className={`hidden rounded-full border px-3 py-1 text-xs sm:inline-flex ${
                  isDark
                    ? 'border-white/20 bg-white/10 text-white/90'
                    : 'border-neutral-300 bg-neutral-100 text-black'
                }`}
              >
                {remainingInQueue} waiting next
              </span>
            )}
            {isPaused && mode === 'playing' && (
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium ${
                  isDark
                    ? 'border-amber-400/30 bg-amber-500/15 text-amber-200'
                    : 'border-amber-300 bg-amber-50 text-amber-900'
                }`}
              >
                <Pause className="h-3 w-3" />
                Paused
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {syncNotice && (
              <motion.span
                initial={{ opacity: 0, x: 10 }}
                animate={{ opacity: 1, x: 0 }}
                className={`hidden rounded-full border px-3 py-1 text-xs font-medium md:inline-flex ${
                  isDark
                    ? 'border-emerald-400/30 bg-emerald-500/15 text-emerald-300'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                }`}
              >
                {syncNotice}
              </motion.span>
            )}
            <button
              type="button"
              onClick={toggleProjectorTheme}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                isDark
                  ? 'border-white/20 bg-white/10 text-white hover:bg-white/20'
                  : 'border-neutral-300 bg-white text-black hover:bg-neutral-100'
              }`}
              title={isDark ? 'Switch to White Theme' : 'Switch to Dark Theme'}
            >
              {isDark ? <Sun className="h-3.5 w-3.5 text-amber-300" /> : <Moon className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{isDark ? 'White' : 'Dark'}</span>
            </button>
            <button
              type="button"
              onClick={() => syncLiveUpdates(true)}
              disabled={syncing}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                isDark
                  ? 'border-white/20 bg-white/10 text-white hover:bg-white/20'
                  : 'border-neutral-300 bg-white text-black hover:bg-neutral-100'
              }`}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Sync</span>
            </button>
            <button
              type="button"
              onClick={handleExit}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                isDark
                  ? 'border-white/20 bg-white/10 text-white hover:bg-white/20'
                  : 'border-neutral-300 bg-white text-black hover:bg-neutral-100'
              }`}
              title="Back to Admin (Esc)"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Exit</span>
            </button>
          </div>
        </header>
      )}

      <main className="relative z-10 flex flex-1 flex-col items-center justify-center px-5 py-8 sm:px-10">
        <AnimatePresence mode="wait">
          {mode === 'intro' && (
            <motion.div
              key="intro"
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 1.04 }}
              transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
              className="flex w-full max-w-3xl flex-col items-center text-center"
            >
              <h1
                className={`font-display text-5xl font-semibold tracking-[0.14em] sm:text-6xl lg:text-7xl ${
                  isDark ? 'text-white' : 'text-black'
                }`}
              >
                SECRET BOX
              </h1>
              <p
                className={`mt-4 max-w-xl font-display text-lg italic sm:text-2xl ${
                  isDark ? 'text-white/85' : 'text-black/80'
                }`}
              >
                &ldquo;Tonight, some secrets will finally be heard.&rdquo;
              </p>

              <div className="my-10 sm:my-12">
                <GlowingEnvelope size="md" glowColor="rgba(167, 139, 250, 0.32)" />
              </div>

              {error && (
                <p className="mb-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-700">
                  {error}
                </p>
              )}

              <button
                type="button"
                onClick={startPresentation}
                className="btn-primary px-10 py-4 text-base tracking-wider shadow-glow-lg sm:text-lg"
              >
                <Sparkles className="h-5 w-5" />
                <span>START THE REVEAL</span>
              </button>

              {availableCount !== null && (
                <p className={`mt-4 font-mono text-xs ${isDark ? 'text-white/75' : 'text-black/70'}`}>
                  {availableCount} new unpresented secret{availableCount === 1 ? '' : 's'} ready • stays{' '}
                  {displaySeconds === 0 ? 'manual' : `${displaySeconds}s each`}
                </p>
              )}

              <div className="mt-7 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={toggleProjectorTheme}
                  className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${
                    isDark
                      ? 'border-white/25 bg-white/10 text-white hover:bg-white/20'
                      : 'border-neutral-300 bg-white text-black hover:bg-neutral-100'
                  }`}
                >
                  {isDark ? (
                    <Sun className="h-3.5 w-3.5 text-amber-300" />
                  ) : (
                    <Moon className="h-3.5 w-3.5 text-black" />
                  )}
                  <span>{isDark ? 'Theme: Dark (White Text)' : 'Theme: White (Black Text)'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleCycleDuration}
                  className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${
                    isDark
                      ? 'border-white/25 bg-white/10 text-white hover:bg-white/20'
                      : 'border-neutral-300 bg-white text-black hover:bg-neutral-100'
                  }`}
                >
                  <Timer className={`h-3.5 w-3.5 ${isDark ? 'text-violet-300' : 'text-amethyst'}`} />
                  <span>
                    Stay time: {displaySeconds === 60 ? '1 min' : displaySeconds === 30 ? '30s' : 'Manual'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={toggleMusic}
                  className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${
                    isDark
                      ? 'border-white/25 bg-white/10 text-white hover:bg-white/20'
                      : 'border-neutral-300 bg-white text-black hover:bg-neutral-100'
                  }`}
                >
                  {musicEnabled ? (
                    <Volume2 className={`h-3.5 w-3.5 ${isDark ? 'text-violet-300' : 'text-amethyst'}`} />
                  ) : (
                    <VolumeX className={`h-3.5 w-3.5 ${isDark ? 'text-white/70' : 'text-black/60'}`} />
                  )}
                  <span>{musicEnabled ? 'Music On' : 'Music Off'}</span>
                </button>
              </div>
            </motion.div>
          )}

          {mode === 'loading' && (
            <motion.div
              key="loading"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="flex flex-col items-center gap-4 text-amethyst"
            >
              <Loader2 className="h-9 w-9 animate-spin" />
              <p className="font-display text-lg italic text-plum">Opening the Secret Box...</p>
            </motion.div>
          )}

          {mode === 'waiting' && (
            <motion.div
              key="waiting"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className={`max-w-lg rounded-3xl border px-8 py-12 text-center shadow-xl ${
                isDark
                  ? 'border-white/15 bg-neutral-900/95 text-white'
                  : 'border-neutral-200 bg-white text-black'
              }`}
            >
              <GlowingEnvelope size="sm" className="mx-auto mb-6" />
              <h2 className={`font-display text-2xl font-semibold ${isDark ? 'text-white' : 'text-black'}`}>
                No new secrets waiting yet
              </h2>
              <p className={`mt-3 text-sm leading-relaxed ${isDark ? 'text-white/75' : 'text-black/75'}`}>
                Only new, unpresented messages appear here. As soon as someone submits a new
                secret, it will automatically show up and stay for{' '}
                {displaySeconds === 60 ? '1 minute' : `${displaySeconds}s`}.
              </p>
              <div
                className={`mt-6 flex items-center justify-center gap-2 text-xs font-medium ${
                  isDark ? 'text-emerald-300' : 'text-emerald-700'
                }`}
              >
                <Radio className="h-3.5 w-3.5 animate-pulse" />
                <span>Listening live every 5 seconds</span>
              </div>
            </motion.div>
          )}

          {mode === 'playing' && currentMessage && (
            <motion.div
              key={currentMessage.id}
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 1.03, y: -16 }}
              transition={{ duration: 0.48, ease: [0.22, 1, 0.36, 1] }}
              className="flex w-full max-w-5xl flex-col items-center justify-center text-center"
            >
              <AnimatePresence mode="wait">
                {(stage === 'sealed' || stage === 'opening') && (
                  <motion.div
                    key="envelope-phase"
                    initial={{ opacity: 0, y: 26, scale: 0.88 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, scale: 1.08, y: -20 }}
                    transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
                    className="flex flex-col items-center"
                  >
                    <p className="mb-10 text-xs font-semibold uppercase tracking-[0.34em] text-amethyst">
                      {stage === 'sealed' ? 'A secret just arrived...' : 'Opening...'}
                    </p>
                    <GlowingEnvelope size="lg" isOpen={stage === 'opening'} isPaused={isPaused} />
                  </motion.div>
                )}

                {stage === 'revealed' && (
                  <motion.div
                    key="revealed-card"
                    initial={{ opacity: 0, y: 36, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -22, scale: 0.97 }}
                    transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
                    className={`relative w-full overflow-hidden rounded-[2rem] border px-8 py-14 shadow-2xl sm:px-16 sm:py-20 lg:px-24 lg:py-24 ${
                      isDark
                        ? 'border-white/15 bg-neutral-900/95 text-white'
                        : 'border-neutral-200 bg-white text-black'
                    }`}
                  >
                    {displaySeconds > 0 && (
                      <div className={`absolute inset-x-0 top-0 h-1.5 ${isDark ? 'bg-white/10' : 'bg-neutral-200'}`}>
                        <div
                          className="h-full bg-gradient-to-r from-violet-600 via-purple-500 to-pink-500 transition-all duration-1000 ease-linear"
                          style={{ width: `${timerProgress}%` }}
                        />
                      </div>
                    )}

                    <blockquote
                      className={`mx-auto max-w-4xl whitespace-pre-wrap font-display text-3xl font-medium italic leading-[1.45] sm:text-4xl md:text-5xl ${
                        isDark ? 'text-white' : 'text-black'
                      }`}
                    >
                      &ldquo;{currentMessage.messageText.slice(0, typedCount)}
                      {typedCount < currentMessage.messageText.length && (
                        <span className="ml-0.5 inline-block h-[0.9em] w-[2px] animate-pulse bg-amethyst align-middle" />
                      )}
                      {typedCount >= currentMessage.messageText.length && <>&rdquo;</>}
                    </blockquote>

                    <AnimatePresence>
                      {currentMessage.receiverName && typedCount >= currentMessage.messageText.length && (
                        <motion.p
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.45 }}
                          className={`mt-8 inline-flex items-center gap-2 rounded-full border px-5 py-1.5 text-base sm:text-lg ${
                            isDark
                              ? 'border-pink-400/30 bg-pink-500/15 text-white'
                              : 'border-pink-300 bg-pink-50 text-black'
                          }`}
                        >
                          <HeartHandshake className="h-4.5 w-4.5 text-blush" />
                          <span>
                            For{' '}
                            <strong className={`font-semibold ${isDark ? 'text-white' : 'text-black'}`}>
                              {currentMessage.receiverName}
                            </strong>
                          </span>
                        </motion.p>
                      )}
                    </AnimatePresence>

                    {displaySeconds > 0 && typedCount >= currentMessage.messageText.length && (
                      <div className="mt-10 flex items-center justify-center">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-1.5 font-mono text-xs ${
                            isDark
                              ? 'border-white/20 bg-white/10 text-white/90'
                              : 'border-neutral-300 bg-neutral-100 text-black'
                          }`}
                        >
                          <Timer className={`h-3.5 w-3.5 ${isDark ? 'text-violet-300' : 'text-amethyst'}`} />
                          <span>
                            {isPaused ? 'Paused at ' : 'Next in '}
                            {formatTimer(timeLeft)}
                          </span>
                        </span>
                      </div>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          )}

          {mode === 'ending' && (
            <motion.div
              key="ending"
              initial={{ opacity: 0, scale: 0.94, y: 18 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
              className={`relative max-w-3xl rounded-[2rem] border px-8 py-14 text-center shadow-2xl sm:px-14 ${
                isDark
                  ? 'border-white/15 bg-neutral-900/95 text-white'
                  : 'border-neutral-200 bg-white text-black'
              }`}
            >
              <div
                className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-1 text-xs font-medium uppercase tracking-[0.2em] ${
                  isDark
                    ? 'border-emerald-400/30 bg-emerald-500/15 text-emerald-300'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                }`}
              >
                <Radio className="h-3.5 w-3.5 animate-pulse" />
                <span>All caught up — listening live</span>
              </div>

              <h2
                className={`mt-7 font-display text-3xl font-semibold italic leading-snug sm:text-4xl lg:text-5xl ${
                  isDark ? 'text-white' : 'text-black'
                }`}
              >
                &ldquo;Every secret had a story. Every message made this class more special.&rdquo;
              </h2>

              <p
                className={`mt-6 font-mono text-xs uppercase tracking-widest ${
                  isDark ? 'text-white/75' : 'text-black/70'
                }`}
              >
                {deck.length} secret{deck.length === 1 ? '' : 's'} shown • new messages appear automatically
              </p>

              <div className="mt-10 flex flex-wrap items-center justify-center gap-3.5">
                <button
                  type="button"
                  onClick={() => syncLiveUpdates(true)}
                  className="btn-primary px-8 py-3.5 text-sm"
                >
                  <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
                  <span>Check for New Secrets</span>
                </button>
                <button
                  type="button"
                  onClick={handleExit}
                  className={`inline-flex items-center justify-center gap-2 rounded-full border px-6 py-3.5 text-sm font-medium transition ${
                    isDark
                      ? 'border-white/25 bg-white/10 text-white hover:bg-white/20'
                      : 'border-neutral-300 bg-white text-black hover:bg-neutral-100'
                  }`}
                >
                  Manage / Delete Viewed
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {(mode === 'playing' || mode === 'ending' || mode === 'waiting') && (
        <footer className="relative z-20 px-4 pb-5 pt-2 sm:px-6">
          <div
            className={`mx-auto flex max-w-fit flex-wrap items-center justify-center gap-1.5 rounded-full border px-3 py-2 shadow-lg backdrop-blur-md sm:gap-2 sm:px-4 ${
              isDark
                ? 'border-white/15 bg-neutral-900/90 text-white'
                : 'border-neutral-300 bg-white/95 text-black'
            }`}
          >
            <button
              type="button"
              onClick={handlePrev}
              disabled={mode === 'waiting' || (mode === 'playing' && currentIndex === 0)}
              className={`rounded-full p-2 transition disabled:opacity-30 ${
                isDark ? 'text-white hover:bg-white/10' : 'text-black hover:bg-neutral-100'
              }`}
              title="Previous (←)"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>

            {mode === 'playing' && (
              <button
                type="button"
                onClick={handleTogglePause}
                className={`flex h-10 w-10 items-center justify-center rounded-full border transition ${
                  isDark
                    ? 'border-white/20 bg-white/10 text-white hover:bg-white/20'
                    : 'border-neutral-300 bg-neutral-100 text-black hover:bg-neutral-200'
                }`}
                title={isPaused ? 'Resume (Space)' : 'Pause (Space)'}
              >
                {isPaused ? <Play className="ml-0.5 h-4 w-4" /> : <Pause className="h-4 w-4" />}
              </button>
            )}

            {mode === 'playing' && (
              <button
                type="button"
                onClick={handleNext}
                className="btn-primary px-5 py-2 text-xs sm:text-sm"
                title="Next (→)"
              >
                <span>
                  {stage === 'revealed' && currentMessage && typedCount >= currentMessage.messageText.length
                    ? currentIndex + 1 >= deck.length
                      ? 'Finish'
                      : 'Next'
                    : 'Reveal'}
                </span>
                <ChevronRight className="h-4 w-4" />
              </button>
            )}

            <span className={`mx-1 hidden h-6 w-px sm:block ${isDark ? 'bg-white/20' : 'bg-neutral-300'}`} />

            <button
              type="button"
              onClick={handleCycleDuration}
              className={`rounded-full px-2.5 py-1.5 font-mono text-xs transition ${
                isDark ? 'text-white hover:bg-white/10' : 'text-black hover:bg-neutral-100'
              }`}
              title="Switch timer (1m / 30s / OFF)"
            >
              {displaySeconds === 60 ? '1m' : displaySeconds === 30 ? '30s' : 'OFF'}
            </button>

            <button
              type="button"
              onClick={handleRandomSurprise}
              className={`rounded-full p-2 transition ${
                isDark ? 'text-white hover:bg-white/10' : 'text-black hover:bg-neutral-100'
              }`}
              title="Random Surprise"
            >
              <Dices className="h-4.5 w-4.5" />
            </button>

            <button
              type="button"
              onClick={handleShuffle}
              className={`rounded-full p-2 transition ${
                isDark ? 'text-white hover:bg-white/10' : 'text-black hover:bg-neutral-100'
              }`}
              title="Shuffle"
            >
              <Shuffle className="h-4.5 w-4.5" />
            </button>

            <button
              type="button"
              onClick={toggleMusic}
              className={`rounded-full p-2 transition ${
                isDark
                  ? musicEnabled
                    ? 'text-violet-300 hover:bg-white/10'
                    : 'text-white/60 hover:bg-white/10 hover:text-white'
                  : musicEnabled
                    ? 'text-amethyst hover:bg-neutral-100'
                    : 'text-black/60 hover:bg-neutral-100 hover:text-black'
              }`}
              title="Toggle music"
            >
              {musicEnabled ? <Volume2 className="h-4.5 w-4.5" /> : <VolumeX className="h-4.5 w-4.5" />}
            </button>

            <button
              type="button"
              onClick={handleRestart}
              className={`rounded-full p-2 transition ${
                isDark ? 'text-white hover:bg-white/10' : 'text-black hover:bg-neutral-100'
              }`}
              title="Restart"
            >
              <RotateCcw className="h-4.5 w-4.5" />
            </button>

            <button
              type="button"
              onClick={toggleProjectorTheme}
              className={`rounded-full p-2 transition ${
                isDark ? 'text-amber-300 hover:bg-white/10' : 'text-black hover:bg-neutral-100'
              }`}
              title={isDark ? 'Switch to White Theme' : 'Switch to Dark Theme'}
            >
              {isDark ? <Sun className="h-4.5 w-4.5" /> : <Moon className="h-4.5 w-4.5" />}
            </button>

            <button
              type="button"
              onClick={toggleFullscreen}
              className={`rounded-full p-2 transition ${
                isDark ? 'text-white hover:bg-white/10' : 'text-black hover:bg-neutral-100'
              }`}
              title="Fullscreen"
            >
              {isFullscreen ? (
                <Minimize2 className="h-4.5 w-4.5" />
              ) : (
                <Maximize2 className="h-4.5 w-4.5" />
              )}
            </button>
          </div>
        </footer>
      )}
    </div>
  );
}
