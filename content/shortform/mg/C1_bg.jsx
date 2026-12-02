
const Component = ({ item }) => {
  const frame = useCurrentFrame();
  const props = item.props || {};
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const ramp = (a, b) => clamp((frame - a) / (b - a), 0, 1);
  const ease = (t) => 1 - Math.pow(1 - t, 3);

  const lift = ease(ramp(44, 84));
  const x1 = Math.sin(frame / 150) * 110;
  const y1 = Math.cos(frame / 180) * 90;
  const x2 = Math.cos(frame / 170) * 100;
  const y2 = Math.sin(frame / 140) * 80;

  const rootStyle = { position: "absolute", inset: 0, overflow: "hidden", backgroundColor: props.baseColor };
  const washStyle = { position: "absolute", inset: 0, background: "linear-gradient(180deg, " + props.topColor + " 0%, " + props.baseColor + " 58%, " + props.baseColor + " 100%)", opacity: lift };
  const glowA = { position: "absolute", left: -260 + x1, top: -220 + y1, width: 1200, height: 1200, borderRadius: "50%", background: "radial-gradient(circle, rgba(76,76,180,0.34) 0%, rgba(76,76,180,0) 62%)", opacity: lift };
  const glowB = { position: "absolute", left: 300 + x2, top: 1050 + y2, width: 1100, height: 1100, borderRadius: "50%", background: "radial-gradient(circle, rgba(255,35,31,0.15) 0%, rgba(255,35,31,0) 62%)", opacity: lift };
  const gridStyle = { position: "absolute", inset: 0, backgroundImage: "linear-gradient(rgba(255,255,255,0.03) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.03) 1px, transparent 1px)", backgroundSize: "90px 90px", opacity: lift };
  const vignetteStyle = { position: "absolute", inset: 0, background: "radial-gradient(ellipse at 50% 45%, rgba(0,0,0,0) 42%, rgba(0,0,0,0.62) 100%)" };
  const shOn = ease(ramp(380, 392)) * (1 - ease(ramp(594, 606)));
  const windowShadow = { position: "absolute", left: 90, top: 330, width: 900, height: 880, borderRadius: 36, backgroundColor: "rgba(255,255,255,0.04)", boxShadow: "0 50px 140px rgba(0,0,0,0.8)", opacity: shOn };

  return (
    <div style={rootStyle}>
      <div style={washStyle} />
      <div style={glowA} />
      <div style={glowB} />
      <div style={gridStyle} />
      <div style={windowShadow} />
      <div style={vignetteStyle} />
    </div>
  );
};
