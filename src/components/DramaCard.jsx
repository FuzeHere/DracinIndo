import React from 'react';
import { Play, Bookmark, Star, Film, Sparkles } from 'lucide-react';

const providerLabels = {
  dramabox: 'DramaBox',
  dramabox_dubindo: 'DramaBox (Dub Indo)',
  pinedrama: 'PineDrama',
  microdrama: 'MicroDrama',
  sodareels: 'SodaReels',
  reelshortv2: 'ReelShort',
  shortmax_v2: 'ShortMax',
  dramanova: 'DramaNova',
  goodshort: 'GoodShort',
  melolo: 'MeloLo',
  wetv: 'WeTV',
  nunodrama: 'NunoDrama',
  netshort: 'NetShort',
  freereels: 'FreeReels',
  flickreels: 'FlickReels',
  animex: 'AnimeX',
  nartodrama: 'NartoDrama'
};

export default function DramaCard({ drama, onClick, isBookmarked, onToggleBookmark }) {
  const fallbackCover = 'https://images.unsplash.com/photo-1574375927938-d5a98e8ffe85?w=500&q=80';
  const providerName = providerLabels[drama.provider] || drama.provider || 'Drama';

  const handleBookmarkClick = (e) => {
    e.stopPropagation();
    if (onToggleBookmark) {
      onToggleBookmark(drama);
    }
  };

  return (
    <div 
      onClick={() => onClick(drama)}
      className="drama-card group"
    >
      <div className="drama-poster-wrapper">
        <img 
          src={drama.cover || fallbackCover} 
          alt={drama.title}
          className="drama-poster"
          loading="lazy"
          onError={(e) => { e.target.src = fallbackCover; }}
        />
        
        {/* Episode Pill Badge */}
        <div className="drama-badge flex items-center gap-1">
          <Film className="w-3 h-3 text-rose-400" />
          <span>{drama.episode || 'Complete'}</span>
        </div>

        {/* Provider Tag Badge */}
        <div className="absolute bottom-2.5 left-2.5 px-2 py-0.5 rounded-md bg-rose-950/80 backdrop-blur-md border border-rose-500/30 text-[10px] font-extrabold text-rose-300 flex items-center gap-1 z-10 uppercase tracking-wider">
          <Sparkles className="w-2.5 h-2.5 text-rose-400" />
          <span>{providerName}</span>
        </div>

        {/* Quick Bookmark Button */}
        <button 
          onClick={handleBookmarkClick}
          className={`absolute top-2.5 right-2.5 p-2 rounded-xl backdrop-blur-md z-20 transition-all duration-300 ${
            isBookmarked 
              ? 'bg-rose-600 text-white shadow-lg shadow-rose-600/50 scale-105' 
              : 'bg-black/50 text-gray-300 hover:text-white hover:bg-black/80 hover:scale-110'
          }`}
          title={isBookmarked ? "Hapus dari simpanan" : "Simpan drama"}
        >
          <Bookmark className={`w-3.5 h-3.5 ${isBookmarked ? 'fill-white' : ''}`} />
        </button>

        {/* Hover Overlay with Glass Play Circle */}
        <div className="drama-card-overlay">
          <div className="play-icon-circle">
            <Play className="w-6 h-6 fill-white translate-x-0.5" />
          </div>
        </div>
      </div>

      {/* Drama Metadata Info */}
      <div className="drama-card-info">
        <h3 className="drama-title" title={drama.title}>
          {drama.title}
        </h3>
        <div className="drama-sub mt-1">
          <span className="text-rose-400 font-semibold">Sub Indo</span>
          <span>•</span>
          <span className="capitalize">{providerName}</span>
        </div>
      </div>
    </div>
  );
}
