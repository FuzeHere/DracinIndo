import React, { useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import { 
  X, Play, Pause, Volume2, VolumeX, Maximize, RotateCcw, RotateCw, 
  CheckCircle2, Bookmark, Film, ListFilter, Sliders, Info, Sparkles, HelpCircle, AlertTriangle
} from 'lucide-react';
import axios from 'axios';

export default function VideoPlayerModal({ drama, onClose, isBookmarked, onToggleBookmark, onRecordHistory }) {
  const videoRef = useRef(null);
  const hlsRef = useRef(null);

  const [loadingDetails, setLoadingDetails] = useState(true);
  const [detailData, setDetailData] = useState(null);

  const [currentEpIndex, setCurrentEpIndex] = useState(0);
  const [currentStreamUrl, setCurrentStreamUrl] = useState('');
  const [loadingStream, setLoadingStream] = useState(false);
  const [streamError, setStreamError] = useState(false);
  const [resolutions, setResolutions] = useState({});

  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);

  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [autoPlayNext, setAutoPlayNext] = useState(true);
  const [epSearch, setEpSearch] = useState('');
  const [showShortcuts, setShowShortcuts] = useState(false);

  const provider = drama.provider || 'dramabox';
  const bookId = drama.book_id || drama.id;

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

  // 2. Load Episode Stream URL
  const loadEpisodeStream = async (index, episodesList) => {
    const eps = episodesList || detailData?.episodes;
    if (!eps || !eps[index]) return;

    setCurrentEpIndex(index);
    setLoadingStream(true);
    setStreamError(false);
    setCurrentStreamUrl('');
    const targetEp = eps[index];

    try {
      const params = new URLSearchParams({
        provider,
        episode_num: targetEp.number || (index + 1),
        ...(bookId ? { book_id: bookId } : {}),
        ...(targetEp.chapter_id ? { chapter_id: targetEp.chapter_id } : {}),
        ...(targetEp.url ? { url: targetEp.url } : {})
      });

      const res = await axios.get(`/api/stream-url?${params.toString()}`);
      if (res.data.status && res.data.data.streamUrl) {
        setCurrentStreamUrl(res.data.data.streamUrl);
        setResolutions(res.data.data.resolutions || {});
        if (onRecordHistory) {
          onRecordHistory(drama, targetEp);
        }
      } else {
        setStreamError(true);
      }
    } catch (err) {
      console.error('Error fetching stream URL:', err);
      setStreamError(true);
    } finally {
      setLoadingStream(false);
    }
  };

  // 3. Attach Video Stream (HLS.js for .m3u8 or native HTML5 <video> for .mp4)
  useEffect(() => {
    if (!currentStreamUrl || !videoRef.current) return;

    const video = videoRef.current;
    const currentEpUrl = detailData?.episodes?.[currentEpIndex]?.url || drama.url || 'https://narto-drama.com/';
    
    // Check if currentStreamUrl is already a local proxy URL or direct external URL
    const proxyUrl = currentStreamUrl.startsWith('/api/') || currentStreamUrl.includes('redmi.nunodrama.my.id/api/')
      ? currentStreamUrl 
      : `/api/proxy-stream?url=${encodeURIComponent(currentStreamUrl)}&referer=${encodeURIComponent(currentEpUrl)}`;

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    setIsBuffering(false);

    const isMp4 = currentStreamUrl.includes('.mp4') || (!currentStreamUrl.includes('.m3u8') && !currentStreamUrl.includes('/e/m/') && !currentStreamUrl.includes('/e/p/') && !currentStreamUrl.includes('playlist'));

    if (isMp4) {
      // Direct MP4 video stream: use native HTML5 video element with auto range support
      video.src = proxyUrl;
      video.load();
      video.play().then(() => {
        setIsPlaying(true);
      }).catch(e => {
        console.log('Autoplay prevented or video play error:', e);
      });
    } else if (Hls.isSupported()) {
      // Advanced VOD HLS stream configuration - solves buffering > 1 minute
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false, // Critical: Disable Low Latency mode for VOD drama playback
        backBufferLength: 90, // Keep 90s backbuffer to allow seamless rewinding without re-fetching
        maxBufferLength: 60, // Buffer up to 60s ahead
        maxMaxBufferLength: 180, // Buffer up to 180s ahead (full short drama episode)
        maxBufferSize: 60 * 1024 * 1024, // 60MB max buffer size
        maxBufferHole: 0.5, // Automatically skip over micro PTS gaps/holes
        highBufferWatchdogPeriod: 2,
        nudgeOffset: 0.2, // Nudge forward if stalled on timestamp gap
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
      hls.loadSource(proxyUrl);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        video.play().catch(e => console.log('Autoplay prevented:', e));
        setIsPlaying(true);
      });

      hls.on(Hls.Events.ERROR, (event, data) => {
        console.warn('[HLS Event]', data.type, data.details, 'Fatal:', data.fatal);

        if (data.fatal) {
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
              console.warn('[HLS] Fatal error, falling back to native player...');
              hls.destroy();
              hlsRef.current = null;
              video.src = proxyUrl;
              video.play().then(() => {
                setIsPlaying(true);
              }).catch(() => {
                setStreamError(true);
              });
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
      video.src = proxyUrl;
      video.play().catch(e => console.log('Autoplay prevented:', e));
      setIsPlaying(true);
    } else {
      video.src = proxyUrl;
      video.play().catch(() => setStreamError(true));
    }

    return () => {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
  }, [currentStreamUrl]);

  // Active Stall & Buffer Watchdog to automatically recover playback if it freezes
  useEffect(() => {
    let lastTime = 0;
    let stallCount = 0;

    const interval = setInterval(() => {
      const video = videoRef.current;
      if (!video || video.paused || video.ended || !isPlaying) {
        stallCount = 0;
        return;
      }

      // Check if currentTime is frozen despite playing state
      if (Math.abs(video.currentTime - lastTime) < 0.1 && video.currentTime > 0.5) {
        stallCount++;
        // If frozen for 2.5s or more (e.g. at 1 min buffer edge)
        if (stallCount >= 2) {
          console.warn(`[Watchdog] Playback freeze detected at ${video.currentTime.toFixed(2)}s, recovering...`);
          setIsBuffering(true);

          if (hlsRef.current) {
            // Nudge forward past PTS gap or re-trigger load
            video.currentTime += 0.2;
            hlsRef.current.startLoad();
          } else {
            // Native video stall recovery
            const curr = video.currentTime;
            video.currentTime = curr + 0.05;
            video.play().catch(() => {});
          }
          stallCount = 0;
        }
      } else {
        stallCount = 0;
        lastTime = video.currentTime;
      }
    }, 1500);

    return () => clearInterval(interval);
  }, [isPlaying]);

  // 4. Handle Video Playback Events & Auto-Play Next Episode
  const handleTimeUpdate = () => {
    if (videoRef.current) {
      setProgress(videoRef.current.currentTime);
      setDuration(videoRef.current.duration || 0);
    }
  };

  const handleVideoEnded = () => {
    setIsPlaying(false);
    if (autoPlayNext && detailData?.episodes && currentEpIndex < detailData.episodes.length - 1) {
      const nextIdx = currentEpIndex + 1;
      console.log(`Auto playing next episode: Index ${nextIdx}`);
      loadEpisodeStream(nextIdx);
    }
  };

  const togglePlay = () => {
    if (videoRef.current) {
      if (isPlaying) {
        videoRef.current.pause();
      } else {
        videoRef.current.play();
      }
      setIsPlaying(!isPlaying);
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

  const toggleFullscreen = () => {
    if (videoRef.current) {
      if (videoRef.current.requestFullscreen) {
        videoRef.current.requestFullscreen();
      }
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
        if (videoRef.current) videoRef.current.currentTime += 5;
      } else if (e.code === 'ArrowLeft') {
        if (videoRef.current) videoRef.current.currentTime -= 5;
      } else if (e.code === 'KeyF') {
        toggleFullscreen();
      } else if (e.code === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isPlaying]);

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
          
          {/* Left: Video Player Canvas */}
          <div className="lg:col-span-2 bg-[#040407] flex flex-col justify-between relative group">
            <div className="relative w-full aspect-video bg-black flex items-center justify-center overflow-hidden">
              <video
                ref={videoRef}
                onPlay={() => setIsPlaying(true)}
                onPlaying={() => {
                  setIsPlaying(true);
                  setIsBuffering(false);
                }}
                onPause={() => setIsPlaying(false)}
                onWaiting={() => setIsBuffering(true)}
                onStalled={() => setIsBuffering(true)}
                onCanPlay={() => setIsBuffering(false)}
                onTimeUpdate={handleTimeUpdate}
                onEnded={handleVideoEnded}
                className="w-full h-full object-contain"
                playsInline
              />

              {/* In-Playback Buffering Spinner Overlay */}
              {isBuffering && !loadingStream && !streamError && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/40 backdrop-blur-[2px] gap-2.5 z-10 pointer-events-none transition-all">
                  <div className="w-10 h-10 border-3 border-rose-500 border-t-transparent rounded-full animate-spin"></div>
                  <span className="text-[11px] font-medium text-white/90 bg-black/70 px-3.5 py-1 rounded-full border border-white/10 shadow-lg tracking-wide">
                    Menstabilkan buffering...
                  </span>
                </div>
              )}

              {loadingStream && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#040407]/90 gap-3 z-20">
                  <div className="w-12 h-12 border-4 border-rose-600 border-t-transparent rounded-full animate-spin"></div>
                  <p className="text-xs font-semibold text-gray-300 tracking-wide">Menyiapkan Streaming HLS High-Speed...</p>
                </div>
              )}

              {!loadingStream && streamError && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#040407]/95 gap-3 p-6 text-center z-20">
                  <div className="w-12 h-12 rounded-2xl bg-rose-600/15 text-rose-400 border border-rose-500/30 flex items-center justify-center font-bold">
                    <AlertTriangle className="w-6 h-6" />
                  </div>
                  <h4 className="text-sm font-bold text-white">Stream Video Belum Tersedia</h4>
                  <p className="text-xs text-gray-400 max-w-sm">
                    Episode ini belum diunggah atau tidak tersedia di server sumber platform. Silakan pilih episode lainnya.
                  </p>
                </div>
              )}
            </div>

            {/* Video Custom Controls Bar */}
            <div className="p-4 bg-gradient-to-t from-black via-black/90 to-transparent flex flex-col gap-2.5">
              {/* Progress Slider */}
              <input
                type="range"
                min="0"
                max={duration || 100}
                value={progress}
                onChange={handleSeek}
                className="w-full h-1.5 bg-white/20 rounded-lg appearance-none cursor-pointer accent-rose-600 hover:h-2.5 transition-all"
              />

              <div className="flex items-center justify-between text-xs text-gray-300">
                <div className="flex items-center gap-4">
                  <button onClick={togglePlay} className="hover:text-rose-400 transition-colors p-1">
                    {isPlaying ? <Pause className="w-5 h-5 text-white" /> : <Play className="w-5 h-5 fill-white text-white" />}
                  </button>

                  <div className="flex items-center gap-2">
                    <button onClick={toggleMute} className="hover:text-rose-400 transition-colors p-1">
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

                  <span className="font-mono text-[11px] text-gray-400">{formatTime(progress)} / {formatTime(duration)}</span>
                </div>

                <div className="flex items-center gap-3">
                  {/* Playback Speed Selector */}
                  <div className="flex items-center gap-1 bg-white/5 rounded-lg p-1 border border-white/10">
                    {[1, 1.25, 1.5, 2].map(speed => (
                      <button
                        key={speed}
                        onClick={() => handleSpeedChange(speed)}
                        className={`px-2 py-0.5 rounded text-[11px] font-semibold transition-all ${
                          playbackSpeed === speed ? 'bg-rose-600 text-white shadow-sm' : 'text-gray-400 hover:text-white'
                        }`}
                      >
                        {speed}x
                      </button>
                    ))}
                  </div>

                  <button onClick={toggleFullscreen} className="hover:text-rose-400 transition-colors p-1">
                    <Maximize className="w-5 h-5" />
                  </button>
                </div>
              </div>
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
