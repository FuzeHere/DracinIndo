import React from 'react';
import { Play, Sparkles, Bookmark, Star, Zap, ShieldCheck, Film } from 'lucide-react';

export default function HeroBanner({ featuredDrama, onPlay, isBookmarked, onToggleBookmark }) {
  // If no featured drama yet, use clean fallback spotlight data
  const drama = featuredDrama || {
    title: "Bos CEO Jatuh Cinta pada Gadis Miskin",
    cover: "https://images.unsplash.com/photo-1574375927938-d5a98e8ffe85?w=1200&q=80",
    episode: "Episode 100",
    url: ""
  };

  return (
    <div className="relative rounded-3xl overflow-hidden mb-10 border border-white/10 bg-gradient-to-r from-[#121320] via-[#1A1B2E] to-[#0D0E17] shadow-2xl group">
      {/* Background Decorative Mesh & Glow */}
      <div className="absolute top-0 right-0 w-full md:w-2/3 h-full overflow-hidden opacity-30 group-hover:opacity-45 transition-opacity duration-700 pointer-events-none">
        <img 
          src={drama.cover} 
          alt={drama.title}
          className="w-full h-full object-cover object-center filter blur-xl scale-110"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#121320] via-[#121320]/80 to-transparent"></div>
        <div className="absolute inset-0 bg-gradient-to-t from-[#0D0E17] via-transparent to-transparent"></div>
      </div>

      <div className="absolute -top-24 -left-24 w-96 h-96 bg-rose-600/20 rounded-full blur-[100px] pointer-events-none animate-pulse-glow"></div>
      <div className="absolute -bottom-24 right-1/4 w-80 h-80 bg-purple-600/15 rounded-full blur-[100px] pointer-events-none"></div>

      {/* Main Banner Content */}
      <div className="relative z-10 p-6 sm:p-10 md:p-14 flex flex-col md:flex-row items-center justify-between gap-8">
        <div className="max-w-2xl flex flex-col items-start">
          {/* Top Tag & Sparkle Pill */}
          <div className="flex flex-wrap items-center gap-2.5 mb-4">
            <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold bg-gradient-to-r from-red-600/30 to-rose-600/30 text-rose-300 border border-rose-500/30 backdrop-blur-md shadow-sm">
              <Sparkles className="w-3.5 h-3.5 text-rose-400 animate-spin" style={{ animationDuration: '8s' }} />
              #1 Short Drama Indonesia
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-500/20 text-amber-300 border border-amber-500/30">
              <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
              9.9 Rate
            </span>
            <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-white/10 text-gray-300 border border-white/10">
              HD 1080p
            </span>
          </div>

          {/* Heading Title */}
          <h2 className="text-2xl sm:text-4xl md:text-5xl font-extrabold font-heading tracking-tight text-white mb-4 leading-tight">
            {drama.title}
          </h2>

          <p className="text-xs sm:text-sm md:text-base text-gray-300 mb-8 leading-relaxed max-w-xl">
            Saksikan ribuan episode drama pendek viral, mini series eksklusif, dan anime subtitle Indonesia. Player super cepat tanpa iklan dan bebas lag.
          </p>

          {/* Action CTA Buttons */}
          <div className="flex flex-wrap items-center gap-4">
            <button 
              onClick={() => onPlay(drama)}
              className="btn-primary py-3 px-7 text-sm rounded-xl font-bold flex items-center gap-2 group/btn shadow-lg shadow-rose-600/30"
            >
              <Play className="w-4 h-4 fill-white group-hover/btn:scale-110 transition-transform" />
              Nonton Sekarang
            </button>

            {onToggleBookmark && (
              <button 
                onClick={() => onToggleBookmark(drama)}
                className={`btn-secondary py-3 px-5 text-sm rounded-xl font-semibold flex items-center gap-2 transition-all ${
                  isBookmarked 
                    ? 'bg-rose-600/20 text-rose-300 border-rose-500/40' 
                    : 'hover:bg-white/10'
                }`}
              >
                <Bookmark className={`w-4 h-4 ${isBookmarked ? 'fill-rose-400 text-rose-400' : ''}`} />
                {isBookmarked ? 'Tersimpan' : 'Simpan'}
              </button>
            )}
          </div>

          {/* Feature Highlights Footer Pill */}
          <div className="flex flex-wrap items-center gap-6 mt-8 pt-6 border-t border-white/10 text-xs text-gray-400">
            <div className="flex items-center gap-1.5">
              <Zap className="w-4 h-4 text-rose-400" />
              <span>Streaming Bebas Buffer</span>
            </div>
            <div className="flex items-center gap-1.5">
              <Film className="w-4 h-4 text-purple-400" />
              <span>Full Subtitle Indonesia</span>
            </div>
            <div className="flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span>100% Gratis & Tanpa Iklan</span>
            </div>
          </div>
        </div>

        {/* Right Side Poster Preview Card */}
        <div className="hidden lg:block shrink-0 w-64 aspect-[2/3] relative rounded-2xl overflow-hidden shadow-2xl border border-white/15 group-hover:scale-105 transition-transform duration-500">
          <img 
            src={drama.cover} 
            alt={drama.title}
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent flex items-end p-4">
            <div className="flex items-center justify-between w-full">
              <span className="text-xs font-bold text-white bg-black/60 backdrop-blur-md px-2.5 py-1 rounded-lg border border-white/10">
                {drama.episode || 'Mini Series'}
              </span>
              <div className="w-8 h-8 rounded-full bg-rose-600 text-white flex items-center justify-center shadow-lg">
                <Play className="w-4 h-4 fill-white translate-x-0.5" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
