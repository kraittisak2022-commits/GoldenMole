/** Calm, static atmospheric backdrop for the private sign-in screen (zero JS overhead on mobile). */
export default function LoginAmbient() {
  return (
    <div
      className="pointer-events-none fixed inset-0 overflow-hidden bg-[#0B1626]"
      aria-hidden
    >
      {/* Top zenith ocean-sky atmospheric glow */}
      <div
        className="absolute -top-36 left-1/2 h-[32rem] w-[42rem] -translate-x-1/2 rounded-full opacity-90 blur-3xl"
        style={{
          background:
            'radial-gradient(ellipse at center, rgba(3, 105, 161, 0.34) 0%, rgba(3, 105, 161, 0.08) 52%, transparent 74%)',
        }}
      />

      {/* Subtle warm brass horizon accent */}
      <div
        className="absolute -bottom-44 right-[-6rem] h-[28rem] w-[28rem] rounded-full opacity-80 blur-3xl"
        style={{
          background:
            'radial-gradient(circle at center, rgba(197, 165, 90, 0.14) 0%, rgba(197, 165, 90, 0.03) 55%, transparent 75%)',
        }}
      />

      {/* Ultra-fine architectural grid masked softly toward edges */}
      <div
        className="absolute inset-0 opacity-60"
        style={{
          backgroundImage: `
            linear-gradient(to right, rgba(255, 255, 255, 0.035) 1px, transparent 1px),
            linear-gradient(to bottom, rgba(255, 255, 255, 0.035) 1px, transparent 1px)
          `,
          backgroundSize: '48px 48px',
          maskImage: 'radial-gradient(ellipse 75% 65% at 50% 45%, #000 10%, transparent 80%)',
          WebkitMaskImage:
            'radial-gradient(ellipse 75% 65% at 50% 45%, #000 10%, transparent 80%)',
        }}
      />

      {/* Edge depth vignette */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse at center, transparent 35%, rgba(6, 12, 22, 0.65) 100%)',
        }}
      />
    </div>
  );
}
