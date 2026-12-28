"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Volume2, VolumeX } from "lucide-react";
import { PRODUCT_CUTOUTS } from "@/lib/product-cutouts";
import { productName } from "@/lib/product-text";
import { type CartAdd, useCartStore } from "@/store/cart";

// The Crooki box as a character: it pops up, the product the customer just
// added jumps out of its card into the open lid, the box chews, licks its lips
// and flies to the cart icon. It replaces opening the cart drawer on every add.

const ART = "/images/caja-golosa";
const POSES = ["feliz", "abierta", "mastica", "relame"] as const;
type Pose = (typeof POSES)[number];

const RISE = 380;
const FLIGHT = 780;
const STAGGER = 170;
const CHEW = 1080; // length of /images/caja-golosa/mordisco.mp3
const HOLD = 3200;
const MUTE_KEY = "crooki-muted";

const cutout = (id: string) => `/images/saltos/${id}.webp`;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface Origin {
  x: number;
  y: number;
  size: number;
}

/** Where the jump starts: the photo of the clicked card, or the button itself. */
function originOf(target: Element): Origin {
  let el: Element | null = target.closest("button") ?? target;
  let box = el.getBoundingClientRect();
  for (let i = 0; el && i < 6; i++, el = el.parentElement) {
    const photo = [...el.querySelectorAll("img")]
      .map((img) => img.getBoundingClientRect())
      .find((r) => r.width > 120 && r.height > 120);
    if (photo) {
      box = photo;
      break;
    }
  }
  const clamp = (v: number, max: number) => Math.min(max - 60, Math.max(60, v));
  return {
    x: clamp(box.left + box.width / 2, window.innerWidth),
    y: Math.max(150, clamp(box.top + box.height / 2, window.innerHeight * 0.75)),
    size: Math.min(190, Math.max(110, box.width * 0.55)),
  };
}

/** Real throw: constant horizontal speed, gravity on the vertical axis. */
function arc(from: Origin, to: { x: number; y: number }, endScale: number, spin: number): Keyframe[] {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  // As high as fits on screen, but always enough to clear the lid.
  const peak = Math.max(30, 60 - dy, Math.min(120, from.y - from.size * 0.6));
  const v = 2 * peak + 2 * Math.sqrt(peak * peak + peak * dy);
  const steps = 24;
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    const x = from.x + dx * t;
    const y = from.y - v * t + (dy + v) * t * t;
    const scale = t < 0.15 ? 0.7 + 2.4 * t : 1.06 + ((endScale - 1.06) * (t - 0.15)) / 0.85;
    return {
      transform: `translate(${x}px, ${y}px) translate(-50%, -50%) rotate(${spin * t}deg) scale(${scale})`,
      opacity: i === 0 ? 0 : 1,
    };
  });
}

