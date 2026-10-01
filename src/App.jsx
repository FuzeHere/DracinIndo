import React, { useEffect, useState } from 'react';
import Header from './components/Header';
import HeroBanner from './components/HeroBanner';
import ProviderSelector from './components/ProviderSelector';
import DramaCard from './components/DramaCard';
import GenrePills from './components/GenrePills';
import VideoPlayerModal from './components/VideoPlayerModal';
import { Film, Sparkles, Bookmark, History, Search, RefreshCw, Layers, Flame, Zap, Heart, Shield, Crown } from 'lucide-react';
import axios from 'axios';

export default function App() {
  const [activeTab, setActiveTab] = useState('home');

  const [providers, setProviders] = useState([]);
  const [selectedProvider, setSelectedProvider] = useState('nartodrama');

  const [dramas, setDramas] = useState([]);
  const [genres, setGenres] = useState([]);
  const [selectedGenre, setSelectedGenre] = useState(null);

  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [searchQuery, setSearchQuery] = useState('');

  const [selectedDrama, setSelectedDrama] = useState(null);

  // Local Storage States
  const [bookmarks, setBookmarks] = useState(() => {
    try {
      const saved = localStorage.getItem('dracin_bookmarks');
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  });

  const [history, setHistory] = useState(() => {
    try {
      const saved = localStorage.getItem('dracin_history');
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  });

  // Save Bookmarks to LocalStorage
  useEffect(() => {
    try {
      localStorage.setItem('dracin_bookmarks', JSON.stringify(bookmarks));
    } catch (e) {}
  }, [bookmarks]);

  // Save History to LocalStorage
  useEffect(() => {
    try {
      localStorage.setItem('dracin_history', JSON.stringify(history));
    } catch (e) {}
  }, [history]);

  // Periodic Heartbeat Ping (keeps server alive while tab is open)
  useEffect(() => {
    const sendHeartbeat = () => {
      axios.post('/api/heartbeat').catch(() => {});
    };

    sendHeartbeat();
    const interval = setInterval(sendHeartbeat, 10000);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        sendHeartbeat();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  // Fetch Providers and Genres on Mount
  useEffect(() => {
    axios.get('/api/providers')
      .then(res => {
        if (res.data.status) {
          setProviders(res.data.data);
        }
      })
      .catch(err => console.error('Providers fetch error:', err));

    axios.get('/api/genres')
      .then(res => {
        if (res.data.status) {
          setGenres(res.data.data);
        }
      })
      .catch(err => console.error('Genres fetch error:', err));
  }, []);

  // Fetch Dramas based on Provider, Page & Active Tab
  useEffect(() => {
    if (activeTab === 'bookmarks' || activeTab === 'history') {
      setLoading(false);
      return;
    }

    setLoading(true);
    let endpoint = `/api/ongoing?provider=${selectedProvider}&page=${page}`;

    if (searchQuery) {
      endpoint = `/api/search?q=${encodeURIComponent(searchQuery)}&provider=${selectedProvider}`;
    } else if (selectedGenre && selectedProvider === 'nartodrama' && selectedGenre.url) {
      endpoint = `/api/ongoing?provider=nartodrama&genreUrl=${encodeURIComponent(selectedGenre.url)}&page=${page}`;
    }

    axios.get(endpoint)
      .then(res => {
        if (res.data.status) {
          if ((!res.data.data || res.data.data.length === 0) && selectedProvider !== 'nartodrama' && !searchQuery) {
            console.warn(`Provider ${selectedProvider} returned empty, auto-switching to NartoDrama`);
            setSelectedProvider('nartodrama');
          } else {
            setDramas(res.data.data || []);
          }
        }
      })
      .catch(err => {
        console.error('Dramas fetch error:', err);
        if (selectedProvider !== 'nartodrama') {
          setSelectedProvider('nartodrama');
        }
      })
      .finally(() => setLoading(false));
  }, [selectedProvider, page, searchQuery, activeTab, selectedGenre]);

  // Toggle Bookmark helper
  const handleToggleBookmark = (drama) => {
    setBookmarks(prev => {
      const exists = prev.some(b => b.id === drama.id || b.url === drama.url);
      if (exists) {
        return prev.filter(b => (b.id !== drama.id && b.url !== drama.url));
      } else {
        return [drama, ...prev];
      }
    });
  };

  // Record History helper
  const handleRecordHistory = (drama, episode) => {
    setHistory(prev => {
      const filtered = prev.filter(h => (h.id !== drama.id && h.url !== drama.url));
      return [
        {
          ...drama,
          lastWatchedEp: episode?.title || 'Episode',
          watchedAt: new Date().toISOString()
        },
        ...filtered
      ];
    });
  };

  const handleSearch = (query) => {
    setSearchQuery(query);
    setPage(1);
    setSelectedGenre(null);
    setActiveTab('home');
  };

  const isBookmarked = (drama) => bookmarks.some(b => (b.id === drama.id || b.url === drama.url));

  const featuredDrama = dramas.length > 0 ? dramas[0] : null;
  const currentProviderObj = providers.find(p => p.id === selectedProvider) || { name: 'DramaBox' };

  return (
    <div className="min-h-screen bg-[#07070B] text-white flex flex-col font-sans selection:bg-rose-600 selection:text-white bg-mesh-glow">
      {/* Header Navigation */}
      <Header
        activeTab={activeTab}
        setActiveTab={(tab) => {
          setActiveTab(tab);
          if (tab === 'home') setSearchQuery('');
        }}
        onSearch={handleSearch}
        searchQuery={searchQuery}
      />

      {/* Main Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        
        {/* Spotlight Hero Banner Section */}
        {activeTab === 'home' && !searchQuery && (
          <HeroBanner
            featuredDrama={featuredDrama}
            onPlay={(d) => setSelectedDrama(d)}
            isBookmarked={featuredDrama ? isBookmarked(featuredDrama) : false}
            onToggleBookmark={handleToggleBookmark}
          />
        )}

        {/* Multi-Provider Selector Pills */}
        {activeTab === 'home' && (
          <ProviderSelector
            providers={providers}
            selectedProvider={selectedProvider}
            onSelectProvider={(pId) => {
              setSelectedProvider(pId);
              setPage(1);
            }}
          />
        )}

        {/* Genre Filters Pill Bar */}
        {activeTab === 'home' && genres.length > 0 && selectedProvider === 'nartodrama' && (
          <div className="mb-8">
            <GenrePills
              genres={genres}
              selectedGenre={selectedGenre}
              onSelectGenre={(g) => setSelectedGenre(g)}
            />
          </div>
        )}

        {/* Section Heading Bar */}
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-rose-600/15 border border-rose-500/30 flex items-center justify-center text-rose-400 shadow-sm">
              {activeTab === 'home' && <Flame className="w-5 h-5" />}
              {activeTab === 'genres' && <Layers className="w-5 h-5" />}
              {activeTab === 'bookmarks' && <Bookmark className="w-5 h-5" />}
              {activeTab === 'history' && <History className="w-5 h-5" />}
            </div>

            <div>
              <h2 className="text-xl sm:text-2xl font-extrabold font-heading text-white tracking-tight">
                {activeTab === 'home' && (searchQuery ? `Hasil Pencarian: "${searchQuery}"` : `Koleksi ${currentProviderObj.name}`)}
                {activeTab === 'genres' && 'Kategori & Tag Popular'}
                {activeTab === 'bookmarks' && 'Drama Tersimpan'}
                {activeTab === 'history' && 'Riwayat Tontonan'}
              </h2>
              <p className="text-xs text-gray-400">
                {activeTab === 'home' && `Streaming drama populer dari ${currentProviderObj.name} dengan subtitle Indonesia`}
                {activeTab === 'genres' && 'Temukan short drama berdasarkan topik kesukaan Anda'}
                {activeTab === 'bookmarks' && `Disimpan lokal di perangkat Anda (${bookmarks.length} Drama)`}
                {activeTab === 'history' && `Terakhir kali ditonton (${history.length} Drama)`}
              </p>
            </div>
          </div>

          {activeTab === 'home' && (
            <button
              onClick={() => {
                setLoading(true);
                axios.get(`/api/ongoing?provider=${selectedProvider}&page=${page}`)
                  .then(res => { if (res.data.status) setDramas(res.data.data); })
                  .finally(() => setLoading(false));
              }}
              className="btn-secondary py-2 px-3.5 text-xs rounded-xl flex items-center gap-2 text-gray-300 hover:text-white"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Segarkan</span>
            </button>
          )}
        </div>

        {/* Content Display Area */}
        {loading ? (
          <div className="drama-grid">
            {Array.from({ length: 12 }).map((_, i) => (
              <div key={i} className="flex flex-col gap-3">
                <div className="skeleton aspect-[1/1.42] w-full rounded-2xl"></div>
                <div className="skeleton h-4 w-3/4"></div>
                <div className="skeleton h-3 w-1/2"></div>
              </div>
            ))}
          </div>
        ) : (
          <>
            {activeTab === 'home' && (
              dramas.length > 0 ? (
                <div className="drama-grid">
                  {dramas.map((drama, idx) => (
                    <DramaCard
                      key={idx}
                      drama={drama}
                      onClick={(d) => setSelectedDrama(d)}
                      isBookmarked={isBookmarked(drama)}
                      onToggleBookmark={handleToggleBookmark}
                    />
                  ))}
                </div>
              ) : (
                <div className="py-20 text-center flex flex-col items-center justify-center max-w-md mx-auto">
                  <div className="w-20 h-20 rounded-3xl bg-white/5 border border-white/10 flex items-center justify-center text-gray-400 mb-5 shadow-2xl">
                    <Search className="w-10 h-10 stroke-1 text-gray-500" />
                  </div>
                  <h3 className="text-xl font-bold text-white mb-2">
                    {searchQuery ? `Tidak Ada Hasil untuk "${searchQuery}"` : 'Belum Ada Drama'}
                  </h3>
                  <p className="text-sm text-gray-400 mb-6 leading-relaxed">
                    {searchQuery
                      ? `Tidak ditemukan drama dengan kata kunci ini di provider ${currentProviderObj.name}. Coba cari di provider lain atau gunakan kata kunci yang lebih umum.`
                      : `Sedang memuat data atau tidak ada judul yang tersedia untuk provider ${currentProviderObj.name}.`}
                  </p>
                  <div className="flex flex-wrap gap-2 justify-center">
                    {providers.slice(0, 5).map(p => (
                      <button
                        key={p.id}
                        onClick={() => setSelectedProvider(p.id)}
                        className={`text-xs px-3.5 py-2 rounded-xl transition-all font-medium ${
                          selectedProvider === p.id
                            ? 'bg-rose-600 text-white shadow-lg shadow-rose-600/30'
                            : 'bg-white/5 hover:bg-white/10 text-gray-300 border border-white/10'
                        }`}
                      >
                        Cari di {p.name}
                      </button>
                    ))}
                  </div>
                </div>
              )
            )}

            {/* Categories View */}
            {activeTab === 'genres' && (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                {genres.map((g, idx) => (
                  <div
                    key={idx}
                    onClick={() => {
                      setSelectedGenre(g);
                      setSelectedProvider('nartodrama');
                      setActiveTab('home');
                    }}
                    className="p-5 rounded-2xl glass-panel border border-white/10 hover:border-rose-500/50 hover:bg-white/10 transition-all cursor-pointer group flex flex-col justify-between min-h-[120px] shadow-lg"
                  >
                    <div className="flex items-center justify-between">
                      <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-rose-600/30 to-purple-600/30 border border-rose-500/30 flex items-center justify-center text-rose-400 group-hover:scale-110 transition-transform">
                        <Layers className="w-5 h-5" />
                      </div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-rose-400 px-2 py-0.5 bg-rose-600/10 rounded-md border border-rose-500/20">
                        Genre
                      </span>
                    </div>

                    <div className="mt-4">
                      <h3 className="text-base font-bold text-white group-hover:text-rose-400 transition-colors">
                        {g.title}
                      </h3>
                      <p className="text-xs text-gray-400 mt-0.5">Jelajahi Koleksi Drama</p>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Bookmarks Tab */}
            {activeTab === 'bookmarks' && (
              bookmarks.length > 0 ? (
                <div className="drama-grid">
                  {bookmarks.map((drama, idx) => (
                    <DramaCard
                      key={idx}
                      drama={drama}
                      onClick={(d) => setSelectedDrama(d)}
                      isBookmarked={true}
                      onToggleBookmark={handleToggleBookmark}
                    />
                  ))}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center py-20 text-center glass-panel p-8 max-w-lg mx-auto my-12 border border-white/10">
                  <div className="w-16 h-16 rounded-2xl bg-rose-600/10 border border-rose-500/20 text-rose-400 flex items-center justify-center mb-4">
                    <Bookmark className="w-8 h-8 stroke-1.5" />
                  </div>
                  <h3 className="text-xl font-bold text-white mb-2 font-heading">Belum Ada Drama Tersimpan</h3>
                  <p className="text-xs text-gray-400 mb-6 leading-relaxed">
                    Klik ikon bookmark pada poster drama favorit Anda untuk menyimpannya ke dalam daftar tontonan.
                  </p>
                  <button onClick={() => setActiveTab('home')} className="btn-primary rounded-xl">
                    Jelajahi Drama Sekarang
                  </button>
                </div>
              )
            )}

            {/* Watch History Tab */}
            {activeTab === 'history' && (
              history.length > 0 ? (
                <div className="drama-grid">
                  {history.map((drama, idx) => (
                    <DramaCard
                      key={idx}
                      drama={drama}
                      onClick={(d) => setSelectedDrama(d)}
                      isBookmarked={isBookmarked(drama)}
                      onToggleBookmark={handleToggleBookmark}
                    />
                  ))}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center py-20 text-center glass-panel p-8 max-w-lg mx-auto my-12 border border-white/10">
                  <div className="w-16 h-16 rounded-2xl bg-purple-600/10 border border-purple-500/20 text-purple-400 flex items-center justify-center mb-4">
                    <History className="w-8 h-8 stroke-1.5" />
                  </div>
                  <h3 className="text-xl font-bold text-white mb-2 font-heading">Belum Ada Riwayat Tontonan</h3>
                  <p className="text-xs text-gray-400 mb-6 leading-relaxed">
                    Drama dan episode yang Anda tonton akan otomatis dicatat di sini agar Anda bisa melanjutkan tontonan kapan saja.
                  </p>
                  <button onClick={() => setActiveTab('home')} className="btn-primary rounded-xl">
                    Mulai Nonton
                  </button>
                </div>
              )
            )}
          </>
        )}

        {/* Pagination Bar */}
        {activeTab === 'home' && !searchQuery && (
          <div className="flex items-center justify-center gap-3 mt-14">
            <button
              disabled={page <= 1}
              onClick={() => setPage(p => Math.max(1, p - 1))}
              className="btn-secondary rounded-xl disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Sebelumnya
            </button>
            <span className="px-5 py-2.5 rounded-xl bg-white/5 border border-white/10 text-xs font-bold font-mono">
              Halaman {page}
            </span>
            <button
              onClick={() => setPage(p => p + 1)}
              className="btn-secondary rounded-xl"
            >
              Selanjutnya
            </button>
          </div>
        )}
      </main>

      {/* Embedded Video Player Modal */}
      {selectedDrama && (
        <VideoPlayerModal
          drama={selectedDrama}
          onClose={() => setSelectedDrama(null)}
          isBookmarked={isBookmarked(selectedDrama)}
          onToggleBookmark={handleToggleBookmark}
          onRecordHistory={handleRecordHistory}
        />
      )}

      {/* Modern Footer */}
      <footer className="border-t border-white/10 bg-[#040407] py-10 px-6 mt-20">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-rose-600 to-amber-500 flex items-center justify-center font-bold text-xs text-white">
              DI
            </div>
            <div>
              <p className="text-sm font-extrabold font-heading text-white">DracinIndo</p>
              <p className="text-[11px] text-gray-500">Platform Streaming Short Drama & Series #1 Indonesia</p>
            </div>
          </div>

          <div className="flex items-center gap-6 text-xs text-gray-400">
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping"></span>
              NunoDrama REST Gateway Active
            </span>
            <span>•</span>
            <span>30+ Platforms Supported</span>
          </div>

          <p className="text-xs text-gray-500">
            © 2026 DracinIndo. Built with React, Express & HLS.js.
          </p>
        </div>
      </footer>
    </div>
  );
}
