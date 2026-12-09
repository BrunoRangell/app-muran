// Prévia horizontal das colunas, com setas, esmaecido nas bordas e roda do mouse rolando para o lado.
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { columnLabel, isKnownColumn } from "./catalog";

export function ColumnStrip({ columns, onViewAll }: { columns: string[]; onViewAll?: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [canLeft, setCanLeft] = useState(false);
  const [canRight, setCanRight] = useState(false);

  const update = () => {
    const el = ref.current;
    if (!el) return;
    setCanLeft(el.scrollLeft > 2);
    setCanRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
  };

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      const atStart = el.scrollLeft <= 0 && e.deltaY < 0;
      const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 1 && e.deltaY > 0;
      if (atStart || atEnd) return;
      e.preventDefault();
      el.scrollLeft += e.deltaY;
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      ro.disconnect();
      el.removeEventListener("wheel", onWheel);
    };
  }, [columns.length]);

  const scroll = (dir: number) => ref.current?.scrollBy({ left: dir * 400, behavior: "smooth" });
  const arrow = "absolute top-1/2 z-20 -translate-y-1/2 flex h-8 w-8 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-600 shadow-md hover:text-[#ff6e00]";

  return (
    <div className="mt-4">
      <div className="mb-1.5 flex items-center justify-between text-xs text-gray-500">
        <span>{columns.length - 1} colunas</span>
        {onViewAll && (
          <button onClick={onViewAll} className="font-semibold text-[#c2410c] hover:underline">
            Ver todas
          </button>
        )}
      </div>
      <div className="relative">
        <div ref={ref} onScroll={update} className="meta-preview overflow-x-auto rounded-xl border border-gray-200 bg-white">
          <div className="flex w-max">
            {columns.map((k, i) => (
              <div
                key={k}
                title={k}
                className={`flex h-[64px] flex-col justify-between border-r border-gray-100 px-3 py-2 text-[12px] font-semibold leading-tight last:border-r-0 ${
                  i === 0 ? "sticky left-0 z-10 w-[120px] bg-[#faf8fb] text-left shadow-[2px_0_0_0_#e5e7eb]" : "w-[124px] bg-white text-right"
                } ${i > 0 && !isKnownColumn(k) ? "text-amber-700" : "text-gray-700"}`}
              >
                <span className="text-[10px] font-medium text-gray-300">{i === 0 ? "" : i}</span>
                <span className="line-clamp-2">{i === 0 ? "Campanha" : columnLabel(k)}</span>
              </div>
            ))}
          </div>
        </div>
        {canLeft && <div className="pointer-events-none absolute inset-y-0 left-[120px] z-10 w-10 bg-gradient-to-r from-white to-transparent" />}
        {canRight && <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-12 rounded-r-xl bg-gradient-to-l from-white to-transparent" />}
        {canLeft && (
          <button aria-label="Colunas anteriores" onClick={() => scroll(-1)} className={`${arrow} left-[128px]`}>
            <ChevronLeft className="h-4 w-4" />
          </button>
        )}
        {canRight && (
          <button aria-label="Próximas colunas" onClick={() => scroll(1)} className={`${arrow} right-2`}>
            <ChevronRight className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
}
