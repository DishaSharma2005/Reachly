/* eslint-disable @next/next/no-img-element */
"use client";

/* Signal-led outbound hero: a crowd walks past, a buying signal pops over one
   person, an AI first line is typed, an email flies along an arc, and the reply
   comes back. Adapted for Reachly (Indian Startup Cold-Outreach Intelligence). */
import Link from "next/link";
import { useEffect, useRef } from "react";
import { animate } from "motion";

/* Open Peeps (CC0) crowd + logo, served from a public bucket */
const ASSET = (id: string) =>
  `https://wbarljqnwyapytycfglm.supabase.co/storage/v1/object/public/canvas_assets/c5b084d7-d978-4942-8775-19c92226e9c1/${id}.svg`;
const LOGO = ASSET("7be04170-e14f-416c-860b-0a96c13fb164");
const MARK = ASSET("409b2de1-6b00-4a67-bb3c-1c822ec6ce82");
const PEEPS = [
  "381d6479-f5b5-49ca-82f3-474c87c62996",
  "9df39fca-20db-4273-bf7e-488d04a13321",
  "3c8ee64a-67b3-4a2c-84d5-c665c725e7c5",
  "3ccafa92-f479-4885-a6fb-0af92993b7f6",
  "735686b6-9bd5-4ab1-9fe6-59c50b5e2eb0",
  "3f775475-8920-4f55-b7c1-16bf192a0b1f",
  "4bd0452d-b321-4488-b57a-0c52dc73ceb1",
  "5d3553c5-a46f-4238-bcb5-02ff60b0f907",
  "6669baf9-e6d8-476b-abd4-e3d52517aee8",
  "2a2fffcb-9e4e-4610-a2ec-c2c334e29001",
  "742a5c0b-c77f-4ab3-96eb-dbca387f5ff8",
  "da0b3073-d6fd-46d2-a1f6-747fbfedf2b1",
  "d9738cd5-9685-47c4-9eab-e004c4d83776",
  "706557e0-8408-4b07-bcab-2968cf4c493e",
  "45a054f3-181d-4746-983d-12be5078e2f0",
  "38ab3806-883c-4868-9198-a1db96941d06",
  "6a165ed6-e6e5-4695-9aff-bd2cd51c4b1e",
  "c5d7e55b-3899-4297-8632-a5f6a186ac05",
  "25b3470e-e046-42f5-9b36-591d37e72d28",
].map(ASSET);

export type Reach = {
  tag: string;
  tc: "caution" | "route" | "plain";
  signal: string;
  lab: string;
  line: string;
  rtag: string;
  rc: "caution" | "route" | "plain";
  reply: string;
};

const DEFAULT_DATA: Reach[] = [
  {
    tag: "Hiring",
    tc: "caution",
    signal: "Zepto is hiring Founding Product Engineers",
    lab: "AI · First line",
    line: "Saw your Bengaluru core team is scaling —",
    rtag: "Interested",
    rc: "route",
    reply: "Great timing — share your portfolio & GitHub!",
  },
  {
    tag: "YC W25",
    tc: "route",
    signal: "Sarvam AI just shipped a new voice model",
    lab: "AI · First line",
    line: "Loved the Bulbul v2 latency benchmarks —",
    rtag: "Reply",
    rc: "plain",
    reply: "Can you join a quick intro call on Thursday?",
  },
  {
    tag: "Funding",
    tc: "caution",
    signal: "Krutrim raised fresh capital for AI infra",
    lab: "AI · Why now",
    line: "Congrats on the new compute cluster launch —",
    rtag: "Referral",
    rc: "caution",
    reply: "Looping in our VP of Engineering now.",
  },
  {
    tag: "Growth",
    tc: "route",
    signal: "RazorpayX is expanding developer APIs",
    lab: "Step 1 · Email",
    line: "Built a webhook verifier for RazorpayX —",
    rtag: "Interested",
    rc: "route",
    reply: "Let's chat next Tuesday at 3pm IST.",
  },
];

