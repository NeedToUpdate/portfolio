"use client";

import { useId, useRef, useState, type ReactNode } from "react";

export interface InterviewAnswerData {
  who: string;
  body: ReactNode;
}

export interface InterviewQuestionData {
  text: string;
  answers: InterviewAnswerData[];
}

export interface InterviewLayoutProps {
  title: string;
  intro?: string;
  questions: InterviewQuestionData[];
  /** Everyone who answers, in order of first appearance. */
  people: string[];
}

/** One flair colour per person: the glyph and the rail. */
const GLYPH_TONES = ["text-plasma", "text-nebula", "text-star"];
const RAIL_TONES = ["border-plasma/50", "border-nebula/50", "border-star/50"];

const toneOf = (index: number) => Math.max(index, 0) % GLYPH_TONES.length;

/** Head and shoulders. The head sits on the shoulders. */
function Bust({ className = "", size = 22 }: { className?: string; size?: number }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      className={className}
    >
      <circle cx="12" cy="7.6" r="4" />
      <path d="M4 21v-1a8 8 0 0 1 16 0v1" />
    </svg>
  );
}

const ANSWER_FLOW = "leading-relaxed [&>p+p]:mt-3";

/** One person's answer: their glyph and name, then their words beside a rail. */
function Voice({ answer, tone }: { answer: InterviewAnswerData; tone: number }) {
  return (
    <div className={`min-w-0 border-l-2 pl-4 ${RAIL_TONES[tone]}`}>
      <p className="flex items-center gap-2 text-sm font-semibold text-amber-50">
        <Bust className={`shrink-0 ${GLYPH_TONES[tone]}`} />
        {answer.who}
      </p>
      <div className={`mt-2 text-[0.95rem] text-amber-50/80 ${ANSWER_FLOW}`}>{answer.body}</div>
    </div>
  );
}

function Voices({ question, people }: { question: InterviewQuestionData; people: string[] }) {
  return (
    <div className="flex flex-col gap-6">
      {question.answers.map((answer) => (
        <Voice key={answer.who} answer={answer} tone={toneOf(people.indexOf(answer.who))} />
      ))}
    </div>
  );
}

/** The gold placard the case studies use for Art's comments. */
function Shell({
  title,
  intro,
  control,
  children,
}: {
  title: string;
  intro?: string;
  control?: ReactNode;
  children: ReactNode;
}) {
  const id = useId();
  return (
    // Inline margins and heading resets: the unlayered .prose rules
    // outrank utilities.
    <section
      aria-labelledby={id}
      style={{ marginTop: "2.75rem", marginBottom: "2.75rem" }}
      className="relative rounded-2xl border border-amber-300/45 bg-[linear-gradient(145deg,rgba(113,76,20,0.38),rgba(30,24,14,0.92)_48%,rgba(18,17,15,0.96))] p-px shadow-[0_22px_65px_rgba(0,0,0,0.28),0_0_45px_rgba(217,164,65,0.08)]"
    >
      <div className="rounded-[calc(1rem-1px)] border border-amber-100/10 bg-base/45 px-4 py-4 sm:px-5 sm:py-5">
        <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-b border-amber-200/20 pb-4">
          <div className="min-w-0">
            <h2 id={id} style={{ marginTop: 0 }}>
              {title}
            </h2>
            {intro ? (
              <p className="mt-2 max-w-xl text-sm leading-relaxed text-amber-50/60">{intro}</p>
            ) : null}
          </div>
          {control}
        </header>
        {children}
      </div>
    </section>
  );
}

/**
 * The whole interview in a window of fixed height that
 * scrolls inside the card. The question being answered stays pinned to
 * the top of the window, and the numbers jump straight to a question.
 */
export function InterviewWindow({ title, intro, questions, people }: InterviewLayoutProps) {
  const scroller = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [atEnd, setAtEnd] = useState(false);

  const sections = () => Array.from(scroller.current?.children ?? []) as HTMLElement[];

  const onScroll = () => {
    const el = scroller.current;
    if (!el) return;
    setAtEnd(el.scrollTop >= el.scrollHeight - el.clientHeight - 2);
    // A question is current once its heading reaches the top.
    let current = 0;
    sections().forEach((section, i) => {
      if (section.offsetTop <= el.scrollTop + 8) current = i;
    });
    setIndex(current);
  };

  const go = (next: number) => {
    const section = sections()[next];
    if (section) scroller.current?.scrollTo({ top: section.offsetTop, behavior: "smooth" });
  };

  return (
    <Shell
      title={title}
      intro={intro}
      control={
        <div role="group" aria-label="Jump to a question" className="flex gap-1.5">
          {questions.map((item, i) => (
            <button
              key={item.text}
              type="button"
              aria-label={`Question ${i + 1}: ${item.text}`}
              aria-current={i === index ? "true" : undefined}
              onClick={() => go(i)}
              className={`grid size-9 place-items-center rounded-md border text-xs tabular-nums transition-colors ${
                i === index
                  ? "border-accent bg-accent/15 text-amber-50"
                  : "border-amber-200/20 text-amber-50/55 hover:border-amber-200/50 hover:text-amber-50"
              }`}
            >
              {i + 1}
            </button>
          ))}
        </div>
      }
    >
      <div className="relative mt-4 overflow-hidden rounded-xl border border-amber-200/20 bg-base">
        {/* The last question is as tall as the window, so it can reach the top too. */}
        <div
          ref={scroller}
          onScroll={onScroll}
          tabIndex={0}
          role="region"
          aria-label={`${title}: all ${questions.length} questions`}
          className="relative h-[min(30rem,70svh)] overflow-y-auto [scrollbar-color:rgba(252,211,77,0.3)_transparent] [scrollbar-width:thin]"
        >
          {questions.map((question, i) => (
            <div key={question.text} className="last:min-h-full">
              <div className="sticky top-0 z-10 flex items-baseline gap-3 border-b border-amber-200/15 bg-base px-5 py-3">
                <span className="shrink-0 text-xs tabular-nums text-accent">{i + 1}</span>
                <h3 style={{ marginTop: 0, fontSize: "1rem", lineHeight: 1.4 }}>{question.text}</h3>
              </div>
              <div className="px-5 py-6">
                <Voices question={question} people={people} />
              </div>
            </div>
          ))}
        </div>
        <div
          aria-hidden
          className={`pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-base to-transparent transition-opacity duration-300 ${
            atEnd ? "opacity-0" : ""
          }`}
        />
      </div>
    </Shell>
  );
}
