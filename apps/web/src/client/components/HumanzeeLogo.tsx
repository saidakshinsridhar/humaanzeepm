export function HumanzeeMark({ size = 36 }: { size?: number }) {
  return (
    <img
      src="/humanzee-logo.jpg"
      alt="Humanzee Labs"
      width={size}
      height={size}
      className="shrink-0 rounded-[9px] bg-[#0b0b0b] object-cover ring-1 ring-black/15"
      style={{ width: size, height: size }}
    />
  );
}

export function HumanzeeWordmarkBanner() {
  return (
    <div className="flex items-center gap-3 rounded-xl bg-[#0b0b0b] px-3.5 py-2.5 text-white shadow-sm ring-1 ring-black/15">
      <img
        src="/humanzee-logo.jpg"
        alt="Humanzee Labs logo"
        className="h-10 w-10 shrink-0 rounded-lg object-cover"
      />
      <div className="min-w-0">
        <div className="text-sm font-extrabold tracking-wide text-[#F5E600]">
          HUMANZEE LABS
        </div>
        <div className="text-[11px] font-medium text-zinc-300">
          Dots & Humanzee Workspace
        </div>
      </div>
    </div>
  );
}
