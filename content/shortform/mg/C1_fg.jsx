
const Component = ({ item }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const props = item.props || {};
  const RED = props.redColor;
  const GREEN = props.greenColor;
  const FG = props.textColor;
  const MUTED = props.mutedColor;
  const FONT = '"Noto Sans SC", "Malgun Gothic", "Noto Sans CJK KR", sans-serif';

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const ramp = (a, b) => clamp((frame - a) / (b - a), 0, 1);
  const ease = (t) => 1 - Math.pow(1 - t, 3);
  const pop = (a) => spring({ frame: Math.max(frame - a, 0), fps: fps, config: { damping: 12, stiffness: 150 } });
  const fadeOut = (b) => 1 - ease(ramp(b - 8, b));
  const win = (a, b) => ease(ramp(a, a + 10)) * fadeOut(b);

  // 캔버스 내보내기는 word-break 를 보장하지 않아 줄바꿈을 직접 계산한다(한글 1자 = 글자 크기, 그 외 0.58)
  const cw = (s, px) => { let w = 0; for (let i = 0; i < s.length; i++) { w += s.charCodeAt(i) > 255 ? px : px * 0.58; } return w; };
  const wrapWords = (text, px, maxW) => {
    const words = text.split(" ");
    const lines = [];
    let cur = "";
    for (let i = 0; i < words.length; i++) {
      const next = cur === "" ? words[i] : cur + " " + words[i];
      if (cur !== "" && cw(next, px) > maxW) { lines.push(cur); cur = words[i]; } else { cur = next; }
    }
    if (cur !== "") lines.push(cur);
    return lines;
  };
  const balanced = (text, px, maxW) => {
    const n = wrapWords(text, px, maxW).length;
    for (let w = 400; w < maxW; w += 20) { const l = wrapWords(text, px, w); if (l.length === n) return l; }
    return wrapWords(text, px, maxW);
  };

  // ---- 타이포 ----
  const T = { fontFamily: FONT, color: FG, whiteSpace: "pre", textAlign: "center", letterSpacing: -1 };
  const headXL = { ...T, fontSize: 96, fontWeight: 900, lineHeight: 1.3 };
  const headL = { ...T, fontSize: 80, fontWeight: 600, lineHeight: 1.3, color: "rgba(255,255,255,0.66)" };
  const headM = { ...T, fontSize: 64, fontWeight: 800, lineHeight: 1.38 };
  const headS = { ...T, fontSize: 44, fontWeight: 500, lineHeight: 1.55, color: "rgba(255,255,255,0.62)", letterSpacing: 0 };
  const headNote = { ...T, fontSize: 34, fontWeight: 400, lineHeight: 1.6, color: MUTED, letterSpacing: 0 };
  const maskBox = { overflow: "hidden", paddingBottom: 8 };
  const lineAnim = (a, i, b) => ({ transform: "translateY(" + (1 - ease(ramp(a + i * 5, a + i * 5 + 16))) * 84 + "px)", opacity: ease(ramp(a + i * 5, a + i * 5 + 9)) * fadeOut(b) });
  const renderLines = (lines, a, b, base, hl) => lines.map((l, i) => {
    const st = { ...base, ...lineAnim(a, i, b) };
    const words = l.split(" ");
    const parts = words.map((w, j) => {
      const hit = hl !== "" && w.indexOf(hl) === 0;
      const ws = { color: hit ? RED : base.color };
      return (<span key={j} style={ws}>{w + (j < words.length - 1 ? " " : "")}</span>);
    });
    return (<div key={i} style={maskBox}><div style={st}>{parts}</div></div>);
  });
  const capBox = (top) => ({ position: "absolute", left: 60, right: 60, top: top, display: "flex", flexDirection: "column", alignItems: "center" });

  // ---- 크롬 (워드마크·킥커·진행선) ----
  const chromeOp = ease(ramp(45, 60)) * (1 - ease(ramp(952, 962)));
  const wordmarkStyle = { position: "absolute", left: 90, top: 244, display: "flex", alignItems: "center", opacity: chromeOp };
  const wmAlpha = { fontFamily: FONT, fontSize: 44, fontWeight: 900, color: RED, marginRight: 14, lineHeight: 1 };
  const wmText = { fontFamily: FONT, fontSize: 28, fontWeight: 700, color: "rgba(255,255,255,0.82)", letterSpacing: 4 };
  const kickerStyle = { position: "absolute", right: 90, top: 252, fontFamily: FONT, fontSize: 22, fontWeight: 600, letterSpacing: 6, color: MUTED, opacity: chromeOp };
  const trackStyle = { position: "absolute", left: 90, top: 1584, width: 900, height: 2, backgroundColor: "rgba(255,255,255,0.12)", opacity: chromeOp };
  const fillStyle = { position: "absolute", left: 90, top: 1583, width: 900 * clamp((frame - 45) / 855, 0, 1), height: 4, borderRadius: 2, backgroundColor: RED, opacity: chromeOp };

  // ---- 장면 1 ----
  const s1Box = { position: "absolute", inset: 0, display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center" };
  const s1a = renderLines([props.cap1a], 0, 45, headL, "");
  const s1b = renderLines([props.cap1b], 6, 45, headXL, "");

  // ---- 권한 패널 (장면 2~3) ----
  const panelOp = ease(ramp(45, 62)) * (1 - ease(ramp(384, 392)));
  const panelStyle = { position: "absolute", left: 90, top: 340, width: 900, boxSizing: "border-box", padding: "34px 52px 14px", borderRadius: 44, background: "linear-gradient(160deg, rgba(255,255,255,0.085), rgba(255,255,255,0.025))", borderStyle: "solid", borderWidth: 1.5, borderColor: "rgba(255,255,255,0.13)", boxShadow: "0 50px 140px rgba(0,0,0,0.65), inset 0 1px 0 rgba(255,255,255,0.2)", opacity: panelOp, transform: "translateY(" + (1 - ease(ramp(45, 70))) * 40 + "px)" };
  const panelHead = { fontFamily: FONT, fontSize: 26, fontWeight: 600, letterSpacing: 6, color: MUTED, paddingBottom: 22 };
  const rowBase = { display: "flex", alignItems: "center", height: 148, borderTopStyle: "solid", borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.09)" };
  const rowIdx = { fontFamily: FONT, fontSize: 24, fontWeight: 600, letterSpacing: 2, color: MUTED, width: 70 };
  const rowLabel = { fontFamily: FONT, fontSize: 46, fontWeight: 600, letterSpacing: -0.5, color: FG, flex: 1 };
  const rA = ease(ramp(52, 68));
  const rB = ease(ramp(60, 76));
  const rC = ease(ramp(68, 84));
  const onA = ease(ramp(205, 224));
  const onB = ease(ramp(255, 274));
  const popX = clamp(pop(84), 0, 1.2);
  const ringT = ramp(84, 116);
  const toggleTrack = { position: "relative", width: 128, height: 70, borderRadius: 35, backgroundColor: "rgba(255,255,255,0.14)" };
  const tgOnA = { position: "absolute", inset: 0, borderRadius: 35, backgroundColor: GREEN, opacity: onA, boxShadow: "0 0 " + (46 * onA) + "px rgba(48,209,88,0.55)" };
  const tgOnB = { position: "absolute", inset: 0, borderRadius: 35, backgroundColor: GREEN, opacity: onB, boxShadow: "0 0 " + (46 * onB) + "px rgba(48,209,88,0.55)" };
  const knobBase = { position: "absolute", top: 7, width: 56, height: 56, borderRadius: 28, backgroundColor: "#FFFFFF", boxShadow: "0 4px 14px rgba(0,0,0,0.4)" };
  const knobA = { ...knobBase, left: 7 + 58 * onA };
  const knobB = { ...knobBase, left: 7 + 58 * onB };
  const xWrap = { position: "relative", width: 72, height: 72, marginRight: 28 };
  const xCircle = { position: "absolute", inset: 0, borderRadius: 36, borderStyle: "solid", borderWidth: 4, borderColor: RED, backgroundColor: "rgba(255,35,31,0.14)", transform: "scale(" + popX + ")" };
  const xBar = { position: "absolute", left: 17, top: 31, width: 38, height: 7, borderRadius: 4, backgroundColor: RED };
  const xBar1 = { ...xBar, transform: "rotate(45deg) scale(" + popX + ")" };
  const xBar2 = { ...xBar, transform: "rotate(-45deg) scale(" + popX + ")" };
  const xRing = { position: "absolute", inset: 0, borderRadius: 36, borderStyle: "solid", borderWidth: 3, borderColor: RED, opacity: 0.6 * (1 - ringT), transform: "scale(" + (1 + 1.6 * ease(ringT)) + ")" };
  const rowCLabel = { ...rowLabel, color: "rgba(255,255,255," + (1 - 0.5 * ease(ramp(90, 110))) + ")" };
  const strike = { position: "absolute", left: 0, top: 26, height: 5, borderRadius: 3, backgroundColor: RED, width: (100 * ease(ramp(96, 122))) + "%" };
  const greenWashA = { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, borderRadius: 0, background: "linear-gradient(90deg, rgba(48,209,88,0.10), rgba(48,209,88,0))", opacity: onA };
  const greenWashB = { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, background: "linear-gradient(90deg, rgba(48,209,88,0.10), rgba(48,209,88,0))", opacity: onB };
  const rowWrap = { position: "relative" };

  const cap2Lines = renderLines([props.cap2], 45, 180, headXL, "");
  const cap3aLines = renderLines([props.cap3a], 180, 390, headM, "");
  const cap3bLines = renderLines([props.cap3b], 186, 390, headS, "");
  const exOp = Math.max(win(45, 390), win(600, 780));
  const exStyle = { position: "absolute", left: 0, right: 0, top: 1528, textAlign: "center", fontFamily: FONT, fontSize: 28, fontWeight: 500, letterSpacing: 2, color: MUTED, opacity: exOp };

  // ---- 장면 4 (캡처 프레임) ----
  const winOp = ease(ramp(386, 398)) * (1 - ease(ramp(594, 604)));
  const winFrame = { position: "absolute", left: 90, top: 330, width: 900, height: 880, boxSizing: "border-box", borderRadius: 36, borderStyle: "solid", borderWidth: 1.5, borderColor: "rgba(255,255,255,0.2)", opacity: winOp };
  const cap4aLines = renderLines([props.cap4a], 392, 600, headM, "");
  const cap4bLines = renderLines([props.cap4b], 398, 600, headS, "");

  // ---- 장면 5 (키 카드 찢기) ----
  const kAppear = ease(ramp(600, 622));
  const kTear = ease(ramp(655, 708));
  const kOut = 1 - ease(ramp(724, 768));
  const kShake = frame >= 636 && frame < 655 ? Math.sin(frame * 2.4) * 8 : 0;
  const kScale = 0.94 + 0.06 * kAppear;
  const keyCardStyle = { position: "relative", width: 900, height: 480, boxSizing: "border-box", padding: "50px 56px", borderRadius: 40, background: "linear-gradient(135deg, #34345f 0%, #1c1c38 58%, #121226 100%)", borderStyle: "solid", borderWidth: 1.5, borderColor: "rgba(255,255,255,0.16)", boxShadow: "inset 0 1px 0 rgba(255,255,255,0.22)" };
  const keyLabelStyle = { fontFamily: FONT, fontSize: 28, fontWeight: 700, letterSpacing: 9, color: MUTED };
  const keyChip = { position: "absolute", right: 56, top: 52, width: 92, height: 68, borderRadius: 14, background: "linear-gradient(135deg, #cfcfdd, #7a7a90)", opacity: 0.85 };
  const keyDotsStyle = { fontFamily: FONT, fontSize: 64, fontWeight: 900, letterSpacing: 6, color: FG, marginTop: 118, whiteSpace: "nowrap" };
  const keyTagStyle = { position: "absolute", left: 56, bottom: 50, display: "flex", alignItems: "center", padding: "12px 30px 12px 24px", borderRadius: 999, backgroundColor: "rgba(255,35,31,0.16)", borderStyle: "solid", borderWidth: 1.5, borderColor: RED };
  const keyTagDot = { width: 14, height: 14, borderRadius: 7, backgroundColor: RED, marginRight: 14, boxShadow: "0 0 14px rgba(255,35,31,0.9)" };
  const keyTagText = { fontFamily: FONT, fontSize: 30, fontWeight: 700, color: FG };
  const keyCard = () => (
    <div style={keyCardStyle}>
      <div style={keyLabelStyle}>{props.keyLabel}</div>
      <div style={keyChip} />
      <div style={keyDotsStyle}>{props.keyDots}</div>
      <div style={keyTagStyle}><div style={keyTagDot} /><div style={keyTagText}>{props.keyTag}</div></div>
    </div>
  );
  const halfTop = { position: "absolute", left: 90, top: 330, width: 900, height: 240, overflow: "hidden", opacity: kAppear * kOut, transformOrigin: "0% 100%", transform: "translate(" + (kShake - 80 * kTear) + "px, " + (-60 * kTear) + "px) rotate(" + (-9 * kTear) + "deg) scale(" + kScale + ")" };
  const halfBottom = { position: "absolute", left: 90, top: 570, width: 900, height: 240, overflow: "hidden", opacity: kAppear * kOut, transformOrigin: "100% 0%", transform: "translate(" + (kShake + 80 * kTear) + "px, " + (90 * kTear) + "px) rotate(" + (8 * kTear) + "deg) scale(" + kScale + ")" };
  const innerBottom = { position: "absolute", left: 0, top: -240 };
  const seamOp = ease(ramp(650, 664)) * (1 - ease(ramp(690, 732)));
  const seam = { position: "absolute", left: 90, top: 568, width: 900, height: 4, background: "linear-gradient(90deg, rgba(255,35,31,0), rgba(255,35,31,1), rgba(255,35,31,0))", boxShadow: "0 0 36px rgba(255,35,31,0.9)", opacity: seamOp };
  const cap5aLines = renderLines(balanced(props.cap5a, 50, 880), 600, 780, headM, "");
  const cap5bLines = renderLines(balanced(props.cap5b, 50, 880), 606, 780, headM, "");
  const cap5nLines = renderLines([props.cap5note], 616, 780, headNote, "");

  // ---- 장면 6 ----
  const s6Box = { position: "absolute", left: 0, right: 0, top: 440, display: "flex", flexDirection: "column", alignItems: "center" };
  const s6Lines = renderLines(wrapWords(props.cap6, 84, 880), 780, 900, { ...headXL, fontSize: 84 }, props.cap6hl);
  const s6Bar = { marginTop: 56, height: 6, borderRadius: 3, backgroundColor: RED, width: 420 * ease(ramp(806, 840)), opacity: fadeOut(900), boxShadow: "0 0 24px rgba(255,35,31,0.7)" };

  // ---- 브랜드 카드 ----
  const bOp = win(900, 960);
  const brandBox = { position: "absolute", inset: 0, display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center", opacity: bOp };
  const brandGlow = { position: "absolute", left: 190, top: 330, width: 700, height: 700, borderRadius: "50%", background: "radial-gradient(circle, rgba(255,35,31,0.34) 0%, rgba(255,35,31,0) 66%)", opacity: bOp };
  const alphaStyle = { fontFamily: FONT, fontSize: 250, fontWeight: 900, lineHeight: 1, color: RED, transform: "scale(" + (0.86 + 0.14 * clamp(pop(902), 0, 1.15)) + ")", textShadow: "0 0 60px rgba(255,35,31,0.55)" };
  const brandTitleLines = renderLines(wrapWords(props.brandTitle, 50, 900), 906, 960, { ...headM, fontSize: 50 }, "");
  const brandSubLines = renderLines(wrapWords(props.brandSub, 32, 900), 916, 960, { ...headNote, fontSize: 32 }, "");
  const brandGap = { height: 36 };

  // ---- 고지 카드 ----
  const dOp = win(960, 1050);
  const discBox = { position: "absolute", left: 120, right: 100, top: 0, bottom: 0, display: "flex", flexDirection: "column", justifyContent: "center", opacity: dOp };
  const discBar = { position: "absolute", left: 90, top: 640, width: 3, height: 640, backgroundColor: RED, opacity: dOp, boxShadow: "0 0 18px rgba(255,35,31,0.7)" };
  const discBase = { fontFamily: FONT, fontSize: 40, fontWeight: 400, lineHeight: 1.8, letterSpacing: 0, color: "rgba(255,255,255,0.88)", whiteSpace: "pre" };
  const discLines = wrapWords(props.disclaimer, 40, 860).map((l, i) => (<div key={i} style={discBase}>{l}</div>));

  const rootStyle = { position: "absolute", inset: 0, overflow: "hidden", backgroundColor: "transparent", fontFamily: FONT };

  return (
    <div style={rootStyle}>
      <div style={wordmarkStyle}><div style={wmAlpha}>{props.brandMark}</div><div style={wmText}>{props.wordmark}</div></div>
      <div style={kickerStyle}>{props.kicker}</div>
      <div style={trackStyle} />
      <div style={fillStyle} />

      <div style={s1Box}>{s1a}{s1b}</div>

      <div style={panelStyle}>
        <div style={panelHead}>{props.cardTitle}</div>
        <div style={{ ...rowBase, opacity: rA }}>
          <div style={greenWashA} />
          <div style={rowIdx}>01</div>
          <div style={rowLabel}>{props.rowA}</div>
          <div style={toggleTrack}><div style={tgOnA} /><div style={knobA} /></div>
        </div>
        <div style={{ ...rowBase, opacity: rB }}>
          <div style={greenWashB} />
          <div style={rowIdx}>02</div>
          <div style={rowLabel}>{props.rowB}</div>
          <div style={toggleTrack}><div style={tgOnB} /><div style={knobB} /></div>
        </div>
        <div style={{ ...rowBase, opacity: rC }}>
          <div style={rowIdx}>03</div>
          <div style={rowWrap}><div style={rowCLabel}>{props.rowC}</div><div style={strike} /></div>
          <div style={{ flex: 1 }} />
          <div style={xWrap}><div style={xRing} /><div style={xCircle} /><div style={xBar1} /><div style={xBar2} /></div>
        </div>
      </div>

      <div style={capBox(1090)}>{cap2Lines}</div>
      <div style={capBox(1070)}>{cap3aLines}{cap3bLines}</div>
      <div style={exStyle}>{props.exampleLabel}</div>

      <div style={winFrame} />
      <div style={capBox(1290)}>{cap4aLines}{cap4bLines}</div>

      <div style={halfTop}>{keyCard()}</div>
      <div style={halfBottom}><div style={innerBottom}>{keyCard()}</div></div>
      <div style={seam} />
      <div style={capBox(1080)}>{cap5aLines}{cap5bLines}{cap5nLines}</div>

      <div style={s6Box}>{s6Lines}<div style={s6Bar} /></div>

      <div style={brandGlow} />
      <div style={brandBox}>
        <div style={alphaStyle}>{props.brandMark}</div>
        <div style={brandGap} />
        {brandTitleLines}
        <div style={brandGap} />
        {brandSubLines}
      </div>

      <div style={discBar} />
      <div style={discBox}>{discLines}</div>
    </div>
  );
};