const CSS = `
@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&family=Source+Serif+4:ital,opsz,wght@0,8..60,400..600;1,8..60,400..600&display=swap');
.rch{--base:#f5f9f4;--c1:#b5d98c;--c2:#8cc5a6;--c3:#c6e4f1;--c4:#eef5e2;--ac:46,125,91;--route2:#256b4c;--tint:#e6f1eb;--rline:#cfe4d8;--route:rgb(var(--ac));--panel:#fff;--ink:#37352f;--ink2:#504e49;--muted:#6b6a65}
.rch,.rch *{box-sizing:border-box}
.rch{position:relative;width:100%;height:100vh;min-height:900px;overflow:hidden;background:var(--base);color:var(--ink);font-family:Inter,ui-sans-serif,system-ui,sans-serif;-webkit-font-smoothing:antialiased}
.rch a{color:inherit;text-decoration:none}
.rch .bg{position:absolute;inset:0;overflow:hidden;background:var(--base)}
.rch .bg i{position:absolute;border-radius:50%;filter:blur(80px);opacity:.18;will-change:transform}
.rch .b1{left:-14%;top:48%;width:58%;height:84%;background:var(--c1);animation:rch-d1 24s ease-in-out infinite alternate}
.rch .b2{left:24%;top:58%;width:54%;height:76%;background:var(--c2);animation:rch-d2 28s ease-in-out infinite alternate}
.rch .b3{right:-16%;top:42%;width:56%;height:88%;background:var(--c3);animation:rch-d3 26s ease-in-out infinite alternate}
.rch .b4{left:52%;top:52%;width:26%;height:36%;background:var(--c4);animation:rch-d2 20s ease-in-out infinite alternate-reverse}
.rch .dome{position:absolute;left:-28%;right:-28%;top:-52%;height:112%;border-radius:50%;background:radial-gradient(closest-side,#fff 64%,rgba(255,255,255,.86) 78%,rgba(255,255,255,0) 100%)}
.rch .grain{position:absolute;inset:0;width:100%;height:100%;opacity:.06}
@keyframes rch-d1{to{transform:translate(9%,-7%) scale(1.08)}}
@keyframes rch-d2{to{transform:translate(-8%,-5%) scale(1.1)}}
@keyframes rch-d3{to{transform:translate(-7%,6%) scale(1.06)}}
.rch .fx{position:absolute;z-index:3;left:0;top:0;width:100%;height:100%;pointer-events:none}
.rch .nav{position:absolute;z-index:10;top:0;left:0;right:0;height:72px}
.rch .nav .in{max-width:1240px;height:100%;margin:0 auto;padding:0 24px;display:flex;align-items:center;justify-content:space-between;gap:16px}
.rch .brand{display:inline-flex;align-items:center;gap:8px;font-size:21px;font-weight:700;letter-spacing:-.02em;flex-shrink:0}
.rch .brand img{width:25px;height:28px;display:block}
.rch .links{display:flex;gap:28px;font-size:14.5px;color:var(--ink2)}
.rch .links a{opacity:.8;transition:opacity .2s}
.rch .links a:hover{opacity:1}
.rch .acts{display:flex;align-items:center;gap:8px;flex-shrink:0}
.rch .btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;height:40px;padding:0 16px;border-radius:10px;border:1px solid rgba(55,53,47,.1);background:rgba(255,255,255,.72);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);color:var(--ink);font-size:14.5px;font-weight:500;transition:background .2s,transform .35s cubic-bezier(.3,1.6,.5,1),box-shadow .3s}
.rch .btn:hover{background:#fff}
.rch .btn.ghost{border-color:transparent;background:transparent;-webkit-backdrop-filter:none;backdrop-filter:none}
.rch .btn.pri{border-color:transparent;background:var(--route);color:#fff;box-shadow:inset 0 1px 0 rgba(255,255,255,.28),0 10px 24px -10px rgba(var(--ac),.75)}
.rch .btn.pri:hover{background:var(--route2);transform:translateY(-1px);box-shadow:inset 0 1px 0 rgba(255,255,255,.28),0 16px 30px -10px rgba(var(--ac),.8)}
.rch .hero{position:absolute;z-index:6;left:0;right:0;top:84px;padding:0 20px;text-align:center}
.rch .kick{display:inline-flex;align-items:center;gap:10px;font-size:12px;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:var(--ink2)}
.rch .kick i{width:6px;height:6px;border-radius:50%;background:var(--route);box-shadow:0 0 0 4px rgba(var(--ac),.16)}
.rch h1{margin:14px 0 0;font-family:"Source Serif 4",ui-serif,Georgia,serif;font-size:clamp(40px,5.6vw,76px);line-height:1.05;letter-spacing:-0.03em;font-weight:400}
.rch h1 .w{display:inline-block}
.rch h1 em{font-style:italic;color:var(--route)}
.rch .ph{position:relative;white-space:nowrap}
.rch .ph::after{content:"";position:absolute;z-index:-1;left:-.04em;right:-.04em;bottom:.09em;height:.3em;border-radius:.08em;background:var(--rline);transform:scaleX(0);transform-origin:0 50%;opacity:0}
.rch .ph.hit::after{animation:rch-mark 1.8s cubic-bezier(.5,0,.2,1)}
.rch .ph.lit::after{transform:none;opacity:1}
@keyframes rch-mark{0%{transform:scaleX(0);opacity:1}28%{transform:scaleX(1);opacity:1}76%{transform:scaleX(1);opacity:1}100%{transform:scaleX(1);opacity:0}}
.rch .lead{max-width:740px;margin:16px auto 0;font-size:clamp(15px,1.4vw,17.5px);line-height:1.55;color:var(--muted)}
.rch .ctas{display:flex;flex-wrap:wrap;justify-content:center;gap:10px;margin-top:22px}
.rch .ctas .btn{height:46px;padding:0 22px;border-radius:12px;font-size:15px;font-weight:600}
.rch .beacon{position:absolute;z-index:5;left:50%;top:446px;width:60px;height:60px;margin-left:-30px}
.rch .btile{width:100%;height:100%;border-radius:18px;background:var(--route);display:grid;place-items:center;box-shadow:inset 0 1px 0 rgba(255,255,255,.3),0 0 0 6px rgba(255,255,255,.6),0 0 0 7px rgba(var(--ac),.16),0 18px 34px -12px rgba(var(--ac),.75)}
.rch .btile img{width:27px;height:31px;display:block}
.rch .compose{position:absolute;z-index:5;left:50%;top:518px;pointer-events:none}
.rch .cen{position:absolute;left:0;top:0;transform:translateX(-50%);width:max-content;max-width:calc(100vw - 32px)}
.rch .cbox{display:flex;align-items:center;gap:8px;height:30px;padding:0 13px 0 5px;border-radius:999px;background:rgba(255,255,255,.92);border:1px solid rgba(55,53,47,.08);box-shadow:0 14px 30px -14px rgba(30,40,35,.4);font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;transform:scale(0);transform-origin:50% 0}
.rch .cbox .lab{height:20px;padding:0 8px;border-radius:999px;background:var(--tint);color:var(--route2);font:500 11px/20px "JetBrains Mono",ui-monospace,monospace;flex-shrink:0}
.rch .caret{width:1.5px;height:14px;margin-left:-4px;background:var(--route);animation:rch-blink 1s steps(1) infinite;flex-shrink:0}
@keyframes rch-blink{50%{opacity:0}}
.rch .crowd{position:absolute;z-index:2;left:0;right:0;top:562px;height:340px;pointer-events:none}
.rch .pw{position:absolute;left:0}
.rch .pe{width:100%;height:100%;will-change:transform;transform-origin:50% 88%}
.rch .hp{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;object-position:50% 100%;user-select:none;filter:drop-shadow(0 6px 14px rgba(30,40,35,.08))}
.rch .pin{position:absolute;left:50%;bottom:100%;margin-bottom:8px;transform:translateX(-50%);width:max-content;pointer-events:none}
.rch .card{display:inline-flex;align-items:center;gap:8px;padding:5px 11px 5px 5px;border-radius:999px;background:rgba(255,255,255,.95);border:1px solid rgba(55,53,47,.09);box-shadow:0 12px 26px -12px rgba(30,40,35,.35);font-size:12.5px;font-weight:500;color:var(--ink);white-space:nowrap;transform:scale(0);transform-origin:50% 100%}
.rch .tag{height:20px;padding:0 8px;border-radius:999px;font:600 10.5px/20px "JetBrains Mono",ui-monospace,monospace;text-transform:uppercase;letter-spacing:.04em}
.rch .tag.caution{background:#fef3c7;color:#92400e}
.rch .tag.route{background:var(--tint);color:var(--route2)}
.rch .tag.plain{background:#f1f5f9;color:#334155}
.rch .fly{position:absolute;z-index:4;left:0;top:0;width:28px;height:20px;border-radius:6px;background:var(--route);color:#fff;display:grid;place-items:center;box-shadow:0 10px 22px -6px rgba(var(--ac),.7);opacity:0;pointer-events:none;will-change:transform,opacity}
.rch .fly svg{width:16px;height:12px;display:block}
@media (max-width: 820px) {
  .rch .links{display:none}
  .rch .hero{top:84px}
  .rch .beacon{top:390px}
  .rch .compose{top:464px}
  .rch .crowd{top:510px}
}
`;

