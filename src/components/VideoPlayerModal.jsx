import React, { useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import { 
  X, Play, Pause, Volume2, VolumeX, Maximize, Minimize, RotateCcw, RotateCw, 
  SkipBack, SkipForward, CheckCircle2, Bookmark, Film, ListFilter, Sliders, Info, Sparkles, HelpCircle, AlertTriangle, RefreshCw
} from 'lucide-react';
import axios from 'axios';

export default function VideoPlayerModal({ drama, onClose, isBookmarked, onToggleBookmark, onRecordHistory }) {
  const videoRef = useRef(null);
  const hlsRef = useRef(null);
  const playerContainerRef = useRef(null);
  const activeEpisodeReqRef = useRef(0);
  const endedHandledRef = useRef(false);
  const controlsTimeoutRef = useRef(null);

  const [loadingDetails, setLoadingDetails] = useState(true);
  const [detailData, setDetailData] = useState(null);

  const [currentEpIndex, setCurrentEpIndex] = useState(0);
  const [currentStreamUrl, setCurrentStreamUrl] = useState('');
  const [loadingStream, setLoadingStream] = useState(false);
  const [streamError, setStreamError] = useState(false);
  const [streamErrorMessage, setStreamErrorMessage] = useState('');
  const [resolutions, setResolutions] = useState({});

  // Auto-Refresh & Retry State for Self-Healing Playback
  const [retryState, setRetryState] = useState({
    active: false,
    count: 0,
    max: 5,
    message: ''
  });
  const retryCountRef = useRef(0);
  const retryTimeoutRef = useRef(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [autoPlayNext, setAutoPlayNext] = useState(true);
  const [epSearch, setEpSearch] = useState('');
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [showFullscreenEpisodes, setShowFullscreenEpisodes] = useState(false);

  // Synchronized refs to completely prevent stale closures in async events
  const currentEpIndexRef = useRef(currentEpIndex);
  currentEpIndexRef.current = currentEpIndex;

  const autoPlayNextRef = useRef(autoPlayNext);
  autoPlayNextRef.current = autoPlayNext;

  const detailDataRef = useRef(detailData);
  detailDataRef.current = detailData;

  const provider = drama.provider || 'melolo';
  const bookId = drama.book_id || drama.id;

  // Cleanup auto-retry timer on unmount
  useEffect(() => {
    return () => {
      if (retryTimeoutRef.current) {
        clearTimeout(retryTimeoutRef.current);
        retryTimeoutRef.current = null;
      }
    };
  }, []);

  // 1. Fetch Drama Details & Episode list
  useEffect(() => {
    let isMounted = true;
    setLoadingDetails(true);

    const params = new URLSearchParams({
      provider,
      ...(bookId ? { book_id: bookId } : {}),
      ...(drama.url ? { url: drama.url } : {})
    });

    axios.get(`/api/episodes?${params.toString()}`)
      .then(res => {
        if (!isMounted) return;
        if (res.data.status) {
          setDetailData(res.data.data);
          if (res.data.data.episodes && res.data.data.episodes.length > 0) {
            loadEpisodeStream(0, res.data.data.episodes);
          }
        }
      })
      .catch(err => {
        console.error('Failed loading drama detail:', err);
        if (isMounted) setStreamError(true);
      })
      .finally(() => {
        if (isMounted) setLoadingDetails(false);
      });

    return () => { isMounted = false; };
  }, [drama]);

  // Unified Auto-Retry Function: Retries up to 5 times until video plays
  const triggerAutoRetry = (reason = '') => {
    if (retryTimeoutRef.current) {
      clearTimeout(retryTimeoutRef.current);
      retryTimeoutRef.current = null;
    }

    const currentCount = retryCountRef.current + 1;
    const maxRetries = 5;

    if (currentCount <= maxRetries) {
      retryCountRef.current = currentCount;
      setRetryState({
        active: true,
        count: currentCount,
        max: maxRetries,
        message: `Menyegarkan sumber video otomatis (Percobaan ${currentCount}/${maxRetries})...`
      });
      setStreamError(false);
      setIsBuffering(true);

      console.warn(`[AutoRetry] Scheduling auto-refresh attempt ${currentCount}/${maxRetries}. Reason: ${reason}`);

      // Delay 1600ms before retry to allow Edge and upstream CDN tokens to renew
      retryTimeoutRef.current = setTimeout(() => {
        loadEpisodeStream(currentEpIndexRef.current, detailDataRef.current?.episodes, false, true);
      }, 1600);
    } else {
      console.warn(`[AutoRetry] Maximum retry attempts (${maxRetries}) reached.`);
      setRetryState({
        active: false,
        count: maxRetries,
        max: maxRetries,
        message: ''
      });
      setStreamError(true);
      setIsBuffering(false);
      setIsPlaying(false);
      setLoadingStream(false);
    }
  };

  // 2. Load Episode Stream URL (With complete cleanup, auto-refresh retry & autoplay support)
  const loadEpisodeStream = async (index, episodesList, isAutoPlay = false, isRetry = false) => {
    const eps = episodesList || detailDataRef.current?.episodes || detailData?.episodes;
    if (!eps || !eps[index]) return;

    endedHandledRef.current = false;

    if (!isRetry) {
      retryCountRef.current = 0;
      if (retryTimeoutRef.current) {
        clearTimeout(retryTimeoutRef.current);
        retryTimeoutRef.current = null;
      }
      setRetryState({ active: false, count: 0, max: 5, message: '' });
    }

    // Immediately stop & destroy previous player to close HTTP Range sockets and release MediaSource
    if (hlsRef.current) {
      try {
        hlsRef.current.stopLoad();
        hlsRef.current.destroy();
      } catch (e) {}
      hlsRef.current = null;
    }

    if (videoRef.current) {
      try {
        videoRef.current.pause();
        videoRef.current.removeAttribute('src'); // Closes open Range sockets in browser pool
        videoRef.current.currentTime = 0; // Prevent new video inheriting previous video's end time
      } catch (e) {}
    }

    setCurrentEpIndex(index);
    setProgress(0);
    setDuration(0);
    setIsBuffering(false);
    setIsPlaying(false);
    setLoadingStream(true);
    setStreamError(false);
    setStreamErrorMessage('');
    setCurrentStreamUrl('');

    const reqId = ++activeEpisodeReqRef.current;
    const targetEp = eps[index];

    try {
      const params = new URLSearchParams({
        provider,
        episode_num: targetEp.number || (index + 1),
        ...(bookId ? { book_id: bookId } : {}),
        ...(targetEp.chapter_id ? { chapter_id: targetEp.chapter_id } : {}),
        ...(targetEp.url ? { url: targetEp.url } : {}),
        ...(isRetry ? { refresh: '1', _t: String(Date.now()) } : {})
      });

      const res = await axios.get(`/api/stream-url?${params.toString()}`);
      // Only proceed if this response matches the latest user/autoplay request
      if (reqId === activeEpisodeReqRef.current) {
        if (res.data.status && res.data.data.streamUrl) {
          setCurrentStreamUrl(res.data.data.streamUrl);
          setResolutions(res.data.data.resolutions || {});
          if (onRecordHistory) {
            onRecordHistory(drama, targetEp);
          }
        } else {
          console.warn('[Stream-Url] No streamUrl in response, auto-retrying...');
          triggerAutoRetry('Stream URL tidak ditemukan dalam respon API');
        }
      }
    } catch (err) {
      if (reqId === activeEpisodeReqRef.current) {
        console.error('Error fetching stream URL:', err.message);
        if (err.response?.status === 401 || err.response?.data?.requiresApiKey || err.response?.status === 429) {
          setRetryState({ active: false, count: 0, max: 5, message: '' });
          setStreamError(true);
          setStreamErrorMessage(err.response?.data?.error || 'Gagal memuat stream.');
          setIsBuffering(false);
          setIsPlaying(false);
        } else {
          triggerAutoRetry(err.message || 'Gagal memuat URL stream');
        }
      }
    } finally {
      if (reqId === activeEpisodeReqRef.current) {
        setLoadingStream(false);
      }
    }
  };

  // Bulletproof Playback Initiator with Immediate Autoplay & Muted Fallback
  const playMedia = (video) => {
    if (!video) return;

    const executePlay = () => {
      const playPromise = video.play();
      if (playPromise !== undefined) {
        playPromise
          .then(() => {
            setIsPlaying(true);
            setIsBuffering(false);
          })
          .catch(err => {
            console.warn('[Player] Unmuted autoplay blocked, attempting muted autoplay fallback...', err.message);
            // Browser restricted unmuted playback: muted playback is always permitted by policy
            video.muted = true;
            setIsMuted(true);
            const mutedPromise = video.play();
            if (mutedPromise !== undefined) {
              mutedPromise
                .then(() => {
                  setIsPlaying(true);
                  setIsBuffering(false);
                })
                .catch(mutedErr => {
                  console.warn('[Player] Autoplay completely blocked by browser policy:', mutedErr.message);
                  setIsPlaying(false);
                  setIsBuffering(false);
                });
            }
          });
      }
    };

    if (video.readyState >= 2) {
      executePlay();
    } else {
      let triggered = false;
      const onReady = () => {
        if (triggered) return;
        triggered = true;
        video.removeEventListener('canplay', onReady);
        video.removeEventListener('loadeddata', onReady);
        video.removeEventListener('playing', onReady);
        executePlay();
      };
      video.addEventListener('canplay', onReady, { once: true });
      video.addEventListener('loadeddata', onReady, { once: true });
      video.addEventListener('playing', onReady, { once: true });
    }
  };

  // 3. Attach Video Stream (HLS.js for .m3u8 or native HTML5 <video> for .mp4)
  useEffect(() => {
    if (!currentStreamUrl || !videoRef.current) return;

    const video = videoRef.current;
    const currentEpUrl = detailData?.episodes?.[currentEpIndex]?.url || drama.url || '';
    
    // Check if currentStreamUrl is already a local proxy URL or direct external URL
    const proxyUrl = currentStreamUrl.startsWith('/api/') || currentStreamUrl.includes('redmi.nunodrama.my.id/api/')
      ? currentStreamUrl 
      : `/api/proxy-stream?url=${encodeURIComponent(currentStreamUrl)}${currentEpUrl ? `&referer=${encodeURIComponent(currentEpUrl)}` : ''}`;

    if (hlsRef.current) {
      try {
        hlsRef.current.stopLoad();
        hlsRef.current.destroy();
      } catch (e) {}
      hlsRef.current = null;
    }

    setIsBuffering(false);

    const isMp4 = currentStreamUrl.includes('.mp4') || (!currentStreamUrl.includes('.m3u8') && !currentStreamUrl.includes('/e/m/') && !currentStreamUrl.includes('/e/p/') && !currentStreamUrl.includes('playlist'));

    if (isMp4) {
      video.pause();
      video.currentTime = 0;
      video.src = proxyUrl;
      // Do NOT call video.load() synchronously before playMedia, as that causes AbortError in Chrome
      playMedia(video);
    } else if (Hls.isSupported()) {
      // Advanced VOD HLS stream configuration - solves buffering > 1 minute
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        backBufferLength: 90,
        maxBufferLength: 60,
        maxMaxBufferLength: 180,
        maxBufferSize: 60 * 1024 * 1024,
        maxBufferHole: 0.5,
        highBufferWatchdogPeriod: 2,
        nudgeOffset: 0.2,
        nudgeMaxRetry: 5,
        fragLoadingTimeOut: 25000,
        fragLoadingMaxRetry: 6,
        fragLoadingRetryDelay: 1000,
        manifestLoadingTimeOut: 20000,
        manifestLoadingMaxRetry: 4,
        levelLoadingTimeOut: 20000,
        levelLoadingMaxRetry: 4,
      });

      hlsRef.current = hls;
      video.pause();
      video.currentTime = 0;
      hls.loadSource(proxyUrl);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        playMedia(video);
      });

      hls.on(Hls.Events.ERROR, (event, data) => {
        console.warn('[HLS Event]', data.type, data.details, 'Fatal:', data.fatal);

        if (data.fatal) {
          if (data.response && (data.response.code === 403 || data.response.code === 404 || data.response.code === 410)) {
            console.warn(`[HLS] Upstream returned fatal ${data.response.code}, triggering auto-retry...`);
            try {
              hls.stopLoad();
              hls.destroy();
            } catch (e) {}
            hlsRef.current = null;
            triggerAutoRetry(`HLS upstream fatal ${data.response.code}`);
            return;
          }

          switch (data.type) {
            case Hls.ErrorTypes.NETWORK_ERROR:
              console.warn('[HLS] Network error encountered, restarting stream load...');
              hls.startLoad();
              break;
            case Hls.ErrorTypes.MEDIA_ERROR:
              console.warn('[HLS] Media error encountered, recovering media error...');
              hls.recoverMediaError();
              break;
            default:
              console.warn('[HLS] Fatal unrecoverable error, triggering auto-retry...');
              try {
                hls.stopLoad();
                hls.destroy();
              } catch (e) {}
              hlsRef.current = null;
              triggerAutoRetry('HLS fatal unrecoverable error');
              break;
          }
        } else {
          // Handle non-fatal buffer stalls (e.g. at > 1 min mark when segments have PTS offset)
          if (data.details === Hls.ErrorDetails.BUFFER_STALLED_ERROR || data.details === 'bufferStalledError') {
            console.warn('[HLS] Non-fatal buffer stall detected, nudging playback...');
            if (video && !video.paused && video.currentTime > 0) {
              video.currentTime += 0.15;
            }
          }
        }
      });
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.pause();
      video.currentTime = 0;
      video.src = proxyUrl;
      playMedia(video);
    } else {
      video.src = proxyUrl;
      playMedia(video);
    }

    return () => {
      if (hlsRef.current) {
        try {
          hlsRef.current.stopLoad();
          hlsRef.current.destroy();
        } catch (e) {}
        hlsRef.current = null;
      }
    };
  }, [currentStreamUrl]);

  // Watchdog for initial load stall: if video fails to start within 8.5 seconds after stream URL is received
  useEffect(() => {
    if (!currentStreamUrl || isPlaying || streamError || retryState.active) return;

    const timeout = setTimeout(() => {
      const v = videoRef.current;
      if (v && v.paused && v.currentTime === 0 && !isPlaying && !streamError && !retryState.active) {
        console.warn('[Load Watchdog] Video failed to start within 8.5s, triggering auto-refresh...');
        triggerAutoRetry('Timeout pemutaran awal (stream macet)');
      }
    }, 8500);

    return () => clearTimeout(timeout);
  }, [currentStreamUrl, isPlaying, streamError, retryState.active]);

  // Active Stall & Buffer Watchdog to automatically recover playback if it freezes
  useEffect(() => {
    let lastTime = 0;
    let stallCount = 0;

    const interval = setInterval(() => {
      const video = videoRef.current;
      // Do not trigger watchdog if video is paused, ended, loading new stream, or in error state
      if (!video || video.paused || video.ended || !isPlaying || loadingStream || streamError) {
        stallCount = 0;
        return;
      }

      // Check if currentTime is frozen despite playing state (not during user scrubbing)
      if (Math.abs(video.currentTime - lastTime) < 0.1 && video.currentTime > 0.5 && !video.seeking) {
        stallCount++;
        // If frozen for 4.5s or more
        if (stallCount >= 3) {
          console.warn(`[Watchdog] Playback freeze detected at ${video.currentTime.toFixed(2)}s, recovering...`);
          setIsBuffering(true);

          if (hlsRef.current) {
            video.currentTime += 0.2;
            hlsRef.current.startLoad();
          } else {
            const curr = video.currentTime;
            video.currentTime = curr + 0.1;
            const p = video.play();
            if (p !== undefined) p.catch(() => {});
          }
          stallCount = 0;
        }
      } else {
        stallCount = 0;
        lastTime = video.currentTime;
      }
    }, 1500);

    return () => clearInterval(interval);
  }, [isPlaying, loadingStream, streamError]);

  // Fullscreen change listener
  useEffect(() => {
    const handleFullscreenChange = () => {
      const active = !!(document.fullscreenElement || document.webkitFullscreenElement);
      setIsFullscreen(active);
      setShowControls(true);
      if (!active) {
        setShowFullscreenEpisodes(false);
      }
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
    };
  }, []);

  // Controls auto-hide & mouse wakeup logic
  const resetControlsTimeout = () => {
    setShowControls(true);
    if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
    if (isPlaying) {
      controlsTimeoutRef.current = setTimeout(() => {
        setShowControls(false);
      }, 3500);
    }
  };

  const handleMouseMove = () => {
    resetControlsTimeout();
  };

  const handleMouseLeave = () => {
    if (isPlaying) {
      setShowControls(false);
    }
  };

  // Global mouse movement listener when in fullscreen mode to guarantee UI awakens
  useEffect(() => {
    if (isFullscreen) {
      window.addEventListener('mousemove', resetControlsTimeout);
      return () => window.removeEventListener('mousemove', resetControlsTimeout);
    }
  }, [isFullscreen, isPlaying]);

  const toggleFullscreen = () => {
    const container = playerContainerRef.current;
    if (!container) return;

    if (!document.fullscreenElement && !document.webkitFullscreenElement) {
      if (container.requestFullscreen) {
        container.requestFullscreen().catch(err => console.warn('Fullscreen error:', err));
      } else if (container.webkitRequestFullscreen) {
        container.webkitRequestFullscreen();
      }
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen().catch(err => console.warn('Exit fullscreen error:', err));
      } else if (document.webkitExitFullscreen) {
        document.webkitExitFullscreen();
      }
    }
  };

  const playNextEpisodeManual = () => {
    const eps = detailDataRef.current?.episodes;
    const curIdx = currentEpIndexRef.current;
    if (eps && curIdx < eps.length - 1) {
      loadEpisodeStream(curIdx + 1, eps, true);
    }
  };

  const playPrevEpisodeManual = () => {
    const eps = detailDataRef.current?.episodes;
    const curIdx = currentEpIndexRef.current;
    if (eps && curIdx > 0) {
      loadEpisodeStream(curIdx - 1, eps, true);
    }
  };

  // 4. Handle Video Playback Events & Auto-Play Next Episode
  const handleTimeUpdate = () => {
    if (videoRef.current) {
      const curr = videoRef.current.currentTime;
      const dur = videoRef.current.duration;
      setProgress(curr);
      setDuration(dur || 0);

      // Once video stably plays beyond 0.5s, clear all retry counters and state
      if (curr > 0.5 && retryCountRef.current > 0) {
        retryCountRef.current = 0;
        if (retryTimeoutRef.current) {
          clearTimeout(retryTimeoutRef.current);
          retryTimeoutRef.current = null;
        }
        setRetryState({ active: false, count: 0, max: 5, message: '' });
      }

      // Robust fallback if onEnded was missed by the browser (triggers near end)
      if (dur > 2 && curr >= dur - 0.5 && !endedHandledRef.current) {
        handleVideoEnded();
      }
    }
  };

  const handleVideoEnded = () => {
    if (endedHandledRef.current) return;
    endedHandledRef.current = true;
    setIsPlaying(false);

    const episodes = detailDataRef.current?.episodes;
    const curIdx = currentEpIndexRef.current;
    if (autoPlayNextRef.current && episodes && curIdx < episodes.length - 1) {
      const nextIdx = curIdx + 1;
      console.log(`[AutoPlay] Video ended. Seamlessly playing next episode: Index ${nextIdx}`);
      loadEpisodeStream(nextIdx, episodes, true);
    }
  };

  const togglePlay = () => {
    if (videoRef.current) {
      if (isPlaying) {
        videoRef.current.pause();
        setIsPlaying(false);
      } else {
        const p = videoRef.current.play();
        if (p !== undefined) {
          p.then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
        }
      }
    }
  };

  const toggleMute = () => {
    if (videoRef.current) {
      videoRef.current.muted = !isMuted;
      setIsMuted(!isMuted);
    }
  };

  const handleVolumeChange = (e) => {
    const val = parseFloat(e.target.value);
    setVolume(val);
    if (videoRef.current) {
      videoRef.current.volume = val;
      videoRef.current.muted = val === 0;
      setIsMuted(val === 0);
    }
  };

  const handleSeek = (e) => {
    const val = parseFloat(e.target.value);
    setProgress(val);
    if (videoRef.current) {
      videoRef.current.currentTime = val;
    }
  };

  const handleSpeedChange = (speed) => {
    setPlaybackSpeed(speed);
    if (videoRef.current) {
      videoRef.current.playbackRate = speed;
    }
  };

  // Keyboard Shortcuts
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.target.tagName === 'INPUT') return;
      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        if (videoRef.current) videoRef.current.currentTime += 5;
        setShowControls(true);
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        if (videoRef.current) videoRef.current.currentTime -= 5;
        setShowControls(true);
      } else if (e.code === 'ArrowUp') {
        e.preventDefault();
        setVolume(v => {
          const nv = Math.min(1, Math.round((v + 0.1) * 10) / 10);
          if (videoRef.current) {
            videoRef.current.volume = nv;
            videoRef.current.muted = false;
          }
          setIsMuted(false);
          return nv;
        });
        setShowControls(true);
      } else if (e.code === 'ArrowDown') {
        e.preventDefault();
        setVolume(v => {
          const nv = Math.max(0, Math.round((v - 0.1) * 10) / 10);
          if (videoRef.current) {
            videoRef.current.volume = nv;
            videoRef.current.muted = nv === 0;
          }
          setIsMuted(nv === 0);
          return nv;
        });
        setShowControls(true);
      } else if (e.code === 'KeyF') {
        e.preventDefault();
        toggleFullscreen();
      } else if (e.code === 'KeyM') {
        e.preventDefault();
        toggleMute();
      } else if (e.code === 'KeyN') {
        e.preventDefault();
        playNextEpisodeManual();
      } else if (e.code === 'KeyP') {
        e.preventDefault();
        playPrevEpisodeManual();
      } else if (e.code === 'Escape') {
        if (document.fullscreenElement || document.webkitFullscreenElement) {
          toggleFullscreen();
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isPlaying, isMuted, currentEpIndex, detailData]);

  const formatTime = (secs) => {
    if (!secs || isNaN(secs)) return '00:00';
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m < 10 ? '0' + m : m}:${s < 10 ? '0' + s : s}`;
  };

  const filteredEpisodes = (detailData?.episodes || []).filter(ep => 
    ep.title.toLowerCase().includes(epSearch.toLowerCase())
  );

  return (
    <div className="modal-overlay">
      <div className="modal-content animate-slide-up overflow-hidden border border-white/10">
        
        {/* Modal Top Header Bar */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10 bg-[#0A0B12]">
          <div className="flex items-center gap-3">
            <span className="px-2.5 py-1 rounded-lg bg-rose-600/20 text-rose-400 font-extrabold text-xs border border-rose-500/30">
              ULTRA HD
            </span>
            <div>
              <h2 className="text-base sm:text-lg font-bold font-heading text-white line-clamp-1">
                {drama.title}
              </h2>
              <p className="text-xs text-gray-400">
                {detailData?.episodes?.[currentEpIndex]?.title || `Episode ${currentEpIndex + 1}`} • Subtitle Indonesia
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => setShowShortcuts(!showShortcuts)}
              className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-xs text-gray-300 transition-all border border-white/10"
              title="Pintasan papan ketik"
            >
              <HelpCircle className="w-3.5 h-3.5 text-rose-400" />
              <span>Shortcut</span>
            </button>

            <button
              onClick={() => onToggleBookmark && onToggleBookmark(drama)}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                isBookmarked 
                  ? 'bg-rose-600 text-white shadow-md shadow-rose-600/40' 
                  : 'bg-white/5 text-gray-300 hover:bg-white/10 border border-white/10'
              }`}
            >
              <Bookmark className={`w-3.5 h-3.5 ${isBookmarked ? 'fill-white' : ''}`} />
              {isBookmarked ? 'Tersimpan' : 'Simpan'}
            </button>

            <button 
              onClick={onClose}
              className="p-2 rounded-xl bg-white/5 hover:bg-rose-600/20 hover:text-rose-400 text-gray-300 transition-all border border-white/10"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Keyboard Shortcuts Hint Bar */}
        {showShortcuts && (
          <div className="bg-rose-950/30 border-b border-rose-500/20 px-6 py-2.5 text-xs text-rose-200 flex flex-wrap items-center justify-between gap-4 animate-slide-up">
            <div className="flex items-center gap-4">
              <span><kbd className="px-1.5 py-0.5 bg-white/10 rounded font-mono text-[11px]">Space</kbd> Play/Pause</span>
              <span><kbd className="px-1.5 py-0.5 bg-white/10 rounded font-mono text-[11px]">←</kbd> <kbd className="px-1.5 py-0.5 bg-white/10 rounded font-mono text-[11px]">→</kbd> Seek 5s</span>
              <span><kbd className="px-1.5 py-0.5 bg-white/10 rounded font-mono text-[11px]">F</kbd> Fullscreen</span>
              <span><kbd className="px-1.5 py-0.5 bg-white/10 rounded font-mono text-[11px]">ESC</kbd> Tutup</span>
            </div>
            <button onClick={() => setShowShortcuts(false)} className="text-gray-400 hover:text-white">Tutup</button>
          </div>
        )}

        {/* Modal Main Body */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-0 min-h-[500px]">
          
          {/* Left: Video Player Canvas with Interactive Fullscreen Container */}
          <div className="lg:col-span-2 bg-[#040407] flex flex-col justify-between relative">
            <div 
              ref={playerContainerRef}
              onMouseMove={handleMouseMove}
              onMouseLeave={handleMouseLeave}
              className={`relative bg-black overflow-hidden flex flex-col justify-between select-none ${
                isFullscreen
                  ? 'w-full h-full'
                  : 'w-full aspect-video'
              } ${showControls || !isPlaying ? 'cursor-default' : 'cursor-none'}`}
            >
              {/* Fullscreen Floating Top Bar */}
              {isFullscreen && (
                <div 
                  onMouseEnter={() => { if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current); setShowControls(true); }}
                  onMouseLeave={resetControlsTimeout}
                  className={`absolute top-0 left-0 right-0 z-40 p-4 sm:p-6 bg-gradient-to-b from-black/90 via-black/50 to-transparent flex items-center justify-between transition-opacity duration-300 ${
                    showControls ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span className="px-2.5 py-1 rounded-lg bg-rose-600/30 text-rose-400 font-extrabold text-xs border border-rose-500/40">
                      ULTRA HD
                    </span>
                    <div>
                      <h2 className="text-sm sm:text-base font-bold text-white line-clamp-1">
                        {drama.title}
                      </h2>
                      <p className="text-xs text-gray-300">
                        {detailData?.episodes?.[currentEpIndex]?.title || `Episode ${currentEpIndex + 1}`} • Subtitle Indonesia
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    {/* Fullscreen Episode Drawer Toggle */}
                    <button
                      onClick={() => setShowFullscreenEpisodes(!showFullscreenEpisodes)}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all border ${
                        showFullscreenEpisodes
                          ? 'bg-rose-600 border-rose-500 text-white shadow-lg shadow-rose-600/40'
                          : 'bg-white/10 hover:bg-white/20 text-white border-white/20'
                      }`}
                      title="Buka Daftar Episode (Fullscreen)"
                    >
                      <Film className="w-3.5 h-3.5 text-rose-400" />
                      <span>Episode</span>
                    </button>

                    <div className="flex items-center gap-2 bg-white/10 px-3 py-1.5 rounded-full border border-white/10 backdrop-blur-sm">
                      <Sparkles className="w-3.5 h-3.5 text-rose-400" />
                      <span className="text-[11px] font-semibold text-gray-200">Auto Play</span>
                      <label className="relative inline-flex items-center cursor-pointer ml-1">
                        <input 
                          type="checkbox" 
                          checked={autoPlayNext} 
                          onChange={(e) => setAutoPlayNext(e.target.checked)}
                          className="sr-only peer" 
                        />
                        <div className="w-8 h-4 bg-white/20 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-rose-600"></div>
                      </label>
                    </div>

                    <button 
                      onClick={toggleFullscreen}
                      className="p-2 rounded-xl bg-white/10 hover:bg-rose-600 text-white transition-all border border-white/20"
                      title="Keluar Fullscreen (Esc / F)"
                    >
                      <Minimize className="w-5 h-5" />
                    </button>
                  </div>
                </div>
              )}

              {/* Video Element (Click to Play/Pause, Double-Click to Fullscreen) */}
              <video
                ref={videoRef}
                onClick={togglePlay}
                onDoubleClick={toggleFullscreen}
                onPlay={() => setIsPlaying(true)}
                onPlaying={() => {
                  setIsPlaying(true);
                  setIsBuffering(false);
                  retryCountRef.current = 0;
                  if (retryTimeoutRef.current) {
                    clearTimeout(retryTimeoutRef.current);
                    retryTimeoutRef.current = null;
                  }
                  setRetryState({ active: false, count: 0, max: 5, message: '' });
                }}
                onPause={() => setIsPlaying(false)}
                onWaiting={() => setIsBuffering(true)}
                onStalled={() => setIsBuffering(true)}
                onCanPlay={() => setIsBuffering(false)}
                onTimeUpdate={handleTimeUpdate}
                onEnded={handleVideoEnded}
                onError={(e) => {
                  console.warn('Native video element playback error:', e);
                  triggerAutoRetry('Kesalahan pemutaran elemen video');
                }}
                className="w-full h-full object-contain cursor-pointer"
                playsInline
              />

              {/* Large Centered Play Button when Paused */}
              {!isPlaying && !loadingStream && !streamError && !retryState.active && (
                <div 
                  onClick={togglePlay}
                  className="absolute inset-0 flex flex-col items-center justify-center bg-black/40 hover:bg-black/30 transition-all z-20 cursor-pointer group/play"
                >
                  <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-rose-600/90 text-white flex items-center justify-center shadow-2xl shadow-rose-600/50 group-hover/play:scale-110 group-hover/play:bg-rose-500 transition-all">
                    <Play className="w-8 h-8 sm:w-9 sm:h-9 fill-white translate-x-0.5" />
                  </div>
                  <span className="mt-3 text-xs sm:text-sm font-semibold text-white/90 bg-black/70 px-4 py-1.5 rounded-full border border-white/10 shadow-lg">
                    Klik untuk memutar
                  </span>
                </div>
              )}

              {/* Muted Autoplay Indicator (Click to Unmute) */}
              {isMuted && isPlaying && !retryState.active && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleMute();
                  }}
                  className="absolute top-4 left-4 z-30 flex items-center gap-2 bg-black/80 hover:bg-rose-600 text-white text-xs px-3.5 py-1.5 rounded-full border border-white/20 shadow-xl backdrop-blur-md transition-all animate-bounce"
                >
                  <VolumeX className="w-4 h-4 text-rose-400" />
                  <span>Suara dibisukan • Klik untuk menyalakan suara</span>
                </button>
              )}

              {/* In-Playback Buffering Spinner Overlay */}
              {isBuffering && !loadingStream && !streamError && !retryState.active && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/50 backdrop-blur-[2px] gap-2.5 z-20 pointer-events-none transition-all">
                  <div className="w-12 h-12 border-4 border-rose-500 border-t-transparent rounded-full animate-spin"></div>
                  <span className="text-xs font-semibold text-white/90 bg-black/70 px-4 py-1.5 rounded-full border border-white/10 shadow-lg tracking-wide">
                    Menstabilkan buffering...
                  </span>
                </div>
              )}

              {/* Stream Loading Spinner */}
              {loadingStream && !retryState.active && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#040407]/95 gap-3 z-30 pointer-events-none">
                  <div className="w-14 h-14 border-4 border-rose-600 border-t-transparent rounded-full animate-spin"></div>
                  <p className="text-xs sm:text-sm font-semibold text-gray-200 tracking-wide">Menyiapkan Streaming HLS High-Speed...</p>
                </div>
              )}

              {/* Dynamic Auto-Refresh & Self-Healing Indicator Overlay */}
              {retryState.active && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#040407]/95 backdrop-blur-md gap-4 z-30 p-6 text-center animate-fade-in select-none">
                  <div className="relative">
                    <div className="w-16 h-16 rounded-2xl bg-rose-600/20 text-rose-400 border border-rose-500/40 flex items-center justify-center shadow-xl shadow-rose-600/30">
                      <RefreshCw className="w-8 h-8 text-rose-400 animate-spin" />
                    </div>
                    <div className="absolute -inset-1 rounded-2xl bg-rose-500/20 blur-md -z-10 animate-pulse"></div>
                  </div>
                  <div className="flex flex-col items-center gap-1.5 max-w-sm">
                    <div className="flex items-center gap-2">
                      <h4 className="text-sm sm:text-base font-bold text-white tracking-wide">
                        Menyegarkan Sumber Video
                      </h4>
                      <span className="px-2.5 py-0.5 rounded-full bg-rose-600/30 text-rose-300 border border-rose-500/40 text-[11px] font-mono font-bold">
                        {retryState.count}/{retryState.max}
                      </span>
                    </div>
                    <p className="text-xs text-gray-300 leading-relaxed">
                      Mendeteksi pembaruan token CDN / upstream. Sedang mencoba ulang otomatis hingga video berhasil diputar...
                    </p>
                  </div>
                  <div className="flex items-center gap-2 text-[11px] text-rose-300/80 bg-white/5 px-3.5 py-1.5 rounded-full border border-white/10 mt-1">
                    <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping"></span>
                    <span>Menghubungkan ke jalur streaming alternatif...</span>
                  </div>
                </div>
              )}

              {/* Stream Error & Manual Recovery Actions Overlay */}
              {!loadingStream && streamError && !retryState.active && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#040407]/95 gap-3.5 p-6 text-center z-30 animate-fade-in">
                  <div className="w-14 h-14 rounded-2xl bg-rose-600/15 text-rose-400 border border-rose-500/30 flex items-center justify-center font-bold shadow-lg shadow-rose-600/20">
                    <AlertTriangle className="w-7 h-7" />
                  </div>
                  <div className="max-w-md">
                    <h4 className="text-sm sm:text-base font-bold text-white">Stream Video Belum Dapat Diputar</h4>
                    <p className="text-xs text-gray-400 mt-1 leading-relaxed">
                      {streamErrorMessage || `Telah mencoba penyegaran otomatis ${retryState.max}x. Server sumber CDN mungkin sedang sibuk atau tautan episode sedang diperbarui oleh penyedia.`}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2.5 mt-2">
                    <button
                      onClick={() => {
                        retryCountRef.current = 0;
                        triggerAutoRetry('Penyegaran manual');
                      }}
                      className="flex items-center gap-2 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-semibold text-xs transition-all shadow-lg shadow-rose-600/30 active:scale-95"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Coba Segarkan Lagi</span>
                    </button>

                    {detailData?.episodes && currentEpIndex < detailData.episodes.length - 1 && (
                      <button
                        onClick={playNextEpisodeManual}
                        className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white font-semibold text-xs transition-all border border-white/10 active:scale-95"
                      >
                        <SkipForward className="w-3.5 h-3.5" />
                        <span>Episode Selanjutnya</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Video Custom Controls Bar - Floating at bottom of canvas in both fullscreen & normal */}
              <div 
                onClick={(e) => e.stopPropagation()}
                onMouseEnter={() => { if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current); setShowControls(true); }}
                onMouseLeave={resetControlsTimeout}
                className={`absolute bottom-0 left-0 right-0 z-30 p-4 sm:p-5 bg-gradient-to-t from-black via-black/85 to-transparent flex flex-col gap-2.5 transition-opacity duration-300 ${
                  showControls || !isPlaying ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
                }`}
              >
                {/* Progress Slider */}
                <div className="w-full relative group/seek flex items-center">
                  <input
                    type="range"
                    min="0"
                    max={duration || 100}
                    value={progress}
                    onChange={handleSeek}
                    className="w-full h-1.5 sm:h-2 bg-white/20 rounded-lg appearance-none cursor-pointer accent-rose-600 hover:h-2.5 transition-all"
                  />
                </div>

                <div className="flex items-center justify-between text-xs text-gray-300">
                  {/* Left Controls */}
                  <div className="flex items-center gap-3 sm:gap-4">
                    <button 
                      onClick={togglePlay} 
                      className="hover:text-rose-400 transition-colors p-1.5 rounded-lg hover:bg-white/10"
                      title={isPlaying ? "Jeda (Space)" : "Putar (Space)"}
                    >
                      {isPlaying ? <Pause className="w-5 h-5 text-white" /> : <Play className="w-5 h-5 fill-white text-white" />}
                    </button>

                    {/* Previous Episode */}
                    <button
                      onClick={playPrevEpisodeManual}
                      disabled={currentEpIndex <= 0}
                      className="hover:text-rose-400 disabled:opacity-30 disabled:pointer-events-none transition-colors p-1.5 rounded-lg hover:bg-white/10"
                      title="Episode Sebelumnya (P)"
                    >
                      <SkipBack className="w-4 h-4 text-white" />
                    </button>

                    {/* Next Episode */}
                    <button
                      onClick={playNextEpisodeManual}
                      disabled={!detailData?.episodes || currentEpIndex >= detailData.episodes.length - 1}
                      className="hover:text-rose-400 disabled:opacity-30 disabled:pointer-events-none transition-colors p-1.5 rounded-lg hover:bg-white/10"
                      title="Episode Selanjutnya (N)"
                    >
                      <SkipForward className="w-4 h-4 text-white" />
                    </button>

                    {/* Volume Controls */}
                    <div className="flex items-center gap-2">
                      <button 
                        onClick={toggleMute} 
                        className="hover:text-rose-400 transition-colors p-1.5 rounded-lg hover:bg-white/10"
                        title={isMuted ? "Bunyikan (M)" : "Bisukan (M)"}
                      >
                        {isMuted || volume === 0 ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
                      </button>
                      <input
                        type="range"
                        min="0"
                        max="1"
                        step="0.05"
                        value={isMuted ? 0 : volume}
                        onChange={handleVolumeChange}
                        className="w-16 sm:w-20 h-1 bg-white/20 rounded-lg appearance-none cursor-pointer accent-rose-600"
                      />
                    </div>

                    <span className="font-mono text-[11px] sm:text-xs text-gray-400">
                      {formatTime(progress)} / {formatTime(duration)}
                    </span>
                  </div>

                  {/* Right Controls */}
                  <div className="flex items-center gap-2 sm:gap-3">
                    {/* Episode Indicator Badge */}
                    <span className="hidden sm:inline-block px-2.5 py-1 rounded-md bg-white/10 text-white font-medium text-[11px] border border-white/10">
                      Ep {currentEpIndex + 1} / {detailData?.episodes?.length || '?'}
                    </span>

                    {/* Playback Speed Selector */}
                    <div className="flex items-center gap-1 bg-white/10 rounded-lg p-0.5 border border-white/10">
                      {[1, 1.25, 1.5, 2].map(speed => (
                        <button
                          key={speed}
                          onClick={() => handleSpeedChange(speed)}
                          className={`px-1.5 sm:px-2 py-0.5 rounded text-[10px] sm:text-[11px] font-semibold transition-all ${
                            playbackSpeed === speed ? 'bg-rose-600 text-white shadow-sm' : 'text-gray-400 hover:text-white'
                          }`}
                        >
                          {speed}x
                        </button>
                      ))}
                    </div>

                    {/* Fullscreen Button */}
                    <button 
                      onClick={toggleFullscreen} 
                      className="hover:text-rose-400 transition-colors p-1.5 rounded-lg hover:bg-white/10 text-white"
                      title={isFullscreen ? "Keluar Fullscreen (F / Esc)" : "Fullscreen (F)"}
                    >
                      {isFullscreen ? <Minimize className="w-5 h-5" /> : <Maximize className="w-5 h-5" />}
                    </button>
                  </div>
                </div>
              </div>

              {/* Fullscreen Episode Sidebar Drawer */}
              {isFullscreen && showFullscreenEpisodes && (
                <div 
                  onClick={(e) => e.stopPropagation()}
                  className="absolute top-0 right-0 bottom-0 w-80 sm:w-96 bg-black/95 backdrop-blur-2xl border-l border-white/15 z-50 p-5 flex flex-col gap-4 shadow-2xl transition-all animate-slide-up"
                >
                  <div className="flex items-center justify-between border-b border-white/10 pb-3">
                    <div className="flex items-center gap-2">
                      <Film className="w-4 h-4 text-rose-500" />
                      <h3 className="text-sm font-bold text-white">Daftar Episode ({detailData?.episodes?.length || 0})</h3>
                    </div>
                    <button 
                      onClick={() => setShowFullscreenEpisodes(false)}
                      className="p-1.5 rounded-lg bg-white/5 hover:bg-rose-600 text-gray-300 hover:text-white transition-all"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <input
                    type="text"
                    placeholder="Cari episode..."
                    value={epSearch}
                    onChange={(e) => setEpSearch(e.target.value)}
                    className="w-full bg-white/10 text-white placeholder-gray-400 text-xs px-3.5 py-2.5 rounded-xl border border-white/10 focus:outline-none focus:border-rose-500 transition-all"
                  />

                  <div className="flex-1 overflow-y-auto pr-1 flex flex-col gap-2">
                    {filteredEpisodes.map((ep, idx) => {
                      const originalIndex = detailData.episodes.findIndex(e => e.chapter_id === ep.chapter_id || e.title === ep.title);
                      const isActive = originalIndex === currentEpIndex;

                      return (
                        <button
                          key={idx}
                          onClick={() => {
                            loadEpisodeStream(originalIndex, null, true);
                            setShowFullscreenEpisodes(false);
                          }}
                          className={`flex items-center justify-between px-3.5 py-3 rounded-xl text-xs text-left transition-all ${
                            isActive 
                              ? 'bg-gradient-to-r from-rose-600 to-red-600 text-white font-bold shadow-md shadow-rose-600/30' 
                              : 'bg-white/5 hover:bg-white/10 text-gray-300 border border-white/5'
                          }`}
                        >
                          <span className="line-clamp-1">{ep.title}</span>
                          {isActive && <CheckCircle2 className="w-4 h-4 text-white shrink-0 ml-2" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right Sidebar: Episodes & Information */}
          <div className="p-5 flex flex-col gap-4 border-l border-white/10 bg-[#0B0C15] max-h-[600px] overflow-y-auto">
            
            {/* Auto Play Switch */}
            <div className="flex items-center justify-between p-3.5 rounded-2xl bg-white/5 border border-white/10">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-rose-400" />
                <span className="text-xs font-semibold text-gray-200">Auto Play Next Episode</span>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input 
                  type="checkbox" 
                  checked={autoPlayNext} 
                  onChange={(e) => setAutoPlayNext(e.target.checked)}
                  className="sr-only peer" 
                />
                <div className="w-10 h-5 bg-white/10 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-rose-600"></div>
              </label>
            </div>

            {/* Quality Stream Switcher */}
            {Object.keys(resolutions).length > 0 && (
              <div className="flex flex-col gap-2">
                <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider flex items-center gap-1.5">
                  <Sliders className="w-3.5 h-3.5 text-rose-400" />
                  Kualitas Stream
                </span>
                <div className="flex flex-wrap gap-2">
                  {Object.entries(resolutions).map(([label, url]) => (
                    <button
                      key={label}
                      onClick={() => setCurrentStreamUrl(url)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all ${
                        currentStreamUrl === url 
                          ? 'bg-rose-600 border-rose-500 text-white shadow-md shadow-rose-600/30' 
                          : 'bg-white/5 border-white/10 text-gray-300 hover:bg-white/10'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Episode List Header & Search Filter */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider flex items-center gap-1.5">
                  <Film className="w-3.5 h-3.5 text-rose-400" />
                  Daftar Episode ({detailData?.episodes?.length || 0})
                </span>
              </div>

              <input
                type="text"
                placeholder="Cari episode..."
                value={epSearch}
                onChange={(e) => setEpSearch(e.target.value)}
                className="w-full bg-white/5 text-white placeholder-gray-500 text-xs px-3.5 py-2.5 rounded-xl border border-white/10 focus:outline-none focus:border-rose-500 transition-all"
              />
            </div>

            {/* Episode List Grid */}
            <div className="grid grid-cols-1 gap-2 overflow-y-auto max-h-[280px] pr-1">
              {filteredEpisodes.map((ep, idx) => {
                const originalIndex = detailData.episodes.findIndex(e => e.chapter_id === ep.chapter_id || e.title === ep.title);
                const isActive = originalIndex === currentEpIndex;

                return (
                  <button
                    key={idx}
                    onClick={() => loadEpisodeStream(originalIndex)}
                    className={`flex items-center justify-between px-3.5 py-3 rounded-xl text-xs text-left transition-all ${
                      isActive 
                        ? 'bg-gradient-to-r from-rose-600 to-red-600 text-white font-bold shadow-md shadow-rose-600/30' 
                        : 'bg-white/5 hover:bg-white/10 text-gray-300 border border-white/5'
                    }`}
                  >
                    <span className="line-clamp-1">{ep.title}</span>
                    {isActive && <CheckCircle2 className="w-4 h-4 text-white shrink-0 ml-2" />}
                  </button>
                );
              })}
            </div>

            {/* Drama Synopsis */}
            {detailData?.sinopsis && (
              <div className="pt-3 border-t border-white/10 flex flex-col gap-1.5">
                <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider flex items-center gap-1.5">
                  <Info className="w-3.5 h-3.5 text-rose-400" />
                  Sinopsis
                </span>
                <p className="text-xs text-gray-300 line-clamp-4 leading-relaxed bg-white/5 p-3 rounded-xl border border-white/5">
                  {detailData.sinopsis}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
