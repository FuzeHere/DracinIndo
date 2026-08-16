import React, { useRef, useState, useEffect } from 'react';
import { 
  Crown, Zap, Flame, Sparkles, Film, Tv, Play, Heart, Clapperboard, Layers,
  ChevronLeft, ChevronRight 
} from 'lucide-react';

const iconMap = {
  Crown,
  Zap,
  Flame,
  Sparkles,
  Film,
  Tv,
  Play,
  Heart,
  Clapperboard,
  Layers
};

export default function ProviderSelector({ providers, selectedProvider, onSelectProvider }) {
  const scrollContainerRef = useRef(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [startX, setStartX] = useState(0);
  const [scrollLeft, setScrollLeft] = useState(0);
  const [dragMoved, setDragMoved] = useState(false);

  const checkScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 6);
    setCanScrollRight(el.scrollLeft < el.scrollWidth - el.clientWidth - 6);
  };

  useEffect(() => {
    checkScroll();
    window.addEventListener('resize', checkScroll);
    return () => window.removeEventListener('resize', checkScroll);
  }, [providers]);

  // Scroll to active item on change
  useEffect(() => {
    checkScroll();
  }, [selectedProvider]);

  const handleScroll = (direction) => {
    if (!scrollContainerRef.current) return;
    const scrollAmount = 300;
    scrollContainerRef.current.scrollBy({
      left: direction === 'left' ? -scrollAmount : scrollAmount,
      behavior: 'smooth'
    });
  };

  // Mouse Drag to Scroll handlers
  const handleMouseDown = (e) => {
    setIsDragging(true);
    setDragMoved(false);
    setStartX(e.pageX - (scrollContainerRef.current?.offsetLeft || 0));
    setScrollLeft(scrollContainerRef.current?.scrollLeft || 0);
  };

  const handleMouseLeave = () => {
    setIsDragging(false);
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  const handleMouseMove = (e) => {
    if (!isDragging || !scrollContainerRef.current) return;
    e.preventDefault();
    const x = e.pageX - (scrollContainerRef.current.offsetLeft || 0);
    const walk = (x - startX) * 1.5;
    if (Math.abs(walk) > 5) {
      setDragMoved(true);
    }
    scrollContainerRef.current.scrollLeft = scrollLeft - walk;
    checkScroll();
  };

  if (!providers || providers.length === 0) return null;

  return (
    <div className="relative group/provider my-4 select-none">
      {/* Left Scroll Button */}
      {canScrollLeft && (
        <button
          onClick={() => handleScroll('left')}
          className="absolute left-0 top-1/2 -translate-y-1/2 z-20 w-9 h-9 flex items-center justify-center rounded-full bg-[#0E0F18]/90 text-white border border-white/20 shadow-xl hover:bg-rose-600 hover:border-rose-500 transition-all duration-200 backdrop-blur-md -ml-2 sm:-ml-3"
          aria-label="Geser ke kiri"
          title="Geser ke kiri"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
      )}

      {/* Left Gradient Fade */}
      {canScrollLeft && (
        <div className="absolute left-0 top-0 bottom-0 w-12 bg-gradient-to-r from-[#07070B] via-[#07070B]/80 to-transparent pointer-events-none z-10" />
      )}

      {/* Scrollable Container */}
      <div
        ref={scrollContainerRef}
        onScroll={checkScroll}
        onMouseDown={handleMouseDown}
        onMouseLeave={handleMouseLeave}
        onMouseUp={handleMouseUp}
        onMouseMove={handleMouseMove}
        className={`w-full overflow-x-auto no-scrollbar py-2 px-1 flex items-center gap-2.5 scroll-smooth ${
          isDragging ? 'cursor-grabbing' : 'cursor-grab'
        }`}
      >
        {providers.map((p) => {
          const IconComponent = iconMap[p.icon] || Layers;
          const isSelected = selectedProvider === p.id;

          return (
            <button
              key={p.id}
              onClick={(e) => {
                if (dragMoved) {
                  e.preventDefault();
                  return;
                }
                onSelectProvider(p.id);
              }}
              className={`flex-shrink-0 flex items-center gap-2 px-4 py-2.5 rounded-2xl text-xs font-bold transition-all duration-300 border ${
                isSelected
                  ? 'bg-gradient-to-r from-rose-600 via-rose-500 to-amber-500 text-white border-rose-400/50 shadow-lg shadow-rose-600/30 scale-105'
                  : 'bg-white/5 text-gray-300 border-white/10 hover:bg-white/10 hover:border-white/20 hover:text-white'
              }`}
            >
              <IconComponent className={`w-4 h-4 ${isSelected ? 'text-white' : 'text-rose-400'}`} />
              <span className="whitespace-nowrap">{p.name}</span>
              {p.popular && (
                <span className={`text-[9px] uppercase px-1.5 py-0.5 rounded-md font-extrabold tracking-wider ${
                  isSelected ? 'bg-white/20 text-white' : 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                }`}>
                  HOT
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Right Gradient Fade */}
      {canScrollRight && (
        <div className="absolute right-0 top-0 bottom-0 w-12 bg-gradient-to-l from-[#07070B] via-[#07070B]/80 to-transparent pointer-events-none z-10" />
      )}

      {/* Right Scroll Button */}
      {canScrollRight && (
        <button
          onClick={() => handleScroll('right')}
          className="absolute right-0 top-1/2 -translate-y-1/2 z-20 w-9 h-9 flex items-center justify-center rounded-full bg-[#0E0F18]/90 text-white border border-white/20 shadow-xl hover:bg-rose-600 hover:border-rose-500 transition-all duration-200 backdrop-blur-md -mr-2 sm:-mr-3"
          aria-label="Geser ke kanan"
          title="Geser ke kanan"
        >
          <ChevronRight className="w-5 h-5" />
        </button>
      )}
    </div>
  );
}