const SPR = { duration: 0.48, ease: [0.22, 1.35, 0.36, 1] as const };
const EASE_OUT = [0.22, 1, 0.36, 1] as const;

interface PersonState {
  wrap: HTMLDivElement;
  inner: HTMLDivElement;
  pin: HTMLDivElement;
  sig: HTMLDivElement;
  stag: HTMLSpanElement;
  stxt: HTMLSpanElement;
  rep: HTMLDivElement;
  rtag: HTMLSpanElement;
  rtxt: HTMLSpanElement;
  x: number;
  y: number;
  w: number;
  h: number;
  speed: number;
  phase: number;
  bobAmp: number;
  busyUntil: number;
  active: boolean;
}

export interface ColdEmailCrowdHeroProps {
  brand?: string;
  data?: Reach[];
  className?: string;
  isAuthenticated?: boolean;
}

export function ColdEmailCrowdHero({
  brand = "Reachly",
  data = DEFAULT_DATA,
  className,
  isAuthenticated = false,
}: ColdEmailCrowdHeroProps) {
  const rootRef = useRef<HTMLElement>(null);
  const crowdRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const beaconRef = useRef<HTMLDivElement>(null);
  const btileRef = useRef<HTMLDivElement>(null);
  const cboxRef = useRef<HTMLDivElement>(null);
  const clabRef = useRef<HTMLSpanElement>(null);
  const ctxtRef = useRef<HTMLSpanElement>(null);
  const flyRef = useRef<HTMLDivElement>(null);
  const phraseRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    const crowdEl = crowdRef.current;
    const canvas = canvasRef.current;
    const beacon = beaconRef.current;
    const btile = btileRef.current;
    const cbox = cboxRef.current;
    const clab = clabRef.current;
    const ctxt = ctxtRef.current;
    const fly = flyRef.current;
    const phrase = phraseRef.current;

    if (
      !root ||
      !crowdEl ||
      !canvas ||
      !beacon ||
      !btile ||
      !cbox ||
      !clab ||
      !ctxt ||
      !fly ||
      !phrase
    ) {
      return;
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduceMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let rafId = 0;
    let cancelled = false;
    const timers = new Set<number>();
    const wait = (ms: number) =>
      new Promise<void>((resolve) => {
        const id = window.setTimeout(() => {
          timers.delete(id);
          resolve();
        }, ms);
        timers.add(id);
      });

    // Resize canvas cleanly for HiDPI
    let width = root.clientWidth;
    let height = root.clientHeight;
    const syncSize = () => {
      width = root.clientWidth;
      height = root.clientHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    syncSize();
    window.addEventListener("resize", syncSize);

    // Build walking crowd
    crowdEl.innerHTML = "";
    const count = Math.min(18, Math.max(10, Math.floor(width / 92)));
    const people: PersonState[] = [];
    const crowdHeight = crowdEl.clientHeight || 340;

    for (let i = 0; i < count; i++) {
      const wrap = document.createElement("div");
      wrap.className = "pw";

      const inner = document.createElement("div");
      inner.className = "pe";

      const img = document.createElement("img");
      img.className = "hp";
      img.alt = "";
      img.src = PEEPS[i % PEEPS.length];

      const pin = document.createElement("div");
      pin.className = "pin";

      const sig = document.createElement("div");
      sig.className = "card";
      const stag = document.createElement("span");
      stag.className = "tag caution";
      const stxt = document.createElement("span");
      sig.append(stag, stxt);

      const rep = document.createElement("div");
      rep.className = "card";
      rep.style.position = "absolute";
      rep.style.left = "50%";
      rep.style.bottom = "0";
      rep.style.transform = "translateX(-50%) scale(0)";
      const rtag = document.createElement("span");
      rtag.className = "tag route";
      const rtxt = document.createElement("span");
      rep.append(rtag, rtxt);

      pin.append(sig, rep);
      inner.append(img);
      wrap.append(pin, inner);
      crowdEl.append(wrap);

      const depth = (i % 3) / 2; // 0, 0.5, 1
      const h = 158 + depth * 44;
      const w = Math.round(h * 0.62);
      const y = crowdHeight - h - (2 - depth * 2) * 34 - 16;
      const spacing = (width + 260) / count;
      const x = -130 + i * spacing + (Math.random() * 24 - 12);

      wrap.style.width = `${w}px`;
      wrap.style.height = `${h}px`;
      wrap.style.top = `${y}px`;
      wrap.style.zIndex = String(Math.round(10 + depth * 10));

      people.push({
        wrap,
        inner,
        pin,
        sig,
        stag,
        stxt,
        rep,
        rtag,
        rtxt,
        x,
        y,
        w,
        h,
        speed: (22 + depth * 12) * (i % 2 === 0 ? 1 : -1),
        phase: Math.random() * Math.PI * 2,
        bobAmp: 2.2 + depth * 1.1,
        busyUntil: 0,
        active: false,
      });
    }

    // Active beam & flying envelope state
    interface BeamState {
      person: PersonState | null;
      alpha: number;
      pulse: number;
    }
    const beam: BeamState = { person: null, alpha: 0, pulse: 0 };

    // Entrance animations
    if (!reduceMotion) {
      animate(
        beacon,
        { opacity: [0, 1], scale: [0.85, 1] },
        { duration: 0.6, ease: EASE_OUT }
      );
    }

    // Main render loop for walking crowd & signal beam
    let lastTs = performance.now();
    const tick = (now: number) => {
      if (cancelled) return;
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;

      ctx.clearRect(0, 0, width, height);

      for (const p of people) {
        if (!reduceMotion && !p.active) {
          p.x += p.speed * dt;
          if (p.speed > 0 && p.x > width + 140) p.x = -p.w - 60;
          if (p.speed < 0 && p.x < -p.w - 140) p.x = width + 60;
        }
        const bob = reduceMotion
          ? 0
          : Math.sin(now * 0.0045 + p.phase) * p.bobAmp;
        const flip = p.speed < 0 ? -1 : 1;
        p.wrap.style.transform = `translate3d(${p.x.toFixed(1)}px, 0, 0)`;
        p.inner.style.transform = `translate3d(0, ${bob.toFixed(
          1
        )}px, 0) scaleX(${flip})`;
      }

      if (beam.person && beam.alpha > 0.01) {
        const bRect = beacon.getBoundingClientRect();
        const rRect = root.getBoundingClientRect();
        const bx = bRect.left - rRect.left + bRect.width / 2;
        const by = bRect.top - rRect.top + bRect.height / 2;
        const px = beam.person.x + beam.person.w / 2;
        const py =
          crowdEl.offsetTop + beam.person.y + beam.person.h * 0.14;

        ctx.save();
        ctx.strokeStyle = `rgba(46, 125, 91, ${(0.28 * beam.alpha).toFixed(
          3
        )})`;
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 6]);
        ctx.lineDashOffset = -(now * 0.03);
        ctx.beginPath();
        ctx.moveTo(bx, by);
        const mx = (bx + px) / 2;
        const my = Math.min(by, py) - 48;
        ctx.quadraticCurveTo(mx, my, px, py);
        ctx.stroke();

        ctx.fillStyle = `rgba(46, 125, 91, ${(0.55 * beam.alpha).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(px, py, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    // Choreography loop: Signal -> Type AI Line -> Fly Envelope -> Reply
    const runCycle = async () => {
      let idx = 0;
      await wait(700);
      while (!cancelled) {
        const item = data[idx % data.length];
        idx += 1;

        // Pick a person near the center third of the viewport
        const centerCandidates = people.filter(
          (p) =>
            p.x > width * 0.18 &&
            p.x < width * 0.82 - p.w &&
            performance.now() > p.busyUntil
        );
        const target =
          centerCandidates[
            Math.floor(Math.random() * centerCandidates.length)
          ] ?? people[Math.floor(people.length / 2)];

        if (!target) {
          await wait(1000);
          continue;
        }

        target.active = true;
        target.stag.className = `tag ${item.tc}`;
        target.stag.textContent = item.tag;
        target.stxt.textContent = item.signal;

        target.rtag.className = `tag ${item.rc}`;
        target.rtag.textContent = item.rtag;
        target.rtxt.textContent = item.reply;

        // 1. Signal pops above person
        beam.person = target;
        beam.alpha = 1;
        phrase.classList.remove("lit");
        phrase.classList.add("hit");

        animate(target.sig, { scale: [0, 1], opacity: [0, 1] }, SPR);
        animate(
          btile,
          { scale: [1, 1.09, 1] },
          { duration: 0.45, ease: EASE_OUT }
        );

        await wait(1150);
        if (cancelled) break;

        // 2. AI first line types in compose pill
        clab.textContent = item.lab;
        ctxt.textContent = "";
        animate(cbox, { scale: [0, 1], opacity: [0, 1] }, SPR);

        for (let c = 1; c <= item.line.length; c++) {
          if (cancelled) break;
          ctxt.textContent = item.line.slice(0, c);
          await wait(24);
        }
        if (cancelled) break;
        await wait(420);

        // 3. Fly envelope along quadratic arc from beacon to target person
        const rRect = root.getBoundingClientRect();
        const bRect = beacon.getBoundingClientRect();
        const sx = bRect.left - rRect.left + bRect.width / 2 - 14;
        const sy = bRect.top - rRect.top + bRect.height / 2 - 10;
        const ex = target.x + target.w / 2 - 14;
        const ey = crowdEl.offsetTop + target.y + target.h * 0.22;
        const cx = (sx + ex) / 2;
        const cy = Math.min(sy, ey) - 64;

        fly.style.opacity = "1";
        const flyStart = performance.now();
        const flyDur = 640;
        while (performance.now() - flyStart < flyDur) {
          if (cancelled) break;
          const t = Math.min(1, (performance.now() - flyStart) / flyDur);
          const u = 1 - t;
          const fx = u * u * sx + 2 * u * t * cx + t * t * ex;
          const fy = u * u * sy + 2 * u * t * cy + t * t * ey;
          const rot = Math.atan2(
            2 * u * (cy - sy) + 2 * t * (ey - cy),
            2 * u * (cx - sx) + 2 * t * (ex - cx)
          );
          fly.style.transform = `translate3d(${fx.toFixed(1)}px, ${fy.toFixed(
            1
          )}px, 0) rotate(${((rot * 180) / Math.PI).toFixed(1)}deg)`;
          await new Promise((r) => requestAnimationFrame(r));
        }
        fly.style.opacity = "0";
        if (cancelled) break;

        // 4. Swap signal card -> reply card
        animate(
          target.sig,
          { scale: [1, 0], opacity: [1, 0] },
          { duration: 0.22, ease: EASE_OUT }
        );
        await wait(160);
        if (cancelled) break;

        phrase.classList.remove("hit");
        phrase.classList.add("lit");
        animate(
          target.rep,
          {
            scale: [0, 1],
            opacity: [0, 1],
            x: ["-50%", "-50%"],
          },
          SPR
        );

        await wait(2200);
        if (cancelled) break;

        // 5. Clean up & resume walking
        animate(
          target.rep,
          {
            scale: [1, 0],
            opacity: [1, 0],
            x: ["-50%", "-50%"],
          },
          { duration: 0.26, ease: EASE_OUT }
        );
        animate(
          cbox,
          { scale: [1, 0], opacity: [1, 0] },
          { duration: 0.26, ease: EASE_OUT }
        );
        beam.alpha = 0;
        beam.person = null;
        target.active = false;
        target.busyUntil = performance.now() + 2500;
        phrase.classList.remove("lit");

        await wait(650);
      }
    };

    void runCycle();

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", syncSize);
      timers.forEach((id) => window.clearTimeout(id));
      timers.clear();
    };
  }, [data]);

  return (
    <section
      ref={rootRef}
      className={className ? `rch ${className}` : "rch"}
      aria-label={`${brand} signal-led outbound hero`}
    >
      <style>{CSS}</style>

      {/* Atmospheric gradient blobs + soft white top dome + subtle film grain */}
      <div className="bg" aria-hidden="true">
        <i className="b1" />
        <i className="b2" />
        <i className="b3" />
        <i className="b4" />
        <div className="dome" />
        <svg className="grain" viewBox="0 0 200 200" preserveAspectRatio="none">
          <filter id="rch-noise">
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.85"
              numOctaves="2"
              stitchTiles="stitch"
            />
          </filter>
          <rect width="100%" height="100%" filter="url(#rch-noise)" />
        </svg>
      </div>

      {/* Navigation bar */}
      <header className="nav">
        <div className="in">
          <Link href="/" className="brand">
            <img src={LOGO} alt={`${brand} logo`} />
            <span>{brand}</span>
          </Link>

          <nav className="links" aria-label="Primary navigation">
            <Link href="/dashboard">Discovery</Link>
            <Link href="/startups">Startups</Link>
            <Link href="/matches">Matches</Link>
            <Link href="/outreach">Outreach</Link>
          </nav>

          <div className="acts">
            {isAuthenticated ? (
              <>
                <Link href="/profile" className="btn ghost">
                  Profile
                </Link>
                <Link href="/dashboard" className="btn pri">
                  Open Dashboard
                </Link>
              </>
            ) : (
              <>
                <Link href="/login" className="btn ghost">
                  Sign in
                </Link>
                <Link href="/signup" className="btn pri">
                  Start Free
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero headline & CTAs */}
      <div className="hero">
        <div className="kick">
          <i aria-hidden="true" />
          <span>Autonomous Indian Startup Intelligence</span>
        </div>
        <h1>
          <span className="w">Cold</span>{" "}
          <span className="w">
            <em>outreach</em>
          </span>{" "}
          <span className="w">that</span>
          <br />
          <span className="w">catches</span>{" "}
          <span ref={phraseRef} className="ph">
            live signals
          </span>
        </h1>
        <p className="lead">
          Discover high-growth Indian startups from YC, Product Hunt, and live
          web feeds, verify founder emails, and send AI-personalized pitches at
          the exact moment they are hiring or shipping.
        </p>
        <div className="ctas">
          <Link
            href={isAuthenticated ? "/dashboard" : "/signup"}
            className="btn pri"
          >
            {isAuthenticated ? "Launch Discovery" : "Get Started Free"}
          </Link>
          <Link href="/startups" className="btn">
            Browse Indian Startups
          </Link>
        </div>
      </div>

      {/* Beacon tile & AI compose pill */}
      <div ref={beaconRef} className="beacon" aria-hidden="true">
        <div ref={btileRef} className="btile">
          <img src={MARK} alt="" />
        </div>
      </div>

      <div className="compose" aria-hidden="true">
        <div className="cen">
          <div ref={cboxRef} className="cbox">
            <span ref={clabRef} className="lab">
              AI · First line
            </span>
            <span ref={ctxtRef} />
            <span className="caret" />
          </div>
        </div>
      </div>

      {/* Canvas beam + flying envelope */}
      <canvas ref={canvasRef} className="fx" aria-hidden="true" />
      <div ref={flyRef} className="fly" aria-hidden="true">
        <svg viewBox="0 0 16 12" fill="none">
          <rect
            x="0.75"
            y="0.75"
            width="14.5"
            height="10.5"
            rx="1.5"
            stroke="currentColor"
            strokeWidth="1.4"
          />
          <path
            d="M1.5 2L8 7L14.5 2"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>

      {/* Walking Open Peeps crowd */}
      <div ref={crowdRef} className="crowd" aria-hidden="true" />
    </section>
  );
}