export default function CajaGolosa() {
  const t = useTranslations("cart");
  const locale = useLocale();
  const openCart = useCartStore((s) => s.openCart);
  const cartOpen = useCartStore((s) => s.isOpen);

  const [name, setName] = useState<string | null>(null);
  const [pose, setPose] = useState<Pose>("feliz");
  const [muted, setMuted] = useState(false);

  const stage = useRef<HTMLDivElement>(null);
  const boxes = useRef<(HTMLDivElement | null)[]>([]);
  const flyers = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const origin = useRef<Origin | null>(null);
  const run = useRef(0);
  const visible = useRef(false);
  const audio = useRef<{ ctx: AudioContext; bite?: AudioBuffer } | null>(null);

  // Remembers where each click happened (before React closes a configurator),
  // so no add button needs to know about this animation. The first click also
  // loads the art and unlocks the sound, which browsers only allow on a gesture.
  useEffect(() => {
    const loadArt = () => {
      for (const file of [...POSES, "frente", "miga"]) new Image().src = `${ART}/${file}.webp`;
    };
    const loadSound = () => {
      if (audio.current) return void audio.current.ctx.resume();
      const ctx = new AudioContext();
      audio.current = { ctx };
      fetch(`${ART}/mordisco.mp3`)
        .then((r) => r.arrayBuffer())
        .then((b) => ctx.decodeAudioData(b))
        .then((bite) => {
          if (audio.current) audio.current.bite = bite;
        })
        .catch(() => {}); // The sound is optional: without it the animation still runs.
    };
    const onClick = (e: MouseEvent) => {
      const button = e.target instanceof Element && e.target.closest("button");
      if (!button) return;
      origin.current = originOf(button);
      if (localStorage.getItem(MUTE_KEY) !== "1") loadSound();
    };
    document.addEventListener("click", onClick, true);
    document.addEventListener("pointerdown", loadArt, { once: true });
    return () => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("pointerdown", loadArt);
      void audio.current?.ctx.close();
      audio.current = null;
    };
  }, []);

  const moveBoxes = useCallback(
    (frames: Keyframe[], options: KeyframeAnimationOptions) =>
      boxes.current.map((el) => el?.animate(frames, options)),
    [],
  );

  const leave = useCallback(
    async (toCart: boolean) => {
      const id = ++run.current;
      const box = boxes.current[0];
      const cart = document.querySelector("[data-cart-button]");
      const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
      bar.current?.animate(
        still ? [{ opacity: 1 }, { opacity: 0 }] : [{ transform: "none" }, { transform: "translateY(160%)" }],
        { duration: 260, easing: "ease-in", fill: "forwards" },
      );
      if (toCart && !still && box && cart) {
        const a = box.getBoundingClientRect();
        const b = cart.getBoundingClientRect();
        const x = b.left + b.width / 2 - (a.left + a.width / 2);
        const y = b.top + b.height / 2 - (a.top + a.height / 2);
        moveBoxes(
          [
            { transform: "none", offset: 0 },
            { transform: "translateY(8px) scale(1.08, .9)", offset: 0.18 },
            { transform: `translate(${x * 0.35}px, ${y * 0.75}px) scale(.55) rotate(8deg)`, offset: 0.62 },
            { transform: `translate(${x}px, ${y}px) scale(.12) rotate(14deg)`, offset: 1 },
          ],
          { duration: 620, easing: "cubic-bezier(.45,0,.25,1)", fill: "forwards" },
        );
        await wait(590);
        cart.animate(
          [{ transform: "scale(1)" }, { transform: "scale(1.35)" }, { transform: "scale(.92)" }, { transform: "scale(1)" }],
          { duration: 420, easing: "ease-out" },
        );
      } else {
        moveBoxes([{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: "forwards" });
        await wait(220);
      }
      if (id !== run.current) return;
      visible.current = false;
      setName(null);
    },
    [moveBoxes],
  );

  const crumbs = useCallback((x: number, y: number) => {
    for (let i = 0; i < 12; i++) {
      const img = new Image();
      img.src = `${ART}/miga.webp`;
      img.alt = "";
      img.className = "absolute left-0 top-0";
      const side = i % 2 ? 1 : -1;
      const dx = side * (30 + Math.random() * 90);
      const up = 30 + Math.random() * 70;
      img.style.width = `${7 + Math.random() * 11}px`;
      flyers.current?.append(img);
      img.animate(
        [
          { transform: `translate(${x + side * 40}px, ${y}px)`, opacity: 1, easing: "cubic-bezier(.2,.7,.5,1)" },
          { transform: `translate(${x + side * 40 + dx * 0.6}px, ${y - up}px) rotate(${dx}deg)`, opacity: 1, easing: "cubic-bezier(.5,0,.9,.6)" },
          { transform: `translate(${x + side * 40 + dx}px, ${y + 90}px) rotate(${dx * 3}deg)`, opacity: 0 },
        ],
        { duration: 700 + Math.random() * 300, delay: Math.floor(i / 4) * 320, fill: "both" },
      ).onfinish = () => img.remove();
    }
  }, []);

  const feed = useCallback(
    async (add: CartAdd) => {
      const id = ++run.current;
      const stale = () => id !== run.current;
      const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
      const wasVisible = visible.current;
      visible.current = true;
      setName(productName(add.product, locale));
      setPose(still ? "relame" : wasVisible ? "abierta" : "feliz");
      await new Promise(requestAnimationFrame);
      if (stale()) return;

      // A new add while the box is leaving brings it straight back.
      for (const el of [...boxes.current, bar.current]) el?.getAnimations().forEach((a) => a.cancel());

      if (still) {
        stage.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200 });
      } else {
        const box = boxes.current[0]!;
        const rest = box.getBoundingClientRect();
        if (!wasVisible) {
          const rise: KeyframeAnimationOptions = { duration: RISE, easing: "cubic-bezier(.2,1.25,.4,1)", fill: "backwards" };
          moveBoxes([{ transform: "translateY(150%)" }, { transform: "none" }], rise);
          bar.current?.animate([{ transform: "translateY(160%)" }, { transform: "none" }], rise);
          await wait(RISE - 120);
          if (stale()) return;
          setPose("abierta");
        }

        const from = origin.current ?? { x: innerWidth / 2, y: innerHeight * 0.35, size: 150 };
        const mouth = { x: rest.left + rest.width / 2, y: rest.top + rest.height * 0.79 };
        const photo = add.product.product_images?.[0]?.url;
        const jumps = add.pieces.map((piece, i) => {
          const el = new Image();
          const cut = PRODUCT_CUTOUTS.has(piece);
          el.src = cut ? cutout(piece) : (photo ?? "/bonus-rewards.webp");
          el.alt = "";
          el.className = cut
            ? "absolute left-0 top-0 object-contain drop-shadow-[0_10px_12px_rgba(60,0,20,.35)]"
            : "absolute left-0 top-0 rounded-2xl border-4 border-white object-cover shadow-xl";
          el.style.width = el.style.height = `${from.size}px`;
          el.style.opacity = "0";
          flyers.current?.append(el);
          const spin = (i % 2 ? -1 : 1) * (add.pieces.length > 1 ? 40 : 22);
          const flight = el.animate(arc(from, mouth, (rest.width * 0.42) / from.size, spin), {
            duration: FLIGHT,
            delay: i * STAGGER,
            fill: "forwards",
          });
          return flight.finished.then(() => {
            el.remove();
            if (stale()) return;
            navigator.vibrate?.(12);
            moveBoxes(
              [{ transform: "none" }, { transform: "scale(1.07, .91)" }, { transform: "scale(.97, 1.04)" }, { transform: "none" }],
              { duration: 260, easing: "ease-out" },
            );
          });
        });
        await Promise.all(jumps);
        if (stale()) return;

        setPose("mastica");
        if (audio.current?.bite && localStorage.getItem(MUTE_KEY) !== "1") {
          const { ctx, bite } = audio.current;
          const source = ctx.createBufferSource();
          const gain = ctx.createGain();
          gain.gain.value = 0.35;
          source.buffer = bite!;
          source.connect(gain).connect(ctx.destination);
          source.start();
        }
        crumbs(mouth.x, rest.top + rest.height * 0.6);
        moveBoxes(
          [{ transform: "none" }, { transform: "scale(1.06, .93) rotate(-2deg)" }, { transform: "scale(.97, 1.04) rotate(1.5deg)" }, { transform: "none" }],
          { duration: CHEW / 3, iterations: 3, easing: "ease-in-out" },
        );
        await wait(CHEW);
        if (stale()) return;
        setPose("relame");
        moveBoxes(
          [{ transform: "none" }, { transform: "rotate(-5deg) translateY(-6px)" }, { transform: "rotate(4deg)" }, { transform: "none" }],
          { duration: 700, easing: "ease-in-out" },
        );
      }

      // Stay while the customer is on the bar (pointer or keyboard).
      do await wait(HOLD);
      while (!stale() && bar.current?.matches(":hover, :focus-within"));
      if (!stale()) void leave(true);
    },
    [crumbs, leave, locale, moveBoxes],
  );

  useEffect(
    () =>
      useCartStore.subscribe((s, prev) => {
        if (s.lastAdd && s.lastAdd !== prev.lastAdd) void feed(s.lastAdd);
      }),
    [feed],
  );

  useEffect(() => {
    if (cartOpen && visible.current) void leave(false);
  }, [cartOpen, leave]);

  const toggleSound = () => {
    localStorage.setItem(MUTE_KEY, muted ? "0" : "1");
    setMuted(!muted);
  };
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage only exists after hydration
    setMuted(localStorage.getItem(MUTE_KEY) === "1");
  }, []);

  const boxClass =
    "absolute left-1/2 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] w-[min(54vw,250px)] -ml-[min(27vw,125px)] aspect-[460/470] origin-bottom";

  return (
    <>
      <p role="status" className="sr-only">
        {name && t("added", { name })}
      </p>
      {name && (
        <div ref={stage} className="fixed inset-0 z-[60] overflow-hidden pointer-events-none">
          <div className="absolute inset-x-0 bottom-0 h-[46%] bg-linear-to-t from-[#3d0016]/70 to-transparent motion-safe:animate-in motion-safe:fade-in duration-300" />
          <div aria-hidden="true">
            <div ref={(el) => { boxes.current[0] = el; }} className={boxClass}>
              {POSES.map((p) => (
                // eslint-disable-next-line @next/next/no-img-element -- stacked frames, already web-sized
                <img key={p} src={`${ART}/${p}.webp`} alt="" className={`absolute inset-0 h-full w-full ${p === pose ? "" : "invisible"}`} />
              ))}
              {pose === "relame" && (
                <span className="absolute -right-6 top-0 rounded-3xl rounded-bl-md bg-white px-4 py-1.5 font-heading text-xl font-bold text-[#8b0031] shadow-lg motion-safe:animate-in motion-safe:zoom-in-50 duration-200">
                  {t("yum")}
                </span>
              )}
            </div>
            <div ref={flyers} className="absolute inset-0" />
            {/* The front of the box, above the products: they fall inside it. */}
            <div ref={(el) => { boxes.current[1] = el; }} className={boxClass}>
              {/* eslint-disable-next-line @next/next/no-img-element -- same */}
              <img src={`${ART}/frente.webp`} alt="" className={`absolute inset-0 h-full w-full ${pose === "abierta" ? "" : "invisible"}`} />
            </div>
          </div>
          <div
            ref={bar}
            className="pointer-events-auto absolute inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] mx-auto flex h-[4.5rem] max-w-md items-center gap-2 rounded-3xl bg-[#8b0031] pl-5 pr-3 text-white shadow-2xl"
          >
            <p aria-hidden="true" className="min-w-0 flex-1 leading-snug">
              <span className="block truncate font-semibold">{name}</span>
              <span className="block truncate text-sm text-[#f8d9ac]">{t("added_short")}</span>
            </p>
            <button
              onClick={toggleSound}
              aria-label={t(muted ? "sound_on" : "sound_off")}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[#f3c78b] transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white"
            >
              {muted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
            </button>
            <button
              onClick={openCart}
              className="h-11 shrink-0 rounded-full bg-[#f3c78b] px-5 text-sm font-bold text-[#5c0020] transition-colors hover:bg-[#f8d9ac] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              {t("view_order")}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
