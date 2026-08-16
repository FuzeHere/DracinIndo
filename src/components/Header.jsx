import React, { useState } from 'react';
import { Search, Film, Bookmark, History, Home, Tag, PlayCircle, X, Menu, Flame } from 'lucide-react';

export default function Header({ activeTab, setActiveTab, onSearch, searchQuery }) {
  const [query, setQuery] = useState(searchQuery || '');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  React.useEffect(() => {
    setQuery(searchQuery || '');
  }, [searchQuery]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    if (onSearch) {
      onSearch(query);
    }
  };

  const handleClearSearch = () => {
    setQuery('');
    if (onSearch) {
      onSearch('');
    }
  };

  const navItems = [
    { id: 'home', label: 'Beranda', icon: Home },
    { id: 'genres', label: 'Kategori', icon: Tag },
    { id: 'bookmarks', label: 'Tersimpan', icon: Bookmark },
    { id: 'history', label: 'Riwayat', icon: History },
  ];

  return (
    <header className="glass-nav sticky top-0 z-50 px-4 sm:px-8 py-3.5 transition-all">
      <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
        
        {/* Brand Logo */}
        <div 
          onClick={() => {
            setActiveTab('home');
            setMobileMenuOpen(false);
          }}
          className="flex items-center gap-3 cursor-pointer group shrink-0"
        >
          <div className="relative w-10 h-10 rounded-xl bg-gradient-to-tr from-rose-600 via-red-500 to-amber-500 flex items-center justify-center shadow-lg shadow-rose-600/30 group-hover:scale-105 transition-transform">
            <PlayCircle className="w-6 h-6 text-white fill-white/30" />
            <div className="absolute -top-1 -right-1 w-3 h-3 bg-emerald-400 rounded-full border-2 border-[#07070B] animate-pulse"></div>
          </div>
          
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold font-heading tracking-wide bg-gradient-to-r from-white via-slate-100 to-rose-400 bg-clip-text text-transparent flex items-center gap-1">
              Dracin<span className="text-rose-500">Indo</span>
            </h1>
            <p className="text-[10px] text-gray-400 font-semibold tracking-widest uppercase">Short Series & Anime</p>
          </div>
        </div>

        {/* Desktop Navigation Tabs */}
        <nav className="hidden md:flex items-center gap-1.5 bg-white/5 p-1.5 rounded-2xl border border-white/10 backdrop-blur-md">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;

            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all duration-200 ${
                  isActive
                    ? 'bg-gradient-to-r from-rose-600 to-red-600 text-white shadow-md shadow-rose-600/35 border border-rose-500/40'
                    : 'text-gray-300 hover:text-white hover:bg-white/10'
                }`}
              >
                <Icon className={`w-4 h-4 ${isActive ? 'text-white' : 'text-gray-400'}`} />
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Search Bar */}
        <form onSubmit={handleSearchSubmit} className="relative hidden sm:block w-64 md:w-72 lg:w-80">
          <input
            type="text"
            placeholder="Cari drama, genre, episode..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-full bg-white/5 text-white placeholder-gray-400 pl-10 pr-9 py-2.5 rounded-xl border border-white/10 focus:outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-500/25 text-xs sm:text-sm transition-all"
          />
          <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          
          {query && (
            <button
              type="button"
              onClick={handleClearSearch}
              className="absolute right-3 top-1/2 -translate-y-1/2 p-0.5 rounded-md hover:bg-white/10 text-gray-400 hover:text-white transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </form>

        {/* Mobile Menu Toggle Button */}
        <button
          onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          className="md:hidden p-2.5 rounded-xl bg-white/5 border border-white/10 text-gray-300 hover:text-white transition-colors"
          aria-label="Toggle Navigation Menu"
        >
          {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {/* Mobile Expandable Menu */}
      {mobileMenuOpen && (
        <div className="md:hidden mt-3 pt-3 border-t border-white/10 flex flex-col gap-3 pb-2 animate-slide-up">
          {/* Mobile Search Bar */}
          <form onSubmit={handleSearchSubmit} className="relative w-full">
            <input
              type="text"
              placeholder="Cari drama pendek..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="w-full bg-white/5 text-white placeholder-gray-400 pl-10 pr-9 py-2 rounded-xl border border-white/10 focus:outline-none focus:border-rose-500 text-xs"
            />
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            {query && (
              <button
                type="button"
                onClick={handleClearSearch}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </form>

          {/* Mobile Nav Links Grid */}
          <div className="grid grid-cols-2 gap-2">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;

              return (
                <button
                  key={item.id}
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`flex items-center gap-2.5 px-4 py-2.5 rounded-xl text-xs font-semibold transition-all ${
                    isActive
                      ? 'bg-rose-600 text-white shadow-md'
                      : 'bg-white/5 text-gray-300 hover:bg-white/10'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </header>
  );
}
