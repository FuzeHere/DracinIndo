import React, { useRef, useState, useEffect } from 'react';
import { Tag, Layers, ChevronLeft, ChevronRight } from 'lucide-react';

export default function GenrePills({ genres, selectedGenre, onSelectGenre }) {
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
  }, [genres]);

  const handleScroll = (direction) => {
    if (!scrollContainerRef.current) return;
    const scrollAmount = 260;
    scrollContainerRef.current.scrollBy({
      left: direction === 'left' ? -scrollAmount : scrollAmount,
      behavior: 'smooth'
    });
  };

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

  if (!genres || genres.length === 0) return null;

  return (
    <div className="relative group/genres select-none">
      {/* Left Scroll Button */}
      {canScrollLeft && (
        <button
          onClick={() => handleScroll('left')}
          className="absolute left-0 top-1/2 -translate-y-1/2 z-20 w-8 h-8 flex items-center justify-center rounded-full bg-[#0E0F18]/90 text-white border border-white/20 shadow-xl hover:bg-rose-600 hover:border-rose-500 transition-all duration-200 backdrop-blur-md -ml-2"
          aria-label="Geser ke kiri"
          title="Geser ke kiri"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
      )}

      {/* Left Gradient Fade */}
      {canScrollLeft && (
        <div className="absolute left-0 top-0 bottom-0 w-10 bg-gradient-to-r from-[#07070B] via-[#07070B]/80 to-transparent pointer-events-none z-10" />
      )}

      <div
        ref={scrollContainerRef}
        onScroll={checkScroll}
        onMouseDown={handleMouseDown}
        onMouseLeave={handleMouseLeave}
        onMouseUp={handleMouseUp}
        onMouseMove={handleMouseMove}
        className={`flex items-center gap-2.5 overflow-x-auto pb-2 pt-1 no-scrollbar scroll-smooth ${
          isDragging ? 'cursor-grabbing' : 'cursor-grab'
        }`}
      >
        {/* All Genres Pill */}
        <button
          onClick={(e) => {
            if (dragMoved) {
              e.preventDefault();
              return;
            }
            onSelectGenre(null);
          }}
          className={`flex-shrink-0 flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition-all duration-200 ${
            selectedGenre === null
              ? 'bg-gradient-to-r from-rose-600 to-red-600 text-white shadow-lg shadow-rose-600/35 border border-rose-500/40'
              : 'bg-white/5 text-gray-300 hover:text-white hover:bg-white/10 border border-white/10'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          Semua Genre
        </button>

        {genres.map((g, idx) => {
          const isSelected = selectedGenre?.url === g.url;

          return (
            <button
              key={idx}
              onClick={(e) => {
                if (dragMoved) {
                  e.preventDefault();
                  return;
                }
                onSelectGenre(g);
              }}
              className={`flex-shrink-0 flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition-all duration-200 ${
                isSelected
                  ? 'bg-gradient-to-r from-rose-600 to-red-600 text-white shadow-lg shadow-rose-600/35 border border-rose-500/40'
                  : 'bg-white/5 text-gray-300 hover:text-white hover:bg-white/10 border border-white/10'
              }`}
            >
              <Tag className={`w-3.5 h-3.5 ${isSelected ? 'text-white' : 'text-gray-400'}`} />
              {g.title}
            </button>
          );
        })}
      </div>

      {/* Right Gradient Fade */}
      {canScrollRight && (
        <div className="absolute right-0 top-0 bottom-0 w-10 bg-gradient-to-l from-[#07070B] via-[#07070B]/80 to-transparent pointer-events-none z-10" />
      )}

      {/* Right Scroll Button */}
      {canScrollRight && (
        <button
          onClick={() => handleScroll('right')}
          className="absolute right-0 top-1/2 -translate-y-1/2 z-20 w-8 h-8 flex items-center justify-center rounded-full bg-[#0E0F18]/90 text-white border border-white/20 shadow-xl hover:bg-rose-600 hover:border-rose-500 transition-all duration-200 backdrop-blur-md -mr-2"
          aria-label="Geser ke kanan"
          title="Geser ke kanan"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}

