import { Link } from "@/i18n/navigation";

export type ToolSectionTable = {
  caption?: string;
  headers: string[];
  rows: string[][];
};

/**
 * 모든 필드는 선택 사항이다. 기존처럼 body/list만 쓰면 이전과 똑같이 그려지고,
 * steps(번호 단계), table(비교 표), note(강조 박스)를 쓰면 도구마다 다른 모양의 섹션을 만들 수 있다.
 * 렌더 순서: body → table → steps → list → note.
 */
export type ToolSection = {
  heading: string;
  body?: string[];
  list?: string[];
  steps?: string[];
  table?: ToolSectionTable;
  note?: string;
};

export type ToolRelated = {
  heading: string;
  items: { slug: string; title: string }[];
};

/**
 * 괄호로 묶인 구절을 한 덩어리(inline-block)로 감싸, 줄이 바뀔 때 괄호 안에서 끊기지 않고
 * 여는 괄호 앞에서 바뀌게 한다. 괄호가 없으면 문자열을 그대로 반환한다.
 */
function Rich({ text }: { text: string }) {
  const parts = text.split(/([(（][^)）]*[)）])/g);
  if (parts.length === 1) return <>{text}</>;
  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <span key={i} className="inline-block max-w-full">
            {part}
          </span>
        ) : (
          part
        ),
      )}
    </>
  );
}

/**
 * 도구 페이지의 "설명" 영역에서 aboutBody 아래에 이어지는 심화 섹션들.
 * 각 도구의 messages 네임스페이스에 `sections`(와 선택적으로 `related`)를
 * 두고, 페이지에서 <article> 안에 이 컴포넌트를 넣어 렌더링한다.
 * 서버 컴포넌트이므로 JS 실행 없이도 초기 HTML에 텍스트가 포함된다.
 */
export function ToolSections({
  sections,
  related,
}: {
  sections?: ToolSection[];
  related?: ToolRelated;
}) {
  return (
    <>
      {(sections ?? []).map((section) => (
        <section
          key={section.heading}
          className="flex flex-col gap-2 break-words [html[lang=ko]_&]:[word-break:keep-all]"
        >
          <h3 className="text-sm font-semibold text-foreground">
            {section.heading}
          </h3>
          {(section.body ?? []).map((paragraph, i) => (
            <p key={i}>
              <Rich text={paragraph} />
            </p>
          ))}
          {section.table && section.table.rows.length > 0 ? (
            <div className="flex justify-center overflow-x-auto py-1">
              <table className="mx-auto w-fit max-w-full border-collapse border border-border text-[13px] sm:text-sm">
                {section.table.caption ? (
                  <caption className="pb-1.5 text-center text-xs text-muted-foreground">
                    {section.table.caption}
                  </caption>
                ) : null}
                <thead>
                  <tr className="bg-card">
                    {section.table.headers.map((header, i) => (
                      <th
                        key={i}
                        scope="col"
                        className="border border-border px-1.5 py-1.5 text-center font-semibold text-foreground sm:px-3 sm:py-2"
                      >
                        {header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {section.table.rows.map((row, r) => (
                    <tr key={r}>
                      {row.map((cell, c) => (
                        <td
                          key={c}
                          className={`border border-border px-1.5 py-1.5 text-center align-top sm:px-3 sm:py-2 sm:text-left${
                            c === 0 && cell.length <= 12 ? " whitespace-nowrap" : ""
                          }`}
                        >
                          <Rich text={cell} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
          {section.steps && section.steps.length > 0 ? (
            <ol className="list-decimal space-y-1 pl-5">
              {section.steps.map((item, i) => (
                <li key={i}>
                  <Rich text={item} />
                </li>
              ))}
            </ol>
          ) : null}
          {section.list && section.list.length > 0 ? (
            <ul className="list-disc space-y-1 pl-5">
              {section.list.map((item, i) => (
                <li key={i}>
                  <Rich text={item} />
                </li>
              ))}
            </ul>
          ) : null}
          {section.note ? (
            <p className="rounded-md border border-border bg-card px-3 py-2 text-sm text-foreground">
              <Rich text={section.note} />
            </p>
          ) : null}
        </section>
      ))}
      {related && related.items.length > 0 ? (
        <section className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold text-foreground">
            {related.heading}
          </h3>
          <ul className="list-disc space-y-1 pl-5">
            {related.items.map((item) => (
              <li key={item.slug}>
                <Link
                  href={`/guides/${item.slug}`}
                  className="font-medium text-foreground underline underline-offset-4"
                >
                  {item.title}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
