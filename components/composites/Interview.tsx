import { Children, isValidElement, type ReactNode } from "react";
import { InterviewWindow, type InterviewQuestionData } from "./InterviewLayouts";

interface AnswerProps {
  /** Who is answering, as the reader should see it. */
  who: string;
  children: ReactNode;
}

interface QuestionProps {
  text: string;
  children: ReactNode;
}

interface InterviewProps {
  title: string;
  intro?: string;
  children: ReactNode;
}

/**
 * Question and Answer only carry content. Interview reads their props
 * and hands plain data to the layout, so they never render themselves.
 */
export function Answer(_props: AnswerProps) {
  return null;
}

export function Question(_props: QuestionProps) {
  return null;
}

type AnyProps = Record<string, unknown> & { children?: ReactNode };

/** Finds elements carrying `prop`, looking through any wrapper MDX adds. */
function collect(node: ReactNode, prop: string): AnyProps[] {
  return Children.toArray(node).flatMap((child) => {
    if (!isValidElement<AnyProps>(child)) return [];
    if (typeof child.props[prop] === "string") return [child.props];
    return collect(child.props.children, prop);
  });
}

/**
 * An interview as a card: the same questions put to several people,
 * shown in a window that scrolls inside the card.
 *
 * <Interview title="In their own words" intro="...">
 *   <Question text="How did you start?">
 *     <Answer who="Developer A">...</Answer>
 *     <Answer who="Developer B">...</Answer>
 *   </Question>
 * </Interview>
 */
export default function Interview({ title, intro, children }: InterviewProps) {
  const questions: InterviewQuestionData[] = collect(children, "text").map((question) => ({
    text: question.text as string,
    answers: collect(question.children, "who").map((answer) => ({
      who: answer.who as string,
      body: answer.children,
    })),
  }));
  // Each person keeps one colour across every question.
  const people = [...new Set(questions.flatMap((q) => q.answers.map((a) => a.who)))];

  return <InterviewWindow title={title} intro={intro} questions={questions} people={people} />;
}
