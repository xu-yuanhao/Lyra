"use client";
import { useSiteMotion } from "./motion";
import dynamic from "next/dynamic";
import { useEffect, useState, useRef } from "react";
import type { SiteCopy, SiteLocale } from "@/lib/i18n";
import {
  OPERATOR_PERSONAL_EMAIL,
  PERSONAL_CONTACT_CHANNELS,
} from "@/lib/contact";
import SessionStage from "./session-stage";

const Ocean = dynamic(
  () => import("./leibox/ascii-sharks/AsciiSharks").then((m) => m.AsciiSharks),
  { ssr: false },
);
const Questions = dynamic(() => import("./faq"), { ssr: false });
const release = "https://github.com/xu-yuanhao/Lyra/releases";
const installers = [
  [["Apple Silicon", "mac-arm64.dmg"], ["Intel", "mac-x64.dmg"]],
  [["Windows x64 · EXE", "win-x64.exe"]],
  [["AppImage", "linux-x86_64.AppImage"], ["DEB", "linux-amd64.deb"], ["RPM", "linux-x86_64.rpm"]],
];
function Water({ c }: { c: SiteCopy }) {
  const host = useRef<HTMLDivElement>(null);
  const [visible, show] = useState(false);
  const [paused, pause] = useState(false);
  useEffect(() => {
    const mq = matchMedia("(prefers-reduced-motion: reduce)");
    const change = () => pause(mq.matches);
    change();
    mq.addEventListener("change", change);
    const ob = new IntersectionObserver(([entry]) =>
      show(entry.isIntersecting),
    );
    ob.observe(host.current!);
    return () => {
      ob.disconnect();
      mq.removeEventListener("change", change);
    };
  }, []);
  return (
    <div ref={host} className="sea">
      {visible && (
        <Ocean
          options={{
            height: 380,
            showComposer: false,
            theme: "light",
            fishCount: 72,
            paused,
          }}
        />
      )}
      <button onClick={() => pause(!paused)}>
        {paused ? "▷" : "Ⅱ"} &nbsp; {paused ? c.play : c.pause}
      </button>
    </div>
  );
}
function Examples({ c }: { c: SiteCopy }) {
  const [selected, select] = useState(0);
  const [result, report] = useState("");
  const [, title, body, example] = c.jobs[selected];
  useEffect(() => {
    if (!result) return;
    const id = setTimeout(() => report(""), 2600);
    return () => clearTimeout(id);
  }, [result]);
  return (
    <section id="tasks" className="wrap block-space">
      <h2>{c.start}</h2>
      <p className="lead">{c.startBody}</p>
      <div className="choices">
        {c.jobs.map(([label], i) => (
          <button
            key={label}
            aria-pressed={selected === i}
            onClick={() => {
              select(i);
              report("");
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="task" aria-live="polite">
        <div>
          <h3>{title}</h3>
          <p>{body}</p>
        </div>
        <article>
          <small>{c.example}</small>
          <blockquote>{example}</blockquote>
          <button
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(example);
                report(c.copied);
              } catch {
                report(c.copyError);
              }
            }}
          >
            {result || c.copy}
          </button>
        </article>
      </div>
    </section>
  );
}
function Glyph({ index }: { index: number }) {
  const paths = [
    "M3 6h7l2 2h9v12H3ZM3 11h18",
    "M3 5h18v15H3ZM3 10h18M6 7.5h1m2 0h1",
    "M3 5h18v15H3ZM6 10l3 3-3 3m6 0h5",
    "M12 3 2 8l10 5 10-5ZM2 12l10 5 10-5M2 16l10 5 10-5",
    "M5 4h14v16H5ZM9 9h6m-6 4h4",
    "M7 3v5m10-5v5M5 8h14v3a7 7 0 0 1-14 0ZM12 18v4",
  ];
  return (
    <svg
      aria-hidden
      width="31"
      height="31"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.35"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <path d={paths[index]} />
    </svg>
  );
}
export function SiteHome({
  locale,
  copy: c,
}: {
  locale: SiteLocale;
  copy: SiteCopy;
}) {
  useEffect(() => {
    document.documentElement.lang = locale === "zh" ? "zh-CN" : "en";
  }, [locale]);
  const root = useRef<HTMLElement>(null);
  useSiteMotion(root);
  const mark = (
    <a href="#session" className="brand" aria-label={c.top}>
      <img src="/lyra-mark.svg" width="29" height="29" alt="" />
      <span>Lyra</span>
    </a>
  );
  return (
    <main ref={root} className="site">
      <SessionStage locale={locale} c={c} />
      <header>
        <div className="wrap bar">
          {mark}
          <nav>
            {["overview", "tasks", "workspace", "faq"].map((id, i) => (
              <a key={id} href={"#" + id}>
                {c.nav[i]}
              </a>
            ))}
          </nav>
          <a className="pill" href="#download">
            {c.download}
          </a>
        </div>
      </header>
      <section className="wrap overview" id="overview">
        <h1>{c.headline}</h1>
        <p>{c.lead}</p>
      </section>
      <Examples c={c} />
      <div className="workspace" id="workspace">
        <div className="wrap block-space">
          <h2>{c.workspace}</h2>
          <p className="lead">{c.body}</p>
          <div className="columns">
            {c.tools.map(([name, title, body], i) => (
              <article key={name}>
                <div>
                  <Glyph index={i} />
                  {name}
                </div>
                <h3>{title}</h3>
                <p>{body}</p>
              </article>
            ))}
          </div>
        </div>
      </div>
      <section className="wrap block-space settings">
        <h2>{c.setup}</h2>
        <div>
          {c.settings.map(([label, title, text], i) => (
            <article key={label}>
              <small>
                <Glyph index={i + 3} />
                {label}
              </small>
              <h3>{title}</h3>
              <p>{text}</p>
            </article>
          ))}
        </div>
      </section>
      <section className="wrap lagoon">
        <h2>{c.ocean}</h2>
        <p className="lead">{c.oceanText}</p>
        <Water c={c} />
      </section>
      <section className="wrap questions block-space" id="faq">
        <div>
          <h2>{c.faq}</h2>
          <p className="lead">{c.faqIntro}</p>
        </div>
        <div className="glass">
          <Questions items={c.questions} close={c.dismiss} />
        </div>
      </section>
      <section
        className="downloads wrap block-space"
        id="download"
        aria-labelledby="download-title"
      >
        <div>
          <h2 id="download-title">{c.download}</h2>
          <a href={`${release}/tag/v0.1.0`}>v0.1.0 · {c.releaseNotes} ↗</a>
        </div>
        <ul>
          {["macOS", "Windows", "Linux"].map((os, i) => (
            <li key={os}>
              <svg
                viewBox="0 0 32 32"
                width="32"
                height="32"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path
                  d={
                    [
                      "M4 4h24v19H4zM16 23v5m-6 0h12M5 19h22",
                      "M4 6l24-3v26L4 26zM14 5v22M4 16h24",
                      "M3 5h26v22H3zM8 12l4 4-4 4m8 0h7",
                    ][i]
                  }
                />
              </svg>
              <h3>{os}</h3>
              <span>
                {installers[i].map(([label, suffix]) => (
                  <a key={suffix} href={`${release}/download/v0.1.0/Lyra-0.1.0-${suffix}`}>{label} ↓</a>
                ))}
              </span>
            </li>
          ))}
        </ul>
      </section>
      <footer id="contact" className="wrap">
        {mark}
        <div>
          <span>{c.personalNotice}</span>
          {Object.entries(PERSONAL_CONTACT_CHANNELS).map(([name, item]) => (
            <a key={name} href={item.href}>
              {name === "github"
                ? "GitHub"
                : name === "telegram"
                  ? "Telegram"
                  : name.toUpperCase()}
            </a>
          ))}
        </div>
        <a href={"mailto:" + OPERATOR_PERSONAL_EMAIL}>{c.contact}</a>
        <a href={"/legal/" + (locale === "zh" ? "zh-CN" : "en-US")}>
          {c.legal}
        </a>
      </footer>
    </main>
  );
}
